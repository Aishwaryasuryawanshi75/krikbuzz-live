import { Router } from 'express';
import { optionalAuth } from '../auth.js';
import { askTheMatch } from '../ai/ask.js';
import { SlidingWindowRateLimiter } from '../services/rateLimit.js';
import type { MatchEngineManager } from '../cricket/simulator.js';

const askRateLimiter = new SlidingWindowRateLimiter(15, 60_000);

export function createAskRouter(manager: MatchEngineManager): Router {
  const router = Router({ mergeParams: true });

  router.post('/', optionalAuth, async (req, res) => {
    try {
      const matchId = String((req.params as { id?: string }).id ?? '');
      const facts = manager.getFactSheet(matchId);
      if (!facts) {
        res.status(404).json({ error: `Match '${matchId}' not found.` });
        return;
      }

      const key = req.user?.id || req.ip || 'anon';
      const limit = askRateLimiter.check(`ask:${key}`);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSec));
        res.status(429).json({ error: 'Too many questions. Please wait a moment and try again.' });
        return;
      }

      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      if (!question) {
        res.status(400).json({ error: 'Please provide a question.' });
        return;
      }
      if (question.length > 300) {
        res.status(400).json({ error: 'Question must be 300 characters or fewer.' });
        return;
      }

      const result = await askTheMatch(question, facts);
      res.json({
        answer: result.answer,
        grounded: result.grounded,
        refused: result.refused,
        provider: result.provider,
        ...(result.guardrailNote ? { guardrailNote: result.guardrailNote } : {}),
      });
    } catch (err) {
      console.error('[ask/post]', err);
      res.status(500).json({ error: 'Failed to answer match question.' });
    }
  });

  return router;
}
