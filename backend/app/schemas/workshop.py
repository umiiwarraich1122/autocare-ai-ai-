from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field, ConfigDict, EmailStr


class WorkshopCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    address: Optional[str] = Field(default=None, max_length=500)
    city: Optional[str] = Field(default=None, max_length=100)
    state: Optional[str] = Field(default=None, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=20)
    email: Optional[str] = None
    manager_name: Optional[str] = Field(default=None, max_length=100)
    manager_password: Optional[str] = Field(default=None, min_length=8, max_length=128)
    operating_hours: Optional[str] = Field(default="Mon-Sat 09:00 AM - 07:00 PM", max_length=200)


class WorkshopUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    address: Optional[str] = Field(default=None, max_length=500)
    city: Optional[str] = Field(default=None, max_length=100)
    state: Optional[str] = Field(default=None, max_length=100)
    phone: Optional[str] = Field(default=None, max_length=20)
    email: Optional[str] = None
    operating_hours: Optional[str] = Field(default=None, max_length=200)
    is_active: Optional[bool] = None


class WorkshopResponse(BaseModel):
    id: int
    name: str
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    operating_hours: Optional[str] = None
    owner_id: int
    is_active: bool
    manager_email: Optional[str] = None
    manager_password: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
