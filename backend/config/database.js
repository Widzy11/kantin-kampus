import pg from 'pg';
import 'dotenv/config';
const { Pool } = pg;

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({
  ...(connectionString ? { connectionString } : {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || process.env.DB_PASS,
    database: process.env.DB_NAME || 'postgres'
  }),
  ssl: String(process.env.DB_SSL || (process.env.NODE_ENV === 'production' ? 'true' : 'false')).toLowerCase() === 'true'
    ? { rejectUnauthorized: String(process.env.DB_SSL_REJECT_UNAUTHORIZED || 'false') === 'true' }
    : undefined,
  max: Number(process.env.DB_POOL_MAX || (process.env.VERCEL ? 1 : 5)),
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
  allowExitOnIdle: process.env.NODE_ENV === 'test'
});

import { toPostgres, returningPrimaryKey } from './sql.js';

async function execute(sql, params = [], executor = pool) {
  const isInsert = /^\s*INSERT\s+INTO\s+/i.test(sql);
  const hasReturning = /\bRETURNING\b/i.test(sql);
  let statement = toPostgres(sql);
  if (isInsert && !hasReturning) {
    const match = statement.match(/INSERT\s+INTO\s+([a-z_][a-z0-9_]*)/i);
    if (match) {
      const table = match[1].toLowerCase();
      const primaryKey = returningPrimaryKey(table);
      statement += ` RETURNING ${primaryKey}`;
    }
  }
  const result = await executor.query(statement, params);
  if (isInsert) {
    const insertId = result.rows[0]?.id ?? null;
    return [{ insertId, affectedRows: result.rowCount, rows: result.rows }, result.fields];
  }
  return [result.rows, result.fields];
}

async function transaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const tx = { execute: (sql, params = []) => execute(sql, params, client) };
    const result = await callback(tx);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function ping() {
  await pool.query('SELECT 1');
  return true;
}

export { pool, execute, transaction, ping };
export default { pool, execute, transaction, ping };
