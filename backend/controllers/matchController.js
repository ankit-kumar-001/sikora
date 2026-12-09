import * as matchService from '../services/matchService.js';

export async function getBestMatches(req, res) {
  const result = await matchService.getBestMatches(req.userId, req.query.limit);
  res.json(result);
}

export async function getMatches(req, res) {
  const matches = await matchService.listMatches(req.userId);
  res.json(matches);
}

export async function createMatch(req, res) {
  const result = await matchService.createMatch(req.userId, req.body.userId);
  res.status(result.created ? 201 : 200).json(result);
}

export async function saveFeedback(req, res) {
  await matchService.saveFeedback(req.userId, req.params.matchId, req.body);
  res.json({ message: 'Feedback saved.' });
}
