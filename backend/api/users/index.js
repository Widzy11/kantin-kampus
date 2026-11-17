import bcrypt from 'bcryptjs';
import db from '../../config/database.js';

export async function handleUsersIndex(req, res) {
  const method = req.method;
  try {
    // ── GET: List semua pengguna ──
    if (method === 'GET') {
      const [rows] = await db.execute(
        "SELECT id, nim, nama, email, role, buyer_type, is_active FROM users ORDER BY id ASC"
      );
      return res.json({ success: true, data: rows });

    // ── POST: Buat user baru (by admin) ──
    } else if (method === 'POST') {
      const { nama, email, password, role, nim, buyer_type } = req.body || {};

      if (!nama?.trim() || !email?.trim() || !password || !role) {
        return res.status(422).json({ success: false, message: 'Nama, email, password, dan role wajib diisi.' });
      }
      if (String(password).length < 8) {
        return res.status(422).json({ success: false, message: 'Password minimal 8 karakter.' });
      }
      if (!['admin', 'pengelola', 'pembeli'].includes(role)) {
        return res.status(422).json({ success: false, message: 'Role tidak valid.' });
      }

      // Cek duplikat email
      const [dupEmail] = await db.execute(
        "SELECT id FROM users WHERE lower(email) = lower(?)", [email.trim()]
      );
      if (dupEmail.length > 0) {
        return res.status(409).json({ success: false, message: 'Email sudah terdaftar.' });
      }

      // Cek duplikat NIM jika diisi
      if (nim?.trim()) {
        const [dupNim] = await db.execute(
          "SELECT id FROM users WHERE nim = ?", [nim.trim()]
        );
        if (dupNim.length > 0) {
          return res.status(409).json({ success: false, message: 'NIM sudah terdaftar.' });
        }
      }

      const hash = await bcrypt.hash(String(password), 12);
      const resolvedBuyerType = role === 'pembeli' ? (buyer_type === 'dosen' ? 'dosen' : 'mahasiswa') : null;

      await db.execute(
        "INSERT INTO users (nim, nama, email, password, role, buyer_type, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)",
        [nim?.trim() || null, nama.trim(), email.trim().toLowerCase(), hash, role, resolvedBuyerType]
      );

      return res.status(201).json({ success: true, message: 'User berhasil dibuat.' });

    // ── PUT: Edit data pengguna ──
    } else if (method === 'PUT') {
      const { id } = req.query;
      const { nama, email, role, is_active } = req.body;

      if (!id) {
        return res.status(422).json({ success: false, message: "ID pengguna wajib diisi." });
      }
      if (!nama || !email) {
        return res.status(422).json({ success: false, message: "Nama dan email wajib diisi." });
      }
      if (role && !['admin','pengelola','pembeli'].includes(role)) {
        return res.status(422).json({success:false,message:'Role pengguna tidak valid.'});
      }

      // Cek apakah pengguna ada
      const [existing] = await db.execute("SELECT id,role,is_active FROM users WHERE id = ?", [id]);
      if (existing.length === 0) {
        return res.status(404).json({ success: false, message: "Pengguna tidak ditemukan." });
      }

      // Cek email duplikat (selain pengguna ini sendiri)
      const [dupEmail] = await db.execute(
        "SELECT id FROM users WHERE lower(email) = lower(?) AND id != ?", [email, id]
      );
      if (dupEmail.length > 0) {
        return res.status(422).json({ success: false, message: "Email sudah digunakan pengguna lain." });
      }

      const nextRole = role || existing[0].role;
      const nextActive = Number(is_active ?? 1);
      if (existing[0].role === 'admin' && (nextRole !== 'admin' || nextActive !== 1)) {
        const [adminCount] = await db.execute("SELECT COUNT(*) AS c FROM users WHERE role='admin' AND is_active=1");
        if (Number(adminCount[0].c) <= 1) return res.status(400).json({success:false,message:'Tidak dapat menonaktifkan atau menurunkan role Admin terakhir.'});
      }
      await db.execute(
        "UPDATE users SET nama = ?, email = ?, role = ?, is_active = ? WHERE id = ?",
        [nama.trim(), email.trim().toLowerCase(), nextRole, nextActive, id]
      );

      return res.json({ success: true, message: "Pengguna berhasil diperbarui." });

    // ── DELETE: Hapus pengguna ──
    } else if (method === 'DELETE') {
      const { id } = req.query;

      if (!id) {
        return res.status(422).json({ success: false, message: "ID pengguna wajib diisi." });
      }

      // Cek apakah pengguna ada
      const [existing] = await db.execute("SELECT id, role FROM users WHERE id = ?", [id]);
      if (existing.length === 0) {
        return res.status(404).json({ success: false, message: "Pengguna tidak ditemukan." });
      }

      // Jangan hapus akun admin terakhir
      if (existing[0].role === 'admin') {
        const [adminCount] = await db.execute(
          "SELECT COUNT(*) AS c FROM users WHERE role = 'admin'"
        );
        if (adminCount[0].c <= 1) {
          return res.status(400).json({
            success: false,
            message: "Tidak dapat menghapus admin terakhir."
          });
        }
      }

      await db.execute("DELETE FROM users WHERE id = ?", [id]);

      return res.json({ success: true, message: "Pengguna berhasil dihapus." });
    }
  } catch (err) {
    console.error(err);
    if (err.code === '23503') return res.status(409).json({success:false,message:'Pengguna masih memiliki data transaksi atau relasi aktif dan tidak dapat dihapus.'});
    return res.status(500).json({ success: false, message: 'Terjadi kesalahan server.' });
  }
}
