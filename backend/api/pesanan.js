import express from 'express';
import { handlePesanan } from './pesanan/index.js';
import { allowRoles } from '../middleware/auth.js';
const router=express.Router();
router.all('/index.php',(req,res,next)=>{
  if(req.method==='POST') return allowRoles('pembeli')(req,res,()=>handlePesanan(req,res));
  if(req.method==='PUT') return allowRoles('admin','pengelola','pembeli')(req,res,()=>handlePesanan(req,res));
  if(req.method==='DELETE') return allowRoles('pembeli')(req,res,()=>handlePesanan(req,res));
  return handlePesanan(req,res);
});
export default router;
