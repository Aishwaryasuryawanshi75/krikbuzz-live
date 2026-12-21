import { Router } from 'express';
import { getDb } from '../db.js';
import { MATCHES } from '../cricket/data.js';
import type { MatchEngineManager } from '../cricket/simulator.js';
import { rowToBallEvent, type BallRowDb } from '../hub/ws.js';

export function createMatchesRouter(manager: MatchEngineManager): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const list = MATCHES.map((m) => {
      const scoreboard = manager.getScoreboard(m.id);
      return {
        id: m.id,
        title: m.title,
        shortTitle: m.shortTitle,
        series: m.series,
        venue: m.venue,
        format: m.format,
        oversLimit: m.oversLimit,
        status: m.id === 'demo' ? 'live' : m.status,
        paused: manager.isPaused(m.id),
        scoreboard,
      };
    });
    res.json({ matches: list });
  });

  router.get('/:id', (req, res) => {
    const matchId = req.params.id;
    const scoreboard = manager.getScoreboard(matchId);
    if (!scoreboard) {
      res.status(404).json({ error: `Match '${matchId}' not found.` });
      return;
    }
    res.json({
      match: scoreboard,
      paused: manager.isPaused(matchId),
      summaries: manager.getSummaries(matchId),
    });
  });

  router.get('/:id/balls', async (req, res) => {
    try {
      const matchId = req.params.id;
      if (!manager.getState(matchId)) {
        res.status(404).json({ error: `Match '${matchId}' not found.` });
        return;
      }

      const rawSince = req.query.since;
      const parsedSince = typeof rawSince === 'string' ? Number.parseInt(rawSince, 10) : 0;
      const since = Number.isFinite(parsedSince) && parsedSince >= 0 ? parsedSince : 0;

      const db = getDb();
      const rows = await db.all<BallRowDb>(
        `SELECT match_id, seq, event_json, commentary, commentary_source
         FROM balls
         WHERE match_id = ? AND seq > ?
         ORDER BY seq ASC`,
        [matchId, since]
      );

      const balls = rows.map(rowToBallEvent);
      res.json({ balls, since, lastSeq: balls.length > 0 ? balls[balls.length - 1].seq : since });
    } catch (err) {
      console.error('[matches/balls]', err);
      res.status(500).json({ error: 'Failed to fetch balls.' });
    }
  });

  router.get('/:id/leaderboard', async (req, res) => {
    try {
      const matchId = req.params.id;
      if (!manager.getState(matchId)) {
        res.status(404).json({ error: `Match '${matchId}' not found.` });
        return;
      }
      const leaderboard = await manager.getLeaderboard(matchId);
      res.json({ leaderboard });
    } catch (err) {
      console.error('[matches/leaderboard]', err);
      res.status(500).json({ error: 'Failed to load leaderboard.' });
    }
  });

  router.get('/:id/summaries', (req, res) => {
    const matchId = req.params.id;
    if (!manager.getState(matchId)) {
      res.status(404).json({ error: `Match '${matchId}' not found.` });
      return;
    }
    res.json({ summaries: manager.getSummaries(matchId) });
  });

  return router;
}
