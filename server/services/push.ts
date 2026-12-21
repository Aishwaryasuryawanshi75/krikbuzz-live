import webpush from 'web-push';
import { config } from '../config.js';
import { PushSubscriptionModel, type PushSubscriptionDoc } from '../models.js';
import type { BallEvent } from '../cricket/engine.js';

class PushNotificationService {
  private publicKey = '';
  private configured = false;

  init(): void {
    try {
      if (config.vapidPublicKey && config.vapidPrivateKey) {
        this.publicKey = config.vapidPublicKey;
        webpush.setVapidDetails(config.vapidSubject, config.vapidPublicKey, config.vapidPrivateKey);
      } else {
        const keys = webpush.generateVAPIDKeys();
        this.publicKey = keys.publicKey;
        webpush.setVapidDetails(config.vapidSubject, keys.publicKey, keys.privateKey);
      }
      this.configured = true;
    } catch (err) {
      console.warn('[push] Web Push unavailable:', (err as Error).message);
      this.configured = false;
    }
  }

  getPublicKey(): string {
    return this.publicKey;
  }

  isConfigured(): boolean {
    return this.configured;
  }

  async notifyWicket(ball: BallEvent): Promise<void> {
    if (!this.configured || !ball.isWicket) return;
    try {
      const subs = await PushSubscriptionModel.find(
        { $or: [{ matchId: null }, { matchId: ball.matchId }] },
        { _id: 0, endpoint: 1, p256dh: 1, auth: 1 }
      ).lean<Array<Pick<PushSubscriptionDoc, 'endpoint' | 'p256dh' | 'auth'>>>();

      if (subs.length === 0) return;

      const payload = JSON.stringify({
        title: `WICKET! ${ball.battingTeam} ${ball.score.runs}/${ball.score.wickets}`,
        body: `${ball.dismissedBatter || ball.batter} ${ball.wicketKind || 'out'} b ${ball.bowler} (${ball.displayOver} ov)`,
        url: '/',
        tag: `wicket-${ball.matchId}-${ball.seq}`,
      });

      await Promise.allSettled(
        subs.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              payload
            );
          } catch (err: unknown) {
            const statusCode = (err as { statusCode?: number }).statusCode;
            if (statusCode === 404 || statusCode === 410) {
              await PushSubscriptionModel.deleteOne({ endpoint: sub.endpoint });
            }
          }
        })
      );
    } catch {
      // Never disrupt live match feed
    }
  }
}

export const pushService = new PushNotificationService();
