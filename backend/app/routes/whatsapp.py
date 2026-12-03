from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.notification import Notification
from app.models.whatsapp import WhatsAppConfig, MessageOutbox, DeliveryStatus
from app.schemas.whatsapp import (
    WhatsAppConfigUpdate,
    WhatsAppConfigResponse,
    NotificationResponse,
    MessageOutboxResponse,
)
from app.core.dependencies import (
    get_current_user,
    require_roles,
    get_accessible_workshop_ids,
    verify_workshop_access,
)
from app.core.audit import log_audit_event


router = APIRouter(tags=["Notifications & WhatsApp"])


@router.get("/notifications", response_model=List[NotificationResponse])
def get_my_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(50)
        .all()
    )


@router.patch("/notifications/{notification_id}/read", response_model=NotificationResponse)
def mark_notification_read(
    notification_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    notif = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == current_user.id)
        .first()
    )
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found.")
    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return notif


@router.post("/notifications/read-all")
def mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(Notification).filter(
        Notification.user_id == current_user.id, Notification.is_read == False
    ).update({"is_read": True})
    db.commit()
    return {"message": "All notifications marked as read."}


@router.get("/whatsapp/config/{workshop_id}", response_model=WhatsAppConfigResponse)
def get_whatsapp_config(
    workshop_id: int,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    verify_workshop_access(db, current_user, workshop_id)
    cfg = db.query(WhatsAppConfig).filter(WhatsAppConfig.workshop_id == workshop_id).first()
    if not cfg:
        return WhatsAppConfigResponse(
            workshop_id=workshop_id,
            provider="meta_cloud_api",
            is_enabled=False,
            fallback_to_portal=True,
        )
    return cfg


@router.put("/whatsapp/config", response_model=WhatsAppConfigResponse)
def upsert_whatsapp_config(
    data: WhatsAppConfigUpdate,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    verify_workshop_access(db, current_user, data.workshop_id)
    cfg = db.query(WhatsAppConfig).filter(WhatsAppConfig.workshop_id == data.workshop_id).first()
    if not cfg:
        cfg = WhatsAppConfig(workshop_id=data.workshop_id)
        db.add(cfg)

    cfg.provider = data.provider
    cfg.is_enabled = data.is_enabled
    cfg.phone_number_id = data.phone_number_id
    cfg.business_account_id = data.business_account_id
    cfg.template_namespace = data.template_namespace
    cfg.fallback_to_portal = data.fallback_to_portal
    cfg.updated_by = current_user.id

    log_audit_event(
        db,
        user_id=current_user.id,
        action="WHATSAPP_CONFIG_UPDATED",
        entity_type="whatsapp_config",
        entity_id=data.workshop_id,
        new_values={"is_enabled": data.is_enabled, "fallback_to_portal": data.fallback_to_portal},
    )
    db.commit()
    db.refresh(cfg)
    return cfg


@router.get("/whatsapp/outbox", response_model=List[MessageOutboxResponse])
def list_message_outbox(
    workshop_id: Optional[int] = None,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    accessible = get_accessible_workshop_ids(db, current_user)
    query = db.query(MessageOutbox)
    if workshop_id is not None:
        verify_workshop_access(db, current_user, workshop_id)
        query = query.filter(MessageOutbox.workshop_id == workshop_id)
    else:
        if not accessible:
            return []
        query = query.filter(MessageOutbox.workshop_id.in_(accessible))

    return query.order_by(MessageOutbox.created_at.desc()).limit(100).all()


@router.post("/whatsapp/outbox/{outbox_id}/retry", response_model=MessageOutboxResponse)
def retry_outbox_message(
    outbox_id: int,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    msg = db.query(MessageOutbox).filter(MessageOutbox.id == outbox_id).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Outbox message not found.")
    if msg.workshop_id:
        verify_workshop_access(db, current_user, msg.workshop_id)

    cfg = (
        db.query(WhatsAppConfig)
        .filter(WhatsAppConfig.workshop_id == msg.workshop_id)
        .first()
        if msg.workshop_id
        else None
    )
    msg.retry_count += 1
    if cfg and cfg.is_enabled and cfg.phone_number_id:
        msg.channel = "whatsapp"
        msg.delivery_status = DeliveryStatus.QUEUED
        msg.error_detail = None
    else:
        msg.channel = "portal"
        msg.delivery_status = DeliveryStatus.FALLBACK_PORTAL
        msg.error_detail = "WhatsApp Cloud API disabled; portal fallback remains active."

    db.commit()
    db.refresh(msg)
    return msg
