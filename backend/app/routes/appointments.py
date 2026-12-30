from typing import List, Optional
import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.vehicle import Vehicle
from app.models.workshop import Workshop
from app.models.appointment import Appointment, AppointmentStatus, AppointmentSource
from app.models.service_job import ServiceJob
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


def _format_vehicle_label(vehicle: Optional[Vehicle]) -> Optional[str]:
    if not vehicle:
        return None
    base = f"{vehicle.make} {vehicle.model}".strip()
    if vehicle.registration_number and not vehicle.registration_number.startswith("CAR-"):
        return f"{base} ({vehicle.registration_number})"
    return base


def _serialize_appointment(
    appt: Appointment,
    db: Session,
    customer_map: Optional[dict] = None,
    vehicle_map: Optional[dict] = None,
    workshop_map: Optional[dict] = None,
) -> AppointmentResponse:
    customer = (
        customer_map.get(appt.customer_id)
        if customer_map is not None
        else db.query(User).filter(User.id == appt.customer_id).first()
    )
    vehicle = (
        vehicle_map.get(appt.vehicle_id)
        if vehicle_map is not None
        else db.query(Vehicle).filter(Vehicle.id == appt.vehicle_id).first()
    )
    workshop = (
        workshop_map.get(appt.workshop_id)
        if workshop_map is not None
        else db.query(Workshop).filter(Workshop.id == appt.workshop_id).first()
    )
    return AppointmentResponse(
        id=appt.id,
        customer_id=appt.customer_id,
        vehicle_id=appt.vehicle_id,
        workshop_id=appt.workshop_id,
        preferred_date=appt.preferred_date,
        preferred_time=appt.preferred_time,
        service_description=appt.service_description,
        tasks=appt.requested_tasks or [],
        status=appt.status.value,
        source=appt.source.value,
        manager_notes=appt.manager_notes,
        rejection_reason=appt.rejection_reason,
        rescheduled_date=appt.rescheduled_date,
        rescheduled_time=appt.rescheduled_time,
        created_at=appt.created_at,
        customer_name=customer.full_name if customer else None,
        vehicle_label=_format_vehicle_label(vehicle),
        workshop_name=workshop.name if workshop else None,
    )


def _serialize_appointments(appts: List[Appointment], db: Session) -> List[AppointmentResponse]:
    if not appts:
        return []
    cids = {a.customer_id for a in appts}
    vids = {a.vehicle_id for a in appts}
    wids = {a.workshop_id for a in appts}
    customer_map = {u.id: u for u in db.query(User).filter(User.id.in_(cids)).all()} if cids else {}
    vehicle_map = {v.id: v for v in db.query(Vehicle).filter(Vehicle.id.in_(vids)).all()} if vids else {}
    workshop_map = {w.id: w for w in db.query(Workshop).filter(Workshop.id.in_(wids)).all()} if wids else {}
    return [_serialize_appointment(a, db, customer_map, vehicle_map, workshop_map) for a in appts]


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
    return _serialize_appointments(items, db)


@router.post("", response_model=AppointmentResponse, status_code=status.HTTP_201_CREATED)
def create_appointment(
    data: AppointmentCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    branch = db.query(Workshop).filter(Workshop.id == data.workshop_id, Workshop.is_active == True).first()
    if not branch:
        raise HTTPException(status_code=404, detail="Workshop branch not found or inactive.")

    if current_user.role == UserRole.OWNER:
        raise HTTPException(
            status_code=403,
            detail="Owners oversee branches and do not create operational appointments. Branch managers handle walk-in bookings.",
        )

    if current_user.role in (UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF):
        verify_workshop_access(db, current_user, data.workshop_id)

    vehicle = None
    if data.vehicle_id is not None:
        vehicle = db.query(Vehicle).filter(Vehicle.id == data.vehicle_id).first()
        if not vehicle:
            raise HTTPException(status_code=404, detail="Vehicle not found.")
        if current_user.role == UserRole.CUSTOMER and vehicle.customer_id != current_user.id:
            raise HTTPException(status_code=403, detail="You can only book appointments for your own vehicles.")
        customer_id = vehicle.customer_id if current_user.role != UserRole.CUSTOMER else current_user.id
    else:
        raw_name = (data.vehicle_name or "").strip()
        if not raw_name:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Please enter your car name.",
            )
        if current_user.role == UserRole.CUSTOMER:
            customer_id = current_user.id
        else:
            if not data.customer_id:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Please select a customer for this booking.",
                )
            customer = db.query(User).filter(User.id == data.customer_id, User.role == UserRole.CUSTOMER).first()
            if not customer:
                raise HTTPException(status_code=404, detail="Customer not found.")
            customer_id = customer.id

        parts = raw_name.split(None, 1)
        make_val = parts[0][:50]
        model_val = (parts[1] if len(parts) > 1 else "").strip()[:50]
        reg_num = (data.vehicle_number or "").strip().upper()[:30]

        if reg_num:
            existing_reg = (
                db.query(Vehicle)
                .filter(func.lower(Vehicle.registration_number) == reg_num.lower())
                .first()
            )
            if existing_reg:
                if existing_reg.customer_id != customer_id:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="A vehicle with this car number is already registered to another account.",
                    )
                existing_reg.make = make_val
                existing_reg.model = model_val
                vehicle = existing_reg
            else:
                vehicle = Vehicle(
                    registration_number=reg_num,
                    make=make_val,
                    model=model_val,
                    customer_id=customer_id,
                )
                db.add(vehicle)
                db.flush()
        else:
            vehicle = (
                db.query(Vehicle)
                .filter(
                    Vehicle.customer_id == customer_id,
                    func.lower(Vehicle.make) == make_val.lower(),
                    func.lower(Vehicle.model) == model_val.lower(),
                )
                .first()
            )
            if not vehicle:
                vehicle = Vehicle(
                    registration_number=f"CAR-{uuid.uuid4().hex[:8].upper()}",
                    make=make_val,
                    model=model_val,
                    customer_id=customer_id,
                )
                db.add(vehicle)
                db.flush()

    # Duplicate submission protection
    duplicate = (
        db.query(Appointment)
        .filter(
            Appointment.vehicle_id == vehicle.id,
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

    clean_tasks = [t.strip() for t in (data.tasks or []) if t and t.strip()]

    appt = Appointment(
        customer_id=customer_id,
        vehicle_id=vehicle.id,
        workshop_id=data.workshop_id,
        preferred_date=data.preferred_date,
        preferred_time=data.preferred_time,
        service_description=data.service_description.strip(),
        requested_tasks=clean_tasks or None,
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


@router.delete("/{appointment_id}", status_code=status.HTTP_200_OK)
def delete_appointment(
    appointment_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    appt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found.")

    if current_user.role == UserRole.CUSTOMER:
        if appt.customer_id != current_user.id:
            raise HTTPException(status_code=403, detail="You can only delete your own appointments.")
    elif current_user.role == UserRole.MANAGER:
        verify_workshop_access(db, current_user, appt.workshop_id)
    else:
        raise HTTPException(status_code=403, detail="Only customers or branch managers can delete appointments.")

    # Unlink any service job referencing this appointment
    linked_jobs = db.query(ServiceJob).filter(ServiceJob.appointment_id == appt.id).all()
    for job in linked_jobs:
        job.appointment_id = None

    log_audit_event(
        db,
        user_id=current_user.id,
        action="APPOINTMENT_DELETED",
        entity_type="appointment",
        entity_id=appt.id,
        old_values={"status": appt.status.value, "workshop_id": appt.workshop_id},
    )
    db.delete(appt)
    db.commit()
    return {"message": f"Appointment #{appointment_id} deleted."}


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
        if new_status == AppointmentStatus.CONFIRMED:
            notif_title = "Appointment Booked"
            notif_msg = f"Your appointment #{appt.id} has been confirmed and booked. {decision.manager_notes or ''}".strip()
        elif new_status == AppointmentStatus.COMPLETED:
            notif_title = "Work Completed"
            notif_msg = f"Work on your vehicle for appointment #{appt.id} is now complete. {decision.manager_notes or ''}".strip()
        else:
            notif_title = f"Appointment {new_status.value.title()}"
            notif_msg = f"Your appointment #{appt.id} is now {new_status.value}. {decision.manager_notes or decision.rejection_reason or ''}".strip()
        dispatch_notification(
            db,
            recipient=customer,
            title=notif_title,
            message=notif_msg,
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


@router.delete("/{appointment_id}", status_code=status.HTTP_200_OK)
def delete_appointment(
    appointment_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    appt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found.")

    if current_user.role == UserRole.CUSTOMER:
        if appt.customer_id != current_user.id:
            raise HTTPException(status_code=403, detail="You can only delete your own appointments.")
    elif current_user.role == UserRole.MANAGER:
        verify_workshop_access(db, current_user, appt.workshop_id)
    else:
        raise HTTPException(status_code=403, detail="Only customers or branch managers can delete appointments.")

    # Unlink any service job referencing this appointment
    linked_jobs = db.query(ServiceJob).filter(ServiceJob.appointment_id == appt.id).all()
    for job in linked_jobs:
        job.appointment_id = None

    log_audit_event(
        db,
        user_id=current_user.id,
        action="APPOINTMENT_DELETED",
        entity_type="appointment",
        entity_id=appt.id,
        old_values={"status": appt.status.value, "workshop_id": appt.workshop_id},
    )
    db.delete(appt)
    db.commit()
    return {"message": f"Appointment #{appointment_id} deleted."}
