from sqlalchemy import (
    Column, Integer, String, DateTime, ForeignKey, Text, Enum, Date, Time, JSON
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
import enum

from app.database.connection import Base


class AppointmentStatus(str, enum.Enum):
    REQUESTED = "requested"
    CONFIRMED = "confirmed"
    RESCHEDULED = "rescheduled"
    REJECTED = "rejected"
    CANCELLED = "cancelled"
    COMPLETED = "completed"


class AppointmentSource(str, enum.Enum):
    ONLINE = "online"
    WALK_IN = "walk_in"
    PHONE = "phone"


class Appointment(Base):
    __tablename__ = "appointments"

    id = Column(Integer, primary_key=True, index=True)

    customer_id = Column(
        Integer, ForeignKey("users.id"), nullable=False
    )

    vehicle_id = Column(
        Integer, ForeignKey("vehicles.id"), nullable=False
    )

    workshop_id = Column(
        Integer, ForeignKey("workshops.id"), nullable=False
    )

    preferred_date = Column(Date, nullable=False)
    preferred_time = Column(Time, nullable=True)

    service_description = Column(Text, nullable=False)
    requested_tasks = Column(JSON, nullable=True)

    status = Column(
        Enum(AppointmentStatus, name="appointmentstatus"),
        default=AppointmentStatus.REQUESTED,
        nullable=False
    )

    source = Column(
        Enum(AppointmentSource, name="appointmentsource"),
        default=AppointmentSource.ONLINE,
        nullable=False
    )

    manager_notes = Column(Text, nullable=True)
    rejection_reason = Column(Text, nullable=True)
    rescheduled_date = Column(Date, nullable=True)
    rescheduled_time = Column(Time, nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now()
    )

    # Relationships
    customer = relationship("User", back_populates="appointments")
    vehicle = relationship("Vehicle", back_populates="appointments")
    workshop = relationship("Workshop", back_populates="appointments")
    service_job = relationship(
        "ServiceJob", back_populates="appointment", uselist=False
    )
