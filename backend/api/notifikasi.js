import express from 'express';
import { handleNotifikasi } from './notifikasi/index.js';
const router=express.Router(); router.all('/index.php',handleNotifikasi); export default router;
