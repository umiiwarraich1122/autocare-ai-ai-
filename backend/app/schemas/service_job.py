from datetime import datetime
from decimal import Decimal
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict


class JobTaskCreate(BaseModel):
    description: str = Field(min_length=2, max_length=1000)
    mechanic_id: Optional[int] = None
    priority: int = Field(default=0, ge=0, le=10)
    estimated_cost: Optional[Decimal] = Field(default=Decimal("0.00"), ge=0)
    is_additional: bool = False
    notes: Optional[str] = None


class JobTaskUpdate(BaseModel):
    status: Optional[str] = Field(default=None, pattern="^(pending|in_progress|completed|blocked|cancelled)$")
    mechanic_id: Optional[int] = None
    actual_cost: Optional[Decimal] = Field(default=None, ge=0)
    notes: Optional[str] = None
    completion_method: Optional[str] = Field(default="manual", pattern="^(manual|voice)$")
    reopen_reason: Optional[str] = None


class AdditionalWorkDecision(BaseModel):
    approved: bool
    reason: Optional[str] = None


class JobTaskResponse(BaseModel):
    id: int
    job_id: int
    description: str
    mechanic_id: Optional[int] = None
    mechanic_name: Optional[str] = None
    status: str
    priority: int
    is_additional: bool
    customer_approved: Optional[bool] = None
    estimated_cost: Optional[Decimal] = None
    actual_cost: Optional[Decimal] = None
    notes: Optional[str] = None
    completion_method: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class WalkInCarCreate(BaseModel):
    workshop_id: Optional[int] = None
    car_name: str = Field(min_length=2, max_length=120)
    model_year: Optional[int] = Field(default=None, ge=1950, le=2035)
    registration_number: str = Field(min_length=2, max_length=40)
    owner_name: str = Field(min_length=2, max_length=120)
    owner_email: str = Field(min_length=5, max_length=150)
    owner_password: str = Field(min_length=4, max_length=100)
    owner_phone: Optional[str] = Field(default=None, max_length=30)
    mechanic_id: int
    tasks: List[str] = Field(min_length=1)
    notes: Optional[str] = Field(default=None, max_length=1000)


class ServiceJobCreate(BaseModel):
    appointment_id: Optional[int] = None
    vehicle_id: int
    workshop_id: int
    symptoms: Optional[str] = None
    notes: Optional[str] = None
    tasks: Optional[List[JobTaskCreate]] = None


class ServiceJobStatusUpdate(BaseModel):
    status: str = Field(
        pattern="^(checked_in|in_progress|waiting_approval|ready_for_billing|completed|released)$"
    )
    notes: Optional[str] = None
    reason: Optional[str] = None


class ServiceJobResponse(BaseModel):
    id: int
    appointment_id: Optional[int] = None
    vehicle_id: int
    workshop_id: int
    manager_id: Optional[int] = None
    status: str
    check_in_time: Optional[datetime] = None
    check_out_time: Optional[datetime] = None
    notes: Optional[str] = None
    symptoms: Optional[str] = None
    created_at: datetime
    updated_at: Optional[datetime] = None

    vehicle_label: Optional[str] = None
    customer_name: Optional[str] = None
    workshop_name: Optional[str] = None
    tasks: List[JobTaskResponse] = []
    parts_used: List[dict] = []
    invoice_id: Optional[int] = None
    invoice_total: Optional[Decimal] = None

    model_config = ConfigDict(from_attributes=True)


class ServiceFeedbackCreate(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: Optional[str] = Field(default=None, max_length=1500)
    has_dispute: bool = False
    disputed_item: Optional[str] = Field(default=None, max_length=300)


class ServiceFeedbackReview(BaseModel):
    dispute_status: str = Field(pattern="^(reviewed|resolved)$")
    manager_resolution_note: str = Field(min_length=3, max_length=1000)


class ServiceFeedbackResponse(BaseModel):
    id: int
    job_id: int
    workshop_id: int
    customer_id: int
    customer_name: Optional[str] = None
    rating: int
    comment: Optional[str] = None
    has_dispute: bool
    disputed_item: Optional[str] = None
    dispute_status: str
    manager_resolution_note: Optional[str] = None
    reviewed_by: Optional[int] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class WalkInCarCreate(BaseModel):
    workshop_id: Optional[int] = None
    car_name: str = Field(min_length=2, max_length=120)
    model_year: Optional[int] = Field(default=None, ge=1950, le=2035)
    registration_number: str = Field(min_length=2, max_length=40)
    owner_name: str = Field(min_length=2, max_length=120)
    owner_email: str = Field(min_length=5, max_length=150)
    owner_password: str = Field(min_length=4, max_length=100)
    owner_phone: Optional[str] = Field(default=None, max_length=30)
    mechanic_id: int
    tasks: List[str] = Field(min_length=1)
    notes: Optional[str] = Field(default=None, max_length=1000)
