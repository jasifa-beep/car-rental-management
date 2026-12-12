from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.auth import COOKIE_NAME, create_access_token, get_current_user, hash_password, verify_password
from app.database import get_db
from app.models import Role, User
from app.schemas import LoginRequest, RegisterRequest, UserOut

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _serialize_user(user: User) -> dict:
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


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    """DFD 1.1 - 1.3: Customer registration (RoleID = 2)."""
    existing = db.query(User).filter(User.Email == payload.Email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email sudah terdaftar. Silakan gunakan email lain atau login.",
        )

    customer_role = db.query(Role).filter(Role.RoleID == 2).first()
    if not customer_role:
        customer_role = Role(RoleID=2, RoleName="Customer")
        db.add(customer_role)
        db.commit()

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
    return _serialize_user(user)


@router.post("/login")
def login(payload: LoginRequest, response: Response, db: Session = Depends(get_db)):
    """DFD 1.1 - 1.3: Validate account and return token + HttpOnly cookie."""
    user = db.query(User).filter(User.Email == payload.Email).first()
    if not user or not verify_password(payload.Password, user.Password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email atau password salah.",
        )

    token = create_access_token(user.UserID, user.RoleID)
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=86400,
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": _serialize_user(user),
    }


@router.post("/logout")
def logout(response: Response):
    """Activity Diagram: Log Out."""
    response.delete_cookie(key=COOKIE_NAME)
    return {"message": "Berhasil logout."}


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return _serialize_user(current_user)
