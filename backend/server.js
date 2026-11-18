import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './config/database.js';
import { authenticate, allowRoles } from './middleware/auth.js';
import authRoutes from './api/auth.js';
import menuRoutes from './api/menu.js';
import pesananRoutes from './api/pesanan.js';
import kantinRoutes from './api/kantin.js';
import dashboardRoutes from './api/dashboard.js';
import notifikasiRoutes from './api/notifikasi.js';
import usersRoutes from './api/users.js';
import paymentRoutes from './api/payment.js';
import jamRoutes from './api/jam.js';
import ulasanRoutes from './api/ulasan.js';
import exportRoutes from './api/export.js';
import favoritRoutes from './api/favorit.js';

if (process.env.NODE_ENV === 'production') {
  const missing = ['DATABASE_URL','JWT_SECRET','MIDTRANS_SERVER_KEY','MIDTRANS_CLIENT_KEY']
    .filter(key => !String(process.env[key] || '').trim());
  if (missing.length) {
    console.error(`[STARTUP] Environment production belum lengkap: ${missing.join(', ')}`);
    process.exit(1);
  }
  if (String(process.env.JWT_SECRET).length < 32) {
    console.error('[STARTUP] JWT_SECRET harus minimal 32 karakter.');
    process.exit(1);
  }
  console.log('[STARTUP] ENV OK — NODE_ENV=production, DATABASE_URL set, JWT_SECRET set');
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req,res,next) => {
  req.cookies = Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map(part => {
    const index = part.indexOf('=');
    return [part.slice(0,index).trim(), decodeURIComponent(part.slice(index+1).trim())];
  }));
  next();
});
if (process.env.NODE_ENV !== 'production') {
  const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',').map(x=>x.trim()).filter(Boolean);
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null,true);
      return callback(new Error('Origin tidak diizinkan oleh CORS.'));
    },
    credentials:true,
    methods:['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
    allowedHeaders:['Content-Type','Authorization']
  }));
} else {
  // Production: izinkan origin dari env FRONTEND_ORIGIN
  const allowedOrigins = (process.env.FRONTEND_ORIGIN || '')
    .split(',').map(x=>x.trim()).filter(Boolean);
  app.use(cors({
    origin(origin, callback) {
      if (!origin || !allowedOrigins.length || allowedOrigins.includes(origin)) return callback(null,true);
      return callback(new Error('Origin tidak diizinkan oleh CORS.'));
    },
    credentials:true,
    methods:['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
    allowedHeaders:['Content-Type','Authorization']
  }));
  app.options('*', cors());
}
app.use((req, res, next) => {
  // Bypass JSON/urlencoded parsing for multipart upload endpoints
  // so the raw buffer is available via req.on('data')
  if (req.headers['content-type']?.includes('multipart/form-data')) return next();
  next();
});
app.use(express.json({limit:'150kb'}));
app.use(express.urlencoded({extended:true,limit:'150kb'}));

app.get('/api', (req,res)=>res.json({success:true,service:'Kantin Kampus API',database:'supabase-postgresql'}));
app.get('/api/health', async (req,res)=>{
  try {
    await db.ping();
    res.json({success:true,status:'ok',database:'connected'});
  } catch(e) {
    console.error('[HEALTH] DB error:', e.message);
    res.status(500).json({success:false,status:'error',database:'disconnected',error:e.message});
  }
});
// Cek apakah env vars sudah di-set (tidak expose nilai, hanya status)
app.get('/api/debug-env', (req,res)=>{
  const vars = ['DATABASE_URL','JWT_SECRET','MIDTRANS_SERVER_KEY','MIDTRANS_CLIENT_KEY','NODE_ENV','FRONTEND_ORIGIN'];
  const status = {};
  vars.forEach(v => { status[v] = process.env[v] ? '✅ set' : '❌ MISSING'; });
  res.json({ status });
});
// Debug: cek apakah user ada di DB (hanya email, tidak expose password)
app.get('/api/debug-user', async (req,res)=>{
  const { email } = req.query;
  if (!email) return res.json({ error: 'Tambahkan ?email=xxx' });
  try {
    const [rows] = await db.execute(
      `SELECT id, nim, nama, email, role, is_active FROM users WHERE lower(email)=lower($1) LIMIT 1`,
      [email]
    );
    if (!rows.length) return res.json({ found: false, message: 'User tidak ditemukan di database' });
    return res.json({ found: true, user: rows[0] });
  } catch(e) {
    return res.status(500).json({ error: e.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/kantin', kantinRoutes);
app.use('/api/jam', jamRoutes);
app.use('/api/ulasan', ulasanRoutes);
app.use('/api/pesanan', authenticate, pesananRoutes);
app.use('/api/users', authenticate, usersRoutes);
app.use('/api/notifikasi', authenticate, notifikasiRoutes);
app.use('/api/dashboard', authenticate, dashboardRoutes);
app.use('/api/export', authenticate, exportRoutes);
app.use('/api/favorit', authenticate, favoritRoutes);

// Preserve legacy .php endpoint paths used by existing HTML pages.
app.use('/backend/api/auth', authRoutes);
app.use('/backend/api/menu', menuRoutes);
app.use('/backend/api/pesanan', authenticate, pesananRoutes);
app.use('/backend/api/kantin', kantinRoutes);
app.use('/backend/api/dashboard', authenticate, dashboardRoutes);
app.use('/backend/api/notifikasi', authenticate, notifikasiRoutes);
app.use('/backend/api/users', authenticate, usersRoutes);
app.use('/backend/api/payment', paymentRoutes);

if (process.env.NODE_ENV !== 'production') {
  const frontendPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../frontend');
  app.use(express.static(frontendPath, {index:false}));
  app.get('/', (req,res)=>res.sendFile(path.join(frontendPath,'index.html')));
}
app.use((req,res)=>res.status(404).json({success:false,message:'Endpoint tidak ditemukan.'}));
app.use((err,req,res,next)=>{
  console.error('API error:', err.message, err.stack);
  res.status(500).json({success:false,message:process.env.NODE_ENV==='production'?'Terjadi kesalahan server.':err.message});
});
if (process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test') {
  const port = Number(process.env.PORT || 3000);
  app.listen(port,'0.0.0.0',()=>console.log(`Kantin Kampus aktif pada http://localhost:${port}`));
}
export default app;
