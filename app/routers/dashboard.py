from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.auth import require_admin
from app.database import get_db
from app.models import Booking, Car, MaintenanceRecord, Payment, User, VerificationDocument

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard & Reports"])


@router.get("/summary")
def dashboard_summary(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    """DFD 0 Booking Payment Report + Fleet & Operational Overview for Admin."""
    cars = db.query(Car).all()
    fleet_counts = {
        "total": len(cars),
        "Available": sum(1 for c in cars if c.Status == "Available"),
        "Booked": sum(1 for c in cars if c.Status == "Booked"),
        "Rented": sum(1 for c in cars if c.Status == "Rented"),
        "Maintenance": sum(1 for c in cars if c.Status == "Maintenance"),
    }

    bookings = db.query(Booking).all()
    booking_counts = {
        "total": len(bookings),
        "Pending": sum(1 for b in bookings if b.Status == "Pending"),
        "Confirmed": sum(1 for b in bookings if b.Status == "Confirmed"),
        "PickedUp": sum(1 for b in bookings if b.Status == "PickedUp"),
        "Returned": sum(1 for b in bookings if b.Status == "Returned"),
        "Cancelled": sum(1 for b in bookings if b.Status == "Cancelled"),
    }

    total_customers = db.query(func.count(User.UserID)).filter(User.RoleID == 2).scalar() or 0
    pending_docs = db.query(func.count(VerificationDocument.DocumentID)).filter(
        VerificationDocument.Status == "Pending"
    ).scalar() or 0
    pending_payments = db.query(func.count(Payment.PaymentID)).filter(Payment.Status == "Pending").scalar() or 0

    verified_rental_revenue = (
        db.query(func.coalesce(func.sum(Payment.Amount), 0.0))
        .filter(Payment.Status == "Verified", Payment.PaymentType == "Rental")
        .scalar()
        or 0.0
    )
    verified_penalty_revenue = (
        db.query(func.coalesce(func.sum(Payment.Amount), 0.0))
        .filter(Payment.Status == "Verified", Payment.PaymentType == "Penalty")
        .scalar()
        or 0.0
    )
    maintenance_cost = (
        db.query(func.coalesce(func.sum(MaintenanceRecord.Cost), 0.0)).scalar() or 0.0
    )

    return {
        "fleet": fleet_counts,
        "bookings": booking_counts,
        "customers_total": total_customers,
        "pending_documents": pending_docs,
        "pending_payments": pending_payments,
        "revenue": {
            "rental": round(float(verified_rental_revenue), 2),
            "penalty": round(float(verified_penalty_revenue), 2),
            "total": round(float(verified_rental_revenue + verified_penalty_revenue), 2),
            "maintenance_cost": round(float(maintenance_cost), 2),
        },
    }
