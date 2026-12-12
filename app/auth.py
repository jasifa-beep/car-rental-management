import base64
import hashlib
import hmac
import json
import os
import time
from typing import Optional

from fastapi import Cookie, Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.config import SECRET_KEY, TOKEN_EXPIRE_HOURS
from app.database import get_db
from app.models import User

COOKIE_NAME = "cr_session"


def hash_password(password: str, salt: Optional[str] = None) -> str:
    """Hash password using PBKDF2-HMAC-SHA256 with random 16-byte salt."""
    if salt is None:
        salt = os.urandom(16).hex()
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"pbkdf2_sha256${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, salt, expected_hex = stored_hash.split("$", 2)
        if algo != "pbkdf2_sha256":
            return False
        candidate = hash_password(password, salt)
        return hmac.compare_digest(candidate, stored_hash)
    except Exception:
        return False


def _b64encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64decode(text: str) -> bytes:
    padding = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + padding)


def create_access_token(user_id: int, role_id: int) -> str:
    payload = {
        "sub": user_id,
        "role": role_id,
        "exp": int(time.time()) + TOKEN_EXPIRE_HOURS * 3600,
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    body = _b64encode(raw)
    sig = hmac.new(SECRET_KEY.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest()
    return f"{body}.{_b64encode(sig)}"


def decode_access_token(token: str) -> Optional[dict]:
    try:
        body, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(SECRET_KEY.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest()
        if not hmac.compare_digest(_b64encode(expected_sig), sig_b64):
            return None
        payload = json.loads(_b64decode(body).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def _extract_token(
    authorization: Optional[str] = Header(default=None),
    cr_session: Optional[str] = Cookie(default=None),
) -> Optional[str]:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip()
    if cr_session:
        return cr_session
    return None


def get_current_user(
    token: Optional[str] = Depends(_extract_token),
    db: Session = Depends(get_db),
) -> User:
    if not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Autentikasi diperlukan. Silakan login terlebih dahulu.")
    payload = decode_access_token(token)
    if not payload:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sesi tidak valid atau telah berakhir.")
    user = db.query(User).filter(User.UserID == int(payload["sub"])).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Pengguna tidak ditemukan.")
    return user


def get_optional_user(
    token: Optional[str] = Depends(_extract_token),
    db: Session = Depends(get_db),
) -> Optional[User]:
    if not token:
        return None
    payload = decode_access_token(token)
    if not payload:
        return None
    return db.query(User).filter(User.UserID == int(payload["sub"])).first()


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Enforce RoleID == 1 (Admin) per ERD_Rental_Car.drawio."""
    if current_user.RoleID != 1:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Akses ditolak. Fitur ini hanya untuk Admin.")
    return current_user


def require_customer(current_user: User = Depends(get_current_user)) -> User:
    """Enforce RoleID == 2 (Customer) per ERD_Rental_Car.drawio."""
    if current_user.RoleID != 2:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Akses khusus akun Customer.")
    return current_user
