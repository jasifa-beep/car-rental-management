import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import FRONTEND_DIR, UPLOAD_DIR
from app.database import Base, SessionLocal, engine, ensure_schema
from app.routers import auth, bookings, cars, dashboard, documents, payments, users
from app.services.booking_service import expire_unpaid_bookings
from app.services.seed_service import seed_database

logger = logging.getLogger(__name__)
EXPIRY_SWEEP_SECONDS = 60


def _sweep_expired_bookings() -> None:
    db = SessionLocal()
    try:
        expire_unpaid_bookings(db)
    finally:
        db.close()


async def _expiry_loop() -> None:
    """Setiap menit, batalkan booking Pending yang lewat batas unggah bukti bayar."""
    while True:
        await asyncio.sleep(EXPIRY_SWEEP_SECONDS)
        try:
            await asyncio.to_thread(_sweep_expired_bookings)
        except Exception:  # jangan sampai loop mati karena satu error
            logger.exception("Gagal menyapu booking kedaluwarsa")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_schema()
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    sweeper = asyncio.create_task(_expiry_loop())
    try:
        yield
    finally:
        sweeper.cancel()


app = FastAPI(
    title="CarRent Pro — Car Rental Management System",
    description="Sistem manajemen rental mobil full-stack berbasis ERD, DFD Level 0–2, Use Case, Class & Activity Diagram.",
    version="1.0.0",
    lifespan=lifespan,
)

app.include_router(auth.router)
app.include_router(cars.router)
app.include_router(users.router)
app.include_router(documents.router)
app.include_router(bookings.router)
app.include_router(payments.router)
app.include_router(dashboard.router)

app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")
app.mount("/static", StaticFiles(directory=str(FRONTEND_DIR)), name="static")


@app.get("/api/health")
def health_check():
    return {"status": "ok"}


@app.get("/")
def serve_index():
    return FileResponse(Path(FRONTEND_DIR) / "index.html")
