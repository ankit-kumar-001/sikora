import { pool } from './pool.js';

function mapUser(row) {
  if (!row) {
    return null;
  }

  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    bio: row.bio,
    createdAt: row.created_at,
  };
}

export async function findUserByEmail(email, db = pool) {
  const result = await db.query(
    `SELECT id, name, email, password_hash, bio, created_at
     FROM users
     WHERE email = $1`,
    [email],
  );

  return mapUser(result.rows[0]);
}

export async function findUserById(userId, db = pool) {
  const result = await db.query(
    `SELECT id, name, email, password_hash, bio, created_at
     FROM users
     WHERE id = $1`,
    [userId],
  );

  return mapUser(result.rows[0]);
}

export async function createUser(input, db = pool) {
  const result = await db.query(
    `INSERT INTO users (name, email, password_hash, bio)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, email, password_hash, bio, created_at`,
    [input.name, input.email, input.passwordHash, input.bio],
  );

  return mapUser(result.rows[0]);
}

export async function updateProfile(userId, input, db = pool) {
  const result = await db.query(
    `UPDATE users
     SET name = COALESCE($2, name),
         bio = COALESCE($3, bio)
     WHERE id = $1
     RETURNING id, name, email, password_hash, bio, created_at`,
    [userId, input.name ?? null, input.bio ?? null],
  );

  return mapUser(result.rows[0]);
}

export async function updatePassword(userId, passwordHash, db = pool) {
  await db.query(
    `UPDATE users
     SET password_hash = $2
     WHERE id = $1`,
    [userId, passwordHash],
  );
}

export async function listOtherUsers(userId, db = pool) {
  const result = await db.query(
    `SELECT id, name, email, password_hash, bio, created_at
     FROM users
     WHERE id <> $1
     ORDER BY name`,
    [userId],
  );

  return result.rows.map(mapUser);
}
