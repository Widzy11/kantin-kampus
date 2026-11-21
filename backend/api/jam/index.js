import db from '../../config/database.js';

const NAMA_HARI = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];

export async function handleJam(req, res) {
  const method = req.method;
  try {
    // GET /api/jam/index.php?kantin_id=X — publik, return jadwal + status buka sekarang
    if (method === 'GET') {
      const { kantin_id } = req.query;
      if (!kantin_id) return res.status(422).json({ success: false, message: 'kantin_id wajib.' });

      const [rows] = await db.execute(
        'SELECT * FROM jam_operasional WHERE kantin_id = ? ORDER BY hari ASC',
        [kantin_id]
      );

      // Cek apakah kantin sekarang buka — pakai is_open dari DB sebagai sumber utama
      const [kantinRow] = await db.execute('SELECT is_open FROM kantin WHERE id = ? LIMIT 1', [kantin_id]);
      const isOpenManual = kantinRow.length ? kantinRow[0].is_open : 0;

      const now   = new Date();
      const hari  = now.getDay(); // 0=Minggu
      const waktu = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
      const hariIni = rows.find(r => Number(r.hari) === hari);
      // is_buka_sekarang = is_open di DB (toggle manual pengelola)
      const isBuka  = !!isOpenManual;

      return res.json({
        success: true,
        data: rows.map(r => ({ ...r, nama_hari: NAMA_HARI[r.hari] })),
        is_buka_sekarang: !!isBuka,
        jadwal_hari_ini: hariIni ? {
          ...hariIni,
          nama_hari: NAMA_HARI[hariIni.hari],
          jam_buka: hariIni.jam_buka.slice(0,5),
          jam_tutup: hariIni.jam_tutup.slice(0,5)
        } : null
      });

    // PUT /api/jam/index.php — pengelola update jadwal
    } else if (method === 'PUT') {
      const { kantin_id, jadwal } = req.body;
      // jadwal = [{ hari, jam_buka, jam_tutup, is_active }, ...]
      if (!kantin_id || !Array.isArray(jadwal)) {
        return res.status(422).json({ success: false, message: 'kantin_id dan jadwal wajib.' });
      }
      // Validasi kepemilikan kantin
      if (req.user?.role === 'pengelola') {
        const [owned] = await db.execute('SELECT id FROM kantin WHERE id=? AND pengelola_id=?', [kantin_id, req.user.id]);
        if (!owned.length) return res.status(403).json({ success: false, message: 'Akses ditolak.' });
      }
      for (const j of jadwal) {
        await db.execute(
          `INSERT INTO jam_operasional (kantin_id, hari, jam_buka, jam_tutup, is_active)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (kantin_id, hari)
           DO UPDATE SET jam_buka=EXCLUDED.jam_buka, jam_tutup=EXCLUDED.jam_tutup, is_active=EXCLUDED.is_active`,
          [kantin_id, j.hari, j.jam_buka || '07:00', j.jam_tutup || '17:00', j.is_active ?? 1]
        );
      }

      // Update is_open kantin berdasarkan jadwal hari ini
      const now  = new Date();
      const hari = now.getDay();
      const waktu = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
      const hariIni = jadwal.find(j => Number(j.hari) === hari);
      const isBuka  = hariIni && hariIni.is_active &&
                      waktu >= (hariIni.jam_buka||'07:00') &&
                      waktu <  (hariIni.jam_tutup||'17:00');
      await db.execute('UPDATE kantin SET is_open=? WHERE id=?', [isBuka ? 1 : 0, kantin_id]);

      return res.json({ success: true, message: 'Jadwal berhasil diperbarui.' });
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ success: false, message: err.message });
  }
}
