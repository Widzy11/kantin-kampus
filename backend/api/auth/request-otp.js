import db from '../../config/database.js';
import { sendOtpEmail } from '../../config/email.js';

// Map in-memory: userId → { otp, expiresAt }
// Untuk production bisa pakai DB, tapi in-memory cukup untuk serverless
const otpStore = new Map();

/** Bersihkan OTP yang sudah expired */
function cleanExpired() {
  const now = Date.now();
  for (const [key, val] of otpStore) {
    if (val.expiresAt < now) otpStore.delete(key);
  }
}

/**
 * POST /api/auth/request-otp.php
 * Kirim OTP ke email user yang sedang login
 */
export async function handleRequestOtp(req, res) {
  try {
    cleanExpired();
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, message: 'Belum login.' });

    // Rate limit: satu OTP per 60 detik
    const existing = otpStore.get(String(userId));
    if (existing && existing.expiresAt - Date.now() > 9 * 60 * 1000) {
      return res.status(429).json({
        success: false,
        message: 'Kode OTP sudah dikirim. Tunggu 1 menit sebelum request ulang.'
      });
    }

    // Ambil data user
    const [rows] = await db.execute('SELECT nama, email FROM users WHERE id=?', [userId]);
    if (!rows.length) return res.status(404).json({ success: false, message: 'User tidak ditemukan.' });
    const { nama, email } = rows[0];

    // Generate OTP 6 digit
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10 menit

    otpStore.set(String(userId), { otp, expiresAt });

    // Kirim email
    await sendOtpEmail(email, nama, otp);

    // Sembunyikan sebagian email untuk response
    const maskedEmail = email.replace(/(.{2})(.*)(@.*)/, (_, a, b, c) =>
      a + '*'.repeat(Math.min(b.length, 4)) + c
    );

    return res.json({
      success: true,
      message: `Kode OTP dikirim ke ${maskedEmail}`,
      masked_email: maskedEmail
    });
  } catch (err) {
    console.error('Request OTP error:', err);
    return res.status(500).json({ success: false, message: err.message || 'Gagal mengirim OTP.' });
  }
}

/**
 * Verifikasi OTP — dipanggil dari profile handler sebelum ganti password
 * Return true jika valid, false jika tidak
 */
export function verifyOtp(userId, inputOtp) {
  cleanExpired();
  const entry = otpStore.get(String(userId));
  if (!entry) return { valid: false, reason: 'Kode OTP tidak ditemukan atau sudah kedaluwarsa.' };
  if (Date.now() > entry.expiresAt) {
    otpStore.delete(String(userId));
    return { valid: false, reason: 'Kode OTP sudah kedaluwarsa. Minta kode baru.' };
  }
  if (entry.otp !== String(inputOtp)) {
    return { valid: false, reason: 'Kode OTP tidak valid.' };
  }
  otpStore.delete(String(userId)); // hapus setelah dipakai
  return { valid: true };
}
