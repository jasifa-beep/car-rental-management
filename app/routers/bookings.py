from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_admin, require_customer
from app.database import get_db
from app.models import Booking, Car, User, VerificationDocument
from app.schemas import BookingCreateRequest, BookingOut, BookingReturnRequest
from app.services.booking_service import (
    calculate_duration_days,
    booking_rental_settled_or_submitted,
    cancel_booking,
    check_car_availability,
    compute_payment_deadline,
    confirm_booking,
    ensure_utc,
    expire_unpaid_bookings,
    pickup_booking,
    return_booking,
    validate_start_not_in_past,
)

router = APIRouter(prefix="/api/bookings", tags=["Bookings"])


def serialize_booking(b: Booking) -> dict:
    days = max(1, (ensure_utc(b.EndDate) - ensure_utc(b.StartDate)).days)
    try:
        days = calculate_duration_days(b.StartDate, b.EndDate)
    except Exception:
        pass

    paid_verified = sum(p.Amount for p in b.payments if p.Status == "Verified")
    has_pending = any(p.Status == "Pending" for p in b.payments)
    total_due = round(b.TotalPrice + (b.PenaltyAmount or 0.0), 2)
    if paid_verified >= total_due and total_due > 0:
        pay_summary = "Paid"
    elif has_pending:
        pay_summary = "Pending Verification"
    elif paid_verified > 0:
        pay_summary = "Partial / Penalty Due"
    else:
        pay_summary = "Unpaid"

    return {
        "BookingID": b.BookingID,
        "UserID": b.UserID,
        "CarID": b.CarID,
        "BookingDate": b.BookingDate,
        "StartDate": b.StartDate,
        "EndDate": b.EndDate,
        "TotalPrice": b.TotalPrice,
        "Status": b.Status,
        "PickedUpAt": b.PickedUpAt,
        "ActualReturnDate": b.ActualReturnDate,
        "LateDays": b.LateDays or 0,
        "PenaltyAmount": b.PenaltyAmount or 0.0,
        "Notes": b.Notes,
        "UserName": b.user.Name if b.user else None,
        "UserEmail": b.user.Email if b.user else None,
        "CarBrand": b.car.Brand if b.car else None,
        "CarModel": b.car.Model if b.car else None,
        "CarPlateNumber": b.car.PlateNumber if b.car else None,
        "CarPricePerDay": b.car.PricePerDay if b.car else None,
        "DurationDays": days,
        "PaidAmount": round(paid_verified, 2),
        "PaymentStatusSummary": pay_summary,
        "PaymentDeadline": b.PaymentDeadline,
        "ProofSubmitted": booking_rental_settled_or_submitted(b),
    }


@router.get("", response_model=list[BookingOut])
def list_bookings(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin sees all bookings; Customer sees only their own bookings."""
    expire_unpaid_bookings(db)  # batalkan otomatis booking yang lewat batas unggah bukti bayar
    query = db.query(Booking)
    if current_user.RoleID != 1:
        query = query.filter(Booking.UserID == current_user.UserID)

    if status_filter:
        query = query.filter(Booking.Status == status_filter)

    if search:
        term = f"%{search.strip()}%"
        query = query.join(Booking.user).join(Booking.car).filter(
            or_(
                User.Name.ilike(term),
                User.Email.ilike(term),
                Car.Brand.ilike(term),
                Car.Model.ilike(term),
                Car.PlateNumber.ilike(term),
            )
        )

    bookings = query.order_by(Booking.BookingDate.desc()).all()
    return [serialize_booking(b) for b in bookings]


@router.get("/{booking_id}", response_model=BookingOut)
def get_booking(
    booking_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    expire_unpaid_bookings(db)
    booking = db.query(Booking).filter(Booking.BookingID == booking_id).first()
    if not booking:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking tidak ditemukan.")
    if current_user.RoleID != 1 and booking.UserID != current_user.UserID:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Tidak diizinkan mengakses booking ini.")
    return serialize_booking(booking)


@router.post("", response_model=BookingOut, status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: BookingCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_customer),
):
    """DFD 3.1 - 3.2: Validate availability, calculate TotalPrice, and save Pending booking. Customer only (Admin tidak bisa memesan)."""
    car = db.query(Car).filter(Car.CarID == payload.CarID).first()
    if not car:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mobil tidak ditemukan.")

    has_document = (
        db.query(VerificationDocument)
        .filter(VerificationDocument.UserID == current_user.UserID, VerificationDocument.Status != "Rejected")
        .first()
        is not None
    )
    if not has_document:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Dokumen verifikasi (KTP/SIM) wajib diunggah sebelum memesan mobil.",
        )

    validate_start_not_in_past(payload.StartDate)
    avail = check_car_availability(db, car, payload.StartDate, payload.EndDate)
    if not avail["available"]:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=avail["reason"])

    booking = Booking(
        UserID=current_user.UserID,
        CarID=car.CarID,
        StartDate=ensure_utc(payload.StartDate),
        EndDate=ensure_utc(payload.EndDate),
        TotalPrice=avail["estimated_total"],
        Status="Pending",
        Notes=payload.Notes.strip() if payload.Notes else None,
        PaymentDeadline=compute_payment_deadline(),
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)
    return serialize_booking(booking)


@router.post("/{booking_id}/confirm", response_model=BookingOut)
def admin_confirm_booking(
    booking_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """DFD 3.3 Confirm Booking: Admin confirms pending booking after verification."""
    booking = db.query(Booking).filter(Booking.BookingID == booking_id).first()
    if not booking:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking tidak ditemukan.")
    updated = confirm_booking(db, booking)
    return serialize_booking(updated)


@router.post("/{booking_id}/pickup", response_model=BookingOut)
def admin_pickup_booking(
    booking_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Operational pickup transition: Confirmed -> PickedUp."""
    booking = db.query(Booking).filter(Booking.BookingID == booking_id).first()
    if not booking:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking tidak ditemukan.")
    updated = pickup_booking(db, booking)
    return serialize_booking(updated)


@router.post("/{booking_id}/return", response_model=BookingOut)
def admin_return_booking(
    booking_id: int,
    payload: BookingReturnRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Operational return transition: PickedUp -> Returned + automatic late penalty calculation."""
    booking = db.query(Booking).filter(Booking.BookingID == booking_id).first()
    if not booking:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking tidak ditemukan.")
    updated = return_booking(
        db=db,
        booking=booking,
        actual_return_date=payload.ActualReturnDate,
        damage_fee=payload.DamageFee,
        send_to_maintenance=payload.SendToMaintenance,
        notes=payload.Notes,
    )
    return serialize_booking(updated)


@router.post("/{booking_id}/cancel", response_model=BookingOut)
def cancel_user_booking(
    booking_id: int,
    reason: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Class Diagram cancelBooking(): Customer (own) or Admin can cancel Pending/Confirmed booking."""
    booking = db.query(Booking).filter(Booking.BookingID == booking_id).first()
    if not booking:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking tidak ditemukan.")
    if current_user.RoleID != 1 and booking.UserID != current_user.UserID:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Tidak diizinkan membatalkan booking ini.")
    updated = cancel_booking(db, booking, reason=reason)
    return serialize_booking(updated)
