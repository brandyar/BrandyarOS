import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL must be set to push or migrate Drizzle schema.');
}

const envSsl = (process.env.DATABASE_SSL || '').toLowerCase().trim();
const useSsl =
  envSsl === 'require' ||
  envSsl === 'true' ||
  envSsl === '1' ||
  connectionString.includes('sslmode=require');

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  },
  verbose: true,
});
