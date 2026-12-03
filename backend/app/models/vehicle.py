from sqlalchemy import (
    Column, Integer, String, DateTime, ForeignKey
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database.connection import Base


class Vehicle(Base):
    __tablename__ = "vehicles"

    id = Column(Integer, primary_key=True, index=True)

    registration_number = Column(
        String(30), unique=True, index=True, nullable=False
    )

    make = Column(String(50), nullable=False)
    model = Column(String(50), nullable=False)
    year = Column(Integer, nullable=True)
    color = Column(String(30), nullable=True)
    vin_number = Column(String(50), nullable=True)

    customer_id = Column(
        Integer, ForeignKey("users.id"), nullable=False
    )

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
    customer = relationship(
        "User", back_populates="vehicles"
    )

    appointments = relationship("Appointment", back_populates="vehicle")
    service_jobs = relationship("ServiceJob", back_populates="vehicle")
