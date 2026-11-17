import db from '../../config/database.js';

export async function handleExport(req, res) {
  try {
    const { dari, sampai, format = 'csv' } = req.query;
    const userId = req.user?.id;
    const role   = req.user?.role;

    // Tentukan kantin scope
    let kantinIds = [];
    if (role === 'pengelola') {
      const [rows] = await db.execute('SELECT id FROM kantin WHERE pengelola_id=?', [userId]);
      kantinIds = rows.map(r => String(r.id));
      if (!kantinIds.length) return res.status(403).json({ success: false, message: 'Tidak ada kantin terdaftar.' });
    } else if (role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Akses ditolak.' });
    }

    // Build query
    let sql = `
      SELECT
        p.kode_pesanan,
        u.nama AS nama_pembeli,
        u.email AS email_pembeli,
        k.nama AS nama_kantin,
        p.total_harga,
        p.status,
        p.payment_status,
        p.payment_type,
        p.catatan,
        p.created_at
      FROM pesanan p
      JOIN users u ON p.pembeli_id = u.id
      JOIN kantin k ON p.kantin_id = k.id
      WHERE p.status NOT IN ('pending')
    `;
    const params = [];

    if (kantinIds.length) {
      sql += ` AND p.kantin_id IN (${kantinIds.map(()=>'?').join(',')})`;
      params.push(...kantinIds);
    }
    if (dari) {
      sql += ' AND p.created_at >= ?';
      params.push(dari + 'T00:00:00Z');
    }
    if (sampai) {
      sql += ' AND p.created_at <= ?';
      params.push(sampai + 'T23:59:59Z');
    }
    sql += ' ORDER BY p.created_at DESC LIMIT 5000';

    const [rows] = await db.execute(sql, params);

    if (format === 'json') {
      return res.json({ success: true, data: rows, total: rows.length });
    }

    // Format CSV
    const header = [
      'Kode Pesanan','Nama Pembeli','Email','Kantin',
      'Total Harga','Status','Status Bayar','Metode Bayar','Catatan','Waktu'
    ];
    const escape = v => {
      if (v == null) return '';
      const s = String(v).replace(/"/g, '""');
      return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s}"` : s;
    };
    const lines = [
      header.join(','),
      ...rows.map(r => [
        r.kode_pesanan, r.nama_pembeli, r.email_pembeli, r.nama_kantin,
        r.total_harga, r.status, r.payment_status, r.payment_type || '',
        r.catatan || '',
        new Date(r.created_at).toLocaleString('id-ID')
      ].map(escape).join(','))
    ];

    const csv = lines.join('\n');
    const filename = `laporan-pesanan-${new Date().toISOString().slice(0,10)}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send('\uFEFF' + csv); // BOM untuk Excel

  } catch (err) {
    console.error(err);
    return res.status(500).json({ success: false, message: err.message });
  }
}
