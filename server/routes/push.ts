import { Router } from 'express';
import { PushSubscriptionModel } from '../models.js';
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

    await PushSubscriptionModel.updateOne(
      { endpoint: subscription.endpoint },
      {
        $setOnInsert: {
          endpoint: subscription.endpoint,
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
          userId: req.user?.id ?? null,
          matchId,
          createdAt: new Date().toISOString(),
        },
      },
      { upsert: true }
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
    await PushSubscriptionModel.deleteOne({ endpoint });
    res.json({ subscribed: false });
  } catch (err) {
    console.error('[push/unsubscribe]', err);
    res.status(500).json({ error: 'Failed to remove push subscription.' });
  }
});
