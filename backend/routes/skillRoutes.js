import { Router } from 'express';
import * as controller from '../controllers/skillController.js';

const router = Router();

router.get('/', controller.getMySkills);
router.post('/', controller.addSkill);
router.delete('/:skillId', controller.removeSkill);

export default router;
