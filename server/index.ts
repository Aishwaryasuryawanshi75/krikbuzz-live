import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { initDb, closeDb } from './db.js';
import { initSchema, seedInitialData } from './schema.js';
import { MatchPubSub } from './hub/pubsub.js';
import { MatchWebSocketHub } from './hub/ws.js';
import { MatchEngineManager } from './cricket/simulator.js';
import { getActiveAiProvider } from './ai/providers.js';
import { pushService } from './services/push.js';
import { authRouter } from './routes/auth.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { createChatRouter } from './routes/chat.js';
import { createAskRouter } from './routes/ask.js';
import { createSimulateRouter } from './routes/admin.js';
import { pushRouter } from './routes/push.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface ServerInstance {
  app: express.Express;
  server: http.Server;
  manager: MatchEngineManager;
  hub: MatchWebSocketHub;
  pubsub: MatchPubSub;
  close(): Promise<void>;
}

export async function createKrikbuzzServer(options?: {
  sqlitePath?: string;
  databaseUrl?: string;
  enableSimulator?: boolean;
}): Promise<ServerInstance> {
  const db = await initDb({
    sqlitePath: options?.sqlitePath,
    databaseUrl: options?.databaseUrl,
  });
  await initSchema(db);
  await seedInitialData(db);

  const pubsub = new MatchPubSub();
  await pubsub.init();

  pushService.init();

  const manager = new MatchEngineManager(db, pubsub);
  await manager.init();

  const app = express();
  app.set('trust proxy', 1);
  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const server = http.createServer(app);
  const hub = new MatchWebSocketHub(server, db, pubsub, (matchId) => manager.getScoreboard(matchId));

  // Required contract: GET /api/health -> { "status": "ok" }
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      uptimeSec: Math.floor(process.uptime()),
      database: db.dialect,
      redis: pubsub.isRedisEnabled(),
      aiProvider: getActiveAiProvider(),
      wsClients: hub.getConnectedCount(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/matches', createMatchesRouter(manager));
  app.use('/api/matches/:id/predictions', createPredictionsRouter(manager));
  app.use('/api/matches/:id/chat', createChatRouter(manager, pubsub));
  app.use('/api/matches/:id/ask', createAskRouter(manager));
  app.use('/api/matches/:id/simulate', createSimulateRouter(manager));
  app.use('/api/push', pushRouter);

  // Serve built React SPA in production (single URL deploy!)
  const clientDist = path.resolve(__dirname, '../dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Fallback JSON 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Error handler
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[express] Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  if (options?.enableSimulator ?? config.simulatorEnabled) {
    manager.startDemoSimulator();
  }

  async function close(): Promise<void> {
    manager.stopAll();
    hub.close();
    await pubsub.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDb();
  }

  return { app, server, manager, hub, pubsub, close };
}

// Direct entrypoint
const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  createKrikbuzzServer()
    .then(({ server }) => {
      server.listen(config.port, '0.0.0.0', () => {
        console.log(`🏏 Krikbuzz Live listening on http://localhost:${config.port}`);
        console.log(`   WebSocket hub ready at ws://localhost:${config.port}/ws?matchId=demo&since=0`);
        console.log(`   AI provider: ${getActiveAiProvider()}`);
      });
    })
    .catch((err) => {
      console.error('Fatal startup error:', err);
      process.exit(1);
    });
}
