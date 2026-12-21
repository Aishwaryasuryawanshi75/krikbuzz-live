import 'dotenv/config';
import crypto from 'node:crypto';

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

function parseIntOr(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

const envJwtSecret = process.env.JWT_SECRET?.trim();
const isProd = process.env.NODE_ENV === 'production';

if (!envJwtSecret && isProd) {
  console.warn('[config] WARNING: JWT_SECRET not set in production. Using an ephemeral random secret — tokens will reset on restart.');
}

export const config = {
  port: parseIntOr(process.env.PORT, 3001),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  corsOrigin: process.env.CORS_ORIGIN || '*',
  jwtSecret: envJwtSecret || crypto.randomBytes(32).toString('hex'),
  jwtExpiresInSec: parseIntOr(process.env.JWT_EXPIRES_IN_SEC, 60 * 60 * 24 * 7), // 7 days

  adminEmail: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase().trim(),
  adminPassword: process.env.ADMIN_PASSWORD || 'Admin@123',
  adminName: process.env.ADMIN_NAME || 'Match Admin',

  // MongoDB (MERN Stack): use MongoDB Atlas free M0 URI in production
  mongodbUri: process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/krikbuzz-live',

  // Redis Pub/Sub (G1: scale WebSocket hub across multiple instances)
  redisUrl: process.env.REDIS_URL?.trim() || '',

  simulatorEnabled: parseBool(process.env.SIMULATOR_ENABLED, true),
  simulatorIntervalMs: Math.min(Math.max(parseIntOr(process.env.SIMULATOR_INTERVAL_MS, 2500), 200), 3000),
  inningsBreakMs: parseIntOr(process.env.INNINGS_BREAK_MS, 8000),
  matchResetBreakMs: parseIntOr(process.env.MATCH_RESET_BREAK_MS, 10000),

  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-2.0-flash',
  groqApiKey: process.env.GROQ_API_KEY?.trim() || '',
  groqModel: process.env.GROQ_MODEL?.trim() || 'llama-3.1-8b-instant',
  openRouterApiKey: process.env.OPENROUTER_API_KEY?.trim() || '',
  openRouterModel: process.env.OPENROUTER_MODEL?.trim() || 'meta-llama/llama-3.1-8b-instruct:free',

  vapidPublicKey: process.env.VAPID_PUBLIC_KEY?.trim() || '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY?.trim() || '',
  vapidSubject: process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@krikbuzz.live',
};
