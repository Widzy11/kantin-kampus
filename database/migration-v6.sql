-- Migration v6: Tambah kolom foto ke tabel users untuk avatar profil
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS foto TEXT;
