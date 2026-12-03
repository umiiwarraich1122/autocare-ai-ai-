from sqlalchemy import (
    Column, Integer, String, DateTime, ForeignKey, Text,
    Boolean, Enum
)
from sqlalchemy.sql import func
import enum

from app.database.connection import Base


class NotificationType(str, enum.Enum):
    APPOINTMENT = "appointment"
    JOB_UPDATE = "job_update"
    APPROVAL_REQUEST = "approval_request"
    INVOICE = "invoice"
    INVENTORY_ALERT = "inventory_alert"
    SYSTEM = "system"


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(
        Integer, ForeignKey("users.id"), nullable=False
    )

    title = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)

    notification_type = Column(
        Enum(NotificationType, name="notificationtype"),
        default=NotificationType.SYSTEM,
        nullable=False
    )

    reference_id = Column(Integer, nullable=True)
    reference_type = Column(String(50), nullable=True)

    is_read = Column(Boolean, default=False, nullable=False)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
