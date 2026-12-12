import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = BASE_DIR / "uploads"
FRONTEND_DIR = BASE_DIR / "frontend"

DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{(DATA_DIR / 'car_rental.db').as_posix()}")
SECRET_KEY = os.getenv("SECRET_KEY", "car-rental-dev-secret-change-in-production-2026")
TOKEN_EXPIRE_HOURS = int(os.getenv("TOKEN_EXPIRE_HOURS", "24"))
LATE_PENALTY_MULTIPLIER = float(os.getenv("LATE_PENALTY_MULTIPLIER", "1.5"))
# Batas waktu (jam) setelah booking dibuat untuk mengunggah bukti pembayaran sewa.
# Lewat batas ini dan belum ada bukti, booking Pending dibatalkan otomatis.
PAYMENT_DEADLINE_HOURS = int(os.getenv("PAYMENT_DEADLINE_HOURS", "24"))
