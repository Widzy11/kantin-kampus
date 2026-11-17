import nodemailer from 'nodemailer';

// Konfigurasi transport email via SMTP (Gmail atau SMTP lain)
const transporter = nodemailer.createTransport({
  host:   process.env.SMTP_HOST   || 'smtp.gmail.com',
  port:   Number(process.env.SMTP_PORT || 587),
  secure: process.env.SMTP_SECURE === 'true', // false untuk port 587 (STARTTLS)
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS, // Gmail: App Password (bukan password akun)
  },
});

/**
 * Kirim email OTP verifikasi ganti password
 * @param {string} to    - Email tujuan
 * @param {string} nama  - Nama penerima
 * @param {string} otp   - Kode OTP 6 digit
 */
export async function sendOtpEmail(to, nama, otp) {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    throw new Error('Konfigurasi email belum lengkap. Hubungi administrator.');
  }

  await transporter.sendMail({
    from: `"Kantin Kampus" <${process.env.SMTP_USER}>`,
    to,
    subject: `Kode Verifikasi Ganti Password - ${otp}`,
    html: `
      <!DOCTYPE html>
      <html>
      <head><meta charset="UTF-8"></head>
      <body style="font-family:sans-serif;background:#f4f6f3;margin:0;padding:20px">
        <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,.08)">
          <div style="background:#27734d;padding:28px 32px;text-align:center">
            <div style="font-size:28px;font-weight:800;color:#fff;letter-spacing:-1px">
              <span style="background:rgba(255,255,255,.2);padding:4px 10px;border-radius:8px">K</span>
              antin<span style="opacity:.85">Kampus</span>
            </div>
          </div>
          <div style="padding:32px">
            <p style="font-size:16px;font-weight:700;margin:0 0 8px">Halo, ${nama} 👋</p>
            <p style="font-size:14px;color:#6b7a6e;margin:0 0 24px;line-height:1.6">
              Kamu meminta untuk mengganti password akun Kantin Kampus.<br>
              Gunakan kode verifikasi berikut:
            </p>
            <div style="background:#f4f6f3;border-radius:12px;padding:24px;text-align:center;margin-bottom:24px">
              <div style="font-size:40px;font-weight:800;letter-spacing:12px;color:#27734d">${otp}</div>
              <div style="font-size:12px;color:#6b7a6e;margin-top:8px">Berlaku selama <strong>10 menit</strong></div>
            </div>
            <p style="font-size:13px;color:#6b7a6e;margin:0;line-height:1.6">
              Jika kamu tidak meminta perubahan password, abaikan email ini.<br>
              Password tidak akan berubah sampai kamu memasukkan kode ini.
            </p>
          </div>
          <div style="background:#f4f6f3;padding:16px 32px;text-align:center">
            <p style="font-size:11px;color:#aab;margin:0">© 2026 Kantin Kampus. Jangan balas email ini.</p>
          </div>
        </div>
      </body>
      </html>
    `,
  });
}
