export function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatCurrency(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatDate(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

// Server menyimpan waktu dalam UTC, tetapi string ISO-nya bisa tanpa penanda zona (mis. "2026-12-06T10:00:00").
// Tanpa "Z", browser menganggapnya waktu lokal sehingga tampilan bergeser (di WIB: 7 jam).
export function parseServerDate(iso) {
  if (!iso) return null;
  const str = String(iso);
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(str);
  return new Date(hasZone ? str : `${str}Z`);
}

export function formatRemaining(ms) {
  if (ms <= 0) return "waktu habis";
  const totalMin = Math.floor(ms / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const minutes = totalMin % 60;
  if (days > 0) return `${days} hari ${hours} jam`;
  if (hours > 0) return `${hours} jam ${minutes} menit`;
  return `${minutes} menit`;
}

export function formatDateTime(iso) {
  if (!iso) return "-";
  const d = parseServerDate(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function toInputDateTime(dateObj) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}T${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
}

export function attachPhoneSanitizer(inputEl) {
  if (!inputEl) return;
  inputEl.addEventListener("input", () => {
    const raw = inputEl.value;
    const hasPlus = raw.startsWith("+");
    const digitsOnly = raw.replace(/\D/g, "").slice(0, 15);
    inputEl.value = hasPlus ? `+${digitsOnly}` : digitsOnly;
  });
}

export function renderPaymentGuideHtml(method, amount) {
  const formatted = formatCurrency(amount || 0);
  if (method === "Virtual Account BCA") {
    return `
      <div class="rounded-xl bg-white border border-indigo-200 p-3.5 space-y-2 text-xs">
        <div class="flex items-center justify-between">
          <span class="font-bold text-indigo-800">Instruksi Pembayaran — Virtual Account BCA</span>
          <button type="button" data-copy="8801081299004412" class="copy-pay-btn px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold">Salin No. VA</button>
        </div>
        <p class="text-slate-600">Nomor VA: <strong class="font-mono text-sm text-slate-900">8801 0812 9900 4412</strong> (a.n. PT CarRent Pro Indonesia)</p>
        <p class="text-slate-600">Nominal Transfer: <strong class="text-indigo-700">${formatted}</strong></p>
        <p class="text-slate-500">Buka m-BCA / KlikBCA → m-Transfer → BCA Virtual Account → masukkan nomor VA dan nominal persis di atas, lalu unggah screenshot bukti bayar.</p>
      </div>
    `;
  }
  if (method === "Bank Transfer Mandiri") {
    return `
      <div class="rounded-xl bg-white border border-indigo-200 p-3.5 space-y-2 text-xs">
        <div class="flex items-center justify-between">
          <span class="font-bold text-indigo-800">Instruksi Pembayaran — Transfer Bank Mandiri</span>
          <button type="button" data-copy="1240009876543" class="copy-pay-btn px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold">Salin Rekening</button>
        </div>
        <p class="text-slate-600">No. Rekening: <strong class="font-mono text-sm text-slate-900">124-000-987654-3</strong> (a.n. PT CarRent Pro Indonesia)</p>
        <p class="text-slate-600">Nominal Transfer: <strong class="text-indigo-700">${formatted}</strong></p>
        <p class="text-slate-500">Transfer via Livin' by Mandiri atau ATM Mandiri sesuai nominal tagihan, lalu unggah bukti transfer di bawah ini.</p>
      </div>
    `;
  }
  if (method === "QRIS") {
    return `
      <div class="rounded-xl bg-white border border-indigo-200 p-3.5 flex flex-col sm:flex-row items-center gap-3.5 text-xs">
        <div class="shrink-0 p-2 rounded-xl border border-slate-200 bg-slate-50">
          <svg width="84" height="84" viewBox="0 0 84 84" xmlns="http://www.w3.org/2000/svg" aria-label="QRIS Code">
            <rect width="84" height="84" fill="#ffffff"/>
            <rect x="6" y="6" width="22" height="22" fill="none" stroke="#0f172a" stroke-width="4"/><rect x="12" y="12" width="10" height="10" fill="#0f172a"/>
            <rect x="56" y="6" width="22" height="22" fill="none" stroke="#0f172a" stroke-width="4"/><rect x="62" y="12" width="10" height="10" fill="#0f172a"/>
            <rect x="6" y="56" width="22" height="22" fill="none" stroke="#0f172a" stroke-width="4"/><rect x="12" y="62" width="10" height="10" fill="#0f172a"/>
            <rect x="34" y="10" width="6" height="6" fill="#0f172a"/><rect x="44" y="10" width="6" height="6" fill="#0f172a"/>
            <rect x="34" y="22" width="14" height="6" fill="#0f172a"/><rect x="10" y="34" width="12" height="6" fill="#0f172a"/>
            <rect x="30" y="34" width="20" height="14" fill="#4f46e5"/><rect x="56" y="34" width="18" height="6" fill="#0f172a"/>
            <rect x="36" y="54" width="10" height="10" fill="#0f172a"/><rect x="52" y="50" width="10" height="10" fill="#0f172a"/>
            <rect x="66" y="54" width="12" height="22" fill="#0f172a"/><rect x="36" y="70" width="22" height="8" fill="#0f172a"/>
          </svg>
        </div>
        <div class="space-y-1">
          <p class="font-bold text-indigo-800">Scan QRIS — CarRent Pro Official</p>
          <p class="text-slate-600">NMID: <span class="font-mono font-semibold">ID1020260011223</span></p>
          <p class="text-slate-600">Nominal: <strong class="text-indigo-700">${formatted}</strong></p>
          <p class="text-slate-500">Scan QR di atas dengan GoPay, OVO, DANA, ShopeePay, atau mobile banking, lalu unggah bukti bayar.</p>
        </div>
      </div>
    `;
  }
  if (method === "Credit Card") {
    return `
      <div class="rounded-xl bg-white border border-indigo-200 p-3.5 space-y-1.5 text-xs">
        <p class="font-bold text-indigo-800">Instruksi Pembayaran — Kartu Kredit / Debit</p>
        <p class="text-slate-600">Nominal Tagihan: <strong class="text-indigo-700">${formatted}</strong></p>
        <p class="text-slate-500">Pembayaran diproses melalui link invoice / mesin EDC di kantor cabang. Masukkan 6 digit kode approval pada catatan jika sudah membayar, atau selesaikan saat verifikasi Admin.</p>
      </div>
    `;
  }
  return `
    <div class="rounded-xl bg-white border border-indigo-200 p-3.5 space-y-1.5 text-xs">
      <p class="font-bold text-indigo-800">Instruksi Pembayaran — Cash at Counter</p>
      <p class="text-slate-600">Nominal Tagihan: <strong class="text-indigo-700">${formatted}</strong></p>
      <p class="text-slate-500">Bayar tunai langsung di loket kasir <strong>Jl. Sudirman Kav. 45, Jakarta Selatan</strong> (08.00–21.00 WIB) dengan menyebutkan ID Booking Anda sebelum pengambilan unit.</p>
    </div>
  `;
}

export function wireCopyButtons(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll(".copy-pay-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy || "");
        showToast("Nomor rekening / VA disalin ke clipboard.", "success");
      } catch {
        showToast(`Salin manual: ${btn.dataset.copy}`, "info");
      }
    });
  });
}

export function statusBadge(status) {
  const map = {
    Available: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    Booked: "bg-amber-50 text-amber-700 ring-amber-600/20",
    Rented: "bg-indigo-50 text-indigo-700 ring-indigo-600/20",
    Maintenance: "bg-rose-50 text-rose-700 ring-rose-600/20",
    Pending: "bg-amber-50 text-amber-700 ring-amber-600/20",
    "Pending Verification": "bg-amber-50 text-amber-700 ring-amber-600/20",
    Confirmed: "bg-blue-50 text-blue-700 ring-blue-600/20",
    PickedUp: "bg-indigo-50 text-indigo-700 ring-indigo-600/20",
    Returned: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    Cancelled: "bg-slate-100 text-slate-600 ring-slate-500/20",
    Verified: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    Paid: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    Rejected: "bg-rose-50 text-rose-700 ring-rose-600/20",
    Unpaid: "bg-rose-50 text-rose-700 ring-rose-600/20",
    "Partial / Penalty Due": "bg-orange-50 text-orange-700 ring-orange-600/20",
    "In Progress": "bg-amber-50 text-amber-700 ring-amber-600/20",
    Completed: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  };
  const cls = map[status] || "bg-slate-100 text-slate-700 ring-slate-500/20";
  return `<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ring-1 ring-inset ${cls}">${escapeHtml(status)}</span>`;
}

export function showToast(message, type = "info") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const styles = {
    success: "bg-emerald-600 text-white",
    error: "bg-rose-600 text-white",
    warning: "bg-amber-500 text-white",
    info: "bg-slate-800 text-white",
  };
  const el = document.createElement("div");
  el.className = `pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-lg text-sm font-medium fade-in ${styles[type] || styles.info}`;
  el.innerHTML = `<span>${escapeHtml(message)}</span><button class="opacity-80 hover:opacity-100 font-bold" aria-label="Tutup">&times;</button>`;
  el.querySelector("button").addEventListener("click", () => el.remove());
  root.appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

export function openModal({ title, bodyHtml, size = "max-w-2xl" }) {
  const root = document.getElementById("modal-root");
  root.className = "fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto";
  root.innerHTML = `
    <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full ${size} max-h-[90vh] flex flex-col fade-in my-auto">
      <div class="flex items-center justify-between px-6 py-4 border-b border-slate-100 no-print">
        <h3 class="text-lg font-bold text-slate-900">${escapeHtml(title)}</h3>
        <button id="modal-close-btn" class="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition text-xl">&times;</button>
      </div>
      <div id="modal-body" class="p-6 overflow-y-auto">${bodyHtml}</div>
    </div>
  `;
  root.querySelector("#modal-close-btn").addEventListener("click", closeModal);
  root.addEventListener("click", (e) => {
    if (e.target === root) closeModal();
  });
  return root.querySelector("#modal-body");
}

export function closeModal() {
  const root = document.getElementById("modal-root");
  if (root) {
    root.className = "fixed inset-0 z-50 hidden";
    root.innerHTML = "";
  }
}

export function renderEmptyState(title, subtitle, actionHtml = "") {
  return `
    <div class="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center">
      <div class="mx-auto w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
        <svg class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"/></svg>
      </div>
      <h4 class="text-base font-semibold text-slate-800">${escapeHtml(title)}</h4>
      <p class="text-sm text-slate-500 mt-1 max-w-md mx-auto">${escapeHtml(subtitle)}</p>
      ${actionHtml ? `<div class="mt-4">${actionHtml}</div>` : ""}
    </div>
  `;
}

export function renderLoadingCards(count = 4) {
  return `<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">${Array.from({ length: count })
    .map(
      () => `<div class="bg-white rounded-2xl border border-slate-200 overflow-hidden p-4 space-y-3">
        <div class="h-44 rounded-xl skeleton"></div>
        <div class="h-5 w-2/3 rounded skeleton"></div>
        <div class="h-4 w-1/2 rounded skeleton"></div>
        <div class="h-9 w-full rounded-lg skeleton"></div>
      </div>`
    )
    .join("")}</div>`;
}

export function renderReceiptModal(receipt) {
  const html = `
    <div id="printable-receipt" class="space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <p class="text-xs font-bold uppercase tracking-wider text-indigo-600">Booking Payment Receipt</p>
          <h4 class="text-2xl font-extrabold text-slate-900 mt-0.5">${escapeHtml(receipt.ReceiptNumber)}</h4>
          <p class="text-xs text-slate-500 mt-1">Transaction ID: <span class="font-mono font-semibold text-slate-700">${escapeHtml(receipt.TransactionID)}</span></p>
        </div>
        <div class="text-left sm:text-right">
          <span class="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">LUNAS / VERIFIED</span>
          <p class="text-xs text-slate-500 mt-1.5">Tanggal Verifikasi: ${formatDateTime(receipt.VerifiedAt || receipt.PaymentDate)}</p>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
        <div class="bg-slate-50 rounded-xl p-4">
          <p class="text-xs font-semibold uppercase text-slate-400 mb-2">Data Pelanggan</p>
          <p class="font-bold text-slate-900">${escapeHtml(receipt.Customer.Name)}</p>
          <p class="text-slate-600">${escapeHtml(receipt.Customer.Email)}</p>
          <p class="text-slate-600">${escapeHtml(receipt.Customer.PhoneNumber)}</p>
          <p class="text-slate-500 text-xs mt-1">${escapeHtml(receipt.Customer.Address)}</p>
        </div>
        <div class="bg-slate-50 rounded-xl p-4">
          <p class="text-xs font-semibold uppercase text-slate-400 mb-2">Detail Kendaraan &amp; Sewa</p>
          <p class="font-bold text-slate-900">${escapeHtml(receipt.Car.Brand)} ${escapeHtml(receipt.Car.Model)} (${receipt.Car.Year})</p>
          <p class="text-slate-600 font-mono text-xs">${escapeHtml(receipt.Car.PlateNumber)}</p>
          <p class="text-slate-600 mt-1.5">Booking #${receipt.Booking.BookingID} &bull; ${formatDate(receipt.Booking.StartDate)} - ${formatDate(receipt.Booking.EndDate)}</p>
        </div>
      </div>

      <div class="border border-slate-200 rounded-xl overflow-hidden">
        <table class="w-full text-sm">
          <thead class="bg-slate-50 text-slate-600 text-xs uppercase">
            <tr>
              <th class="px-4 py-3 text-left">Keterangan</th>
              <th class="px-4 py-3 text-left">Metode</th>
              <th class="px-4 py-3 text-right">Jumlah</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr>
              <td class="px-4 py-3 font-medium text-slate-800">Pembayaran ${escapeHtml(receipt.PaymentType)} — Booking #${receipt.Booking.BookingID}</td>
              <td class="px-4 py-3 text-slate-600">${escapeHtml(receipt.PaymentMethod)}</td>
              <td class="px-4 py-3 text-right font-bold text-slate-900">${formatCurrency(receipt.Amount)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="flex items-center justify-between pt-2 no-print">
        <p class="text-xs text-slate-500">Kuitansi resmi dihasilkan oleh sistem CarRent Pro (DFD 4.3).</p>
        <button onclick="window.print()" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-xs transition">Cetak Kuitansi</button>
      </div>
    </div>
  `;
  openModal({ title: "Kuitansi Pembayaran Resmi", bodyHtml: html, size: "max-w-2xl" });
}
