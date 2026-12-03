from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field, ConfigDict


class VehicleCreate(BaseModel):
    registration_number: str = Field(min_length=2, max_length=30)
    make: str = Field(min_length=1, max_length=50)
    model: str = Field(min_length=1, max_length=50)
    year: Optional[int] = Field(default=None, ge=1950, le=2035)
    color: Optional[str] = Field(default=None, max_length=30)
    vin_number: Optional[str] = Field(default=None, max_length=50)
    customer_id: Optional[int] = None  # Staff can specify customer; customer defaults to self


class VehicleUpdate(BaseModel):
    make: Optional[str] = Field(default=None, min_length=1, max_length=50)
    model: Optional[str] = Field(default=None, min_length=1, max_length=50)
    year: Optional[int] = Field(default=None, ge=1950, le=2035)
    color: Optional[str] = Field(default=None, max_length=30)
    vin_number: Optional[str] = Field(default=None, max_length=50)


class VehicleResponse(BaseModel):
    id: int
    registration_number: str
    make: str
    model: str
    year: Optional[int] = None
    color: Optional[str] = None
    vin_number: Optional[str] = None
    customer_id: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
