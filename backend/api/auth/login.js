import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import db from '../../config/database.js';
import { setSessionCookie } from '../../middleware/auth.js';

export async function handleLogin(req,res) {
  try {
    const identifier = String(req.body?.identifier || req.body?.email || '').trim();
    const password = String(req.body?.password || '');
    if (!identifier || !password) return res.status(422).json({success:false,message:'Email/NIM dan password wajib diisi.'});
    const [users] = await db.execute(
      `SELECT id,nim,nama,email,password,role,buyer_type,is_active FROM users
       WHERE lower(email)=lower(?) OR (nim=? AND nim IS NOT NULL AND nim<>'') LIMIT 1`,
      [identifier,identifier]
    );
    const user = users[0];
    if (!user || !user.is_active || !(await bcrypt.compare(password,user.password))) {
      return res.status(401).json({success:false,message:'Email/NIM atau password salah.'});
    }
    const sid = randomUUID();
    const expiresAt = new Date(Date.now() + 8*60*60*1000);
    await db.execute('INSERT INTO t_sesi (id_sesi,user_id,expires_at) VALUES (?,?,?)',[sid,user.id,expiresAt]);
    const token = jwt.sign({sub:String(user.id),sid},process.env.JWT_SECRET,{expiresIn:process.env.JWT_EXPIRES_IN || '8h'});
    setSessionCookie(res,token);
    delete user.password;
    return res.json({success:true,message:'Login berhasil.',user,token});
  } catch(e) {
    console.error('Login error:',e.message, e.stack);
    const msg = process.env.NODE_ENV === 'production'
      ? 'Terjadi kesalahan server. Coba beberapa saat lagi.'
      : e.message;
    return res.status(500).json({success:false,message:msg});
  }
}
