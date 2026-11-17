import bcrypt from 'bcryptjs';
import db from '../../config/database.js';
export async function handleRegister(req,res) {
  try {
    const {nim,nama,email,password,buyer_type} = req.body || {};
    if (!nama?.trim() || !email?.trim() || !password) return res.status(422).json({success:false,message:'Nama, email, dan password wajib diisi.'});
    if (String(password).length < 8) return res.status(422).json({success:false,message:'Password minimal 8 karakter.'});
    const [existing] = await db.execute("SELECT id FROM users WHERE lower(email)=lower(?) OR (? <> '' AND nim=?) LIMIT 1",[email.trim(),nim||'',nim||'']);
    if (existing.length) return res.status(409).json({success:false,message:'Email atau NIM sudah terdaftar.'});
    const hash = await bcrypt.hash(password,12);
    await db.execute("INSERT INTO users (nim,nama,email,password,role,buyer_type) VALUES (?,?,?,?,'pembeli',?)",[nim?.trim()||null,nama.trim(),email.trim().toLowerCase(),hash,buyer_type==='dosen'?'dosen':'mahasiswa']);
    return res.status(201).json({success:true,message:'Registrasi berhasil. Silakan login.'});
  } catch(e) { console.error('Register error:',e); return res.status(500).json({success:false,message:'Terjadi kesalahan server.'}); }
}
