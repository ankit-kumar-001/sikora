import * as skillService from '../services/skillService.js';

export async function getCatalog(req, res) {
  const skills = await skillService.getCatalog();
  res.json(skills);
}

export async function getMySkills(req, res) {
  const skills = await skillService.getUserSkills(req.userId);
  res.json(skills);
}

export async function addSkill(req, res) {
  const skills = await skillService.addUserSkill(req.userId, req.body);
  res.status(201).json({ skills });
}

export async function removeSkill(req, res) {
  await skillService.removeSkill(req.userId, req.params.skillId, req.query.type);
  res.status(204).end();
}

export async function getTeachers(req, res) {
  const teachers = await skillService.findTeachers(req.userId, req.query.skill);
  res.json(teachers);
}
