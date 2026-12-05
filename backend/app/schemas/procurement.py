from datetime import date, datetime
from decimal import Decimal
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict, EmailStr


class SupplierCreate(BaseModel):
    workshop_id: int
    name: str = Field(min_length=2, max_length=200)
    contact_person: Optional[str] = Field(default=None, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=20)
    email: Optional[EmailStr] = None
    address: Optional[str] = None


class SupplierResponse(BaseModel):
    id: int
    workshop_id: int
    name: str
    contact_person: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ProcurementItemCreate(BaseModel):
    item_id: int
    quantity_ordered: int = Field(gt=0)
    unit_price: Decimal = Field(ge=0)


class ProcurementOrderCreate(BaseModel):
    workshop_id: int
    supplier_id: int
    invoice_reference: Optional[str] = Field(default=None, max_length=100)
    order_date: Optional[date] = None
    notes: Optional[str] = None
    items: List[ProcurementItemCreate] = Field(min_length=1)


class ProcurementReceiveRequest(BaseModel):
    idempotency_key: Optional[str] = Field(default=None, max_length=100)
    invoice_reference: Optional[str] = Field(default=None, max_length=100)
    received_date: Optional[date] = None
    notes: Optional[str] = None


class ProcurementItemResponse(BaseModel):
    id: int
    order_id: int
    item_id: int
    item_name: Optional[str] = None
    quantity_ordered: int
    quantity_received: int
    unit_price: Decimal

    model_config = ConfigDict(from_attributes=True)


class ProcurementOrderResponse(BaseModel):
    id: int
    workshop_id: int
    supplier_id: int
    supplier_name: Optional[str] = None
    status: str
    invoice_reference: Optional[str] = None
    receipt_filename: Optional[str] = None
    total_amount: Decimal
    notes: Optional[str] = None
    created_by: int
    received_by: Optional[int] = None
    order_date: Optional[date] = None
    received_date: Optional[date] = None
    created_at: datetime
    items: List[ProcurementItemResponse] = []

    model_config = ConfigDict(from_attributes=True)
