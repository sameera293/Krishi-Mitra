
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

// Load the root .env before creating the database pool
dotenv.config({
  path: fileURLToPath(new URL('../../.env', import.meta.url))
});

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is missing from the root .env file');
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
  query_timeout: 5000,
  ssl: process.env.PGSSL === 'true'
    ? { rejectUnauthorized: false }
    : undefined
});

pool.on('error', (error) => {
  // Driver errors can contain connection details; never log the error object.
  console.error('Unexpected PostgreSQL pool error');
});

export const query = (text, params) => pool.query(text, params);

export async function withTransaction(work, poolRef = pool) {
  const client = await poolRef.connect();
  try {
    await client.query('BEGIN');
    const result = await work((text, params) => client.query(text, params));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Preserve the original failure; rollback errors are deliberately not logged.
    }
    throw error;
  } finally {
    client.release();
  }
}
