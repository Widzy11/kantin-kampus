import db from '../../config/database.js';
import { hitungStatusBuka } from '../../config/kantin-status.js';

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
      if (pengelola_id) { sql += ' AND k.pengelola_id = ?'; params.push(pengelola_id); }
      sql += ' GROUP BY k.id, u.nama ORDER BY k.nama ASC';
      const [rows] = await db.execute(sql, params);

      // Gunakan hari WIB (UTC+7)
      const nowUtc  = new Date();
      const wibDate = new Date(nowUtc.getTime() + (7 * 60 + nowUtc.getTimezoneOffset()) * 60000);
      const hari    = wibDate.getDay();

      // Ambil jadwal hari ini untuk semua kantin sekaligus
      const kantinIds = rows.map(r => r.id);
      let jadwalMap = {};
      if (kantinIds.length) {
        const placeholders = kantinIds.map(() => '?').join(',');
        const [jadwalRows] = await db.execute(
          `SELECT * FROM jam_operasional WHERE kantin_id IN (${placeholders}) AND hari = ?`,
          [...kantinIds, hari]
        );
        jadwalRows.forEach(j => { jadwalMap[j.kantin_id] = j; });
      }

      const result = rows.map(k => {
        const isOpenManual = k.is_open;
        const jadwalHariIni = jadwalMap[k.id] || null;
        const isOpenRealtime = hitungStatusBuka(isOpenManual, jadwalHariIni);
        return { ...k, is_open: isOpenRealtime, is_open_manual: isOpenManual };
      });

      return res.json({ success: true, data: result });

    } else if (method === 'POST') {
      const { pengelola_id, nama, nama_kantin, deskripsi, lokasi, foto, is_open } = req.body;
      if (!nama) return res.status(422).json({ success: false, message: 'Nama kantin wajib diisi.' });
      await db.execute(
        'INSERT INTO kantin (pengelola_id, nama, nama_kantin, deskripsi, lokasi, foto, is_open) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [pengelola_id || null, nama, nama_kantin || nama, deskripsi || null, lokasi || null, foto || null, is_open ?? 1]
      );
      return res.status(201).json({ success: true, message: 'Kantin berhasil ditambahkan.' });

    } else if (method === 'PUT') {
      const { id } = req.query;
      const { nama, nama_kantin, deskripsi, lokasi, foto, is_open, pengelola_id } = req.body;
      if (!id) return res.status(422).json({ success: false, message: 'ID kantin wajib diisi.' });
      if (req.user?.role === 'pengelola') {
        const [owned] = await db.execute('SELECT id FROM kantin WHERE id=? AND pengelola_id=?', [id, req.user.id]);
        if (!owned.length) return res.status(403).json({ success: false, message: 'Akses ditolak.' });
      }
      const fields = [];
      const vals   = [];
      if (nama         !== undefined) { fields.push('nama=?');         vals.push(nama); }
      if (nama_kantin  !== undefined) { fields.push('nama_kantin=?');  vals.push(nama_kantin); }
      if (deskripsi    !== undefined) { fields.push('deskripsi=?');    vals.push(deskripsi || null); }
      if (lokasi       !== undefined) { fields.push('lokasi=?');       vals.push(lokasi || null); }
      if (foto         !== undefined) { fields.push('foto=?');         vals.push(foto || null); }
      if (is_open      !== undefined) { fields.push('is_open=?');      vals.push(Number(is_open)); }
      if (pengelola_id !== undefined && req.user?.role === 'admin') {
        fields.push('pengelola_id=?'); vals.push(pengelola_id || null);
      }
      if (!fields.length) return res.status(422).json({ success: false, message: 'Tidak ada data yang diubah.' });
      vals.push(id);
      await db.execute(`UPDATE kantin SET ${fields.join(',')} WHERE id=?`, vals);
      return res.json({ success: true, message: 'Kantin berhasil diperbarui.' });
    }
  } catch (err) {
    console.error('Kantin error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
}
