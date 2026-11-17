const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
const MAX_SIZE = 2 * 1024 * 1024; // 2 MB

/**
 * Parse multipart/form-data secara manual menggunakan boundary.
 */
function parseMultipart(body, boundary) {
  const parts = [];
  const boundaryBuf = Buffer.from('--' + boundary);
  const CRLFCRLF = Buffer.from('\r\n\r\n');

  let pos = 0;
  while (pos < body.length) {
    const bStart = indexOf(body, boundaryBuf, pos);
    if (bStart === -1) break;
    pos = bStart + boundaryBuf.length;
    if (body[pos] === 0x2d && body[pos + 1] === 0x2d) break;
    if (body[pos] === 0x0d && body[pos + 1] === 0x0a) pos += 2;

    const headerEnd = indexOf(body, CRLFCRLF, pos);
    if (headerEnd === -1) break;
    const headerStr = body.slice(pos, headerEnd).toString('utf8');
    pos = headerEnd + 4;

    const nextBoundary = indexOf(body, Buffer.from('\r\n--' + boundary), pos);
    const dataEnd = nextBoundary === -1 ? body.length : nextBoundary;
    const data = body.slice(pos, dataEnd);
    pos = dataEnd;

    const part = { name: '', filename: '', contentType: '', data };
    const cdMatch = headerStr.match(/content-disposition:[^\r\n]*/i);
    if (cdMatch) {
      const nameM = cdMatch[0].match(/name="([^"]*)"/i);
      const fileM = cdMatch[0].match(/filename="([^"]*)"/i);
      if (nameM) part.name = nameM[1];
      if (fileM) part.filename = fileM[1];
    }
    const ctMatch = headerStr.match(/content-type:\s*([^\r\n]+)/i);
    if (ctMatch) part.contentType = ctMatch[1].trim();
    parts.push(part);
  }
  return parts;
}

function indexOf(buf, search, offset = 0) {
  for (let i = offset; i <= buf.length - search.length; i++) {
    let found = true;
    for (let j = 0; j < search.length; j++) {
      if (buf[i + j] !== search[j]) { found = false; break; }
    }
    if (found) return i;
  }
  return -1;
}

/**
 * Upload ke Supabase Storage (bucket: menu-images)
 * Jika env SUPABASE_URL tidak ada, fallback error yang jelas
 */
async function uploadToSupabase(fileBuffer, filename, contentType) {
  const supabaseUrl  = process.env.SUPABASE_URL;
  const supabaseKey  = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    throw new Error('SUPABASE_URL dan SUPABASE_ANON_KEY belum dikonfigurasi di environment variables.');
  }

  const uploadUrl = `${supabaseUrl}/storage/v1/object/menu-images/${filename}`;

  const response = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${supabaseKey}`,
      'Content-Type': contentType,
      'x-upsert': 'true', // overwrite jika nama sama
    },
    body: fileBuffer,
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Supabase upload gagal: ${response.status} ${errText}`);
  }

  // URL publik gambar
  const publicUrl = `${supabaseUrl}/storage/v1/object/public/menu-images/${filename}`;
  return publicUrl;
}

export async function handleUpload(req, res) {
  try {
    const contentType = req.headers['content-type'] || '';
    const boundaryMatch = contentType.match(/boundary=([^\s;]+)/i);
    if (!boundaryMatch) {
      return res.status(400).json({ success: false, message: 'Content-Type multipart/form-data wajib.' });
    }
    const boundary = boundaryMatch[1];

    // Kumpulkan body raw
    const chunks = [];
    await new Promise((resolve, reject) => {
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', resolve);
      req.on('error', reject);
    });
    const body = Buffer.concat(chunks);

    if (body.length > MAX_SIZE + 10 * 1024) {
      return res.status(413).json({ success: false, message: 'Ukuran file melebihi 2 MB.' });
    }

    const parts = parseMultipart(body, boundary);
    const filePart = parts.find(p => p.name === 'foto' && p.filename);
    if (!filePart) {
      return res.status(400).json({ success: false, message: 'Field "foto" tidak ditemukan dalam form data.' });
    }

    if (!ALLOWED_TYPES.includes(filePart.contentType)) {
      return res.status(422).json({ success: false, message: 'Format file tidak didukung. Gunakan JPG, PNG, atau WebP.' });
    }

    if (filePart.data.length > MAX_SIZE) {
      return res.status(413).json({ success: false, message: 'Ukuran file melebihi 2 MB.' });
    }

    // Nama file unik
    const ext      = filePart.contentType.includes('png') ? 'png'
                   : filePart.contentType.includes('webp') ? 'webp' : 'jpg';
    const unique   = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const filename = `menu-${unique}.${ext}`;

    // Upload ke Supabase Storage
    const publicUrl = await uploadToSupabase(filePart.data, filename, filePart.contentType);

    return res.json({
      success: true,
      path: publicUrl,       // URL lengkap Supabase Storage
      url: publicUrl,        // alias
      message: 'Foto berhasil diupload.'
    });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
}
