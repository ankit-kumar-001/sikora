import * as matchDb from '../db/matchDb.js';
import * as messageDb from '../db/messageDb.js';
import { ApiError } from '../utils/ApiError.js';
import { clean } from '../utils/text.js';
import { isMember } from './matchService.js';

export async function listMessages(userId, matchId) {
  const match = await matchDb.findMatch(matchId);

  if (!isMember(match, userId)) {
    throw new ApiError(403, 'You are not part of this exchange.');
  }

  return messageDb.listMessages(matchId);
}

export async function createMessage(userId, matchId, contentValue) {
  const match = await matchDb.findMatch(matchId);
  const content = clean(contentValue).slice(0, 2000);

  if (!isMember(match, userId) || !content) {
    throw new ApiError(400, 'A valid exchange and message are required.');
  }

  const message = await messageDb.createMessage(matchId, userId, content);
  return { match, message };
}
