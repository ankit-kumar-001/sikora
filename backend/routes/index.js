import { Router } from 'express';
import * as matchController from '../controllers/matchController.js';
import * as skillController from '../controllers/skillController.js';
import { requireAuth } from '../middleware/auth.js';
import authRoutes from './authRoutes.js';
import matchRoutes from './matchRoutes.js';
import messageRoutes from './messageRoutes.js';
import profileRoutes from './profileRoutes.js';
import skillRoutes from './skillRoutes.js';

const router = Router();

router.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

router.use('/auth', authRoutes);
router.get('/all-skills', skillController.getCatalog);

router.use(requireAuth);
router.use('/profile', profileRoutes);
router.use('/skills', skillRoutes);
router.get('/teachers', skillController.getTeachers);
router.get('/best-matches', matchController.getBestMatches);
router.use('/matches', matchRoutes);
router.use('/messages', messageRoutes);

export default router;
