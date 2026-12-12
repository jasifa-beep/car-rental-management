import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_admin, require_customer
from app.config import UPLOAD_DIR
from app.database import get_db
from app.models import Booking, Car, Payment, User
from app.config import PAYMENT_DEADLINE_HOURS
from app.schemas import PaymentOut, PaymentVerifyRequest
from app.services.booking_service import expire_booking_if_overdue, is_payment_deadline_passed

router = APIRouter(prefix="/api/payments", tags=["Payments"])

PROOF_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".pdf"}
MAX_PROOF_BYTES = 5 * 1024 * 1024


async def _read_proof(file: Optional[UploadFile]) -> tuple[bytes, str]:
    """Validate the mandatory payment proof and return (content, extension)."""
    if file is None or not (file.filename or "").strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Bukti pembayaran wajib diunggah.")
    ext = Path(file.filename).suffix.lower()
    if ext not in PROOF_EXTENSIONS:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Format bukti bayar tidak didukung. Gunakan PNG, JPG, WEBP, atau PDF.")
    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File bukti pembayaran tidak boleh kosong.")
    if len(content) > MAX_PROOF_BYTES:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ukuran bukti pembayaran maksimal 5 MB.")
    return content, ext


def _enforce_payment_deadline(db: Session, booking: Booking, payment_type: str) -> None:
    """Bukti bayar sewa hanya bisa diunggah sebelum Booking.PaymentDeadline."""
    if payment_type != "Rental" or booking.Status != "Pending":
        return
    if is_payment_deadline_passed(booking):
        expire_booking_if_overdue(db, booking)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Batas waktu unggah bukti pembayaran sudah terlewat. Silakan buat booking baru.",
        )


def _serialize_payment(p: Payment) -> dict:
    booking = p.booking
    customer_name = booking.user.Name if booking and booking.user else None
    car_label = f"{booking.car.Brand} {booking.car.Model} ({booking.car.PlateNumber})" if booking and booking.car else None
    return {
        "PaymentID": p.PaymentID,
        "BookingID": p.BookingID,
        "Amount": p.Amount,
        "TransactionID": p.TransactionID,
        "PaymentDate": p.PaymentDate,
        "Status": p.Status,
        "PaymentMethod": p.PaymentMethod,
        "PaymentType": p.PaymentType,
        "ProofFile": p.ProofFile,
        "ReceiptNumber": p.ReceiptNumber,
        "Notes": p.Notes,
        "VerifiedAt": p.VerifiedAt,
        "CustomerName": customer_name,
        "CarLabel": car_label,
    }


def _generate_transaction_id() -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    return f"TRX-{stamp}-{uuid.uuid4().hex[:6].upper()}"


def _generate_receipt_number(payment_id: int) -> str:
    year = datetime.now(timezone.utc).strftime("%Y")
    return f"RCP-{year}-{payment_id:04d}"


@router.get("", response_model=list[PaymentOut])
def list_payments(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    booking_id: Optional[int] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Customer sees own payments; Admin sees all payment records & reports."""
    query = db.query(Payment).join(Payment.booking)
    if current_user.RoleID != 1:
        query = query.filter(Booking.UserID == current_user.UserID)
    if status_filter:
        query = query.filter(Payment.Status == status_filter)
    if booking_id is not None:
        query = query.filter(Payment.BookingID == booking_id)
    if search:
        term = f"%{search.strip()}%"
        query = query.join(Booking.user).join(Booking.car).filter(
            or_(
                Payment.TransactionID.ilike(term),
                Payment.ReceiptNumber.ilike(term),
                User.Name.ilike(term),
                Car.Brand.ilike(term),
                Car.Model.ilike(term),
            )
        )
    payments = query.order_by(Payment.PaymentDate.desc()).all()
    return [_serialize_payment(p) for p in payments]


@router.post("", response_model=PaymentOut, status_code=status.HTTP_201_CREATED)
async def submit_payment(
    BookingID: int = Form(..., gt=0),
    PaymentMethod: str = Form("Bank Transfer", min_length=2, max_length=50),
    PaymentType: Literal["Rental", "Penalty"] = Form("Rental"),
    Amount: Optional[float] = Form(None, gt=0),
    TransactionID: Optional[str] = Form(None, max_length=100),
    Notes: Optional[str] = Form(None, max_length=500),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_customer),
):
    """DFD 4.1 Input Payment Data. Bukti pembayaran WAJIB: pembayaran dan bukti disimpan dalam satu langkah."""
    booking = db.query(Booking).filter(Booking.BookingID == BookingID).first()
    if not booking:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking tidak ditemukan.")
    if booking.UserID != current_user.UserID:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Tidak diizinkan membayar booking ini.")
    if booking.Status == "Cancelled":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Booking sudah dibatalkan.")
    _enforce_payment_deadline(db, booking, PaymentType)

    if PaymentType == "Rental":
        expected_amount = booking.TotalPrice
    else:
        if booking.PenaltyAmount <= 0:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Booking ini tidak memiliki tagihan denda.")
        expected_amount = booking.PenaltyAmount

    same_type = [p for p in booking.payments if p.PaymentType == PaymentType]
    if sum(p.Amount for p in same_type if p.Status == "Verified") >= expected_amount:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Tagihan {PaymentType} untuk booking ini sudah lunas.")
    open_payment = next((p for p in same_type if p.Status == "Pending"), None)
    if open_payment:
        detail = (
            f"Sudah ada pembayaran {PaymentType} ({open_payment.TransactionID}) yang menunggu verifikasi."
            if open_payment.ProofFile
            else f"Pembayaran {open_payment.TransactionID} belum memiliki bukti bayar. Lanjutkan dengan mengunggah bukti pada pembayaran tersebut."
        )
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)

    amount = Amount if Amount is not None else expected_amount
    if amount < expected_amount:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Nominal pembayaran kurang dari tagihan ({expected_amount:,.0f}).",
        )

    content, ext = await _read_proof(file)

    trx_id = TransactionID.strip() if TransactionID and TransactionID.strip() else _generate_transaction_id()
    if db.query(Payment).filter(Payment.TransactionID == trx_id).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"TransactionID '{trx_id}' sudah tercatat.")

    safe_name = f"pay_{uuid.uuid4().hex[:12]}{ext}"
    dest = Path(UPLOAD_DIR) / safe_name
    dest.write_bytes(content)
    try:
        payment = Payment(
            BookingID=booking.BookingID,
            Amount=round(amount, 2),
            TransactionID=trx_id,
            Status="Pending",
            PaymentMethod=PaymentMethod.strip(),
            PaymentType=PaymentType,
            ProofFile=f"/uploads/{safe_name}",
            Notes=Notes.strip() if Notes and Notes.strip() else None,
        )
        db.add(payment)
        db.commit()
    except Exception:
        db.rollback()
        dest.unlink(missing_ok=True)
        raise
    db.refresh(payment)
    return _serialize_payment(payment)


@router.post("/upload-proof/{payment_id}", response_model=PaymentOut)
async def upload_payment_proof(
    payment_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_customer),
):
    """Lengkapi / ganti bukti bayar pada pembayaran yang masih Pending (melanjutkan pembayaran yang belum selesai)."""
    payment = db.query(Payment).filter(Payment.PaymentID == payment_id).first()
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pembayaran tidak ditemukan.")
    if payment.booking.UserID != current_user.UserID:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Tidak diizinkan.")
    if payment.booking.Status == "Cancelled":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Booking sudah dibatalkan.")
    if payment.Status != "Pending":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Bukti hanya dapat diunggah untuk pembayaran berstatus Pending (saat ini '{payment.Status}').")
    _enforce_payment_deadline(db, payment.booking, payment.PaymentType)

    content, ext = await _read_proof(file)
    safe_name = f"pay_{payment_id}_{uuid.uuid4().hex[:8]}{ext}"
    (Path(UPLOAD_DIR) / safe_name).write_bytes(content)
    payment.ProofFile = f"/uploads/{safe_name}"
    db.commit()
    db.refresh(payment)
    return _serialize_payment(payment)


@router.patch("/{payment_id}/verify", response_model=PaymentOut)
def verify_payment(
    payment_id: int,
    payload: PaymentVerifyRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """DFD 4.2 Verify Payment & 4.3 Generate Receipt."""
    payment = db.query(Payment).filter(Payment.PaymentID == payment_id).first()
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Data pembayaran tidak ditemukan.")

    if payload.Status == "Verified" and not payment.ProofFile:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pembayaran tidak dapat diverifikasi karena customer belum mengunggah bukti bayar.",
        )

    payment.Status = payload.Status
    payment.VerifiedAt = datetime.now(timezone.utc)
    if payload.Notes:
        payment.Notes = payload.Notes.strip()

    if payload.Status == "Verified" and not payment.ReceiptNumber:
        payment.ReceiptNumber = _generate_receipt_number(payment.PaymentID)

    # Bukti ditolak: beri customer kesempatan penuh untuk mengunggah ulang.
    if payload.Status == "Rejected" and payment.PaymentType == "Rental" and payment.booking.Status == "Pending":
        payment.booking.PaymentDeadline = datetime.now(timezone.utc) + timedelta(hours=PAYMENT_DEADLINE_HOURS)

    db.commit()
    db.refresh(payment)
    return _serialize_payment(payment)


@router.get("/{payment_id}/receipt")
def get_payment_receipt(
    payment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """DFD 4.3 Generate Receipt: Booking Payment Receipt."""
    payment = db.query(Payment).filter(Payment.PaymentID == payment_id).first()
    if not payment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pembayaran tidak ditemukan.")
    booking = payment.booking
    if current_user.RoleID != 1 and booking.UserID != current_user.UserID:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Tidak diizinkan mengakses kuitansi ini.")
    if payment.Status != "Verified":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Kuitansi resmi hanya tersedia untuk pembayaran yang sudah berstatus 'Verified'.",
        )

    return {
        "ReceiptNumber": payment.ReceiptNumber or _generate_receipt_number(payment.PaymentID),
        "TransactionID": payment.TransactionID,
        "PaymentID": payment.PaymentID,
        "PaymentDate": payment.PaymentDate,
        "VerifiedAt": payment.VerifiedAt,
        "PaymentMethod": payment.PaymentMethod,
        "PaymentType": payment.PaymentType,
        "Amount": payment.Amount,
        "Booking": {
            "BookingID": booking.BookingID,
            "StartDate": booking.StartDate,
            "EndDate": booking.EndDate,
            "TotalPrice": booking.TotalPrice,
            "PenaltyAmount": booking.PenaltyAmount,
            "Status": booking.Status,
        },
        "Customer": {
            "UserID": booking.user.UserID,
            "Name": booking.user.Name,
            "Email": booking.user.Email,
            "PhoneNumber": booking.user.PhoneNumber,
            "Address": booking.user.Address,
        },
        "Car": {
            "CarID": booking.car.CarID,
            "Brand": booking.car.Brand,
            "Model": booking.car.Model,
            "Year": booking.car.Year,
            "PlateNumber": booking.car.PlateNumber,
            "PricePerDay": booking.car.PricePerDay,
        },
    }
