const loginForm = document.getElementById("loginForm");
const passwordInput = document.getElementById("password");
const togglePassword = document.getElementById("togglePassword");
const message = document.getElementById("message");
const loginButton = document.getElementById("loginButton");
const buttonText = document.getElementById("buttonText");

togglePassword.addEventListener("click", function () {
    const show = passwordInput.type === "password";
    passwordInput.type = show ? "text" : "password";
    togglePassword.textContent = show ? "Sembunyikan" : "Lihat";
});

function showMessage(text, type = "error") {
    message.textContent = text;
    message.className = "message " + type;
}

loginForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    const identifier = document.getElementById("identifier").value.trim();
    const password = passwordInput.value;

    if (!identifier && !password) {
        showMessage("Harap isi username dan password.");
        return;
    }
    if (!identifier) {
        showMessage("Username belum diisi.");
        return;
    }
    if (!password) {
        showMessage("Password belum diisi.");
        return;
    }

    loginButton.disabled = true;
    buttonText.textContent = "Memproses...";
    message.className = "message";

    try {
        const response = await fetch("/api/auth/login.php", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            credentials: "include",
            body: JSON.stringify({identifier, password})
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Login gagal.");
        }

        // Simpan data user dan token ke localStorage
        localStorage.setItem("kantin_user", JSON.stringify(result.user));
        if (result.token) localStorage.setItem("kantin_token", result.token);

        const destinations = {
            pembeli:   "pembeli/dashboard.html",
            admin:     "admin/dashboard.html",
            pengelola: "pengelola/dashboard.html"
        };

        const destination = destinations[result.user?.role];
        if (!destination) throw new Error("Role akun tidak dikenali.");

        showMessage("Login berhasil. Mengalihkan halaman...", "success");
        setTimeout(() => window.location.replace(destination), 700);

    } catch (error) {
        showMessage(error.message || "Terjadi kesalahan koneksi.");
    } finally {
        loginButton.disabled = false;
        buttonText.textContent = "Masuk Sekarang";
    }
});
