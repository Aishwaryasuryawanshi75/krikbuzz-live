import { Router } from 'express';
import { getDb } from '../db.js';
import { optionalAuth } from '../auth.js';
import { pushService } from '../services/push.js';

export const pushRouter = Router();

pushRouter.get('/vapid-public-key', (_req, res) => {
  res.json({
    configured: pushService.isConfigured(),
    publicKey: pushService.getPublicKey(),
  });
});

pushRouter.post('/subscribe', optionalAuth, async (req, res) => {
  try {
    const subscription = req.body?.subscription;
    const matchId = typeof req.body?.matchId === 'string' ? req.body.matchId : 'demo';

    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
      res.status(400).json({ error: 'Invalid push subscription object.' });
      return;
    }

    const db = getDb();
    await db.run(
      `INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_id, match_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO NOTHING`,
      [
        subscription.endpoint,
        subscription.keys.p256dh,
        subscription.keys.auth,
        req.user?.id ?? null,
        matchId,
        new Date().toISOString(),
      ]
    );

    res.status(201).json({ subscribed: true });
  } catch (err) {
    console.error('[push/subscribe]', err);
    res.status(500).json({ error: 'Failed to save push subscription.' });
  }
});

pushRouter.post('/unsubscribe', async (req, res) => {
  try {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
    if (!endpoint) {
      res.status(400).json({ error: 'Endpoint is required.' });
      return;
    }
    const db = getDb();
    await db.run('DELETE FROM push_subscriptions WHERE endpoint = ?', [endpoint]);
    res.json({ subscribed: false });
  } catch (err) {
    console.error('[push/unsubscribe]', err);
    res.status(500).json({ error: 'Failed to remove push subscription.' });
  }
});
