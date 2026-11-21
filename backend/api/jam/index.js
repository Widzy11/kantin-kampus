import db from '../../config/database.js';
import { hitungStatusBuka } from '../../config/kantin-status.js';

const NAMA_HARI = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];

export async function handleJam(req, res) {
  const method = req.method;
  try {
    if (method === 'GET') {
      const { kantin_id } = req.query;
      if (!kantin_id) return res.status(422).json({ success: false, message: 'kantin_id wajib.' });

      const [rows] = await db.execute(
        'SELECT * FROM jam_operasional WHERE kantin_id = ? ORDER BY hari ASC',
        [kantin_id]
      );

      const [kantinRow] = await db.execute('SELECT is_open FROM kantin WHERE id = ? LIMIT 1', [kantin_id]);
      const isOpenManual = kantinRow.length ? kantinRow[0].is_open : 0;

      const hari    = new Date().getDay();
      const hariIni = rows.find(r => Number(r.hari) === hari) || null;
      const isBuka  = hitungStatusBuka(isOpenManual, hariIni);

      return res.json({
        success: true,
        data: rows.map(r => ({ ...r, nama_hari: NAMA_HARI[r.hari] })),
        is_buka_sekarang: !!isBuka,
        is_open_manual: isOpenManual,
        jadwal_hari_ini: hariIni ? {
          ...hariIni,
          nama_hari: NAMA_HARI[hariIni.hari],
          jam_buka:  (hariIni.jam_buka  || '').slice(0,5),
          jam_tutup: (hariIni.jam_tutup || '').slice(0,5)
        } : null
      });

    } else if (method === 'PUT') {
      const { kantin_id, jadwal } = req.body;
      if (!kantin_id || !Array.isArray(jadwal)) {
        return res.status(422).json({ success: false, message: 'kantin_id dan jadwal wajib.' });
      }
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

      // Hitung status buka berdasarkan jadwal baru yang disimpan
      const hari    = new Date().getDay();
      const hariIni = jadwal.find(j => Number(j.hari) === hari) || null;
      // is_open_manual tetap 1 (tidak diubah saat save jadwal)
      // Tapi update is_open di DB supaya konsisten dengan jadwal baru
      const isBuka = hitungStatusBuka(1, hariIni);
      await db.execute('UPDATE kantin SET is_open=? WHERE id=?', [isBuka ? 1 : 0, kantin_id]);

      return res.json({ success: true, message: 'Jadwal berhasil diperbarui.' });
    }
  } catch (err) {
    console.error('Jam error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
}
