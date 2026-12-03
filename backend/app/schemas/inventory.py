from datetime import datetime
from decimal import Decimal
from typing import Optional
from pydantic import BaseModel, Field, ConfigDict


class InventoryItemCreate(BaseModel):
    workshop_id: int
    name: str = Field(min_length=2, max_length=200)
    sku: Optional[str] = Field(default=None, max_length=50)
    category: Optional[str] = Field(default="General", max_length=100)
    unit_of_measure: str = Field(default="piece", max_length=30)
    quantity_on_hand: int = Field(default=0, ge=0)
    reorder_threshold: int = Field(default=5, ge=0)
    buying_price: Decimal = Field(default=Decimal("0.00"), ge=0)
    selling_price: Decimal = Field(default=Decimal("0.00"), ge=0)
    supplier_id: Optional[int] = None


class InventoryItemUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    sku: Optional[str] = Field(default=None, max_length=50)
    category: Optional[str] = Field(default=None, max_length=100)
    unit_of_measure: Optional[str] = Field(default=None, max_length=30)
    reorder_threshold: Optional[int] = Field(default=None, ge=0)
    buying_price: Optional[Decimal] = Field(default=None, ge=0)
    selling_price: Optional[Decimal] = Field(default=None, ge=0)
    supplier_id: Optional[int] = None
    is_active: Optional[bool] = None


class InventoryItemResponse(BaseModel):
    id: int
    workshop_id: int
    name: str
    sku: Optional[str] = None
    category: Optional[str] = None
    unit_of_measure: str
    quantity_on_hand: int
    reserved_quantity: int
    available_quantity: int = 0
    reorder_threshold: int
    buying_price: Decimal
    selling_price: Decimal
    supplier_id: Optional[int] = None
    is_low_stock: bool = False
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class StockMovementCreate(BaseModel):
    item_id: int
    movement_type: str = Field(pattern="^(consumption|return|adjustment|purchase_receipt)$")
    quantity: int = Field(gt=0)
    job_task_id: Optional[int] = None
    reference_note: Optional[str] = Field(default=None, max_length=500)
    idempotency_key: Optional[str] = Field(default=None, max_length=100)
    adjustment_direction: Optional[str] = Field(default="add", pattern="^(add|subtract)$")


class StockMovementResponse(BaseModel):
    id: int
    item_id: int
    item_name: Optional[str] = None
    workshop_id: int
    job_task_id: Optional[int] = None
    movement_type: str
    quantity: int
    previous_quantity: Optional[int] = None
    new_quantity: Optional[int] = None
    reference_note: Optional[str] = None
    performed_by: int
    performer_name: Optional[str] = None
    idempotency_key: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
