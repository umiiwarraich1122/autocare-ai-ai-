from sqlalchemy import (
    Column,
    Integer,
    String,
    Boolean,
    DateTime,
    Enum,
    ForeignKey
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
import enum

from app.database.connection import Base


# User roles
class UserRole(str, enum.Enum):
    OWNER = "owner"
    MANAGER = "manager"
    EMPLOYEE = "employee"
    CUSTOMER = "customer"

    # Legacy role - kept for existing records
    STAFF = "staff"


# User database model
class User(Base):

    __tablename__ = "users"

    # Unique user ID
    id = Column(
        Integer,
        primary_key=True,
        index=True
    )

    # User information
    full_name = Column(
        String(100),
        nullable=False
    )

    workshop_name = Column(
        String(150),
        nullable=False
    )

    email = Column(
        String(150),
        unique=True,
        index=True,
        nullable=False
    )

    phone = Column(
        String(20),
        nullable=False
    )

    # Secure password storage
    hashed_password = Column(
        String(255),
        nullable=False
    )

    display_password = Column(
        String(100),
        nullable=True
    )

    # User role
    role = Column(
        Enum(UserRole, name="userrole"),
        default=UserRole.OWNER,
        nullable=False
    )

    # Branch / Workshop scope (for managers, mechanics/employees, and optionally customers)
    workshop_id = Column(
        Integer,
        ForeignKey("workshops.id"),
        nullable=True
    )

    # Account status
    is_active = Column(
        Boolean,
        default=True,
        nullable=False
    )

    # Account creation date
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    # Relationships
    owned_workshops = relationship(
        "Workshop",
        back_populates="owner",
        foreign_keys="[Workshop.owner_id]"
    )

    workshop = relationship(
        "Workshop",
        back_populates="staff",
        foreign_keys=[workshop_id]
    )

    vehicles = relationship("Vehicle", back_populates="customer")
    appointments = relationship("Appointment", back_populates="customer")