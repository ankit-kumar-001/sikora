import { pool } from './pool.js';

function mapMessage(row) {
  return {
    id: String(row.id),
    matchId: String(row.match_id),
    senderId: String(row.sender_id),
    content: row.content,
    timestamp: row.timestamp,
  };
}

export async function listMessages(matchId, db = pool) {
  const result = await db.query(
    `SELECT id, match_id, sender_id, content, timestamp
     FROM messages
     WHERE match_id = $1
     ORDER BY timestamp`,
    [matchId],
  );

  return result.rows.map(mapMessage);
}

export async function createMessage(matchId, senderId, content, db = pool) {
  const result = await db.query(
    `INSERT INTO messages (match_id, sender_id, content)
     VALUES ($1, $2, $3)
     RETURNING id, match_id, sender_id, content, timestamp`,
    [matchId, senderId, content],
  );

  return mapMessage(result.rows[0]);
}
