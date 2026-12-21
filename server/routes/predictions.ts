import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db.js';
import { requireAuth } from '../auth.js';
import { isOverLockedForPrediction, isValidBucket } from '../cricket/engine.js';
import type { MatchEngineManager } from '../cricket/simulator.js';

export function createPredictionsRouter(manager: MatchEngineManager): Router {
  const router = Router({ mergeParams: true });

  router.get('/me', requireAuth, async (req, res) => {
    try {
      const matchId = String((req.params as { id?: string }).id ?? '');
      const state = manager.getState(matchId);
      if (!state) {
        res.status(404).json({ error: `Match '${matchId}' not found.` });
        return;
      }

      const db = getDb();
      const rows = await db.all<{
        id: string;
        cycle: number;
        innings: number;
        over_number: number;
        bucket: string;
        status: string;
        actual_runs: number | null;
        actual_bucket: string | null;
        points_awarded: number;
        created_at: string;
        scored_at: string | null;
      }>(
        `SELECT id, cycle, innings, over_number, bucket, status, actual_runs, actual_bucket,
                points_awarded, created_at, scored_at
         FROM predictions
         WHERE match_id = ? AND user_id = ?
         ORDER BY created_at DESC
         LIMIT 40`,
        [matchId, req.user!.id]
      );

      res.json({
        predictions: rows.map((r) => ({
          id: r.id,
          cycle: Number(r.cycle),
          innings: Number(r.innings),
          over: Number(r.over_number),
          bucket: r.bucket,
          status: r.status,
          actualRuns: r.actual_runs,
          actualBucket: r.actual_bucket,
          pointsAwarded: Number(r.points_awarded),
          createdAt: r.created_at,
          scoredAt: r.scored_at,
        })),
      });
    } catch (err) {
      console.error('[predictions/me]', err);
      res.status(500).json({ error: 'Failed to load predictions.' });
    }
  });

  router.post('/', requireAuth, async (req, res) => {
    try {
      const matchId = String((req.params as { id?: string }).id ?? '');
      const state = manager.getState(matchId);
      if (!state) {
        res.status(404).json({ error: `Match '${matchId}' not found.` });
        return;
      }

      const innings = Number(req.body?.innings);
      const over = Number(req.body?.over);
      const bucket = req.body?.bucket;

      if (!Number.isInteger(innings) || (innings !== 1 && innings !== 2)) {
        res.status(400).json({ error: 'Innings must be 1 or 2.' });
        return;
      }
      if (!Number.isInteger(over) || over < 1 || over > state.match.oversLimit) {
        res.status(400).json({ error: `Over must be an integer between 1 and ${state.match.oversLimit}.` });
        return;
      }
      if (!isValidBucket(bucket)) {
        res.status(400).json({ error: "Bucket must be one of '0-5', '6-10', or '11+'." });
        return;
      }

      const lockCheck = isOverLockedForPrediction(state, innings, over);
      if (lockCheck.locked) {
        res.status(409).json({ error: lockCheck.reason || 'Predictions for this over are locked.' });
        return;
      }

      const db = getDb();
      const existing = await db.get<{ id: string }>(
        `SELECT id FROM predictions
         WHERE match_id = ? AND cycle = ? AND user_id = ? AND innings = ? AND over_number = ?`,
        [matchId, state.cycle, req.user!.id, innings, over]
      );
      if (existing) {
        res.status(409).json({ error: `You already submitted a prediction for Innings ${innings}, Over ${over}.` });
        return;
      }

      const prediction = {
        id: `prd_${crypto.randomUUID().slice(0, 12)}`,
        matchId,
        cycle: state.cycle,
        userId: req.user!.id,
        userName: req.user!.name,
        innings,
        over,
        bucket,
        status: 'pending',
        actualRuns: null,
        actualBucket: null,
        pointsAwarded: 0,
        createdAt: new Date().toISOString(),
      };

      await db.run(
        `INSERT INTO predictions (
          id, match_id, cycle, user_id, user_name, innings, over_number, bucket,
          status, points_awarded, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?)`,
        [
          prediction.id,
          prediction.matchId,
          prediction.cycle,
          prediction.userId,
          prediction.userName,
          prediction.innings,
          prediction.over,
          prediction.bucket,
          prediction.createdAt,
        ]
      );

      res.status(201).json({ prediction });
    } catch (err: unknown) {
      const msg = (err as Error)?.message || '';
      if (msg.toLowerCase().includes('unique') || msg.toLowerCase().includes('duplicate')) {
        res.status(409).json({ error: 'Duplicate prediction for this over is not allowed.' });
        return;
      }
      console.error('[predictions/post]', err);
      res.status(500).json({ error: 'Failed to submit prediction.' });
    }
  });

  return router;
}
