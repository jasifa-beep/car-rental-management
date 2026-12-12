import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.auth import require_admin
from app.config import UPLOAD_DIR
from app.database import get_db
from app.models import Booking, Car, MaintenanceRecord, User
from app.schemas import CarCreate, CarOut, CarStatusUpdate, CarUpdate, MaintenanceCreate, MaintenanceOut
from app.services.booking_service import (
    ACTIVE_BOOKING_STATUSES,
    calculate_duration_days,
    check_car_availability,
    sync_car_status_from_bookings,
    validate_start_not_in_past,
)

router = APIRouter(prefix="/api/cars", tags=["Cars"])


def _serialize_car(db: Session, car: Car) -> dict:
    active = (
        db.query(Booking)
        .filter(Booking.CarID == car.CarID, Booking.Status.in_(ACTIVE_BOOKING_STATUSES))
        .order_by(Booking.StartDate.asc())
        .all()
    )
    return {
        "CarID": car.CarID,
        "Brand": car.Brand,
        "Model": car.Model,
        "Year": car.Year,
        "PlateNumber": car.PlateNumber,
        "PricePerDay": car.PricePerDay,
        "Status": car.Status,
        "Category": car.Category,
        "Transmission": car.Transmission,
        "Seats": car.Seats,
        "FuelType": car.FuelType,
        "ImageUrl": car.ImageUrl,
        "CreatedAt": car.CreatedAt,
        "ActiveSchedules": [
            {
                "BookingID": b.BookingID,
                "StartDate": b.StartDate,
                "EndDate": b.EndDate,
                "Status": b.Status,
            }
            for b in active
        ],
    }


@router.get("", response_model=list[CarOut])
def list_cars(
    search: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    category: Optional[str] = Query(default=None),
    transmission: Optional[str] = Query(default=None),
    max_price: Optional[float] = Query(default=None, gt=0),
    start_date: Optional[datetime] = Query(default=None),
    end_date: Optional[datetime] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Activity Diagram: Search Car; DFD 2.3 Show Car Information (with optional date availability filter)."""
    query = db.query(Car)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Car.Brand.ilike(term),
                Car.Model.ilike(term),
                Car.PlateNumber.ilike(term),
                Car.Category.ilike(term),
            )
        )
    if status_filter:
        query = query.filter(Car.Status == status_filter)
    if category:
        query = query.filter(Car.Category == category)
    if transmission:
        query = query.filter(Car.Transmission == transmission)
    if max_price is not None:
        query = query.filter(Car.PricePerDay <= max_price)

    cars = query.order_by(Car.CarID.asc()).all()

    if start_date and end_date:
        calculate_duration_days(start_date, end_date)
        validate_start_not_in_past(start_date)
        available_cars = []
        for car in cars:
            result = check_car_availability(db, car, start_date, end_date)
            if result["available"]:
                available_cars.append(_serialize_car(db, car))
        return available_cars

    return [_serialize_car(db, c) for c in cars]


@router.get("/{car_id}", response_model=CarOut)
def get_car(car_id: int, db: Session = Depends(get_db)):
    """Activity Diagram: View Car's detail."""
    car = db.query(Car).filter(Car.CarID == car_id).first()
    if not car:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mobil tidak ditemukan.")
    return _serialize_car(db, car)


@router.get("/{car_id}/availability")
def car_availability(
    car_id: int,
    start_date: datetime = Query(...),
    end_date: datetime = Query(...),
    db: Session = Depends(get_db),
):
    """DFD Process 2 (Car Availability) & Class Diagram checkAvailability()."""
    car = db.query(Car).filter(Car.CarID == car_id).first()
    if not car:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mobil tidak ditemukan.")
    return check_car_availability(db, car, start_date, end_date)


@router.get("/{car_id}/schedule")
def car_schedule(car_id: int, db: Session = Depends(get_db)):
    """Return active booked/rented date ranges so customers can avoid schedule conflicts."""
    car = db.query(Car).filter(Car.CarID == car_id).first()
    if not car:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mobil tidak ditemukan.")
    active = (
        db.query(Booking)
        .filter(Booking.CarID == car_id, Booking.Status.in_(ACTIVE_BOOKING_STATUSES))
        .order_by(Booking.StartDate.asc())
        .all()
    )
    return [
        {
            "BookingID": b.BookingID,
            "StartDate": b.StartDate,
            "EndDate": b.EndDate,
            "Status": b.Status,
        }
        for b in active
    ]


@router.post("", response_model=CarOut, status_code=status.HTTP_201_CREATED)
def create_car(payload: CarCreate, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    """Admin: Manage Car Data (Create)."""
    plate = payload.PlateNumber.strip().upper()
    existing = db.query(Car).filter(Car.PlateNumber == plate).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Plat nomor '{plate}' sudah terdaftar.")

    car = Car(
        Brand=payload.Brand.strip(),
        Model=payload.Model.strip(),
        Year=payload.Year,
        PlateNumber=plate,
        PricePerDay=payload.PricePerDay,
        Status=payload.Status,
        Category=payload.Category.strip(),
        Transmission=payload.Transmission.strip(),
        Seats=payload.Seats,
        FuelType=payload.FuelType.strip(),
        ImageUrl=payload.ImageUrl.strip() if payload.ImageUrl else None,
    )
    db.add(car)
    db.commit()
    db.refresh(car)
    return car


@router.put("/{car_id}", response_model=CarOut)
def update_car(car_id: int, payload: CarUpdate, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    """Admin: Manage Car Data (Update)."""
    car = db.query(Car).filter(Car.CarID == car_id).first()
    if not car:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mobil tidak ditemukan.")

    data = payload.model_dump(exclude_unset=True)
    if "PlateNumber" in data and data["PlateNumber"]:
        plate = data["PlateNumber"].strip().upper()
        dup = db.query(Car).filter(Car.PlateNumber == plate, Car.CarID != car_id).first()
        if dup:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Plat nomor '{plate}' sudah digunakan.")
        data["PlateNumber"] = plate

    for key, val in data.items():
        setattr(car, key, val.strip() if isinstance(val, str) else val)

    db.commit()
    db.refresh(car)
    return car


@router.post("/{car_id}/image", response_model=CarOut)
async def upload_car_image(
    car_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Admin: unggah foto mobil (disimpan lokal agar selalu tampil)."""
    car = db.query(Car).filter(Car.CarID == car_id).first()
    if not car:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mobil tidak ditemukan.")
    ext = Path(file.filename or "").suffix.lower()
    if ext not in {".png", ".jpg", ".jpeg", ".webp"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Format foto tidak didukung. Gunakan PNG, JPG, atau WEBP.")
    content = await file.read()
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File foto tidak boleh kosong.")
    if len(content) > 3 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ukuran foto maksimal 3 MB.")

    name = f"car_{car_id}_{uuid.uuid4().hex[:8]}{ext}"
    (Path(UPLOAD_DIR) / name).write_bytes(content)
    old = os.path.basename(car.ImageUrl or "")
    if old.startswith("car_") and (car.ImageUrl or "").startswith("/uploads/"):
        (Path(UPLOAD_DIR) / old).unlink(missing_ok=True)
    car.ImageUrl = f"/uploads/{name}"
    db.commit()
    db.refresh(car)
    return _serialize_car(db, car)


@router.patch("/{car_id}/status", response_model=CarOut)
def update_car_availability(
    car_id: int,
    payload: CarStatusUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """DFD 2.2: Admin updates car availability / maintenance status."""
    car = db.query(Car).filter(Car.CarID == car_id).first()
    if not car:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mobil tidak ditemukan.")

    if payload.Status == "Maintenance":
        has_picked_up = (
            db.query(Booking)
            .filter(Booking.CarID == car_id, Booking.Status == "PickedUp")
            .first()
            is not None
        )
        if has_picked_up:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Mobil sedang disewa (PickedUp). Selesaikan pengembalian terlebih dahulu sebelum masuk Maintenance.",
            )
        car.Status = "Maintenance"
        if payload.MaintenanceDescription:
            db.add(
                MaintenanceRecord(
                    CarID=car_id,
                    Description=payload.MaintenanceDescription.strip(),
                    Cost=payload.MaintenanceCost,
                    Status="In Progress",
                )
            )
    else:
        # Complete any active maintenance records when returning to Available
        if car.Status == "Maintenance" and payload.Status == "Available":
            active_maint = (
                db.query(MaintenanceRecord)
                .filter(MaintenanceRecord.CarID == car_id, MaintenanceRecord.Status == "In Progress")
                .all()
            )
            for m in active_maint:
                m.Status = "Completed"
                m.ResolvedDate = datetime.now(timezone.utc)
        car.Status = payload.Status

    db.commit()
    db.refresh(car)
    return car


@router.get("/{car_id}/maintenance", response_model=list[MaintenanceOut])
def list_car_maintenance(car_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    car = db.query(Car).filter(Car.CarID == car_id).first()
    if not car:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mobil tidak ditemukan.")
    return (
        db.query(MaintenanceRecord)
        .filter(MaintenanceRecord.CarID == car_id)
        .order_by(MaintenanceRecord.MaintenanceDate.desc())
        .all()
    )


@router.post("/{car_id}/maintenance", response_model=MaintenanceOut, status_code=status.HTTP_201_CREATED)
def add_car_maintenance(
    car_id: int,
    payload: MaintenanceCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    car = db.query(Car).filter(Car.CarID == car_id).first()
    if not car:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mobil tidak ditemukan.")
    car.Status = "Maintenance"
    record = MaintenanceRecord(
        CarID=car_id,
        Description=payload.Description.strip(),
        Cost=payload.Cost,
        Status="In Progress",
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


@router.patch("/maintenance/{maintenance_id}/complete", response_model=MaintenanceOut)
def complete_maintenance(maintenance_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    record = db.query(MaintenanceRecord).filter(MaintenanceRecord.MaintenanceID == maintenance_id).first()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Catatan perawatan tidak ditemukan.")
    record.Status = "Completed"
    record.ResolvedDate = datetime.now(timezone.utc)
    car = db.query(Car).filter(Car.CarID == record.CarID).first()
    if car and car.Status == "Maintenance":
        car.Status = "Available"
        sync_car_status_from_bookings(db, car)
    db.commit()
    db.refresh(record)
    return record


@router.delete("/{car_id}")
def delete_car(car_id: int, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    """Admin: Manage Car Data (Delete)."""
    car = db.query(Car).filter(Car.CarID == car_id).first()
    if not car:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Mobil tidak ditemukan.")

    active_bookings = db.query(Booking).filter(Booking.CarID == car_id).count()
    if active_bookings > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mobil memiliki riwayat transaksi booking dan tidak dapat dihapus. Ubah status menjadi Maintenance jika tidak beroperasi.",
        )

    db.delete(car)
    db.commit()
    return {"message": f"Mobil {car.Brand} {car.Model} berhasil dihapus."}
