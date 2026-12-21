import type { MatchPubSub } from '../hub/pubsub.js';
import { config } from '../config.js';
import {
  BallModel,
  InningsSummaryModel,
  MatchModel,
  PredictionModel,
  type BallDoc,
  type InningsSummaryDoc,
  type MatchDoc,
  type PredictionDoc,
} from '../models.js';
import { MATCHES, getMatchConfig, type MatchConfig } from './data.js';
import {
  applyDelivery,
  buildFactSheet,
  buildPublicScoreboard,
  createMatchState,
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
  private pubsub: MatchPubSub;
  private states = new Map<string, MatchRuntimeState>();
  private timers = new Map<string, NodeJS.Timeout>();
  private pausedMatches = new Set<string>();
  private processingMatches = new Set<string>();
  private summariesCache = new Map<string, InningsSummaryPayload[]>();

  constructor(pubsub: MatchPubSub) {
    this.pubsub = pubsub;
  }

  async init(): Promise<void> {
    for (const match of MATCHES) {
      await this.hydrateMatch(match);
    }

    for (const match of MATCHES) {
      const state = this.states.get(match.id);
      if (!state) continue;
      const docs = await InningsSummaryModel.find({
        matchId: match.id,
        cycle: state.cycle,
      })
        .sort({ innings: 1 })
        .lean<InningsSummaryDoc[]>();

      this.summariesCache.set(
        match.id,
        docs.map((r) => ({
          id: r.id,
          matchId: r.matchId,
          cycle: r.cycle,
          innings: r.innings as 1 | 2,
          battingTeam: r.battingTeam,
          runs: r.runs,
          wickets: r.wickets,
          overs: r.overs,
          headline: r.headline,
          highlights: r.highlights,
          provider: r.provider as InningsSummaryPayload['provider'],
          createdAt: r.createdAt,
        }))
      );
    }
  }

  private async hydrateMatch(match: MatchConfig): Promise<void> {
    const doc = await MatchModel.findOne(
      { id: match.id },
      { _id: 0, id: 1, currentCycle: 1, lastSeq: 1 }
    ).lean<Pick<MatchDoc, 'id' | 'currentCycle' | 'lastSeq'> | null>();

    const cycle = doc?.currentCycle ?? 1;
    const dbLastSeq = doc?.lastSeq ?? 0;

    const ballDocs = await BallModel.find(
      { matchId: match.id, cycle },
      { _id: 0, seq: 1, event: 1, commentary: 1, commentarySource: 1 }
    )
      .sort({ seq: 1 })
      .lean<Array<Pick<BallDoc, 'seq' | 'event' | 'commentary' | 'commentarySource'>>>();

    if (ballDocs.length === 0) {
      this.states.set(match.id, createMatchState(match, cycle, dbLastSeq));
      return;
    }

    const replayInput = ballDocs.map((r) => {
      const ev = r.event as BallEvent;
      return {
        seq: Number(r.seq),
        outcome: ev.outcome,
        timestamp: ev.timestamp,
        commentary: r.commentary ?? null,
        commentarySource: r.commentarySource ?? null,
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

    await MatchModel.updateOne(
      { id: matchId },
      {
        $set: {
          currentCycle: nextCycle,
          lastSeq: keepSeq,
          status: 'live',
          updatedAt: nextState.updatedAt,
        },
      }
    );

    // Keep demo collection lean while preserving recent replay window (last 180 balls)
    if (keepSeq > 300) {
      await BallModel.deleteMany({ matchId, seq: { $lt: keepSeq - 180 } });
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
   * Bowls one delivery, persists to MongoDB, immediately fans out via WS/Redis (AI never blocks),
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

      // 1. Persist ball + update match seq in MongoDB
      await BallModel.create({
        matchId: event.matchId,
        seq: event.seq,
        cycle: event.cycle,
        innings: event.innings,
        overNumber: event.over,
        ballInOver: event.ballInOver,
        displayOver: event.displayOver,
        isLegal: event.isLegal,
        outcome: event.outcome,
        label: event.label,
        runsTotal: event.runsTotal,
        runsBat: event.runsBat,
        runsExtra: event.runsExtra,
        extraType: event.extraType,
        isWicket: event.isWicket,
        wicketKind: event.wicketKind,
        dismissedBatter: event.dismissedBatter,
        batter: event.batter,
        nonStriker: event.nonStriker,
        bowler: event.bowler,
        scoreRuns: event.score.runs,
        scoreWickets: event.score.wickets,
        scoreLegalBalls: event.score.legalBalls,
        scoreOvers: event.score.overs,
        scoreRunRate: event.score.runRate,
        target: event.score.target,
        commentary: null,
        commentarySource: null,
        event,
        createdAt: event.timestamp,
      });

      await MatchModel.updateOne(
        { id: event.matchId },
        { $set: { lastSeq: event.seq, status: 'live', updatedAt: event.timestamp } }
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
        void pushService.notifyWicket(event);
      }

      // 6. Async AI innings summary with 3 highlights when an innings ends (G2)
      if (event.inningsCompleted) {
        const finishedInnings = event.innings === 1 ? currentState.innings1 : currentState.innings2;
        if (finishedInnings) {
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

      await BallModel.updateOne(
        { matchId: event.matchId, seq: event.seq },
        {
          $set: {
            commentary: result.text,
            commentarySource: result.source,
            'event.commentary': result.text,
            'event.commentarySource': result.source,
          },
        }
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
      await InningsSummaryModel.updateOne(
        { matchId: summary.matchId, cycle: summary.cycle, innings: summary.innings },
        { $setOnInsert: summary },
        { upsert: true }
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
      const pending = await PredictionModel.find(
        { matchId, cycle, innings, overNumber, status: 'pending' },
        { _id: 0, id: 1, bucket: 1 }
      ).lean<Array<Pick<PredictionDoc, 'id' | 'bucket'>>>();

      const now = new Date().toISOString();
      for (const pred of pending) {
        const scored = scorePrediction(pred.bucket as PredictionBucket, actualRuns);
        await PredictionModel.updateOne(
          { id: pred.id },
          {
            $set: {
              status: scored.status,
              actualRuns,
              actualBucket: scored.actualBucket,
              pointsAwarded: scored.points,
              scoredAt: now,
            },
          }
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
    const rows = await PredictionModel.aggregate<{
      _id: string;
      name: string;
      points: number;
      exactHits: number;
      adjacentHits: number;
      totalPredictions: number;
    }>([
      { $match: { matchId } },
      {
        $group: {
          _id: '$userId',
          name: { $last: '$userName' },
          points: { $sum: '$pointsAwarded' },
          exactHits: { $sum: { $cond: [{ $eq: ['$status', 'exact'] }, 1, 0] } },
          adjacentHits: { $sum: { $cond: [{ $eq: ['$status', 'adjacent'] }, 1, 0] } },
          totalPredictions: { $sum: 1 },
        },
      },
      { $sort: { points: -1, exactHits: -1, totalPredictions: 1, name: 1 } },
      { $limit: 50 },
    ]);

    return rows.map((r, i) => {
      const accuracy =
        r.totalPredictions > 0
          ? Math.round(((r.exactHits + r.adjacentHits * 0.5) / r.totalPredictions) * 100)
          : 0;
      return {
        rank: i + 1,
        userId: r._id,
        name: r.name,
        points: r.points,
        exactHits: r.exactHits,
        adjacentHits: r.adjacentHits,
        totalPredictions: r.totalPredictions,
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
