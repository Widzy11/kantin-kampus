import express from 'express';
import { handleExport } from './export/laporan.js';
import { handleLaporanKantin } from './export/laporan-kantin.js';
import { allowRoles } from '../middleware/auth.js';
const router = express.Router();
router.get('/laporan.php', allowRoles('pengelola','admin'), handleExport);
router.get('/laporan-kantin.php', allowRoles('pengelola','admin'), handleLaporanKantin);
export default router;
