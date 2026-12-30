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
from app.core.security import hash_password, format_branch_email
from app.core.audit import log_audit_event


router = APIRouter(prefix="/workshops", tags=["Workshops & Staff"])


def _serialize_workshop(
    branch: Workshop,
    db: Session,
    mgr_map: Optional[dict] = None,
) -> WorkshopResponse:
    mgr = (
        mgr_map.get(branch.id)
        if mgr_map is not None
        else db.query(User)
        .filter(User.workshop_id == branch.id, User.role == UserRole.MANAGER)
        .order_by(User.id.asc())
        .first()
    )
    return WorkshopResponse(
        id=branch.id,
        name=branch.name,
        address=branch.address,
        city=branch.city,
        state=branch.state,
        phone=branch.phone,
        email=branch.email,
        operating_hours=branch.operating_hours,
        owner_id=branch.owner_id,
        is_active=branch.is_active,
        manager_email=mgr.email if mgr else branch.email,
        manager_password=mgr.display_password if mgr else None,
        created_at=branch.created_at,
    )


def _serialize_workshops(branches: List[Workshop], db: Session) -> List[WorkshopResponse]:
    if not branches:
        return []
    bids = [b.id for b in branches]
    mgrs = (
        db.query(User)
        .filter(User.workshop_id.in_(bids), User.role == UserRole.MANAGER)
        .order_by(User.id.asc())
        .all()
    )
    mgr_map: dict = {}
    for m in mgrs:
        if m.workshop_id not in mgr_map:
            mgr_map[m.workshop_id] = m
    return [_serialize_workshop(b, db, mgr_map) for b in branches]


@router.get("", response_model=List[WorkshopResponse])
def list_workshops(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == UserRole.OWNER:
        branches = (
            db.query(Workshop)
            .filter(Workshop.owner_id == current_user.id)
            .order_by(Workshop.id.asc())
            .all()
        )
        return _serialize_workshops(branches, db)
    if current_user.role in (UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF):
        if not current_user.workshop_id:
            return []
        branches = db.query(Workshop).filter(Workshop.id == current_user.workshop_id).all()
        return _serialize_workshops(branches, db)

    # Customers can list active branches to book appointments
    branches = db.query(Workshop).filter(Workshop.is_active == True).order_by(Workshop.id.asc()).all()
    return _serialize_workshops(branches, db)


@router.post("", response_model=WorkshopResponse, status_code=status.HTTP_201_CREATED)
def create_workshop(
    data: WorkshopCreate,
    current_user: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
):
    mgr_email = (
        format_branch_email(str(data.email), data.name, data.city, "manager")
        if data.email
        else None
    )
    if mgr_email and data.manager_password:
        if db.query(User).filter(User.email == mgr_email).first():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this branch manager email already exists.",
            )

    branch = Workshop(
        name=data.name.strip(),
        address=data.address,
        city=data.city,
        state=data.state,
        phone=data.phone,
        email=mgr_email,
        operating_hours=data.operating_hours,
        owner_id=current_user.id,
        is_active=True,
    )
    db.add(branch)
    db.flush()

    if mgr_email and data.manager_password:
        mgr_user = User(
            full_name=(data.manager_name or "").strip() or f"{branch.name} Manager",
            workshop_name=branch.name,
            email=mgr_email,
            phone=(data.phone or "+92 300 0000000").strip(),
            hashed_password=hash_password(data.manager_password),
            display_password=data.manager_password,
            role=UserRole.MANAGER,
            workshop_id=branch.id,
            is_active=True,
        )
        db.add(mgr_user)
        db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        action="WORKSHOP_CREATED",
        entity_type="workshop",
        entity_id=branch.id,
        new_values={"name": branch.name, "city": branch.city, "manager_email": mgr_email},
    )
    db.commit()
    db.refresh(branch)
    return _serialize_workshop(branch, db)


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

    email = format_branch_email(
        str(staff_data.email), branch.name, branch.city, staff_data.role, branch.id
    )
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
        display_password=staff_data.password,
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


@router.delete("/staff/{user_id}", status_code=status.HTTP_200_OK)
def delete_staff_account(
    user_id: int,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    from app.models.service_job import JobTask, ServiceJob
    from app.models.notification import Notification
    from app.models.audit_log import AuditLog

    target = db.query(User).filter(User.id == user_id).first()
    if not target or target.role not in (UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF):
        raise HTTPException(status_code=404, detail="Staff member not found.")

    if target.id == current_user.id:
        raise HTTPException(status_code=400, detail="You cannot delete your own account.")

    if target.workshop_id:
        verify_workshop_access(db, current_user, target.workshop_id)

    if current_user.role == UserRole.MANAGER and target.role == UserRole.MANAGER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Branch managers cannot delete other branch managers.",
        )

    db.query(JobTask).filter(JobTask.mechanic_id == target.id).update(
        {JobTask.mechanic_id: None}, synchronize_session=False
    )
    db.query(ServiceJob).filter(ServiceJob.manager_id == target.id).update(
        {ServiceJob.manager_id: None}, synchronize_session=False
    )
    db.query(AuditLog).filter(AuditLog.user_id == target.id).update(
        {AuditLog.user_id: None}, synchronize_session=False
    )
    db.query(Notification).filter(Notification.user_id == target.id).delete(synchronize_session=False)

    name = target.full_name
    log_audit_event(
        db,
        user_id=current_user.id,
        action="STAFF_DELETED",
        entity_type="user",
        entity_id=target.id,
        old_values={"email": target.email, "role": target.role.value},
    )
    db.delete(target)
    db.commit()
    return {"message": f"Staff member '{name}' deleted."}
