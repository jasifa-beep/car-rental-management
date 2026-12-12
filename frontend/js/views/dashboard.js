import { apiRequest } from "../api.js";
import { escapeHtml, formatCurrency, formatDateTime, renderEmptyState, statusBadge } from "../ui.js";

export async function renderDashboardView(container, { onNavigateAdminTab }) {
  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl font-extrabold text-slate-900">Dashboard Operasional &amp; Monitoring</h1>
          <p class="text-sm text-slate-500">Ringkasan status armada, transaksi aktif, antrean verifikasi, dan laporan pendapatan.</p>
        </div>
        <button id="dash-refresh" class="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 transition">
          Muat Ulang Data
        </button>
      </div>

      <div id="dash-content">
        <div class="py-16 flex justify-center"><div class="animate-spin rounded-full h-9 w-9 border-4 border-indigo-600 border-t-transparent"></div></div>
      </div>
    </div>
  `;

  const content = container.querySelector("#dash-content");
  container.querySelector("#dash-refresh").addEventListener("click", loadDashboard);

  async function loadDashboard() {
    try {
      const [summary, bookings, cars] = await Promise.all([
        apiRequest("/api/dashboard/summary"),
        apiRequest("/api/bookings"),
        apiRequest("/api/cars"),
      ]);

      const activeCount = summary.bookings.Pending + summary.bookings.Confirmed + summary.bookings.PickedUp;
      const netRevenue = summary.revenue.total - summary.revenue.maintenance_cost;

      content.innerHTML = `
        <div class="space-y-6">
          <!-- KPI Grid -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <p class="text-xs font-semibold uppercase tracking-wider text-slate-400">Total Armada</p>
              <p class="text-3xl font-extrabold text-slate-900 mt-1">${summary.fleet.total}</p>
              <div class="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                <span class="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">${summary.fleet.Available} Available</span>
                <span class="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700">${summary.fleet.Booked} Booked</span>
                <span class="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700">${summary.fleet.Rented} Rented</span>
                <span class="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700">${summary.fleet.Maintenance} Maint.</span>
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <p class="text-xs font-semibold uppercase tracking-wider text-slate-400">Transaksi Aktif</p>
              <p class="text-3xl font-extrabold text-indigo-600 mt-1">${activeCount}</p>
              <div class="mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                <span class="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700">${summary.bookings.Pending} Pending</span>
                <span class="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700">${summary.bookings.Confirmed} Confirmed</span>
                <span class="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700">${summary.bookings.PickedUp} PickedUp</span>
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <p class="text-xs font-semibold uppercase tracking-wider text-slate-400">Perlu Verifikasi Admin</p>
              <p class="text-3xl font-extrabold text-amber-600 mt-1">${summary.pending_documents + summary.pending_payments}</p>
              <div class="mt-3 flex flex-wrap gap-2 text-xs">
                <button data-goto-tab="documents" class="dash-goto font-semibold text-indigo-600 hover:underline">${summary.pending_documents} Dokumen</button>
                <span class="text-slate-300">|</span>
                <button data-goto-tab="payments" class="dash-goto font-semibold text-indigo-600 hover:underline">${summary.pending_payments} Pembayaran</button>
              </div>
            </div>

            <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <p class="text-xs font-semibold uppercase tracking-wider text-slate-400">Pendapatan Terverifikasi</p>
              <p class="text-2xl font-extrabold text-emerald-600 mt-1">${formatCurrency(summary.revenue.total)}</p>
              <p class="text-[11px] text-slate-500 mt-2">
                Sewa: ${formatCurrency(summary.revenue.rental)} &bull; Denda: ${formatCurrency(summary.revenue.penalty)}<br/>
                Biaya Perawatan: ${formatCurrency(summary.revenue.maintenance_cost)} &bull; Bersih: <strong>${formatCurrency(netRevenue)}</strong>
              </p>
            </div>
          </div>

          <!-- Monitoring Panels -->
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <!-- Recent / Searchable Bookings -->
            <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 class="text-base font-bold text-slate-900">Monitoring Transaksi Booking</h2>
                <div class="flex gap-2">
                  <input id="dash-booking-search" type="text" placeholder="Cari pelanggan / mobil..." class="px-3 py-1.5 rounded-xl border border-slate-300 text-xs outline-none focus:ring-2 focus:ring-indigo-500" />
                  <select id="dash-booking-status" class="px-3 py-1.5 rounded-xl border border-slate-300 text-xs outline-none">
                    <option value="">Semua Status</option>
                    <option value="Pending">Pending</option>
                    <option value="Confirmed">Confirmed</option>
                    <option value="PickedUp">PickedUp</option>
                    <option value="Returned">Returned</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
              </div>
              <div id="dash-bookings-table" class="overflow-x-auto"></div>
            </div>

            <!-- Fleet Health Quick View -->
            <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div class="flex items-center justify-between">
                <h2 class="text-base font-bold text-slate-900">Status Armada Saat Ini</h2>
                <button data-goto-tab="cars" class="dash-goto text-xs font-semibold text-indigo-600 hover:underline">Kelola &rarr;</button>
              </div>
              <div class="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                ${cars
                  .map(
                    (c) => `
                  <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                    <div class="min-w-0">
                      <p class="font-bold text-slate-800 truncate">${escapeHtml(c.Brand)} ${escapeHtml(c.Model)}</p>
                      <p class="text-slate-500 font-mono">${escapeHtml(c.PlateNumber)} &bull; ${formatCurrency(c.PricePerDay)}/hr</p>
                    </div>
                    ${statusBadge(c.Status)}
                  </div>
                `
                  )
                  .join("")}
              </div>
            </div>
          </div>
        </div>
      `;

      content.querySelectorAll(".dash-goto").forEach((btn) => {
        btn.addEventListener("click", () => onNavigateAdminTab(btn.dataset.gotoTab));
      });

      const tableBox = content.querySelector("#dash-bookings-table");
      const searchInput = content.querySelector("#dash-booking-search");
      const statusSel = content.querySelector("#dash-booking-status");

      function renderBookingsRows() {
        const q = searchInput.value.trim().toLowerCase();
        const st = statusSel.value;
        const filtered = bookings.filter((b) => {
          const matchesStatus = !st || b.Status === st;
          const hay = `${b.BookingID} ${b.UserName || ""} ${b.CarBrand || ""} ${b.CarModel || ""} ${b.CarPlateNumber || ""}`.toLowerCase();
          return matchesStatus && (!q || hay.includes(q));
        });

        if (!filtered.length) {
          tableBox.innerHTML = `<p class="text-xs text-slate-500 py-6 text-center">Tidak ada transaksi yang cocok dengan filter.</p>`;
          return;
        }

        tableBox.innerHTML = `
          <table class="w-full text-xs text-left">
            <thead class="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
              <tr>
                <th class="px-3 py-2.5">ID</th>
                <th class="px-3 py-2.5">Pelanggan</th>
                <th class="px-3 py-2.5">Mobil</th>
                <th class="px-3 py-2.5">Jadwal</th>
                <th class="px-3 py-2.5">Total</th>
                <th class="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${filtered
                .slice(0, 10)
                .map(
                  (b) => `
                <tr class="hover:bg-slate-50">
                  <td class="px-3 py-2.5 font-mono font-bold">#${b.BookingID}</td>
                  <td class="px-3 py-2.5 font-medium text-slate-800">${escapeHtml(b.UserName)}</td>
                  <td class="px-3 py-2.5">${escapeHtml(b.CarBrand)} ${escapeHtml(b.CarModel)}</td>
                  <td class="px-3 py-2.5 text-slate-500">${formatDateTime(b.StartDate)}</td>
                  <td class="px-3 py-2.5 font-semibold">${formatCurrency(b.TotalPrice + (b.PenaltyAmount || 0))}</td>
                  <td class="px-3 py-2.5">${statusBadge(b.Status)}</td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
          <div class="pt-3 text-right">
            <button id="dash-all-bookings" class="text-xs font-semibold text-indigo-600 hover:underline">Buka Manajemen Booking Lengkap &rarr;</button>
          </div>
        `;
        tableBox.querySelector("#dash-all-bookings")?.addEventListener("click", () => onNavigateAdminTab("bookings"));
      }

      searchInput.addEventListener("input", renderBookingsRows);
      statusSel.addEventListener("change", renderBookingsRows);
      renderBookingsRows();
    } catch (err) {
      content.innerHTML = renderEmptyState("Gagal memuat dashboard", err.message);
    }
  }

  await loadDashboard();
}
