import db from '../../config/database.js';
import { hitungStatusBuka } from '../../config/kantin-status.js';

export async function handlePesanan(req, res) {
  const method = req.method;
  try {
    // ── GET: List pesanan atau detail by id ──
    if (method === 'GET') {
      const { id, kode } = req.query;
      const user_id = req.user?.id;
      const role = req.user?.role;

      // Detail pesanan by id atau kode_pesanan
      if (id || kode) {
        const whereClause = id ? 'p.id = ?' : 'p.kode_pesanan = ?';
        const whereVal    = id ? id : kode;
        const [rows] = await db.execute(
          `SELECT p.*, k.nama AS nama_kantin, u.nama AS nama_pembeli
           FROM pesanan p
           JOIN kantin k ON p.kantin_id = k.id
           JOIN users u ON p.pembeli_id = u.id
           WHERE ${whereClause}`,
          [whereVal]
        );
        if (rows.length === 0) {
          return res.status(404).json({ success: false, message: "Pesanan tidak ditemukan." });
        }
        const order = rows[0];
        if (req.user?.role === 'pembeli' && String(order.pembeli_id) !== String(req.user.id)) return res.status(403).json({success:false,message:'Akses ditolak.'});
        if (req.user?.role === 'pengelola') {
          const [owned] = await db.execute('SELECT id FROM kantin WHERE id=? AND pengelola_id=?',[order.kantin_id,req.user.id]);
          if (!owned.length) return res.status(403).json({success:false,message:'Akses ditolak.'});
        }
        const [items] = await db.execute(
          `SELECT dp.*, (dp.harga * dp.jumlah) AS subtotal
           FROM detail_pesanan dp
           WHERE dp.pesanan_id = ?`,
          [order.id]
        );
        return res.json({ success: true, data: { ...order, items } });
      }

      // List pesanan — filter by role/user
      let sql, params;
      if (user_id && role === 'pembeli') {
        sql = `SELECT p.*, k.nama AS nama_kantin, u.nama AS nama_pembeli
               FROM pesanan p
               JOIN kantin k ON p.kantin_id = k.id
               JOIN users u ON p.pembeli_id = u.id
               WHERE p.pembeli_id = ?
               ORDER BY p.created_at DESC`;
        params = [user_id];
      } else if (user_id && role === 'pengelola') {
        sql = `SELECT p.*, k.nama AS nama_kantin, u.nama AS nama_pembeli
               FROM pesanan p
               JOIN kantin k ON p.kantin_id = k.id
               JOIN users u ON p.pembeli_id = u.id
               WHERE k.pengelola_id = ?
               ORDER BY p.created_at DESC`;
        params = [user_id];
      } else {
        sql = `SELECT p.*, k.nama AS nama_kantin, u.nama AS nama_pembeli
               FROM pesanan p
               JOIN kantin k ON p.kantin_id = k.id
               JOIN users u ON p.pembeli_id = u.id
               ORDER BY p.created_at DESC`;
        params = [];
      }

      const [rows] = await db.execute(sql, params);
      return res.json({ success: true, data: rows });

    // ── POST: Buat pesanan baru ──
    } else if (method === 'POST') {
      const { pembeli_id, kantin_id, catatan, items } = req.body;
      const buyerId = req.user?.id;

      if (!buyerId) {
        return res.status(422).json({ success: false, message: "Pembeli ID wajib diisi." });
      }
      if (!kantin_id) {
        return res.status(422).json({ success: false, message: "Kantin ID wajib diisi." });
      }
      if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(422).json({ success: false, message: "Item pesanan tidak boleh kosong." });
      }

      // Validasi kantin sedang buka (cek is_open + jadwal real-time)
      const nowUtc   = new Date();
      const wibDate  = new Date(nowUtc.getTime() + (7 * 60 + nowUtc.getTimezoneOffset()) * 60000);
      const hariPesan = wibDate.getDay();
      const [kantinCheck] = await db.execute(
        `SELECT k.is_open, j.is_active, j.jam_buka, j.jam_tutup
         FROM kantin k
         LEFT JOIN jam_operasional j ON j.kantin_id = k.id AND j.hari = ?
         WHERE k.id = ? LIMIT 1`,
        [hariPesan, kantin_id]
      );
      if (!kantinCheck.length) {
        return res.status(422).json({ success: false, message: 'Kantin tidak ditemukan.' });
      }
      const kc = kantinCheck[0];
      const jadwalHariIni = (kc.is_active !== null && kc.is_active !== undefined)
        ? { is_active: kc.is_active, jam_buka: kc.jam_buka, jam_tutup: kc.jam_tutup }
        : null;
      if (!hitungStatusBuka(kc.is_open, jadwalHariIni)) {
        return res.status(400).json({ success: false, message: 'Kantin sedang tutup. Pesanan tidak dapat dibuat.' });
      }
      const normalizedItems = Object.values(items.reduce((acc,item) => {
        const key = String(item.menu_id);
        acc[key] = acc[key] || {menu_id:item.menu_id,jumlah:0};
        acc[key].jumlah += Number(item.jumlah);
        return acc;
      },{}));

      // Generate kode pesanan: PES-YYYYMMDD-XXXX
      const nowDate = new Date();
      const dateStr = `${nowDate.getFullYear()}${String(nowDate.getMonth() + 1).padStart(2, '0')}${String(nowDate.getDate()).padStart(2, '0')}`;
      const { randomBytes } = await import('node:crypto');
      const kodePesanan = `PES-${dateStr}-${randomBytes(4).toString('hex').toUpperCase()}`;

      // Validasi jumlah item
      if (normalizedItems.some(item => !Number.isInteger(Number(item.jumlah)) || Number(item.jumlah) < 1)) {
        return res.status(422).json({success:false,message:'Jumlah item harus berupa bilangan bulat positif.'});
      }
      const uniqueMenuIds = [...new Set(normalizedItems.map(i => String(i.menu_id)))];

      // Validasi dan simpan seluruh pesanan secara atomik
      let totalHarga = 0;
      let pesananId;
      await db.transaction(async tx => {
        const [menuRows] = await tx.execute(
          `SELECT id,nama,harga,stok,is_available,kantin_id FROM menu WHERE id IN (${uniqueMenuIds.map(()=>'?').join(',')})`,
          uniqueMenuIds
        );
        const menuMap = Object.fromEntries(menuRows.map(m=>[String(m.id),m]));
        for (const item of normalizedItems) {
          const menu = menuMap[String(item.menu_id)];
          if (!menu) throw Object.assign(new Error(`Menu ID ${item.menu_id} tidak ditemukan.`),{status:422});
          if (String(menu.kantin_id)!==String(kantin_id)) throw Object.assign(new Error('Semua menu harus berasal dari kantin yang sama.'),{status:422});
          if (!menu.is_available) throw Object.assign(new Error(`Menu "${menu.nama}" tidak tersedia.`),{status:422});
          if (Number(menu.stok) < Number(item.jumlah)) throw Object.assign(new Error(`Stok "${menu.nama}" tidak cukup (sisa ${menu.stok}).`),{status:422});
          totalHarga += Number(menu.harga) * Number(item.jumlah);
        }
        const [insert] = await tx.execute(
          "INSERT INTO pesanan (kode_pesanan,pembeli_id,kantin_id,status,total_harga,catatan,payment_status) VALUES (?,?,?,'pending',?,?,'belum_bayar')",
          [kodePesanan,buyerId,kantin_id,totalHarga,catatan||null]
        );
        pesananId = insert.insertId;
        for (const item of normalizedItems) {
          const menu = menuMap[String(item.menu_id)];
          await tx.execute(
            "INSERT INTO detail_pesanan (pesanan_id,menu_id,nama_menu,harga,jumlah) VALUES (?,?,?,?,?)",
            [pesananId,item.menu_id,menu.nama,menu.harga,item.jumlah]
          );
          await tx.execute("UPDATE menu SET stok=stok-? WHERE id=?",[item.jumlah,item.menu_id]);
        }
      });

      // Kirim notifikasi ke pengelola kantin
      const [kantinRow] = await db.execute("SELECT pengelola_id FROM kantin WHERE id = ?", [kantin_id]);
      if (kantinRow.length > 0 && kantinRow[0].pengelola_id) {
        const pengelolaId = kantinRow[0].pengelola_id;
        await db.execute(
          "INSERT INTO notifikasi (user_id, judul, pesan) VALUES (?, ?, ?)",
          [pengelolaId, "Pesanan Baru", `Pesanan ${kodePesanan} menunggu pembayaran.`]
        );

        // Cek stok menu setelah dikurangi — kirim peringatan jika stok rendah
        const STOK_MIN = 5;
        const menuIds = normalizedItems.map(i => i.menu_id);
        if (menuIds.length) {
          const placeholders = menuIds.map(() => '?').join(',');
          const [stokRows] = await db.execute(
            `SELECT id, nama, stok FROM menu WHERE id IN (${placeholders}) AND stok <= ? AND stok > 0`,
            [...menuIds, STOK_MIN]
          );
          for (const m of stokRows) {
            await db.execute(
              "INSERT INTO notifikasi (user_id, judul, pesan) VALUES (?, ?, ?)",
              [pengelolaId, "⚠️ Stok Hampir Habis",
               `Stok menu "${m.nama}" tinggal ${m.stok} porsi. Segera lakukan pengisian ulang.`]
            );
          }
          // Cek yang sudah habis (stok = 0)
          const [habisRows] = await db.execute(
            `SELECT id, nama FROM menu WHERE id IN (${placeholders}) AND stok = 0`,
            menuIds
          );
          for (const m of habisRows) {
            await db.execute(
              "INSERT INTO notifikasi (user_id, judul, pesan) VALUES (?, ?, ?)",
              [pengelolaId, "🚫 Stok Habis",
               `Stok menu "${m.nama}" telah habis dan otomatis dinonaktifkan.`]
            );
            await db.execute("UPDATE menu SET is_available = 0 WHERE id = ?", [m.id]);
          }
        }
      }

      return res.status(201).json({ success: true, message: "Pesanan berhasil dibuat.", kode_pesanan: kodePesanan, pesanan_id: pesananId });

    // ── PUT: Update status pesanan ──
    } else if (method === 'PUT') {
      const { id } = req.query;
      const { status } = req.body;

      if (!id) {
        return res.status(422).json({ success: false, message: "ID pesanan wajib diisi." });
      }
      if (!status) {
        return res.status(422).json({ success: false, message: "Status wajib diisi." });
      }

      const validStatuses = ['pending', 'dikonfirmasi', 'diproses', 'siap', 'selesai', 'dibatalkan'];
      if (!validStatuses.includes(status)) {
        return res.status(422).json({ success: false, message: "Status tidak valid." });
      }

      const [existing] = await db.execute("SELECT * FROM pesanan WHERE id = ?", [id]);
      if (existing.length === 0) {
        return res.status(404).json({ success: false, message: "Pesanan tidak ditemukan." });
      }

      if (req.user?.role === 'pengelola') {
        const [owned] = await db.execute('SELECT id FROM kantin WHERE id=? AND pengelola_id=?',[existing[0].kantin_id,req.user.id]);
        if (!owned.length) return res.status(403).json({success:false,message:'Anda tidak dapat mengubah pesanan kantin lain.'});
      }
      // Pembeli hanya boleh set selesai (konfirmasi terima), dari status siap
      if (req.user?.role === 'pembeli') {
        if (String(existing[0].pembeli_id) !== String(req.user.id)) return res.status(403).json({success:false,message:'Akses ditolak.'});
        if (status !== 'selesai') return res.status(403).json({success:false,message:'Pembeli hanya dapat mengkonfirmasi pesanan selesai.'});
        if (existing[0].status !== 'siap') return res.status(400).json({success:false,message:'Pesanan harus berstatus "siap" untuk dikonfirmasi selesai.'});
      }

      // Update status + estimasi_menit jika disertakan
      const { estimasi_menit } = req.body;
      if (estimasi_menit && req.user?.role !== 'pembeli') {
        await db.execute("UPDATE pesanan SET status=?, estimasi_menit=? WHERE id=?", [status, estimasi_menit, id]);
      } else {
        await db.execute("UPDATE pesanan SET status = ? WHERE id = ?", [status, id]);
      }

      // Kirim notifikasi ke pembeli
      const pesanan = existing[0];
      const estimasiText = estimasi_menit && req.user?.role !== 'pembeli'
        ? ` Estimasi selesai: ${estimasi_menit} menit.`
        : '';

      const statusMessages = {
        dikonfirmasi: `Pesanan ${pesanan.kode_pesanan} telah dikonfirmasi oleh kantin.${estimasiText}`,
        diproses: `Pesanan ${pesanan.kode_pesanan} sedang diproses.${estimasiText}`,
        siap: `Pesanan ${pesanan.kode_pesanan} siap diambil! Segera ambil pesananmu.`,
        selesai: `Pesanan ${pesanan.kode_pesanan} selesai. Terima kasih telah memesan!`,
        dibatalkan: `Pesanan ${pesanan.kode_pesanan} dibatalkan.`
      };

      const judulMap = {
        dikonfirmasi: "✅ Pesanan Dikonfirmasi",
        diproses: `🍳 Pesanan Sedang Diproses${estimasi_menit && req.user?.role !== 'pembeli' ? ` (~${estimasi_menit} menit)` : ''}`,
        siap: "🎉 Pesanan Siap Diambil!",
        selesai: "✔️ Pesanan Selesai",
        dibatalkan: "❌ Pesanan Dibatalkan"
      };

      if (statusMessages[status]) {
        await db.execute(
          "INSERT INTO notifikasi (user_id, judul, pesan) VALUES (?, ?, ?)",
          [pesanan.pembeli_id, judulMap[status], statusMessages[status]]
        );
      }

      return res.json({ success: true, message: "Status pesanan diperbarui." });

    // ── DELETE: Batalkan pesanan oleh pembeli ──
    } else if (method === 'DELETE') {
      const { id } = req.query;
      const userId = req.headers['x-user-id'];

      if (!id) {
        return res.status(422).json({ success: false, message: "ID pesanan wajib diisi." });
      }

      const [existing] = await db.execute("SELECT * FROM pesanan WHERE id = ?", [id]);
      if (existing.length === 0) {
        return res.status(404).json({ success: false, message: "Pesanan tidak ditemukan." });
      }

      const pesanan = existing[0];

      // Hanya pembeli pemilik pesanan yang bisa membatalkan
      if (String(pesanan.pembeli_id) !== String(req.user?.id)) {
        return res.status(403).json({ success: false, message: "Anda tidak memiliki akses untuk membatalkan pesanan ini." });
      }

      // Hanya boleh batal jika status masih pending dan belum lunas
      if (pesanan.status !== 'pending') {
        return res.status(400).json({
          success: false,
          message: `Pesanan tidak dapat dibatalkan karena sudah berstatus "${pesanan.status}".`
        });
      }
      if (pesanan.payment_status === 'lunas') {
        return res.status(400).json({
          success: false,
          message: "Pesanan yang sudah dibayar tidak dapat dibatalkan. Hubungi pengelola kantin."
        });
      }

      // Batalkan dan kembalikan stok dalam satu transaksi database.
      await db.transaction(async tx => {
        const [locked] = await tx.execute("SELECT status,payment_status FROM pesanan WHERE id=?",[id]);
        if (!locked.length || locked[0].status !== 'pending' || locked[0].payment_status === 'lunas') {
          throw Object.assign(new Error('Pesanan sudah berubah dan tidak dapat dibatalkan.'),{status:409});
        }
        await tx.execute("UPDATE pesanan SET status='dibatalkan',payment_status='dibatalkan' WHERE id=?",[id]);
        const [details] = await tx.execute("SELECT menu_id,jumlah FROM detail_pesanan WHERE pesanan_id=?",[id]);
        for (const item of details) if (item.menu_id) await tx.execute("UPDATE menu SET stok=stok+? WHERE id=?",[item.jumlah,item.menu_id]);
      });

      // Notifikasi ke pembeli
      await db.execute(
        "INSERT INTO notifikasi (user_id, judul, pesan) VALUES (?, ?, ?)",
        [pesanan.pembeli_id, "Pesanan Dibatalkan",
         `Pesanan ${pesanan.kode_pesanan} telah berhasil dibatalkan.`]
      );

      // Notifikasi ke pengelola kantin
      const [kantinRow] = await db.execute(
        "SELECT pengelola_id FROM kantin WHERE id = ?",
        [pesanan.kantin_id]
      );
      if (kantinRow.length > 0 && kantinRow[0].pengelola_id) {
        await db.execute(
          "INSERT INTO notifikasi (user_id, judul, pesan) VALUES (?, ?, ?)",
          [kantinRow[0].pengelola_id, "Pesanan Dibatalkan",
           `Pesanan ${pesanan.kode_pesanan} dibatalkan oleh pembeli.`]
        );
      }

      return res.json({ success: true, message: "Pesanan berhasil dibatalkan." });
    }
  } catch (err) {
    console.error(err);
    return res.status(err.status || 500).json({ success: false, message: err.status ? err.message : 'Terjadi kesalahan server.' });
  }
}
