# Deploy Kantin Kampus: Vercel Services + Supabase

## Arsitektur
Satu repository dan satu proyek Vercel Services. `frontend/` adalah static frontend service; `backend/` adalah Express service. `vercel.json` meneruskan `/api/*` ke backend dan path lainnya ke frontend. Backend membuka koneksi server-side ke Supabase PostgreSQL menggunakan `pg`. Midtrans tetap terpisah sebagai payment gateway.

## Supabase
1. Buat project Supabase.
2. Jalankan seluruh `database/script-supabase.sql` pada SQL Editor.
3. Ambil host/port/user/password database dari Connect > Transaction Pooler (direkomendasikan untuk deployment serverless).
4. Gunakan database password, bukan anon key atau service-role key.

## Vercel
1. Import repository ke Vercel.
2. Root Directory: `.` (root repository).
3. Framework Preset: **Services**.
4. Pastikan `vercel.json` tidak diubah dan frontend/backend services dikenali.

## Environment Variables
Set pada Production (dan Preview bila dipakai):
```env
NODE_ENV=production
DATABASE_URL=postgresql://POOLER_USER:DB_PASSWORD@POOLER_HOST:6543/postgres
DB_SSL=true
DB_POOL_MAX=1
JWT_SECRET=RANDOM_SECRET_MINIMAL_32_CHARACTERS
JWT_EXPIRES_IN=8h
COOKIE_NAME=kantin_session
MIDTRANS_SERVER_KEY=...
MIDTRANS_CLIENT_KEY=...
MIDTRANS_IS_PRODUCTION=true
```
Ikuti host, port, username, dan mode SSL aktual dari Supabase. Jangan commit `.env`. Jangan pernah memasukkan database password, JWT secret, atau Midtrans server key ke frontend.

## Lokal
```bash
cp .env.example .env
npm install
npm run dev
```
Atau instalasi mandiri backend (sesuai root service Vercel): `cd backend`, salin `backend/.env.example` menjadi `backend/.env`, lalu `npm install` dan `npm run dev`.

Pada Windows PowerShell:
```powershell
Copy-Item .env.example .env
npm install
npm run dev
```
Set `DATABASE_URL` dan kredensial Midtrans pada `.env`. Gunakan `MIDTRANS_IS_PRODUCTION=false` untuk sandbox.

## Verifikasi pascadeploy
- `/` menampilkan halaman login.
- `/api/health` mengembalikan `database: connected`.
- Uji register/login/logout dan akses berdasarkan role.
- Uji CRUD kantin/menu, pemesanan dan pengurangan stok, pembatalan dan pengembalian stok.
- Uji notifikasi, dashboard, profil, dan riwayat.
- Uji pembayaran Midtrans sandbox dan webhook; atur URL notifikasi Midtrans ke `https://DOMAIN/api/payment/webhook.php`.
- Periksa Vercel Runtime Logs.

## Batasan verifikasi
Tes otomatis lokal memeriksa konfigurasi deployment, schema, dan beberapa integritas sumber. Tes integrasi nyata ke Supabase dan Midtrans memerlukan kredensial milik pemilik proyek; jangan menganggapnya berhasil sebelum checklist pascadeploy dijalankan.

## Membuat Admin pertama

Setelah environment lokal terhubung ke Supabase, jalankan `npm run create-admin` dan masukkan kredensial Admin. Script membuat hash password menggunakan bcryptjs; jangan menyimpan password dalam SQL atau source code.
