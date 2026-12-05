from sqlalchemy import (
    Column, Integer, String, DateTime, ForeignKey, Text,
    Enum, Numeric, Boolean, Date
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
import enum

from app.database.connection import Base


class ProcurementStatus(str, enum.Enum):
    DRAFT = "draft"
    ORDERED = "ordered"
    RECEIVED = "received"
    CANCELLED = "cancelled"


class Supplier(Base):
    __tablename__ = "suppliers"

    id = Column(Integer, primary_key=True, index=True)

    workshop_id = Column(
        Integer, ForeignKey("workshops.id"), nullable=False
    )

    name = Column(String(200), nullable=False)
    contact_person = Column(String(100), nullable=True)
    phone = Column(String(20), nullable=True)
    email = Column(String(150), nullable=True)
    address = Column(Text, nullable=True)

    is_active = Column(Boolean, default=True, nullable=False)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    # Relationships
    workshop = relationship("Workshop", back_populates="suppliers")
    items = relationship("InventoryItem", back_populates="supplier")
    procurement_orders = relationship("ProcurementOrder", back_populates="supplier")


class ProcurementOrder(Base):
    __tablename__ = "procurement_orders"

    id = Column(Integer, primary_key=True, index=True)

    workshop_id = Column(
        Integer, ForeignKey("workshops.id"), nullable=False
    )

    supplier_id = Column(
        Integer, ForeignKey("suppliers.id"), nullable=False
    )

    status = Column(
        Enum(ProcurementStatus, name="procurementstatus"),
        default=ProcurementStatus.DRAFT,
        nullable=False
    )

    invoice_reference = Column(String(100), nullable=True)
    receipt_filename = Column(String(255), nullable=True)
    receipt_content_type = Column(String(100), nullable=True)
    total_amount = Column(Numeric(14, 2), default=0)
    notes = Column(Text, nullable=True)

    created_by = Column(
        Integer, ForeignKey("users.id"), nullable=False
    )

    received_by = Column(
        Integer, ForeignKey("users.id"), nullable=True
    )

    order_date = Column(Date, nullable=True)
    received_date = Column(Date, nullable=True)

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
    workshop = relationship("Workshop", back_populates="procurement_orders")
    supplier = relationship("Supplier", back_populates="procurement_orders")
    creator = relationship("User", foreign_keys=[created_by])
    receiver = relationship("User", foreign_keys=[received_by])
    items = relationship(
        "ProcurementItem",
        back_populates="order",
        cascade="all, delete-orphan"
    )


class ProcurementItem(Base):
    __tablename__ = "procurement_items"

    id = Column(Integer, primary_key=True, index=True)

    order_id = Column(
        Integer, ForeignKey("procurement_orders.id"), nullable=False
    )

    item_id = Column(
        Integer, ForeignKey("inventory_items.id"), nullable=False
    )

    quantity_ordered = Column(Integer, nullable=False)
    quantity_received = Column(Integer, default=0)
    unit_price = Column(Numeric(12, 2), nullable=False)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    # Relationships
    order = relationship("ProcurementOrder", back_populates="items")
    item = relationship("InventoryItem", back_populates="procurement_items")
