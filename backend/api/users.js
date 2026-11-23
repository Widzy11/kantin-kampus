import express from 'express';
import { handleUsersIndex } from './users/index.js';
import { handleProfile } from './users/profile.js';
import { allowRoles } from '../middleware/auth.js';
import db from '../config/database.js';
const router=express.Router();
router.all('/index.php',allowRoles('admin'),handleUsersIndex);
router.put('/profile.php',handleProfile);

// Upload avatar — terima base64 image, simpan di kolom foto
router.post('/avatar.php', async (req, res) => {
  try {
    const { foto } = req.body || {};
    if (!foto) return res.status(422).json({ success: false, message: 'Data foto wajib diisi.' });
    // Validasi format base64 image
    if (!foto.startsWith('data:image/')) {
      return res.status(422).json({ success: false, message: 'Format foto tidak valid.' });
    }
    // Batasi ukuran ~1MB setelah base64
    if (foto.length > 7000000) {
      return res.status(422).json({ success: false, message: 'Ukuran foto maksimal 5MB.' });
    }
    await db.execute('UPDATE users SET foto=? WHERE id=?', [foto, req.user.id]);
    return res.json({ success: true, message: 'Avatar berhasil diperbarui.', foto });
  } catch(e) {
    console.error('Avatar upload error:', e.message);
    return res.status(500).json({ success: false, message: 'Gagal menyimpan avatar.' });
  }
});

export default router;
