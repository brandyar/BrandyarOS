import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _brandyarPgPool: Pool | undefined;
}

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

export function getPool(): Pool {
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
  return global._brandyarPgPool;
}

export const db = drizzle(getPool(), { schema });
