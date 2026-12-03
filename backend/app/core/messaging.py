from typing import Optional
from sqlalchemy.orm import Session

from app.models.notification import Notification, NotificationType
from app.models.whatsapp import WhatsAppConfig, MessageOutbox, DeliveryStatus
from app.models.user import User


def dispatch_notification(
    db: Session,
    recipient: User,
    title: str,
    message: str,
    notification_type: NotificationType,
    workshop_id: Optional[int] = None,
    reference_type: Optional[str] = None,
    reference_id: Optional[int] = None,
) -> Notification:
    """
    Create canonical in-portal notification AND queue WhatsApp outbox message
    if configured for the branch, or cleanly record portal fallback.
    """
    notif = Notification(
        user_id=recipient.id,
        title=title,
        message=message,
        notification_type=notification_type,
        reference_type=reference_type,
        reference_id=reference_id,
    )
    db.add(notif)

    wa_config = None
    if workshop_id is not None:
        wa_config = (
            db.query(WhatsAppConfig)
            .filter(WhatsAppConfig.workshop_id == workshop_id)
            .first()
        )

    if wa_config and wa_config.is_enabled and wa_config.phone_number_id:
        # In production this hands off to Meta WhatsApp Business Cloud API worker.
        # Recorded in outbox as queued; never fails or rolls back core transaction.
        outbox = MessageOutbox(
            workshop_id=workshop_id,
            recipient_user_id=recipient.id,
            destination_phone=recipient.phone,
            channel="whatsapp",
            message_type=notification_type.value,
            reference_type=reference_type,
            reference_id=reference_id,
            payload_summary=f"{title}: {message}",
            delivery_status=DeliveryStatus.QUEUED,
        )
        db.add(outbox)
    else:
        # Documented in-portal fallback when WhatsApp is not configured/enabled
        outbox = MessageOutbox(
            workshop_id=workshop_id,
            recipient_user_id=recipient.id,
            destination_phone=recipient.phone,
            channel="portal",
            message_type=notification_type.value,
            reference_type=reference_type,
            reference_id=reference_id,
            payload_summary=f"{title}: {message}",
            delivery_status=DeliveryStatus.FALLBACK_PORTAL,
            error_detail="WhatsApp Cloud API not enabled for this branch; delivered via portal.",
        )
        db.add(outbox)

    return notif
