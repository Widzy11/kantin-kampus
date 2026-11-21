import db from '../../config/database.js';

// Hitung status buka real-time:
// is_open=0 = tutup paksa oleh pengelola (override)
// is_open=1 = cek jadwal hari ini
function hitungBuka(isOpen, jadwalAktif, jamBuka, jamTutup) {
  if (!isOpen) return 0; // tutup paksa, abaikan jadwal
  if (jadwalAktif === null || jadwalAktif === undefined) return 1; // tidak ada jadwal, is_open=1 = buka
  if (!jadwalAktif) return 0; // hari ini tidak aktif di jadwal
  const now   = new Date();
  const waktu = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
  const buka  = jamBuka?.slice(0,5)  || '00:00';
  const tutup = jamTutup?.slice(0,5) || '23:59';
  return (waktu >= buka && waktu < tutup) ? 1 : 0;
}

export async function handleMenu(req, res) {
  const method = req.method;
  try {
    if (method === 'GET') {
      const { kantin_id, kategori_id } = req.query;
      const hari = new Date().getDay();

      // JOIN dengan jam_operasional untuk hitung status buka real-time
      let sql = `SELECT m.*, k.nama AS nama_kantin, k.is_open AS _is_open_raw,
                        km.nama AS nama_kategori,
                        j.is_active AS _jadwal_aktif,
                        j.jam_buka  AS _jadwal_buka,
                        j.jam_tutup AS _jadwal_tutup
                 FROM menu m
                 JOIN kantin k ON m.kantin_id = k.id
                 LEFT JOIN kategori_menu km ON m.kategori_id = km.id
                 LEFT JOIN jam_operasional j ON j.kantin_id = k.id AND j.hari = $1
                 WHERE m.is_available = 1`;
      const params = [hari];
      if (kantin_id)   { sql += ` AND m.kantin_id = $${params.length+1}`;   params.push(kantin_id); }
      if (kategori_id) { sql += ` AND m.kategori_id = $${params.length+1}`; params.push(kategori_id); }
      sql += " ORDER BY m.nama ASC";

      const [rows] = await db.execute(sql, params);

      // Hitung kantin_is_open real-time dan bersihkan kolom internal
      const data = rows.map(r => {
        const { _is_open_raw, _jadwal_aktif, _jadwal_buka, _jadwal_tutup, ...rest } = r;
        return {
          ...rest,
          kantin_is_open: hitungBuka(_is_open_raw, _jadwal_aktif, _jadwal_buka, _jadwal_tutup)
        };
      });

      return res.json({ success: true, data });

    } else if (method === 'POST') {
      const { kantin_id, kategori_id, nama, deskripsi, harga, foto, stok, is_available } = req.body;
      if (req.user?.role === 'pengelola') {
        const [owned] = await db.execute('SELECT id FROM kantin WHERE id=? AND pengelola_id=?', [kantin_id, req.user.id]);
        if (!owned.length) return res.status(403).json({ success: false, message: 'Anda hanya dapat mengelola menu kantin sendiri.' });
      }
      if (!kantin_id || !nama || !harga) {
        return res.status(422).json({ success: false, message: "Kantin, nama, dan harga wajib diisi." });
      }
      await db.execute(
        "INSERT INTO menu (kantin_id, kategori_id, nama, deskripsi, harga, foto, stok, is_available) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [kantin_id, kategori_id || null, nama, deskripsi || null, harga, foto || null, stok ?? 0, is_available ?? 1]
      );
      return res.status(201).json({ success: true, message: "Menu berhasil ditambahkan." });

    } else if (method === 'PUT') {
      const { id } = req.query;
      const { kantin_id, kategori_id, nama, deskripsi, harga, foto, stok, is_available } = req.body;
      if (!id) return res.status(422).json({ success: false, message: "ID menu wajib diisi." });
      if (req.user?.role === 'pengelola') {
        const [owned]  = await db.execute('SELECT m.id FROM menu m JOIN kantin k ON k.id=m.kantin_id WHERE m.id=? AND k.pengelola_id=?', [id, req.user.id]);
        const [target] = await db.execute('SELECT id FROM kantin WHERE id=? AND pengelola_id=?', [kantin_id, req.user.id]);
        if (!owned.length || !target.length) return res.status(403).json({ success: false, message: 'Anda hanya dapat mengelola menu kantin sendiri.' });
      }
      await db.execute(
        "UPDATE menu SET kantin_id=?, kategori_id=?, nama=?, deskripsi=?, harga=?, foto=?, stok=?, is_available=? WHERE id=?",
        [kantin_id, kategori_id || null, nama, deskripsi || null, harga, foto || null, stok ?? 0, is_available ?? 1, id]
      );
      return res.json({ success: true, message: "Menu berhasil diperbarui." });

    } else if (method === 'DELETE') {
      const { id } = req.query;
      if (!id) return res.status(422).json({ success: false, message: "ID menu wajib diisi." });
      if (req.user?.role === 'pengelola') {
        const [owned] = await db.execute('SELECT m.id FROM menu m JOIN kantin k ON k.id=m.kantin_id WHERE m.id=? AND k.pengelola_id=?', [id, req.user.id]);
        if (!owned.length) return res.status(403).json({ success: false, message: 'Anda tidak dapat menghapus menu kantin lain.' });
      }
      await db.execute("DELETE FROM menu WHERE id = ?", [id]);
      return res.json({ success: true, message: "Menu berhasil dihapus." });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}
