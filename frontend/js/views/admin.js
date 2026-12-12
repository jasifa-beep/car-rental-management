import { apiRequest } from "../api.js";
import {
  attachPhoneSanitizer,
  closeModal,
  escapeHtml,
  formatCurrency,
  formatDateTime,
  openModal,
  renderEmptyState,
  renderReceiptModal,
  showToast,
  statusBadge,
  toInputDateTime,
} from "../ui.js";
import { openCarFormModal, openCarStatusModal } from "./car-form.js";

export async function renderAdminView(container, { initialTab = "cars" }) {
  let activeTab = initialTab;

  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div>
        <h1 class="text-2xl font-extrabold text-slate-900">Panel Manajemen Operasional Admin</h1>
        <p class="text-sm text-slate-500">Kelola armada, konfirmasi &amp; serah-terima booking, verifikasi dokumen/pembayaran, dan data pelanggan.</p>
      </div>

      <div class="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button data-tab="cars" class="adm-tab px-4 py-2 rounded-xl text-sm font-semibold">Armada &amp; Perawatan</button>
        <button data-tab="bookings" class="adm-tab px-4 py-2 rounded-xl text-sm font-semibold">Manajemen Booking</button>
        <button data-tab="documents" class="adm-tab px-4 py-2 rounded-xl text-sm font-semibold">Verifikasi Dokumen</button>
        <button data-tab="payments" class="adm-tab px-4 py-2 rounded-xl text-sm font-semibold">Pembayaran &amp; Laporan</button>
        <button data-tab="customers" class="adm-tab px-4 py-2 rounded-xl text-sm font-semibold">Data Pelanggan</button>
      </div>

      <div id="adm-content"></div>
    </div>
  `;

  const content = container.querySelector("#adm-content");

  function updateTabStyles() {
    container.querySelectorAll(".adm-tab").forEach((btn) => {
      const active = btn.dataset.tab === activeTab;
      btn.className = active
        ? "adm-tab px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white"
        : "adm-tab px-4 py-2 rounded-xl text-sm font-semibold bg-white text-slate-600 border border-slate-200 hover:bg-slate-50";
    });
  }

  container.querySelectorAll(".adm-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tab;
      updateTabStyles();
      renderActiveTab();
    });
  });

  async function renderActiveTab() {
    content.innerHTML = `<div class="py-14 flex justify-center"><div class="animate-spin rounded-full h-8 w-8 border-4 border-indigo-600 border-t-transparent"></div></div>`;
    try {
      if (activeTab === "cars") await renderCarsTab();
      else if (activeTab === "bookings") await renderBookingsTab();
      else if (activeTab === "documents") await renderDocumentsTab();
      else if (activeTab === "payments") await renderPaymentsTab();
      else await renderCustomersTab();
    } catch (err) {
      content.innerHTML = renderEmptyState("Gagal memuat data", err.message);
    }
  }

  // ==================== 1. CARS & MAINTENANCE ====================
  async function renderCarsTab() {
    const cars = await apiRequest("/api/cars");
    content.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="flex flex-wrap gap-2">
            <input id="adm-car-search" type="text" placeholder="Cari merk, model, plat..." class="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
            <select id="adm-car-status" class="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white">
              <option value="">Semua Status</option>
              <option value="Available">Available</option>
              <option value="Booked">Booked</option>
              <option value="Rented">Rented</option>
              <option value="Maintenance">Maintenance</option>
            </select>
          </div>
          <button id="adm-add-car" class="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-xs transition">+ Tambah Mobil</button>
        </div>
        <div id="adm-cars-table" class="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-xs"></div>
      </div>
    `;

    const searchIn = content.querySelector("#adm-car-search");
    const statusSel = content.querySelector("#adm-car-status");
    const tableBox = content.querySelector("#adm-cars-table");

    function renderRows() {
      const q = searchIn.value.trim().toLowerCase();
      const st = statusSel.value;
      const list = cars.filter((c) => (!st || c.Status === st) && (!q || `${c.Brand} ${c.Model} ${c.PlateNumber}`.toLowerCase().includes(q)));

      if (!list.length) {
        tableBox.innerHTML = `<div class="p-8 text-center text-sm text-slate-500">Tidak ada data mobil.</div>`;
        return;
      }

      tableBox.innerHTML = `
        <table class="w-full text-sm text-left">
          <thead class="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th class="px-4 py-3">Mobil</th>
              <th class="px-4 py-3">Plat Nomor</th>
              <th class="px-4 py-3">Spek</th>
              <th class="px-4 py-3">Tarif / Hari</th>
              <th class="px-4 py-3">Status</th>
              <th class="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${list
              .map(
                (c) => `
              <tr class="hover:bg-slate-50/70">
                <td class="px-4 py-3">
                  <div class="font-bold text-slate-900">${escapeHtml(c.Brand)} ${escapeHtml(c.Model)}</div>
                  <div class="text-xs text-slate-500">Tahun ${c.Year} &bull; ${escapeHtml(c.Category)}</div>
                </td>
                <td class="px-4 py-3 font-mono text-xs font-semibold">${escapeHtml(c.PlateNumber)}</td>
                <td class="px-4 py-3 text-xs text-slate-600">${escapeHtml(c.Transmission)} &bull; ${c.Seats} Kursi &bull; ${escapeHtml(c.FuelType)}</td>
                <td class="px-4 py-3 font-bold text-slate-900">${formatCurrency(c.PricePerDay)}</td>
                <td class="px-4 py-3">${statusBadge(c.Status)}</td>
                <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">
                  <button data-maint-car="${c.CarID}" class="car-maint-btn px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 text-xs font-semibold">Status/Maint.</button>
                  <button data-edit-car="${c.CarID}" class="car-edit-btn px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold">Edit</button>
                  <button data-del-car="${c.CarID}" class="car-del-btn px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold">Hapus</button>
                </td>
              </tr>
            `
              )
              .join("")}
          </tbody>
        </table>
      `;

      tableBox.querySelectorAll(".car-edit-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const car = cars.find((x) => x.CarID === Number(btn.dataset.editCar));
          if (car) openCarFormModal({ car, onSaved: renderCarsTab });
        });
      });

      tableBox.querySelectorAll(".car-maint-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const car = cars.find((x) => x.CarID === Number(btn.dataset.maintCar));
          if (car) openCarStatusModal({ car, onSaved: renderCarsTab });
        });
      });

      tableBox.querySelectorAll(".car-del-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const id = btn.dataset.delCar;
          if (!confirm("Hapus mobil ini dari armada?")) return;
          try {
            await apiRequest(`/api/cars/${id}`, { method: "DELETE" });
            showToast("Mobil berhasil dihapus.", "success");
            renderCarsTab();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });
    }

    content.querySelector("#adm-add-car").addEventListener("click", () => openCarFormModal({ onSaved: renderCarsTab }));
    searchIn.addEventListener("input", renderRows);
    statusSel.addEventListener("change", renderRows);
    renderRows();
  }

  // ==================== 2. BOOKINGS LIFECYCLE ====================
  async function renderBookingsTab() {
    const bookings = await apiRequest("/api/bookings");
    content.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap gap-2">
          <input id="adm-bk-search" type="text" placeholder="Cari pelanggan, mobil, plat..." class="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
          <select id="adm-bk-status" class="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white">
            <option value="">Semua Status</option>
            <option value="Pending">Pending</option>
            <option value="Confirmed">Confirmed</option>
            <option value="PickedUp">PickedUp</option>
            <option value="Returned">Returned</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        </div>
        <div id="adm-bk-list" class="space-y-3"></div>
      </div>
    `;

    const searchIn = content.querySelector("#adm-bk-search");
    const statusSel = content.querySelector("#adm-bk-status");
    const listBox = content.querySelector("#adm-bk-list");

    function renderList() {
      const q = searchIn.value.trim().toLowerCase();
      const st = statusSel.value;
      const filtered = bookings.filter(
        (b) =>
          (!st || b.Status === st) &&
          (!q || `${b.BookingID} ${b.UserName} ${b.UserEmail} ${b.CarBrand} ${b.CarModel} ${b.CarPlateNumber}`.toLowerCase().includes(q))
      );

      if (!filtered.length) {
        listBox.innerHTML = renderEmptyState("Tidak ada data booking", "Belum ada transaksi booking yang sesuai filter.");
        return;
      }

      listBox.innerHTML = filtered
        .map(
          (b) => `
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-mono text-xs font-bold text-slate-400">#${b.BookingID}</span>
                ${statusBadge(b.Status)}
                ${statusBadge(b.PaymentStatusSummary)}
              </div>
              <h3 class="text-base font-bold text-slate-900 mt-1">${escapeHtml(b.UserName)} <span class="text-xs font-normal text-slate-500">(${escapeHtml(b.UserEmail)})</span></h3>
              <p class="text-xs text-slate-600">${escapeHtml(b.CarBrand)} ${escapeHtml(b.CarModel)} (${escapeHtml(b.CarPlateNumber)}) &bull; ${formatDateTime(b.StartDate)} s/d ${formatDateTime(b.EndDate)} (${b.DurationDays} hari)</p>
            </div>
            <div class="text-left lg:text-right">
              <p class="text-lg font-extrabold text-indigo-600">${formatCurrency(b.TotalPrice)}</p>
              ${b.PenaltyAmount > 0 ? `<p class="text-xs font-bold text-rose-600">Denda (${b.LateDays} hr): ${formatCurrency(b.PenaltyAmount)}</p>` : ""}
              <p class="text-[11px] text-slate-500">Terbayar (Verified): ${formatCurrency(b.PaidAmount)}</p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            ${b.Status === "Pending" ? `<button data-confirm-bk="${b.BookingID}" class="bk-confirm-btn px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">Konfirmasi Booking (DFD 3.3)</button>` : ""}
            ${b.Status === "Confirmed" ? `<button data-pickup-bk="${b.BookingID}" class="bk-pickup-btn px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">Serahkan Unit (Pickup)</button>` : ""}
            ${b.Status === "PickedUp" ? `<button data-return-bk="${b.BookingID}" class="bk-return-btn px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold">Proses Pengembalian &amp; Denda</button>` : ""}
            ${b.Status === "Pending" || b.Status === "Confirmed" ? `<button data-cancel-bk="${b.BookingID}" class="bk-cancel-btn ml-auto px-3.5 py-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold">Batalkan</button>` : ""}
          </div>
        </div>
      `
        )
        .join("");

      listBox.querySelectorAll(".bk-confirm-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiRequest(`/api/bookings/${btn.dataset.confirmBk}/confirm`, { method: "POST" });
            showToast(`Booking #${btn.dataset.confirmBk} dikonfirmasi!`, "success");
            renderBookingsTab();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });

      listBox.querySelectorAll(".bk-pickup-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiRequest(`/api/bookings/${btn.dataset.pickupBk}/pickup`, { method: "POST" });
            showToast(`Unit diserahkan untuk Booking #${btn.dataset.pickupBk}.`, "success");
            renderBookingsTab();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });

      listBox.querySelectorAll(".bk-return-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const b = bookings.find((x) => x.BookingID === Number(btn.dataset.returnBk));
          if (b) openReturnModal(b);
        });
      });

      listBox.querySelectorAll(".bk-cancel-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!confirm(`Batalkan Booking #${btn.dataset.cancelBk}?`)) return;
          try {
            await apiRequest(`/api/bookings/${btn.dataset.cancelBk}/cancel?reason=${encodeURIComponent("Dibatalkan oleh Admin")}`, { method: "POST" });
            showToast(`Booking #${btn.dataset.cancelBk} dibatalkan.`, "success");
            renderBookingsTab();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });
    }

    searchIn.addEventListener("input", renderList);
    statusSel.addEventListener("change", renderList);
    renderList();
  }

  function openReturnModal(booking) {
    const now = new Date();
    const body = openModal({
      title: `Pengembalian Mobil — Booking #${booking.BookingID}`,
      size: "max-w-lg",
      bodyHtml: `
        <form id="return-form" class="space-y-4">
          <div class="bg-slate-50 rounded-xl p-3.5 text-xs space-y-1 border border-slate-200">
            <p><strong>Unit:</strong> ${escapeHtml(booking.CarBrand)} ${escapeHtml(booking.CarModel)} (${escapeHtml(booking.CarPlateNumber)})</p>
            <p><strong>Jadwal Selesai Seharusnya:</strong> ${formatDateTime(booking.EndDate)}</p>
            <p><strong>Tarif Harian:</strong> ${formatCurrency(booking.CarPricePerDay)} (Denda keterlambatan: 1.5x/hari)</p>
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Waktu Pengembalian Aktual</label>
            <input id="ret-date" name="ActualReturnDate" type="datetime-local" required value="${toInputDateTime(now)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Biaya Kerusakan Tambahan (Opsional, Rp)</label>
            <input id="ret-damage" name="DamageFee" type="number" min="0" step="10000" value="0" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          </div>
          <label class="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input name="SendToMaintenance" type="checkbox" class="rounded border-slate-300 text-indigo-600" />
            <span>Kirim mobil ke status <strong>Maintenance</strong> setelah dikembalikan</span>
          </label>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Kondisi Pengembalian</label>
            <input name="Notes" type="text" placeholder="Kondisi bodi, BBM, kelengkapan..." class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div id="ret-preview" class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900"></div>
          <div class="flex justify-end gap-2">
            <button type="button" id="ret-cancel" class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold">Batal</button>
            <button type="submit" class="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold">Selesaikan Pengembalian</button>
          </div>
        </form>
      `,
    });

    const dateIn = body.querySelector("#ret-date");
    const dmgIn = body.querySelector("#ret-damage");
    const prevEl = body.querySelector("#ret-preview");

    function updatePreview() {
      const actual = new Date(dateIn.value);
      const schedEnd = new Date(booking.EndDate);
      const dmg = Number(dmgIn.value || 0);
      let lateDays = 0;
      let lateFee = 0;
      if (actual > schedEnd) {
        lateDays = Math.ceil((actual - schedEnd) / 86400000);
        lateFee = lateDays * (booking.CarPricePerDay || 0) * 1.5;
      }
      prevEl.innerHTML = `Estimasi Keterlambatan: <strong>${lateDays} hari</strong> &bull; Denda Telat: <strong>${formatCurrency(lateFee)}</strong> &bull; Total Denda: <strong>${formatCurrency(lateFee + dmg)}</strong>`;
    }

    dateIn.addEventListener("change", updatePreview);
    dmgIn.addEventListener("input", updatePreview);
    updatePreview();

    body.querySelector("#ret-cancel").addEventListener("click", closeModal);
    body.querySelector("#return-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await apiRequest(`/api/bookings/${booking.BookingID}/return`, {
          method: "POST",
          body: JSON.stringify({
            ActualReturnDate: new Date(fd.get("ActualReturnDate")).toISOString(),
            DamageFee: Number(fd.get("DamageFee") || 0),
            SendToMaintenance: Boolean(fd.get("SendToMaintenance")),
            Notes: fd.get("Notes") || null,
          }),
        });
        closeModal();
        showToast(`Pengembalian selesai! Total denda: ${formatCurrency(res.PenaltyAmount)}`, "success");
        renderBookingsTab();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  }

  // ==================== 3. VERIFICATION DOCUMENTS ====================
  async function renderDocumentsTab() {
    const docs = await apiRequest("/api/documents");
    content.innerHTML = `
      <div class="space-y-4">
        <div class="flex gap-2">
          <select id="adm-doc-status" class="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white">
            <option value="">Semua Status</option>
            <option value="Pending">Pending</option>
            <option value="Verified">Verified</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
        <div id="adm-doc-list" class="space-y-3"></div>
      </div>
    `;

    const statusSel = content.querySelector("#adm-doc-status");
    const listBox = content.querySelector("#adm-doc-list");

    function renderList() {
      const st = statusSel.value;
      const filtered = docs.filter((d) => !st || d.Status === st);
      if (!filtered.length) {
        listBox.innerHTML = renderEmptyState("Tidak ada dokumen verifikasi", "Belum ada dokumen pelanggan pada filter ini.");
        return;
      }

      listBox.innerHTML = filtered
        .map(
          (d) => `
        <div class="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-bold text-slate-900">${escapeHtml(d.UserName || `User #${d.UserID}`)}</span>
              <span class="text-xs text-slate-500">(${escapeHtml(d.UserEmail)})</span>
              ${statusBadge(d.Status)}
            </div>
            <p class="text-xs text-slate-700"><strong>${escapeHtml(d.DocumentType)}</strong> &bull; No: <span class="font-mono">${escapeHtml(d.DocumentNumber)}</span> &bull; Diunggah: ${formatDateTime(d.UploadedAt)}</p>
            ${d.Notes ? `<p class="text-xs text-slate-500">Catatan: ${escapeHtml(d.Notes)}</p>` : ""}
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <a href="${escapeHtml(d.DocumentFile)}" target="_blank" class="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">Lihat File</a>
            <button data-doc-ok="${d.DocumentID}" class="doc-verify-btn px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">Verifikasi</button>
            <button data-doc-no="${d.DocumentID}" class="doc-reject-btn px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold">Tolak</button>
          </div>
        </div>
      `
        )
        .join("");

      listBox.querySelectorAll(".doc-verify-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await apiRequest(`/api/documents/${btn.dataset.docOk}/verify`, {
              method: "PATCH",
              body: JSON.stringify({ Status: "Verified", Notes: "Dokumen valid dan disetujui Admin." }),
            });
            showToast("Dokumen berhasil diverifikasi.", "success");
            renderDocumentsTab();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });

      listBox.querySelectorAll(".doc-reject-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const reason = prompt("Alasan penolakan dokumen:", "Foto buram / nomor tidak sesuai") || "Ditolak Admin";
          try {
            await apiRequest(`/api/documents/${btn.dataset.docNo}/verify`, {
              method: "PATCH",
              body: JSON.stringify({ Status: "Rejected", Notes: reason }),
            });
            showToast("Dokumen ditolak.", "warning");
            renderDocumentsTab();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });
    }

    statusSel.addEventListener("change", renderList);
    renderList();
  }

  // ==================== 4. PAYMENTS & REPORTS ====================
  async function renderPaymentsTab() {
    const payments = await apiRequest("/api/payments");
    content.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap gap-2">
          <input id="adm-pay-search" type="text" placeholder="Cari TransactionID, Kuitansi, Pelanggan..." class="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white w-72" />
          <select id="adm-pay-status" class="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white">
            <option value="">Semua Status</option>
            <option value="Pending">Pending</option>
            <option value="Verified">Verified</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
        <div id="adm-pay-table" class="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-xs"></div>
      </div>
    `;

    const searchIn = content.querySelector("#adm-pay-search");
    const statusSel = content.querySelector("#adm-pay-status");
    const tableBox = content.querySelector("#adm-pay-table");

    function renderRows() {
      const q = searchIn.value.trim().toLowerCase();
      const st = statusSel.value;
      const list = payments.filter(
        (p) =>
          (!st || p.Status === st) &&
          (!q || `${p.TransactionID} ${p.ReceiptNumber || ""} ${p.CustomerName || ""} ${p.CarLabel || ""}`.toLowerCase().includes(q))
      );

      if (!list.length) {
        tableBox.innerHTML = `<div class="p-8 text-center text-sm text-slate-500">Tidak ada transaksi pembayaran.</div>`;
        return;
      }

      tableBox.innerHTML = `
        <table class="w-full text-sm text-left">
          <thead class="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th class="px-4 py-3">Transaction / Receipt</th>
              <th class="px-4 py-3">Pelanggan &amp; Mobil</th>
              <th class="px-4 py-3">Tipe &amp; Metode</th>
              <th class="px-4 py-3">Jumlah</th>
              <th class="px-4 py-3">Status</th>
              <th class="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${list
              .map(
                (p) => `
              <tr class="hover:bg-slate-50/70">
                <td class="px-4 py-3">
                  <div class="font-mono text-xs font-bold text-slate-800">${escapeHtml(p.TransactionID)}</div>
                  ${p.ReceiptNumber ? `<div class="font-mono text-[11px] text-emerald-700">${escapeHtml(p.ReceiptNumber)}</div>` : ""}
                </td>
                <td class="px-4 py-3">
                  <div class="font-semibold text-slate-900">${escapeHtml(p.CustomerName || "-")}</div>
                  <div class="text-xs text-slate-500">Booking #${p.BookingID} &bull; ${escapeHtml(p.CarLabel || "-")}</div>
                </td>
                <td class="px-4 py-3 text-xs">
                  <span class="font-semibold">${escapeHtml(p.PaymentType)}</span>
                  <div class="text-slate-500">${escapeHtml(p.PaymentMethod)}</div>
                  ${p.ProofFile ? `<a href="${escapeHtml(p.ProofFile)}" target="_blank" class="text-indigo-600 hover:underline">Lihat Bukti</a>` : `<span class="text-amber-700">Bukti belum diunggah</span>`}
                </td>
                <td class="px-4 py-3 font-bold text-slate-900">${formatCurrency(p.Amount)}</td>
                <td class="px-4 py-3">${statusBadge(p.Status)}</td>
                <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">
                  ${p.Status === "Pending" ? `
                    ${p.ProofFile
                      ? `<button data-pay-ok="${p.PaymentID}" class="pay-ok-btn px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold">Verifikasi</button>`
                      : `<span class="text-[11px] text-amber-700 font-semibold">Menunggu bukti bayar</span>`}
                    <button data-pay-no="${p.PaymentID}" class="pay-no-btn px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold">Tolak</button>
                  ` : ""}
                  ${p.Status === "Verified" ? `<button data-pay-rcp="${p.PaymentID}" class="pay-rcp-btn px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold">Kuitansi</button>` : ""}
                </td>
              </tr>
            `
              )
              .join("")}
          </tbody>
        </table>
      `;

      tableBox.querySelectorAll(".pay-ok-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            const res = await apiRequest(`/api/payments/${btn.dataset.payOk}/verify`, {
              method: "PATCH",
              body: JSON.stringify({ Status: "Verified", Notes: "Pembayaran terverifikasi Admin." }),
            });
            showToast(`Pembayaran diverifikasi! Kuitansi ${res.ReceiptNumber} dibuat.`, "success");
            renderPaymentsTab();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });

      tableBox.querySelectorAll(".pay-no-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const reason = prompt("Alasan penolakan pembayaran:", "Dana belum masuk / bukti tidak sesuai") || "Ditolak";
          try {
            await apiRequest(`/api/payments/${btn.dataset.payNo}/verify`, {
              method: "PATCH",
              body: JSON.stringify({ Status: "Rejected", Notes: reason }),
            });
            showToast("Pembayaran ditolak.", "warning");
            renderPaymentsTab();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });

      tableBox.querySelectorAll(".pay-rcp-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            const rcp = await apiRequest(`/api/payments/${btn.dataset.payRcp}/receipt`);
            renderReceiptModal(rcp);
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });
    }

    searchIn.addEventListener("input", renderRows);
    statusSel.addEventListener("change", renderRows);
    renderRows();
  }

  // ==================== 5. CUSTOMERS CRUD ====================
  async function renderCustomersTab() {
    const customers = await apiRequest("/api/users/customers");
    content.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <input id="adm-cust-search" type="text" placeholder="Cari nama, email, telepon..." class="px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white w-72" />
          <button id="adm-add-cust" class="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-xs transition">+ Tambah Customer</button>
        </div>
        <div id="adm-cust-table" class="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-xs"></div>
      </div>
    `;

    const searchIn = content.querySelector("#adm-cust-search");
    const tableBox = content.querySelector("#adm-cust-table");

    function renderRows() {
      const q = searchIn.value.trim().toLowerCase();
      const list = customers.filter((u) => !q || `${u.Name} ${u.Email} ${u.PhoneNumber} ${u.Address}`.toLowerCase().includes(q));
      if (!list.length) {
        tableBox.innerHTML = `<div class="p-8 text-center text-sm text-slate-500">Tidak ada data pelanggan.</div>`;
        return;
      }

      tableBox.innerHTML = `
        <table class="w-full text-sm text-left">
          <thead class="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th class="px-4 py-3">Nama &amp; Email</th>
              <th class="px-4 py-3">Usia</th>
              <th class="px-4 py-3">Telepon</th>
              <th class="px-4 py-3">Alamat</th>
              <th class="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${list
              .map(
                (u) => `
              <tr class="hover:bg-slate-50/70">
                <td class="px-4 py-3">
                  <div class="font-bold text-slate-900">${escapeHtml(u.Name)}</div>
                  <div class="text-xs text-slate-500">${escapeHtml(u.Email)}</div>
                </td>
                <td class="px-4 py-3">${u.Age || "-"} th</td>
                <td class="px-4 py-3 font-mono text-xs">${escapeHtml(u.PhoneNumber)}</td>
                <td class="px-4 py-3 text-xs text-slate-600 max-w-xs truncate">${escapeHtml(u.Address)}</td>
                <td class="px-4 py-3 text-right whitespace-nowrap space-x-1">
                  <button data-edit-cust="${u.UserID}" class="cust-edit-btn px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold">Edit</button>
                  <button data-del-cust="${u.UserID}" class="cust-del-btn px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold">Hapus</button>
                </td>
              </tr>
            `
              )
              .join("")}
          </tbody>
        </table>
      `;

      tableBox.querySelectorAll(".cust-edit-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const u = customers.find((x) => x.UserID === Number(btn.dataset.editCust));
          if (u) openCustomerModal(u);
        });
      });

      tableBox.querySelectorAll(".cust-del-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!confirm("Hapus data pelanggan ini?")) return;
          try {
            await apiRequest(`/api/users/customers/${btn.dataset.delCust}`, { method: "DELETE" });
            showToast("Pelanggan dihapus.", "success");
            renderCustomersTab();
          } catch (err) {
            showToast(err.message, "error");
          }
        });
      });
    }

    content.querySelector("#adm-add-cust").addEventListener("click", () => openCustomerModal(null));
    searchIn.addEventListener("input", renderRows);
    renderRows();
  }

  function openCustomerModal(customer) {
    const isEdit = Boolean(customer);
    const body = openModal({
      title: isEdit ? `Edit Pelanggan — ${customer.Name}` : "Tambah Pelanggan Baru",
      size: "max-w-lg",
      bodyHtml: `
        <form id="adm-cust-form" class="space-y-4">
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap *</label><input name="Name" required value="${escapeHtml(customer?.Name || "")}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" /></div>
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">Email *</label><input name="Email" type="email" required value="${escapeHtml(customer?.Email || "")}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" /></div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label class="block text-xs font-semibold text-slate-700 mb-1">Usia *</label><input name="Age" type="number" required min="17" max="100" value="${customer?.Age || 25}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" /></div>
            <div><label class="block text-xs font-semibold text-slate-700 mb-1">Nomor Telepon (Angka saja) *</label><input id="adm-cust-phone" name="PhoneNumber" type="tel" inputmode="numeric" required minlength="8" maxlength="16" pattern="^\\+?[0-9]{8,15}$" value="${escapeHtml(customer?.PhoneNumber || "")}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" /></div>
          </div>
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">Alamat *</label><textarea name="Address" rows="2" required class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">${escapeHtml(customer?.Address || "")}</textarea></div>
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">${isEdit ? "Password Baru (opsional)" : "Password *"}</label><input name="Password" type="password" ${isEdit ? "" : "required"} minlength="6" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" /></div>
          <div class="flex justify-end gap-2">
            <button type="button" id="cust-cancel" class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold">Batal</button>
            <button type="submit" class="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold">${isEdit ? "Simpan" : "Tambah"}</button>
          </div>
        </form>
      `,
    });

    attachPhoneSanitizer(body.querySelector("#adm-cust-phone"));
    body.querySelector("#cust-cancel").addEventListener("click", closeModal);
    body.querySelector("#adm-cust-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        Name: fd.get("Name"),
        Email: fd.get("Email"),
        Age: Number(fd.get("Age")),
        PhoneNumber: fd.get("PhoneNumber"),
        Address: fd.get("Address"),
      };
      if (fd.get("Password")) payload.Password = fd.get("Password");
      try {
        if (isEdit) {
          await apiRequest(`/api/users/customers/${customer.UserID}`, { method: "PUT", body: JSON.stringify(payload) });
          showToast("Data pelanggan diperbarui.", "success");
        } else {
          await apiRequest("/api/users/customers", { method: "POST", body: JSON.stringify(payload) });
          showToast("Pelanggan baru ditambahkan.", "success");
        }
        closeModal();
        renderCustomersTab();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  }

  updateTabStyles();
  await renderActiveTab();
}
