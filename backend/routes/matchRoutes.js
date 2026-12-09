import { Router } from 'express';
import * as controller from '../controllers/matchController.js';

const router = Router();

router.get('/', controller.getMatches);
router.post('/', controller.createMatch);
router.post('/:matchId/feedback', controller.saveFeedback);

export default router;
