import express from 'express';
import { handleStats } from './dashboard/stats.js';
const router=express.Router(); router.get('/stats.php',handleStats); export default router;
