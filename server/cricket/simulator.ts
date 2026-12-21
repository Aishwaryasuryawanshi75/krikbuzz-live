import type { Database } from '../db.js';
import type { MatchPubSub } from '../hub/pubsub.js';
import { config } from '../config.js';
import { MATCHES, getMatchConfig, type MatchConfig } from './data.js';
import {
  applyDelivery,
  buildFactSheet,
  buildPublicScoreboard,
  createMatchState,
  getActiveInnings,
  pickWeightedOutcome,
  replayBallsToState,
  scorePrediction,
  startSecondInnings,
  type BallEvent,
  type DeliveryOutcome,
  type MatchFactSheet,
  type MatchRuntimeState,
  type PredictionBucket,
  type PublicScoreboard,
} from './engine.js';
import { generateBallCommentary } from '../ai/commentary.js';
import { generateInningsSummary, type InningsSummaryPayload } from '../ai/summary.js';
import { pushService } from '../services/push.js';

interface MatchDbRow {
  id: string;
  current_cycle: number;
  last_seq: number;
}

interface BallOutcomeRow {
  seq: number;
  event_json: string;
  commentary: string | null;
  commentary_source: string | null;
}

interface PendingPredictionRow {
  id: string;
  user_id: string;
  user_name: string;
  bucket: PredictionBucket;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  adjacentHits: number;
  totalPredictions: number;
  accuracy: number;
}

export class MatchEngineManager {
  private db: Database;
  private pubsub: MatchPubSub;
  private states = new Map<string, MatchRuntimeState>();
  private timers = new Map<string, NodeJS.Timeout>();
  private pausedMatches = new Set<string>();
  private processingMatches = new Set<string>();
  private summariesCache = new Map<string, InningsSummaryPayload[]>();

  constructor(db: Database, pubsub: MatchPubSub) {
    this.db = db;
    this.pubsub = pubsub;
  }

  async init(): Promise<void> {
    for (const match of MATCHES) {
      await this.hydrateMatch(match);
    }

    // Load cached summaries for current cycle
    for (const match of MATCHES) {
      const state = this.states.get(match.id);
      if (!state) continue;
      const rows = await this.db.all<{
        id: string;
        match_id: string;
        cycle: number;
        innings: number;
        batting_team: string;
        runs: number;
        wickets: number;
        overs: string;
        headline: string;
        highlights_json: string;
        provider: string;
        created_at: string;
      }>(
        `SELECT * FROM innings_summaries WHERE match_id = ? AND cycle = ? ORDER BY innings ASC`,
        [match.id, state.cycle]
      );
      this.summariesCache.set(
        match.id,
        rows.map((r) => ({
          id: r.id,
          matchId: r.match_id,
          cycle: r.cycle,
          innings: r.innings as 1 | 2,
          battingTeam: r.batting_team,
          runs: r.runs,
          wickets: r.wickets,
          overs: r.overs,
          headline: r.headline,
          highlights: JSON.parse(r.highlights_json) as string[],
          provider: r.provider as InningsSummaryPayload['provider'],
          createdAt: r.created_at,
        }))
      );
    }
  }

  private async hydrateMatch(match: MatchConfig): Promise<void> {
    const row = await this.db.get<MatchDbRow>(
      'SELECT id, current_cycle, last_seq FROM matches WHERE id = ?',
      [match.id]
    );
    const cycle = row?.current_cycle ?? 1;
    const dbLastSeq = row?.last_seq ?? 0;

    const ballRows = await this.db.all<BallOutcomeRow>(
      `SELECT seq, event_json, commentary, commentary_source
       FROM balls
       WHERE match_id = ? AND cycle = ?
       ORDER BY seq ASC`,
      [match.id, cycle]
    );

    if (ballRows.length === 0) {
      const state = createMatchState(match, cycle, dbLastSeq);
      this.states.set(match.id, state);
      return;
    }

    const replayInput = ballRows.map((r) => {
      const ev = JSON.parse(r.event_json) as BallEvent;
      return {
        seq: Number(r.seq),
        outcome: ev.outcome,
        timestamp: ev.timestamp,
        commentary: r.commentary,
        commentarySource: r.commentary_source,
      };
    });

    const state = replayBallsToState(match, cycle, replayInput);
    if (dbLastSeq > state.lastSeq) state.lastSeq = dbLastSeq;
    this.states.set(match.id, state);
  }

  getState(matchId: string): MatchRuntimeState | undefined {
    return this.states.get(matchId);
  }

  getScoreboard(matchId: string): PublicScoreboard | null {
    const state = this.states.get(matchId);
    if (!state) return null;
    return buildPublicScoreboard(state);
  }

  getFactSheet(matchId: string): MatchFactSheet | null {
    const state = this.states.get(matchId);
    if (!state) return null;
    return buildFactSheet(state);
  }

  getSummaries(matchId: string): InningsSummaryPayload[] {
    return this.summariesCache.get(matchId) ?? [];
  }

  isPaused(matchId: string): boolean {
    return this.pausedMatches.has(matchId);
  }

  startDemoSimulator(): void {
    if (!config.simulatorEnabled) {
      console.log('[simulator] Auto-simulator disabled via SIMULATOR_ENABLED=false.');
      return;
    }
    this.scheduleNextTick('demo', 800);
    console.log(`[simulator] Always-live 'demo' match simulator started (interval ${config.simulatorIntervalMs}ms).`);
  }

  private clearTimer(matchId: string): void {
    const existing = this.timers.get(matchId);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(matchId);
    }
  }

  private scheduleNextTick(matchId: string, delayMs: number): void {
    this.clearTimer(matchId);
    if (this.pausedMatches.has(matchId)) return;

    const timer = setTimeout(() => {
      void this.tickSimulator(matchId);
    }, delayMs);
    timer.unref?.();
    this.timers.set(matchId, timer);
  }

  private async tickSimulator(matchId: string): Promise<void> {
    if (this.pausedMatches.has(matchId)) return;
    const state = this.states.get(matchId);
    if (!state) return;

    try {
      if (state.phase === 'innings_break') {
        startSecondInnings(state);
        await this.pubsub.publish(matchId, {
          type: 'scorecard',
          matchId,
          scoreboard: buildPublicScoreboard(state),
        });
        this.scheduleNextTick(matchId, config.simulatorIntervalMs);
        return;
      }

      if (state.phase === 'completed') {
        await this.resetMatchCycle(matchId);
        this.scheduleNextTick(matchId, config.simulatorIntervalMs);
        return;
      }

      const event = await this.bowlDelivery(matchId);

      if (event.matchCompleted) {
        this.scheduleNextTick(matchId, config.matchResetBreakMs);
      } else if (event.inningsCompleted) {
        this.scheduleNextTick(matchId, config.inningsBreakMs);
      } else {
        this.scheduleNextTick(matchId, config.simulatorIntervalMs);
      }
    } catch (err) {
      console.error(`[simulator] Error on match ${matchId}:`, err);
      this.scheduleNextTick(matchId, config.simulatorIntervalMs);
    }
  }

  pause(matchId: string): void {
    this.pausedMatches.add(matchId);
    this.clearTimer(matchId);
  }

  resume(matchId: string): void {
    this.pausedMatches.delete(matchId);
    this.scheduleNextTick(matchId, 400);
  }

  /**
   * Loops match to a brand-new cycle while keeping `seq` strictly monotonically increasing forever!
   */
  async resetMatchCycle(matchId: string): Promise<PublicScoreboard> {
    const match = getMatchConfig(matchId);
    if (!match) throw new Error(`Unknown match: ${matchId}`);

    const prev = this.states.get(matchId);
    const nextCycle = (prev?.cycle ?? 0) + 1;
    const keepSeq = prev?.lastSeq ?? 0;

    const nextState = createMatchState(match, nextCycle, keepSeq);
    this.states.set(matchId, nextState);
    this.summariesCache.set(matchId, []);

    await this.db.run(
      `UPDATE matches SET current_cycle = ?, last_seq = ?, status = 'live', updated_at = ? WHERE id = ?`,
      [nextCycle, keepSeq, nextState.updatedAt, matchId]
    );

    // Keep demo database lean while preserving recent replay window (last 180 balls across cycles)
    if (keepSeq > 300) {
      await this.db.run(`DELETE FROM balls WHERE match_id = ? AND seq < ?`, [matchId, keepSeq - 180]);
    }

    const scoreboard = buildPublicScoreboard(nextState);
    await this.pubsub.publish(matchId, {
      type: 'match_reset',
      matchId,
      cycle: nextCycle,
      lastSeq: keepSeq,
      scoreboard,
    });

    return scoreboard;
  }

  /**
   * Bowls one delivery, persists it, immediately fans out via WS (sub-second, NEVER waiting for AI),
   * scores completed over predictions, triggers async AI commentary, innings summary (G2), and push alerts.
   */
  async bowlDelivery(matchId: string, forcedOutcome?: DeliveryOutcome): Promise<BallEvent> {
    const state = this.states.get(matchId);
    if (!state) throw new Error(`Unknown match: ${matchId}`);

    if (this.processingMatches.has(matchId)) {
      throw new Error('Delivery already in progress, retry momentarily.');
    }
    this.processingMatches.add(matchId);

    try {
      if (state.phase === 'completed') {
        await this.resetMatchCycle(matchId);
      }

      const currentState = this.states.get(matchId)!;
      const outcome = forcedOutcome ?? pickWeightedOutcome(currentState);
      const event = applyDelivery(currentState, outcome);

      // 1. Persist ball + update match seq
      await this.db.run(
        `INSERT INTO balls (
          match_id, seq, cycle, innings, over_number, ball_in_over, display_over,
          is_legal, runs_total, runs_bat, runs_extra, extra_type, is_wicket,
          wicket_kind, dismissed_batter, batter, non_striker, bowler, label,
          score_runs, score_wickets, score_legal_balls, score_overs, score_run_rate,
          target, commentary, commentary_source, event_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          event.matchId,
          event.seq,
          event.cycle,
          event.innings,
          event.over,
          event.ballInOver,
          event.displayOver,
          event.isLegal ? 1 : 0,
          event.runsTotal,
          event.runsBat,
          event.runsExtra,
          event.extraType,
          event.isWicket ? 1 : 0,
          event.wicketKind,
          event.dismissedBatter,
          event.batter,
          event.nonStriker,
          event.bowler,
          event.label,
          event.score.runs,
          event.score.wickets,
          event.score.legalBalls,
          event.score.overs,
          event.score.runRate,
          event.score.target,
          null,
          null,
          JSON.stringify(event),
          event.timestamp,
        ]
      );

      await this.db.run(
        `UPDATE matches SET last_seq = ?, status = 'live', updated_at = ? WHERE id = ?`,
        [event.seq, event.timestamp, event.matchId]
      );

      // 2. IMMEDIATELY fan out the ball event over WebSocket / Redis — AI NEVER blocks the live feed!
      const scoreboard = buildPublicScoreboard(currentState);
      await this.pubsub.publish(event.matchId, {
        ...event,
        scoreboard,
      });

      // 3. Score predictions immediately when an over finishes
      if (event.overCompleted && event.overRuns !== null) {
        void this.scoreOverPredictions(event.matchId, event.cycle, event.innings, event.over, event.overRuns);
      }

      // 4. Async AI commentary (fire-and-forget, broadcasts update on same seq)
      void this.attachCommentaryAsync(event);

      // 5. Async push notification on wickets (Bonus)
      if (event.isWicket) {
        void pushService.notifyWicket(this.db, event);
      }

      // 6. Async AI innings summary with 3 highlights when an innings ends (G2)
      if (event.inningsCompleted) {
        const finishedInnings = event.innings === 1 ? currentState.innings1 : currentState.innings2;
        if (finishedInnings) {
          // Clone shallow snapshot so cycle reset can't mutate while summarizing
          const snapshot = JSON.parse(JSON.stringify(finishedInnings));
          void this.generateAndPublishSummary(event.matchId, event.cycle, snapshot);
        }
      }

      return event;
    } finally {
      this.processingMatches.delete(matchId);
    }
  }

  private async attachCommentaryAsync(event: BallEvent): Promise<void> {
    try {
      const result = await generateBallCommentary(event);
      event.commentary = result.text;
      event.commentarySource = result.source;

      await this.db.run(
        `UPDATE balls SET commentary = ?, commentary_source = ? WHERE match_id = ? AND seq = ?`,
        [result.text, result.source, event.matchId, event.seq]
      );

      await this.pubsub.publish(event.matchId, {
        type: 'commentary',
        matchId: event.matchId,
        seq: event.seq,
        commentary: result.text,
        commentarySource: result.source,
      });
    } catch {
      // Never break live feed
    }
  }

  private async generateAndPublishSummary(
    matchId: string,
    cycle: number,
    inningsSnapshot: MatchRuntimeState['innings1']
  ): Promise<void> {
    try {
      const summary = await generateInningsSummary(matchId, cycle, inningsSnapshot);
      await this.db.run(
        `INSERT INTO innings_summaries (
          id, match_id, cycle, innings, batting_team, runs, wickets, overs,
          headline, highlights_json, provider, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (match_id, cycle, innings) DO NOTHING`,
        [
          summary.id,
          summary.matchId,
          summary.cycle,
          summary.innings,
          summary.battingTeam,
          summary.runs,
          summary.wickets,
          summary.overs,
          summary.headline,
          JSON.stringify(summary.highlights),
          summary.provider,
          summary.createdAt,
        ]
      );

      const currentState = this.states.get(matchId);
      if (currentState && currentState.cycle === cycle) {
        const list = this.summariesCache.get(matchId) ?? [];
        if (!list.some((s) => s.id === summary.id)) {
          list.push(summary);
          this.summariesCache.set(matchId, list);
        }
      }

      await this.pubsub.publish(matchId, {
        type: 'innings_summary',
        matchId,
        summary,
      });
    } catch {
      // Non-critical enhancement
    }
  }

  async scoreOverPredictions(
    matchId: string,
    cycle: number,
    innings: number,
    overNumber: number,
    actualRuns: number
  ): Promise<void> {
    try {
      const pending = await this.db.all<PendingPredictionRow>(
        `SELECT id, user_id, user_name, bucket
         FROM predictions
         WHERE match_id = ? AND cycle = ? AND innings = ? AND over_number = ? AND status = 'pending'`,
        [matchId, cycle, innings, overNumber]
      );

      const now = new Date().toISOString();
      for (const pred of pending) {
        const scored = scorePrediction(pred.bucket, actualRuns);
        await this.db.run(
          `UPDATE predictions
           SET status = ?, actual_runs = ?, actual_bucket = ?, points_awarded = ?, scored_at = ?
           WHERE id = ?`,
          [scored.status, actualRuns, scored.actualBucket, scored.points, now, pred.id]
        );
      }

      const leaderboard = await this.getLeaderboard(matchId);
      await this.pubsub.publish(matchId, {
        type: 'over_complete',
        matchId,
        cycle,
        innings,
        over: overNumber,
        actualRuns,
        scoredCount: pending.length,
        leaderboard,
      });
      await this.pubsub.publish(matchId, {
        type: 'leaderboard',
        matchId,
        leaderboard,
      });
    } catch (err) {
      console.error('[predictions] Scoring failed:', err);
    }
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const rows = await this.db.all<{
      user_id: string;
      user_name: string;
      points: number | string;
      exact_hits: number | string;
      adjacent_hits: number | string;
      total_predictions: number | string;
    }>(
      `SELECT
         user_id,
         MAX(user_name) AS user_name,
         SUM(points_awarded) AS points,
         SUM(CASE WHEN status = 'exact' THEN 1 ELSE 0 END) AS exact_hits,
         SUM(CASE WHEN status = 'adjacent' THEN 1 ELSE 0 END) AS adjacent_hits,
         COUNT(*) AS total_predictions
       FROM predictions
       WHERE match_id = ?
       GROUP BY user_id
       ORDER BY SUM(points_awarded) DESC,
                SUM(CASE WHEN status = 'exact' THEN 1 ELSE 0 END) DESC,
                COUNT(*) ASC,
                MAX(user_name) ASC
       LIMIT 50`,
      [matchId]
    );

    return rows.map((r, i) => {
      const points = Number(r.points ?? 0);
      const exactHits = Number(r.exact_hits ?? 0);
      const adjacentHits = Number(r.adjacent_hits ?? 0);
      const total = Number(r.total_predictions ?? 0);
      const accuracy = total > 0 ? Math.round(((exactHits + adjacentHits * 0.5) / total) * 100) : 0;
      return {
        rank: i + 1,
        userId: r.user_id,
        name: r.user_name,
        points,
        exactHits,
        adjacentHits,
        totalPredictions: total,
        accuracy,
      };
    });
  }

  stopAll(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }
}
