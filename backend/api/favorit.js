import express from 'express';
import { handleFavorit } from './favorit/index.js';
const router = express.Router();
router.all('/index.php', handleFavorit);
export default router;
