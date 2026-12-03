from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.vehicle import Vehicle
from app.models.service_job import ServiceJob
from app.models.appointment import Appointment
from app.schemas.vehicle import VehicleCreate, VehicleUpdate, VehicleResponse
from app.core.dependencies import get_current_user, get_accessible_workshop_ids
from app.core.audit import log_audit_event


router = APIRouter(prefix="/vehicles", tags=["Vehicles"])


@router.get("", response_model=List[VehicleResponse])
def list_vehicles(
    customer_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == UserRole.CUSTOMER:
        return (
            db.query(Vehicle)
            .filter(Vehicle.customer_id == current_user.id)
            .order_by(Vehicle.id.desc())
            .all()
        )

    query = db.query(Vehicle)
    if customer_id:
        query = query.filter(Vehicle.customer_id == customer_id)

    if current_user.role == UserRole.OWNER:
        return query.order_by(Vehicle.id.desc()).all()

    # Branch staff see vehicles that have appointments or service jobs at their branch
    branch_ids = get_accessible_workshop_ids(db, current_user)
    if not branch_ids:
        return []
    job_vids = db.query(ServiceJob.vehicle_id).filter(ServiceJob.workshop_id.in_(branch_ids))
    appt_vids = db.query(Appointment.vehicle_id).filter(Appointment.workshop_id.in_(branch_ids))
    cust_vids = db.query(Vehicle.id).join(User, Vehicle.customer_id == User.id).filter(User.workshop_id.in_(branch_ids))
    return (
        query.filter(
            Vehicle.id.in_(job_vids) | Vehicle.id.in_(appt_vids) | Vehicle.id.in_(cust_vids)
        )
        .order_by(Vehicle.id.desc())
        .all()
    )


@router.post("", response_model=VehicleResponse, status_code=status.HTTP_201_CREATED)
def register_vehicle(
    data: VehicleCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    reg = data.registration_number.strip().upper()
    if db.query(Vehicle).filter(Vehicle.registration_number == reg).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A vehicle with registration '{reg}' already exists.",
        )

    target_customer_id = current_user.id
    if current_user.role != UserRole.CUSTOMER and data.customer_id:
        cust = db.query(User).filter(User.id == data.customer_id).first()
        if not cust:
            raise HTTPException(status_code=404, detail="Customer account not found.")
        target_customer_id = cust.id

    vehicle = Vehicle(
        registration_number=reg,
        make=data.make.strip(),
        model=data.model.strip(),
        year=data.year,
        color=data.color,
        vin_number=data.vin_number,
        customer_id=target_customer_id,
    )
    db.add(vehicle)
    db.flush()
    log_audit_event(
        db,
        user_id=current_user.id,
        action="VEHICLE_REGISTERED",
        entity_type="vehicle",
        entity_id=vehicle.id,
        new_values={"registration_number": reg, "customer_id": target_customer_id},
    )
    db.commit()
    db.refresh(vehicle)
    return vehicle


@router.get("/{vehicle_id}", response_model=VehicleResponse)
def get_vehicle(
    vehicle_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    vehicle = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    if current_user.role == UserRole.CUSTOMER and vehicle.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied to another customer's vehicle.")
    return vehicle


@router.patch("/{vehicle_id}", response_model=VehicleResponse)
def update_vehicle(
    vehicle_id: int,
    data: VehicleUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    vehicle = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found.")
    if current_user.role == UserRole.CUSTOMER and vehicle.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied to another customer's vehicle.")

    for field, val in data.model_dump(exclude_unset=True).items():
        setattr(vehicle, field, val)

    db.commit()
    db.refresh(vehicle)
    return vehicle
