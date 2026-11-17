import db from '../../config/database.js';
import bcrypt from 'bcryptjs';
import { sendOtpEmail } from '../../config/email.js';

// Map in-memory: email → { otp, expiresAt, userId }
const fpStore = new Map();

function cleanExpired() {
  const now = Date.now();
  for (const [key, val] of fpStore) {
    if (val.expiresAt < now) fpStore.delete(key);
  }
}

/**
 * POST /api/auth/forgot-password.php
 * Step 1: Kirim OTP ke email
 * Body: { email }
 *
 * Step 2: Reset password dengan OTP
 * Body: { email, otp, password }
 */
export async function handleForgotPassword(req, res) {
  try {
    cleanExpired();
    const { email, otp, password } = req.body || {};

    if (!email) {
      return res.status(422).json({ success: false, message: 'Email wajib diisi.' });
    }

    // Cari user berdasarkan email
    const [rows] = await db.execute(
      'SELECT id, nama, email FROM users WHERE email = ? LIMIT 1',
      [email.trim().toLowerCase()]
    );

    // ── STEP 1: Kirim OTP ──────────────────────────────────────
    if (!otp && !password) {
      // Sembunyikan apakah email terdaftar atau tidak (keamanan)
      if (!rows.length) {
        return res.json({
          success: true,
          message: 'Jika email terdaftar, kode OTP akan dikirim.'
        });
      }

      const user = rows[0];
      const key  = email.trim().toLowerCase();

      // Rate limit: 1 menit
      const existing = fpStore.get(key);
      if (existing && existing.expiresAt - Date.now() > 9 * 60 * 1000) {
        return res.status(429).json({
          success: false,
          message: 'Kode OTP sudah dikirim. Tunggu 1 menit sebelum request ulang.'
        });
      }

      const otpCode  = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = Date.now() + 10 * 60 * 1000; // 10 menit
      fpStore.set(key, { otp: otpCode, expiresAt, userId: user.id });

      await sendOtpEmail(user.email, user.nama, otpCode);

      const masked = user.email.replace(/(.{2})(.*)(@.*)/, (_, a, b, c) =>
        a + '*'.repeat(Math.min(b.length, 4)) + c
      );
      return res.json({
        success: true,
        message: `Kode OTP dikirim ke ${masked}`
      });
    }

    // ── STEP 2: Reset password dengan OTP ─────────────────────
    if (!otp || !password) {
      return res.status(422).json({ success: false, message: 'OTP dan password baru wajib diisi.' });
    }
    if (String(password).length < 6) {
      return res.status(422).json({ success: false, message: 'Password minimal 6 karakter.' });
    }

    const key   = email.trim().toLowerCase();
    const entry = fpStore.get(key);

    if (!entry) {
      return res.status(400).json({ success: false, message: 'Kode OTP tidak ditemukan atau sudah kedaluwarsa.' });
    }
    if (Date.now() > entry.expiresAt) {
      fpStore.delete(key);
      return res.status(400).json({ success: false, message: 'Kode OTP sudah kedaluwarsa. Minta kode baru.' });
    }
    if (entry.otp !== String(otp)) {
      return res.status(400).json({ success: false, message: 'Kode OTP tidak valid.' });
    }

    // OTP valid — reset password
    const hash = await bcrypt.hash(String(password), 12);
    await db.execute('UPDATE users SET password = ? WHERE id = ?', [hash, entry.userId]);
    fpStore.delete(key);

    return res.json({ success: true, message: 'Password berhasil direset. Silakan login.' });

  } catch (err) {
    console.error('Forgot password error:', err);
    return res.status(500).json({ success: false, message: 'Terjadi kesalahan server.' });
  }
}
