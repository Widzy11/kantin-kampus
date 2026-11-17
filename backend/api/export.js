import express from 'express';
import { handleExport } from './export/laporan.js';
import { allowRoles } from '../middleware/auth.js';
const router = express.Router();
router.get('/laporan.php', allowRoles('pengelola','admin'), handleExport);
export default router;
