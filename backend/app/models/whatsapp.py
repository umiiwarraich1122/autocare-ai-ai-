from sqlalchemy import (
    Column, Integer, String, Boolean, DateTime, ForeignKey, Text, Enum
)
from sqlalchemy.sql import func
import enum

from app.database.connection import Base


class DeliveryStatus(str, enum.Enum):
    QUEUED = "queued"
    SENT = "sent"
    FAILED = "failed"
    FALLBACK_PORTAL = "fallback_portal"


class WhatsAppConfig(Base):
    __tablename__ = "whatsapp_configs"

    id = Column(Integer, primary_key=True, index=True)
    workshop_id = Column(Integer, ForeignKey("workshops.id"), nullable=False, unique=True)
    provider = Column(String(50), default="meta_cloud_api", nullable=False)
    is_enabled = Column(Boolean, default=False, nullable=False)
    phone_number_id = Column(String(100), nullable=True)
    business_account_id = Column(String(100), nullable=True)
    template_namespace = Column(String(100), nullable=True)
    fallback_to_portal = Column(Boolean, default=True, nullable=False)
    updated_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class MessageOutbox(Base):
    __tablename__ = "message_outbox"

    id = Column(Integer, primary_key=True, index=True)
    workshop_id = Column(Integer, ForeignKey("workshops.id"), nullable=True)
    recipient_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    destination_phone = Column(String(30), nullable=True)
    channel = Column(String(30), default="portal", nullable=False)  # whatsapp | portal
    message_type = Column(String(50), nullable=False)  # invoice | appointment | approval | reminder
    reference_type = Column(String(50), nullable=True)
    reference_id = Column(Integer, nullable=True)
    payload_summary = Column(Text, nullable=False)
    delivery_status = Column(
        Enum(DeliveryStatus, name="deliverystatus"),
        default=DeliveryStatus.QUEUED,
        nullable=False
    )
    retry_count = Column(Integer, default=0, nullable=False)
    provider_message_id = Column(String(150), nullable=True)
    error_detail = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
