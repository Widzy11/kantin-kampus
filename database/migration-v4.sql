-- Migration v4: Payment retry counter untuk handle QRIS/Snap token reuse
-- Jalankan di Supabase Dashboard > SQL Editor

-- Kolom untuk menghitung berapa kali user mencoba bayar (untuk membuat order_id unik di Midtrans)
ALTER TABLE public.pesanan ADD COLUMN IF NOT EXISTS payment_retry_count INTEGER NOT NULL DEFAULT 0;
