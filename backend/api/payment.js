import express from 'express';
import { createCharge, handleWebhook, syncStatus } from './payment/index.js';
import { authenticate } from '../middleware/auth.js';
const router=express.Router();
router.post('/webhook.php',handleWebhook);
router.get('/webhook.php',handleWebhook);
router.all('/charge.php',(req,res,next)=>authenticate(req,res,()=>createCharge(req,res)));
router.all('/sync.php',(req,res,next)=>authenticate(req,res,()=>syncStatus(req,res)));
export default router;
