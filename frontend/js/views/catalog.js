import { apiRequest } from "../api.js";
import {
  closeModal,
  escapeHtml,
  formatCurrency,
  formatDate,
  formatDateTime,
  openModal,
  renderEmptyState,
  renderLoadingCards,
  renderPaymentGuideHtml,
  showToast,
  statusBadge,
  toInputDateTime,
  wireCopyButtons,
} from "../ui.js";
import { carImgHtml, wireCarImages } from "../carImage.js";
import { renderAdminCatalogView } from "./catalog-admin.js";

function findFirstAvailableSlot(schedules, baseStart, durationDays = 2) {
  let candidateStart = new Date(baseStart.getTime());
  const durationMs = durationDays * 86400000;
  const sorted = [...(schedules || [])].sort((a, b) => new Date(a.StartDate) - new Date(b.StartDate));

  for (const s of sorted) {
    const sStart = new Date(s.StartDate);
    const sEnd = new Date(s.EndDate);
    const candidateEnd = new Date(candidateStart.getTime() + durationMs);
    if (sStart < candidateEnd && sEnd > candidateStart) {
      candidateStart = new Date(sEnd.getTime() + 3600000); // +1 hour after busy slot ends
    }
  }
  return {
    start: candidateStart,
    end: new Date(candidateStart.getTime() + durationMs),
  };
}

function bindMinDatePair(startEl, endEl) {
  if (!startEl || !endEl) return;
  const sync = () => {
    const nowStr = toInputDateTime(new Date());
    startEl.min = nowStr;
    if (startEl.value) {
      endEl.min = startEl.value;
      if (endEl.value && new Date(endEl.value) <= new Date(startEl.value)) {
        const next = new Date(new Date(startEl.value).getTime() + 86400000);
        endEl.value = toInputDateTime(next);
      }
    } else {
      endEl.min = nowStr;
    }
  };
  startEl.addEventListener("change", sync);
  startEl.addEventListener("focus", sync);
  sync();
}

export async function renderCatalogView(container, { user, onRequireLogin, onNavigate }) {
  if (user?.RoleID === 1) return renderAdminCatalogView(container);
  const now = new Date();
  const minNowStr = toInputDateTime(now);
  const tomorrow = new Date(now.getTime() + 86400000);
  const threeDays = new Date(now.getTime() + 3 * 86400000);

  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <!-- Hero + Availability Search Bar -->
      <section class="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-lg">
        <div class="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div class="max-w-2xl">
            <span class="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-indigo-500/20 text-indigo-200 border border-indigo-400/30 mb-3">
              Pencarian &amp; Cek Ketersediaan Real-Time
            </span>
            <h1 class="text-2xl sm:text-4xl font-extrabold tracking-tight">Temukan Mobil Terbaik untuk Perjalanan Anda</h1>
            <p class="text-slate-300 text-sm sm:text-base mt-2">
              Filter armada berdasarkan kategori, transmisi, atau rentang tanggal sewa mulai dari hari ini ke depan agar bebas bentrok jadwal.
            </p>
          </div>
          ${user && user.RoleID === 2 ? `
            <button id="go-my-bookings" class="shrink-0 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-sm font-semibold transition">
              Lihat Booking Saya &rarr;
            </button>
          ` : ""}
        </div>

        <form id="catalog-filter-form" class="mt-6 bg-white rounded-2xl p-4 sm:p-5 shadow-lg text-slate-800 space-y-4">
          <div class="flex flex-col sm:flex-row gap-3">
            <div class="relative flex-1">
              <svg class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"/></svg>
              <input name="search" type="text" placeholder="Cari merk, model, atau plat nomor (mis. Toyota, HR-V, B 1421)" class="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 pl-10" />
            </div>
            <button type="submit" class="h-10 px-7 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl transition shrink-0">Cari</button>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label class="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Kategori</label>
              <select name="category" class="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500">
                <option value="">Semua Kategori</option>
                <option value="MPV">MPV</option>
                <option value="SUV">SUV</option>
                <option value="Sedan">Sedan</option>
                <option value="Hatchback">Hatchback</option>
                <option value="Electric">Electric</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Status Armada</label>
              <select name="status" class="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500">
                <option value="">Semua Status</option>
                <option value="Available">Available</option>
                <option value="Booked">Booked</option>
                <option value="Rented">Rented</option>
                <option value="Maintenance">Maintenance</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Mulai Sewa</label>
              <input id="flt-start" name="start_date" type="datetime-local" min="${minNowStr}" class="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500" />
            </div>
            <div>
              <label class="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Selesai Sewa</label>
              <input id="flt-end" name="end_date" type="datetime-local" min="${minNowStr}" class="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500" />
            </div>
          </div>
          <p class="text-[11px] text-slate-500">Isi tanggal mulai &amp; selesai untuk hanya menampilkan mobil yang jadwalnya kosong pada rentang tersebut.</p>
        </form>
      </section>

      <!-- Results Header -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-lg font-bold text-slate-900">Daftar Armada Mobil</h2>
          <p id="catalog-count" class="text-xs text-slate-500">Memuat daftar mobil...</p>
        </div>
        <button id="reset-filter-btn" class="text-xs font-semibold text-indigo-600 hover:text-indigo-700 hidden">Reset Filter</button>
      </div>

      <!-- Grid -->
      <div id="cars-grid">${renderLoadingCards(6)}</div>
    </div>
  `;

  if (user && user.RoleID === 2) {
    container.querySelector("#go-my-bookings")?.addEventListener("click", () => onNavigate("my-bookings"));
  }

  const form = container.querySelector("#catalog-filter-form");
  const fltStart = container.querySelector("#flt-start");
  const fltEnd = container.querySelector("#flt-end");
  bindMinDatePair(fltStart, fltEnd);

  const grid = container.querySelector("#cars-grid");
  const countEl = container.querySelector("#catalog-count");
  const resetBtn = container.querySelector("#reset-filter-btn");

  async function loadCars() {
    const fd = new FormData(form);
    const sVal = String(fd.get("start_date") || "").trim();
    const eVal = String(fd.get("end_date") || "").trim();

    if (Boolean(sVal) !== Boolean(eVal)) {
      showToast("Isi kedua tanggal (Mulai & Selesai) untuk memfilter ketersediaan jadwal.", "warning");
      return;
    }
    if (sVal && eVal) {
      const sDate = new Date(sVal);
      const eDate = new Date(eVal);
      if (sDate < new Date(Date.now() - 120000)) {
        showToast("Tanggal mulai sewa tidak boleh di masa lalu (sebelum waktu saat ini).", "error");
        return;
      }
      if (eDate <= sDate) {
        showToast("Tanggal selesai sewa harus lebih besar dari tanggal mulai.", "error");
        return;
      }
    }

    grid.innerHTML = renderLoadingCards(6);
    const params = new URLSearchParams();
    let hasFilter = false;
    for (const [k, v] of fd.entries()) {
      const val = String(v).trim();
      if (val) {
        if (k === "start_date" || k === "end_date") {
          params.set(k, new Date(val).toISOString());
        } else {
          params.set(k, val);
        }
        hasFilter = true;
      }
    }
    resetBtn.classList.toggle("hidden", !hasFilter);

    try {
      const cars = await apiRequest(`/api/cars?${params.toString()}`);
      countEl.textContent = `${cars.length} armada ditemukan`;
      if (!cars.length) {
        grid.innerHTML = renderEmptyState(
          "Tidak ada mobil yang cocok",
          "Coba ubah kata kunci pencarian, kategori, atau pilih rentang tanggal sewa yang berbeda.",
          `<button id="empty-reset" class="px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-xl">Tampilkan Semua Armada</button>`
        );
        grid.querySelector("#empty-reset")?.addEventListener("click", () => {
          form.reset();
          loadCars();
        });
        return;
      }

      grid.innerHTML = `<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">${cars
        .map((car) => {
          const scheds = car.ActiveSchedules || [];
          const scheduleInfo =
            car.Status === "Maintenance"
              ? `<span class="text-rose-600 font-medium">Sedang dalam perawatan (tidak tersedia)</span>`
              : scheds.length
              ? `<span class="text-amber-700 font-medium">Jadwal terisi: ${scheds
                  .slice(0, 2)
                  .map((s) => `${formatDate(s.StartDate)}–${formatDate(s.EndDate)}`)
                  .join(", ")}${scheds.length > 2 ? ` (+${scheds.length - 2})` : ""}</span>`
              : `<span class="text-emerald-700 font-medium">Jadwal kosong — bebas dipesan</span>`;

          return `
          <article class="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs hover:shadow-md transition flex flex-col">
            <div class="relative h-48 bg-slate-100 overflow-hidden">
              ${carImgHtml(car)}
              <div class="absolute top-3 left-3">${statusBadge(car.Status)}</div>
              <span class="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-slate-900/75 text-white text-xs font-semibold backdrop-blur">${escapeHtml(car.Category)}</span>
            </div>
            <div class="p-5 flex-1 flex flex-col justify-between gap-4">
              <div>
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <h3 class="text-lg font-bold text-slate-900">${escapeHtml(car.Brand)} ${escapeHtml(car.Model)}</h3>
                    <p class="text-xs text-slate-500">${car.Year} &bull; <span class="font-mono">${escapeHtml(car.PlateNumber)}</span></p>
                  </div>
                  <div class="text-right shrink-0">
                    <p class="text-base font-extrabold text-indigo-600">${formatCurrency(car.PricePerDay)}</p>
                    <p class="text-[11px] text-slate-400">per hari</p>
                  </div>
                </div>
                <div class="mt-3 flex flex-wrap gap-2 text-xs text-slate-600">
                  <span class="px-2.5 py-1 rounded-lg bg-slate-100">${escapeHtml(car.Transmission)}</span>
                  <span class="px-2.5 py-1 rounded-lg bg-slate-100">${car.Seats} Kursi</span>
                  <span class="px-2.5 py-1 rounded-lg bg-slate-100">${escapeHtml(car.FuelType)}</span>
                </div>
                <div class="mt-3 px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 text-[11px]">
                  ${scheduleInfo}
                </div>
              </div>
              <div class="flex gap-2 pt-2 border-t border-slate-100">
                <button data-detail-id="${car.CarID}" class="car-detail-btn flex-1 px-3 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-sm font-semibold text-slate-700 transition">
                  Detail &amp; Jadwal
                </button>
                <button data-book-id="${car.CarID}" ${car.Status === "Maintenance" ? "disabled" : ""} class="car-book-btn flex-1 px-3 py-2.5 rounded-xl text-sm font-semibold transition ${
                  car.Status === "Maintenance"
                    ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                    : "bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs"
                }">
                  ${car.Status === "Maintenance" ? "Maintenance" : "Pesan Mobil"}
                </button>
              </div>
            </div>
          </article>
        `;
        })
        .join("")}</div>`;

      wireCarImages(grid);

      grid.querySelectorAll(".car-detail-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const car = cars.find((c) => c.CarID === Number(btn.dataset.detailId));
          if (car) {
            const slot = findFirstAvailableSlot(car.ActiveSchedules, tomorrow, 2);
            openCarDetailModal(car, slot.start, slot.end);
          }
        });
      });

      grid.querySelectorAll(".car-book-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const car = cars.find((c) => c.CarID === Number(btn.dataset.bookId));
          if (car) {
            const slot = findFirstAvailableSlot(car.ActiveSchedules, tomorrow, 2);
            startBookingFlow(car, slot.start, slot.end);
          }
        });
      });
    } catch (err) {
      grid.innerHTML = renderEmptyState("Gagal memuat armada", err.message);
    }
  }

  async function openCarDetailModal(car, defaultStart, defaultEnd) {
    const minStr = toInputDateTime(new Date());
    const body = openModal({
      title: `${car.Brand} ${car.Model} (${car.Year})`,
      bodyHtml: `
        <div class="space-y-5">
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div class="h-44 rounded-xl bg-slate-100 overflow-hidden">${carImgHtml(car)}</div>
            <div class="space-y-2 text-sm">
              <div class="flex items-center justify-between">${statusBadge(car.Status)}<span class="font-mono text-xs px-2 py-1 bg-slate-100 rounded-md">${escapeHtml(car.PlateNumber)}</span></div>
              <p class="text-2xl font-extrabold text-indigo-600 pt-1">${formatCurrency(car.PricePerDay)} <span class="text-xs font-normal text-slate-500">/ hari</span></p>
              <ul class="text-xs text-slate-600 space-y-1 pt-1">
                <li><strong>Kategori:</strong> ${escapeHtml(car.Category)}</li>
                <li><strong>Transmisi:</strong> ${escapeHtml(car.Transmission)}</li>
                <li><strong>Kapasitas:</strong> ${car.Seats} Penumpang</li>
                <li><strong>Bahan Bakar:</strong> ${escapeHtml(car.FuelType)}</li>
              </ul>
            </div>
          </div>

          <div class="bg-slate-50 rounded-xl p-4 border border-slate-200">
            <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Jadwal Pemesanan Aktif (Hindari Bentrok)</h4>
            <div id="modal-schedule-list" class="text-xs text-slate-600">Memuat jadwal...</div>
          </div>

          <div class="bg-indigo-50/60 rounded-xl p-4 border border-indigo-100 space-y-3">
            <h4 class="text-xs font-bold uppercase tracking-wider text-indigo-700">Cek Ketersediaan &amp; Estimasi Biaya</h4>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Mulai</label>
                <input id="chk-start" type="datetime-local" min="${minStr}" value="${toInputDateTime(defaultStart)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Selesai</label>
                <input id="chk-end" type="datetime-local" min="${minStr}" value="${toInputDateTime(defaultEnd)}" class="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white" />
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <button id="chk-avail-btn" type="button" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition">Cek Ketersediaan</button>
              <button id="modal-go-book" type="button" ${car.Status === "Maintenance" ? "disabled" : ""} class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold transition">Lanjut Pesan Mobil &rarr;</button>
            </div>
            <div id="chk-avail-result" class="text-xs"></div>
          </div>
        </div>
      `,
    });

    wireCarImages(body);
    const chkStart = body.querySelector("#chk-start");
    const chkEnd = body.querySelector("#chk-end");
    bindMinDatePair(chkStart, chkEnd);

    try {
      const sched = await apiRequest(`/api/cars/${car.CarID}/schedule`);
      const schedEl = body.querySelector("#modal-schedule-list");
      if (!sched.length) {
        schedEl.innerHTML = `<span class="text-emerald-700 font-medium">Tidak ada jadwal aktif. Mobil bebas dipesan mulai hari ini.</span>`;
      } else {
        schedEl.innerHTML = `<ul class="space-y-1.5">${sched
          .map(
            (s) => `<li class="flex items-center justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-200">
              <span>Booking #${s.BookingID}: <strong>${formatDateTime(s.StartDate)}</strong> s/d <strong>${formatDateTime(s.EndDate)}</strong></span>
              ${statusBadge(s.Status)}
            </li>`
          )
          .join("")}</ul>`;
      }
    } catch {
      body.querySelector("#modal-schedule-list").textContent = "Gagal memuat jadwal.";
    }

    body.querySelector("#chk-avail-btn").addEventListener("click", async () => {
      const sVal = chkStart.value;
      const eVal = chkEnd.value;
      const out = body.querySelector("#chk-avail-result");
      if (!sVal || !eVal) {
        out.innerHTML = `<span class="text-rose-600 font-medium">Pilih tanggal mulai dan selesai terlebih dahulu.</span>`;
        return;
      }
      if (new Date(sVal) < new Date(Date.now() - 120000)) {
        out.innerHTML = `<div class="p-2.5 rounded-lg bg-rose-100 text-rose-800 font-medium">Tanggal mulai sewa tidak boleh di masa lalu (sebelum waktu saat ini).</div>`;
        return;
      }
      try {
        const res = await apiRequest(
          `/api/cars/${car.CarID}/availability?start_date=${encodeURIComponent(new Date(sVal).toISOString())}&end_date=${encodeURIComponent(new Date(eVal).toISOString())}`
        );
        if (res.available) {
          out.innerHTML = `<div class="p-2.5 rounded-lg bg-emerald-100 text-emerald-800 font-medium">Tersedia! Durasi: <strong>${res.duration_days} hari</strong> &bull; Estimasi Total: <strong>${formatCurrency(res.estimated_total)}</strong></div>`;
        } else {
          out.innerHTML = `<div class="p-2.5 rounded-lg bg-rose-100 text-rose-800 font-medium">${escapeHtml(res.reason)}</div>`;
        }
      } catch (err) {
        out.innerHTML = `<div class="p-2.5 rounded-lg bg-rose-100 text-rose-800 font-medium">${escapeHtml(err.message)}</div>`;
      }
    });

    body.querySelector("#modal-go-book").addEventListener("click", () => {
      const sVal = chkStart.value;
      const eVal = chkEnd.value;
      closeModal();
      startBookingFlow(car, sVal ? new Date(sVal) : defaultStart, eVal ? new Date(eVal) : defaultEnd);
    });
  }

  async function startBookingFlow(car, defaultStart, defaultEnd) {
    if (!user) {
      showToast("Silakan login atau daftar terlebih dahulu untuk memesan mobil.", "info");
      onRequireLogin();
      return;
    }
    if (user.RoleID === 1) {
      showToast("Akun Admin tidak digunakan untuk membuat pesanan customer. Gunakan akun Customer.", "warning");
      return;
    }

    let existingDocs = [];
    let sched = car.ActiveSchedules || [];
    try {
      const [docsRes, schedRes] = await Promise.all([
        apiRequest("/api/documents"),
        apiRequest(`/api/cars/${car.CarID}/schedule`),
      ]);
      existingDocs = docsRes;
      sched = schedRes;
    } catch {
      existingDocs = [];
    }

    const hasUsableDoc = existingDocs.some((d) => d.Status === "Verified" || d.Status === "Pending");
    const minStr = toInputDateTime(new Date());

    const body = openModal({
      title: `Pemesanan Mobil — ${car.Brand} ${car.Model}`,
      size: "max-w-2xl",
      bodyHtml: `
        <form id="booking-wizard-form" class="space-y-5">
          <!-- Step Indicator -->
          <div class="grid grid-cols-3 gap-2 text-center text-xs font-semibold">
            <div class="p-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200">1. Jadwal &amp; Biaya</div>
            <div class="p-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200">2. Dokumen Verifikasi</div>
            <div class="p-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200">3. Cara Pembayaran</div>
          </div>

          <!-- 1. Dates -->
          <div class="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3">
            <div class="flex items-center justify-between text-sm">
              <span class="font-bold text-slate-800">${escapeHtml(car.Brand)} ${escapeHtml(car.Model)} (${escapeHtml(car.PlateNumber)})</span>
              <span class="font-bold text-indigo-600">${formatCurrency(car.PricePerDay)} / hari</span>
            </div>
            ${sched.length ? `
              <div class="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                <strong>Jadwal sudah terisi (tidak bisa dibooking):</strong>
                ${sched.map((s) => `<span class="inline-block ml-1 px-2 py-0.5 bg-white rounded border border-amber-200">${formatDateTime(s.StartDate)} – ${formatDateTime(s.EndDate)}</span>`).join("")}
              </div>
            ` : ""}
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Mulai *</label>
                <input id="wiz-start" name="StartDate" type="datetime-local" min="${minStr}" required value="${toInputDateTime(defaultStart)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Tanggal Selesai *</label>
                <input id="wiz-end" name="EndDate" type="datetime-local" min="${minStr}" required value="${toInputDateTime(defaultEnd)}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
              </div>
            </div>
            <div id="wiz-price-preview" class="text-xs font-medium text-slate-700 bg-white rounded-lg p-3 border border-slate-200">
              Menghitung ketersediaan &amp; total harga...
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Tambahan (Opsional)</label>
              <input name="Notes" type="text" placeholder="Contoh: Pengambilan pagi hari, butuh GPS..." class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
            </div>
          </div>

          <!-- 2. Verification Document -->
          <div class="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3">
            <div class="flex items-center justify-between">
              <h4 class="text-sm font-bold text-slate-800">Dokumen Verifikasi (KTP / SIM A)</h4>
              ${hasUsableDoc ? `<span class="text-xs font-semibold text-emerald-700">Dokumen sudah ada (${existingDocs.length})</span>` : ""}
            </div>
            ${hasUsableDoc ? `
              <label class="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input id="wiz-use-existing-doc" type="checkbox" checked class="rounded border-slate-300 text-indigo-600" />
                <span>Gunakan dokumen yang sudah diunggah (${escapeHtml(existingDocs[0].DocumentType)} - ${escapeHtml(existingDocs[0].DocumentNumber)} [${escapeHtml(existingDocs[0].Status)}])</span>
              </label>
            ` : ""}
            <div id="wiz-upload-doc-fields" class="${hasUsableDoc ? "hidden" : ""} grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Jenis Dokumen *</label>
                <select id="wiz-doc-type" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                  <option value="SIM A">SIM A</option>
                  <option value="KTP">KTP</option>
                  <option value="Passport">Passport</option>
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Nomor Dokumen *</label>
                <input id="wiz-doc-number" type="text" placeholder="Nomor KTP / SIM" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">File Dokumen *</label>
                <input id="wiz-doc-file" type="file" accept=".png,.jpg,.jpeg,.webp,.pdf,.svg" class="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-semibold" />
              </div>
            </div>
          </div>

          <!-- 3. Payment Instructions + Input -->
          <div class="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <label class="flex items-center gap-2 text-sm font-bold text-slate-800">
                <input id="wiz-pay-now" type="checkbox" class="rounded border-slate-300 text-indigo-600" />
                <span>Bayar sekarang (opsional)</span>
              </label>
              <span class="text-[11px] text-slate-500">Jika tidak dicentang, mobil ditahan (hold) dan Anda bisa unggah bukti bayar nanti dari Portal Saya &rarr; Transaksi Booking sebelum batas waktu. Lewat batas waktu, booking dibatalkan otomatis.</span>
            </div>
            <div id="wiz-pay-fields" class="space-y-3 hidden">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Metode Pembayaran</label>
                  <select id="wiz-pay-method" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                    <option value="Virtual Account BCA">Virtual Account BCA</option>
                    <option value="Bank Transfer Mandiri">Bank Transfer Mandiri</option>
                    <option value="QRIS">QRIS</option>
                    <option value="Credit Card">Credit Card</option>
                    <option value="Cash at Counter">Cash at Counter</option>
                  </select>
                </div>
                <div>
                  <label class="block text-xs font-semibold text-slate-700 mb-1">Unggah Bukti Bayar *</label>
                  <input id="wiz-pay-proof" type="file" accept=".png,.jpg,.jpeg,.webp,.pdf" class="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-semibold" />
                </div>
              </div>
              <div id="wiz-pay-guide"></div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Catatan Pembayaran (Opsional)</label>
                <input id="wiz-pay-notes" type="text" placeholder="Contoh: Transfer a.n Budi jam 13:00" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
              </div>
            </div>
          </div>

          <div id="wiz-error" class="hidden rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700"></div>

          <div class="flex justify-end gap-3">
            <button type="button" id="wiz-cancel" class="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Batal</button>
            <button type="submit" id="wiz-submit" class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-xs transition">Kirim Pemesanan</button>
          </div>
        </form>
      `,
    });

    const startInput = body.querySelector("#wiz-start");
    const endInput = body.querySelector("#wiz-end");
    bindMinDatePair(startInput, endInput);

    const previewEl = body.querySelector("#wiz-price-preview");
    const useExistingChk = body.querySelector("#wiz-use-existing-doc");
    const uploadDocFields = body.querySelector("#wiz-upload-doc-fields");
    const payNowChk = body.querySelector("#wiz-pay-now");
    const payFields = body.querySelector("#wiz-pay-fields");
    const payMethodSel = body.querySelector("#wiz-pay-method");
    const payGuideBox = body.querySelector("#wiz-pay-guide");
    const errBox = body.querySelector("#wiz-error");
    const submitBtn = body.querySelector("#wiz-submit");

    let latestAvailability = null;
    let currentEstimate = car.PricePerDay * 2;

    function updatePayGuide() {
      payGuideBox.innerHTML = renderPaymentGuideHtml(payMethodSel.value, currentEstimate);
      wireCopyButtons(payGuideBox);
    }

    async function refreshAvailability() {
      if (!startInput.value || !endInput.value) return;
      if (new Date(startInput.value) < new Date(Date.now() - 120000)) {
        latestAvailability = {
          available: false,
          reason: "Tanggal mulai sewa tidak boleh di masa lalu (sebelum waktu saat ini).",
        };
        previewEl.innerHTML = `<span class="text-rose-600 font-semibold">${escapeHtml(latestAvailability.reason)}</span>`;
        return;
      }
      try {
        const res = await apiRequest(
          `/api/cars/${car.CarID}/availability?start_date=${encodeURIComponent(new Date(startInput.value).toISOString())}&end_date=${encodeURIComponent(new Date(endInput.value).toISOString())}`
        );
        latestAvailability = res;
        currentEstimate = res.estimated_total || currentEstimate;
        updatePayGuide();
        if (res.available) {
          previewEl.innerHTML = `<span class="text-emerald-700 font-semibold">Jadwal Tersedia</span> &bull; Durasi: <strong>${res.duration_days} hari</strong> &bull; Total Biaya Sewa: <strong class="text-indigo-700">${formatCurrency(res.estimated_total)}</strong>`;
        } else {
          previewEl.innerHTML = `<span class="text-rose-600 font-semibold">${escapeHtml(res.reason)}</span>`;
        }
      } catch (err) {
        latestAvailability = { available: false, reason: err.message };
        previewEl.innerHTML = `<span class="text-rose-600 font-semibold">${escapeHtml(err.message)}</span>`;
      }
    }

    startInput.addEventListener("change", refreshAvailability);
    endInput.addEventListener("change", refreshAvailability);
    payMethodSel.addEventListener("change", updatePayGuide);
    updatePayGuide();
    refreshAvailability();

    useExistingChk?.addEventListener("change", () => {
      uploadDocFields.classList.toggle("hidden", useExistingChk.checked);
    });
    const payProofInput = body.querySelector("#wiz-pay-proof");
    payNowChk.addEventListener("change", () => {
      payFields.classList.toggle("hidden", !payNowChk.checked);
      payProofInput.required = payNowChk.checked;
    });
    body.querySelector("#wiz-cancel").addEventListener("click", closeModal);

    let booking = null; // terisi setelah booking tersimpan, agar percobaan ulang tidak membuat booking ganda
    let docUploaded = false;

    body.querySelector("#booking-wizard-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      errBox.classList.add("hidden");

      if (latestAvailability && !latestAvailability.available) {
        errBox.textContent = latestAvailability.reason;
        errBox.classList.remove("hidden");
        return;
      }

      const needUpload = !useExistingChk || !useExistingChk.checked;
      if (needUpload) {
        const docNum = body.querySelector("#wiz-doc-number").value.trim();
        const docFile = body.querySelector("#wiz-doc-file").files[0];
        if (!docNum || !docFile) {
          errBox.textContent = "Harap lengkapi nomor dokumen dan pilih file verifikasi (KTP/SIM).";
          errBox.classList.remove("hidden");
          return;
        }
      }

      const proofFile = body.querySelector("#wiz-pay-proof").files[0];
      if (payNowChk.checked && !proofFile) {
        errBox.textContent = "Bukti pembayaran wajib diunggah. Pilih file bukti bayar, atau hilangkan centang \"Bayar sekarang\" untuk membayar nanti di Portal Saya.";
        errBox.classList.remove("hidden");
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = "Memproses pemesanan...";

      try {
        if (needUpload && !docUploaded) {
          const docFd = new FormData();
          docFd.append("document_type", body.querySelector("#wiz-doc-type").value);
          docFd.append("document_number", body.querySelector("#wiz-doc-number").value.trim());
          docFd.append("file", body.querySelector("#wiz-doc-file").files[0]);
          await apiRequest("/api/documents/upload", { method: "POST", body: docFd });
          docUploaded = true;
        }

        if (!booking) {
          booking = await apiRequest("/api/bookings", {
            method: "POST",
            body: JSON.stringify({
              CarID: car.CarID,
              StartDate: new Date(startInput.value).toISOString(),
              EndDate: new Date(endInput.value).toISOString(),
              Notes: e.target.Notes.value.trim() || null,
            }),
          });
        }

        let createdPayment = null;
        if (payNowChk.checked) {
          const payFd = new FormData();
          payFd.append("BookingID", booking.BookingID);
          payFd.append("Amount", booking.TotalPrice);
          payFd.append("PaymentMethod", payMethodSel.value);
          payFd.append("PaymentType", "Rental");
          const payNotes = body.querySelector("#wiz-pay-notes").value.trim();
          if (payNotes) payFd.append("Notes", payNotes);
          payFd.append("file", proofFile);
          try {
            createdPayment = await apiRequest("/api/payments", { method: "POST", body: payFd });
          } catch (payErr) {
            // Booking sudah tersimpan: jangan buat ulang saat pengguna mencoba lagi atau memilih bayar nanti.
            throw new Error(
              `Booking #${booking.BookingID} sudah tersimpan, tetapi pembayaran belum terkirim: ${payErr.message} Anda bisa mencoba lagi di sini atau melanjutkan pembayaran dari Portal Saya.`
            );
          }
        }

        closeModal();
        showToast(`Booking #${booking.BookingID} berhasil dibuat!`, "success");
        openPostBookingSummary(booking, createdPayment);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.classList.remove("hidden");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Kirim Pemesanan";
      }
    });
  }

  function openPostBookingSummary(booking, payment) {
    const body = openModal({
      title: `Pemesanan Berhasil — Booking #${booking.BookingID}`,
      size: "max-w-lg",
      bodyHtml: `
        <div class="space-y-4 text-sm">
          <div class="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
            <p class="font-bold">Pesanan Anda telah tersimpan (Status: Pending).</p>
            <p class="text-xs mt-1">Langkah selanjutnya: Admin akan memverifikasi dokumen &amp; pembayaran Anda, lalu mengonfirmasi booking dan menerbitkan kuitansi resmi.</p>
          </div>
          <div class="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-1.5 text-xs">
            <p><strong>Mobil:</strong> ${escapeHtml(booking.CarBrand)} ${escapeHtml(booking.CarModel)} (${escapeHtml(booking.CarPlateNumber)})</p>
            <p><strong>Jadwal Sewa:</strong> ${formatDateTime(booking.StartDate)} s/d ${formatDateTime(booking.EndDate)} (${booking.DurationDays} hari)</p>
            <p><strong>Total Tagihan:</strong> <span class="font-bold text-indigo-700">${formatCurrency(booking.TotalPrice)}</span></p>
            ${payment ? `<p><strong>Transaction ID:</strong> <span class="font-mono font-bold">${escapeHtml(payment.TransactionID)}</span> (${escapeHtml(payment.PaymentMethod)} — Status: ${escapeHtml(payment.Status)})</p>` : `<p class="text-amber-700 font-semibold">Bukti pembayaran belum diunggah. Unggah dari Portal Saya &rarr; Transaksi Booking${booking.PaymentDeadline ? ` <u>paling lambat ${formatDateTime(booking.PaymentDeadline)}</u>` : ""}. Jika terlewat, booking dibatalkan otomatis.</p>`}
          </div>
          ${payment ? renderPaymentGuideHtml(payment.PaymentMethod, payment.Amount) : ""}
          <div class="flex justify-end gap-2 pt-2">
            <button id="post-bk-portal" class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm">Buka Portal Saya &rarr;</button>
          </div>
        </div>
      `,
    });
    wireCopyButtons(body);
    body.querySelector("#post-bk-portal").addEventListener("click", () => {
      closeModal();
      onNavigate("my-bookings");
    });
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    loadCars();
  });

  resetBtn.addEventListener("click", () => {
    form.reset();
    loadCars();
  });

  await loadCars();
}
