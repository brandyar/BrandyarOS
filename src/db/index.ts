import 'dotenv/config';
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite, type PGliteOptions } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import {
  getActiveDbDriver,
  getPgliteDataDir,
  type DatabaseDriver,
} from '../server/edition.ts';

type PgDbInstance = ReturnType<typeof drizzle<typeof schema>>;
type DbInstance = PgDbInstance;

export interface QueryResultLike<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number | null;
}

export interface SqlClientLike {
  query<T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<QueryResultLike<T>>;
  release(): void;
}

export interface SqlPoolLike {
  query<T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<QueryResultLike<T>>;
  connect(): Promise<SqlClientLike>;
  end(): Promise<void>;
}

declare global {
  var _brandyarPgPool: Pool | undefined;
  var _brandyarPgliteClient: PGlite | undefined;
  var _brandyarPglitePoolAdapter: SqlPoolLike | undefined;
  var _brandyarDrizzleDb: DbInstance | undefined;
}

interface PgliteTxStore {
  tx: DbInstance;
  active: boolean;
}

const pgliteTxStorage = new AsyncLocalStorage<PgliteTxStore>();

function resolveSslConfig(connectionString: string | undefined) {
  const envSsl = (process.env.DATABASE_SSL || '').toLowerCase().trim();
  if (envSsl === 'require' || envSsl === 'true' || envSsl === '1') {
    return { rejectUnauthorized: false };
  }
  if (envSsl === 'false' || envSsl === '0' || envSsl === 'disable') {
    return false;
  }
  if (connectionString && connectionString.includes('sslmode=require')) {
    return { rejectUnauthorized: false };
  }
  return false;
}

export function getDatabaseDriver(): DatabaseDriver {
  return getActiveDbDriver();
}

export function isDatabaseConfigured(): boolean {
  if (getActiveDbDriver() === 'pglite') return true;
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

const DESKTOP_SCHEMA_BACKUP_TAG = '2026.12.v2-flow-and-sync';

function backupExistingPgliteBeforeUpgrade(dataDir: string): void {
  try {
    const pgVersionFile = path.join(dataDir, 'PG_VERSION');
    if (!fs.existsSync(pgVersionFile)) return; // Fresh install — nothing to back up

    const parentDir = path.dirname(dataDir);
    const markerFile = path.join(parentDir, '.brandyar-schema-tag');
    const prevTag = fs.existsSync(markerFile)
      ? fs.readFileSync(markerFile, 'utf8').trim()
      : '';
    if (prevTag === DESKTOP_SCHEMA_BACKUP_TAG) return;

    const backupRoot = path.join(parentDir, 'auto-backups');
    fs.mkdirSync(backupRoot, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupTarget = path.join(backupRoot, `pglite-${stamp}`);
    fs.cpSync(dataDir, backupTarget, { recursive: true });

    // Retain at most the 3 newest automatic pre-upgrade backups to protect disk space
    const entries = fs
      .readdirSync(backupRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name.startsWith('pglite-'))
      .map((d) => d.name)
      .sort()
      .reverse();
    for (const stale of entries.slice(3)) {
      fs.rmSync(path.join(backupRoot, stale), { recursive: true, force: true });
    }

    fs.writeFileSync(markerFile, DESKTOP_SCHEMA_BACKUP_TAG, 'utf8');
  } catch (err) {
    // Non-fatal: log and proceed without blocking desktop boot
    console.warn('[Brandyar DB] Automatic pre-upgrade PGlite backup skipped:', err);
  }
}

function getPgliteClient(): PGlite {
  if (!global._brandyarPgliteClient) {
    const dataDir = getPgliteDataDir();
    fs.mkdirSync(dataDir, { recursive: true });
    backupExistingPgliteBeforeUpgrade(dataDir);

    const options: PGliteOptions = { dataDir };
    const assetsDir = process.env.BRANDYAR_PGLITE_DIR?.trim();
    if (assetsDir) {
      const wasmPath = path.join(assetsDir, 'pglite.wasm');
      const initdbPath = path.join(assetsDir, 'initdb.wasm');
      const dataPath = path.join(assetsDir, 'pglite.data');
      if (fs.existsSync(wasmPath)) {
        options.pgliteWasmModule = new WebAssembly.Module(
          fs.readFileSync(wasmPath),
        );
      }
      if (fs.existsSync(initdbPath)) {
        options.initdbWasmModule = new WebAssembly.Module(
          fs.readFileSync(initdbPath),
        );
      }
      if (fs.existsSync(dataPath)) {
        options.fsBundle = new Blob([fs.readFileSync(dataPath)]);
      }
    }

    global._brandyarPgliteClient = new PGlite(options);
  }
  return global._brandyarPgliteClient;
}

function getPglitePoolAdapter(): SqlPoolLike {
  if (!global._brandyarPglitePoolAdapter) {
    const client = getPgliteClient();
    const resolveActiveQueryClient = () => {
      const store = pgliteTxStorage.getStore();
      if (store?.active) {
        const txClient = (
          store.tx as unknown as {
            session?: {
              client?: {
                query<R = Record<string, unknown>>(
                  text: string,
                  params?: unknown[],
                ): Promise<{ rows: R[]; affectedRows?: number }>;
              };
            };
          }
        )?.session?.client;
        if (txClient && typeof txClient.query === 'function') {
          return { txClient };
        }
      }
      return null;
    };

    const runQuery = async <T = Record<string, unknown>>(
      text: string,
      params?: unknown[],
    ): Promise<QueryResultLike<T>> => {
      const activeTx = resolveActiveQueryClient();
      if (activeTx) {
        const res = await activeTx.txClient.query<T>(text, params);
        return {
          rows: res.rows,
          rowCount: res.affectedRows ?? res.rows.length,
        };
      }
      await client.waitReady;
      const res = await client.query<T>(text, params);
      return {
        rows: res.rows,
        rowCount: res.affectedRows ?? res.rows.length,
      };
    };

    global._brandyarPglitePoolAdapter = {
      query: runQuery,
      async connect(): Promise<SqlClientLike> {
        const activeTx = resolveActiveQueryClient();
        if (!activeTx) {
          await client.waitReady;
        }
        return {
          query: runQuery,
          release() {
            // Single embedded PGlite handle; no pool slot to release
          },
        };
      },
      async end(): Promise<void> {
        await client.close();
      },
    };
  }
  return global._brandyarPglitePoolAdapter;
}

export function getPool(): SqlPoolLike {
  if (getActiveDbDriver() === 'pglite') {
    return getPglitePoolAdapter();
  }

  if (!global._brandyarPgPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is not configured in environment variables.');
    }

    global._brandyarPgPool = new Pool({
      connectionString,
      ssl: resolveSslConfig(connectionString),
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    });

    global._brandyarPgPool.on('error', (err) => {
      console.error('Idle PostgreSQL client error:', err.message);
    });
  }
  return global._brandyarPgPool as unknown as SqlPoolLike;
}

export async function closePool(): Promise<void> {
  if (global._brandyarPgPool) {
    const pool = global._brandyarPgPool;
    global._brandyarPgPool = undefined;
    global._brandyarDrizzleDb = undefined;
    await pool.end();
  }
  if (global._brandyarPgliteClient) {
    const client = global._brandyarPgliteClient;
    global._brandyarPgliteClient = undefined;
    global._brandyarPglitePoolAdapter = undefined;
    global._brandyarDrizzleDb = undefined;
    await client.close();
  }
}

export function getDb(): DbInstance {
  if (!global._brandyarDrizzleDb) {
    if (getActiveDbDriver() === 'pglite') {
      global._brandyarDrizzleDb = drizzlePglite(getPgliteClient(), {
        schema,
      }) as unknown as DbInstance;
    } else {
      global._brandyarDrizzleDb = drizzle(getPool() as unknown as Pool, {
        schema,
      });
    }
  }
  return global._brandyarDrizzleDb;
}

// Lazy proxy so importing server modules never crashes before Express boots when DATABASE_URL is missing
export const db: DbInstance = new Proxy({} as DbInstance, {
  get(_target, prop, _receiver) {
    const isPglite = getActiveDbDriver() === 'pglite';
    const activeStore = isPglite ? pgliteTxStorage.getStore() : undefined;
    const instance = activeStore?.active ? activeStore.tx : getDb();

    if (isPglite && prop === 'transaction') {
      type TxRunner = (
        cb: (tx: unknown) => Promise<unknown>,
        cfg?: unknown,
      ) => Promise<unknown>;

      return (async (
        callback: (tx: unknown) => Promise<unknown>,
        config?: unknown,
      ) => {
        if (activeStore?.active) {
          return (activeStore.tx as unknown as { transaction: TxRunner }).transaction(
            callback,
            config,
          );
        }
        const baseDb = getDb();
        return (baseDb as unknown as { transaction: TxRunner }).transaction(
          async (tx) => {
            const storeEntry: PgliteTxStore = {
              tx: tx as DbInstance,
              active: true,
            };
            try {
              return await pgliteTxStorage.run(storeEntry, () => callback(tx));
            } finally {
              storeEntry.active = false;
            }
          },
          config,
        );
      }) as DbInstance['transaction'];
    }

    const value = Reflect.get(instance as object, prop, instance);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});
