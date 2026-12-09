import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { pool } from './pool.js';

const schemaUrl = new URL('./schema.sql', import.meta.url);
const schema = await readFile(schemaUrl, 'utf8');

try {
  await pool.query(schema);
  console.log('Database schema is ready.');
} finally {
  await pool.end();
}
