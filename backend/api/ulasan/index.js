import db from '../../config/database.js';

export async function handleUlasan(req, res) {
  const method = req.method;
  try {
    // GET /api/ulasan/index.php?menu_id=X — ambil ulasan satu menu
    // GET /api/ulasan/index.php?menu_ids=1,2,3 — batch rata-rata untuk banyak menu
    // GET /api/ulasan/index.php?my_ratings=1 — menu yang bisa dirating + rating user
    if (method === 'GET') {
      const { menu_id, menu_ids, my_ratings } = req.query;

      // Semua menu yang pernah dipesan user (selesai) + rating yang sudah diberikan
      if (my_ratings) {
        if (!req.user?.id) return res.status(401).json({ success: false, message: 'Login diperlukan.' });
        const [rows] = await db.execute(
          `SELECT
              dp.menu_id,
              p.id AS pesanan_id,
              u.rating,
              u.komentar
           FROM detail_pesanan dp
           JOIN pesanan p ON dp.pesanan_id = p.id
           LEFT JOIN ulasan u ON u.menu_id = dp.menu_id
                              AND u.pesanan_id = p.id
                              AND u.user_id = p.pembeli_id
           WHERE p.pembeli_id = ?
             AND p.status = 'selesai'
           GROUP BY dp.menu_id, p.id, u.rating, u.komentar
           ORDER BY p.created_at DESC`,
          [req.user.id]
        );
        // Deduplicate: satu entri per menu_id (ambil yang ada rating dulu, lalu yang terbaru)
        const seen = new Map();
        rows.forEach(r => {
          const existing = seen.get(r.menu_id);
          if (!existing || (!existing.rating && r.rating)) {
            seen.set(r.menu_id, r);
          }
        });
        return res.json({ success: true, data: Array.from(seen.values()) });
      }

      // Batch rata-rata
      if (menu_ids) {
        const ids = menu_ids.split(',').map(x => x.trim()).filter(Boolean);
        if (!ids.length) return res.json({ success: true, data: [] });
        const [rows] = await db.execute(
          `SELECT menu_id,
                  ROUND(AVG(rating)::numeric, 1) AS rata_rata,
                  COUNT(*) AS total
           FROM ulasan WHERE menu_id IN (${ids.map(()=>'?').join(',')})
           GROUP BY menu_id`,
          ids
        );
        return res.json({ success: true, data: rows });
      }

      if (!menu_id) return res.status(422).json({ success: false, message: 'menu_id wajib.' });
      const [rows] = await db.execute(
        `SELECT u.id, u.menu_id, u.user_id, u.rating, u.komentar, u.created_at,
                us.nama AS nama_user
         FROM ulasan u
         JOIN users us ON u.user_id = us.id
         WHERE u.menu_id = ?
         ORDER BY u.created_at DESC`,
        [menu_id]
      );
      // Hitung rata-rata di SQL agar konsisten dengan batch endpoint
      const [avgRow] = await db.execute(
        `SELECT ROUND(AVG(rating)::numeric, 1) AS rata_rata, COUNT(*) AS total
         FROM ulasan WHERE menu_id = ?`,
        [menu_id]
      );
      const rata_rata = avgRow[0]?.rata_rata != null
        ? String(Number(avgRow[0].rata_rata).toFixed(1))
        : null;
      const total = Number(avgRow[0]?.total ?? 0);
      return res.json({ success: true, data: rows, rata_rata, total });

    // POST /api/ulasan/index.php — tulis ulasan (pembeli)
    } else if (method === 'POST') {
      const { pesanan_id, ulasan: items } = req.body;
      // items = [{ menu_id, rating, komentar }, ...]
      if (!pesanan_id || !Array.isArray(items) || !items.length) {
        return res.status(422).json({ success: false, message: 'pesanan_id dan ulasan wajib.' });
      }

      // Validasi: pesanan harus milik user ini dan sudah selesai
      const [pesananRows] = await db.execute(
        'SELECT * FROM pesanan WHERE id=? AND pembeli_id=?',
        [pesanan_id, req.user.id]
      );
      if (!pesananRows.length) return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan.' });
      if (pesananRows[0].status !== 'selesai') {
        return res.status(400).json({ success: false, message: 'Ulasan hanya bisa diberikan untuk pesanan yang sudah selesai.' });
      }

      // Ambil menu_id yang valid di pesanan ini (filter null karena menu bisa dihapus)
      const [detailRows] = await db.execute(
        'SELECT menu_id FROM detail_pesanan WHERE pesanan_id=? AND menu_id IS NOT NULL',
        [pesanan_id]
      );
      const validMenuIds = new Set(detailRows.map(d => String(d.menu_id)));

      const errors = [];
      let saved = 0;

      for (const item of items) {
        // Validasi rating
        if (!item.menu_id || !item.rating || item.rating < 1 || item.rating > 5) {
          errors.push(`Rating untuk menu ${item.menu_id || '?'} tidak valid (harus 1-5).`);
          continue;
        }
        // Validasi menu harus ada di pesanan ini
        if (!validMenuIds.has(String(item.menu_id))) {
          errors.push(`Menu ${item.menu_id} tidak ada dalam pesanan ini.`);
          continue;
        }
        try {
          await db.execute(
            `INSERT INTO ulasan (menu_id, pesanan_id, user_id, rating, komentar)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (pesanan_id, menu_id) DO UPDATE SET rating=EXCLUDED.rating, komentar=EXCLUDED.komentar`,
            [item.menu_id, pesanan_id, req.user.id, item.rating, item.komentar || null]
          );
          saved++;
        } catch (insertErr) {
          errors.push(`Gagal menyimpan ulasan untuk menu ${item.menu_id}: ${insertErr.message}`);
        }
      }

      if (saved === 0) {
        return res.status(422).json({
          success: false,
          message: errors.length ? errors.join('; ') : 'Tidak ada ulasan yang berhasil disimpan.'
        });
      }

      return res.status(201).json({
        success: true,
        message: `${saved} ulasan berhasil disimpan.${errors.length ? ' ' + errors.join('; ') : ''}`
      });
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ success: false, message: err.message });
  }
}
