from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.inventory import InventoryItem, StockMovement, MovementType
from app.models.service_job import JobTask, ServiceJob
from app.models.notification import NotificationType
from app.schemas.inventory import (
    InventoryItemCreate,
    InventoryItemUpdate,
    InventoryItemResponse,
    StockMovementCreate,
    StockMovementResponse,
)
from app.core.dependencies import (
    get_current_user,
    require_roles,
    get_accessible_workshop_ids,
    verify_workshop_access,
)
from app.core.audit import log_audit_event
from app.core.messaging import dispatch_notification


router = APIRouter(prefix="/inventory", tags=["Inventory & Stock Control"])


def _serialize_item(item: InventoryItem) -> InventoryItemResponse:
    available = max(0, item.quantity_on_hand - item.reserved_quantity)
    return InventoryItemResponse(
        id=item.id,
        workshop_id=item.workshop_id,
        name=item.name,
        sku=item.sku,
        category=item.category,
        unit_of_measure=item.unit_of_measure,
        quantity_on_hand=item.quantity_on_hand,
        reserved_quantity=item.reserved_quantity,
        available_quantity=available,
        reorder_threshold=item.reorder_threshold,
        buying_price=item.buying_price,
        selling_price=item.selling_price,
        supplier_id=item.supplier_id,
        is_low_stock=available <= item.reorder_threshold,
        is_active=item.is_active,
        created_at=item.created_at,
    )


@router.get("", response_model=List[InventoryItemResponse])
def list_inventory(
    workshop_id: Optional[int] = None,
    low_stock_only: bool = False,
    search: Optional[str] = None,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    accessible = get_accessible_workshop_ids(db, current_user)
    query = db.query(InventoryItem).filter(InventoryItem.is_active == True)

    if workshop_id is not None:
        verify_workshop_access(db, current_user, workshop_id)
        query = query.filter(InventoryItem.workshop_id == workshop_id)
    else:
        if not accessible:
            return []
        query = query.filter(InventoryItem.workshop_id.in_(accessible))

    if search:
        term = f"%{search.strip()}%"
        query = query.filter(InventoryItem.name.ilike(term) | InventoryItem.sku.ilike(term))

    items = query.order_by(InventoryItem.id.asc()).all()
    serialized = [_serialize_item(i) for i in items]
    if low_stock_only:
        serialized = [i for i in serialized if i.is_low_stock]
    return serialized


@router.post("", response_model=InventoryItemResponse, status_code=status.HTTP_201_CREATED)
def create_inventory_item(
    data: InventoryItemCreate,
    current_user: User = Depends(require_roles(UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    verify_workshop_access(db, current_user, data.workshop_id)

    item = InventoryItem(
        workshop_id=data.workshop_id,
        name=data.name.strip(),
        sku=data.sku.strip() if data.sku else None,
        category=data.category,
        unit_of_measure=data.unit_of_measure,
        quantity_on_hand=data.quantity_on_hand,
        reserved_quantity=0,
        reorder_threshold=data.reorder_threshold,
        buying_price=data.buying_price,
        selling_price=data.selling_price,
        supplier_id=data.supplier_id,
        is_active=True,
    )
    db.add(item)
    db.flush()

    if data.quantity_on_hand > 0:
        db.add(
            StockMovement(
                item_id=item.id,
                workshop_id=item.workshop_id,
                movement_type=MovementType.ADJUSTMENT,
                quantity=data.quantity_on_hand,
                previous_quantity=0,
                new_quantity=data.quantity_on_hand,
                reference_note="Initial opening stock",
                performed_by=current_user.id,
            )
        )

    log_audit_event(
        db,
        user_id=current_user.id,
        action="INVENTORY_ITEM_CREATED",
        entity_type="inventory_item",
        entity_id=item.id,
        new_values={"name": item.name, "workshop_id": item.workshop_id, "qty": item.quantity_on_hand},
    )
    db.commit()
    db.refresh(item)
    return _serialize_item(item)


@router.patch("/{item_id}", response_model=InventoryItemResponse)
def update_inventory_item(
    item_id: int,
    data: InventoryItemUpdate,
    current_user: User = Depends(require_roles(UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    item = db.query(InventoryItem).filter(InventoryItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Inventory item not found.")
    verify_workshop_access(db, current_user, item.workshop_id)

    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(item, field, value)

    db.commit()
    db.refresh(item)
    return _serialize_item(item)


@router.get("/movements", response_model=List[StockMovementResponse])
def list_stock_movements(
    workshop_id: Optional[int] = None,
    item_id: Optional[int] = None,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    accessible = get_accessible_workshop_ids(db, current_user)
    query = db.query(StockMovement)

    if workshop_id is not None:
        verify_workshop_access(db, current_user, workshop_id)
        query = query.filter(StockMovement.workshop_id == workshop_id)
    else:
        if not accessible:
            return []
        query = query.filter(StockMovement.workshop_id.in_(accessible))

    if item_id is not None:
        query = query.filter(StockMovement.item_id == item_id)

    movements = query.order_by(StockMovement.created_at.desc()).limit(100).all()
    result = []
    for m in movements:
        item = db.query(InventoryItem).filter(InventoryItem.id == m.item_id).first()
        perf = db.query(User).filter(User.id == m.performed_by).first()
        result.append(
            StockMovementResponse(
                id=m.id,
                item_id=m.item_id,
                item_name=item.name if item else None,
                workshop_id=m.workshop_id,
                job_task_id=m.job_task_id,
                movement_type=m.movement_type.value,
                quantity=m.quantity,
                previous_quantity=m.previous_quantity,
                new_quantity=m.new_quantity,
                reference_note=m.reference_note,
                performed_by=m.performed_by,
                performer_name=perf.full_name if perf else None,
                idempotency_key=m.idempotency_key,
                created_at=m.created_at,
            )
        )
    return result


@router.post("/movements", response_model=StockMovementResponse, status_code=status.HTTP_201_CREATED)
def record_stock_movement(
    data: StockMovementCreate,
    current_user: User = Depends(require_roles(UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    # Idempotency check prevents duplicate deduction on double tap or retry
    if data.idempotency_key:
        existing = (
            db.query(StockMovement)
            .filter(StockMovement.idempotency_key == data.idempotency_key)
            .first()
        )
        if existing:
            item = db.query(InventoryItem).filter(InventoryItem.id == existing.item_id).first()
            return StockMovementResponse(
                id=existing.id,
                item_id=existing.item_id,
                item_name=item.name if item else None,
                workshop_id=existing.workshop_id,
                job_task_id=existing.job_task_id,
                movement_type=existing.movement_type.value,
                quantity=existing.quantity,
                previous_quantity=existing.previous_quantity,
                new_quantity=existing.new_quantity,
                reference_note=existing.reference_note,
                performed_by=existing.performed_by,
                performer_name=current_user.full_name,
                idempotency_key=existing.idempotency_key,
                created_at=existing.created_at,
            )

    # Row-level lock on inventory item to prevent race condition / concurrent negative stock
    item = (
        db.query(InventoryItem)
        .filter(InventoryItem.id == data.item_id)
        .with_for_update()
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Inventory item not found.")

    verify_workshop_access(db, current_user, item.workshop_id)

    m_type = MovementType(data.movement_type)

    # Only Branch Manager can make manual adjustments
    if m_type == MovementType.ADJUSTMENT and current_user.role != UserRole.MANAGER:
        raise HTTPException(status_code=403, detail="Only branch managers may perform manual stock adjustments.")

    if m_type == MovementType.ADJUSTMENT and not (data.reference_note and data.reference_note.strip()):
        raise HTTPException(status_code=400, detail="Manual stock adjustments require a reason/reference note.")

    # Mechanics must link stock consumption/returns to an assigned job task
    if current_user.role in (UserRole.EMPLOYEE, UserRole.STAFF) and not data.job_task_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mechanics must link part usage to an assigned job task (job_task_id is required).",
        )

    # Verify job_task belongs to the same branch (strict branch isolation!)
    if data.job_task_id:
        task = db.query(JobTask).filter(JobTask.id == data.job_task_id).first()
        if not task:
            raise HTTPException(status_code=404, detail="Job task not found.")
        if current_user.role in (UserRole.EMPLOYEE, UserRole.STAFF):
            if task.mechanic_id is not None and task.mechanic_id != current_user.id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Mechanics can only record part usage for tasks assigned to them.",
                )
            if task.mechanic_id is None:
                task.mechanic_id = current_user.id
        job = db.query(ServiceJob).filter(ServiceJob.id == task.job_id).first()
        if not job or job.workshop_id != item.workshop_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cross-branch stock consumption is forbidden. Part and job must belong to the same branch.",
            )

    prev_qty = item.quantity_on_hand
    if m_type == MovementType.CONSUMPTION or (
        m_type == MovementType.ADJUSTMENT and data.adjustment_direction == "subtract"
    ):
        if prev_qty < data.quantity:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Insufficient stock for '{item.name}'. Available: {prev_qty}, requested: {data.quantity}.",
            )
        new_qty = prev_qty - data.quantity
    else:
        new_qty = prev_qty + data.quantity

    item.quantity_on_hand = new_qty

    movement = StockMovement(
        item_id=item.id,
        workshop_id=item.workshop_id,
        job_task_id=data.job_task_id,
        movement_type=m_type,
        quantity=data.quantity,
        previous_quantity=prev_qty,
        new_quantity=new_qty,
        reference_note=data.reference_note,
        performed_by=current_user.id,
        idempotency_key=data.idempotency_key,
    )
    db.add(movement)
    db.flush()

    if data.job_task_id and m_type == MovementType.CONSUMPTION:
        from app.routes.jobs import sync_job_invoice
        job_for_part = db.query(ServiceJob).filter(ServiceJob.id == task.job_id).first()
        if job_for_part:
            sync_job_invoice(db, job_for_part, current_user.id)

    # Low-stock alert notification to branch manager/owner
    if new_qty <= item.reorder_threshold:
        managers = (
            db.query(User)
            .filter(
                User.workshop_id == item.workshop_id,
                User.role.in_([UserRole.MANAGER, UserRole.OWNER]),
                User.is_active == True,
            )
            .all()
        )
        for mgr in managers:
            dispatch_notification(
                db,
                recipient=mgr,
                title=f"Low Stock Alert: {item.name}",
                message=f"'{item.name}' in branch #{item.workshop_id} has {new_qty} {item.unit_of_measure} remaining (threshold: {item.reorder_threshold}).",
                notification_type=NotificationType.INVENTORY_ALERT,
                workshop_id=item.workshop_id,
                reference_type="inventory_item",
                reference_id=item.id,
            )

    log_audit_event(
        db,
        user_id=current_user.id,
        action=f"STOCK_{m_type.value.upper()}",
        entity_type="inventory_item",
        entity_id=item.id,
        old_values={"quantity_on_hand": prev_qty},
        new_values={"quantity_on_hand": new_qty, "note": data.reference_note},
    )
    db.commit()
    db.refresh(movement)

    return StockMovementResponse(
        id=movement.id,
        item_id=movement.item_id,
        item_name=item.name,
        workshop_id=movement.workshop_id,
        job_task_id=movement.job_task_id,
        movement_type=movement.movement_type.value,
        quantity=movement.quantity,
        previous_quantity=movement.previous_quantity,
        new_quantity=movement.new_quantity,
        reference_note=movement.reference_note,
        performed_by=movement.performed_by,
        performer_name=current_user.full_name,
        idempotency_key=movement.idempotency_key,
        created_at=movement.created_at,
    )
