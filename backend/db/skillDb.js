import { pool } from './pool.js';

function mapSkill(row) {
  return {
    userId: row.user_id ? String(row.user_id) : undefined,
    skillId: Number(row.skill_id || row.id),
    name: row.name,
    category: row.category,
    type: row.type,
    level: row.level,
  };
}

export async function findOrCreateSkill(name, db = pool) {
  const result = await db.query(
    `INSERT INTO skills (name, category)
     VALUES ($1, 'Community')
     ON CONFLICT (name)
     DO UPDATE SET name = EXCLUDED.name
     RETURNING id, name, category`,
    [name],
  );

  return mapSkill(result.rows[0]);
}

export async function addUserSkill(userId, skillId, type, level, db = pool) {
  await db.query(
    `INSERT INTO user_skills (user_id, skill_id, type, level)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, skill_id, type) DO NOTHING`,
    [userId, skillId, type, level],
  );
}

export async function listCatalog(db = pool) {
  const result = await db.query(
    `SELECT id, name, category
     FROM skills
     ORDER BY category, name`,
  );

  return result.rows.map(mapSkill);
}

export async function listUserSkills(userId, db = pool) {
  const result = await db.query(
    `SELECT us.user_id, us.skill_id, us.type, us.level,
            s.name, s.category
     FROM user_skills us
     JOIN skills s ON s.id = us.skill_id
     WHERE us.user_id = $1
     ORDER BY s.name`,
    [userId],
  );

  return result.rows.map(mapSkill);
}

export async function removeUserSkill(userId, skillId, type, db = pool) {
  const values = [userId, skillId];
  let query = `DELETE FROM user_skills
               WHERE user_id = $1 AND skill_id = $2`;

  if (type) {
    query += ' AND type = $3';
    values.push(type);
  }

  const result = await db.query(query, values);
  return result.rowCount;
}

export async function findTeachers(userId, skillName, db = pool) {
  const result = await db.query(
    `SELECT DISTINCT u.id, u.name, u.email, u.bio, u.created_at
     FROM users u
     JOIN user_skills us ON us.user_id = u.id
     JOIN skills s ON s.id = us.skill_id
     WHERE LOWER(s.name) = LOWER($1)
       AND us.type = 'teach'
       AND u.id <> $2
     ORDER BY u.name`,
    [skillName, userId],
  );

  return result.rows.map((row) => ({
    id: String(row.id),
    name: row.name,
    email: row.email,
    bio: row.bio,
    createdAt: row.created_at,
  }));
}
