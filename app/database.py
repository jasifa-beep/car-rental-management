from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import DATABASE_URL

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(DATABASE_URL, connect_args=connect_args, echo=False)

if DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_schema() -> None:
    """Migrasi ringan SQLite: tambahkan kolom baru ke tabel lama tanpa menghapus data.

    Base.metadata.create_all() hanya membuat tabel yang belum ada, tidak menambah kolom
    ke tabel yang sudah ada. Fungsi ini menutup celah itu untuk kolom Booking.PaymentDeadline.
    """
    if not DATABASE_URL.startswith("sqlite"):
        return
    inspector = inspect(engine)
    if "Booking" not in inspector.get_table_names():
        return
    columns = {c["name"] for c in inspector.get_columns("Booking")}
    if "PaymentDeadline" not in columns:
        with engine.begin() as conn:
            conn.execute(text('ALTER TABLE "Booking" ADD COLUMN "PaymentDeadline" DATETIME'))
