import { apiRequest, setStoredToken } from "../api.js";
import { attachPhoneSanitizer, escapeHtml, showToast } from "../ui.js";

export function renderAuthView(container, { mode = "login", onSuccess, onSwitchMode }) {
  const isRegister = mode === "register";

  container.innerHTML = `
    <div class="max-w-lg mx-auto my-6 fade-in">
      <div class="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 sm:p-8">
        <div class="text-center mb-6">
          <div class="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 mb-3">
            <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 11c0 1.657-1.343 3-3 3s-3-1.343-3-3 1.343-3 3-3 3 1.343 3 3zm0 0c0 1.657 1.343 3 3 3s3-1.343 3-3-1.343-3-3-3-3 1.343-3 3zm-7 9a7 7 0 0114 0"/></svg>
          </div>
          <h1 class="text-2xl font-extrabold text-slate-900">${isRegister ? "Registrasi Akun Customer" : "Masuk ke CarRent Pro"}</h1>
          <p class="text-sm text-slate-500 mt-1">
            ${isRegister ? "Lengkapi data diri sesuai entitas Customer untuk mulai memesan mobil." : "Akses katalog armada, pemesanan, atau panel operasional Admin."}
          </p>
        </div>

        <form id="auth-form" class="space-y-4">
          ${isRegister ? `
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap *</label>
              <input name="Name" type="text" required minlength="2" placeholder="Contoh: Rina Kusuma" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none" />
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Usia (Min. 17 th) *</label>
                <input name="Age" type="number" required min="17" max="100" value="25" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor Telepon (Angka saja) *</label>
                <input id="reg-phone" name="PhoneNumber" type="tel" inputmode="numeric" required minlength="8" maxlength="16" pattern="^\\+?[0-9]{8,15}$" placeholder="081234567890" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Alamat Lengkap *</label>
              <textarea name="Address" rows="2" required minlength="4" placeholder="Jl. Merdeka No. 10, Jakarta" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"></textarea>
            </div>
          ` : ""}

          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Email *</label>
            <input id="auth-email" name="Email" type="email" required placeholder="nama@email.com" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none" />
          </div>

          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Password *</label>
            <input id="auth-password" name="Password" type="password" required minlength="6" placeholder="Minimal 6 karakter" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none" />
          </div>

          <div id="auth-error" class="hidden rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700"></div>

          <button id="auth-submit" type="submit" class="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl shadow-xs transition flex items-center justify-center gap-2">
            <span>${isRegister ? "Daftar & Lanjut Login" : "Masuk"}</span>
          </button>
        </form>


        <p class="text-center text-sm text-slate-500 mt-6">
          ${isRegister
            ? `Sudah punya akun? <button id="switch-auth-mode" type="button" class="font-semibold text-indigo-600 hover:text-indigo-700">Masuk di sini</button>`
            : `Belum punya akun? <button id="switch-auth-mode" type="button" class="font-semibold text-indigo-600 hover:text-indigo-700">Daftar sekarang</button>`}
        </p>
      </div>
    </div>
  `;

  container.querySelector("#switch-auth-mode").addEventListener("click", () => {
    onSwitchMode(isRegister ? "login" : "register");
  });

  attachPhoneSanitizer(container.querySelector("#reg-phone"));

  const form = container.querySelector("#auth-form");
  const errBox = container.querySelector("#auth-error");
  const submitBtn = container.querySelector("#auth-submit");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errBox.classList.add("hidden");
    const fd = new FormData(form);
    const payload = Object.fromEntries(fd.entries());
    if (payload.Age) payload.Age = Number(payload.Age);

    submitBtn.disabled = true;
    submitBtn.innerHTML = `<span class="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent"></span><span>Memproses...</span>`;

    try {
      if (isRegister) {
        await apiRequest("/api/auth/register", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast("Registrasi berhasil! Silakan login dengan akun baru Anda.", "success");
        onSwitchMode("login");
      } else {
        const res = await apiRequest("/api/auth/login", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setStoredToken(res.access_token);
        showToast(`Selamat datang, ${escapeHtml(res.user.Name)}!`, "success");
        onSuccess(res.user);
      }
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `<span>${isRegister ? "Daftar & Lanjut Login" : "Masuk"}</span>`;
    }
  });
}
