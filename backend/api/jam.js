import express from 'express';
import { handleJam } from './jam/index.js';
import { authenticate, allowRoles } from '../middleware/auth.js';
const router = express.Router();
// GET publik, PUT hanya pengelola/admin
router.get('/index.php', handleJam);
router.put('/index.php', authenticate, allowRoles('pengelola','admin'), (req,res) => handleJam(req,res));
export default router;
