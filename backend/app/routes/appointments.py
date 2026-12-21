from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.vehicle import Vehicle
from app.models.workshop import Workshop
from app.models.appointment import Appointment, AppointmentStatus, AppointmentSource
from app.models.notification import NotificationType
from app.schemas.appointment import (
    AppointmentCreate,
    AppointmentDecision,
    AppointmentResponse,
)
from app.core.dependencies import (
    get_current_user,
    get_accessible_workshop_ids,
    verify_workshop_access,
)
from app.core.audit import log_audit_event
from app.core.messaging import dispatch_notification


router = APIRouter(prefix="/appointments", tags=["Appointments"])


def _serialize_appointment(appt: Appointment, db: Session) -> AppointmentResponse:
    customer = db.query(User).filter(User.id == appt.customer_id).first()
    vehicle = db.query(Vehicle).filter(Vehicle.id == appt.vehicle_id).first()
    workshop = db.query(Workshop).filter(Workshop.id == appt.workshop_id).first()
    return AppointmentResponse(
        id=appt.id,
        customer_id=appt.customer_id,
        vehicle_id=appt.vehicle_id,
        workshop_id=appt.workshop_id,
        preferred_date=appt.preferred_date,
        preferred_time=appt.preferred_time,
        service_description=appt.service_description,
        status=appt.status.value,
        source=appt.source.value,
        manager_notes=appt.manager_notes,
        rejection_reason=appt.rejection_reason,
        rescheduled_date=appt.rescheduled_date,
        rescheduled_time=appt.rescheduled_time,
        created_at=appt.created_at,
        customer_name=customer.full_name if customer else None,
        vehicle_label=f"{vehicle.make} {vehicle.model} ({vehicle.registration_number})" if vehicle else None,
        workshop_name=workshop.name if workshop else None,
    )


@router.get("", response_model=List[AppointmentResponse])
def list_appointments(
    workshop_id: Optional[int] = None,
    status_filter: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Appointment)

    if current_user.role == UserRole.CUSTOMER:
        query = query.filter(Appointment.customer_id == current_user.id)
    else:
        accessible = get_accessible_workshop_ids(db, current_user)
        if workshop_id is not None:
            verify_workshop_access(db, current_user, workshop_id)
            query = query.filter(Appointment.workshop_id == workshop_id)
        else:
            if not accessible:
                return []
            query = query.filter(Appointment.workshop_id.in_(accessible))

    if status_filter:
        query = query.filter(Appointment.status == AppointmentStatus(status_filter))

    items = query.order_by(Appointment.created_at.desc()).all()
    return [_serialize_appointment(a, db) for a in items]


@router.post("", response_model=AppointmentResponse, status_code=status.HTTP_201_CREATED)
def create_appointment(
    data: AppointmentCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    branch = db.query(Workshop).filter(Workshop.id == data.workshop_id, Workshop.is_active == True).first()
    if not branch:
        raise HTTPException(status_code=404, detail="Workshop branch not found or inactive.")

    vehicle = db.query(Vehicle).filter(Vehicle.id == data.vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found.")

    if current_user.role == UserRole.OWNER:
        raise HTTPException(
            status_code=403,
            detail="Owners oversee branches and do not create operational appointments. Branch managers handle walk-in bookings.",
        )

    if current_user.role == UserRole.CUSTOMER and vehicle.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only book appointments for your own vehicles.")

    if current_user.role in (UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF):
        verify_workshop_access(db, current_user, data.workshop_id)

    customer_id = vehicle.customer_id if current_user.role != UserRole.CUSTOMER else current_user.id

    # Duplicate submission protection
    duplicate = (
        db.query(Appointment)
        .filter(
            Appointment.vehicle_id == data.vehicle_id,
            Appointment.workshop_id == data.workshop_id,
            Appointment.preferred_date == data.preferred_date,
            Appointment.status.in_([AppointmentStatus.REQUESTED, AppointmentStatus.CONFIRMED]),
        )
        .first()
    )
    if duplicate:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An active appointment for this vehicle on the selected date already exists.",
        )

    source_enum = AppointmentSource(data.source or "online")
    initial_status = (
        AppointmentStatus.CONFIRMED
        if source_enum == AppointmentSource.WALK_IN and current_user.role != UserRole.CUSTOMER
        else AppointmentStatus.REQUESTED
    )

    appt = Appointment(
        customer_id=customer_id,
        vehicle_id=data.vehicle_id,
        workshop_id=data.workshop_id,
        preferred_date=data.preferred_date,
        preferred_time=data.preferred_time,
        service_description=data.service_description.strip(),
        status=initial_status,
        source=source_enum,
    )
    db.add(appt)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        action="APPOINTMENT_CREATED",
        entity_type="appointment",
        entity_id=appt.id,
        new_values={"status": initial_status.value, "workshop_id": branch.id},
    )
    db.commit()
    db.refresh(appt)
    return _serialize_appointment(appt, db)


@router.patch("/{appointment_id}/decision", response_model=AppointmentResponse)
def decide_appointment(
    appointment_id: int,
    decision: AppointmentDecision,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    appt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found.")

    if current_user.role == UserRole.CUSTOMER:
        if appt.customer_id != current_user.id:
            raise HTTPException(status_code=403, detail="Access denied.")
        if decision.status != "cancelled":
            raise HTTPException(status_code=403, detail="Customers may only cancel their own appointments.")
    elif current_user.role == UserRole.MANAGER:
        verify_workshop_access(db, current_user, appt.workshop_id)
    else:
        raise HTTPException(status_code=403, detail="Only branch managers can decide appointments.")

    old_status = appt.status.value
    new_status = AppointmentStatus(decision.status)

    # Check overlapping confirmed bookings if confirming or rescheduling
    if new_status in (AppointmentStatus.CONFIRMED, AppointmentStatus.RESCHEDULED):
        target_date = decision.rescheduled_date or appt.preferred_date
        target_time = decision.rescheduled_time or appt.preferred_time
        if target_time:
            overlap = (
                db.query(Appointment)
                .filter(
                    Appointment.id != appt.id,
                    Appointment.workshop_id == appt.workshop_id,
                    Appointment.status == AppointmentStatus.CONFIRMED,
                    Appointment.preferred_date == target_date,
                    Appointment.preferred_time == target_time,
                )
                .count()
            )
            if overlap >= 3:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Branch capacity reached for this time slot. Please reschedule.",
                )

    appt.status = new_status
    if decision.manager_notes is not None:
        appt.manager_notes = decision.manager_notes
    if decision.rejection_reason is not None:
        appt.rejection_reason = decision.rejection_reason
    if decision.rescheduled_date is not None:
        appt.rescheduled_date = decision.rescheduled_date
    if decision.rescheduled_time is not None:
        appt.rescheduled_time = decision.rescheduled_time

    customer = db.query(User).filter(User.id == appt.customer_id).first()
    if customer:
        dispatch_notification(
            db,
            recipient=customer,
            title=f"Appointment {new_status.value.title()}",
            message=f"Your appointment #{appt.id} is now {new_status.value}. {decision.manager_notes or decision.rejection_reason or ''}".strip(),
            notification_type=NotificationType.APPOINTMENT,
            workshop_id=appt.workshop_id,
            reference_type="appointment",
            reference_id=appt.id,
        )

    log_audit_event(
        db,
        user_id=current_user.id,
        action="APPOINTMENT_DECISION",
        entity_type="appointment",
        entity_id=appt.id,
        old_values={"status": old_status},
        new_values={"status": new_status.value},
    )
    db.commit()
    db.refresh(appt)
    return _serialize_appointment(appt, db)
