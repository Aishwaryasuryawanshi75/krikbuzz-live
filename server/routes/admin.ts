import { Router } from 'express';
import { requireAdmin } from '../auth.js';
import type { DeliveryOutcome } from '../cricket/engine.js';
import type { MatchEngineManager } from '../cricket/simulator.js';

const VALID_OUTCOMES = new Set<DeliveryOutcome>(['0', '1', '2', '3', '4', '6', 'W', 'WD', 'NB']);

export function createSimulateRouter(manager: MatchEngineManager): Router {
  const router = Router({ mergeParams: true });

  // Admin-only endpoint (required contract)
  router.post('/', requireAdmin, async (req, res) => {
    try {
      const matchId = String((req.params as { id?: string }).id ?? '');
      if (!manager.getState(matchId)) {
        res.status(404).json({ error: `Match '${matchId}' not found.` });
        return;
      }

      const action = typeof req.body?.action === 'string' ? req.body.action : 'ball';

      if (action === 'pause') {
        manager.pause(matchId);
        res.json({ status: 'paused', paused: true, scoreboard: manager.getScoreboard(matchId) });
        return;
      }

      if (action === 'resume') {
        manager.resume(matchId);
        res.json({ status: 'running', paused: false, scoreboard: manager.getScoreboard(matchId) });
        return;
      }

      if (action === 'reset') {
        const scoreboard = await manager.resetMatchCycle(matchId);
        res.json({ status: 'reset', scoreboard });
        return;
      }

      const rawOutcome = req.body?.outcome;
      let outcome: DeliveryOutcome | undefined;
      if (rawOutcome !== undefined && rawOutcome !== null && rawOutcome !== '') {
        const upper = String(rawOutcome).toUpperCase() as DeliveryOutcome;
        if (!VALID_OUTCOMES.has(upper)) {
          res.status(400).json({ error: `Invalid outcome '${rawOutcome}'. Allowed: 0, 1, 2, 3, 4, 6, W, WD, NB.` });
          return;
        }
        outcome = upper;
      }

      const ball = await manager.bowlDelivery(matchId, outcome);
      res.json({
        status: 'simulated',
        ball,
        scoreboard: manager.getScoreboard(matchId),
      });
    } catch (err) {
      console.error('[simulate]', err);
      res.status(500).json({ error: (err as Error).message || 'Simulation failed.' });
    }
  });

  return router;
}
