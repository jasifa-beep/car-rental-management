import sqlite3
from pathlib import Path

db_path = Path(__file__).resolve().parent / "data" / "car_rental.db"
if not db_path.exists():
    print(f"Database belum ditemukan di: {db_path}")
    raise SystemExit(1)

conn = sqlite3.connect(db_path)
conn.row_factory = sqlite3.Row

tables = [
    r[0]
    for r in conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    ).fetchall()
]

print(f"Database: {db_path}")
print(f"Tabel ditemukan ({len(tables)}): {', '.join(tables)}\n")

for table in tables:
    rows = conn.execute(f'SELECT * FROM "{table}"').fetchall()
    print(f"=== {table} ({len(rows)} baris) ===")
    if not rows:
        print("  (kosong)\n")
        continue
    cols = rows[0].keys()
    print("  | ".join(cols))
    print("-" * 80)
    for row in rows:
        vals = []
        for c in cols:
            v = str(row[c]) if row[c] is not None else "NULL"
            if c == "Password":
                v = "<hashed>"
            elif len(v) > 36:
                v = v[:33] + "..."
            vals.append(v)
        print("  | ".join(vals))
    print()

conn.close()
