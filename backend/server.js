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
  // Production: izinkan origin dari env FRONTEND_ORIGIN atau semua *.vercel.app
  const allowedOrigins = (process.env.FRONTEND_ORIGIN || '')
    .split(',').map(x=>x.trim()).filter(Boolean);
  app.use(cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      // Izinkan jika ada di daftar, atau jika *.vercel.app (untuk preview deployments)
      if (!allowedOrigins.length) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      if (/^https:\/\/[a-z0-9-]+(\.vercel\.app)$/i.test(origin)) return callback(null, true);
      console.error('[CORS] Blocked origin:', origin, '| Allowed:', allowedOrigins);
      return callback(new Error('Origin tidak diizinkan oleh CORS.'));
    },
    credentials: true,
    methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
    allowedHeaders: ['Content-Type','Authorization']
  }));
  app.options('*', cors());
}
app.use((req, res, next) => {
  // Bypass JSON/urlencoded parsing for multipart upload endpoints
  // so the raw buffer is available via req.on('data')
  if (req.headers['content-type']?.includes('multipart/form-data')) return next();
  next();
});
app.use(express.json({limit:'10mb'}));
app.use(express.urlencoded({extended:true,limit:'10mb'}));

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
// Debug: reset is_open semua kantin ke 1 (buka)
app.get('/api/debug-reset-isopen', async (req,res)=>{
  try {
    await db.execute('UPDATE kantin SET is_open = 1');
    const [rows] = await db.execute('SELECT id, nama, is_open FROM kantin ORDER BY id');
    res.json({ message: 'Semua kantin di-reset ke is_open=1', data: rows });
  } catch(e) { res.status(500).json({ error: e.message }); }
});
// Debug: lihat semua kantin beserta id
app.get('/api/debug-kantin', async (req,res)=>{
  try {
    const [rows] = await db.execute(`SELECT id, nama, pengelola_id, created_at FROM kantin ORDER BY nama, id ASC`);
    res.json({ total: rows.length, data: rows });
  } catch(e) { res.status(500).json({ error: e.message }); }
});
// Debug: hapus duplikat kantin (simpan id terkecil per nama)
app.get('/api/debug-dedup-kantin', async (req,res)=>{
  try {
    const [rows] = await db.execute(`SELECT id, nama FROM kantin ORDER BY nama, id ASC`);
    const seen = new Map();
    const toDelete = [];
    rows.forEach(r => {
      if (seen.has(r.nama)) toDelete.push(r.id);
      else seen.set(r.nama, r.id);
    });
    if (!toDelete.length) return res.json({ message: 'Tidak ada duplikat.', deleted: [] });
    for (const id of toDelete) {
      await db.execute(`DELETE FROM kantin WHERE id = $1`, [id]);
    }
    res.json({ message: `${toDelete.length} duplikat dihapus.`, deleted: toDelete });
  } catch(e) { res.status(500).json({ error: e.message }); }
});
// Debug: lihat duplikat menu
app.get('/api/debug-menu', async (req,res)=>{
  try {
    const [rows] = await db.execute(`
      SELECT nama, kantin_id, COUNT(*) as jumlah
      FROM menu
      GROUP BY nama, kantin_id
      HAVING COUNT(*) > 1
      ORDER BY nama ASC
    `);
    res.json({ duplikat: rows.length, data: rows });
  } catch(e) { res.status(500).json({ error: e.message }); }
});
// Debug: hapus duplikat menu (simpan id terkecil per nama+kantin_id)
app.get('/api/debug-dedup-menu', async (req,res)=>{
  try {
    const [rows] = await db.execute(`SELECT id, nama, kantin_id FROM menu ORDER BY nama, kantin_id, id ASC`);
    const seen = new Map();
    const toDelete = [];
    rows.forEach(r => {
      const key = `${r.nama}__${r.kantin_id}`;
      if (seen.has(key)) toDelete.push(r.id);
      else seen.set(key, r.id);
    });
    if (!toDelete.length) return res.json({ message: 'Tidak ada duplikat menu.', deleted: [] });
    for (const id of toDelete) {
      await db.execute(`DELETE FROM menu WHERE id = $1`, [id]);
    }
    res.json({ message: `${toDelete.length} duplikat menu dihapus.`, deleted: toDelete });
  } catch(e) { res.status(500).json({ error: e.message }); }
});
// Debug: test login step by step
app.post('/api/debug-login', async (req,res)=>{
  const { email, password } = req.body;
  if (!email || !password) return res.json({ error: 'Kirim { email, password }' });
  const steps = [];
  try {
    // Step 1: query user
    const [rows] = await db.execute(
      `SELECT id, nim, nama, email, password, role, is_active FROM users WHERE lower(email)=lower($1) LIMIT 1`,
      [email]
    );
    steps.push({ step: '1_query_user', found: rows.length > 0, is_active: rows[0]?.is_active });
    if (!rows.length) return res.json({ steps, result: 'USER_NOT_FOUND' });
    const user = rows[0];

    // Step 2: bcrypt compare
    const bcrypt = await import('bcryptjs');
    const match = await bcrypt.default.compare(password, user.password);
    steps.push({ step: '2_bcrypt', match });
    if (!match) return res.json({ steps, result: 'WRONG_PASSWORD' });

    // Step 3: insert sesi
    const { randomUUID } = await import('node:crypto');
    const sid = randomUUID();
    const expiresAt = new Date(Date.now() + 8*60*60*1000);
    await db.execute('INSERT INTO t_sesi (id_sesi,user_id,expires_at) VALUES ($1,$2,$3)',[sid, user.id, expiresAt]);
    steps.push({ step: '3_insert_sesi', ok: true });

    // Step 4: sign JWT
    const jwt = await import('jsonwebtoken');
    const token = jwt.default.sign({sub:String(user.id),sid}, process.env.JWT_SECRET, {expiresIn:'8h'});
    steps.push({ step: '4_jwt', ok: !!token });

    return res.json({ steps, result: 'SUCCESS', role: user.role });
  } catch(e) {
    steps.push({ step: 'ERROR', message: e.message });
    return res.status(500).json({ steps, error: e.message });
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
  res.status(500).json({success:false,message:err.message||'Terjadi kesalahan server.'});
});
if (process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test') {
  const port = Number(process.env.PORT || 3000);
  app.listen(port,'0.0.0.0',()=>console.log(`Kantin Kampus aktif pada http://localhost:${port}`));
}
export default app;
