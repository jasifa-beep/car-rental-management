import math
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.config import LATE_PENALTY_MULTIPLIER, PAYMENT_DEADLINE_HOURS
from app.models import Booking, Car, MaintenanceRecord, Payment, VerificationDocument

ACTIVE_BOOKING_STATUSES = ("Pending", "Confirmed", "PickedUp")


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def calculate_duration_days(start_date: datetime, end_date: datetime) -> int:
    start = ensure_utc(start_date)
    end = ensure_utc(end_date)
    if end <= start:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tanggal selesai sewa (EndDate) harus lebih besar dari tanggal mulai (StartDate).",
        )
    seconds = (end - start).total_seconds()
    return max(1, math.ceil(seconds / 86400))


def calculate_total_price(price_per_day: float, start_date: datetime, end_date: datetime) -> tuple[int, float]:
    days = calculate_duration_days(start_date, end_date)
    return days, round(days * price_per_day, 2)


def validate_start_not_in_past(start_date: datetime, tolerance_minutes: int = 2) -> None:
    start = ensure_utc(start_date)
    min_allowed = datetime.now(timezone.utc) - timedelta(minutes=tolerance_minutes)
    if start < min_allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tanggal mulai sewa (StartDate) tidak boleh berada di masa lalu.",
        )


def find_conflicting_bookings(
    db: Session,
    car_id: int,
    start_date: datetime,
    end_date: datetime,
    exclude_booking_id: Optional[int] = None,
) -> list[Booking]:
    start = ensure_utc(start_date)
    end = ensure_utc(end_date)
    query = db.query(Booking).filter(
        Booking.CarID == car_id,
        Booking.Status.in_(ACTIVE_BOOKING_STATUSES),
    )
    if exclude_booking_id is not None:
        query = query.filter(Booking.BookingID != exclude_booking_id)

    candidates = query.order_by(Booking.StartDate.asc()).all()
    return [
        b
        for b in candidates
        if ensure_utc(b.StartDate) < end and ensure_utc(b.EndDate) > start
    ]


def check_car_availability(
    db: Session,
    car: Car,
    start_date: datetime,
    end_date: datetime,
    exclude_booking_id: Optional[int] = None,
) -> dict:
    days, estimated_total = calculate_total_price(car.PricePerDay, start_date, end_date)
    expire_unpaid_bookings(db)  # lepaskan jadwal booking yang kedaluwarsa agar mobil bisa dipesan lagi
    start = ensure_utc(start_date)
    min_allowed = datetime.now(timezone.utc) - timedelta(minutes=2)
    if start < min_allowed:
        return {
            "available": False,
            "reason": "Tanggal mulai sewa (StartDate) tidak boleh di masa lalu (sebelum waktu saat ini).",
            "duration_days": days,
            "estimated_total": estimated_total,
            "conflicts": [],
        }

    if car.Status == "Maintenance":
        return {
            "available": False,
            "reason": f"Mobil {car.Brand} {car.Model} sedang dalam perawatan (Maintenance).",
            "duration_days": days,
            "estimated_total": estimated_total,
            "conflicts": [],
        }

    conflicts = find_conflicting_bookings(db, car.CarID, start_date, end_date, exclude_booking_id)
    if conflicts:
        conflict_text = ", ".join(
            f"Booking #{b.BookingID} ({ensure_utc(b.StartDate).strftime('%d %b %Y %H:%M')} - {ensure_utc(b.EndDate).strftime('%d %b %Y %H:%M')} UTC)"
            for b in conflicts
        )
        return {
            "available": False,
            "reason": f"Jadwal sewa bentrok dengan pemesanan aktif: {conflict_text}. Pilih tanggal di luar rentang tersebut.",
            "duration_days": days,
            "estimated_total": estimated_total,
            "conflicts": [
                {
                    "BookingID": b.BookingID,
                    "StartDate": ensure_utc(b.StartDate).isoformat(),
                    "EndDate": ensure_utc(b.EndDate).isoformat(),
                    "Status": b.Status,
                }
                for b in conflicts
            ],
        }

    return {
        "available": True,
        "reason": "Mobil tersedia untuk rentang tanggal yang dipilih.",
        "duration_days": days,
        "estimated_total": estimated_total,
        "conflicts": [],
    }


def sync_car_status_from_bookings(db: Session, car: Car) -> None:
    """Keep Car.Status synchronized with active operational state unless Maintenance."""
    if car.Status == "Maintenance":
        return
    has_picked_up = (
        db.query(Booking)
        .filter(Booking.CarID == car.CarID, Booking.Status == "PickedUp")
        .first()
        is not None
    )
    if has_picked_up:
        car.Status = "Rented"
        return
    has_confirmed = (
        db.query(Booking)
        .filter(Booking.CarID == car.CarID, Booking.Status == "Confirmed")
        .first()
        is not None
    )
    if has_confirmed:
        car.Status = "Booked"
        return
    car.Status = "Available"


def confirm_booking(db: Session, booking: Booking) -> Booking:
    """DFD 3.3 Confirm Booking: Pending -> Confirmed."""
    if booking.Status != "Pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Booking berstatus '{booking.Status}' tidak dapat dikonfirmasi (harus 'Pending').",
        )
    # Require customer to have at least one uploaded verification document (not all rejected)
    docs = db.query(VerificationDocument).filter(VerificationDocument.UserID == booking.UserID).all()
    if not docs:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Customer belum mengunggah dokumen verifikasi (KTP/SIM).",
        )
    has_verified_doc = any(d.Status == "Verified" for d in docs)
    if not has_verified_doc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Dokumen verifikasi customer belum berstatus 'Verified'. Verifikasi dokumen terlebih dahulu.",
        )

    verified_rental_paid = sum(
        p.Amount for p in booking.payments if p.Status == "Verified" and p.PaymentType == "Rental"
    )
    if verified_rental_paid < booking.TotalPrice:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pembayaran rental belum terverifikasi lunas. Verifikasi pembayaran terlebih dahulu.",
        )

    booking.Status = "Confirmed"
    sync_car_status_from_bookings(db, booking.car)
    db.commit()
    db.refresh(booking)
    return booking


def pickup_booking(db: Session, booking: Booking) -> Booking:
    """Confirmed -> PickedUp (mobil diserahkan ke customer)."""
    if booking.Status != "Confirmed":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Pengambilan hanya berlaku untuk booking berstatus 'Confirmed' (saat ini '{booking.Status}').",
        )
    if booking.car.Status == "Maintenance":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mobil sedang dalam status Maintenance dan tidak dapat diserahkan.",
        )
    booking.Status = "PickedUp"
    booking.PickedUpAt = datetime.now(timezone.utc)
    booking.car.Status = "Rented"
    db.commit()
    db.refresh(booking)
    return booking


def return_booking(
    db: Session,
    booking: Booking,
    actual_return_date: Optional[datetime] = None,
    damage_fee: float = 0.0,
    send_to_maintenance: bool = False,
    notes: Optional[str] = None,
) -> Booking:
    """PickedUp -> Returned with automatic late-days and penalty calculation."""
    if booking.Status != "PickedUp":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Pengembalian hanya berlaku untuk booking berstatus 'PickedUp' (saat ini '{booking.Status}').",
        )
    returned_at = ensure_utc(actual_return_date) if actual_return_date else datetime.now(timezone.utc)
    scheduled_end = ensure_utc(booking.EndDate)

    late_days = 0
    late_penalty = 0.0
    if returned_at > scheduled_end:
        late_seconds = (returned_at - scheduled_end).total_seconds()
        late_days = math.ceil(late_seconds / 86400)
        late_penalty = round(late_days * booking.car.PricePerDay * LATE_PENALTY_MULTIPLIER, 2)

    total_penalty = round(late_penalty + damage_fee, 2)
    booking.ActualReturnDate = returned_at
    booking.LateDays = late_days
    booking.PenaltyAmount = total_penalty
    booking.Status = "Returned"
    if notes:
        booking.Notes = f"{booking.Notes} | Return: {notes}" if booking.Notes else f"Return: {notes}"

    if send_to_maintenance:
        booking.car.Status = "Maintenance"
        db.add(
            MaintenanceRecord(
                CarID=booking.car.CarID,
                Description=notes or f"Pemeriksaan/perbaikan pasca pengembalian Booking #{booking.BookingID}",
                Cost=damage_fee,
                Status="In Progress",
            )
        )
    else:
        sync_car_status_from_bookings(db, booking.car)

    db.commit()
    db.refresh(booking)
    return booking


def cancel_booking(db: Session, booking: Booking, reason: Optional[str] = None) -> Booking:
    """Pending/Confirmed -> Cancelled."""
    if booking.Status not in ("Pending", "Confirmed"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Booking berstatus '{booking.Status}' tidak dapat dibatalkan.",
        )
    booking.Status = "Cancelled"
    if reason:
        booking.Notes = f"{booking.Notes} | Cancelled: {reason}" if booking.Notes else f"Cancelled: {reason}"
    sync_car_status_from_bookings(db, booking.car)
    db.commit()
    db.refresh(booking)
    return booking


# ---------------------------------------------------------------------------
# Batas waktu unggah bukti pembayaran
# ---------------------------------------------------------------------------

def compute_payment_deadline(from_time: Optional[datetime] = None) -> datetime:
    """Batas akhir unggah bukti bayar = waktu booking + PAYMENT_DEADLINE_HOURS."""
    base = ensure_utc(from_time) if from_time else datetime.now(timezone.utc)
    return base + timedelta(hours=PAYMENT_DEADLINE_HOURS)


def booking_rental_settled_or_submitted(booking: Booking) -> bool:
    """True bila sewa sudah terverifikasi, atau bukti bayar sudah dikirim dan menunggu Admin."""
    for p in booking.payments:
        if p.PaymentType != "Rental":
            continue
        if p.Status == "Verified":
            return True
        if p.Status == "Pending" and p.ProofFile:
            return True
    return False


def is_payment_deadline_passed(booking: Booking, now: Optional[datetime] = None) -> bool:
    if booking.PaymentDeadline is None:
        return False
    return ensure_utc(booking.PaymentDeadline) < (now or datetime.now(timezone.utc))


def expire_booking_if_overdue(db: Session, booking: Booking, now: Optional[datetime] = None) -> bool:
    """Batalkan booking Pending yang melewati batas unggah bukti dan belum punya bukti. Return True bila dibatalkan."""
    if booking.Status != "Pending" or not is_payment_deadline_passed(booking, now):
        return False
    if booking_rental_settled_or_submitted(booking):
        return False  # bukti sudah masuk, tinggal menunggu verifikasi Admin

    booking.Status = "Cancelled"
    reason = "Dibatalkan otomatis: bukti pembayaran tidak diunggah sebelum batas waktu."
    booking.Notes = f"{booking.Notes} | {reason}" if booking.Notes else reason
    for p in booking.payments:
        if p.Status == "Pending" and not p.ProofFile:
            p.Status = "Rejected"
            p.Notes = "Ditutup otomatis: melewati batas waktu unggah bukti."
    sync_car_status_from_bookings(db, booking.car)
    db.commit()
    return True


def expire_unpaid_bookings(db: Session) -> int:
    """Sapu semua booking Pending yang lewat batas waktu. Dipanggil berkala dan sebelum cek jadwal/booking."""
    now = datetime.now(timezone.utc)
    candidates = (
        db.query(Booking)
        .filter(Booking.Status == "Pending", Booking.PaymentDeadline.isnot(None))
        .all()
    )
    cancelled = 0
    for booking in candidates:
        if expire_booking_if_overdue(db, booking, now):
            cancelled += 1
    return cancelled
