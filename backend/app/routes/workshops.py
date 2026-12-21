from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.workshop import Workshop
from app.schemas.workshop import WorkshopCreate, WorkshopUpdate, WorkshopResponse
from app.schemas.user import StaffCreate, StaffUpdate, UserResponse
from app.core.dependencies import (
    get_current_user,
    require_roles,
    verify_workshop_access,
)
from app.core.security import hash_password
from app.core.audit import log_audit_event


router = APIRouter(prefix="/workshops", tags=["Workshops & Staff"])


@router.get("", response_model=List[WorkshopResponse])
def list_workshops(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == UserRole.OWNER:
        return (
            db.query(Workshop)
            .filter(Workshop.owner_id == current_user.id)
            .order_by(Workshop.id.asc())
            .all()
        )
    if current_user.role in (UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF):
        if not current_user.workshop_id:
            return []
        return db.query(Workshop).filter(Workshop.id == current_user.workshop_id).all()

    # Customers can list active branches to book appointments
    return db.query(Workshop).filter(Workshop.is_active == True).order_by(Workshop.id.asc()).all()


@router.post("", response_model=WorkshopResponse, status_code=status.HTTP_201_CREATED)
def create_workshop(
    data: WorkshopCreate,
    current_user: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
):
    branch = Workshop(
        name=data.name.strip(),
        address=data.address,
        city=data.city,
        state=data.state,
        phone=data.phone,
        email=str(data.email).lower().strip() if data.email else None,
        operating_hours=data.operating_hours,
        owner_id=current_user.id,
        is_active=True,
    )
    db.add(branch)
    db.flush()
    log_audit_event(
        db,
        user_id=current_user.id,
        action="WORKSHOP_CREATED",
        entity_type="workshop",
        entity_id=branch.id,
        new_values={"name": branch.name, "city": branch.city},
    )
    db.commit()
    db.refresh(branch)
    return branch


@router.get("/{workshop_id}", response_model=WorkshopResponse)
def get_workshop(
    workshop_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == UserRole.CUSTOMER:
        branch = db.query(Workshop).filter(Workshop.id == workshop_id, Workshop.is_active == True).first()
        if not branch:
            raise HTTPException(status_code=404, detail="Workshop branch not found.")
        return branch
    return verify_workshop_access(db, current_user, workshop_id)


@router.patch("/{workshop_id}", response_model=WorkshopResponse)
def update_workshop(
    workshop_id: int,
    data: WorkshopUpdate,
    current_user: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
):
    branch = verify_workshop_access(db, current_user, workshop_id)
    old_state = {"name": branch.name, "is_active": branch.is_active}

    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(branch, field, value)

    if data.name is not None:
        db.query(User).filter(User.workshop_id == branch.id).update(
            {"workshop_name": branch.name}, synchronize_session=False
        )

    log_audit_event(
        db,
        user_id=current_user.id,
        action="WORKSHOP_UPDATED",
        entity_type="workshop",
        entity_id=branch.id,
        old_values=old_state,
        new_values=data.model_dump(exclude_unset=True),
    )
    db.commit()
    db.refresh(branch)
    return branch


@router.get("/{workshop_id}/staff", response_model=List[UserResponse])
def list_branch_staff(
    workshop_id: int,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    verify_workshop_access(db, current_user, workshop_id)
    return (
        db.query(User)
        .filter(
            User.workshop_id == workshop_id,
            User.role.in_([UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF]),
        )
        .order_by(User.id.asc())
        .all()
    )


@router.post("/staff", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_staff_account(
    staff_data: StaffCreate,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    branch = verify_workshop_access(db, current_user, staff_data.workshop_id)

    # Managers cannot appoint other managers; only Owner can appoint branch managers
    if current_user.role == UserRole.MANAGER and staff_data.role == "manager":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the workshop owner can appoint branch managers.",
        )

    email = str(staff_data.email).lower().strip()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    role_map = {
        "manager": UserRole.MANAGER,
        "employee": UserRole.EMPLOYEE,
        "staff": UserRole.STAFF,
    }
    staff_user = User(
        full_name=staff_data.full_name.strip(),
        workshop_name=branch.name,
        email=email,
        phone=staff_data.phone.strip(),
        hashed_password=hash_password(staff_data.password),
        role=role_map[staff_data.role],
        workshop_id=branch.id,
        is_active=True,
    )
    db.add(staff_user)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        action="STAFF_CREATED",
        entity_type="user",
        entity_id=staff_user.id,
        new_values={"email": email, "role": staff_data.role, "workshop_id": branch.id},
    )
    db.commit()
    db.refresh(staff_user)
    return staff_user


@router.patch("/staff/{user_id}", response_model=UserResponse)
def update_staff_account(
    user_id: int,
    data: StaffUpdate,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target or target.role not in (UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF):
        raise HTTPException(status_code=404, detail="Staff member not found.")

    if target.workshop_id:
        verify_workshop_access(db, current_user, target.workshop_id)

    if current_user.role == UserRole.MANAGER and (
        target.role == UserRole.MANAGER or data.role == "manager"
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the owner can modify manager accounts.",
        )

    old_vals = {"role": target.role.value, "is_active": target.is_active, "workshop_id": target.workshop_id}

    if data.full_name is not None:
        target.full_name = data.full_name.strip()
    if data.phone is not None:
        target.phone = data.phone.strip()
    if data.is_active is not None:
        target.is_active = data.is_active
    if data.workshop_id is not None:
        branch = verify_workshop_access(db, current_user, data.workshop_id)
        target.workshop_id = branch.id
        target.workshop_name = branch.name
    if data.role is not None:
        role_map = {"manager": UserRole.MANAGER, "employee": UserRole.EMPLOYEE, "staff": UserRole.STAFF}
        target.role = role_map[data.role]

    log_audit_event(
        db,
        user_id=current_user.id,
        action="STAFF_UPDATED",
        entity_type="user",
        entity_id=target.id,
        old_values=old_vals,
        new_values=data.model_dump(exclude_unset=True),
    )
    db.commit()
    db.refresh(target)
    return target
