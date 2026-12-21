import webpush from 'web-push';
import { config } from '../config.js';
import type { Database } from '../db.js';
import type { BallEvent } from '../cricket/engine.js';

interface PushRow {
  endpoint: string;
  p256dh: string;
  auth: string;
}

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

  async notifyWicket(db: Database, ball: BallEvent): Promise<void> {
    if (!this.configured || !ball.isWicket) return;
    try {
      const subs = await db.all<PushRow>(
        `SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE match_id IS NULL OR match_id = ?`,
        [ball.matchId]
      );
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
              await db.run('DELETE FROM push_subscriptions WHERE endpoint = ?', [sub.endpoint]);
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
