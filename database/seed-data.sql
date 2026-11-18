-- Seed data: Kantin dan Menu sample
-- Jalankan di Supabase Dashboard > SQL Editor

-- Tambah constraint unique pada nama kantin agar tidak bisa duplikat
ALTER TABLE public.kantin ADD CONSTRAINT IF NOT EXISTS kantin_nama_unique UNIQUE (nama);

-- Insert kantin sample
INSERT INTO public.kantin (nama, nama_kantin, deskripsi, lokasi, status, is_open) VALUES
  ('Kantin A', 'Kantin A', 'Kantin utama gedung A, menyajikan berbagai makanan berat dan ringan.', 'Gedung A Lantai 1', 'buka', 1),
  ('Kantin B', 'Kantin B', 'Kantin gedung B, spesialis minuman dan snack.', 'Gedung B Lantai 1', 'buka', 1),
  ('Kantin C', 'Kantin C', 'Kantin pusat kampus, berbagai pilihan menu lengkap.', 'Gedung Pusat Lantai 1', 'buka', 1)
ON CONFLICT DO NOTHING;

-- Insert menu (menggunakan subquery untuk dapat kantin_id dan kategori_id)
INSERT INTO public.menu (kantin_id, kategori_id, nama, deskripsi, harga, stok, is_available) VALUES
  -- Kantin A - Makanan Berat
  ((SELECT id FROM public.kantin WHERE nama='Kantin A' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Makanan Berat' LIMIT 1),
   'Nasi Goreng', 'Nasi goreng spesial dengan telur, ayam, dan sayuran segar.', 15000, 50, 1),

  ((SELECT id FROM public.kantin WHERE nama='Kantin A' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Makanan Berat' LIMIT 1),
   'Nasi Ayam', 'Nasi putih dengan ayam goreng crispy dan sambal.', 18000, 40, 1),

  ((SELECT id FROM public.kantin WHERE nama='Kantin A' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Makanan Berat' LIMIT 1),
   'Mie Ayam', 'Mie ayam kuah dengan topping bakso dan pangsit.', 14000, 30, 1),

  ((SELECT id FROM public.kantin WHERE nama='Kantin A' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Makanan Berat' LIMIT 1),
   'Nasi Rames', 'Nasi dengan lauk pilihan, sayur, dan sambal.', 13000, 35, 1),

  -- Kantin A - Makanan Ringan
  ((SELECT id FROM public.kantin WHERE nama='Kantin A' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Makanan Ringan' LIMIT 1),
   'Gorengan', 'Aneka gorengan hangat: tempe, bakwan, tahu isi.', 2000, 100, 1),

  -- Kantin A - Minuman
  ((SELECT id FROM public.kantin WHERE nama='Kantin A' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Minuman' LIMIT 1),
   'Es Teh', 'Teh manis dingin segar.', 5000, 80, 1),

  ((SELECT id FROM public.kantin WHERE nama='Kantin A' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Minuman' LIMIT 1),
   'Es Jeruk', 'Jeruk peras segar dengan es batu.', 7000, 60, 1),

  ((SELECT id FROM public.kantin WHERE nama='Kantin A' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Minuman' LIMIT 1),
   'Air Mineral', 'Air mineral botol 600ml.', 4000, 100, 1),

  -- Kantin B - Minuman
  ((SELECT id FROM public.kantin WHERE nama='Kantin B' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Minuman' LIMIT 1),
   'Jus Alpukat', 'Jus alpukat segar dengan susu dan gula.', 12000, 30, 1),

  ((SELECT id FROM public.kantin WHERE nama='Kantin B' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Minuman' LIMIT 1),
   'Kopi Susu', 'Kopi susu kekinian dengan gula aren.', 10000, 50, 1),

  -- Kantin B - Makanan Ringan
  ((SELECT id FROM public.kantin WHERE nama='Kantin B' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Makanan Ringan' LIMIT 1),
   'Roti Bakar', 'Roti bakar dengan berbagai pilihan topping.', 8000, 40, 1),

  -- Kantin C - Paket Hemat
  ((SELECT id FROM public.kantin WHERE nama='Kantin C' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Paket Hemat' LIMIT 1),
   'Paket Nasi + Es Teh', 'Nasi goreng + es teh manis, hemat dan kenyang.', 18000, 25, 1),

  ((SELECT id FROM public.kantin WHERE nama='Kantin C' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Paket Hemat' LIMIT 1),
   'Paket Makan Siang', 'Nasi + lauk + sayur + minum, lengkap dan murah.', 20000, 20, 1),

  -- Kantin C - Makanan Berat
  ((SELECT id FROM public.kantin WHERE nama='Kantin C' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Makanan Berat' LIMIT 1),
   'Soto Ayam', 'Soto ayam kuning dengan nasi dan pelengkap.', 16000, 30, 1),

  ((SELECT id FROM public.kantin WHERE nama='Kantin C' LIMIT 1),
   (SELECT id FROM public.kategori_menu WHERE nama='Makanan Berat' LIMIT 1),
   'Bakso', 'Bakso sapi kuah kaldu dengan mie dan tahu.', 15000, 35, 1)

ON CONFLICT DO NOTHING;
