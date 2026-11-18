import express from 'express';
import { handleLogin } from './auth/login.js';
import { handleRegister } from './auth/register.js';
import { handleLogout } from './auth/logout.js';
import { handleMe } from './auth/me.js';
import { handleRequestOtp } from './auth/request-otp.js';
import { handleForgotPassword } from './auth/forgot-password.js';
import { authenticate } from '../middleware/auth.js';
const router=express.Router();
router.post('/login.php', (req, res, next) => {
  console.log('[LOGIN] body:', JSON.stringify(req.body), 'content-type:', req.headers['content-type']);
  next();
}, handleLogin);
router.post('/register.php',handleRegister);
router.post('/logout.php',authenticate,handleLogout);
router.get('/me.php',authenticate,handleMe);
router.post('/request-otp.php',authenticate,handleRequestOtp);
router.post('/forgot-password.php',handleForgotPassword);
export default router;
