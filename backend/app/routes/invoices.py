from datetime import datetime, timezone
from decimal import Decimal
from typing import List, Optional
import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.vehicle import Vehicle
from app.models.workshop import Workshop
from app.models.service_job import ServiceJob, JobStatus, TaskStatus
from app.models.inventory import InventoryItem, StockMovement, MovementType
from app.models.invoice import Invoice, InvoiceLine, InvoiceAdjustment, InvoiceStatus, InvoiceLineType
from app.models.notification import NotificationType
from app.schemas.invoice import (
    InvoiceGenerateRequest,
    InvoiceLineCreate,
    InvoiceUpdateDraft,
    InvoiceFinalizeRequest,
    InvoiceAdjustmentCreate,
    InvoiceAdjustmentResponse,
    InvoiceResponse,
    InvoiceLineResponse,
)
from app.core.dependencies import (
    get_current_user,
    require_roles,
    get_accessible_workshop_ids,
    verify_workshop_access,
)
from app.core.audit import log_audit_event
from app.core.messaging import dispatch_notification


router = APIRouter(prefix="/invoices", tags=["Billing & Invoices"])


def _serialize_invoice(inv: Invoice, db: Session) -> InvoiceResponse:
    workshop = db.query(Workshop).filter(Workshop.id == inv.workshop_id).first()
    customer = db.query(User).filter(User.id == inv.customer_id).first()
    job = db.query(ServiceJob).filter(ServiceJob.id == inv.job_id).first()
    vehicle = db.query(Vehicle).filter(Vehicle.id == job.vehicle_id).first() if job else None

    return InvoiceResponse(
        id=inv.id,
        invoice_number=inv.invoice_number,
        job_id=inv.job_id,
        workshop_id=inv.workshop_id,
        workshop_name=workshop.name if workshop else None,
        customer_id=inv.customer_id,
        customer_name=customer.full_name if customer else None,
        vehicle_label=f"{vehicle.make} {vehicle.model} ({vehicle.registration_number})" if vehicle else None,
        status=inv.status.value,
        subtotal=inv.subtotal,
        discount_amount=inv.discount_amount,
        tax_rate=inv.tax_rate,
        tax_amount=inv.tax_amount,
        total_amount=inv.total_amount,
        notes=inv.notes,
        finalized_by=inv.finalized_by,
        finalized_at=inv.finalized_at,
        created_at=inv.created_at,
        lines=[
            InvoiceLineResponse(
                id=l.id,
                invoice_id=l.invoice_id,
                description=l.description,
                line_type=l.line_type.value,
                quantity=l.quantity,
                unit_price=l.unit_price,
                total_price=l.total_price,
            )
            for l in inv.lines
        ],
        adjustments=[
            InvoiceAdjustmentResponse(
                id=a.id,
                invoice_id=a.invoice_id,
                adjustment_type=a.adjustment_type,
                amount=a.amount,
                reason=a.reason,
                created_by=a.created_by,
                created_at=a.created_at,
            )
            for a in inv.adjustments
        ],
    )


def _recalculate_totals(inv: Invoice) -> None:
    subtotal = sum((l.total_price for l in inv.lines), Decimal("0.00"))
    inv.subtotal = subtotal
    taxable = max(Decimal("0.00"), subtotal - inv.discount_amount)
    inv.tax_amount = (taxable * inv.tax_rate / Decimal("100.00")).quantize(Decimal("0.01"))
    inv.total_amount = (taxable + inv.tax_amount).quantize(Decimal("0.01"))


@router.get("", response_model=List[InvoiceResponse])
def list_invoices(
    workshop_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(Invoice)
    if current_user.role == UserRole.CUSTOMER:
        query = query.filter(Invoice.customer_id == current_user.id)
    else:
        accessible = get_accessible_workshop_ids(db, current_user)
        if workshop_id is not None:
            verify_workshop_access(db, current_user, workshop_id)
            query = query.filter(Invoice.workshop_id == workshop_id)
        else:
            if not accessible:
                return []
            query = query.filter(Invoice.workshop_id.in_(accessible))

    invoices = query.order_by(Invoice.created_at.desc()).all()
    return [_serialize_invoice(inv, db) for inv in invoices]


@router.get("/by-job/{job_id}", response_model=InvoiceResponse)
def get_invoice_by_job(
    job_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inv = db.query(Invoice).filter(Invoice.job_id == job_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Bill not generated for this service job yet.")
    if current_user.role == UserRole.CUSTOMER:
        if inv.customer_id != current_user.id:
            raise HTTPException(status_code=403, detail="Access denied to another customer's invoice.")
    else:
        verify_workshop_access(db, current_user, inv.workshop_id)
    return _serialize_invoice(inv, db)


@router.post("/by-job/{job_id}/extra-line", response_model=InvoiceResponse)
def add_extra_bill_line(
    job_id: int,
    data: InvoiceLineCreate,
    current_user: User = Depends(require_roles(UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    job = db.query(ServiceJob).filter(ServiceJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")
    verify_workshop_access(db, current_user, job.workshop_id)

    veh = db.query(Vehicle).filter(Vehicle.id == job.vehicle_id).first()
    if not veh:
        raise HTTPException(status_code=404, detail="Vehicle not found.")

    inv = db.query(Invoice).filter(Invoice.job_id == job.id).first()
    if not inv:
        now_utc = datetime.now(timezone.utc)
        inv = Invoice(
            invoice_number=f"INV-{job.workshop_id:02d}-{now_utc.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}",
            job_id=job.id,
            workshop_id=job.workshop_id,
            customer_id=veh.customer_id,
            status=InvoiceStatus.FINALIZED if job.status in (JobStatus.COMPLETED, JobStatus.RELEASED) else InvoiceStatus.DRAFT,
            discount_amount=Decimal("0.00"),
            tax_rate=Decimal("0.00"),
        )
        db.add(inv)
        db.flush()

    total_p = (data.quantity * data.unit_price).quantize(Decimal("0.01"))
    db.add(
        InvoiceLine(
            invoice_id=inv.id,
            description=data.description.strip(),
            line_type=InvoiceLineType(data.line_type),
            quantity=data.quantity,
            unit_price=data.unit_price,
            total_price=total_p,
            job_task_id=None,
            inventory_item_id=None,
        )
    )
    db.flush()
    db.refresh(inv)
    _recalculate_totals(inv)

    log_audit_event(
        db,
        user_id=current_user.id,
        action="EXTRA_BILL_LINE_ADDED",
        entity_type="invoice",
        entity_id=inv.id,
        new_values={"job_id": job.id, "description": data.description.strip(), "total_price": str(total_p)},
    )
    db.commit()
    db.refresh(inv)
    return _serialize_invoice(inv, db)


@router.get("/{invoice_id}", response_model=InvoiceResponse)
def get_invoice(
    invoice_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    if current_user.role == UserRole.CUSTOMER:
        if inv.customer_id != current_user.id:
            raise HTTPException(status_code=403, detail="Access denied to another customer's invoice.")
    else:
        verify_workshop_access(db, current_user, inv.workshop_id)
    return _serialize_invoice(inv, db)


@router.post("/generate", response_model=InvoiceResponse, status_code=status.HTTP_201_CREATED)
def generate_invoice_draft(
    data: InvoiceGenerateRequest,
    current_user: User = Depends(require_roles(UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    job = db.query(ServiceJob).filter(ServiceJob.id == data.job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")
    verify_workshop_access(db, current_user, job.workshop_id)

    if job.invoice:
        raise HTTPException(status_code=409, detail="An invoice already exists for this job.")

    # Clearance eligibility check: no unresolved additional approvals
    unresolved = [
        t for t in job.tasks if t.is_additional and t.customer_approved is None and t.status != TaskStatus.CANCELLED
    ]
    if unresolved:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Job blocked for billing: unresolved customer approval for additional work.",
        )

    vehicle = db.query(Vehicle).filter(Vehicle.id == job.vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found.")

    inv_num = f"INV-{job.workshop_id:02d}-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    inv = Invoice(
        invoice_number=inv_num,
        job_id=job.id,
        workshop_id=job.workshop_id,
        customer_id=vehicle.customer_id,
        status=InvoiceStatus.DRAFT,
        discount_amount=data.discount_amount,
        tax_rate=data.tax_rate,
        notes=data.notes,
    )
    db.add(inv)
    db.flush()

    # Add completed & customer-approved tasks (exclude rejected or cancelled!)
    for task in job.tasks:
        if task.status == TaskStatus.CANCELLED:
            continue
        if task.is_additional and task.customer_approved is not True:
            continue
        cost = task.actual_cost if task.actual_cost is not None else (task.estimated_cost or Decimal("0.00"))
        if cost > 0:
            db.add(
                InvoiceLine(
                    invoice_id=inv.id,
                    description=task.description,
                    line_type=InvoiceLineType.SERVICE,
                    quantity=Decimal("1"),
                    unit_price=cost,
                    total_price=cost,
                    job_task_id=task.id,
                )
            )
        # Add parts consumed on this task
        movements = (
            db.query(StockMovement)
            .filter(
                StockMovement.job_task_id == task.id,
                StockMovement.movement_type == MovementType.CONSUMPTION,
            )
            .all()
        )
        for mv in movements:
            part = db.query(InventoryItem).filter(InventoryItem.id == mv.item_id).first()
            if part:
                qty = Decimal(mv.quantity)
                line_total = qty * part.selling_price
                db.add(
                    InvoiceLine(
                        invoice_id=inv.id,
                        description=f"Part: {part.name}",
                        line_type=InvoiceLineType.PART,
                        quantity=qty,
                        unit_price=part.selling_price,
                        total_price=line_total,
                        job_task_id=task.id,
                        inventory_item_id=part.id,
                    )
                )

    for extra in data.extra_lines or []:
        qty = extra.quantity
        total_p = (qty * extra.unit_price).quantize(Decimal("0.01"))
        db.add(
            InvoiceLine(
                invoice_id=inv.id,
                description=extra.description,
                line_type=InvoiceLineType(extra.line_type),
                quantity=qty,
                unit_price=extra.unit_price,
                total_price=total_p,
            )
        )

    db.flush()
    db.refresh(inv)
    _recalculate_totals(inv)

    log_audit_event(
        db,
        user_id=current_user.id,
        action="INVOICE_DRAFT_CREATED",
        entity_type="invoice",
        entity_id=inv.id,
        new_values={"invoice_number": inv.invoice_number, "total": str(inv.total_amount)},
    )
    db.commit()
    db.refresh(inv)
    return _serialize_invoice(inv, db)


@router.post("/{invoice_id}/adjust", response_model=InvoiceResponse)
def add_invoice_adjustment(
    invoice_id: int,
    data: InvoiceAdjustmentCreate,
    current_user: User = Depends(require_roles(UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    """
    Create a traceable credit note or surcharge adjustment linked to a finalized invoice
    without silently overwriting the issued document (Proposal Sec 6.2 & 6.7).
    """
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    verify_workshop_access(db, current_user, inv.workshop_id)

    if inv.status not in (InvoiceStatus.FINALIZED, InvoiceStatus.ADJUSTED):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Adjustments can only be linked to finalized invoices. Edit draft directly instead.",
        )

    adj = InvoiceAdjustment(
        invoice_id=inv.id,
        workshop_id=inv.workshop_id,
        adjustment_type=data.adjustment_type,
        amount=data.amount,
        reason=data.reason.strip(),
        created_by=current_user.id,
    )
    db.add(adj)
    inv.status = InvoiceStatus.ADJUSTED

    log_audit_event(
        db,
        user_id=current_user.id,
        action="INVOICE_ADJUSTMENT_CREATED",
        entity_type="invoice",
        entity_id=inv.id,
        new_values={
            "adjustment_type": data.adjustment_type,
            "amount": str(data.amount),
            "reason": data.reason.strip(),
        },
    )
    db.commit()
    db.refresh(inv)
    return _serialize_invoice(inv, db)


@router.patch("/{invoice_id}", response_model=InvoiceResponse)
def update_invoice_draft(
    invoice_id: int,
    data: InvoiceUpdateDraft,
    current_user: User = Depends(require_roles(UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    verify_workshop_access(db, current_user, inv.workshop_id)

    if inv.status != InvoiceStatus.DRAFT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Finalized invoices are immutable and cannot be edited directly.",
        )

    if data.discount_amount is not None:
        inv.discount_amount = data.discount_amount
    if data.tax_rate is not None:
        inv.tax_rate = data.tax_rate
    if data.notes is not None:
        inv.notes = data.notes

    _recalculate_totals(inv)
    db.commit()
    db.refresh(inv)
    return _serialize_invoice(inv, db)


@router.post("/{invoice_id}/adjust", response_model=InvoiceResponse)
def add_invoice_adjustment(
    invoice_id: int,
    data: InvoiceAdjustmentCreate,
    current_user: User = Depends(require_roles(UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    """
    Create a traceable credit note or surcharge adjustment linked to a finalized invoice
    without silently overwriting the issued document (Proposal Sec 6.2 & 6.7).
    """
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    verify_workshop_access(db, current_user, inv.workshop_id)

    if inv.status not in (InvoiceStatus.FINALIZED, InvoiceStatus.ADJUSTED):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Adjustments can only be linked to finalized invoices. Edit draft directly instead.",
        )

    adj = InvoiceAdjustment(
        invoice_id=inv.id,
        workshop_id=inv.workshop_id,
        adjustment_type=data.adjustment_type,
        amount=data.amount,
        reason=data.reason.strip(),
        created_by=current_user.id,
    )
    db.add(adj)
    inv.status = InvoiceStatus.ADJUSTED

    log_audit_event(
        db,
        user_id=current_user.id,
        action="INVOICE_ADJUSTMENT_CREATED",
        entity_type="invoice",
        entity_id=inv.id,
        new_values={
            "adjustment_type": data.adjustment_type,
            "amount": str(data.amount),
            "reason": data.reason.strip(),
        },
    )
    db.commit()
    db.refresh(inv)
    return _serialize_invoice(inv, db)


@router.post("/{invoice_id}/finalize", response_model=InvoiceResponse)
def finalize_invoice(
    invoice_id: int,
    data: InvoiceFinalizeRequest,
    current_user: User = Depends(require_roles(UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    inv = (
        db.query(Invoice)
        .filter(Invoice.id == invoice_id)
        .with_for_update()
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    verify_workshop_access(db, current_user, inv.workshop_id)

    if inv.status == InvoiceStatus.FINALIZED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Invoice has already been finalized. Duplicate finalization rejected.",
        )

    inv.status = InvoiceStatus.FINALIZED
    inv.finalized_by = current_user.id
    inv.finalized_at = datetime.now(timezone.utc)
    if data.notes:
        inv.notes = data.notes

    job = db.query(ServiceJob).filter(ServiceJob.id == inv.job_id).first()
    if job:
        job.status = JobStatus.COMPLETED

    customer = db.query(User).filter(User.id == inv.customer_id).first()
    if customer:
        dispatch_notification(
            db,
            recipient=customer,
            title=f"Invoice {inv.invoice_number} Ready",
            message=f"Your final invoice {inv.invoice_number} for PKR {inv.total_amount} is ready in your portal.",
            notification_type=NotificationType.INVOICE,
            workshop_id=inv.workshop_id,
            reference_type="invoice",
            reference_id=inv.id,
        )

    log_audit_event(
        db,
        user_id=current_user.id,
        action="INVOICE_FINALIZED",
        entity_type="invoice",
        entity_id=inv.id,
        new_values={"invoice_number": inv.invoice_number, "total": str(inv.total_amount)},
    )
    db.commit()
    db.refresh(inv)
    return _serialize_invoice(inv, db)


@router.post("/{invoice_id}/adjust", response_model=InvoiceResponse)
def add_invoice_adjustment(
    invoice_id: int,
    data: InvoiceAdjustmentCreate,
    current_user: User = Depends(require_roles(UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    """
    Create a traceable credit note or surcharge adjustment linked to a finalized invoice
    without silently overwriting the issued document (Proposal Sec 6.2 & 6.7).
    """
    inv = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    verify_workshop_access(db, current_user, inv.workshop_id)

    if inv.status not in (InvoiceStatus.FINALIZED, InvoiceStatus.ADJUSTED):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Adjustments can only be linked to finalized invoices. Edit draft directly instead.",
        )

    adj = InvoiceAdjustment(
        invoice_id=inv.id,
        workshop_id=inv.workshop_id,
        adjustment_type=data.adjustment_type,
        amount=data.amount,
        reason=data.reason.strip(),
        created_by=current_user.id,
    )
    db.add(adj)
    inv.status = InvoiceStatus.ADJUSTED

    log_audit_event(
        db,
        user_id=current_user.id,
        action="INVOICE_ADJUSTMENT_CREATED",
        entity_type="invoice",
        entity_id=inv.id,
        new_values={
            "adjustment_type": data.adjustment_type,
            "amount": str(data.amount),
            "reason": data.reason.strip(),
        },
    )
    db.commit()
    db.refresh(inv)
    return _serialize_invoice(inv, db)
