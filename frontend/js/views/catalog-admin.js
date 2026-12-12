import { apiRequest } from "../api.js";
import { carImgHtml, wireCarImages } from "../carImage.js";
import { escapeHtml, formatCurrency, renderEmptyState, showToast, statusBadge } from "../ui.js";
import { openCarFormModal, openCarStatusModal } from "./car-form.js";

const STAT_STYLES = {
  Total: "bg-slate-900 text-white",
  Available: "bg-emerald-50 text-emerald-800 border border-emerald-200",
  Booked: "bg-sky-50 text-sky-800 border border-sky-200",
  Rented: "bg-indigo-50 text-indigo-800 border border-indigo-200",
  Maintenance: "bg-amber-50 text-amber-800 border border-amber-200",
};

/** Katalog versi Admin: kelola data mobil & ketersediaan, tanpa fitur pemesanan. */
export async function renderAdminCatalogView(container) {
  container.innerHTML = `
    <div class="space-y-6 fade-in">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl font-extrabold text-slate-900">Katalog Armada</h1>
          <p class="text-sm text-slate-500">Tambah, ubah, dan hapus data mobil, serta atur ketersediaan (siap disewa atau sedang diperbaiki).</p>
        </div>
        <button id="adm-cat-add" class="shrink-0 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-xs transition">+ Tambah Mobil</button>
      </div>

      <div id="adm-cat-stats" class="grid grid-cols-2 sm:grid-cols-5 gap-3"></div>

      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <div class="flex flex-col md:flex-row gap-3">
          <input id="adm-cat-search" type="text" placeholder="Cari merk, model, atau plat nomor..." class="flex-1 h-10 px-3.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500" />
          <select id="adm-cat-category" class="h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white md:w-44">
            <option value="">Semua Kategori</option>
            ${["MPV", "SUV", "Sedan", "Hatchback", "Electric"].map((c) => `<option value="${c}">${c}</option>`).join("")}
          </select>
          <select id="adm-cat-status" class="h-10 px-3 rounded-xl border border-slate-300 text-sm bg-white md:w-44">
            <option value="">Semua Status</option>
            ${["Available", "Booked", "Rented", "Maintenance"].map((c) => `<option value="${c}">${c}</option>`).join("")}
          </select>
        </div>
      </div>

      <div id="adm-cat-grid"></div>
    </div>
  `;

  const grid = container.querySelector("#adm-cat-grid");
  const statsBox = container.querySelector("#adm-cat-stats");
  const searchIn = container.querySelector("#adm-cat-search");
  const catSel = container.querySelector("#adm-cat-category");
  const statusSel = container.querySelector("#adm-cat-status");
  let cars = [];

  async function load() {
    grid.innerHTML = `<div class="py-14 flex justify-center"><div class="animate-spin rounded-full h-8 w-8 border-4 border-indigo-600 border-t-transparent"></div></div>`;
    try {
      cars = await apiRequest("/api/cars");
      renderStats();
      renderGrid();
    } catch (err) {
      grid.innerHTML = renderEmptyState("Gagal memuat armada", err.message);
    }
  }

  function renderStats() {
    const count = (st) => cars.filter((c) => c.Status === st).length;
    const items = [["Total", cars.length], ["Available", count("Available")], ["Booked", count("Booked")], ["Rented", count("Rented")], ["Maintenance", count("Maintenance")]];
    statsBox.innerHTML = items
      .map(
        ([label, n]) => `
        <div class="rounded-2xl px-4 py-3 ${STAT_STYLES[label]}">
          <p class="text-2xl font-extrabold leading-none">${n}</p>
          <p class="text-[11px] font-semibold uppercase tracking-wide mt-1 opacity-80">${label === "Total" ? "Total Armada" : label}</p>
        </div>`
      )
      .join("");
  }

  function renderGrid() {
    const q = searchIn.value.trim().toLowerCase();
    const list = cars.filter(
      (c) =>
        (!catSel.value || c.Category === catSel.value) &&
        (!statusSel.value || c.Status === statusSel.value) &&
        (!q || `${c.Brand} ${c.Model} ${c.PlateNumber}`.toLowerCase().includes(q))
    );

    if (!list.length) {
      grid.innerHTML = renderEmptyState("Tidak ada mobil", cars.length ? "Tidak ada mobil yang cocok dengan filter." : "Belum ada mobil di armada. Klik “Tambah Mobil” untuk memulai.");
      return;
    }

    grid.innerHTML = `<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">${list
      .map(
        (c) => `
      <article class="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs flex flex-col">
        <div class="relative h-44 bg-slate-100">
          ${carImgHtml(c)}
          <div class="absolute top-3 left-3">${statusBadge(c.Status)}</div>
          <span class="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-slate-900/75 text-white text-xs font-semibold">${escapeHtml(c.Category)}</span>
        </div>
        <div class="p-4 flex-1 flex flex-col gap-3">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <h3 class="font-bold text-slate-900 truncate">${escapeHtml(c.Brand)} ${escapeHtml(c.Model)}</h3>
              <p class="text-xs text-slate-500">${c.Year} &bull; <span class="font-mono">${escapeHtml(c.PlateNumber)}</span></p>
            </div>
            <div class="text-right shrink-0">
              <p class="font-extrabold text-indigo-600 text-sm">${formatCurrency(c.PricePerDay)}</p>
              <p class="text-[11px] text-slate-400">per hari</p>
            </div>
          </div>
          <p class="text-xs text-slate-600">${escapeHtml(c.Transmission)} &bull; ${c.Seats} Kursi &bull; ${escapeHtml(c.FuelType)}</p>
          <div class="mt-auto grid grid-cols-3 gap-2 pt-3 border-t border-slate-100">
            <button data-edit="${c.CarID}" class="adm-edit px-2 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700">Edit Data</button>
            <button data-status="${c.CarID}" class="adm-status px-2 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold">Ketersediaan</button>
            <button data-del="${c.CarID}" class="adm-del px-2 py-2 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-600 text-xs font-semibold">Hapus</button>
          </div>
        </div>
      </article>`
      )
      .join("")}</div>`;

    wireCarImages(grid);
    const find = (btn, key) => cars.find((c) => c.CarID === Number(btn.dataset[key]));

    grid.querySelectorAll(".adm-edit").forEach((btn) =>
      btn.addEventListener("click", () => openCarFormModal({ car: find(btn, "edit"), onSaved: load }))
    );
    grid.querySelectorAll(".adm-status").forEach((btn) =>
      btn.addEventListener("click", () => openCarStatusModal({ car: find(btn, "status"), onSaved: load }))
    );
    grid.querySelectorAll(".adm-del").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const car = find(btn, "del");
        if (!car || !confirm(`Hapus ${car.Brand} ${car.Model} (${car.PlateNumber}) dari armada?`)) return;
        try {
          await apiRequest(`/api/cars/${car.CarID}`, { method: "DELETE" });
          showToast(`${car.Brand} ${car.Model} berhasil dihapus.`, "success");
          load();
        } catch (err) {
          showToast(err.message, "error");
        }
      })
    );
  }

  container.querySelector("#adm-cat-add").addEventListener("click", () => openCarFormModal({ onSaved: load }));
  searchIn.addEventListener("input", renderGrid);
  catSel.addEventListener("change", renderGrid);
  statusSel.addEventListener("change", renderGrid);

  await load();
}
