from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field, ConfigDict


class WhatsAppConfigUpdate(BaseModel):
    workshop_id: int
    provider: str = Field(default="meta_cloud_api", max_length=50)
    is_enabled: bool = False
    phone_number_id: Optional[str] = Field(default=None, max_length=100)
    business_account_id: Optional[str] = Field(default=None, max_length=100)
    template_namespace: Optional[str] = Field(default=None, max_length=100)
    fallback_to_portal: bool = True


class WhatsAppConfigResponse(BaseModel):
    id: Optional[int] = None
    workshop_id: int
    provider: str
    is_enabled: bool
    phone_number_id: Optional[str] = None
    business_account_id: Optional[str] = None
    template_namespace: Optional[str] = None
    fallback_to_portal: bool
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class NotificationResponse(BaseModel):
    id: int
    user_id: int
    title: str
    message: str
    notification_type: str
    reference_id: Optional[int] = None
    reference_type: Optional[str] = None
    is_read: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class MessageOutboxResponse(BaseModel):
    id: int
    workshop_id: Optional[int] = None
    recipient_user_id: int
    destination_phone: Optional[str] = None
    channel: str
    message_type: str
    reference_type: Optional[str] = None
    reference_id: Optional[int] = None
    payload_summary: str
    delivery_status: str
    retry_count: int
    error_detail: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
