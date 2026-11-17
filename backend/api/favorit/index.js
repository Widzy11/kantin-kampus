import db from '../../config/database.js';

export async function handleFavorit(req, res) {
  const userId = req.user?.id;
  const method = req.method;
  try {
    if (method === 'GET') {
      const [rows] = await db.execute(
        `SELECT f.menu_id, m.nama, m.harga, m.foto, m.deskripsi, m.stok, m.is_available,
                k.nama AS nama_kantin, km.nama AS nama_kategori
         FROM favorit_menu f
         JOIN menu m ON f.menu_id = m.id
         JOIN kantin k ON m.kantin_id = k.id
         LEFT JOIN kategori_menu km ON m.kategori_id = km.id
         WHERE f.user_id = ?
         ORDER BY f.created_at DESC`,
        [userId]
      );
      return res.json({ success: true, data: rows });

    } else if (method === 'POST') {
      const { menu_id } = req.body;
      if (!menu_id) return res.status(422).json({ success: false, message: 'menu_id wajib.' });
      await db.execute(
        'INSERT INTO favorit_menu (user_id, menu_id) VALUES (?, ?) ON CONFLICT (user_id, menu_id) DO NOTHING',
        [userId, menu_id]
      );
      return res.json({ success: true, message: 'Menu ditambahkan ke favorit.' });

    } else if (method === 'DELETE') {
      const { menu_id } = req.query;
      if (!menu_id) return res.status(422).json({ success: false, message: 'menu_id wajib.' });
      await db.execute('DELETE FROM favorit_menu WHERE user_id=? AND menu_id=?', [userId, menu_id]);
      return res.json({ success: true, message: 'Menu dihapus dari favorit.' });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}
