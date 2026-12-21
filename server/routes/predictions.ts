import crypto from 'node:crypto';
import { Router } from 'express';
import { PredictionModel, type PredictionDoc } from '../models.js';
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

      const docs = await PredictionModel.find(
        { matchId, userId: req.user!.id },
        { _id: 0 }
      )
        .sort({ createdAt: -1 })
        .limit(40)
        .lean<PredictionDoc[]>();

      res.json({
        predictions: docs.map((r) => ({
          id: r.id,
          cycle: r.cycle,
          innings: r.innings,
          over: r.overNumber,
          bucket: r.bucket,
          status: r.status,
          actualRuns: r.actualRuns ?? null,
          actualBucket: r.actualBucket ?? null,
          pointsAwarded: r.pointsAwarded,
          createdAt: r.createdAt,
          scoredAt: r.scoredAt ?? null,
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

      const existing = await PredictionModel.findOne(
        { matchId, cycle: state.cycle, userId: req.user!.id, innings, overNumber: over },
        { _id: 1 }
      ).lean();

      if (existing) {
        res.status(409).json({ error: `You already submitted a prediction for Innings ${innings}, Over ${over}.` });
        return;
      }

      const createdAt = new Date().toISOString();
      const id = `prd_${crypto.randomUUID().slice(0, 12)}`;

      await PredictionModel.create({
        id,
        matchId,
        cycle: state.cycle,
        userId: req.user!.id,
        userName: req.user!.name,
        innings,
        overNumber: over,
        bucket,
        status: 'pending',
        actualRuns: null,
        actualBucket: null,
        pointsAwarded: 0,
        createdAt,
        scoredAt: null,
      });

      res.status(201).json({
        prediction: {
          id,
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
          createdAt,
        },
      });
    } catch (err: unknown) {
      if ((err as { code?: number })?.code === 11000) {
        res.status(409).json({ error: 'Duplicate prediction for this over is not allowed.' });
        return;
      }
      console.error('[predictions/post]', err);
      res.status(500).json({ error: 'Failed to submit prediction.' });
    }
  });

  return router;
}
