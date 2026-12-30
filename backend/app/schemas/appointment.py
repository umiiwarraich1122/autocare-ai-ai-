from datetime import date, time, datetime
from typing import List, Optional
from pydantic import BaseModel, Field, ConfigDict


class AppointmentCreate(BaseModel):
    vehicle_id: Optional[int] = None
    vehicle_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    vehicle_number: Optional[str] = Field(default=None, min_length=2, max_length=30)
    workshop_id: int
    preferred_date: date
    preferred_time: Optional[time] = None
    service_description: str = Field(min_length=3, max_length=2000)
    tasks: Optional[List[str]] = None
    source: Optional[str] = Field(default="online", pattern="^(online|walk_in|phone)$")
    customer_id: Optional[int] = None


class AppointmentDecision(BaseModel):
    status: str = Field(pattern="^(confirmed|rescheduled|rejected|cancelled|completed)$")
    manager_notes: Optional[str] = Field(default=None, max_length=1000)
    rejection_reason: Optional[str] = Field(default=None, max_length=1000)
    rescheduled_date: Optional[date] = None
    rescheduled_time: Optional[time] = None


class AppointmentResponse(BaseModel):
    id: int
    customer_id: int
    vehicle_id: int
    workshop_id: int
    preferred_date: date
    preferred_time: Optional[time] = None
    service_description: str
    tasks: Optional[List[str]] = None
    status: str
    source: str
    manager_notes: Optional[str] = None
    rejection_reason: Optional[str] = None
    rescheduled_date: Optional[date] = None
    rescheduled_time: Optional[time] = None
    created_at: datetime

    # Enriched display fields
    customer_name: Optional[str] = None
    vehicle_label: Optional[str] = None
    workshop_name: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)
