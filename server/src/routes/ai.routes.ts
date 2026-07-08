import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware';
import {
  chat,
  getChatHistory,
  clearChatHistory,
  summarize,
  generateMindMap,
  generatePodcast,
  servePodcastSegment,
  getProviderStats,
} from '../controllers/ai.controller';

const router = Router();

router.use(authenticate);

router.post('/chat', chat);
router.get('/chat/:pdfId/history', getChatHistory);
router.delete('/chat/:pdfId/history', clearChatHistory);
router.post('/summary', summarize);
router.post('/mindmap', generateMindMap);
router.post('/podcast', generatePodcast);
router.get('/podcast-audio/:pdfId', servePodcastSegment);
router.get('/providers/stats', getProviderStats);

export default router;
