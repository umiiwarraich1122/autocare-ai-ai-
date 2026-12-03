from sqlalchemy import (
    Column, Integer, String, Boolean, DateTime, ForeignKey, Text
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database.connection import Base


class Workshop(Base):
    __tablename__ = "workshops"

    id = Column(Integer, primary_key=True, index=True)

    name = Column(String(200), nullable=False)
    address = Column(Text, nullable=True)
    city = Column(String(100), nullable=True)
    state = Column(String(100), nullable=True)
    phone = Column(String(20), nullable=True)
    email = Column(String(150), nullable=True)
    operating_hours = Column(String(200), nullable=True)

    owner_id = Column(
        Integer, ForeignKey("users.id"), nullable=False
    )

    is_active = Column(Boolean, default=True, nullable=False)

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
    owner = relationship(
        "User",
        back_populates="owned_workshops",
        foreign_keys=[owner_id]
    )

    staff = relationship(
        "User",
        back_populates="workshop",
        foreign_keys="[User.workshop_id]"
    )

    appointments = relationship("Appointment", back_populates="workshop")
    service_jobs = relationship("ServiceJob", back_populates="workshop")
    inventory_items = relationship("InventoryItem", back_populates="workshop")
    suppliers = relationship("Supplier", back_populates="workshop")
    procurement_orders = relationship("ProcurementOrder", back_populates="workshop")
    invoices = relationship("Invoice", back_populates="workshop")
