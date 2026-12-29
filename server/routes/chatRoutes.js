// server/routes/chatRoutes.js
import express from 'express';
import { askChatbot, getChatStatus } from '../controllers/chatController.js';

const router = express.Router();

router.get('/status', getChatStatus);
router.post('/ask', askChatbot);

export default router;
