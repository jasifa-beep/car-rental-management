import { apiRequest } from "../api.js";
import { closeModal, escapeHtml, formatCurrency, formatDateTime, openModal, showToast, statusBadge } from "../ui.js";

/** Form tambah/ubah mobil, dipakai di Katalog (Admin) dan Panel Manajemen. */
export function openCarFormModal({ car = null, onSaved } = {}) {
  const isEdit = Boolean(car);
  const body = openModal({
    title: isEdit ? `Edit Mobil — ${car.Brand} ${car.Model}` : "Tambah Armada Mobil Baru",
    bodyHtml: `
      <form id="car-form" class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">Merk (Brand) *</label><input name="Brand" required value="${escapeHtml(car?.Brand || "")}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" /></div>
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">Model *</label><input name="Model" required value="${escapeHtml(car?.Model || "")}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" /></div>
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">Tahun *</label><input name="Year" type="number" required min="1950" max="2028" value="${car?.Year || 2024}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" /></div>
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">Plat Nomor *</label><input name="PlateNumber" required value="${escapeHtml(car?.PlateNumber || "")}" placeholder="B 1234 XYZ" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" /></div>
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">Harga per Hari (Rp) *</label><input name="PricePerDay" type="number" required min="1000" step="1000" value="${car?.PricePerDay || 450000}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" /></div>
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
            <select name="Category" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">
              ${["MPV", "SUV", "Sedan", "Hatchback", "Electric"].map((o) => `<option value="${o}" ${car?.Category === o ? "selected" : ""}>${o}</option>`).join("")}
            </select>
          </div>
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">Transmisi</label>
            <select name="Transmission" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">
              ${["Automatic", "Manual"].map((o) => `<option value="${o}" ${car?.Transmission === o ? "selected" : ""}>${o}</option>`).join("")}
            </select>
          </div>
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">Jumlah Kursi</label><input name="Seats" type="number" min="2" max="20" value="${car?.Seats || 5}" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" /></div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">Bahan Bakar</label>
            <select name="FuelType" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">
              ${["Petrol", "Diesel", "Hybrid", "Electric"].map((o) => `<option value="${o}" ${car?.FuelType === o ? "selected" : ""}>${o}</option>`).join("")}
            </select>
          </div>
          <div><label class="block text-xs font-semibold text-slate-700 mb-1">Status Awal</label>
            <select name="Status" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm">
              ${["Available", "Booked", "Rented", "Maintenance"].map((o) => `<option value="${o}" ${car?.Status === o ? "selected" : ""}>${o}</option>`).join("")}
            </select>
          </div>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">Foto Mobil (Opsional, PNG/JPG/WEBP maks 3 MB)</label>
          <input name="ImageFile" type="file" accept=".png,.jpg,.jpeg,.webp" class="w-full text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-semibold" />
          <p class="text-[11px] text-slate-500 mt-1">Jika tidak ada foto, sistem menampilkan ilustrasi mobil otomatis.</p>
        </div>
        <div><label class="block text-xs font-semibold text-slate-700 mb-1">atau URL Gambar (Opsional)</label><input name="ImageUrl" type="url" value="${escapeHtml(car?.ImageUrl || "")}" placeholder="https://..." class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" /></div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" id="car-form-cancel" class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold">Batal</button>
          <button type="submit" class="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold">${isEdit ? "Simpan Perubahan" : "Tambah Mobil"}</button>
        </div>
      </form>
    `,
  });

  body.querySelector("#car-form-cancel").addEventListener("click", closeModal);
  body.querySelector("#car-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      Brand: fd.get("Brand"),
      Model: fd.get("Model"),
      Year: Number(fd.get("Year")),
      PlateNumber: fd.get("PlateNumber"),
      PricePerDay: Number(fd.get("PricePerDay")),
      Category: fd.get("Category"),
      Transmission: fd.get("Transmission"),
      Seats: Number(fd.get("Seats")),
      FuelType: fd.get("FuelType"),
      Status: fd.get("Status"),
      ImageUrl: fd.get("ImageUrl") || null,
    };
    try {
      let saved;
      if (isEdit) {
        saved = await apiRequest(`/api/cars/${car.CarID}`, { method: "PUT", body: JSON.stringify(payload) });
      } else {
        saved = await apiRequest("/api/cars", { method: "POST", body: JSON.stringify(payload) });
      }
      const imageFile = fd.get("ImageFile");
      if (imageFile && imageFile.size > 0) {
        const ifd = new FormData();
        ifd.append("file", imageFile);
        try {
          await apiRequest(`/api/cars/${saved.CarID}/image`, { method: "POST", body: ifd });
        } catch (imgErr) {
          showToast(`Data mobil tersimpan, tetapi foto gagal diunggah: ${imgErr.message}`, "warning");
          closeModal();
          if (onSaved) await onSaved();
          return;
        }
      }
      showToast(isEdit ? "Data mobil diperbarui." : "Mobil baru ditambahkan.", "success");
      closeModal();
      if (onSaved) await onSaved();
    } catch (err) {
      showToast(err.message, "error");
    }
  });
}

/** Ubah ketersediaan mobil (Available / Maintenance) + riwayat perawatan. */
  export async function openCarStatusModal({ car, onSaved } = {}) {
    let history = [];
    try {
      history = await apiRequest(`/api/cars/${car.CarID}/maintenance`);
    } catch {
      history = [];
    }

    const locked = car.Status === "Rented";
    const autoStatus = car.Status === "Booked" ? [`<option value="Booked" selected>Booked (otomatis dari booking)</option>`] : [];
    const statusOptions = [
      ...autoStatus,
      `<option value="Available" ${car.Status === "Available" ? "selected" : ""}>Available — siap disewa</option>`,
      `<option value="Maintenance" ${car.Status === "Maintenance" ? "selected" : ""}>Maintenance — sedang diperbaiki / tidak tersedia</option>`,
    ].join("");

    const body = openModal({
      title: `Ketersediaan & Perawatan — ${car.Brand} ${car.Model}`,
      bodyHtml: `
        <div class="space-y-5">
          <form id="car-status-form" class="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3">
            <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500">Perbarui Ketersediaan</h4>
            ${locked ? `<p class="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">Mobil sedang disewa (Rented). Status akan kembali otomatis setelah pengembalian diproses di Manajemen Booking.</p>` : ""}
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Status Armada</label>
                <select id="ms-status" name="Status" ${locked ? "disabled" : ""} class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white">
                  ${statusOptions}
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-700 mb-1">Biaya Perawatan (jika Maintenance)</label>
                <input name="MaintenanceCost" type="number" min="0" value="0" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Deskripsi Perawatan (Opsional)</label>
              <input name="MaintenanceDescription" type="text" placeholder="Servis rutin / perbaikan..." class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white" />
            </div>
            <button type="submit" ${locked ? "disabled" : ""} class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold">Simpan Status</button>
          </form>

          <div>
            <h4 class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Riwayat Perawatan Unit</h4>
            ${history.length ? `<div class="space-y-2">${history
              .map(
                (m) => `
              <div class="flex items-center justify-between p-3 rounded-xl border border-slate-200 text-xs">
                <div>
                  <div class="flex items-center gap-2"><span class="font-bold text-slate-800">${escapeHtml(m.Description)}</span>${statusBadge(m.Status)}</div>
                  <p class="text-slate-500 mt-0.5">${formatDateTime(m.MaintenanceDate)} &bull; Biaya: ${formatCurrency(m.Cost)}</p>
                </div>
                ${m.Status === "In Progress" ? `<button data-complete-maint="${m.MaintenanceID}" class="comp-maint-btn px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold">Selesai</button>` : ""}
              </div>
            `
              )
              .join("")}</div>` : `<p class="text-xs text-slate-500">Belum ada catatan perawatan.</p>`}
          </div>
        </div>
      `,
    });

    body.querySelector("#car-status-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await apiRequest(`/api/cars/${car.CarID}/status`, {
          method: "PATCH",
          body: JSON.stringify({
            Status: fd.get("Status"),
            MaintenanceDescription: fd.get("MaintenanceDescription") || null,
            MaintenanceCost: Number(fd.get("MaintenanceCost") || 0),
          }),
        });
        showToast("Status mobil diperbarui.", "success");
        closeModal();
        if (onSaved) await onSaved();
      } catch (err) {
        showToast(err.message, "error");
      }
    });

    body.querySelectorAll(".comp-maint-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await apiRequest(`/api/cars/maintenance/${btn.dataset.completeMaint}/complete`, { method: "PATCH" });
          showToast("Perawatan selesai, mobil kembali Available.", "success");
          closeModal();
          if (onSaved) await onSaved();
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  }
