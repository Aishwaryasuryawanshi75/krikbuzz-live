import crypto from 'node:crypto';
import { hashPassword } from './auth.js';
import { config } from './config.js';
import { MATCHES } from './cricket/data.js';
import {
  UserModel,
  MatchModel,
  BallModel,
  PredictionModel,
  ChatMessageModel,
  InningsSummaryModel,
  PushSubscriptionModel,
} from './models.js';

export async function initSchema(): Promise<void> {
  // Ensure unique & query indexes are created before accepting traffic
  await Promise.all([
    UserModel.syncIndexes(),
    MatchModel.syncIndexes(),
    BallModel.syncIndexes(),
    PredictionModel.syncIndexes(),
    ChatMessageModel.syncIndexes(),
    InningsSummaryModel.syncIndexes(),
    PushSubscriptionModel.syncIndexes(),
  ]);
}

export async function seedInitialData(): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();

  // Seed admin user idempotently
  await UserModel.updateOne(
    { email: config.adminEmail },
    {
      $setOnInsert: {
        id: `usr_${crypto.randomUUID().slice(0, 12)}`,
        email: config.adminEmail,
        name: config.adminName,
        passwordHash: hashPassword(config.adminPassword),
        role: 'admin',
        createdAt: now,
      },
    },
    { upsert: true }
  );

  // Seed friendly demo fan account for HR walkthroughs
  await UserModel.updateOne(
    { email: 'fan@krikbuzz.live' },
    {
      $setOnInsert: {
        id: 'usr_demofan001',
        email: 'fan@krikbuzz.live',
        name: 'Rohit Fan',
        passwordHash: hashPassword('Fan@123'),
        role: 'fan',
        createdAt: now,
      },
    },
    { upsert: true }
  );

  // Seed matches idempotently
  for (const match of MATCHES) {
    await MatchModel.updateOne(
      { id: match.id },
      {
        $setOnInsert: {
          id: match.id,
          title: match.title,
          shortTitle: match.shortTitle,
          series: match.series,
          venue: match.venue,
          format: match.format,
          oversLimit: match.oversLimit,
          status: match.status,
          teamA: match.teamA,
          teamB: match.teamB,
          currentCycle: 1,
          lastSeq: 0,
          updatedAt: nowIso,
        },
      },
      { upsert: true }
    );
  }
}
