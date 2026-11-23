/**
 * Kantin Kampus — shared utilities
 */

const API_BASE = "/api";

/** Ambil data user dari localStorage */
function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("kantin_user"));
  } catch {
    return null;
  }
}

/** Header otomatis dengan token */
function authHeaders(extra = {}) {
  const token = localStorage.getItem("kantin_token");
  return {
    "Content-Type": "application/json",
    ...(token ? { "Authorization": `Bearer ${token}` } : {}),
    ...extra
  };
}

/** Periksa sesi; jika belum login redirect ke login */
async function requireLogin(expectedRole = null) {
  const storedUser = getStoredUser();
  const token = localStorage.getItem("kantin_token");
  if (!storedUser || !token) {
    window.location.href = "../login.html";
    return null;
  }

  try {
    const res = await fetch(`${API_BASE}/auth/me.php`, {
      credentials: "include",
      headers: { "Authorization": `Bearer ${token}` }
    });
    const data = await res.json();
    if (!data.success || !data.user) throw new Error("not logged in");
    if (expectedRole && data.user.role !== expectedRole) {
      window.location.href = "../login.html";
      return null;
    }
    localStorage.setItem("kantin_user", JSON.stringify(data.user));
    startNotifPolling(data.user.id);
    if (data.user.role === 'pengelola') startPesananBadgePolling();
    return data.user;
  } catch {
    localStorage.removeItem("kantin_user");
    localStorage.removeItem("kantin_token");
    window.location.href = "../login.html";
    return null;
  }
}

/** Format rupiah */
function rupiah(n) {
  return "Rp " + Number(n).toLocaleString("id-ID");
}

/** Relative time */
function timeAgo(dateStr) {
  const diff = (Date.now() - new Date(dateStr)) / 1000;
  if (diff < 60)   return "baru saja";
  if (diff < 3600) return Math.floor(diff/60) + " mnt lalu";
  if (diff < 86400)return Math.floor(diff/3600) + " jam lalu";
  return Math.floor(diff/86400) + " hari lalu";
}

/** Badge HTML untuk status pesanan */
function statusBadge(status) {
  const label = { pending:"Pending", dikonfirmasi:"Dikonfirmasi",
                  diproses:"Diproses", siap:"Siap Diambil",
                  selesai:"Selesai", dibatalkan:"Dibatalkan" };
  return `<span class="badge badge-${status}">${label[status] || status}</span>`;
}

/** Logout */
async function logout() {
  const token = localStorage.getItem("kantin_token");
  localStorage.removeItem("kantin_user");
  localStorage.removeItem("kantin_token");
  await fetch(`${API_BASE}/auth/logout.php`, {
    credentials: "include",
    headers: token ? { "Authorization": `Bearer ${token}` } : {}
  });
  window.location.href = "../login.html";
}

/** Sidebar toggle (mobile) */
function initSidebar() {
  const sidebar  = document.getElementById("sidebar");
  const overlay  = document.getElementById("sidebarOverlay");
  const hamburger= document.getElementById("hamburgerBtn");
  if (!sidebar) return;
  hamburger?.addEventListener("click", () => {
    sidebar.classList.toggle("open");
    overlay.classList.toggle("show");
  });
  overlay?.addEventListener("click", () => {
    sidebar.classList.remove("open");
    overlay.classList.remove("show");
  });
}

/** Tandai nav item aktif */
function setActiveNav(id) {
  document.querySelectorAll(".nav-item").forEach(el => el.classList.remove("active"));
  const el = document.getElementById(id);
  if (el) el.classList.add("active");
}

/** Tampilkan info user di sidebar */
function renderUserInfo(user) {
  const nameEl   = document.getElementById("userName");
  const roleEl   = document.getElementById("userRole");
  const avatarEl = document.getElementById("userAvatar");
  const ddName   = document.getElementById("ddUserName");
  const ddEmail  = document.getElementById("ddUserEmail");
  if (nameEl)   nameEl.textContent  = user.nama;
  if (roleEl)   roleEl.textContent  = user.role;
  if (avatarEl) {
    if (user.foto) {
      avatarEl.innerHTML = `<img src="${user.foto}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
    } else {
      avatarEl.textContent = user.nama.charAt(0).toUpperCase();
    }
  }
  if (ddName)   ddName.textContent  = user.nama;
  if (ddEmail)  ddEmail.textContent = user.email || user.role;
}

/** Render avatar besar di halaman profil */
function renderBigAvatar(user) {
  const el = document.getElementById("bigAvatar");
  if (!el) return;
  if (user.foto) {
    el.innerHTML = `<img src="${user.foto}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
    el.style.padding = "0";
    el.style.overflow = "hidden";
  } else {
    el.textContent = user.nama.charAt(0).toUpperCase();
  }
}

/** Upload avatar — konversi file ke base64 lalu kirim ke API */
async function uploadAvatar(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('File harus berupa gambar.'));
    if (file.size > 5 * 1024 * 1024) return reject(new Error('Ukuran foto maksimal 5MB.'));
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const foto = e.target.result;
        const res = await fetch('/api/users/avatar.php', {
          method: 'POST',
          headers: authHeaders(),
          credentials: 'include',
          body: JSON.stringify({ foto })
        });
        const data = await res.json();
        if (!data.success) return reject(new Error(data.message));
        // Update localStorage
        const stored = JSON.parse(localStorage.getItem('kantin_user') || '{}');
        stored.foto = foto;
        localStorage.setItem('kantin_user', JSON.stringify(stored));
        resolve(foto);
      } catch(err) { reject(err); }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}

/** Inisialisasi tombol ganti avatar di halaman profil */
function initAvatarUpload(user) {
  const bigAvatar = document.getElementById("bigAvatar");
  if (!bigAvatar) return;

  // Render avatar awal
  renderBigAvatar(user);

  // Tambah overlay kamera
  bigAvatar.style.position = "relative";
  bigAvatar.style.cursor   = "pointer";
  bigAvatar.title = "Klik untuk ganti foto";
  const overlay = document.createElement("div");
  overlay.innerHTML = "📷";
  overlay.style.cssText = `
    position:absolute;bottom:0;left:0;right:0;
    background:rgba(0,0,0,.45);color:#fff;
    font-size:16px;text-align:center;padding:3px 0;
    border-radius:0 0 50% 50%;
    pointer-events:none;
  `;
  bigAvatar.appendChild(overlay);

  // Buat input file tersembunyi
  const input = document.createElement("input");
  input.type   = "file";
  input.accept = "image/*";
  input.style.display = "none";
  document.body.appendChild(input);

  bigAvatar.addEventListener("click", () => input.click());
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    overlay.innerHTML = "⏳";
    try {
      const foto = await uploadAvatar(file);
      renderBigAvatar({ ...user, foto });
      // Update avatar di sidebar juga
      const avatarEl = document.getElementById("userAvatar");
      if (avatarEl) avatarEl.innerHTML = `<img src="${foto}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
      showToast("Foto profil berhasil diperbarui.");
    } catch(err) {
      showToast(err.message, "error");
    } finally {
      overlay.innerHTML = "📷";
      input.value = "";
    }
  });
}

/** Toast notification */
function showToast(msg, type="success") {
  const existing = document.getElementById("toastEl");
  if (existing) existing.remove();
  const t = document.createElement("div");
  t.id = "toastEl";
  const isMobile = window.innerWidth <= 768;
  t.style.cssText = `
    position:fixed;bottom:${isMobile ? "72px" : "24px"};left:50%;transform:translateX(-50%);
    background:${type==="error"?"#dc3545":"#27734d"};color:#fff;
    padding:12px 22px;border-radius:10px;font-size:13px;font-weight:600;
    z-index:9999;box-shadow:0 4px 20px rgba(0,0,0,.2);
    animation:fadeUp .2s ease;white-space:nowrap;
  `;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3000);
}

/**
 * Notifikasi polling — cek unread count tiap 5 detik
 */
let _notifPollTimer = null;
let _lastNotifCount = -1;

function _updateNotifBadge(count) {
  // Badge sidebar
  const badge = document.getElementById("notifBadge");
  if (badge) {
    badge.textContent = count > 9 ? "9+" : count;
    badge.style.display = count > 0 ? "inline-block" : "none";
  }
  // Badge bottom navbar
  const bnBadge = document.getElementById("bnNotifBadge");
  if (bnBadge) { bnBadge.textContent = count > 9 ? "9+" : count; bnBadge.style.display = count > 0 ? "" : "none"; }
  // Push notif browser dan suara jika ada notif baru
  if (_lastNotifCount >= 0 && count > _lastNotifCount) {
    playNotifSound();
    requestBrowserNotif(`${count - _lastNotifCount} notifikasi baru`, "Buka Kantin Kampus untuk melihatnya.");
  }
  _lastNotifCount = count;
  // Update judul tab
  const base = document.title.replace(/^\(\d+\)\s/, "");
  document.title = count > 0 ? `(${count}) ${base}` : base;
}

async function _fetchNotif() {
  try {
    const res  = await fetch("/api/notifikasi/index.php", { credentials: "include", headers: authHeaders() });
    const data = await res.json();
    _updateNotifBadge(data.unread || 0);
  } catch {}
}

function startNotifPolling(userId) {
  if (_notifPollTimer) return;
  _fetchNotif();
  _notifPollTimer = setInterval(_fetchNotif, 5000);
}

/** Polling pesanan pending untuk pengelola — update badge di menu Pesanan */
let _pesananBadgePollTimer = null;
let _lastPendingCount = -1;

async function _fetchPesananPending() {
  try {
    const res  = await fetch("/api/pesanan/index.php", { credentials: "include", headers: authHeaders() });
    const data = await res.json();
    const pending = (data.data || []).filter(p =>
      p.status === 'pending' || p.status === 'dikonfirmasi'
    ).length;

    // Update badge sidebar pesanan
    const badgePesanan = document.getElementById("pesananBadge");
    if (badgePesanan) {
      badgePesanan.textContent = pending > 9 ? "9+" : pending;
      badgePesanan.style.display = pending > 0 ? "inline-block" : "none";
    }
    // Update badge bottom navbar pesanan
    const bnBadgePesanan = document.getElementById("bnPesananBadge");
    if (bnBadgePesanan) {
      bnBadgePesanan.textContent = pending > 9 ? "9+" : pending;
      bnBadgePesanan.style.display = pending > 0 ? "" : "none";
    }
    // Suara dan notif jika ada pesanan baru
    if (_lastPendingCount >= 0 && pending > _lastPendingCount) {
      playNotifSound();
    }
    _lastPendingCount = pending;
  } catch {}
}

function startPesananBadgePolling() {
  if (_pesananBadgePollTimer) return;
  _fetchPesananPending();
  _pesananBadgePollTimer = setInterval(_fetchPesananPending, 10000);
}

/** Poll sekarang juga — panggil setelah event penting (bayar, terima pesanan, dll) */
function pollNotifNow() {
  _fetchNotif();
}

/** Putar suara notifikasi menggunakan Web Audio API */
function playNotifSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    // Nada pertama
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(880, ctx.currentTime);
    gain1.gain.setValueAtTime(0.3, ctx.currentTime);
    gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
    osc1.start(ctx.currentTime);
    osc1.stop(ctx.currentTime + 0.3);
    // Nada kedua
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1100, ctx.currentTime + 0.15);
    gain2.gain.setValueAtTime(0, ctx.currentTime);
    gain2.gain.setValueAtTime(0.3, ctx.currentTime + 0.15);
    gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc2.start(ctx.currentTime + 0.15);
    osc2.stop(ctx.currentTime + 0.5);
  } catch {}
}

/** Minta izin & kirim push notifikasi browser */
function requestBrowserNotif(title, body) {
  if (!("Notification" in window)) return;
  if (Notification.permission === "granted") {
    new Notification(title, { body, icon: "/favicon.ico" });
  } else if (Notification.permission !== "denied") {
    Notification.requestPermission().then(perm => {
      if (perm === "granted") new Notification(title, { body, icon: "/favicon.ico" });
    });
  }
}

/**
 * Polling status pesanan real-time (halaman riwayat)
 * Callback dipanggil dengan data terbaru setiap interval
 */
let _pesananPollTimer = null;
function startPesananPolling(fetchFn, intervalMs = 15000) {
  if (_pesananPollTimer) clearInterval(_pesananPollTimer);
  _pesananPollTimer = setInterval(fetchFn, intervalMs);
}
function stopPesananPolling() {
  if (_pesananPollTimer) { clearInterval(_pesananPollTimer); _pesananPollTimer = null; }
}
