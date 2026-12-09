import * as messageService from '../services/messageService.js';

export async function getMessages(req, res) {
  const messages = await messageService.listMessages(req.userId, req.params.matchId);
  res.json(messages);
}
