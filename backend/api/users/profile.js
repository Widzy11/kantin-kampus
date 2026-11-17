import db from '../../config/database.js';
import bcrypt from 'bcryptjs';
import { verifyOtp } from '../auth/request-otp.js';

export async function handleProfile(req,res) {
  try {
    const {nama, email, phone, nim, password, otp} = req.body || {};

    // Jika hanya update password — wajib verifikasi OTP dulu
    if (password && !nama && !email) {
      if (String(password).length < 8) return res.status(422).json({success:false,message:'Password minimal 8 karakter.'});

      // Verifikasi OTP
      if (!otp) return res.status(422).json({success:false,message:'Kode OTP wajib diisi untuk ganti password.'});
      const otpResult = verifyOtp(req.user.id, otp);
      if (!otpResult.valid) return res.status(400).json({success:false,message:otpResult.reason});

      const hash = await bcrypt.hash(password, 12);
      await db.execute('UPDATE users SET password=? WHERE id=?', [hash, req.user.id]);
      return res.json({success:true, message:'Password berhasil diperbarui.'});
    }

    if (!nama?.trim() || !email?.trim()) return res.status(422).json({success:false,message:'Nama dan email wajib diisi.'});
    const [dupes] = await db.execute('SELECT id FROM users WHERE lower(email)=lower(?) AND id<>?',[email.trim(),req.user.id]);
    if (dupes.length) return res.status(409).json({success:false,message:'Email sudah digunakan.'});
    if (password && String(password).length < 8) return res.status(422).json({success:false,message:'Password minimal 8 karakter.'});

    if (password) {
      // Ganti password bersamaan dengan profil — wajib OTP juga
      if (!otp) return res.status(422).json({success:false,message:'Kode OTP wajib diisi untuk ganti password.'});
      const otpResult = verifyOtp(req.user.id, otp);
      if (!otpResult.valid) return res.status(400).json({success:false,message:otpResult.reason});

      const hash = await bcrypt.hash(password, 12);
      await db.execute('UPDATE users SET nama=?,email=?,phone=?,nim=?,password=? WHERE id=?',
        [nama.trim(), email.trim().toLowerCase(), phone||null, nim||null, hash, req.user.id]);
    } else {
      await db.execute('UPDATE users SET nama=?,email=?,phone=?,nim=? WHERE id=?',
        [nama.trim(), email.trim().toLowerCase(), phone||null, nim||null, req.user.id]);
    }
    const [users] = await db.execute('SELECT id,nim,nama,email,role,buyer_type,phone FROM users WHERE id=?',[req.user.id]);
    return res.json({success:true, message:'Profil berhasil diperbarui.', user:users[0]});
  } catch(e) {
    console.error(e);
    return res.status(500).json({success:false,message:'Gagal memperbarui profil.'});
  }
}
