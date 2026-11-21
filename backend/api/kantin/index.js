import db from '../../config/database.js';

// Status kantin = nilai is_open di DB (diset manual oleh pengelola via toggle)
// Jadwal otomatis hanya memperbarui is_open saat pengelola klik Simpan di Jam Operasional
function hitungIsOpen(isOpenManual) {
  return isOpenManual ? 1 : 0;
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

      // is_open = nilai manual dari DB, is_open_manual = sama (untuk UI toggle)
      const result = rows.map(k => ({
        ...k,
        is_open: hitungIsOpen(k.is_open),
        is_open_manual: k.is_open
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
