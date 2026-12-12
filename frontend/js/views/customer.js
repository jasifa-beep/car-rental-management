import { apiRequest } from "../api.js";
import {
  attachPhoneSanitizer,
  closeModal,
  escapeHtml,
  formatCurrency,
  formatDateTime,
  formatRemaining,
  openModal,
  parseServerDate,
  renderEmptyState,
  renderPaymentGuideHtml,
  renderReceiptModal,
  showToast,
  statusBadge,
  wireCopyButtons,
} from "../ui.js";

export async function renderCustomerView(container, { user, onNavigate, onUserUpdated }) {
  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl font-extrabold text-slate-900">Portal Pelanggan</h1>
          <p class="text-sm text-slate-500">Pantau status pemesanan, unggah bukti pembayaran sebelum batas waktu, cetak kuitansi resmi, dan kelola dokumen verifikasi.</p>
        </div>
        <button id="cust-browse-btn" class="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-xs transition">
          + Pesan Mobil Lain
        </button>
      </div>

      <!-- Tabs -->
      <div class="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button data-tab="bookings" class="cust-tab px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white">Transaksi Booking</button>
        <button data-tab="documents" class="cust-tab px-4 py-2 rounded-xl text-sm font-semibold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50">Dokumen Verifikasi</button>
        <button data-tab="payments" class="cust-tab px-4 py-2 rounded-xl text-sm font-semibold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50">Riwayat Pembayaran &amp; Kuitansi</button>
        <button data-tab="profile" class="cust-tab px-4 py-2 rounded-xl text-sm font-semibold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50">Profil Saya</button>
      </div>

      <div id="cust-tab-content">
        <div class="py-12 text-center text-sm text-slate-500">Memuat data...</div>
      </div>
    </div>
  `;

  container.querySelector("#cust-browse-btn").addEventListener("click", () => onNavigate("catalog"));

  let activeTab = "bookings";
  const tabContent = container.querySelector("#cust-tab-content");

  container.querySelectorAll(".cust-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tab;
      container.querySelectorAll(".cust-tab").forEach((b) => {
        const isActive = b.dataset.tab === activeTab;
        b.className = isActive
          ? "cust-tab px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white"
          : "cust-tab px-4 py-2 rounded-xl text-sm font-semibold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50";
      });
      renderTab();
    });
  });

  async function renderTab() {
    tabContent.innerHTML = `<div class="py-12 flex justify-center"><div class="animate-spin rounded-full h-8 w-8 border-4 border-indigo-600 border-t-transparent"></div></div>`;
    try {
      if (activeTab === "bookings") await renderBookingsTab();
      else if (activeTab === "documents") await renderDocumentsTab();
      else if (activeTab === "payments") await renderPaymentsTab();
      else await renderProfileTab();
    } catch (err) {
      tabContent.innerHTML = renderEmptyState("Gagal memuat data", err.message);
    }
  }

  async function renderBookingsTab() {
    const [bookings, payments] = await Promise.all([apiRequest("/api/bookings"), apiRequest("/api/payments")]);

    if (!bookings.length) {
      tabContent.innerHTML = renderEmptyState(
        "Belum ada riwayat pemesanan",
        "Anda belum melakukan pemesanan mobil. Pilih mobil dari katalog untuk memulai.",
        `<button id="empty-book-now" class="px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-xl">Cari Mobil</button>`
      );
      tabContent.querySelector("#empty-book-now")?.addEventListener("click", () => onNavigate("catalog"));
      return;
    }

    tabContent.innerHTML = `<div class="space-y-4">${bookings
      .map((b) => {
        const bPayments = payments.filter((p) => p.BookingID === b.BookingID);
        const verifiedRental = bPayments.filter((p) => p.Status === "Verified" && p.PaymentType === "Rental").reduce((a, p) => a + p.Amount, 0);
        const pendingRental = bPayments.some((p) => p.Status === "Pending" && p.PaymentType === "Rental");
        const verifiedPenalty = bPayments.filter((p) => p.Status === "Verified" && p.PaymentType === "Penalty").reduce((a, p) => a + p.Amount, 0);
        const pendingPenalty = bPayments.some((p) => p.Status === "Pending" && p.PaymentType === "Penalty");
        const verifiedReceipts = bPayments.filter((p) => p.Status === "Verified");

        // Pembayaran sewa diurus lewat panel "Bukti Pembayaran"; tombol modal hanya untuk denda.
        const noProofPayments = bPayments.filter((p) => p.Status === "Pending" && !p.ProofFile && p.PaymentType === "Penalty");
        const needsPenaltyPay = (b.PenaltyAmount || 0) > 0 && verifiedPenalty < b.PenaltyAmount && !pendingPenalty;
        const canCancel = b.Status === "Pending" || b.Status === "Confirmed";

        return `
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-xs font-mono font-bold text-slate-400">BOOKING #${b.BookingID}</span>
                ${statusBadge(b.Status)}
                ${statusBadge(b.PaymentStatusSummary)}
              </div>
              <h3 class="text-lg font-bold text-slate-900 mt-1">${escapeHtml(b.CarBrand)} ${escapeHtml(b.CarModel)} <span class="text-sm font-mono font-normal text-slate-500">(${escapeHtml(b.CarPlateNumber)})</span></h3>
            </div>
            <div class="text-left sm:text-right">
              <p class="text-xs text-slate-500">Total Biaya Sewa (${b.DurationDays} hari)</p>
              <p class="text-xl font-extrabold text-indigo-600">${formatCurrency(b.TotalPrice)}</p>
              ${b.PenaltyAmount > 0 ? `<p class="text-xs font-bold text-rose-600 mt-0.5">+ Denda (${b.LateDays} hari terlambat): ${formatCurrency(b.PenaltyAmount)}</p>` : ""}
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-50 rounded-xl p-3.5 border border-slate-100">
            <div><span class="text-slate-400 block">Tanggal Mulai</span><strong class="text-slate-800">${formatDateTime(b.StartDate)}</strong></div>
            <div><span class="text-slate-400 block">Tanggal Selesai</span><strong class="text-slate-800">${formatDateTime(b.EndDate)}</strong></div>
            <div><span class="text-slate-400 block">Pengembalian Aktual</span><strong class="text-slate-800">${b.ActualReturnDate ? formatDateTime(b.ActualReturnDate) : "-"}</strong></div>
          </div>

          ${b.Notes ? `<p class="text-xs text-slate-500"><strong>Catatan:</strong> ${escapeHtml(b.Notes)}</p>` : ""}

          ${renderProofPanel(b, bPayments)}

          <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            ${noProofPayments
              .map(
                (p) => `<button data-proof-payment="${p.PaymentID}" data-proof-trx="${escapeHtml(p.TransactionID)}" data-proof-amount="${p.Amount}" data-proof-type="${escapeHtml(p.PaymentType)}" data-proof-method="${escapeHtml(p.PaymentMethod)}" class="proof-btn px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold transition">Lanjutkan Pembayaran ${escapeHtml(p.PaymentType)} (unggah bukti)</button>`
              )
              .join("")}
            ${needsPenaltyPay ? `<button data-pay-booking="${b.BookingID}" data-pay-type="Penalty" data-pay-amount="${b.PenaltyAmount}" class="pay-btn px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition">Bayar Denda (${formatCurrency(b.PenaltyAmount)})</button>` : ""}
            ${verifiedReceipts
              .map(
                (p) => `<button data-receipt-id="${p.PaymentID}" class="receipt-btn px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold transition">Kuitansi ${escapeHtml(p.PaymentType)} (${escapeHtml(p.ReceiptNumber)})</button>`
              )
              .join("")}
            ${canCancel ? `<button data-cancel-booking="${b.BookingID}" class="cancel-btn ml-auto px-3.5 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold transition">Batalkan Booking</button>` : ""}
          </div>
        </div>
      `;
      })
      .join("")}</div>`;

    wireProofForms();

    tabContent.querySelectorAll(".pay-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        openPaymentModal(Number(btn.dataset.payBooking), btn.dataset.payType, Number(btn.dataset.payAmount));
      });
    });

    tabContent.querySelectorAll(".proof-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        openProofUploadModal({
          paymentId: Number(btn.dataset.proofPayment),
          trx: btn.dataset.proofTrx,
          amount: Number(btn.dataset.proofAmount),
          payType: btn.dataset.proofType,
          method: btn.dataset.proofMethod,
        });
      });
    });

    tabContent.querySelectorAll(".receipt-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          const receipt = await apiRequest(`/api/payments/${btn.dataset.receiptId}/receipt`);
          renderReceiptModal(receipt);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });

    tabContent.querySelectorAll(".cancel-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.cancelBooking;
        if (!confirm(`Batalkan Booking #${id}?`)) return;
        try {
          await apiRequest(`/api/bookings/${id}/cancel?reason=${encodeURIComponent("Dibatalkan oleh Customer")}`, { method: "POST" });
          showToast(`Booking #${id} berhasil dibatalkan.`, "success");
          renderBookingsTab();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  }


  const PROOF_METHODS = ["Virtual Account BCA", "Bank Transfer Mandiri", "QRIS", "Credit Card", "Cash at Counter"];

  function renderProofPanel(b, bPayments) {
    if (b.Status === "Cancelled") return "";
    const rentalPays = bPayments.filter((p) => p.PaymentType === "Rental");
    const verified = rentalPays.filter((p) => p.Status === "Verified").reduce((a, p) => a + p.Amount, 0);
    if (verified >= b.TotalPrice) return "";

    const open = rentalPays.find((p) => p.Status === "Pending");
    const hasProof = Boolean(open && open.ProofFile);
    const lastRejected = rentalPays.filter((p) => p.Status === "Rejected").sort((x, y) => y.PaymentID - x.PaymentID)[0];

    const deadline = b.PaymentDeadline ? parseServerDate(b.PaymentDeadline) : null;
    const msLeft = deadline ? deadline.getTime() - Date.now() : null;
    const expired = msLeft !== null && msLeft <= 0;
    const urgent = msLeft !== null && msLeft > 0 && msLeft < 3 * 3600 * 1000;

    const tone = hasProof ? "bg-sky-50 border-sky-200" : expired || urgent ? "bg-rose-50 border-rose-200" : "bg-amber-50 border-amber-200";
    const deadlineChip = deadline
      ? `<span class="text-[11px] font-bold px-2.5 py-1 rounded-full ${expired || urgent ? "bg-rose-100 text-rose-700" : "bg-white text-amber-700 border border-amber-200"}">
           Batas upload: ${formatDateTime(b.PaymentDeadline)} &middot; ${expired ? "sudah lewat" : `sisa ${formatRemaining(msLeft)}`}
         </span>`
      : "";

    let statusLine;
    if (hasProof) {
      statusLine = `Bukti bayar sudah terkirim (${escapeHtml(open.TransactionID)}) dan menunggu verifikasi Admin. <a href="${escapeHtml(open.ProofFile)}" target="_blank" class="font-semibold underline">Lihat bukti</a>`;
    } else if (expired) {
      statusLine = "Batas waktu unggah bukti sudah lewat. Booking ini akan dibatalkan otomatis oleh sistem.";
    } else {
      statusLine = `Booking Anda belum dibayar. Lakukan pembayaran sebesar <strong>${formatCurrency(b.TotalPrice)}</strong>, lalu unggah bukti pembayarannya di sini${deadline ? " sebelum batas waktu" : ""}.`;
    }

    const rejectedNote =
      !hasProof && lastRejected
        ? `<p class="text-xs font-semibold text-rose-700">Bukti sebelumnya ditolak${lastRejected.Notes ? `: ${escapeHtml(lastRejected.Notes)}` : "."} Silakan unggah ulang.</p>`
        : "";

    const form = expired
      ? ""
      : `
        <form class="proof-inline-form space-y-3" data-booking="${b.BookingID}" data-amount="${b.TotalPrice}" data-open-payment="${open ? open.PaymentID : ""}" data-open-method="${open ? escapeHtml(open.PaymentMethod) : ""}">
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label class="block text-[11px] font-semibold text-slate-700 mb-1">Metode Pembayaran</label>
              ${open
                ? `<div class="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-700">${escapeHtml(open.PaymentMethod)}</div>`
                : `<select name="PaymentMethod" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white">${PROOF_METHODS.map((m) => `<option value="${m}">${m}</option>`).join("")}</select>`}
            </div>
            <div>
              <label class="block text-[11px] font-semibold text-slate-700 mb-1">${hasProof ? "Ganti File Bukti" : "File Bukti Bayar"} (PNG/JPG/PDF, maks 5 MB) *</label>
              <input name="proof" type="file" required accept=".png,.jpg,.jpeg,.webp,.pdf" class="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-white file:text-indigo-700 file:font-semibold" />
            </div>
            <button type="submit" class="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition">${hasProof ? "Ganti Bukti" : "Unggah Bukti Pembayaran"}</button>
          </div>
          ${open ? "" : `<input name="Notes" type="text" placeholder="Catatan / ref transfer (opsional)" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white" />`}
          <div class="proof-guide"></div>
        </form>`;

    return `
      <div class="rounded-xl border p-4 space-y-3 ${tone}">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="text-sm font-bold text-slate-900">Bukti Pembayaran</h4>
          ${deadlineChip}
        </div>
        <p class="text-xs text-slate-700">${statusLine}</p>
        ${rejectedNote}
        ${form}
      </div>`;
  }

  function wireProofForms() {
    tabContent.querySelectorAll(".proof-inline-form").forEach((form) => {
      const amount = Number(form.dataset.amount);
      const methodSel = form.querySelector('select[name="PaymentMethod"]');
      const guideBox = form.querySelector(".proof-guide");
      const currentMethod = () => (methodSel ? methodSel.value : form.dataset.openMethod);

      const updateGuide = () => {
        guideBox.innerHTML = renderPaymentGuideHtml(currentMethod(), amount);
        wireCopyButtons(guideBox);
      };
      methodSel?.addEventListener("change", updateGuide);
      updateGuide();

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const file = fd.get("proof");
        if (!file || file.size === 0) {
          showToast("Pilih file bukti pembayaran terlebih dahulu.", "error");
          return;
        }
        const submitBtn = form.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        try {
          const openId = form.dataset.openPayment;
          if (openId) {
            const pfd = new FormData();
            pfd.append("file", file);
            await apiRequest(`/api/payments/upload-proof/${openId}`, { method: "POST", body: pfd });
          } else {
            const payFd = new FormData();
            payFd.append("BookingID", form.dataset.booking);
            payFd.append("Amount", amount);
            payFd.append("PaymentMethod", currentMethod());
            payFd.append("PaymentType", "Rental");
            if (fd.get("Notes")) payFd.append("Notes", fd.get("Notes"));
            payFd.append("file", file);
            await apiRequest("/api/payments", { method: "POST", body: payFd });
          }
          showToast("Bukti pembayaran terkirim! Menunggu verifikasi Admin.", "success");
          renderBookingsTab();
        } catch (err) {
          showToast(err.message, "error");
          submitBtn.disabled = false;
        }
      });
    });
  }

  function openPaymentModal(bookingId, payType, amount) {
    const body = openModal({
      title: `Pembayaran ${payType} — Booking #${bookingId}`,
      size: "max-w-lg",
      bodyHtml: `
        <form id="pay-modal-form" class="space-y-4">
          <div class="bg-indigo-50 rounded-xl p-4 text-center border border-indigo-100">
            <p class="text-xs text-indigo-700 font-semibold uppercase">Total Tagihan ${escapeHtml(payType)}</p>
            <p class="text-2xl font-extrabold text-indigo-900 mt-1">${formatCurrency(amount)}</p>
          </div>
          <div class="grid grid-cols-3 gap-2 text-[11px] text-center font-medium text-slate-600">
            <div class="p-2 rounded-lg bg-slate-50 border border-slate-200">1. Pilih metode &amp; bayar sesuai nominal</div>
            <div class="p-2 rounded-lg bg-slate-50 border border-slate-200">2. Unggah bukti / kirim konfirmasi</div>
            <div class="p-2 rounded-lg bg-slate-50 border border-slate-200">3. Admin verifikasi &amp; terbit kuitansi</div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pembayaran</label>
            <select id="pay-modal-method" name="PaymentMethod" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm">
              <option value="Virtual Account BCA">Virtual Account BCA</option>
              <option value="Bank Transfer Mandiri">Bank Transfer Mandiri</option>
              <option value="QRIS">QRIS</option>
              <option value="Credit Card">Credit Card</option>
              <option value="Cash at Counter">Cash at Counter</option>
            </select>
          </div>
          <div id="pay-modal-guide"></div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Unggah Bukti Bayar (PNG/JPG/PDF) *</label>
            <input name="proof" type="file" required accept=".png,.jpg,.jpeg,.webp,.pdf" class="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-semibold" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan / Ref Transfer (Opsional)</label>
            <input name="Notes" type="text" placeholder="Contoh: Transfer dari BCA a.n Budi jam 10:15" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          <button type="submit" class="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl transition">Kirim Konfirmasi Pembayaran</button>
        </form>
      `,
    });

    const methodSel = body.querySelector("#pay-modal-method");
    const guideBox = body.querySelector("#pay-modal-guide");
    function updateGuide() {
      guideBox.innerHTML = renderPaymentGuideHtml(methodSel.value, amount);
      wireCopyButtons(guideBox);
    }
    methodSel.addEventListener("change", updateGuide);
    updateGuide();

    body.querySelector("#pay-modal-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const proofFile = fd.get("proof");
      if (!proofFile || proofFile.size === 0) {
        showToast("Bukti pembayaran wajib diunggah.", "error");
        return;
      }
      const submitBtn = e.target.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      try {
        const payFd = new FormData();
        payFd.append("BookingID", bookingId);
        payFd.append("Amount", amount);
        payFd.append("PaymentMethod", fd.get("PaymentMethod"));
        payFd.append("PaymentType", payType);
        if (fd.get("Notes")) payFd.append("Notes", fd.get("Notes"));
        payFd.append("file", proofFile);
        await apiRequest("/api/payments", { method: "POST", body: payFd });
        closeModal();
        showToast("Data pembayaran berhasil dikirim! Menunggu verifikasi Admin.", "success");
        renderBookingsTab();
      } catch (err) {
        showToast(err.message, "error");
        submitBtn.disabled = false;
      }
    });
  }

  function openProofUploadModal({ paymentId, trx, amount, payType, method }) {
    const body = openModal({
      title: `Lanjutkan Pembayaran ${payType}`,
      size: "max-w-lg",
      bodyHtml: `
        <form id="proof-form" class="space-y-4">
          <div class="bg-amber-50 rounded-xl p-4 border border-amber-200 text-xs text-amber-900">
            Pembayaran <strong class="font-mono">${escapeHtml(trx)}</strong> (${escapeHtml(method)}) belum memiliki bukti bayar. Unggah bukti agar Admin dapat memverifikasi.
          </div>
          <div class="bg-indigo-50 rounded-xl p-4 text-center border border-indigo-100">
            <p class="text-xs text-indigo-700 font-semibold uppercase">Nominal</p>
            <p class="text-2xl font-extrabold text-indigo-900 mt-1">${formatCurrency(amount)}</p>
          </div>
          <div id="proof-guide"></div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Unggah Bukti Bayar (PNG/JPG/PDF) *</label>
            <input name="proof" type="file" required accept=".png,.jpg,.jpeg,.webp,.pdf" class="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-semibold" />
          </div>
          <button type="submit" class="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl transition">Kirim Bukti Pembayaran</button>
        </form>
      `,
    });
    const guideBox = body.querySelector("#proof-guide");
    guideBox.innerHTML = renderPaymentGuideHtml(method, amount);
    wireCopyButtons(guideBox);

    body.querySelector("#proof-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const file = new FormData(e.target).get("proof");
      if (!file || file.size === 0) {
        showToast("Bukti pembayaran wajib diunggah.", "error");
        return;
      }
      const pfd = new FormData();
      pfd.append("file", file);
      try {
        await apiRequest(`/api/payments/upload-proof/${paymentId}`, { method: "POST", body: pfd });
        closeModal();
        showToast("Bukti pembayaran terkirim! Menunggu verifikasi Admin.", "success");
        renderBookingsTab();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  }

  async function renderDocumentsTab() {
    const docs = await apiRequest("/api/documents");
    tabContent.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs h-fit">
          <h3 class="text-base font-bold text-slate-900 mb-3">Unggah Dokumen Verifikasi Baru</h3>
          <form id="upload-doc-form" class="space-y-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Jenis Dokumen *</label>
              <select name="document_type" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">
                <option value="SIM A">SIM A</option>
                <option value="KTP">KTP</option>
                <option value="Passport">Passport</option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor Dokumen *</label>
              <input name="document_number" type="text" required minlength="4" placeholder="Contoh: 317401..." class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">File Dokumen (PNG/JPG/PDF) *</label>
              <input name="file" type="file" required accept=".png,.jpg,.jpeg,.webp,.pdf,.svg" class="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-semibold" />
            </div>
            <button type="submit" class="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl transition">Unggah Dokumen</button>
          </form>
        </div>

        <div class="lg:col-span-2 space-y-3">
          ${docs.length ? docs.map((d) => `
            <div class="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div class="space-y-1">
                <div class="flex items-center gap-2">
                  <span class="font-bold text-slate-900">${escapeHtml(d.DocumentType)}</span>
                  <span class="font-mono text-xs text-slate-500">${escapeHtml(d.DocumentNumber)}</span>
                  ${statusBadge(d.Status)}
                </div>
                <p class="text-xs text-slate-500">Diunggah: ${formatDateTime(d.UploadedAt)}</p>
                ${d.Notes ? `<p class="text-xs text-slate-600">Catatan: ${escapeHtml(d.Notes)}</p>` : ""}
              </div>
              <div class="flex items-center gap-2">
                <a href="${escapeHtml(d.DocumentFile)}" target="_blank" class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">Lihat File</a>
                <button data-del-doc="${d.DocumentID}" class="del-doc-btn px-3 py-1.5 rounded-lg border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50">Hapus</button>
              </div>
            </div>
          `).join("") : renderEmptyState("Belum ada dokumen", "Unggah KTP atau SIM A Anda agar Admin dapat memverifikasi akun Anda.")}
        </div>
      </div>
    `;

    tabContent.querySelector("#upload-doc-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await apiRequest("/api/documents/upload", { method: "POST", body: fd });
        showToast("Dokumen berhasil diunggah!", "success");
        renderDocumentsTab();
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    tabContent.querySelectorAll(".del-doc-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Hapus dokumen ini?")) return;
        try {
          await apiRequest(`/api/documents/${btn.dataset.delDoc}`, { method: "DELETE" });
          showToast("Dokumen dihapus.", "success");
          renderDocumentsTab();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  }

  async function renderPaymentsTab() {
    const payments = await apiRequest("/api/payments");
    if (!payments.length) {
      tabContent.innerHTML = renderEmptyState("Belum ada pembayaran", "Riwayat transaksi pembayaran dan kuitansi Anda akan muncul di sini.");
      return;
    }

    tabContent.innerHTML = `
      <div class="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-xs">
        <table class="w-full text-sm text-left">
          <thead class="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th class="px-4 py-3">Transaction ID</th>
              <th class="px-4 py-3">Booking / Mobil</th>
              <th class="px-4 py-3">Tipe &amp; Metode</th>
              <th class="px-4 py-3">Nominal</th>
              <th class="px-4 py-3">Status</th>
              <th class="px-4 py-3 text-right">Kuitansi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${payments
              .map(
                (p) => `
              <tr class="hover:bg-slate-50/70">
                <td class="px-4 py-3 font-mono text-xs font-semibold text-slate-800">${escapeHtml(p.TransactionID)}</td>
                <td class="px-4 py-3">
                  <div class="font-semibold text-slate-800">Booking #${p.BookingID}</div>
                  <div class="text-xs text-slate-500">${escapeHtml(p.CarLabel || "-")}</div>
                </td>
                <td class="px-4 py-3">
                  <span class="font-medium">${escapeHtml(p.PaymentType)}</span>
                  <div class="text-xs text-slate-500">${escapeHtml(p.PaymentMethod)}</div>
                </td>
                <td class="px-4 py-3 font-bold text-slate-900">${formatCurrency(p.Amount)}</td>
                <td class="px-4 py-3">${statusBadge(p.Status)}</td>
                <td class="px-4 py-3 text-right">
                  ${p.Status === "Verified"
                    ? `<button data-rcp-id="${p.PaymentID}" class="cust-rcp-btn px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold">Lihat Kuitansi</button>`
                    : `<span class="text-xs text-slate-400">Menunggu verifikasi</span>`}
                </td>
              </tr>
            `
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;

    tabContent.querySelectorAll(".cust-rcp-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          const rcp = await apiRequest(`/api/payments/${btn.dataset.rcpId}/receipt`);
          renderReceiptModal(rcp);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  }

  async function renderProfileTab() {
    tabContent.innerHTML = `
      <div class="max-w-xl bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <h3 class="text-base font-bold text-slate-900 mb-4">Perbarui Profil Pelanggan</h3>
        <form id="cust-profile-form" class="space-y-4">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
            <input name="Name" type="text" required value="${escapeHtml(user.Name)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Usia</label>
              <input name="Age" type="number" min="17" max="100" value="${user.Age || 25}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor Telepon (Angka saja)</label>
              <input id="cust-prof-phone" name="PhoneNumber" type="tel" inputmode="numeric" required minlength="8" maxlength="16" pattern="^\\+?[0-9]{8,15}$" value="${escapeHtml(user.PhoneNumber)}" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
            </div>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
            <textarea name="Address" rows="2" required class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm">${escapeHtml(user.Address)}</textarea>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Password Baru (kosongkan jika tidak diganti)</label>
            <input name="Password" type="password" minlength="6" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm" />
          </div>
          <button type="submit" class="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl transition">Simpan Perubahan</button>
        </form>
      </div>
    `;

    attachPhoneSanitizer(tabContent.querySelector("#cust-prof-phone"));
    tabContent.querySelector("#cust-profile-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        Name: fd.get("Name"),
        Age: Number(fd.get("Age")),
        PhoneNumber: fd.get("PhoneNumber"),
        Address: fd.get("Address"),
      };
      if (fd.get("Password")) payload.Password = fd.get("Password");
      try {
        const updated = await apiRequest(`/api/users/customers/${user.UserID}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        showToast("Profil berhasil diperbarui.", "success");
        onUserUpdated(updated);
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  }

  await renderTab();
}
