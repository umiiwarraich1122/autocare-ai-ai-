from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.vehicle import Vehicle
from app.models.service_job import ServiceJob
from app.models.appointment import Appointment

from app.schemas.vehicle import (
    VehicleCreate,
    VehicleUpdate,
    VehicleResponse,
)

from app.core.dependencies import (
    get_current_user,
    get_accessible_workshop_ids,
)

from app.core.audit import log_audit_event


router = APIRouter(prefix="/vehicles", tags=["Vehicles"])


# ---------------------------------------------------------
# HELPER: Check whether a vehicle belongs to user's branch
# ---------------------------------------------------------

def check_vehicle_access(
    db: Session,
    vehicle: Vehicle,
    current_user: User,
) -> bool:

    if current_user.role == UserRole.CUSTOMER:
        return vehicle.customer_id == current_user.id

    branch_ids = get_accessible_workshop_ids(db, current_user)

    if not branch_ids:
        return False

    customer_ids = (
        db.query(User.id)
        .filter(User.workshop_id.in_(branch_ids))
    )

    job_vehicle_ids = (
        db.query(ServiceJob.vehicle_id)
        .filter(ServiceJob.workshop_id.in_(branch_ids))
    )

    appointment_vehicle_ids = (
        db.query(Appointment.vehicle_id)
        .filter(Appointment.workshop_id.in_(branch_ids))
    )

    accessible_vehicle = (
        db.query(Vehicle.id)
        .filter(Vehicle.id == vehicle.id)
        .filter(
            or_(
                Vehicle.customer_id.in_(customer_ids),
                Vehicle.id.in_(job_vehicle_ids),
                Vehicle.id.in_(appointment_vehicle_ids),
            )
        )
        .first()
    )

    return accessible_vehicle is not None


# ---------------------------------------------------------
# GET: List branch customers (for Manager walk-in vehicle registration)
# ---------------------------------------------------------

@router.get("/customers")
def list_branch_customers(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role not in (UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF):
        raise HTTPException(status_code=403, detail="Only branch staff can list customers for walk-in registration.")

    branch_ids = get_accessible_workshop_ids(db, current_user)
    if not branch_ids:
        return []

    customers = (
        db.query(User)
        .filter(User.role == UserRole.CUSTOMER, User.is_active == True)
        .filter((User.workshop_id.in_(branch_ids)) | (User.workshop_id == None))
        .order_by(User.full_name.asc())
        .all()
    )
    return [
        {"id": c.id, "full_name": c.full_name, "email": c.email, "phone": c.phone}
        for c in customers
    ]


# ---------------------------------------------------------
# GET: List vehicles
# ---------------------------------------------------------

@router.get("", response_model=List[VehicleResponse])
def list_vehicles(
    customer_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    # Customers can only see their own vehicles
    if current_user.role == UserRole.CUSTOMER:

        if customer_id is not None and customer_id != current_user.id:
            raise HTTPException(
                status_code=403,
                detail="You can only view your own vehicles."
            )

        return (
            db.query(Vehicle)
            .filter(Vehicle.customer_id == current_user.id)
            .order_by(Vehicle.id.desc())
            .all()
        )

    # Only management staff can access branch vehicles
    allowed_roles = [
        UserRole.OWNER,
        UserRole.MANAGER,
        UserRole.EMPLOYEE,
        UserRole.STAFF,
    ]

    if current_user.role not in allowed_roles:
        raise HTTPException(
            status_code=403,
            detail="You are not authorized to view vehicles."
        )

    branch_ids = get_accessible_workshop_ids(db, current_user)

    if not branch_ids:
        return []

    customer_ids = (
        db.query(User.id)
        .filter(User.workshop_id.in_(branch_ids))
    )

    job_vehicle_ids = (
        db.query(ServiceJob.vehicle_id)
        .filter(ServiceJob.workshop_id.in_(branch_ids))
    )

    appointment_vehicle_ids = (
        db.query(Appointment.vehicle_id)
        .filter(Appointment.workshop_id.in_(branch_ids))
    )

    query = (
        db.query(Vehicle)
        .filter(
            or_(
                Vehicle.customer_id.in_(customer_ids),
                Vehicle.id.in_(job_vehicle_ids),
                Vehicle.id.in_(appointment_vehicle_ids),
            )
        )
    )

    if customer_id is not None:

        customer = (
            db.query(User)
            .filter(User.id == customer_id)
            .first()
        )

        if not customer or customer.role != UserRole.CUSTOMER:
            raise HTTPException(
                status_code=404,
                detail="Customer not found."
            )

        if customer.workshop_id not in branch_ids:
            raise HTTPException(
                status_code=403,
                detail="Customer does not belong to your accessible branches."
            )

        query = query.filter(Vehicle.customer_id == customer_id)

    return query.order_by(Vehicle.id.desc()).all()


# ---------------------------------------------------------
# POST: Register vehicle
# ---------------------------------------------------------

@router.post(
    "",
    response_model=VehicleResponse,
    status_code=status.HTTP_201_CREATED
)
def register_vehicle(
    data: VehicleCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    registration_number = data.registration_number.strip().upper()

    existing_vehicle = (
        db.query(Vehicle)
        .filter(
            func.upper(func.trim(Vehicle.registration_number))
            == registration_number
        )
        .first()
    )

    if existing_vehicle:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Vehicle with registration '{registration_number}' already exists."
        )

    # Customer can register a vehicle only for themselves
    if current_user.role == UserRole.CUSTOMER:

        if data.customer_id is not None and data.customer_id != current_user.id:
            raise HTTPException(
                status_code=403,
                detail="You cannot register a vehicle for another customer."
            )

        target_customer_id = current_user.id

    else:

        allowed_roles = [
            UserRole.MANAGER,
            UserRole.EMPLOYEE,
            UserRole.STAFF,
        ]

        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail="You are not authorized to register vehicles."
            )

        if data.customer_id is None:
            raise HTTPException(
                status_code=400,
                detail="Customer ID is required when staff registers a vehicle."
            )

        branch_ids = get_accessible_workshop_ids(db, current_user)

        if not branch_ids:
            raise HTTPException(
                status_code=403,
                detail="You do not have access to any workshop."
            )

        customer = (
            db.query(User)
            .filter(User.id == data.customer_id)
            .first()
        )

        if not customer or customer.role != UserRole.CUSTOMER:
            raise HTTPException(
                status_code=404,
                detail="Customer account not found."
            )

        if customer.workshop_id not in branch_ids:
            raise HTTPException(
                status_code=403,
                detail="You cannot register a vehicle for a customer outside your branch."
            )

        target_customer_id = customer.id

    vehicle = Vehicle(
        registration_number=registration_number,
        make=data.make.strip(),
        model=data.model.strip(),
        year=data.year,
        color=data.color,
        vin_number=data.vin_number,
        customer_id=target_customer_id,
    )

    try:
        db.add(vehicle)
        db.flush()

        log_audit_event(
            db,
            user_id=current_user.id,
            action="VEHICLE_REGISTERED",
            entity_type="vehicle",
            entity_id=vehicle.id,
            new_values={
                "registration_number": registration_number,
                "customer_id": target_customer_id,
            },
        )

        db.commit()
        db.refresh(vehicle)

        return vehicle

    except IntegrityError:
        db.rollback()

        raise HTTPException(
            status_code=409,
            detail="A vehicle with this registration number already exists."
        )


# ---------------------------------------------------------
# GET: Single vehicle
# ---------------------------------------------------------

@router.get("/{vehicle_id}", response_model=VehicleResponse)
def get_vehicle(
    vehicle_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    vehicle = (
        db.query(Vehicle)
        .filter(Vehicle.id == vehicle_id)
        .first()
    )

    if not vehicle:
        raise HTTPException(
            status_code=404,
            detail="Vehicle not found."
        )

    if not check_vehicle_access(db, vehicle, current_user):
        raise HTTPException(
            status_code=403,
            detail="You do not have permission to access this vehicle."
        )

    return vehicle


# ---------------------------------------------------------
# PATCH: Update vehicle
# ---------------------------------------------------------

@router.patch("/{vehicle_id}", response_model=VehicleResponse)
def update_vehicle(
    vehicle_id: int,
    data: VehicleUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    vehicle = (
        db.query(Vehicle)
        .filter(Vehicle.id == vehicle_id)
        .first()
    )

    if not vehicle:
        raise HTTPException(
            status_code=404,
            detail="Vehicle not found."
        )

    if not check_vehicle_access(db, vehicle, current_user):
        raise HTTPException(
            status_code=403,
            detail="You do not have permission to update this vehicle."
        )

    update_data = data.model_dump(exclude_unset=True)

    old_values = {}
    new_values = {}

    for field, value in update_data.items():

        old_value = getattr(vehicle, field)

        old_values[field] = (
            str(old_value) if old_value is not None else None
        )

        new_values[field] = (
            str(value) if value is not None else None
        )

        setattr(vehicle, field, value)

    try:

        log_audit_event(
            db,
            user_id=current_user.id,
            action="VEHICLE_UPDATED",
            entity_type="vehicle",
            entity_id=vehicle.id,
            old_values=old_values,
            new_values=new_values,
        )

        db.commit()
        db.refresh(vehicle)

        return vehicle

    except IntegrityError:
        db.rollback()

        raise HTTPException(
            status_code=409,
            detail="Vehicle update conflicts with existing database records."
        )