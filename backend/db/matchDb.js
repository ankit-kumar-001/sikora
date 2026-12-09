import { pool } from './pool.js';

function mapMatch(row) {
  if (!row) {
    return null;
  }

  return {
    id: String(row.id),
    user1Id: String(row.user1_id),
    user2Id: String(row.user2_id),
    status: row.status,
    createdAt: row.created_at,
    name: row.other_user_name,
    otherUserId: row.other_user_id ? String(row.other_user_id) : undefined,
  };
}

export async function listMatches(userId, db = pool) {
  const result = await db.query(
    `SELECT m.id, m.user1_id, m.user2_id, m.status, m.created_at,
            CASE WHEN m.user1_id = $1 THEN u2.id ELSE u1.id END AS other_user_id,
            CASE WHEN m.user1_id = $1 THEN u2.name ELSE u1.name END AS other_user_name
     FROM matches m
     JOIN users u1 ON u1.id = m.user1_id
     JOIN users u2 ON u2.id = m.user2_id
     WHERE m.user1_id = $1 OR m.user2_id = $1
     ORDER BY m.created_at DESC`,
    [userId],
  );

  return result.rows.map(mapMatch);
}

export async function findMatch(matchId, db = pool) {
  const result = await db.query(
    `SELECT id, user1_id, user2_id, status, created_at
     FROM matches
     WHERE id = $1`,
    [matchId],
  );

  return mapMatch(result.rows[0]);
}

export async function findBetweenUsers(firstUserId, secondUserId, db = pool) {
  const result = await db.query(
    `SELECT id, user1_id, user2_id, status, created_at
     FROM matches
     WHERE (user1_id = $1 AND user2_id = $2)
        OR (user1_id = $2 AND user2_id = $1)`,
    [firstUserId, secondUserId],
  );

  return mapMatch(result.rows[0]);
}

export async function createMatch(firstUserId, secondUserId, db = pool) {
  const result = await db.query(
    `INSERT INTO matches (user1_id, user2_id)
     VALUES ($1, $2)
     RETURNING id, user1_id, user2_id, status, created_at`,
    [firstUserId, secondUserId],
  );

  return mapMatch(result.rows[0]);
}

export async function saveFeedback(userId, matchId, score, comment, db = pool) {
  await db.query(
    `INSERT INTO feedback (match_id, user_id, score, comment)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (match_id, user_id)
     DO UPDATE SET score = EXCLUDED.score,
                   comment = EXCLUDED.comment`,
    [matchId, userId, score, comment],
  );
}
