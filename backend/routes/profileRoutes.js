import { Router } from 'express';
import * as controller from '../controllers/profileController.js';

const router = Router();

router.get('/', controller.getMyProfile);
router.patch('/', controller.updateProfile);
router.post('/change-password', controller.changePassword);
router.get('/:id', controller.getProfile);

export default router;
