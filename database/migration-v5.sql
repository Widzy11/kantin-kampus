-- Migration v5: Unique constraint pada nama kantin untuk mencegah duplikat
-- Jalankan di Supabase Dashboard > SQL Editor

ALTER TABLE public.kantin ADD CONSTRAINT IF NOT EXISTS kantin_nama_unique UNIQUE (nama);
