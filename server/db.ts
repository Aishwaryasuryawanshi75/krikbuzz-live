import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { config } from './config.js';

export type DbDialect = 'sqlite' | 'postgres';
export type SqlParam = string | number | boolean | null;

export interface RunResult {
  changes: number;
}

export interface Database {
  dialect: DbDialect;
  get<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  run(sql: string, params?: SqlParam[]): Promise<RunResult>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

function toPgParams(sql: string): string {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

function normalizeSqliteParams(params: SqlParam[]): Array<string | number | null> {
  return params.map((p) => {
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

async function createSqliteDb(filePath: string): Promise<Database> {
  if (filePath !== ':memory:') {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }
  const sqliteMod = (await import('node:sqlite')) as unknown as {
    DatabaseSync: new (filename: string) => {
      exec(sql: string): void;
      prepare(sql: string): {
        get(...params: Array<string | number | null>): unknown;
        all(...params: Array<string | number | null>): unknown[];
        run(...params: Array<string | number | null>): { changes?: number | bigint };
      };
      close(): void;
    };
  };

  const conn = new sqliteMod.DatabaseSync(filePath);
  if (filePath !== ':memory:') {
    conn.exec('PRAGMA journal_mode = WAL;');
  }
  conn.exec('PRAGMA busy_timeout = 5000;');
  conn.exec('PRAGMA foreign_keys = ON;');

  return {
    dialect: 'sqlite',
    async get<T>(sql: string, params: SqlParam[] = []): Promise<T | undefined> {
      const row = conn.prepare(sql).get(...normalizeSqliteParams(params));
      return (row as T | undefined) ?? undefined;
    },
    async all<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      return conn.prepare(sql).all(...normalizeSqliteParams(params)) as T[];
    },
    async run(sql: string, params: SqlParam[] = []): Promise<RunResult> {
      const res = conn.prepare(sql).run(...normalizeSqliteParams(params));
      return { changes: Number(res.changes ?? 0) };
    },
    async exec(sql: string): Promise<void> {
      conn.exec(sql);
    },
    async close(): Promise<void> {
      conn.close();
    },
  };
}

async function createPostgresDb(connectionString: string): Promise<Database> {
  const needsSsl =
    !connectionString.includes('localhost') &&
    !connectionString.includes('127.0.0.1') &&
    !connectionString.includes('@postgres');

  const pool = new pg.Pool({
    connectionString,
    ssl: needsSsl ? { rejectUnauthorized: false } : false,
    max: 15,
    idleTimeoutMillis: 30_000,
  });

  await pool.query('SELECT 1');

  return {
    dialect: 'postgres',
    async get<T>(sql: string, params: SqlParam[] = []): Promise<T | undefined> {
      const res = await pool.query(toPgParams(sql), params);
      return (res.rows[0] as T | undefined) ?? undefined;
    },
    async all<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      const res = await pool.query(toPgParams(sql), params);
      return res.rows as T[];
    },
    async run(sql: string, params: SqlParam[] = []): Promise<RunResult> {
      const res = await pool.query(toPgParams(sql), params);
      return { changes: res.rowCount ?? 0 };
    },
    async exec(sql: string): Promise<void> {
      await pool.query(sql);
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

let singleton: Database | null = null;

export async function initDb(options?: { sqlitePath?: string; databaseUrl?: string }): Promise<Database> {
  const dbUrl = options?.databaseUrl ?? config.databaseUrl;
  const sqlitePath = options?.sqlitePath ?? config.sqlitePath;

  if (dbUrl) {
    console.log('[db] Connecting to PostgreSQL...');
    singleton = await createPostgresDb(dbUrl);
    console.log('[db] PostgreSQL connected.');
  } else {
    console.log(`[db] Opening SQLite database at ${sqlitePath}`);
    singleton = await createSqliteDb(sqlitePath);
  }
  return singleton;
}

export function getDb(): Database {
  if (!singleton) throw new Error('Database has not been initialized. Call initDb() first.');
  return singleton;
}

export async function closeDb(): Promise<void> {
  if (singleton) {
    await singleton.close();
    singleton = null;
  }
}
