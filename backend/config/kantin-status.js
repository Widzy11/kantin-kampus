/**
 * Hitung status buka kantin secara real-time.
 *
 * Logika:
 *  - is_open = 0 → pengelola tutup paksa, selalu tutup (abaikan jadwal)
 *  - is_open = 1 → ikut jadwal hari ini:
 *      - Tidak ada jadwal hari ini → buka (default)
 *      - Jadwal hari ini tidak aktif → tutup
 *      - Dalam jam operasional → buka
 *      - Di luar jam operasional → tutup
 *
 * @param {number} isOpen - nilai is_open dari DB
 * @param {object|null} jadwalHariIni - row jam_operasional hari ini, atau null
 * @returns {number} 1 = buka, 0 = tutup
 */
export function hitungStatusBuka(isOpen, jadwalHariIni) {
  // Tutup paksa oleh pengelola
  if (!isOpen) return 0;

  // is_open=1, tidak ada jadwal hari ini → buka
  if (!jadwalHariIni) return 1;

  // Jadwal hari ini tidak aktif → tutup
  if (!jadwalHariIni.is_active) return 0;

  // Gunakan waktu WIB (UTC+7) agar konsisten dengan jadwal yang diisi pengelola
  const now     = new Date();
  const wibOffset = 7 * 60; // menit
  const wibDate = new Date(now.getTime() + (wibOffset + now.getTimezoneOffset()) * 60000);
  const waktu = `${String(wibDate.getHours()).padStart(2,'0')}:${String(wibDate.getMinutes()).padStart(2,'0')}`;
  const buka  = (jadwalHariIni.jam_buka  || '00:00').slice(0,5);
  const tutup = (jadwalHariIni.jam_tutup || '23:59').slice(0,5);

  return (waktu >= buka && waktu < tutup) ? 1 : 0;
}
