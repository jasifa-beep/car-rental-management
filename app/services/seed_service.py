from datetime import datetime, timedelta, timezone
from pathlib import Path
from sqlalchemy.orm import Session

from app.auth import hash_password
from app.config import UPLOAD_DIR
from app.models import Booking, Car, MaintenanceRecord, Payment, Role, User, VerificationDocument


def _ensure_sample_doc_file(filename: str, title: str, holder: str, number: str) -> str:
    target = Path(UPLOAD_DIR) / filename
    if not target.exists():
        svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="520" height="320" viewBox="0 0 520 320">
  <rect width="520" height="320" rx="16" fill="#0f172a"/>
  <rect x="16" y="16" width="488" height="288" rx="12" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
  <text x="36" y="56" fill="#38bdf8" font-family="Arial, sans-serif" font-size="18" font-weight="bold">{title}</text>
  <text x="36" y="102" fill="#94a3b8" font-family="Arial, sans-serif" font-size="13">PEMEGANG DOKUMEN</text>
  <text x="36" y="128" fill="#f8fafc" font-family="Arial, sans-serif" font-size="20" font-weight="bold">{holder}</text>
  <text x="36" y="176" fill="#94a3b8" font-family="Arial, sans-serif" font-size="13">NOMOR DOKUMEN</text>
  <text x="36" y="202" fill="#e2e8f0" font-family="monospace" font-size="18">{number}</text>
  <rect x="360" y="92" width="116" height="136" rx="8" fill="#334155" stroke="#64748b"/>
  <circle cx="418" cy="142" r="24" fill="#64748b"/>
  <path d="M380 212 C380 184, 456 184, 456 212 Z" fill="#64748b"/>
  <text x="36" y="268" fill="#64748b" font-family="Arial, sans-serif" font-size="11">Dokumen sampel terverifikasi sistem CarRent Pro</text>
</svg>"""
        target.write_text(svg, encoding="utf-8")
    return f"/uploads/{filename}"


def seed_database(db: Session) -> None:
    """Seed Roles, Users, Cars, VerificationDocuments, Bookings, Payments, and MaintenanceRecords."""
    # 1. Roles (exact IDs from ERD_Rental_Car.drawio: 1 - Admin, 2 - Customer)
    if db.query(Role).count() == 0:
        db.add_all([
            Role(RoleID=1, RoleName="Admin"),
            Role(RoleID=2, RoleName="Customer"),
        ])
        db.commit()

    # If users already exist, skip full seed
    if db.query(User).count() > 0:
        return

    now = datetime.now(timezone.utc)

    admin = User(
        Name="Andi Wijaya",
        Email="admin@rentcar.id",
        Age=34,
        PhoneNumber="08111000222",
        Address="Jl. Sudirman Kav. 45, Jakarta Selatan",
        Password=hash_password("admin123"),
        RoleID=1,
    )
    cust_budi = User(
        Name="Budi Santoso",
        Email="budi@example.com",
        Age=29,
        PhoneNumber="081234567890",
        Address="Jl. Kemang Raya No. 18, Jakarta Selatan",
        Password=hash_password("customer123"),
        RoleID=2,
    )
    cust_siti = User(
        Name="Siti Rahmawati",
        Email="siti@example.com",
        Age=26,
        PhoneNumber="081398765432",
        Address="Jl. Dago Pakar No. 72, Bandung",
        Password=hash_password("customer123"),
        RoleID=2,
    )
    cust_dewi = User(
        Name="Dewi Lestari",
        Email="dewi@example.com",
        Age=33,
        PhoneNumber="081776655443",
        Address="Jl. Darmo Permai Selatan No. 9, Surabaya",
        Password=hash_password("customer123"),
        RoleID=2,
    )
    db.add_all([admin, cust_budi, cust_siti, cust_dewi])
    db.commit()
    for u in (admin, cust_budi, cust_siti, cust_dewi):
        db.refresh(u)

    # 2. Cars
    cars = [
        Car(
            Brand="Toyota",
            Model="Avanza Veloz",
            Year=2024,
            PlateNumber="B 1421 KRA",
            PricePerDay=450000,
            Status="Available",
            Category="MPV",
            Transmission="Automatic",
            Seats=7,
            FuelType="Petrol",
            ImageUrl="https://images.unsplash.com/photo-1549317661-bd82c8ce0db2?auto=format&fit=crop&w=900&q=80",
        ),
        Car(
            Brand="Honda",
            Model="HR-V SE",
            Year=2024,
            PlateNumber="B 2890 HVR",
            PricePerDay=650000,
            Status="Booked",
            Category="SUV",
            Transmission="Automatic",
            Seats=5,
            FuelType="Petrol",
            ImageUrl="https://images.unsplash.com/photo-1519641471654-76ce0107ad1b?auto=format&fit=crop&w=900&q=80",
        ),
        Car(
            Brand="Mitsubishi",
            Model="Xpander Ultimate",
            Year=2023,
            PlateNumber="B 1775 XPD",
            PricePerDay=500000,
            Status="Rented",
            Category="MPV",
            Transmission="Automatic",
            Seats=7,
            FuelType="Petrol",
            ImageUrl="https://images.unsplash.com/photo-1533473359331-0135ef1b58bf?auto=format&fit=crop&w=900&q=80",
        ),
        Car(
            Brand="Toyota",
            Model="Innova Zenix Hybrid",
            Year=2024,
            PlateNumber="B 1088 ZNX",
            PricePerDay=850000,
            Status="Available",
            Category="MPV",
            Transmission="Automatic",
            Seats=7,
            FuelType="Hybrid",
            ImageUrl="https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=900&q=80",
        ),
        Car(
            Brand="Honda",
            Model="Brio RS",
            Year=2023,
            PlateNumber="B 2310 BRP",
            PricePerDay=350000,
            Status="Available",
            Category="Hatchback",
            Transmission="Automatic",
            Seats=5,
            FuelType="Petrol",
            ImageUrl="https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=900&q=80",
        ),
        Car(
            Brand="Hyundai",
            Model="IONIQ 5 Prime",
            Year=2024,
            PlateNumber="B 1901 EVX",
            PricePerDay=1250000,
            Status="Available",
            Category="Electric",
            Transmission="Automatic",
            Seats=5,
            FuelType="Electric",
            ImageUrl="https://images.unsplash.com/photo-1560958089-b8a1929cea89?auto=format&fit=crop&w=900&q=80",
        ),
        Car(
            Brand="Suzuki",
            Model="Ertiga Hybrid",
            Year=2023,
            PlateNumber="B 1544 ERT",
            PricePerDay=420000,
            Status="Maintenance",
            Category="MPV",
            Transmission="Manual",
            Seats=7,
            FuelType="Hybrid",
            ImageUrl="https://images.unsplash.com/photo-1541899481282-d53bffe3c35d?auto=format&fit=crop&w=900&q=80",
        ),
        Car(
            Brand="BMW",
            Model="320i M Sport",
            Year=2023,
            PlateNumber="B 770 BMW",
            PricePerDay=1800000,
            Status="Available",
            Category="Sedan",
            Transmission="Automatic",
            Seats=5,
            FuelType="Petrol",
            ImageUrl="https://images.unsplash.com/photo-1555215695-3004980ad54e?auto=format&fit=crop&w=900&q=80",
        ),
    ]
    db.add_all(cars)
    db.commit()
    for c in cars:
        db.refresh(c)

    # 3. VerificationDocuments
    doc_budi_path = _ensure_sample_doc_file("seed_budi_sim.svg", "SIM A - REPUBLIK INDONESIA", "BUDI SANTOSO", "8904-1200-445512")
    doc_siti_path = _ensure_sample_doc_file("seed_siti_ktp.svg", "KTP - REPUBLIK INDONESIA", "SITI RAHMAWATI", "3273014502980003")
    doc_dewi_path = _ensure_sample_doc_file("seed_dewi_sim.svg", "SIM A - REPUBLIK INDONESIA", "DEWI LESTARI", "9108-2201-778831")

    doc_budi = VerificationDocument(
        UserID=cust_budi.UserID,
        DocumentType="SIM A",
        DocumentNumber="8904-1200-445512",
        DocumentFile=doc_budi_path,
        Status="Verified",
        Notes="SIM A aktif dan sesuai identitas.",
        UploadedAt=now - timedelta(days=5),
        VerifiedAt=now - timedelta(days=4),
    )
    doc_siti = VerificationDocument(
        UserID=cust_siti.UserID,
        DocumentType="KTP",
        DocumentNumber="3273014502980003",
        DocumentFile=doc_siti_path,
        Status="Pending",
        Notes="Menunggu verifikasi Admin.",
        UploadedAt=now - timedelta(hours=6),
    )
    doc_dewi = VerificationDocument(
        UserID=cust_dewi.UserID,
        DocumentType="SIM A",
        DocumentNumber="9108-2201-778831",
        DocumentFile=doc_dewi_path,
        Status="Verified",
        Notes="Terverifikasi.",
        UploadedAt=now - timedelta(days=15),
        VerifiedAt=now - timedelta(days=14),
    )
    db.add_all([doc_budi, doc_siti, doc_dewi])
    db.commit()

    # 4. Bookings
    # Booking 1: Budi - Xpander (PickedUp / active rental right now)
    b1 = Booking(
        UserID=cust_budi.UserID,
        CarID=cars[2].CarID,  # Xpander Ultimate
        BookingDate=now - timedelta(days=2),
        StartDate=now - timedelta(days=1),
        EndDate=now + timedelta(days=2),
        TotalPrice=1500000,  # 3 days * 500k
        Status="PickedUp",
        PickedUpAt=now - timedelta(days=1),
        Notes="Pengambilan di kantor pusat Jakarta Selatan.",
    )
    # Booking 2: Budi - Honda HR-V (Confirmed upcoming)
    b2 = Booking(
        UserID=cust_budi.UserID,
        CarID=cars[1].CarID,  # HR-V SE
        BookingDate=now - timedelta(days=1),
        StartDate=now + timedelta(days=4),
        EndDate=now + timedelta(days=6),
        TotalPrice=1300000,  # 2 days * 650k
        Status="Confirmed",
        Notes="Perjalanan dinas Bandung.",
    )
    # Booking 3: Siti - Toyota Avanza Veloz (Pending verification & confirmation)
    b3 = Booking(
        UserID=cust_siti.UserID,
        CarID=cars[0].CarID,  # Avanza Veloz
        BookingDate=now - timedelta(hours=5),
        StartDate=now + timedelta(days=3),
        EndDate=now + timedelta(days=5),
        TotalPrice=900000,  # 2 days * 450k
        Status="Pending",
        Notes="Mohon unit bersih dengan kursi anak jika tersedia.",
        PaymentDeadline=now - timedelta(hours=5) + timedelta(hours=24),
    )
    # Booking 4: Dewi - Innova Zenix (Returned with 1 day late penalty)
    b4 = Booking(
        UserID=cust_dewi.UserID,
        CarID=cars[3].CarID,  # Innova Zenix
        BookingDate=now - timedelta(days=12),
        StartDate=now - timedelta(days=10),
        EndDate=now - timedelta(days=8),
        TotalPrice=1700000,  # 2 days * 850k
        Status="Returned",
        PickedUpAt=now - timedelta(days=10),
        ActualReturnDate=now - timedelta(days=7),
        LateDays=1,
        PenaltyAmount=1275000,  # 1 * 850k * 1.5
        Notes="Dikembalikan terlambat 1 hari karena kemacetan tol.",
    )
    db.add_all([b1, b2, b3, b4])
    db.commit()
    for b in (b1, b2, b3, b4):
        db.refresh(b)

    # 5. Payments
    p1 = Payment(
        BookingID=b1.BookingID,
        Amount=1500000,
        TransactionID="TRX-20261201-0001",
        PaymentDate=now - timedelta(days=2),
        Status="Verified",
        PaymentMethod="Virtual Account BCA",
        PaymentType="Rental",
        ReceiptNumber="RCP-2026-0001",
        Notes="Lunas sebelum pengambilan unit.",
        VerifiedAt=now - timedelta(days=2),
    )
    p2 = Payment(
        BookingID=b2.BookingID,
        Amount=1300000,
        TransactionID="TRX-20261203-0002",
        PaymentDate=now - timedelta(days=1),
        Status="Verified",
        PaymentMethod="QRIS",
        PaymentType="Rental",
        ReceiptNumber="RCP-2026-0002",
        Notes="Terverifikasi otomatis.",
        VerifiedAt=now - timedelta(days=1),
    )
    p3 = Payment(
        BookingID=b3.BookingID,
        Amount=900000,
        TransactionID="TRX-20261204-0003",
        PaymentDate=now - timedelta(hours=4),
        Status="Pending",
        PaymentMethod="Bank Transfer Mandiri",
        PaymentType="Rental",
        ProofFile=_ensure_sample_doc_file("seed_siti_payment_proof.svg", "BUKTI TRANSFER - BANK MANDIRI", "SITI RAHMAWATI", "TRX-20261204-0003"),
        Notes="Menunggu verifikasi Admin.",
    )
    p4 = Payment(
        BookingID=b4.BookingID,
        Amount=1700000,
        TransactionID="TRX-20261122-0004",
        PaymentDate=now - timedelta(days=12),
        Status="Verified",
        PaymentMethod="Credit Card",
        PaymentType="Rental",
        ReceiptNumber="RCP-2026-0004",
        VerifiedAt=now - timedelta(days=11),
    )
    p5 = Payment(
        BookingID=b4.BookingID,
        Amount=1275000,
        TransactionID="TRX-20261127-0005",
        PaymentDate=now - timedelta(days=7),
        Status="Verified",
        PaymentMethod="Bank Transfer BCA",
        PaymentType="Penalty",
        ReceiptNumber="RCP-2026-0005",
        Notes="Pelunasan denda keterlambatan 1 hari.",
        VerifiedAt=now - timedelta(days=7),
    )
    db.add_all([p1, p2, p3, p4, p5])

    # 6. Maintenance record for Suzuki Ertiga Hybrid
    m1 = MaintenanceRecord(
        CarID=cars[6].CarID,
        Description="Servis berkala 20.000 km, penggantian oli mesin, dan pengecekan rem.",
        Cost=850000,
        MaintenanceDate=now - timedelta(days=1),
        Status="In Progress",
    )
    db.add(m1)
    db.commit()
