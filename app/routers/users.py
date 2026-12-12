from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.auth import get_current_user, hash_password, require_admin
from app.database import get_db
from app.models import Booking, User
from app.schemas import CustomerCreateRequest, CustomerUpdateRequest, UserOut

router = APIRouter(prefix="/api/users", tags=["Users & Customers"])


def _to_user_out(user: User) -> dict:
    return {
        "UserID": user.UserID,
        "Name": user.Name,
        "Email": user.Email,
        "Age": user.Age,
        "PhoneNumber": user.PhoneNumber,
        "Address": user.Address,
        "RoleID": user.RoleID,
        "RoleName": user.role.RoleName if user.role else ("Admin" if user.RoleID == 1 else "Customer"),
        "CreatedAt": user.CreatedAt,
    }


@router.get("/customers", response_model=list[UserOut])
def list_customers(
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Use Case: Admin Manage Customer's Data (Read/Search)."""
    query = db.query(User).filter(User.RoleID == 2)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                User.Name.ilike(term),
                User.Email.ilike(term),
                User.PhoneNumber.ilike(term),
                User.Address.ilike(term),
            )
        )
    users = query.order_by(User.UserID.desc()).all()
    return [_to_user_out(u) for u in users]


@router.post("/customers", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_customer(
    payload: CustomerCreateRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Use Case: Admin Manage Customer's Data (Create)."""
    if db.query(User).filter(User.Email == payload.Email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email sudah digunakan.")

    user = User(
        Name=payload.Name.strip(),
        Email=payload.Email,
        Age=payload.Age,
        PhoneNumber=payload.PhoneNumber.strip(),
        Address=payload.Address.strip(),
        Password=hash_password(payload.Password),
        RoleID=2,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return _to_user_out(user)


@router.put("/customers/{user_id}", response_model=UserOut)
def update_customer(
    user_id: int,
    payload: CustomerUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Admin can update any customer; Customer can update their own profile."""
    if current_user.RoleID != 1 and current_user.UserID != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Tidak diizinkan mengubah profil pengguna lain.")

    user = db.query(User).filter(User.UserID == user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pengguna tidak ditemukan.")

    data = payload.model_dump(exclude_unset=True)
    if "Email" in data and data["Email"]:
        dup = db.query(User).filter(User.Email == data["Email"], User.UserID != user_id).first()
        if dup:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email sudah digunakan.")

    if "Password" in data and data["Password"]:
        data["Password"] = hash_password(data["Password"])
    elif "Password" in data:
        data.pop("Password")

    for key, val in data.items():
        setattr(user, key, val.strip() if isinstance(val, str) else val)

    db.commit()
    db.refresh(user)
    return _to_user_out(user)


@router.delete("/customers/{user_id}")
def delete_customer(
    user_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Use Case: Admin Manage Customer's Data (Delete)."""
    user = db.query(User).filter(User.UserID == user_id, User.RoleID == 2).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer tidak ditemukan.")

    has_active = (
        db.query(Booking)
        .filter(Booking.UserID == user_id, Booking.Status.in_(("Pending", "Confirmed", "PickedUp")))
        .first()
        is not None
    )
    if has_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Customer masih memiliki booking aktif dan tidak dapat dihapus.",
        )

    db.delete(user)
    db.commit()
    return {"message": f"Data customer '{user.Name}' berhasil dihapus."}
