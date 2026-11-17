import db from '../../config/database.js';

export async function handleNotifikasi(req, res) {
  const method = req.method;
  try {
    if (method === 'GET') {
      const userId = req.user?.id || req.headers['x-user-id'];
      if (!userId) {
        return res.status(422).json({ success: false, message: "User ID wajib diisi." });
      }
      const [rows] = await db.execute(
        "SELECT * FROM notifikasi WHERE user_id = ? ORDER BY created_at DESC",
        [userId]
      );
      const unread = rows.filter(n => !n.is_read).length;
      return res.json({ success: true, data: rows, unread });

    } else if (method === 'PUT') {
      const userId = req.user?.id || req.headers['x-user-id'];
      const { id } = req.query;
      if (id) {
        // Tandai satu notifikasi sebagai dibaca
        await db.execute("UPDATE notifikasi SET is_read = 1 WHERE id = ? AND user_id = ?", [id, userId]);
      } else if (userId) {
        // Tandai semua sebagai dibaca
        await db.execute("UPDATE notifikasi SET is_read = 1 WHERE user_id = ?", [userId]);
      }
      return res.json({ success: true, message: "Notifikasi ditandai dibaca." });
    }
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}
