import express from 'express';
import { handleMenu } from './menu/index.js';
import { handleUpload } from './menu/upload.js';
import { authenticate, allowRoles } from '../middleware/auth.js';
import db from '../config/database.js';
const router=express.Router();
router.all('/index.php',(req,res,next)=>{
  if(req.method==='GET') return handleMenu(req,res);
  return authenticate(req,res,()=>allowRoles('admin','pengelola')(req,res,()=>handleMenu(req,res)));
});
// Upload foto menu
router.post('/upload.php', authenticate, allowRoles('pengelola','admin'), handleUpload);
// Endpoint publik untuk daftar kategori menu
router.get('/kategori.php', async (req,res) => {
  try {
    const [rows] = await db.execute("SELECT * FROM kategori_menu ORDER BY nama ASC");
    return res.json({ success: true, data: rows });
  } catch(e) {
    return res.status(500).json({ success: false, message: e.message });
  }
});
export default router;
