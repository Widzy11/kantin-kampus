import db from '../../config/database.js';

export async function handleMenu(req, res) {
  const method = req.method;
  try {
    if (method === 'GET') {
      const { kantin_id, kategori_id } = req.query;
      console.log('[MENU] GET kantin_id=', kantin_id);

      let sql = `SELECT m.*, k.nama AS nama_kantin, k.is_open AS kantin_is_open,
                        km.nama AS nama_kategori
                 FROM menu m
                 JOIN kantin k ON m.kantin_id = k.id
                 LEFT JOIN kategori_menu km ON m.kategori_id = km.id
                 WHERE m.is_available = 1`;
      const params = [];
      if (kantin_id)   { sql += ' AND m.kantin_id = ?';   params.push(kantin_id); }
      if (kategori_id) { sql += ' AND m.kategori_id = ?'; params.push(kategori_id); }
      sql += ' ORDER BY m.nama ASC';

      const [rows] = await db.execute(sql, params);
      return res.json({ success: true, data: rows, _v: 3 });

    } else if (method === 'POST') {
      const { kantin_id, kategori_id, nama, deskripsi, harga, foto, stok, is_available } = req.body;
      if (req.user?.role === 'pengelola') {
        const [owned] = await db.execute('SELECT id FROM kantin WHERE id=? AND pengelola_id=?', [kantin_id, req.user.id]);
        if (!owned.length) return res.status(403).json({ success: false, message: 'Anda hanya dapat mengelola menu kantin sendiri.' });
      }
      if (!kantin_id || !nama || !harga) {
        return res.status(422).json({ success: false, message: 'Kantin, nama, dan harga wajib diisi.' });
      }
      await db.execute(
        'INSERT INTO menu (kantin_id, kategori_id, nama, deskripsi, harga, foto, stok, is_available) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [kantin_id, kategori_id || null, nama, deskripsi || null, harga, foto || null, stok ?? 0, is_available ?? 1]
      );
      return res.status(201).json({ success: true, message: 'Menu berhasil ditambahkan.' });

    } else if (method === 'PUT') {
      const { id } = req.query;
      const { kantin_id, kategori_id, nama, deskripsi, harga, foto, stok, is_available } = req.body;
      if (!id) return res.status(422).json({ success: false, message: 'ID menu wajib diisi.' });
      if (req.user?.role === 'pengelola') {
        const [owned]  = await db.execute('SELECT m.id FROM menu m JOIN kantin k ON k.id=m.kantin_id WHERE m.id=? AND k.pengelola_id=?', [id, req.user.id]);
        const [target] = await db.execute('SELECT id FROM kantin WHERE id=? AND pengelola_id=?', [kantin_id, req.user.id]);
        if (!owned.length || !target.length) return res.status(403).json({ success: false, message: 'Anda hanya dapat mengelola menu kantin sendiri.' });
      }
      await db.execute(
        'UPDATE menu SET kantin_id=?, kategori_id=?, nama=?, deskripsi=?, harga=?, foto=?, stok=?, is_available=? WHERE id=?',
        [kantin_id, kategori_id || null, nama, deskripsi || null, harga, foto || null, stok ?? 0, is_available ?? 1, id]
      );
      return res.json({ success: true, message: 'Menu berhasil diperbarui.' });

    } else if (method === 'DELETE') {
      const { id } = req.query;
      if (!id) return res.status(422).json({ success: false, message: 'ID menu wajib diisi.' });
      if (req.user?.role === 'pengelola') {
        const [owned] = await db.execute('SELECT m.id FROM menu m JOIN kantin k ON k.id=m.kantin_id WHERE m.id=? AND k.pengelola_id=?', [id, req.user.id]);
        if (!owned.length) return res.status(403).json({ success: false, message: 'Anda tidak dapat menghapus menu kantin lain.' });
      }
      await db.execute('DELETE FROM menu WHERE id = ?', [id]);
      return res.json({ success: true, message: 'Menu berhasil dihapus.' });
    }
  } catch (err) {
    console.error('Menu handler error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
}
