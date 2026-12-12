# CarRent Pro — Sistem Manajemen Rental Mobil Full-Stack

Aplikasi web full-stack untuk manajemen rental mobil yang dibangun berdasarkan analisis menyeluruh seluruh diagram sistem (`ERD_Rental_Car.drawio`, `rentalmobil.drawio`, `car_rental_diagram.drawio`, `activity diagram.drawio`, `DFD.drawio`, `Car_Rental_DFD_Level_1.drawio`, dan `DFD2.drawio`).

## Tech Stack
- **Backend:** Python 3.14, FastAPI, SQLAlchemy ORM, Pydantic v2, Uvicorn
- **Database:** SQLite (`data/car_rental.db` dibuat dan di-seed otomatis saat startup)
- **Frontend:** Modular ES6 JavaScript, HTML5, Tailwind CSS
- **Testing:** Pytest + FastAPI TestClient (`httpx`)

## Struktur Proyek
```
car-rental-management/
├── app/
│   ├── __init__.py
│   ├── main.py                  # Entry point FastAPI, static mount, & seed startup
│   ├── config.py                # Konfigurasi direktori, SQLite URL, secret key, tarif denda
│   ├── database.py              # Engine SQLAlchemy, FK pragma, session dependency
│   ├── models.py                # ORM Role, User, Car, VerificationDocument, Booking, Payment, MaintenanceRecord
│   ├── schemas.py               # Skema validasi Pydantic request/response
│   ├── auth.py                  # PBKDF2-SHA256 hashing, signed token/cookie auth, RBAC guards
│   ├── services/
│   │   ├── booking_service.py   # Cek bentrok jadwal, kalkulasi durasi & harga, transisi status & denda
│   │   └── seed_service.py      # Data awal realistis (Admin, Customer, 8 mobil, booking, pembayaran, dokumen)
│   └── routers/
│       ├── auth.py              # Register, Login, Logout, Me
│       ├── cars.py              # Search, Detail, Cek Ketersediaan, CRUD Armada, Status & Maintenance
│       ├── users.py             # CRUD Pelanggan (Admin) & Update Profil
│       ├── documents.py         # Upload & Verifikasi Dokumen (KTP/SIM)
│       ├── bookings.py          # Pembuatan Booking, Konfirmasi, Pickup, Return+Denda, Pembatalan
│       ├── payments.py          # Input Pembayaran, Verifikasi, Bukti Bayar, & Cetak Kuitansi
│       └── dashboard.py         # Statistik Dashboard & Laporan Pendapatan
├── frontend/
│   ├── index.html
│   ├── styles.css
│   └── js/
│       ├── api.js               # Fetch API wrapper & error handling
│       ├── ui.js                # Toast, modal, badge status, kuitansi cetak, formatter
│       ├── app.js               # State, router, navbar responsif
│       └── views/
│           ├── auth.js          # Login & Register + tombol isi cepat akun demo
│           ├── catalog.js       # Pencarian mobil, filter tanggal, detail jadwal, wizard booking
│           ├── customer.js      # Portal Customer (Booking, Dokumen, Pembayaran & Kuitansi, Profil)
│           ├── dashboard.js     # Dashboard Monitoring Admin
│           └── admin.js         # Manajemen Operasional (Armada, Booking, Dokumen, Pembayaran, Pelanggan)
├── tests/
│   └── test_car_rental.py       # Automated test suite
├── requirements.txt
├── run.py
└── README.md
```

## Panduan Instalasi & Menjalankan Secara Lokal
1. Masuk ke folder proyek:
   ```powershell
   cd C:\Users\jasif\.gemini\antigravity\scratch\car-rental-management
   ```
2. Aktifkan virtual environment (jika belum):
   ```powershell
   .\.venv\Scripts\Activate.ps1
   ```
   *(Atau jika membuat venv baru: `python -m venv .venv` lalu `pip install -r requirements.txt`)*
3. Jalankan server lokal:
   ```powershell
   .\.venv\Scripts\python.exe run.py
   ```
4. Buka browser dan akses:
   - Aplikasi Web: `http://127.0.0.1:8000`
   - Dokumentasi API (Swagger): `http://127.0.0.1:8000/docs`

## Akun Demo (Seed Data)
- **Admin:** `admin@rentcar.id` / `admin123`
- **Customer (Dokumen Terverifikasi):** `budi@example.com` / `customer123`
- **Customer (Dokumen & Pembayaran Pending):** `siti@example.com` / `customer123`

## Database (SQLite, tanpa instalasi)
Tidak ada yang perlu dibuat manual. Saat `python run.py` pertama kali dijalankan, file `data/car_rental.db` dibuat otomatis lengkap dengan tabel dan data contoh. Kolom baru (mis. `PaymentDeadline`) ditambahkan otomatis ke database lama saat startup, jadi data tidak hilang.
- **Reset ke kondisi awal:** hentikan server, hapus `data/car_rental.db`, jalankan lagi.
- **Pakai MySQL/PostgreSQL (opsional):** buat database kosong, install driver (`pip install pymysql`), lalu set env sebelum menjalankan, misalnya `DATABASE_URL=mysql+pymysql://root:@localhost:3306/car_rental`. Tabel dibuat otomatis. Catatan: auto-migrasi kolom hanya untuk SQLite.

## Melihat Isi Database
`data/car_rental.db` adalah file SQLite (biner), jadi VS Code tidak bisa menampilkannya sebagai teks. Pilih salah satu:
1. Install ekstensi VS Code **SQLite Viewer** (`qwtel.sqlite-viewer`), lalu klik file `.db`.
2. Jalankan `python export_db.py` → hasil teks/CSV ada di `data/export/` (`car_rental_dump.sql` dan satu CSV per tabel).
3. Jalankan `python inspect_db.py` untuk mencetak isi tabel di terminal.

## Aturan Bisnis Penting
- **Bukti pembayaran wajib.** `POST /api/payments` menerima `multipart/form-data` dan file bukti (`file`) harus ada; pembayaran tanpa bukti tidak pernah tersimpan. Admin tidak bisa memverifikasi pembayaran yang belum punya bukti.
- **Batas waktu unggah bukti bayar.** Setiap booking baru punya `PaymentDeadline` (default 24 jam, ubah lewat env `PAYMENT_DEADLINE_HOURS`). Bukti bayar diunggah dari *Portal Saya → Transaksi Booking → panel "Bukti Pembayaran"*. Jika batas lewat dan belum ada bukti, booking Pending dibatalkan otomatis (disapu tiap 60 detik dan saat daftar booking/cek jadwal dibuka) sehingga mobil bisa dipesan lagi. Bukti yang sudah terkirim tidak ikut dibatalkan (menunggu Admin). Jika Admin menolak bukti, batas waktu diperpanjang ulang. Booking lama tanpa `PaymentDeadline` tidak memiliki batas.
- **Pembayaran bisa dilanjutkan.** Booking yang belum dibayar menampilkan tombol *Bayar Sewa* di Portal Saya; pembayaran lama yang belum punya bukti menampilkan tombol *Lanjutkan Pembayaran (unggah bukti)*.
- **Admin tidak bisa memesan mobil / membayar.** `POST /api/bookings` dan `POST /api/payments` khusus Customer. Di Katalog, Admin mendapat tampilan *Katalog Armada* (bukan tampilan pemesanan): tambah/edit/hapus mobil, unggah foto, dan atur ketersediaan (Available / Maintenance).
- **Gambar mobil** selalu tampil: bila foto/URL gagal dimuat, sistem membuat ilustrasi otomatis.
- Booking mensyaratkan minimal satu dokumen verifikasi (KTP/SIM) yang tidak ditolak.

## Menjalankan Pengujian Otomatis
```powershell
.\.venv\Scripts\pytest.exe -v
```
