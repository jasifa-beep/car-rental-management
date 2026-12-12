"""Ekspor database SQLite ke file teks agar bisa dibuka di VS Code / Excel.

Jalankan:  python export_db.py
Hasil di folder data/export/:
  - car_rental_dump.sql  : seluruh skema + data (teks biasa)
  - <Tabel>.csv          : satu file CSV per tabel (kolom Password disamarkan)
"""
import csv
import sqlite3
from pathlib import Path

base = Path(__file__).resolve().parent
db_path = base / "data" / "car_rental.db"
out_dir = base / "data" / "export"

if not db_path.exists():
    raise SystemExit(f"Database belum ditemukan di: {db_path}\nJalankan aplikasi sekali (python run.py) agar database dibuat.")

out_dir.mkdir(parents=True, exist_ok=True)
conn = sqlite3.connect(db_path)

(out_dir / "car_rental_dump.sql").write_text("\n".join(conn.iterdump()) + "\n", encoding="utf-8")

tables = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
for table in tables:
    cur = conn.execute(f'SELECT * FROM "{table}"')
    cols = [d[0] for d in cur.description]
    with open(out_dir / f"{table}.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(cols)
        for row in cur:
            w.writerow(["<hashed>" if c == "Password" else v for c, v in zip(cols, row)])
    print(f"{table}: {conn.execute(f'SELECT COUNT(*) FROM \"{table}\"').fetchone()[0]} baris")

conn.close()
print(f"\nSelesai. Buka folder: {out_dir}")
