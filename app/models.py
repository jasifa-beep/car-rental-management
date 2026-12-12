from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Role(Base):
    """Role entity from ERD_Rental_Car.drawio: 1 - Admin, 2 - Customer."""
    __tablename__ = "Role"

    RoleID = Column(Integer, primary_key=True, index=True)
    RoleName = Column(String(50), unique=True, nullable=False)

    users = relationship("User", back_populates="role")


class User(Base):
    """User entity from ERD_Rental_Car.drawio unifying Admin & Customer actors."""
    __tablename__ = "User"

    UserID = Column(Integer, primary_key=True, index=True, autoincrement=True)
    Name = Column(String(120), nullable=False)
    Email = Column(String(150), unique=True, nullable=False, index=True)
    Age = Column(Integer, nullable=True)
    PhoneNumber = Column(String(30), nullable=False, default="")
    Address = Column(Text, nullable=False, default="")
    Password = Column(String(255), nullable=False)
    RoleID = Column(Integer, ForeignKey("Role.RoleID"), nullable=False, default=2)
    CreatedAt = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    role = relationship("Role", back_populates="users")
    documents = relationship("VerificationDocument", back_populates="user", cascade="all, delete-orphan")
    bookings = relationship("Booking", back_populates="user", cascade="all, delete-orphan")


class Car(Base):
    """Car entity from ERD_Rental_Car.drawio and Class Diagram rentalmobil.drawio."""
    __tablename__ = "Car"

    CarID = Column(Integer, primary_key=True, index=True, autoincrement=True)
    Brand = Column(String(80), nullable=False, index=True)
    Model = Column(String(100), nullable=False, index=True)
    Year = Column(Integer, nullable=False)
    PlateNumber = Column(String(30), unique=True, nullable=False, index=True)
    PricePerDay = Column(Float, nullable=False)
    Status = Column(String(30), nullable=False, default="Available", index=True)
    # Practical fleet display attributes
    Category = Column(String(50), nullable=False, default="MPV")
    Transmission = Column(String(30), nullable=False, default="Automatic")
    Seats = Column(Integer, nullable=False, default=5)
    FuelType = Column(String(30), nullable=False, default="Petrol")
    ImageUrl = Column(String(500), nullable=True)
    CreatedAt = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    bookings = relationship("Booking", back_populates="car")
    maintenance_records = relationship("MaintenanceRecord", back_populates="car", cascade="all, delete-orphan")


class VerificationDocument(Base):
    """VerificationDocument entity from ERD_Rental_Car.drawio."""
    __tablename__ = "VerificationDocument"

    DocumentID = Column(Integer, primary_key=True, index=True, autoincrement=True)
    UserID = Column(Integer, ForeignKey("User.UserID", ondelete="CASCADE"), nullable=False, index=True)
    DocumentType = Column(String(50), nullable=False)  # KTP, SIM A, Passport
    DocumentNumber = Column(String(80), nullable=False)
    DocumentFile = Column(String(300), nullable=False)
    Status = Column(String(30), nullable=False, default="Pending", index=True)  # Pending, Verified, Rejected
    Notes = Column(Text, nullable=True)
    UploadedAt = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    VerifiedAt = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User", back_populates="documents")


class Booking(Base):
    """Booking entity from ERD_Rental_Car.drawio with return & penalty tracking."""
    __tablename__ = "Booking"

    BookingID = Column(Integer, primary_key=True, index=True, autoincrement=True)
    UserID = Column(Integer, ForeignKey("User.UserID", ondelete="CASCADE"), nullable=False, index=True)
    CarID = Column(Integer, ForeignKey("Car.CarID", ondelete="RESTRICT"), nullable=False, index=True)
    BookingDate = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    StartDate = Column(DateTime(timezone=True), nullable=False, index=True)
    EndDate = Column(DateTime(timezone=True), nullable=False, index=True)
    TotalPrice = Column(Float, nullable=False)
    Status = Column(String(30), nullable=False, default="Pending", index=True)
    # Operational pickup/return/penalty attributes
    PickedUpAt = Column(DateTime(timezone=True), nullable=True)
    ActualReturnDate = Column(DateTime(timezone=True), nullable=True)
    LateDays = Column(Integer, nullable=False, default=0)
    PenaltyAmount = Column(Float, nullable=False, default=0.0)
    Notes = Column(Text, nullable=True)
    # Batas akhir unggah bukti pembayaran sewa (NULL = tanpa batas, mis. data lama)
    PaymentDeadline = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User", back_populates="bookings")
    car = relationship("Car", back_populates="bookings")
    payments = relationship("Payment", back_populates="booking", cascade="all, delete-orphan")


class Payment(Base):
    """Payment entity from ERD_Rental_Car.drawio & rentalmobil.drawio (includes TransactionID)."""
    __tablename__ = "Payment"

    PaymentID = Column(Integer, primary_key=True, index=True, autoincrement=True)
    BookingID = Column(Integer, ForeignKey("Booking.BookingID", ondelete="CASCADE"), nullable=False, index=True)
    Amount = Column(Float, nullable=False)
    TransactionID = Column(String(100), unique=True, nullable=False, index=True)
    PaymentDate = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    Status = Column(String(30), nullable=False, default="Pending", index=True)  # Pending, Verified, Rejected
    PaymentMethod = Column(String(50), nullable=False, default="Bank Transfer")
    PaymentType = Column(String(30), nullable=False, default="Rental")  # Rental, Penalty
    ProofFile = Column(String(300), nullable=True)
    ReceiptNumber = Column(String(80), unique=True, nullable=True)
    Notes = Column(Text, nullable=True)
    VerifiedAt = Column(DateTime(timezone=True), nullable=True)

    booking = relationship("Booking", back_populates="payments")


class MaintenanceRecord(Base):
    """Best-practice operational log when Car.Status is set to Maintenance."""
    __tablename__ = "MaintenanceRecord"

    MaintenanceID = Column(Integer, primary_key=True, index=True, autoincrement=True)
    CarID = Column(Integer, ForeignKey("Car.CarID", ondelete="CASCADE"), nullable=False, index=True)
    Description = Column(Text, nullable=False)
    Cost = Column(Float, nullable=False, default=0.0)
    MaintenanceDate = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    ResolvedDate = Column(DateTime(timezone=True), nullable=True)
    Status = Column(String(30), nullable=False, default="In Progress")  # In Progress, Completed

    car = relationship("Car", back_populates="maintenance_records")
