import express from 'express';
import { handleKantin } from './kantin/index.js';
import { authenticate, allowRoles } from '../middleware/auth.js';
const router = express.Router();
router.all('/index.php', (req, res, next) => {
  if (req.method === 'GET') return handleKantin(req, res);
  return authenticate(req, res, () =>
    allowRoles('admin', 'pengelola')(req, res, () => handleKantin(req, res))
  );
});
export default router;
