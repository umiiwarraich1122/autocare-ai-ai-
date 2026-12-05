from datetime import datetime
from decimal import Decimal
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict


class InvoiceLineCreate(BaseModel):
    description: str = Field(min_length=2, max_length=300)
    line_type: str = Field(pattern="^(service|part|labor|discount)$")
    quantity: Decimal = Field(default=Decimal("1"), gt=0)
    unit_price: Decimal = Field(ge=0)


class InvoiceGenerateRequest(BaseModel):
    job_id: int
    discount_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    tax_rate: Decimal = Field(default=Decimal("0.00"), ge=0, le=100)
    notes: Optional[str] = None
    extra_lines: Optional[List[InvoiceLineCreate]] = None


class InvoiceUpdateDraft(BaseModel):
    discount_amount: Optional[Decimal] = Field(default=None, ge=0)
    tax_rate: Optional[Decimal] = Field(default=None, ge=0, le=100)
    notes: Optional[str] = None


class InvoiceFinalizeRequest(BaseModel):
    idempotency_key: Optional[str] = Field(default=None, max_length=100)
    notes: Optional[str] = None


class InvoiceAdjustmentCreate(BaseModel):
    adjustment_type: str = Field(default="credit_note", pattern="^(credit_note|surcharge)$")
    amount: Decimal = Field(gt=0)
    reason: str = Field(min_length=3, max_length=500)


class InvoiceAdjustmentResponse(BaseModel):
    id: int
    invoice_id: int
    adjustment_type: str
    amount: Decimal
    reason: str
    created_by: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class InvoiceLineResponse(BaseModel):
    id: int
    invoice_id: int
    description: str
    line_type: str
    quantity: Decimal
    unit_price: Decimal
    total_price: Decimal

    model_config = ConfigDict(from_attributes=True)


class InvoiceResponse(BaseModel):
    id: int
    invoice_number: str
    job_id: int
    workshop_id: int
    workshop_name: Optional[str] = None
    customer_id: int
    customer_name: Optional[str] = None
    vehicle_label: Optional[str] = None
    status: str
    subtotal: Decimal
    discount_amount: Decimal
    tax_rate: Decimal
    tax_amount: Decimal
    total_amount: Decimal
    notes: Optional[str] = None
    finalized_by: Optional[int] = None
    finalized_at: Optional[datetime] = None
    created_at: datetime
    lines: List[InvoiceLineResponse] = []
    adjustments: List[InvoiceAdjustmentResponse] = []

    model_config = ConfigDict(from_attributes=True)
