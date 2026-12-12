import re
from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


CarStatus = Literal["Available", "Booked", "Rented", "Maintenance"]
DocumentStatus = Literal["Pending", "Verified", "Rejected"]
BookingStatus = Literal["Pending", "Confirmed", "PickedUp", "Returned", "Cancelled"]
PaymentStatus = Literal["Pending", "Verified", "Rejected"]


class RoleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    RoleID: int
    RoleName: str


class RegisterRequest(BaseModel):
    Name: str = Field(..., min_length=2, max_length=120)
    Email: str = Field(..., min_length=5, max_length=150)
    Age: int = Field(..., ge=17, le=100)
    PhoneNumber: str = Field(..., min_length=6, max_length=30)
    Address: str = Field(..., min_length=4, max_length=500)
    Password: str = Field(..., min_length=6, max_length=128)

    @field_validator("Email")
    @classmethod
    def validate_email(cls, v: str) -> str:
        v = v.strip().lower()
        if "@" not in v or "." not in v.split("@")[-1]:
            raise ValueError("Format email tidak valid")
        return v

    @field_validator("PhoneNumber")
    @classmethod
    def validate_phone(cls, v: str) -> str:
        cleaned = re.sub(r"[\s\-()]", "", v.strip())
        if not re.fullmatch(r"\+?\d{8,15}", cleaned):
            raise ValueError("Nomor telepon hanya boleh berisi angka (8-15 digit, boleh diawali '+').")
        return cleaned


class LoginRequest(BaseModel):
    Email: str = Field(..., min_length=3, max_length=150)
    Password: str = Field(..., min_length=1, max_length=128)

    @field_validator("Email")
    @classmethod
    def normalize_email(cls, v: str) -> str:
        return v.strip().lower()


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    UserID: int
    Name: str
    Email: str
    Age: Optional[int] = None
    PhoneNumber: str
    Address: str
    RoleID: int
    RoleName: Optional[str] = None
    CreatedAt: datetime


class CustomerCreateRequest(RegisterRequest):
    pass


class CustomerUpdateRequest(BaseModel):
    Name: Optional[str] = Field(None, min_length=2, max_length=120)
    Email: Optional[str] = Field(None, min_length=5, max_length=150)
    Age: Optional[int] = Field(None, ge=17, le=100)
    PhoneNumber: Optional[str] = Field(None, min_length=6, max_length=30)
    Address: Optional[str] = Field(None, min_length=4, max_length=500)
    Password: Optional[str] = Field(None, min_length=6, max_length=128)

    @field_validator("Email")
    @classmethod
    def validate_email(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.strip().lower()
        if "@" not in v or "." not in v.split("@")[-1]:
            raise ValueError("Format email tidak valid")
        return v

    @field_validator("PhoneNumber")
    @classmethod
    def validate_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = re.sub(r"[\s\-()]", "", v.strip())
        if not re.fullmatch(r"\+?\d{8,15}", cleaned):
            raise ValueError("Nomor telepon hanya boleh berisi angka (8-15 digit, boleh diawali '+').")
        return cleaned


class CarBase(BaseModel):
    Brand: str = Field(..., min_length=1, max_length=80)
    Model: str = Field(..., min_length=1, max_length=100)
    Year: int = Field(..., ge=1950, le=2028)
    PlateNumber: str = Field(..., min_length=3, max_length=30)
    PricePerDay: float = Field(..., gt=0)
    Status: CarStatus = "Available"
    Category: str = Field("MPV", min_length=1, max_length=50)
    Transmission: str = Field("Automatic", min_length=1, max_length=30)
    Seats: int = Field(5, ge=2, le=20)
    FuelType: str = Field("Petrol", min_length=1, max_length=30)
    ImageUrl: Optional[str] = Field(None, max_length=500)


class CarCreate(CarBase):
    pass


class CarUpdate(BaseModel):
    Brand: Optional[str] = Field(None, min_length=1, max_length=80)
    Model: Optional[str] = Field(None, min_length=1, max_length=100)
    Year: Optional[int] = Field(None, ge=1950, le=2028)
    PlateNumber: Optional[str] = Field(None, min_length=3, max_length=30)
    PricePerDay: Optional[float] = Field(None, gt=0)
    Status: Optional[CarStatus] = None
    Category: Optional[str] = Field(None, min_length=1, max_length=50)
    Transmission: Optional[str] = Field(None, min_length=1, max_length=30)
    Seats: Optional[int] = Field(None, ge=2, le=20)
    FuelType: Optional[str] = Field(None, min_length=1, max_length=30)
    ImageUrl: Optional[str] = Field(None, max_length=500)


class CarStatusUpdate(BaseModel):
    Status: CarStatus
    MaintenanceDescription: Optional[str] = None
    MaintenanceCost: float = Field(0.0, ge=0)


class ScheduleSlotOut(BaseModel):
    BookingID: int
    StartDate: datetime
    EndDate: datetime
    Status: str


class CarOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    CarID: int
    Brand: str
    Model: str
    Year: int
    PlateNumber: str
    PricePerDay: float
    Status: str
    Category: str
    Transmission: str
    Seats: int
    FuelType: str
    ImageUrl: Optional[str] = None
    CreatedAt: datetime
    ActiveSchedules: list[ScheduleSlotOut] = Field(default_factory=list)


class MaintenanceCreate(BaseModel):
    Description: str = Field(..., min_length=3, max_length=500)
    Cost: float = Field(0.0, ge=0)


class MaintenanceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    MaintenanceID: int
    CarID: int
    Description: str
    Cost: float
    MaintenanceDate: datetime
    ResolvedDate: Optional[datetime] = None
    Status: str


class VerificationDocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    DocumentID: int
    UserID: int
    UserName: Optional[str] = None
    UserEmail: Optional[str] = None
    DocumentType: str
    DocumentNumber: str
    DocumentFile: str
    Status: str
    Notes: Optional[str] = None
    UploadedAt: datetime
    VerifiedAt: Optional[datetime] = None


class DocumentVerifyRequest(BaseModel):
    Status: Literal["Verified", "Rejected"]
    Notes: Optional[str] = Field(None, max_length=500)


class BookingCreateRequest(BaseModel):
    CarID: int = Field(..., gt=0)
    StartDate: datetime
    EndDate: datetime
    Notes: Optional[str] = Field(None, max_length=500)


class BookingReturnRequest(BaseModel):
    ActualReturnDate: Optional[datetime] = None
    DamageFee: float = Field(0.0, ge=0)
    SendToMaintenance: bool = False
    Notes: Optional[str] = Field(None, max_length=500)


class BookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    BookingID: int
    UserID: int
    CarID: int
    BookingDate: datetime
    StartDate: datetime
    EndDate: datetime
    TotalPrice: float
    Status: str
    PickedUpAt: Optional[datetime] = None
    ActualReturnDate: Optional[datetime] = None
    LateDays: int
    PenaltyAmount: float
    Notes: Optional[str] = None
    UserName: Optional[str] = None
    UserEmail: Optional[str] = None
    CarBrand: Optional[str] = None
    CarModel: Optional[str] = None
    CarPlateNumber: Optional[str] = None
    CarPricePerDay: Optional[float] = None
    DurationDays: int = 1
    PaidAmount: float = 0.0
    PaymentStatusSummary: str = "Unpaid"
    PaymentDeadline: Optional[datetime] = None
    ProofSubmitted: bool = False


class PaymentCreateRequest(BaseModel):
    BookingID: int = Field(..., gt=0)
    Amount: Optional[float] = Field(None, gt=0)
    PaymentMethod: str = Field("Bank Transfer", min_length=2, max_length=50)
    PaymentType: Literal["Rental", "Penalty"] = "Rental"
    TransactionID: Optional[str] = Field(None, max_length=100)
    Notes: Optional[str] = Field(None, max_length=500)


class PaymentVerifyRequest(BaseModel):
    Status: Literal["Verified", "Rejected"]
    Notes: Optional[str] = Field(None, max_length=500)


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    PaymentID: int
    BookingID: int
    Amount: float
    TransactionID: str
    PaymentDate: datetime
    Status: str
    PaymentMethod: str
    PaymentType: str
    ProofFile: Optional[str] = None
    ReceiptNumber: Optional[str] = None
    Notes: Optional[str] = None
    VerifiedAt: Optional[datetime] = None
    CustomerName: Optional[str] = None
    CarLabel: Optional[str] = None
