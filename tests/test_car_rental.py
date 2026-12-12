import io
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import app
from app.services.seed_service import seed_database


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_car_rental.db"
    engine = create_engine(f"sqlite:///{db_file.as_posix()}", connect_args={"check_same_thread": False})
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    db = TestingSessionLocal()
    seed_database(db)
    db.close()

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def login_as(client: TestClient, email: str, password: str) -> dict:
    res = client.post("/api/auth/login", json={"Email": email, "Password": password})
    assert res.status_code == 200, res.text
    return res.json()


def proof(name: str = "bukti.png"):
    return {"file": (name, io.BytesIO(b"\x89PNG\r\n\x1a\nproof"), "image/png")}


def test_health_and_frontend_served(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    home = client.get("/")
    assert home.status_code == 200
    assert "CarRent Pro" in home.text


def test_register_login_and_rbac(client: TestClient):
    # Phone number with letters must be rejected (422)
    bad_phone = client.post(
        "/api/auth/register",
        json={
            "Name": "Bad Phone",
            "Email": "badphone@example.com",
            "Age": 24,
            "PhoneNumber": "089bzu73719",
            "Address": "Jakarta",
            "Password": "password123",
        },
    )
    assert bad_phone.status_code == 422

    # Register new customer
    reg = client.post(
        "/api/auth/register",
        json={
            "Name": "Rina Kusuma",
            "Email": "rina@example.com",
            "Age": 24,
            "PhoneNumber": "081999888777",
            "Address": "Jl. Asia Afrika No. 88, Bandung",
            "Password": "password123",
        },
    )
    assert reg.status_code == 201, reg.text
    assert reg.json()["RoleID"] == 2

    # Duplicate email fails
    dup = client.post(
        "/api/auth/register",
        json={
            "Name": "Rina 2",
            "Email": "rina@example.com",
            "Age": 25,
            "PhoneNumber": "081999888777",
            "Address": "Bandung",
            "Password": "password123",
        },
    )
    assert dup.status_code == 409

    # Login customer
    auth = login_as(client, "rina@example.com", "password123")
    headers = {"Authorization": f"Bearer {auth['access_token']}"}

    # Customer cannot access Admin-only endpoints
    assert client.get("/api/dashboard/summary", headers=headers).status_code == 403
    assert client.get("/api/users/customers", headers=headers).status_code == 403
    assert (
        client.post(
            "/api/cars",
            headers=headers,
            json={
                "Brand": "Tesla",
                "Model": "Model 3",
                "Year": 2024,
                "PlateNumber": "B 999 TSL",
                "PricePerDay": 2000000,
            },
        ).status_code
        == 403
    )


def test_end_to_end_booking_verification_payment_pickup_return_penalty(client: TestClient):
    cust_auth = login_as(client, "budi@example.com", "customer123")
    cust_headers = {"Authorization": f"Bearer {cust_auth['access_token']}"}

    admin_auth = login_as(client, "admin@rentcar.id", "admin123")
    admin_headers = {"Authorization": f"Bearer {admin_auth['access_token']}"}

    # Pick Avanza Veloz (CarID 1, PricePerDay 450000, Available)
    cars = client.get("/api/cars?search=Avanza").json()
    assert len(cars) >= 1
    car = cars[0]
    car_id = car["CarID"]

    # Pick dates far from Siti's seeded booking (days +10 to +12)
    now = datetime.now(timezone.utc)
    start = now + timedelta(days=10)
    end = now + timedelta(days=12)

    # Check past date rejection on availability, filter, and booking
    past_start = now - timedelta(days=2)
    past_end = now + timedelta(days=1)
    past_avail = client.get(
        f"/api/cars/{car_id}/availability",
        params={"start_date": past_start.isoformat(), "end_date": past_end.isoformat()},
    )
    assert past_avail.status_code == 200
    assert past_avail.json()["available"] is False

    past_filter = client.get(
        "/api/cars",
        params={"start_date": past_start.isoformat(), "end_date": past_end.isoformat()},
    )
    assert past_filter.status_code == 400

    past_booking = client.post(
        "/api/bookings",
        headers=cust_headers,
        json={"CarID": car_id, "StartDate": past_start.isoformat(), "EndDate": past_end.isoformat()},
    )
    assert past_booking.status_code == 400

    # Check availability
    avail = client.get(
        f"/api/cars/{car_id}/availability",
        params={"start_date": start.isoformat(), "end_date": end.isoformat()},
    )
    assert avail.status_code == 200
    assert avail.json()["available"] is True
    assert avail.json()["duration_days"] == 2
    assert avail.json()["estimated_total"] == 900000.0

    # Create booking
    bk_res = client.post(
        "/api/bookings",
        headers=cust_headers,
        json={"CarID": car_id, "StartDate": start.isoformat(), "EndDate": end.isoformat(), "Notes": "Test trip"},
    )
    assert bk_res.status_code == 201, bk_res.text
    booking = bk_res.json()
    booking_id = booking["BookingID"]
    assert booking["Status"] == "Pending"
    assert booking["TotalPrice"] == 900000.0

    # Conflict check: overlapping date on same car must return 409 Conflict
    conflict_res = client.post(
        "/api/bookings",
        headers=cust_headers,
        json={
            "CarID": car_id,
            "StartDate": (start + timedelta(hours=12)).isoformat(),
            "EndDate": (end + timedelta(days=1)).isoformat(),
        },
    )
    assert conflict_res.status_code == 409

    # Admin cannot confirm before payment is verified
    premature_confirm = client.post(f"/api/bookings/{booking_id}/confirm", headers=admin_headers)
    assert premature_confirm.status_code == 400

    # Customer submits payment
    pay_res = client.post(
        "/api/payments",
        headers=cust_headers,
        data={"BookingID": booking_id, "Amount": 900000.0, "PaymentMethod": "QRIS", "PaymentType": "Rental"},
        files=proof(),
    )
    assert pay_res.status_code == 201, pay_res.text
    payment_id = pay_res.json()["PaymentID"]
    assert pay_res.json()["Status"] == "Pending"

    # Admin verifies payment -> ReceiptNumber generated
    ver_pay = client.patch(
        f"/api/payments/{payment_id}/verify",
        headers=admin_headers,
        json={"Status": "Verified", "Notes": "OK"},
    )
    assert ver_pay.status_code == 200
    assert ver_pay.json()["Status"] == "Verified"
    assert ver_pay.json()["ReceiptNumber"].startswith("RCP-")

    # Customer can fetch official receipt
    rcp = client.get(f"/api/payments/{payment_id}/receipt", headers=cust_headers)
    assert rcp.status_code == 200
    assert rcp.json()["ReceiptNumber"] == ver_pay.json()["ReceiptNumber"]

    # Admin confirms booking
    conf = client.post(f"/api/bookings/{booking_id}/confirm", headers=admin_headers)
    assert conf.status_code == 200
    assert conf.json()["Status"] == "Confirmed"

    # Admin hands over unit (Pickup)
    pickup = client.post(f"/api/bookings/{booking_id}/pickup", headers=admin_headers)
    assert pickup.status_code == 200
    assert pickup.json()["Status"] == "PickedUp"
    assert client.get(f"/api/cars/{car_id}").json()["Status"] == "Rented"

    # Admin processes Return 2 days late + 100k damage fee
    actual_return = end + timedelta(days=2)
    ret = client.post(
        f"/api/bookings/{booking_id}/return",
        headers=admin_headers,
        json={
            "ActualReturnDate": actual_return.isoformat(),
            "DamageFee": 100000,
            "SendToMaintenance": False,
            "Notes": "Terlambat 2 hari, baret ringan",
        },
    )
    assert ret.status_code == 200, ret.text
    ret_data = ret.json()
    assert ret_data["Status"] == "Returned"
    assert ret_data["LateDays"] == 2
    # 2 * 450000 * 1.5 + 100000 = 1,350,000 + 100,000 = 1,450,000
    assert ret_data["PenaltyAmount"] == 1450000.0

    # Customer pays penalty & Admin verifies
    pen_pay = client.post(
        "/api/payments",
        headers=cust_headers,
        data={"BookingID": booking_id, "PaymentMethod": "Bank Transfer", "PaymentType": "Penalty"},
        files=proof(),
    )
    assert pen_pay.status_code == 201
    pen_ver = client.patch(
        f"/api/payments/{pen_pay.json()['PaymentID']}/verify",
        headers=admin_headers,
        json={"Status": "Verified"},
    )
    assert pen_ver.status_code == 200
    assert pen_ver.json()["ReceiptNumber"].startswith("RCP-")


def test_document_upload_verify_and_maintenance_block(client: TestClient):
    cust_auth = login_as(client, "siti@example.com", "customer123")
    cust_headers = {"Authorization": f"Bearer {cust_auth['access_token']}"}
    admin_auth = login_as(client, "admin@rentcar.id", "admin123")
    admin_headers = {"Authorization": f"Bearer {admin_auth['access_token']}"}

    # Upload verification document
    files = {"file": ("sim_siti.png", io.BytesIO(b"\x89PNG\r\n\x1a\nfake"), "image/png")}
    up = client.post(
        "/api/documents/upload",
        headers=cust_headers,
        data={"document_type": "SIM A", "document_number": "9988776655"},
        files=files,
    )
    assert up.status_code == 201, up.text
    doc_id = up.json()["DocumentID"]
    assert up.json()["Status"] == "Pending"

    # Admin verifies doc
    ver = client.patch(
        f"/api/documents/{doc_id}/verify",
        headers=admin_headers,
        json={"Status": "Verified", "Notes": "Valid"},
    )
    assert ver.status_code == 200
    assert ver.json()["Status"] == "Verified"

    # Booking a Maintenance car (Suzuki Ertiga) must be rejected
    maint_cars = client.get("/api/cars?status=Maintenance").json()
    assert len(maint_cars) >= 1
    now = datetime.now(timezone.utc)
    blocked = client.post(
        "/api/bookings",
        headers=cust_headers,
        json={
            "CarID": maint_cars[0]["CarID"],
            "StartDate": (now + timedelta(days=20)).isoformat(),
            "EndDate": (now + timedelta(days=22)).isoformat(),
        },
    )
    assert blocked.status_code == 409

    # Admin dashboard summary works
    dash = client.get("/api/dashboard/summary", headers=admin_headers)
    assert dash.status_code == 200
    assert dash.json()["fleet"]["total"] == 8


def _future_range(days_from_now: int = 30, length: int = 2):
    now = datetime.now(timezone.utc)
    return (now + timedelta(days=days_from_now)).isoformat(), (now + timedelta(days=days_from_now + length)).isoformat()


def test_admin_cannot_create_booking_or_payment(client: TestClient):
    admin = login_as(client, "admin@rentcar.id", "admin123")
    headers = {"Authorization": f"Bearer {admin['access_token']}"}
    car_id = client.get("/api/cars?search=Avanza").json()[0]["CarID"]
    start, end = _future_range()
    res = client.post("/api/bookings", headers=headers, json={"CarID": car_id, "StartDate": start, "EndDate": end})
    assert res.status_code == 403

    res = client.post(
        "/api/payments", headers=headers, data={"BookingID": 1, "PaymentMethod": "QRIS", "PaymentType": "Rental"}, files=proof()
    )
    assert res.status_code == 403

    # Admin tetap bisa menambah & menghapus mobil
    created = client.post(
        "/api/cars",
        headers=headers,
        json={"Brand": "Test", "Model": "Del", "Year": 2024, "PlateNumber": "B 111 DEL", "PricePerDay": 300000},
    )
    assert created.status_code == 201
    assert client.delete(f"/api/cars/{created.json()['CarID']}", headers=headers).status_code == 200


def test_payment_proof_is_mandatory_and_unfinished_payment_can_continue(client: TestClient):
    cust = login_as(client, "budi@example.com", "customer123")
    ch = {"Authorization": f"Bearer {cust['access_token']}"}
    admin = login_as(client, "admin@rentcar.id", "admin123")
    ah = {"Authorization": f"Bearer {admin['access_token']}"}
    car_id = client.get("/api/cars?search=Avanza").json()[0]["CarID"]
    start, end = _future_range(40)
    booking = client.post("/api/bookings", headers=ch, json={"CarID": car_id, "StartDate": start, "EndDate": end}).json()
    bid = booking["BookingID"]

    # Tanpa file bukti -> ditolak (422 karena field file wajib)
    no_file = client.post("/api/payments", headers=ch, data={"BookingID": bid, "PaymentMethod": "QRIS", "PaymentType": "Rental"})
    assert no_file.status_code == 422
    # Format salah -> 400
    bad = client.post(
        "/api/payments",
        headers=ch,
        data={"BookingID": bid, "PaymentMethod": "QRIS", "PaymentType": "Rental"},
        files={"file": ("x.exe", io.BytesIO(b"abc"), "application/octet-stream")},
    )
    assert bad.status_code == 400
    # Tidak ada pembayaran yang tersimpan dari percobaan gagal
    assert client.get(f"/api/payments?booking_id={bid}", headers=ch).json() == []

    ok = client.post(
        "/api/payments", headers=ch, data={"BookingID": bid, "PaymentMethod": "QRIS", "PaymentType": "Rental"}, files=proof()
    )
    assert ok.status_code == 201 and ok.json()["ProofFile"]

    # Pembayaran ganda saat masih menunggu verifikasi ditolak
    dup = client.post(
        "/api/payments", headers=ch, data={"BookingID": bid, "PaymentMethod": "QRIS", "PaymentType": "Rental"}, files=proof()
    )
    assert dup.status_code == 409


def test_legacy_payment_without_proof_can_be_completed_but_not_verified(client: TestClient):
    from app.models import Payment

    # Buat pembayaran lama tanpa bukti lewat session test (data lama dari versi sebelumnya)
    override = client.app.dependency_overrides[__import__("app.database", fromlist=["get_db"]).get_db]
    session = next(override())
    p = session.query(Payment).filter(Payment.TransactionID == "TRX-20261204-0003").first()
    p.ProofFile = None
    session.commit()
    pid = p.PaymentID
    session.close()

    cust = login_as(client, "siti@example.com", "customer123")
    ch = {"Authorization": f"Bearer {cust['access_token']}"}
    admin = login_as(client, "admin@rentcar.id", "admin123")
    ah = {"Authorization": f"Bearer {admin['access_token']}"}

    blocked = client.patch(f"/api/payments/{pid}/verify", headers=ah, json={"Status": "Verified"})
    assert blocked.status_code == 400

    cont = client.post(f"/api/payments/upload-proof/{pid}", headers=ch, files=proof())
    assert cont.status_code == 200 and cont.json()["ProofFile"]
    assert client.patch(f"/api/payments/{pid}/verify", headers=ah, json={"Status": "Verified"}).status_code == 200


def test_booking_requires_verification_document(client: TestClient):
    client.post(
        "/api/auth/register",
        json={"Name": "Tanpa Dok", "Email": "nodoc@example.com", "Age": 30, "PhoneNumber": "081234567890", "Address": "Jakarta Selatan", "Password": "password123"},
    )
    auth = login_as(client, "nodoc@example.com", "password123")
    headers = {"Authorization": f"Bearer {auth['access_token']}"}
    car_id = client.get("/api/cars?search=Avanza").json()[0]["CarID"]
    start, end = _future_range(50)
    res = client.post("/api/bookings", headers=headers, json={"CarID": car_id, "StartDate": start, "EndDate": end})
    assert res.status_code == 400


def test_admin_can_upload_car_image_and_set_availability(client: TestClient):
    admin = login_as(client, "admin@rentcar.id", "admin123")
    ah = {"Authorization": f"Bearer {admin['access_token']}"}
    cust = login_as(client, "budi@example.com", "customer123")
    ch = {"Authorization": f"Bearer {cust['access_token']}"}
    car_id = client.get("/api/cars?status=Available").json()[0]["CarID"]

    up = client.post(f"/api/cars/{car_id}/image", headers=ah, files={"file": ("foto.png", io.BytesIO(b"\x89PNG\r\n\x1a\nimg"), "image/png")})
    assert up.status_code == 200 and up.json()["ImageUrl"].startswith("/uploads/car_")
    bad = client.post(f"/api/cars/{car_id}/image", headers=ah, files={"file": ("x.gif", io.BytesIO(b"GIF89a"), "image/gif")})
    assert bad.status_code == 400
    assert client.post(f"/api/cars/{car_id}/image", headers=ch, files={"file": ("foto.png", io.BytesIO(b"x"), "image/png")}).status_code == 403

    # Tandai sedang diperbaiki -> tidak bisa dipesan; kembalikan Available -> bisa lagi
    m = client.patch(f"/api/cars/{car_id}/status", headers=ah, json={"Status": "Maintenance", "MaintenanceDescription": "Ganti oli"})
    assert m.json()["Status"] == "Maintenance"
    a = client.patch(f"/api/cars/{car_id}/status", headers=ah, json={"Status": "Available"})
    assert a.json()["Status"] == "Available"
    # bersihkan file hasil tes
    from pathlib import Path
    from app.config import UPLOAD_DIR
    for f in Path(UPLOAD_DIR).glob("car_*"):
        f.unlink()


# ---------------------------------------------------------------------------
# Batas waktu unggah bukti pembayaran
# ---------------------------------------------------------------------------

def _session(client: TestClient):
    override = client.app.dependency_overrides[__import__("app.database", fromlist=["get_db"]).get_db]
    return next(override())


def _new_booking(client: TestClient, ch: dict, days_from_now: int = 50) -> dict:
    car_id = client.get("/api/cars?search=Avanza").json()[0]["CarID"]
    start, end = _future_range(days_from_now)
    res = client.post("/api/bookings", headers=ch, json={"CarID": car_id, "StartDate": start, "EndDate": end})
    assert res.status_code == 201, res.text
    return res.json()


def test_booking_gets_payment_deadline_and_proof_can_be_uploaded_later(client: TestClient):
    cust = login_as(client, "budi@example.com", "customer123")
    ch = {"Authorization": f"Bearer {cust['access_token']}"}
    booking = _new_booking(client, ch)

    assert booking["PaymentDeadline"] is not None
    assert booking["ProofSubmitted"] is False

    # Bukti diunggah belakangan (setelah booking selesai) -> diterima sebelum batas waktu
    ok = client.post("/api/payments", headers=ch, data={"BookingID": booking["BookingID"], "PaymentMethod": "QRIS", "PaymentType": "Rental"}, files=proof())
    assert ok.status_code == 201
    refreshed = client.get(f"/api/bookings/{booking['BookingID']}", headers=ch).json()
    assert refreshed["ProofSubmitted"] is True


def test_overdue_booking_without_proof_is_cancelled_and_upload_blocked(client: TestClient):
    from app.models import Booking

    cust = login_as(client, "budi@example.com", "customer123")
    ch = {"Authorization": f"Bearer {cust['access_token']}"}
    booking = _new_booking(client, ch)
    bid = booking["BookingID"]

    session = _session(client)
    b = session.query(Booking).filter(Booking.BookingID == bid).first()
    b.PaymentDeadline = datetime.now(timezone.utc) - timedelta(minutes=1)
    session.commit()
    session.close()

    late = client.post("/api/payments", headers=ch, data={"BookingID": bid, "PaymentMethod": "QRIS", "PaymentType": "Rental"}, files=proof())
    assert late.status_code == 400
    assert "Batas waktu" in late.json()["detail"]
    assert client.get(f"/api/bookings/{bid}", headers=ch).json()["Status"] == "Cancelled"


def test_overdue_booking_with_submitted_proof_is_not_cancelled(client: TestClient):
    from app.models import Booking

    cust = login_as(client, "budi@example.com", "customer123")
    ch = {"Authorization": f"Bearer {cust['access_token']}"}
    booking = _new_booking(client, ch, days_from_now=60)
    bid = booking["BookingID"]
    assert client.post("/api/payments", headers=ch, data={"BookingID": bid, "PaymentMethod": "QRIS", "PaymentType": "Rental"}, files=proof()).status_code == 201

    session = _session(client)
    b = session.query(Booking).filter(Booking.BookingID == bid).first()
    b.PaymentDeadline = datetime.now(timezone.utc) - timedelta(hours=2)
    session.commit()
    session.close()

    # Bukti sudah masuk -> booking tetap Pending menunggu Admin, bukan dibatalkan
    assert client.get(f"/api/bookings/{bid}", headers=ch).json()["Status"] == "Pending"


def test_rejected_proof_extends_deadline(client: TestClient):
    from app.models import Booking

    cust = login_as(client, "budi@example.com", "customer123")
    ch = {"Authorization": f"Bearer {cust['access_token']}"}
    admin = login_as(client, "admin@rentcar.id", "admin123")
    ah = {"Authorization": f"Bearer {admin['access_token']}"}
    booking = _new_booking(client, ch, days_from_now=70)
    bid = booking["BookingID"]
    pay = client.post("/api/payments", headers=ch, data={"BookingID": bid, "PaymentMethod": "QRIS", "PaymentType": "Rental"}, files=proof()).json()

    session = _session(client)
    b = session.query(Booking).filter(Booking.BookingID == bid).first()
    b.PaymentDeadline = datetime.now(timezone.utc) + timedelta(minutes=5)
    session.commit()
    session.close()

    rej = client.patch(f"/api/payments/{pay['PaymentID']}/verify", headers=ah, json={"Status": "Rejected", "Notes": "Buram"})
    assert rej.status_code == 200
    new_deadline = client.get(f"/api/bookings/{bid}", headers=ch).json()["PaymentDeadline"]
    assert new_deadline is not None

    again = client.post("/api/payments", headers=ch, data={"BookingID": bid, "PaymentMethod": "QRIS", "PaymentType": "Rental"}, files=proof())
    assert again.status_code == 201


def test_ensure_schema_adds_missing_deadline_column(tmp_path: Path, monkeypatch):
    import sqlite3

    from sqlalchemy import create_engine, inspect

    import app.database as database

    db_file = tmp_path / "old.db"
    conn = sqlite3.connect(db_file)
    conn.execute('CREATE TABLE "Booking" ("BookingID" INTEGER PRIMARY KEY, "Status" VARCHAR(30))')
    conn.commit()
    conn.close()

    old_engine = create_engine(f"sqlite:///{db_file.as_posix()}")
    monkeypatch.setattr(database, "engine", old_engine)
    monkeypatch.setattr(database, "DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    database.ensure_schema()
    assert "PaymentDeadline" in {c["name"] for c in inspect(old_engine).get_columns("Booking")}
    database.ensure_schema()  # idempoten
