import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, withTransaction } from './pool.js';

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const jsonFile = path.join(currentDirectory, '..', 'data', 'store.json');

async function importJson() {
  const oldData = JSON.parse(await fs.readFile(jsonFile, 'utf8'));

  await withTransaction(async (db) => {
    for (const user of oldData.users) {
      await db.query(
        `INSERT INTO users (id, name, email, password_hash, bio, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT DO NOTHING`,
        [user.id, user.name, user.email, user.passwordHash, user.bio, user.createdAt],
      );
    }

    for (const skill of oldData.skills) {
      await db.query(
        `INSERT INTO skills (id, name, category)
         VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING`,
        [skill.id, skill.name, skill.category],
      );
    }

    for (const item of oldData.userSkills) {
      await db.query(
        `INSERT INTO user_skills (user_id, skill_id, type, level)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT DO NOTHING`,
        [item.userId, item.skillId, item.type, item.level],
      );
    }

    for (const match of oldData.matches) {
      await db.query(
        `INSERT INTO matches (id, user1_id, user2_id, status, created_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT DO NOTHING`,
        [match.id, match.user1Id, match.user2Id, match.status, match.createdAt],
      );
    }

    for (const message of oldData.messages) {
      await db.query(
        `INSERT INTO messages (id, match_id, sender_id, content, timestamp)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT DO NOTHING`,
        [message.id, message.matchId, message.senderId, message.content, message.timestamp],
      );
    }

    for (const feedback of oldData.feedback) {
      await db.query(
        `INSERT INTO feedback (id, match_id, user_id, score, comment, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT DO NOTHING`,
        [
          feedback.id,
          feedback.matchId,
          feedback.userId,
          feedback.score ?? feedback.rating,
          feedback.comment ?? '',
          feedback.createdAt,
        ],
      );
    }

    for (const table of ['users', 'skills', 'matches', 'messages', 'feedback']) {
      await db.query(
        `SELECT setval(
          pg_get_serial_sequence('${table}', 'id'),
          COALESCE((SELECT MAX(id) FROM ${table}), 1),
          (SELECT COUNT(*) > 0 FROM ${table})
        )`,
      );
    }
  });

  console.log('Old JSON data imported into PostgreSQL.');
}

try {
  await importJson();
} finally {
  await pool.end();
}
