import jwt from 'jsonwebtoken';
import db from '../config/database.js';

const cookieName = process.env.COOKIE_NAME || 'kantin_session';

export function setSessionCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  // Set cookie sebagai fallback
  res.cookie(cookieName, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
    maxAge: 8 * 60 * 60 * 1000
  });
  // Expose token di response header agar frontend bisa simpan di localStorage
  res.setHeader('X-Auth-Token', token);
}

export function clearSessionCookie(res) {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(cookieName, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/'
  });
}

export async function authenticate(req, res, next) {
  try {
    // Ambil token dari cookie, Authorization header, atau X-Auth-Token header
    const token = req.cookies?.[cookieName]
      || (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
      || req.headers['x-auth-token']
      || '';
    if (!token) return res.status(401).json({ success:false, message:'Silakan login terlebih dahulu.' });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const [sessions] = await db.execute(
      `SELECT s.id_sesi, u.id, u.nim, u.nama, u.email, u.role, u.buyer_type, u.is_active, u.foto
       FROM t_sesi s JOIN users u ON u.id = s.user_id
       WHERE s.id_sesi = $1 AND s.user_id = $2 AND s.revoked_at IS NULL AND s.expires_at > NOW() AND u.is_active = 1`,
      [payload.sid, payload.sub]
    );
    if (!sessions.length) return res.status(401).json({ success:false, message:'Sesi tidak berlaku. Silakan login kembali.' });
    req.user = sessions[0];
    req.headers['x-user-id'] = String(req.user.id);
    req.headers['x-role'] = req.user.role;
    next();
  } catch(e) {
    console.error('Auth error:', e.message);
    return res.status(401).json({ success:false, message:'Autentikasi tidak valid atau sesi kedaluwarsa.' });
  }
}

export function allowRoles(...roles) {
  return (req,res,next) => roles.includes(req.user?.role)
    ? next()
    : res.status(403).json({success:false,message:'Anda tidak memiliki hak akses untuk tindakan ini.'});
}
