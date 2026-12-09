import * as matchDb from '../db/matchDb.js';
import * as skillDb from '../db/skillDb.js';
import * as userDb from '../db/userDb.js';
import { ApiError } from '../utils/ApiError.js';
import { clean } from '../utils/text.js';
import { publicUser } from '../utils/user.js';

const matchingApiUrl = process.env.MATCHING_API_URL || 'http://127.0.0.1:8000';

export function isMember(match, userId) {
  if (!match) {
    return false;
  }

  return [match.user1Id, match.user2Id].includes(String(userId));
}

export async function getBestMatches(userId, requestedLimit) {
  const limit = Math.min(20, Math.max(1, Number(requestedLimit) || 8));
  const currentUser = await buildProfile(userId);
  const users = await userDb.listOtherUsers(userId);
  const candidates = await Promise.all(
    users.map((user) => buildProfile(user.id)),
  );

  const response = await callMatchingService({
    currentUser,
    candidates,
    limit,
  });

  return response;
}

async function buildProfile(userId) {
  const user = await userDb.findUserById(userId);
  const skills = await skillDb.listUserSkills(userId);

  if (!user) {
    throw new ApiError(404, 'User not found.');
  }

  return { ...publicUser(user), skills };
}

async function callMatchingService(input) {
  let response;

  try {
    response = await fetch(`${matchingApiUrl}/matches`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    throw new ApiError(
      503,
      'The Python matching service is unavailable. Start Sikora with python3 run.py.',
    );
  }

  const payload = await response.json();

  if (!response.ok) {
    throw new ApiError(response.status, payload.detail || 'Matching service error.');
  }

  return payload;
}

export async function listMatches(userId) {
  return matchDb.listMatches(userId);
}

export async function createMatch(userId, otherUserIdValue) {
  const otherUserId = String(otherUserIdValue || '');
  await validateOtherUser(userId, otherUserId);

  const existingMatch = await matchDb.findBetweenUsers(userId, otherUserId);
  if (existingMatch) {
    return { matchId: existingMatch.id, created: false };
  }

  const match = await matchDb.createMatch(userId, otherUserId);
  return { matchId: match.id, created: true };
}

async function validateOtherUser(userId, otherUserId) {
  const user = await userDb.findUserById(otherUserId);
  const valid = otherUserId && otherUserId !== userId && user;

  if (!valid) {
    throw new ApiError(400, 'Choose a valid member.');
  }
}

export async function saveFeedback(userId, matchId, input) {
  const match = await matchDb.findMatch(matchId);

  if (!isMember(match, userId)) {
    throw new ApiError(403, 'You are not part of this exchange.');
  }

  const score = Number(input.score);
  if (!Number.isInteger(score) || score < 1 || score > 5) {
    throw new ApiError(400, 'Score must be from 1 to 5.');
  }

  await matchDb.saveFeedback(
    userId,
    matchId,
    score,
    clean(input.comment),
  );
}
