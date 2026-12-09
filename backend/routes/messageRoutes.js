import { Router } from 'express';
import * as controller from '../controllers/messageController.js';

const router = Router();

router.get('/:matchId', controller.getMessages);

export default router;
