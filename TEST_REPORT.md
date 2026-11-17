# TEST REPORT — Kantin Kampus (revisi Supabase + Vercel)

Tanggal pengujian: 10 November 2026

## Hasil yang berhasil dijalankan

| Pemeriksaan | Hasil |
|---|---|
| Pemeriksaan sintaks seluruh file JavaScript | LULUS |
| `node --test backend/tests/*.test.js` | LULUS — 6/6 test |
| `npm run check` | LULUS |
| Pemeriksaan konfigurasi dua Vercel Services | LULUS secara statis |
| Pemeriksaan struktur SQL Supabase dan tabel relasi | LULUS secara statis |
| Pemeriksaan konversi placeholder SQL MySQL-style ke PostgreSQL | LULUS pada unit test |
| Pemeriksaan frontend tidak lagi mengirim identitas `x-user-id` / `x-role` | LULUS |
| Pemeriksaan tidak ada `.env`, `.git`, atau `node_modules` di paket | LULUS |

## Batas pengujian yang harus diketahui

Instalasi dependency dengan `npm install` dicoba di lingkungan kerja ini, tetapi akses ke npm registry mengalami timeout. Karena itu dependency tidak terpasang dan server Express tidak dapat dijalankan di lingkungan ini.

Tidak tersedia kredensial project Supabase, Midtrans Sandbox, maupun akses deployment Vercel. Maka hal-hal berikut **belum dapat dinyatakan lulus end-to-end**:
- koneksi PostgreSQL nyata dan eksekusi `script-supabase.sql` pada project Supabase;
- request/response HTTP langsung untuk seluruh endpoint dengan database aktif;
- transaksi stok bersamaan pada database nyata;
- pembayaran Midtrans, signature webhook dari Midtrans, dan sinkronisasi status;
- build dan deployment nyata di Vercel Services.

## Langkah verifikasi setelah menerima ZIP

1. Buat `.env` dari `.env.example` (atau `backend/.env.example` jika menjalankan dari folder backend).
2. Isi koneksi Supabase dan secret JWT; isi key Midtrans Sandbox untuk menguji pembayaran.
3. Jalankan `database/script-supabase.sql` di Supabase SQL Editor.
4. Jalankan `npm install` lalu `npm run dev` dari root, atau `cd backend` lalu `npm install` dan `npm run dev`.
5. Jalankan `npm test` dan `npm run check`.
6. Buka `/api/health`; hasil yang diharapkan adalah `success: true` dan `database: connected`.
7. Buat Admin dengan `npm run create-admin`, lalu uji setiap role dan alur pada `DEPLOYMENT.md`.

**Kesimpulan:** revisi lolos pemeriksaan statis dan unit test yang dapat dijalankan tanpa layanan eksternal. Paket disiapkan untuk instalasi dan deployment, tetapi jangan menganggap integrasi Supabase/Midtrans/Vercel sudah tervalidasi sebelum langkah end-to-end di atas dijalankan.
