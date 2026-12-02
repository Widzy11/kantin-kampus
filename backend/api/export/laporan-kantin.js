import db from '../../config/database.js';

/**
 * GET /api/export/laporan-kantin.php
 * Laporan penghasilan & pesanan per kantin, dikelompokkan per bulan/tahun
 * Query params:
 *   tahun   - filter tahun (default: tahun ini)
 *   bulan   - filter bulan 1-12 (opsional, jika tidak diisi = semua bulan tahun itu)
 *   kantin_id - filter kantin tertentu (opsional)
 *   format  - 'csv' | 'json' (default: csv)
 */
export async function handleLaporanKantin(req, res) {
  try {
    const userId = req.user?.id;
    const role   = req.user?.role;
    const { tahun, bulan, kantin_id, format = 'csv' } = req.query;

    const thn = parseInt(tahun) || new Date().getFullYear();

    // Tentukan kantin scope
    let kantinFilter = '';
    const params = [];

    if (role === 'pengelola') {
      const [myKantin] = await db.execute('SELECT id FROM kantin WHERE pengelola_id = ?', [userId]);
      if (!myKantin.length) return res.status(403).json({ success: false, message: 'Tidak ada kantin.' });
      const ids = myKantin.map(r => r.id);
      if (kantin_id && ids.includes(Number(kantin_id))) {
        kantinFilter = ' AND k.id = ?';
        params.push(kantin_id);
      } else {
        kantinFilter = ` AND k.id IN (${ids.map(() => '?').join(',')})`;
        params.push(...ids);
      }
    } else if (role === 'admin') {
      if (kantin_id) {
        kantinFilter = ' AND k.id = ?';
        params.push(kantin_id);
      }
    } else {
      return res.status(403).json({ success: false, message: 'Akses ditolak.' });
    }

    // Filter tahun & bulan menggunakan WIB (UTC+7)
    const tahunCond = ` AND EXTRACT(YEAR FROM (p.created_at AT TIME ZONE 'Asia/Jakarta')) = ?`;
    params.push(thn);

    let bulanCond = '';
    if (bulan) {
      bulanCond = ` AND EXTRACT(MONTH FROM (p.created_at AT TIME ZONE 'Asia/Jakarta')) = ?`;
      params.push(parseInt(bulan));
    }

    // Query ringkasan per kantin per bulan
    const sqlRingkasan = `
      SELECT
        k.id AS kantin_id,
        k.nama AS nama_kantin,
        EXTRACT(YEAR  FROM (p.created_at AT TIME ZONE 'Asia/Jakarta'))::int AS tahun,
        EXTRACT(MONTH FROM (p.created_at AT TIME ZONE 'Asia/Jakarta'))::int AS bulan,
        COUNT(*) AS total_pesanan,
        COUNT(CASE WHEN p.status = 'selesai' THEN 1 END) AS pesanan_selesai,
        COUNT(CASE WHEN p.status = 'dibatalkan' THEN 1 END) AS pesanan_dibatalkan,
        COALESCE(SUM(CASE WHEN p.status = 'selesai' THEN p.total_harga ELSE 0 END), 0) AS pendapatan
      FROM pesanan p
      JOIN kantin k ON p.kantin_id = k.id
      WHERE p.payment_status = 'lunas'
        ${kantinFilter}
        ${tahunCond}
        ${bulanCond}
      GROUP BY k.id, k.nama, tahun, bulan
      ORDER BY k.nama ASC, tahun ASC, bulan ASC
    `;

    const [rows] = await db.execute(sqlRingkasan, params);

    // Hitung total per kantin
    const totalPerKantin = {};
    rows.forEach(r => {
      if (!totalPerKantin[r.kantin_id]) {
        totalPerKantin[r.kantin_id] = { nama: r.nama_kantin, pesanan: 0, selesai: 0, batal: 0, pendapatan: 0 };
      }
      totalPerKantin[r.kantin_id].pesanan    += Number(r.total_pesanan);
      totalPerKantin[r.kantin_id].selesai    += Number(r.pesanan_selesai);
      totalPerKantin[r.kantin_id].batal      += Number(r.pesanan_dibatalkan);
      totalPerKantin[r.kantin_id].pendapatan += Number(r.pendapatan);
    });

    if (format === 'json') {
      return res.json({ success: true, tahun: thn, bulan: bulan || null, data: rows, total_per_kantin: totalPerKantin });
    }

    // ── Format CSV ──
    const NAMA_BULAN = ['','Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
    const escape = v => {
      if (v == null) return '';
      const s = String(v).replace(/"/g, '""');
      return (s.includes(',') || s.includes('"') || s.includes('\n')) ? `"${s}"` : s;
    };

    const lines = [];
    const judulBulan = bulan ? `${NAMA_BULAN[parseInt(bulan)]} ${thn}` : `Tahun ${thn}`;
    lines.push(`"LAPORAN PENGHASILAN KANTIN - ${judulBulan}"`);
    lines.push('');
    lines.push(['Kantin','Bulan','Tahun','Total Pesanan','Pesanan Selesai','Pesanan Dibatalkan','Pendapatan (Rp)'].join(','));

    rows.forEach(r => {
      lines.push([
        r.nama_kantin,
        NAMA_BULAN[r.bulan],
        r.tahun,
        r.total_pesanan,
        r.pesanan_selesai,
        r.pesanan_dibatalkan,
        r.pendapatan
      ].map(escape).join(','));
    });

    // Baris total per kantin
    lines.push('');
    lines.push(['TOTAL PER KANTIN','','','','','',''].join(','));
    lines.push(['Kantin','','','Total Pesanan','Selesai','Dibatalkan','Total Pendapatan (Rp)'].join(','));
    Object.values(totalPerKantin).forEach(t => {
      lines.push([t.nama, '', '', t.pesanan, t.selesai, t.batal, t.pendapatan].map(escape).join(','));
    });

    // Grand total
    const grandTotal = Object.values(totalPerKantin).reduce((acc, t) => ({
      pesanan: acc.pesanan + t.pesanan,
      selesai: acc.selesai + t.selesai,
      batal: acc.batal + t.batal,
      pendapatan: acc.pendapatan + t.pendapatan
    }), { pesanan: 0, selesai: 0, batal: 0, pendapatan: 0 });
    lines.push(['GRAND TOTAL', '', '', grandTotal.pesanan, grandTotal.selesai, grandTotal.batal, grandTotal.pendapatan].map(escape).join(','));

    const csv = lines.join('\n');
    const filename = `laporan-kantin-${judulBulan.replace(/ /g,'-').toLowerCase()}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send('\uFEFF' + csv);

  } catch (err) {
    console.error('Laporan kantin error:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
}
