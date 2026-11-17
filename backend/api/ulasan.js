import express from 'express';
import { handleUlasan } from './ulasan/index.js';
import { authenticate, allowRoles } from '../middleware/auth.js';
const router = express.Router();
router.get('/index.php', (req, res, next) => {
  // my_ratings=1 butuh autentikasi; request lain tetap publik
  if (req.query.my_ratings) return authenticate(req, res, next);
  next();
}, handleUlasan);
router.post('/index.php', authenticate, allowRoles('pembeli'), (req,res) => handleUlasan(req,res));
export default router;
