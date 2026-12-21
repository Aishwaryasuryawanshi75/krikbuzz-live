import crypto from 'node:crypto';
import { Router } from 'express';
import { ChatMessageModel, type ChatMessageDoc } from '../models.js';
import { requireAuth } from '../auth.js';
import { moderateChatMessage } from '../ai/moderation.js';
import { SlidingWindowRateLimiter } from '../services/rateLimit.js';
import type { MatchPubSub } from '../hub/pubsub.js';
import type { MatchEngineManager } from '../cricket/simulator.js';

// M5 requirement: 5 messages per 10 seconds per user
const chatRateLimiter = new SlidingWindowRateLimiter(5, 10_000);
// Protective ceiling so abusive floods can't DoS external LLM moderation
const moderationShieldLimiter = new SlidingWindowRateLimiter(20, 10_000);

export function createChatRouter(manager: MatchEngineManager, pubsub: MatchPubSub): Router {
  const router = Router({ mergeParams: true });

  router.get('/', async (req, res) => {
    try {
      const matchId = String((req.params as { id?: string }).id ?? '');
      if (!manager.getState(matchId)) {
        res.status(404).json({ error: `Match '${matchId}' not found.` });
        return;
      }
      const docs = await ChatMessageModel.find({ matchId }, { _id: 0 })
        .sort({ createdAt: -1 })
        .limit(60)
        .lean<ChatMessageDoc[]>();

      res.json({
        messages: docs.reverse().map((r) => ({
          id: r.id,
          matchId: r.matchId,
          userId: r.userId,
          userName: r.userName,
          userRole: r.userRole,
          text: r.text,
          createdAt: r.createdAt,
        })),
      });
    } catch (err) {
      console.error('[chat/get]', err);
      res.status(500).json({ error: 'Failed to load chat history.' });
    }
  });

  router.post('/', requireAuth, async (req, res) => {
    try {
      const matchId = String((req.params as { id?: string }).id ?? '');
      if (!manager.getState(matchId)) {
        res.status(404).json({ error: `Match '${matchId}' not found.` });
        return;
      }

      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!text) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }
      if (text.length > 280) {
        res.status(400).json({ error: 'Message must be 280 characters or fewer.' });
        return;
      }

      // Protective anti-flood shield before calling moderation
      const shield = moderationShieldLimiter.check(`shield:${matchId}:${req.user!.id}`);
      if (!shield.allowed) {
        res.setHeader('Retry-After', String(shield.retryAfterSec));
        res.status(429).json({
          error: `Too many requests. Please slow down and try again in ${shield.retryAfterSec}s.`,
          retryAfterSec: shield.retryAfterSec,
        });
        return;
      }

      // AI moderation check — blocks abuse with HTTP 422 (does not consume clean-message quota)
      const mod = await moderateChatMessage(text);
      if (!mod.allowed) {
        res.status(422).json({
          error: 'Message blocked by AI moderation.',
          reason: mod.reason || 'Content violates community guidelines.',
        });
        return;
      }

      // Enforce 5 accepted messages per 10 seconds per user
      const limit = chatRateLimiter.check(`${matchId}:${req.user!.id}`);
      if (!limit.allowed) {
        res.setHeader('Retry-After', String(limit.retryAfterSec));
        res.status(429).json({
          error: `Rate limit exceeded: max 5 messages per 10 seconds. Try again in ${limit.retryAfterSec}s.`,
          retryAfterSec: limit.retryAfterSec,
        });
        return;
      }

      const message = {
        id: `msg_${crypto.randomUUID().slice(0, 12)}`,
        matchId,
        userId: req.user!.id,
        userName: req.user!.name,
        userRole: req.user!.role,
        text,
        createdAt: new Date().toISOString(),
      };

      await ChatMessageModel.create(message);

      await pubsub.publish(matchId, {
        type: 'chat',
        matchId,
        message,
      });

      res.status(201).json({ message, remainingInWindow: limit.remaining });
    } catch (err) {
      console.error('[chat/post]', err);
      res.status(500).json({ error: 'Failed to send message.' });
    }
  });

  return router;
}
