import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_admin
from app.config import UPLOAD_DIR
from app.database import get_db
from app.models import User, VerificationDocument
from app.schemas import DocumentVerifyRequest, VerificationDocumentOut

router = APIRouter(prefix="/api/documents", tags=["Verification Documents"])

ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".pdf", ".svg"}


def _serialize_doc(doc: VerificationDocument) -> dict:
    return {
        "DocumentID": doc.DocumentID,
        "UserID": doc.UserID,
        "UserName": doc.user.Name if doc.user else None,
        "UserEmail": doc.user.Email if doc.user else None,
        "DocumentType": doc.DocumentType,
        "DocumentNumber": doc.DocumentNumber,
        "DocumentFile": doc.DocumentFile,
        "Status": doc.Status,
        "Notes": doc.Notes,
        "UploadedAt": doc.UploadedAt,
        "VerifiedAt": doc.VerifiedAt,
    }


@router.get("", response_model=list[VerificationDocumentOut])
def list_documents(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    user_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Customer sees own documents; Admin sees all or filtered documents."""
    query = db.query(VerificationDocument)
    if current_user.RoleID != 1:
        query = query.filter(VerificationDocument.UserID == current_user.UserID)
    elif user_id is not None:
        query = query.filter(VerificationDocument.UserID == user_id)

    if status_filter:
        query = query.filter(VerificationDocument.Status == status_filter)

    docs = query.order_by(VerificationDocument.UploadedAt.desc()).all()
    return [_serialize_doc(d) for d in docs]


@router.post("/upload", response_model=VerificationDocumentOut, status_code=status.HTTP_201_CREATED)
async def upload_verification_document(
    document_type: str = Form(..., min_length=2, max_length=50),
    document_number: str = Form(..., min_length=4, max_length=80),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Activity Diagram & Use Case: Upload Verification Document."""
    ext = Path(file.filename or "doc.png").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Format file '{ext}' tidak didukung. Gunakan PNG, JPG, WEBP, PDF, atau SVG.",
        )

    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="File dokumen tidak boleh kosong.")
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Ukuran file maksimal 5 MB.")

    safe_name = f"doc_u{current_user.UserID}_{uuid.uuid4().hex[:10]}{ext}"
    dest = Path(UPLOAD_DIR) / safe_name
    with open(dest, "wb") as f:
        f.write(content)

    doc = VerificationDocument(
        UserID=current_user.UserID,
        DocumentType=document_type.strip(),
        DocumentNumber=document_number.strip(),
        DocumentFile=f"/uploads/{safe_name}",
        Status="Pending",
        Notes="Menunggu verifikasi Admin.",
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return _serialize_doc(doc)


@router.patch("/{document_id}/verify", response_model=VerificationDocumentOut)
def verify_document(
    document_id: int,
    payload: DocumentVerifyRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    """Use Case & DFD: Admin Verifies Customer's Verification Document."""
    doc = db.query(VerificationDocument).filter(VerificationDocument.DocumentID == document_id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dokumen verifikasi tidak ditemukan.")

    doc.Status = payload.Status
    doc.Notes = payload.Notes.strip() if payload.Notes else (
        "Dokumen valid dan terverifikasi." if payload.Status == "Verified" else "Dokumen ditolak, silakan unggah ulang."
    )
    doc.VerifiedAt = datetime.now(timezone.utc)
    db.commit()
    db.refresh(doc)
    return _serialize_doc(doc)


@router.delete("/{document_id}")
def delete_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    doc = db.query(VerificationDocument).filter(VerificationDocument.DocumentID == document_id).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dokumen tidak ditemukan.")
    if current_user.RoleID != 1 and doc.UserID != current_user.UserID:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Tidak diizinkan menghapus dokumen ini.")

    # Remove uploaded file if not a shared seed file
    fname = os.path.basename(doc.DocumentFile)
    if not fname.startswith("seed_"):
        fpath = Path(UPLOAD_DIR) / fname
        if fpath.exists():
            fpath.unlink(missing_ok=True)

    db.delete(doc)
    db.commit()
    return {"message": "Dokumen berhasil dihapus."}
