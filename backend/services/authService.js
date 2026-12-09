import * as userDb from '../db/userDb.js';
import { withTransaction } from '../db/pool.js';
import { ApiError } from '../utils/ApiError.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { clean, normalizeEmail } from '../utils/text.js';
import { createToken } from '../utils/token.js';
import { publicUser } from '../utils/user.js';
import { addSkills } from './skillService.js';

export async function signup(input) {
  const name = clean(input.name);
  const email = normalizeEmail(input.email);
  const password = String(input.password || '');

  validateSignup(name, email, password);

  const existingUser = await userDb.findUserByEmail(email);
  if (existingUser) {
    throw new ApiError(409, 'Email already registered.');
  }

  const passwordHash = await hashPassword(password);

  const user = await withTransaction(async (client) => {
    const createdUser = await userDb.createUser(
      { name, email, passwordHash, bio: clean(input.bio) },
      client,
    );

    await addSkills(createdUser.id, input.skills || [], client);
    return createdUser;
  });

  return {
    token: createToken(user),
    user: publicUser(user),
  };
}

function validateSignup(name, email, password) {
  const valid = name.length >= 2
    && email.includes('@')
    && password.length >= 8;

  if (!valid) {
    throw new ApiError(
      400,
      'Enter a name, valid email, and a password of at least 8 characters.',
    );
  }
}

export async function login(input) {
  const email = normalizeEmail(input.email);
  const password = String(input.password || '');
  const user = await userDb.findUserByEmail(email);

  if (!user) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  const validPassword = await verifyPassword(password, user.passwordHash);
  if (!validPassword) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  return {
    token: createToken(user),
    user: publicUser(user),
  };
}
