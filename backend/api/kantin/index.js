import db from '../../config/database.js';

// Hitung apakah kantin sekarang buka berdasarkan jadwal, kecuali di-override manual
async function hitungIsOpen(kantinId, isOpenManual) {
  try {
    // Jika toggle manual = 0, tutup paksa — jadwal diabaikan
    if (!isOpenManual) return 0;

    const now   = new Date();
    const hari  = now.getDay();
    const waktu = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
    const [rows] = await db.execute(
      'SELECT * FROM jam_operasional WHERE kantin_id = $1 AND hari = $2 LIMIT 1',
      [kantinId, hari]
    );
    // Tidak ada jadwal hari ini — gunakan is_open manual (sudah 1 dari pengecekan di atas)
    if (!rows.length) return 1;
    const jadwal = rows[0];
    // Hari ini tidak aktif di jadwal
    if (!jadwal.is_active) return 0;
    // Cek apakah waktu sekarang dalam jam operasional
    const jamBuka  = jadwal.jam_buka?.slice(0,5)  || '07:00';
    const jamTutup = jadwal.jam_tutup?.slice(0,5) || '17:00';
    return (waktu >= jamBuka && waktu < jamTutup) ? 1 : 0;
  } catch {
    return isOpenManual ? 1 : 0;
  }
}

export async function handleKantin(req, res) {
  const method = req.method;
  try {
    if (method === 'GET') {
      const pengelola_id = req.user?.role === 'pengelola' ? req.user.id : req.query.pengelola_id;
      let sql = `SELECT k.*,
                   u.nama AS nama_pengelola,
                   COUNT(m.id) AS jumlah_menu
                 FROM kantin k
                 LEFT JOIN users u ON k.pengelola_id = u.id
                 LEFT JOIN menu m ON m.kantin_id = k.id
                 WHERE 1=1`;
      const params = [];
      if (pengelola_id) { sql += " AND k.pengelola_id = $1"; params.push(pengelola_id); }
      sql += " GROUP BY k.id, u.nama ORDER BY k.nama ASC";
      const [rows] = await db.execute(sql, params);

      // Hitung is_open dinamis dari jadwal untuk setiap kantin
      // is_open_manual = nilai asli dari DB (untuk toggle di UI)
      // is_open = status real-time (untuk tampilan buka/tutup)
      const result = await Promise.all(rows.map(async k => {
        const isOpenManual = k.is_open;
        const isOpenRealtime = await hitungIsOpen(k.id, k.is_open);
        return { ...k, is_open: isOpenRealtime, is_open_manual: isOpenManual };
      }));

      return res.json({ success: true, data: result });

    } else if (method === 'POST') {
      const { pengelola_id, nama, nama_kantin, deskripsi, lokasi, foto, is_open } = req.body;
      if (!nama) {
        return res.status(422).json({ success: false, message: "Nama kantin wajib diisi." });
      }
      await db.execute(
        "INSERT INTO kantin (pengelola_id, nama, nama_kantin, deskripsi, lokasi, foto, is_open) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [pengelola_id || null, nama, nama_kantin || nama, deskripsi || null, lokasi || null, foto || null, is_open ?? 1]
      );
      return res.status(201).json({ success: true, message: "Kantin berhasil ditambahkan." });

    } else if (method === 'PUT') {
      const { id } = req.query;
      const { nama, nama_kantin, deskripsi, lokasi, foto, is_open, pengelola_id } = req.body;
      if (!id) {
        return res.status(422).json({ success: false, message: "ID kantin wajib diisi." });
      }
      // Pengelola hanya bisa update kantinnya sendiri
      if (req.user?.role === 'pengelola') {
        const [owned] = await db.execute('SELECT id FROM kantin WHERE id=? AND pengelola_id=?', [id, req.user.id]);
        if (!owned.length) return res.status(403).json({success:false,message:'Akses ditolak.'});
      }

      // Build dynamic update — only update provided fields
      const fields = [];
      const vals   = [];
      if (nama        !== undefined) { fields.push('nama=?');         vals.push(nama); }
      if (nama_kantin !== undefined) { fields.push('nama_kantin=?');  vals.push(nama_kantin); }
      if (deskripsi   !== undefined) { fields.push('deskripsi=?');    vals.push(deskripsi || null); }
      if (lokasi      !== undefined) { fields.push('lokasi=?');       vals.push(lokasi || null); }
      if (foto        !== undefined) { fields.push('foto=?');         vals.push(foto || null); }
      if (is_open     !== undefined) { fields.push('is_open=?');      vals.push(Number(is_open)); }
      if (pengelola_id !== undefined && req.user?.role === 'admin') {
        fields.push('pengelola_id=?'); vals.push(pengelola_id || null);
      }
      if (!fields.length) return res.status(422).json({success:false,message:'Tidak ada data yang diubah.'});
      vals.push(id);
      await db.execute(`UPDATE kantin SET ${fields.join(',')} WHERE id=?`, vals);
      return res.json({ success: true, message: "Kantin berhasil diperbarui." });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}
