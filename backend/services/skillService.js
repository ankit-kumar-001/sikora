import * as skillDb from '../db/skillDb.js';
import { withTransaction } from '../db/pool.js';
import { ApiError } from '../utils/ApiError.js';
import { clean, titleCase } from '../utils/text.js';

const validTypes = new Set(['teach', 'learn']);

export async function addSkills(userId, inputs = [], db) {
  for (const input of inputs) {
    await addSkill(userId, input, db);
  }
}

async function addSkill(userId, input, db) {
  const name = titleCase(input.name);
  const type = clean(input.type).toLowerCase();
  const level = clean(input.level).toLowerCase() || 'intermediate';

  if (!name || !validTypes.has(type)) {
    throw new ApiError(400, 'A skill name and valid type are required.');
  }

  const skill = await skillDb.findOrCreateSkill(name, db);
  await skillDb.addUserSkill(userId, skill.skillId, type, level, db);
}

export async function addUserSkill(userId, input) {
  await withTransaction(async (client) => {
    await addSkill(userId, input, client);
  });

  return skillDb.listUserSkills(userId);
}

export async function getCatalog() {
  return skillDb.listCatalog();
}

export async function getUserSkills(userId) {
  const skills = await skillDb.listUserSkills(userId);

  return {
    teach: skills.filter((skill) => skill.type === 'teach'),
    learn: skills.filter((skill) => skill.type === 'learn'),
  };
}

export async function removeSkill(userId, skillId, type) {
  const removed = await skillDb.removeUserSkill(userId, skillId, type);

  if (!removed) {
    throw new ApiError(404, 'Skill not found on your profile.');
  }
}

export async function findTeachers(userId, skillName) {
  return skillDb.findTeachers(userId, clean(skillName));
}
