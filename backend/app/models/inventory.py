from sqlalchemy import (
    Column, Integer, String, DateTime, ForeignKey, Text,
    Enum, Numeric, Boolean
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
import enum

from app.database.connection import Base


class MovementType(str, enum.Enum):
    PURCHASE_RECEIPT = "purchase_receipt"
    CONSUMPTION = "consumption"
    RETURN = "return"
    ADJUSTMENT = "adjustment"
    TRANSFER = "transfer"


class InventoryItem(Base):
    __tablename__ = "inventory_items"

    id = Column(Integer, primary_key=True, index=True)

    workshop_id = Column(
        Integer, ForeignKey("workshops.id"), nullable=False
    )

    name = Column(String(200), nullable=False)
    sku = Column(String(50), nullable=True)
    category = Column(String(100), nullable=True)
    unit_of_measure = Column(String(30), default="piece")

    quantity_on_hand = Column(Integer, default=0, nullable=False)
    reserved_quantity = Column(Integer, default=0, nullable=False)
    reorder_threshold = Column(Integer, default=5, nullable=False)

    buying_price = Column(Numeric(12, 2), default=0)
    selling_price = Column(Numeric(12, 2), default=0)

    supplier_id = Column(
        Integer, ForeignKey("suppliers.id"), nullable=True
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
    workshop = relationship("Workshop", back_populates="inventory_items")
    supplier = relationship("Supplier", back_populates="items")
    stock_movements = relationship("StockMovement", back_populates="item")
    procurement_items = relationship("ProcurementItem", back_populates="item")


class StockMovement(Base):
    __tablename__ = "stock_movements"

    id = Column(Integer, primary_key=True, index=True)

    item_id = Column(
        Integer, ForeignKey("inventory_items.id"), nullable=False
    )

    workshop_id = Column(
        Integer, ForeignKey("workshops.id"), nullable=False
    )

    job_task_id = Column(
        Integer, ForeignKey("job_tasks.id"), nullable=True
    )

    movement_type = Column(
        Enum(MovementType, name="movementtype"),
        nullable=False
    )

    quantity = Column(Integer, nullable=False)
    previous_quantity = Column(Integer, nullable=True)
    new_quantity = Column(Integer, nullable=True)

    reference_note = Column(Text, nullable=True)

    performed_by = Column(
        Integer, ForeignKey("users.id"), nullable=False
    )

    idempotency_key = Column(String(100), nullable=True, unique=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    # Relationships
    item = relationship("InventoryItem", back_populates="stock_movements")
    job_task = relationship("JobTask", back_populates="stock_movements")
    performer = relationship("User", foreign_keys=[performed_by])
