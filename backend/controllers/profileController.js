import * as profileService from '../services/profileService.js';

export async function getMyProfile(req, res) {
  const profile = await profileService.getProfile(req.userId);
  res.json(profile);
}

export async function getProfile(req, res) {
  const profile = await profileService.getPublicProfile(req.params.id);
  res.json(profile);
}

export async function updateProfile(req, res) {
  const profile = await profileService.updateProfile(req.userId, req.body);
  res.json(profile);
}

export async function changePassword(req, res) {
  await profileService.changePassword(req.userId, req.body);
  res.json({ message: 'Password changed.' });
}
