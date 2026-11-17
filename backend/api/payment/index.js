import db from '../../config/database.js';
import { snap, serverKey } from '../../config/midtrans.js';
import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Handle payment-related requests:
 *  - POST   /payment/charge.php   → Create Snap token for an existing pesanan
 *  - POST   /payment/webhook.php   → Midtrans notification webhook (status update)
 *  - GET    /payment/status.php   → Check payment status by order_id
 */

// ── POST: Create Snap token ──
export async function createCharge(req, res) {
  try {
    if (!snap) return res.status(503).json({success:false,message:'Konfigurasi Midtrans belum lengkap.'});
    const { pesanan_id } = req.body;
    const userId = req.headers['x-user-id'];

    if (!pesanan_id) {
      return res.status(422).json({ success: false, message: "Pesanan ID wajib diisi." });
    }

    // Ambil data pesanan + user
    const [pesananRows] = await db.execute(
      `SELECT p.*, u.nama, u.email, u.phone
       FROM pesanan p
       JOIN users u ON p.pembeli_id = u.id
       WHERE p.id = ?`,
      [pesanan_id]
    );

    if (pesananRows.length === 0) {
      return res.status(404).json({ success: false, message: "Pesanan tidak ditemukan." });
    }

    const pesanan = pesananRows[0];

    // Hanya pembeli pemilik pesanan yang bisa membayar
    if (String(pesanan.pembeli_id) !== String(req.user?.id || userId)) {
      return res.status(403).json({ success: false, message: "Akses ditolak." });
    }

    // Jika sudah lunas, tidak perlu charge lagi
    if (pesanan.payment_status === 'lunas') {
      return res.status(400).json({ success: false, message: "Pesanan ini sudah dibayar." });
    }

    // Reuse snap_token yang ada jika payment_status masih menunggu/belum bayar
    // (Midtrans menolak order_id duplikat jika token masih valid)
    if (pesanan.snap_token && ['menunggu_pembayaran', 'belum_bayar'].includes(pesanan.payment_status)) {
      // Cek apakah token masih valid di Midtrans
      let tokenStillValid = false;
      try {
        const statusCheck = await snap.transaction.status(pesanan.kode_pesanan);
        // Jika status 'pending' di Midtrans, token masih bisa dipakai
        if (statusCheck.transaction_status === 'pending') tokenStillValid = true;
      } catch {
        // Error artinya transaksi belum ada di Midtrans atau sudah expire → buat baru
        tokenStillValid = false;
      }
      if (tokenStillValid) {
        return res.json({ success: true, snap_token: pesanan.snap_token, reused: true });
      }
    }

    // Ambil detail item untuk item_details
    const [items] = await db.execute(
      `SELECT dp.nama_menu AS name, dp.harga AS price, dp.jumlah AS quantity
       FROM detail_pesanan dp
       WHERE dp.pesanan_id = ?`,
      [pesanan_id]
    );

    // Gunakan order_id unik — append retry counter jika sudah pernah dibuat sebelumnya
    // Midtrans menolak order_id duplikat jika transaksi sebelumnya belum expire/cancel
    const retryCount = pesanan.payment_retry_count || 0;
    const orderIdMidtrans = retryCount > 0
      ? `${pesanan.kode_pesanan}-R${retryCount}`
      : pesanan.kode_pesanan;

    const parameter = {
      transaction_details: {
        order_id: orderIdMidtrans,
        gross_amount: Number(pesanan.total_harga),
      },
      customer_details: {
        first_name: pesanan.nama,
        email: pesanan.email || 'guest@kantin-kampus.id',
        phone: pesanan.phone || undefined,
      },
      item_details: items.map((it, idx) => ({
        id: String(idx + 1),
        price: Number(it.price),
        quantity: Number(it.quantity),
        name: it.name,
      })),
      callbacks: {
        finish: `${req.protocol}://${req.get('host')}/pembeli/riwayat.html`,
      },
    };

    // Buat Snap token via Midtrans API
    const transaction = await snap.createTransaction(parameter);
    const snapToken = transaction.token;

    // Simpan snap_token ke tabel pesanan dan increment retry counter
    // payment_retry_count mungkin belum ada jika migration-v4 belum dijalankan — handle gracefully
    try {
      await db.execute(
        "UPDATE pesanan SET snap_token = ?, payment_retry_count = COALESCE(payment_retry_count, 0) + 1 WHERE id = ?",
        [snapToken, pesanan_id]
      );
    } catch {
      // Fallback jika kolom payment_retry_count belum ada
      await db.execute(
        "UPDATE pesanan SET snap_token = ? WHERE id = ?",
        [snapToken, pesanan_id]
      );
    }

    return res.json({
      success: true,
      snap_token: snapToken,
      snap_redirect_url: transaction.redirect_url,
    });
  } catch (err) {
    console.error('Midtrans charge error:', err);
    // Teruskan pesan error asli Midtrans agar bisa dideteksi
    const errMsg = err?.ApiResponse?.error_messages?.join(', ')
      || err?.ApiResponse?.status_message
      || (Array.isArray(err?.message) ? err.message.join(', ') : err?.message)
      || 'Gagal membuat transaksi pembayaran.';
    return res.status(500).json({ success: false, message: errMsg, detail: err?.ApiResponse || undefined });
  }
}

// ── POST: Midtrans webhook notification ──
export async function handleWebhook(req, res) {
  try {
    const notif = req.body || {};
    if (!serverKey || !notif.order_id || !notif.status_code || !notif.gross_amount || !notif.signature_key) {
      return res.status(401).json({ success:false, message:'Payload webhook tidak valid.' });
    }
    const expected = createHash('sha512').update(`${notif.order_id}${notif.status_code}${notif.gross_amount}${serverKey}`).digest('hex');
    const received = Buffer.from(String(notif.signature_key));
    const calculated = Buffer.from(expected);
    if (received.length !== calculated.length || !timingSafeEqual(received,calculated)) {
      return res.status(401).json({success:false,message:'Signature webhook tidak valid.'});
    }
    const orderId = notif.order_id;
    const transactionStatus = notif.transaction_status;
    const fraudStatus = notif.fraud_status;
    const paymentType = notif.payment_type || '';
    const transactionId = notif.transaction_id || '';

    // Strip suffix retry (-R1, -R2, ...) untuk menemukan pesanan di DB
    const baseOrderId = orderId.replace(/-R\d+$/, '');

    // Cari pesanan berdasarkan kode_pesanan
    const [rows] = await db.execute(
      "SELECT * FROM pesanan WHERE kode_pesanan = ?",
      [baseOrderId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: "Pesanan tidak ditemukan." });
    }

    const pesanan = rows[0];
    if (Math.round(Number(notif.gross_amount)) !== Math.round(Number(pesanan.total_harga))) {
      return res.status(400).json({success:false,message:'Nominal pembayaran tidak sesuai pesanan.'});
    }
    let paymentStatus = pesanan.payment_status || 'belum_bayar';

    // Mapping status Midtrans ke status internal
    if (transactionStatus === 'capture') {
      if (fraudStatus === 'accept') {
        paymentStatus = 'lunas';
      } else {
        paymentStatus = 'gagal';
      }
    } else if (transactionStatus === 'settlement') {
      paymentStatus = 'lunas';
    } else if (transactionStatus === 'pending') {
      paymentStatus = 'menunggu_pembayaran';
    } else if (transactionStatus === 'deny') {
      paymentStatus = 'gagal';
    } else if (transactionStatus === 'expire') {
      paymentStatus = 'kedaluwarsa';
    } else if (transactionStatus === 'cancel') {
      paymentStatus = 'dibatalkan';
    } else if (transactionStatus === 'refund' || transactionStatus === 'partial_refund') {
      paymentStatus = 'refund';
    }

    if (paymentStatus !== pesanan.payment_status) {
        // Update pesanan
      await db.execute(
        "UPDATE pesanan SET payment_status = ?, payment_type = ?, midtrans_transaction_id = ? WHERE id = ?",
        [paymentStatus, paymentType, transactionId, pesanan.id]
      );

      // Kirim notifikasi ke pembeli
      const judulMap = {
        lunas: "Pembayaran Berhasil",
        menunggu_pembayaran: "Menunggu Pembayaran",
        gagal: "Pembayaran Gagal",
        kedaluwarsa: "Pembayaran Kedaluwarsa",
        dibatalkan: "Pembayaran Dibatalkan",
        refund: "Pembayaran Direfund",
      };
      const pesanMap = {
        lunas: `Pembayaran untuk pesanan ${orderId} berhasil. Pesanan akan segera diproses.`,
        menunggu_pembayaran: `Pesanan ${orderId} menunggu pembayaran. Selesaikan pembayaran sebelum kedaluwarsa.`,
        gagal: `Pembayaran untuk pesanan ${orderId} gagal. Silakan coba lagi.`,
        kedaluwarsa: `Pembayaran untuk pesanan ${orderId} telah kedaluwarsa.`,
        dibatalkan: `Pembayaran untuk pesanan ${orderId} dibatalkan.`,
        refund: `Pembayaran untuk pesanan ${orderId} telah direfund.`,
      };

      if (judulMap[paymentStatus]) {
        await db.execute(
          "INSERT INTO notifikasi (user_id, judul, pesan) VALUES (?, ?, ?)",
          [pesanan.pembeli_id, judulMap[paymentStatus], pesanMap[paymentStatus]]
        );
      }

      // Jika pembayaran lunas, kirim notifikasi ke pengelola
      if (paymentStatus === 'lunas') {
        const [kantinRow] = await db.execute(
          "SELECT pengelola_id FROM kantin WHERE id = ?",
          [pesanan.kantin_id]
        );
        if (kantinRow.length > 0 && kantinRow[0].pengelola_id) {
          await db.execute(
            "INSERT INTO notifikasi (user_id, judul, pesan) VALUES (?, ?, ?)",
            [kantinRow[0].pengelola_id, "Pesanan Baru", `Pesanan ${orderId} telah dibayar dan menunggu konfirmasi.`]
          );
        }
      }
    }
    return res.json({ success: true });
  } catch (err) {
    console.error('Midtrans webhook error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

// ── GET/POST: Sync status pembayaran dari Midtrans → update DB ──
// Dipanggil frontend setelah Snap callback (onSuccess/onPending/onError)
// sehingga tidak perlu webhook untuk development lokal.
export async function syncStatus(req, res) {
  try {
    if (!snap) return res.status(503).json({success:false,message:'Konfigurasi Midtrans belum lengkap.'});
    const kode_pesanan = req.query.kode_pesanan || req.body?.kode_pesanan;

    if (!kode_pesanan) {
      return res.status(422).json({ success: false, message: "Kode pesanan wajib diisi." });
    }

    // 1. Cari pesanan di DB
    const [rows] = await db.execute(
      "SELECT * FROM pesanan WHERE kode_pesanan = ?",
      [kode_pesanan]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: "Pesanan tidak ditemukan." });
    }

    const pesanan = rows[0];
    if (String(pesanan.pembeli_id) !== String(req.user?.id) && req.user?.role !== 'admin') {
      return res.status(403).json({success:false,message:'Akses ditolak.'});
    }

    // Order_id Midtrans mungkin pakai suffix retry (-R1, -R2, ...)
    // Gunakan versi retry terbaru berdasarkan payment_retry_count
    const retryCount = pesanan.payment_retry_count || 0;
    const midtransOrderId = retryCount > 0
      ? `${kode_pesanan}-R${retryCount}`
      : kode_pesanan;

    // 2. Cek status real-time dari Midtrans
    let statusResponse;
    try {
      statusResponse = await snap.transaction.status(midtransOrderId);
    } catch (midtransErr) {
      // Coba fallback ke kode_pesanan tanpa suffix (pertama kali bayar)
      try {
        statusResponse = await snap.transaction.status(kode_pesanan);
      } catch {
        return res.json({
          success: true,
          payment_status: pesanan.payment_status,
          synced: false,
          message: "Belum ada transaksi di Midtrans."
        });
      }
    }

    const transactionStatus = statusResponse.transaction_status;
    const fraudStatus       = statusResponse.fraud_status;
    const paymentType       = statusResponse.payment_type || '';
    const transactionId     = statusResponse.transaction_id || '';

    // 3. Mapping status Midtrans → internal
    let paymentStatus = pesanan.payment_status;

    if (transactionStatus === 'capture') {
      paymentStatus = fraudStatus === 'accept' ? 'lunas' : 'gagal';
    } else if (transactionStatus === 'settlement') {
      paymentStatus = 'lunas';
    } else if (transactionStatus === 'pending') {
      paymentStatus = 'menunggu_pembayaran';
    } else if (transactionStatus === 'deny') {
      paymentStatus = 'gagal';
    } else if (transactionStatus === 'expire') {
      paymentStatus = 'kedaluwarsa';
    } else if (transactionStatus === 'cancel') {
      paymentStatus = 'dibatalkan';
    } else if (transactionStatus === 'refund' || transactionStatus === 'partial_refund') {
      paymentStatus = 'refund';
    }

    // 4. Update DB jika status berubah
    if (paymentStatus !== pesanan.payment_status) {
      await db.execute(
        "UPDATE pesanan SET payment_status = ?, payment_type = ?, midtrans_transaction_id = ? WHERE id = ?",
        [paymentStatus, paymentType, transactionId, pesanan.id]
      );

      // Kirim notifikasi ke pembeli
      const judulMap = {
        lunas: "Pembayaran Berhasil",
        menunggu_pembayaran: "Menunggu Pembayaran",
        gagal: "Pembayaran Gagal",
        kedaluwarsa: "Pembayaran Kedaluwarsa",
        dibatalkan: "Pembayaran Dibatalkan",
        refund: "Pembayaran Direfund",
      };
      const pesanMap = {
        lunas: `Pembayaran untuk pesanan ${kode_pesanan} berhasil. Pesanan akan segera diproses.`,
        menunggu_pembayaran: `Pesanan ${kode_pesanan} menunggu pembayaran. Selesaikan sebelum kedaluwarsa.`,
        gagal: `Pembayaran untuk pesanan ${kode_pesanan} gagal. Silakan coba lagi.`,
        kedaluwarsa: `Pembayaran untuk pesanan ${kode_pesanan} telah kedaluwarsa.`,
        dibatalkan: `Pembayaran untuk pesanan ${kode_pesanan} dibatalkan.`,
        refund: `Pembayaran untuk pesanan ${kode_pesanan} telah direfund.`,
      };

      if (judulMap[paymentStatus]) {
        await db.execute(
          "INSERT INTO notifikasi (user_id, judul, pesan) VALUES (?, ?, ?)",
          [pesanan.pembeli_id, judulMap[paymentStatus], pesanMap[paymentStatus]]
        );
      }

      // Jika lunas, notifikasi pengelola
      if (paymentStatus === 'lunas') {
        const [kantinRow] = await db.execute(
          "SELECT pengelola_id FROM kantin WHERE id = ?",
          [pesanan.kantin_id]
        );
        if (kantinRow.length > 0 && kantinRow[0].pengelola_id) {
          await db.execute(
            "INSERT INTO notifikasi (user_id, judul, pesan) VALUES (?, ?, ?)",
            [kantinRow[0].pengelola_id, "Pesanan Baru",
             `Pesanan ${kode_pesanan} telah dibayar dan menunggu konfirmasi.`]
          );
        }
      }
    }

    return res.json({
      success: true,
      payment_status: paymentStatus,
      payment_type: paymentType,
      transaction_status: transactionStatus,
      synced: paymentStatus !== pesanan.payment_status,
    });

  } catch (err) {
    console.error('Sync status error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
}
