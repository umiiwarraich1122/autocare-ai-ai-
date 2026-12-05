from datetime import date
from decimal import Decimal
import os
from pathlib import Path
import uuid
from typing import List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.inventory import InventoryItem, StockMovement, MovementType
from app.models.procurement import (
    Supplier,
    ProcurementOrder,
    ProcurementItem,
    ProcurementStatus,
)
from app.schemas.procurement import (
    SupplierCreate,
    SupplierResponse,
    ProcurementOrderCreate,
    ProcurementReceiveRequest,
    ProcurementOrderResponse,
    ProcurementItemResponse,
)
from app.core.dependencies import (
    require_roles,
    get_accessible_workshop_ids,
    verify_workshop_access,
)
from app.core.audit import log_audit_event


router = APIRouter(prefix="/procurement", tags=["Procurement & Suppliers"])

PRIVATE_RECEIPTS_DIR = Path(__file__).resolve().parents[2] / "private_storage" / "receipts"
ALLOWED_RECEIPT_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
}
MAX_RECEIPT_BYTES = 5 * 1024 * 1024  # 5 MB


def _serialize_order(order: ProcurementOrder, db: Session) -> ProcurementOrderResponse:
    supplier = db.query(Supplier).filter(Supplier.id == order.supplier_id).first()
    items_out = []
    for pi in order.items:
        inv = db.query(InventoryItem).filter(InventoryItem.id == pi.item_id).first()
        items_out.append(
            ProcurementItemResponse(
                id=pi.id,
                order_id=pi.order_id,
                item_id=pi.item_id,
                item_name=inv.name if inv else None,
                quantity_ordered=pi.quantity_ordered,
                quantity_received=pi.quantity_received,
                unit_price=pi.unit_price,
            )
        )
    return ProcurementOrderResponse(
        id=order.id,
        workshop_id=order.workshop_id,
        supplier_id=order.supplier_id,
        supplier_name=supplier.name if supplier else None,
        status=order.status.value,
        invoice_reference=order.invoice_reference,
        receipt_filename=order.receipt_filename,
        total_amount=order.total_amount,
        notes=order.notes,
        created_by=order.created_by,
        received_by=order.received_by,
        order_date=order.order_date,
        received_date=order.received_date,
        created_at=order.created_at,
        items=items_out,
    )


@router.get("/suppliers", response_model=List[SupplierResponse])
def list_suppliers(
    workshop_id: Optional[int] = None,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    accessible = get_accessible_workshop_ids(db, current_user)
    query = db.query(Supplier).filter(Supplier.is_active == True)
    if workshop_id is not None:
        verify_workshop_access(db, current_user, workshop_id)
        query = query.filter(Supplier.workshop_id == workshop_id)
    else:
        if not accessible:
            return []
        query = query.filter(Supplier.workshop_id.in_(accessible))
    return query.order_by(Supplier.id.asc()).all()


@router.post("/suppliers", response_model=SupplierResponse, status_code=status.HTTP_201_CREATED)
def create_supplier(
    data: SupplierCreate,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    verify_workshop_access(db, current_user, data.workshop_id)
    supplier = Supplier(
        workshop_id=data.workshop_id,
        name=data.name.strip(),
        contact_person=data.contact_person,
        phone=data.phone,
        email=str(data.email).lower().strip() if data.email else None,
        address=data.address,
        is_active=True,
    )
    db.add(supplier)
    db.flush()
    log_audit_event(
        db,
        user_id=current_user.id,
        action="SUPPLIER_CREATED",
        entity_type="supplier",
        entity_id=supplier.id,
        new_values={"name": supplier.name, "workshop_id": supplier.workshop_id},
    )
    db.commit()
    db.refresh(supplier)
    return supplier


@router.get("/orders", response_model=List[ProcurementOrderResponse])
def list_procurement_orders(
    workshop_id: Optional[int] = None,
    status_filter: Optional[str] = None,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    accessible = get_accessible_workshop_ids(db, current_user)
    query = db.query(ProcurementOrder)
    if workshop_id is not None:
        verify_workshop_access(db, current_user, workshop_id)
        query = query.filter(ProcurementOrder.workshop_id == workshop_id)
    else:
        if not accessible:
            return []
        query = query.filter(ProcurementOrder.workshop_id.in_(accessible))

    if status_filter:
        query = query.filter(ProcurementOrder.status == ProcurementStatus(status_filter))

    orders = query.order_by(ProcurementOrder.created_at.desc()).all()
    return [_serialize_order(o, db) for o in orders]


@router.post("/orders", response_model=ProcurementOrderResponse, status_code=status.HTTP_201_CREATED)
def create_procurement_order(
    data: ProcurementOrderCreate,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    verify_workshop_access(db, current_user, data.workshop_id)

    supplier = (
        db.query(Supplier)
        .filter(Supplier.id == data.supplier_id, Supplier.workshop_id == data.workshop_id)
        .first()
    )
    if not supplier:
        raise HTTPException(status_code=404, detail="Supplier not found in this branch.")

    if data.invoice_reference:
        dup = (
            db.query(ProcurementOrder)
            .filter(
                ProcurementOrder.workshop_id == data.workshop_id,
                ProcurementOrder.supplier_id == data.supplier_id,
                ProcurementOrder.invoice_reference == data.invoice_reference.strip(),
                ProcurementOrder.status != ProcurementStatus.CANCELLED,
            )
            .first()
        )
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate supplier invoice reference for this branch.",
            )

    total = Decimal("0.00")
    order = ProcurementOrder(
        workshop_id=data.workshop_id,
        supplier_id=data.supplier_id,
        status=ProcurementStatus.DRAFT,
        invoice_reference=data.invoice_reference.strip() if data.invoice_reference else None,
        order_date=data.order_date or date.today(),
        notes=data.notes,
        created_by=current_user.id,
        total_amount=total,
    )
    db.add(order)
    db.flush()

    for line in data.items:
        inv = (
            db.query(InventoryItem)
            .filter(InventoryItem.id == line.item_id, InventoryItem.workshop_id == data.workshop_id)
            .first()
        )
        if not inv:
            raise HTTPException(
                status_code=404,
                detail=f"Inventory item #{line.item_id} not found in this branch.",
            )
        line_total = Decimal(line.quantity_ordered) * line.unit_price
        total += line_total
        db.add(
            ProcurementItem(
                order_id=order.id,
                item_id=inv.id,
                quantity_ordered=line.quantity_ordered,
                quantity_received=0,
                unit_price=line.unit_price,
            )
        )

    order.total_amount = total

    log_audit_event(
        db,
        user_id=current_user.id,
        action="PROCUREMENT_DRAFT_CREATED",
        entity_type="procurement_order",
        entity_id=order.id,
        new_values={"total_amount": str(total), "status": "draft"},
    )
    db.commit()
    db.refresh(order)
    return _serialize_order(order, db)


@router.post("/orders/{order_id}/receive", response_model=ProcurementOrderResponse)
def receive_procurement_order(
    order_id: int,
    data: ProcurementReceiveRequest,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    order = (
        db.query(ProcurementOrder)
        .filter(ProcurementOrder.id == order_id)
        .with_for_update()
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Procurement order not found.")
    verify_workshop_access(db, current_user, order.workshop_id)

    if order.status == ProcurementStatus.RECEIVED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This purchase order has already been received. Duplicate receipt rejected.",
        )
    if order.status == ProcurementStatus.CANCELLED:
        raise HTTPException(status_code=400, detail="Cannot receive a cancelled purchase order.")

    for pi in order.items:
        inv = (
            db.query(InventoryItem)
            .filter(InventoryItem.id == pi.item_id)
            .with_for_update()
            .first()
        )
        prev_qty = inv.quantity_on_hand
        new_qty = prev_qty + pi.quantity_ordered
        inv.quantity_on_hand = new_qty
        inv.buying_price = pi.unit_price
        pi.quantity_received = pi.quantity_ordered

        idem_key = f"{data.idempotency_key}:item:{pi.id}" if data.idempotency_key else None
        db.add(
            StockMovement(
                item_id=inv.id,
                workshop_id=order.workshop_id,
                movement_type=MovementType.PURCHASE_RECEIPT,
                quantity=pi.quantity_ordered,
                previous_quantity=prev_qty,
                new_quantity=new_qty,
                reference_note=f"PO #{order.id} Goods Receipt ({order.invoice_reference or 'No Ref'})",
                performed_by=current_user.id,
                idempotency_key=idem_key,
            )
        )

    order.status = ProcurementStatus.RECEIVED
    order.received_by = current_user.id
    order.received_date = data.received_date or date.today()
    if data.invoice_reference:
        order.invoice_reference = data.invoice_reference
    if data.notes:
        order.notes = data.notes

    log_audit_event(
        db,
        user_id=current_user.id,
        action="PROCUREMENT_RECEIVED",
        entity_type="procurement_order",
        entity_id=order.id,
        old_values={"status": "draft"},
        new_values={"status": "received", "total_amount": str(order.total_amount)},
    )
    db.commit()
    db.refresh(order)
    return _serialize_order(order, db)


@router.post("/orders/{order_id}/receipt-upload", response_model=ProcurementOrderResponse)
async def upload_supplier_receipt(
    order_id: int,
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    order = db.query(ProcurementOrder).filter(ProcurementOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Procurement order not found.")
    verify_workshop_access(db, current_user, order.workshop_id)

    content_type = (file.content_type or "").lower()
    if content_type not in ALLOWED_RECEIPT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported supplier receipt file type. Allowed: JPEG, PNG, WEBP, or PDF.",
        )

    raw = await file.read()
    if len(raw) == 0 or len(raw) > MAX_RECEIPT_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Supplier receipt file must be between 1 byte and 5 MB.",
        )

    PRIVATE_RECEIPTS_DIR.mkdir(parents=True, exist_ok=True)
    ext = ALLOWED_RECEIPT_TYPES[content_type]
    safe_name = f"po_{order.id}_b{order.workshop_id}_{uuid.uuid4().hex[:8]}{ext}"
    dest = PRIVATE_RECEIPTS_DIR / safe_name
    dest.write_bytes(raw)

    order.receipt_filename = safe_name
    order.receipt_content_type = content_type

    log_audit_event(
        db,
        user_id=current_user.id,
        action="PROCUREMENT_RECEIPT_UPLOADED",
        entity_type="procurement_order",
        entity_id=order.id,
        new_values={"filename": safe_name, "bytes": len(raw)},
    )
    db.commit()
    db.refresh(order)
    return _serialize_order(order, db)


@router.get("/orders/{order_id}/receipt-file")
def download_supplier_receipt(
    order_id: int,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    order = db.query(ProcurementOrder).filter(ProcurementOrder.id == order_id).first()
    if not order or not order.receipt_filename:
        raise HTTPException(status_code=404, detail="Supplier receipt file not found.")
    verify_workshop_access(db, current_user, order.workshop_id)

    file_path = PRIVATE_RECEIPTS_DIR / os.path.basename(order.receipt_filename)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Stored receipt file missing on disk.")

    return FileResponse(
        path=str(file_path),
        media_type=order.receipt_content_type or "application/octet-stream",
        filename=order.receipt_filename,
    )


@router.post("/orders/{order_id}/cancel", response_model=ProcurementOrderResponse)
def cancel_procurement_order(
    order_id: int,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    order = db.query(ProcurementOrder).filter(ProcurementOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Procurement order not found.")
    verify_workshop_access(db, current_user, order.workshop_id)

    if order.status == ProcurementStatus.RECEIVED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot cancel a received purchase order. Create a reversing adjustment instead.",
        )

    order.status = ProcurementStatus.CANCELLED
    log_audit_event(
        db,
        user_id=current_user.id,
        action="PROCUREMENT_CANCELLED",
        entity_type="procurement_order",
        entity_id=order.id,
    )
    db.commit()
    db.refresh(order)
    return _serialize_order(order, db)
