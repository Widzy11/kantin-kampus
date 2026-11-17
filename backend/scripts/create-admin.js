import 'dotenv/config';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import bcrypt from 'bcryptjs';
import db from '../config/database.js';

const rl=readline.createInterface({input,output});
try {
  const nama=(await rl.question('Nama admin: ')).trim();
  const email=(await rl.question('Email admin: ')).trim().toLowerCase();
  const password=await rl.question('Password admin (minimal 8 karakter): ');
  if (!nama || !email || password.length<8) throw new Error('Nama/email wajib dan password minimal 8 karakter.');
  const [exists]=await db.execute('SELECT id FROM users WHERE lower(email)=lower(?)',[email]);
  if (exists.length) throw new Error('Email sudah terdaftar.');
  const hash=await bcrypt.hash(password,12);
  await db.execute("INSERT INTO users (nama,email,password,role,buyer_type,is_active) VALUES (?,?,?,'admin','mahasiswa',1)",[nama,email,hash]);
  console.log('Admin berhasil dibuat. Silakan login melalui aplikasi.');
} catch(error) {
  console.error(error.message);
  process.exitCode=1;
} finally {
  rl.close();
  await db.pool.end();
}
