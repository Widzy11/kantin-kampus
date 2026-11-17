import express from 'express';
import { handleUsersIndex } from './users/index.js';
import { handleProfile } from './users/profile.js';
import { allowRoles } from '../middleware/auth.js';
const router=express.Router();
router.all('/index.php',allowRoles('admin'),handleUsersIndex);
router.put('/profile.php',handleProfile);
export default router;
