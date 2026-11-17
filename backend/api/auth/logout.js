import db from '../../config/database.js';
import { clearSessionCookie } from '../../middleware/auth.js';
export async function handleLogout(req,res) {
  try {
    const token = req.cookies?.[process.env.COOKIE_NAME || 'kantin_session'];
    if (token) {
      const jwt = await import('jsonwebtoken');
      const payload = jwt.default.decode(token);
      if (payload?.sid) await db.execute('UPDATE t_sesi SET revoked_at=NOW() WHERE id_sesi=?',[payload.sid]);
    }
  } catch {}
  clearSessionCookie(res);
  return res.json({success:true,message:'Logout berhasil.'});
}
