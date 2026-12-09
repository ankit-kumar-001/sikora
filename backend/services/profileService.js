import * as skillDb from '../db/skillDb.js';
import * as userDb from '../db/userDb.js';
import { ApiError } from '../utils/ApiError.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { clean } from '../utils/text.js';
import { publicUser } from '../utils/user.js';

async function findUser(userId) {
  const user = await userDb.findUserById(userId);

  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  return user;
}

export async function getProfile(userId) {
  const user = await findUser(userId);
  const skills = await skillDb.listUserSkills(userId);

  return { user: publicUser(user), skills };
}

export async function getPublicProfile(userId) {
  const user = await findUser(userId);
  const skills = await skillDb.listUserSkills(userId);

  return { ...publicUser(user), skills };
}

export async function updateProfile(userId, input) {
  await findUser(userId);

  const changes = {};

  if (input.name !== undefined) {
    const name = clean(input.name);
    if (name.length < 2) {
      throw new ApiError(400, 'Name must contain at least 2 characters.');
    }
    changes.name = name;
  }

  if (input.bio !== undefined) {
    changes.bio = clean(input.bio).slice(0, 500);
  }

  const user = await userDb.updateProfile(userId, changes);
  return { user: publicUser(user) };
}

export async function changePassword(userId, input) {
  const user = await findUser(userId);
  const oldPassword = String(input.oldPassword || '');
  const newPassword = String(input.newPassword || '');

  const validPassword = await verifyPassword(oldPassword, user.passwordHash);
  if (!validPassword) {
    throw new ApiError(400, 'Current password is incorrect.');
  }

  if (newPassword.length < 8) {
    throw new ApiError(400, 'New password must contain at least 8 characters.');
  }

  const passwordHash = await hashPassword(newPassword);
  await userDb.updatePassword(userId, passwordHash);
}
