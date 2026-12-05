from sqlalchemy import (
    Column, Integer, String, DateTime, ForeignKey, Text,
    Enum, Numeric
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
import enum

from app.database.connection import Base


class InvoiceStatus(str, enum.Enum):
    DRAFT = "draft"
    FINALIZED = "finalized"
    ADJUSTED = "adjusted"
    CANCELLED = "cancelled"


class InvoiceLineType(str, enum.Enum):
    SERVICE = "service"
    PART = "part"
    LABOR = "labor"
    DISCOUNT = "discount"


class Invoice(Base):
    __tablename__ = "invoices"

    id = Column(Integer, primary_key=True, index=True)

    invoice_number = Column(
        String(50), unique=True, index=True, nullable=False
    )

    job_id = Column(
        Integer, ForeignKey("service_jobs.id"), nullable=False
    )

    workshop_id = Column(
        Integer, ForeignKey("workshops.id"), nullable=False
    )

    customer_id = Column(
        Integer, ForeignKey("users.id"), nullable=False
    )

    status = Column(
        Enum(InvoiceStatus, name="invoicestatus"),
        default=InvoiceStatus.DRAFT,
        nullable=False
    )

    subtotal = Column(Numeric(14, 2), default=0)
    discount_amount = Column(Numeric(14, 2), default=0)
    tax_rate = Column(Numeric(5, 2), default=0)
    tax_amount = Column(Numeric(14, 2), default=0)
    total_amount = Column(Numeric(14, 2), default=0)

    notes = Column(Text, nullable=True)

    finalized_by = Column(
        Integer, ForeignKey("users.id"), nullable=True
    )

    finalized_at = Column(
        DateTime(timezone=True), nullable=True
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
    job = relationship("ServiceJob", back_populates="invoice")
    workshop = relationship("Workshop", back_populates="invoices")
    customer = relationship("User", foreign_keys=[customer_id])
    finalizer = relationship("User", foreign_keys=[finalized_by])
    lines = relationship(
        "InvoiceLine",
        back_populates="invoice",
        cascade="all, delete-orphan"
    )
    adjustments = relationship(
        "InvoiceAdjustment",
        back_populates="invoice",
        cascade="all, delete-orphan"
    )


class InvoiceLine(Base):
    __tablename__ = "invoice_lines"

    id = Column(Integer, primary_key=True, index=True)

    invoice_id = Column(
        Integer, ForeignKey("invoices.id"), nullable=False
    )

    description = Column(String(300), nullable=False)

    line_type = Column(
        Enum(InvoiceLineType, name="invoicelinetype"),
        nullable=False
    )

    quantity = Column(Numeric(10, 2), default=1)
    unit_price = Column(Numeric(12, 2), nullable=False)
    total_price = Column(Numeric(14, 2), nullable=False)

    job_task_id = Column(
        Integer, ForeignKey("job_tasks.id"), nullable=True
    )

    inventory_item_id = Column(
        Integer, ForeignKey("inventory_items.id"), nullable=True
    )

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    # Relationships
    invoice = relationship("Invoice", back_populates="lines")


class InvoiceAdjustment(Base):
    __tablename__ = "invoice_adjustments"

    id = Column(Integer, primary_key=True, index=True)
    invoice_id = Column(Integer, ForeignKey("invoices.id"), nullable=False)
    workshop_id = Column(Integer, ForeignKey("workshops.id"), nullable=False)
    adjustment_type = Column(String(30), default="credit_note", nullable=False)  # credit_note | surcharge
    amount = Column(Numeric(14, 2), nullable=False)
    reason = Column(Text, nullable=False)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    invoice = relationship("Invoice", back_populates="adjustments")
