import db from '../../config/database.js';

export async function handleStats(req, res) {
  try {
    const userId = req.user?.id;
    const role = req.user?.role;

    let stats = {
      total_pesanan: 0,
      total_pendapatan: 0,
      total_menu: 0,
      total_users: 0,
      total_kantin: 0,
      pending: 0,
      selesai: 0,
      pendapatan_hari: 0
    };
    let recentPesanan = [];

    if (role === 'admin') {
      const [pCount] = await db.execute("SELECT COUNT(*) AS c FROM pesanan");
      stats.total_pesanan = pCount[0].c;

      const [pRev] = await db.execute("SELECT COALESCE(SUM(total_harga),0) AS r FROM pesanan WHERE status = 'selesai'");
      stats.total_pendapatan = Number(pRev[0].r);

      const [mCount] = await db.execute("SELECT COUNT(*) AS c FROM menu");
      stats.total_menu = mCount[0].c;

      const [uCount] = await db.execute("SELECT COUNT(*) AS c FROM users");
      stats.total_users = uCount[0].c;

      const [kCount] = await db.execute("SELECT COUNT(*) AS c FROM kantin");
      stats.total_kantin = kCount[0].c;

      const [pend] = await db.execute("SELECT COALESCE(SUM(total_harga),0) AS r FROM pesanan WHERE status = 'selesai' AND created_at::date = CURRENT_DATE");
      stats.pendapatan_hari = Number(pend[0].r);

      const [pendingRows] = await db.execute("SELECT COUNT(*) AS c FROM pesanan WHERE status = 'pending'");
      stats.pending = pendingRows[0].c;

      // Pembeli aktif hari ini (pembeli yang membuat pesanan hari ini)
      const [buyerToday] = await db.execute(
        "SELECT COUNT(DISTINCT pembeli_id) AS c FROM pesanan WHERE created_at::date = CURRENT_DATE"
      );
      stats.pembeli_aktif_hari = Number(buyerToday[0].c);

      // Grafik pendapatan 7 hari terakhir
      const [grafik] = await db.execute(
        `SELECT DATE(created_at) AS tgl, COALESCE(SUM(total_harga),0) AS total
         FROM pesanan
         WHERE status = 'selesai'
           AND created_at >= NOW() - INTERVAL '7 days'
         GROUP BY DATE(created_at) ORDER BY tgl ASC`
      );
      stats.grafik_pendapatan = grafik;

      const [recent] = await db.execute(
        `SELECT p.kode_pesanan, u.nama AS pembeli, k.nama AS kantin, p.total_harga, p.status,
                p.payment_type, p.payment_status, p.created_at
         FROM pesanan p
         JOIN users u ON p.pembeli_id = u.id
         JOIN kantin k ON p.kantin_id = k.id
         ORDER BY p.created_at DESC LIMIT 5`
      );
      recentPesanan = recent;

    } else if (role === 'pengelola' && userId) {
      const [kantinRows] = await db.execute("SELECT id, nama FROM kantin WHERE pengelola_id = ?", [userId]);
      const kantinData = kantinRows;

      if (kantinRows.length > 0) {
        // Aggregate semua kantin milik pengelola, bukan hanya yang pertama
        const kantinIds = kantinRows.map(k => k.id);
        const placeholders = kantinIds.map(() => '?').join(',');

        const [mCount] = await db.execute(
          `SELECT COUNT(*) AS c FROM menu WHERE kantin_id IN (${placeholders}) AND is_available=1`,
          kantinIds
        );
        stats.total_menu = mCount[0].c;

        const [pCount] = await db.execute(
          `SELECT COUNT(*) AS c FROM pesanan WHERE kantin_id IN (${placeholders})`,
          kantinIds
        );
        stats.total_pesanan = pCount[0].c;

        const [pendingRows] = await db.execute(
          `SELECT COUNT(*) AS c FROM pesanan WHERE kantin_id IN (${placeholders}) AND status IN ('pending','dikonfirmasi','diproses','siap')`,
          kantinIds
        );
        stats.pending = pendingRows[0].c;

        const [pend] = await db.execute(
          `SELECT COALESCE(SUM(total_harga),0) AS r FROM pesanan WHERE kantin_id IN (${placeholders}) AND status = 'selesai' AND created_at::date = CURRENT_DATE`,
          kantinIds
        );
        stats.pendapatan_hari = Number(pend[0].r);

        // Pendapatan 7 hari terakhir untuk grafik
        const [grafik] = await db.execute(
          `SELECT DATE(created_at) AS tgl, COALESCE(SUM(total_harga),0) AS total
           FROM pesanan
           WHERE kantin_id IN (${placeholders}) AND status = 'selesai'
             AND created_at >= NOW() - INTERVAL '7 days'
           GROUP BY DATE(created_at) ORDER BY tgl ASC`,
          kantinIds
        );
        stats.grafik_pendapatan = grafik;

        const [recent] = await db.execute(
          `SELECT p.kode_pesanan, u.nama AS pembeli, k.nama AS kantin, p.total_harga, p.status, p.created_at
           FROM pesanan p
           JOIN users u ON p.pembeli_id = u.id
           JOIN kantin k ON p.kantin_id = k.id
           WHERE p.kantin_id IN (${placeholders})
           ORDER BY p.created_at DESC LIMIT 5`,
          kantinIds
        );
        recentPesanan = recent;
      }

      return res.json({ success: true, stats, kantin: kantinData, recent_pesanan: recentPesanan, unread_notif: await getUnread(userId) });

    } else if (role === 'pembeli' && userId) {
      const [pCount] = await db.execute("SELECT COUNT(*) AS c FROM pesanan WHERE pembeli_id = ?", [userId]);
      stats.total_pesanan = pCount[0].c;

      const [pendingRows] = await db.execute("SELECT COUNT(*) AS c FROM pesanan WHERE pembeli_id = ? AND status IN ('pending','dikonfirmasi','diproses','siap')", [userId]);
      stats.pending = pendingRows[0].c;

      const [selesaiRows] = await db.execute("SELECT COUNT(*) AS c FROM pesanan WHERE pembeli_id = ? AND status = 'selesai'", [userId]);
      stats.selesai = selesaiRows[0].c;

      const [recent] = await db.execute(
        `SELECT p.kode_pesanan, k.nama AS kantin, p.total_harga, p.status, p.created_at
         FROM pesanan p
         JOIN kantin k ON p.kantin_id = k.id
         WHERE p.pembeli_id = ?
         ORDER BY p.created_at DESC LIMIT 5`,
        [userId]
      );
      recentPesanan = recent;
    }

    // Unread notif count
    let unreadNotif = 0;
    if (userId) {
      const [unread] = await db.execute("SELECT COUNT(*) AS c FROM notifikasi WHERE user_id = ? AND is_read = 0", [userId]);
      unreadNotif = unread[0].c;
    }

    return res.json({ success: true, stats, recent_pesanan: recentPesanan, unread_notif: unreadNotif });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, message: "Terjadi kesalahan server." });
  }
}

async function getUnread(userId) {
  if (!userId) return 0;
  const [unread] = await db.execute("SELECT COUNT(*) AS c FROM notifikasi WHERE user_id = ? AND is_read = 0", [userId]);
  return Number(unread[0].c);
}
