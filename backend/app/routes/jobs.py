from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, selectinload

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.vehicle import Vehicle
from app.models.workshop import Workshop
from app.models.appointment import Appointment, AppointmentStatus, AppointmentSource
from app.models.service_job import ServiceJob, JobTask, JobStatus, TaskStatus
from app.models.feedback import ServiceFeedback
from app.models.notification import NotificationType
from app.core.security import hash_password, format_branch_email
from app.schemas.service_job import (
    ServiceJobCreate,
    ServiceJobStatusUpdate,
    ServiceJobResponse,
    JobTaskCreate,
    JobTaskUpdate,
    JobTaskResponse,
    AdditionalWorkDecision,
    ServiceFeedbackCreate,
    ServiceFeedbackReview,
    ServiceFeedbackResponse,
    WalkInCarCreate,
)
from app.core.dependencies import (
    get_current_user,
    require_roles,
    get_accessible_workshop_ids,
    verify_workshop_access,
)
from app.core.audit import log_audit_event
from app.core.messaging import dispatch_notification


router = APIRouter(prefix="/jobs", tags=["Service Jobs & Tasks"])


def _serialize_job(
    job: ServiceJob,
    db: Session,
    vehicle_map: Optional[dict] = None,
    workshop_map: Optional[dict] = None,
    user_map: Optional[dict] = None,
    parts_by_job: Optional[dict] = None,
    invoice_by_job: Optional[dict] = None,
) -> ServiceJobResponse:
    vehicle = (
        vehicle_map.get(job.vehicle_id)
        if vehicle_map is not None
        else db.query(Vehicle).filter(Vehicle.id == job.vehicle_id).first()
    )
    workshop = (
        workshop_map.get(job.workshop_id)
        if workshop_map is not None
        else db.query(Workshop).filter(Workshop.id == job.workshop_id).first()
    )
    customer = (
        (user_map.get(vehicle.customer_id) if user_map is not None else db.query(User).filter(User.id == vehicle.customer_id).first())
        if vehicle
        else None
    )

    task_list: List[JobTaskResponse] = []
    for t in sorted(job.tasks, key=lambda x: (x.priority, x.id)):
        mech = (
            (user_map.get(t.mechanic_id) if user_map is not None else db.query(User).filter(User.id == t.mechanic_id).first())
            if t.mechanic_id
            else None
        )
        task_list.append(
            JobTaskResponse(
                id=t.id,
                job_id=t.job_id,
                description=t.description,
                mechanic_id=t.mechanic_id,
                mechanic_name=mech.full_name if mech else None,
                status=t.status.value,
                priority=t.priority,
                is_additional=t.is_additional,
                customer_approved=t.customer_approved,
                estimated_cost=t.estimated_cost,
                actual_cost=t.actual_cost,
                notes=t.notes,
                completion_method=t.completion_method,
                created_at=t.created_at,
            )
        )

    v_label = None
    if vehicle:
        base = f"{vehicle.make} {vehicle.model}".strip()
        v_label = (
            f"{base} ({vehicle.registration_number})"
            if vehicle.registration_number and not vehicle.registration_number.startswith("CAR-")
            else base
        )

    inv = invoice_by_job.get(job.id) if invoice_by_job is not None else job.invoice
    parts_used = parts_by_job.get(job.id, []) if parts_by_job is not None else []
    if parts_by_job is None and job.tasks:
        from app.models.inventory import InventoryItem, StockMovement, MovementType
        tids = [t.id for t in job.tasks]
        mvs = (
            db.query(StockMovement)
            .filter(StockMovement.job_task_id.in_(tids), StockMovement.movement_type == MovementType.CONSUMPTION)
            .all()
        )
        if mvs:
            pids = {m.item_id for m in mvs}
            pmap = {p.id: p for p in db.query(InventoryItem).filter(InventoryItem.id.in_(pids)).all()}
            for m in mvs:
                p = pmap.get(m.item_id)
                if p:
                    parts_used.append({
                        "task_id": m.job_task_id,
                        "item_id": p.id,
                        "name": p.name,
                        "quantity": m.quantity,
                        "unit_price": str(p.selling_price),
                        "total_price": str(m.quantity * p.selling_price),
                    })

    return ServiceJobResponse(
        id=job.id,
        appointment_id=job.appointment_id,
        vehicle_id=job.vehicle_id,
        workshop_id=job.workshop_id,
        manager_id=job.manager_id,
        status=job.status.value,
        check_in_time=job.check_in_time,
        check_out_time=job.check_out_time,
        notes=job.notes,
        symptoms=job.symptoms,
        created_at=job.created_at,
        updated_at=job.updated_at or job.created_at,
        vehicle_label=v_label,
        customer_name=customer.full_name if customer else None,
        workshop_name=workshop.name if workshop else None,
        tasks=task_list,
        parts_used=parts_used,
        invoice_id=inv.id if inv else None,
        invoice_total=inv.total_amount if inv else None,
    )


def _serialize_jobs(jobs: List[ServiceJob], db: Session) -> List[ServiceJobResponse]:
    if not jobs:
        return []
    from app.models.inventory import InventoryItem, StockMovement, MovementType
    from app.models.invoice import Invoice

    vids = {j.vehicle_id for j in jobs}
    wids = {j.workshop_id for j in jobs}
    jids = [j.id for j in jobs]
    vehicle_map = {v.id: v for v in db.query(Vehicle).filter(Vehicle.id.in_(vids)).all()} if vids else {}
    workshop_map = {w.id: w for w in db.query(Workshop).filter(Workshop.id.in_(wids)).all()} if wids else {}
    uids = {v.customer_id for v in vehicle_map.values()} | {
        t.mechanic_id for j in jobs for t in j.tasks if t.mechanic_id
    }
    user_map = {u.id: u for u in db.query(User).filter(User.id.in_(uids)).all()} if uids else {}

    tids = [t.id for j in jobs for t in j.tasks]
    task_to_job = {t.id: j.id for j in jobs for t in j.tasks}
    parts_by_job: dict = {}
    if tids:
        mvs = (
            db.query(StockMovement)
            .filter(StockMovement.job_task_id.in_(tids), StockMovement.movement_type == MovementType.CONSUMPTION)
            .all()
        )
        if mvs:
            pids = {m.item_id for m in mvs}
            pmap = {p.id: p for p in db.query(InventoryItem).filter(InventoryItem.id.in_(pids)).all()}
            for m in mvs:
                p = pmap.get(m.item_id)
                jid = task_to_job.get(m.job_task_id)
                if p and jid:
                    parts_by_job.setdefault(jid, []).append({
                        "task_id": m.job_task_id,
                        "item_id": p.id,
                        "name": p.name,
                        "quantity": m.quantity,
                        "unit_price": str(p.selling_price),
                        "total_price": str(m.quantity * p.selling_price),
                    })

    invoice_by_job = {
        inv.job_id: inv for inv in db.query(Invoice).filter(Invoice.job_id.in_(jids)).all()
    }
    return [_serialize_job(j, db, vehicle_map, workshop_map, user_map, parts_by_job, invoice_by_job) for j in jobs]


@router.get("", response_model=List[ServiceJobResponse])
def list_service_jobs(
    workshop_id: Optional[int] = None,
    status_filter: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(ServiceJob)

    if current_user.role == UserRole.CUSTOMER:
        my_vids = [v.id for v in db.query(Vehicle).filter(Vehicle.customer_id == current_user.id).all()]
        if not my_vids:
            return []
        query = query.filter(ServiceJob.vehicle_id.in_(my_vids))
    elif current_user.role in (UserRole.EMPLOYEE, UserRole.STAFF):
        # Mechanics see jobs in their branch where at least one task is assigned to them or unassigned
        verify_workshop_access(db, current_user, current_user.workshop_id)
        relevant_job_ids = db.query(JobTask.job_id).filter(
            (JobTask.mechanic_id == current_user.id) | (JobTask.mechanic_id == None)
        )
        query = query.filter(
            ServiceJob.workshop_id == current_user.workshop_id,
            ServiceJob.id.in_(relevant_job_ids),
        )
    else:
        accessible = get_accessible_workshop_ids(db, current_user)
        if workshop_id is not None:
            verify_workshop_access(db, current_user, workshop_id)
            query = query.filter(ServiceJob.workshop_id == workshop_id)
        else:
            if not accessible:
                return []
            query = query.filter(ServiceJob.workshop_id.in_(accessible))

    if status_filter:
        if status_filter == "waiting_approval":
            additional_job_ids = db.query(JobTask.job_id).filter(JobTask.is_additional == True)
            query = query.filter(
                (ServiceJob.status == JobStatus.WAITING_APPROVAL)
                | (ServiceJob.id.in_(additional_job_ids))
            )
        else:
            query = query.filter(ServiceJob.status == JobStatus(status_filter))

    jobs = query.options(selectinload(ServiceJob.tasks)).order_by(ServiceJob.created_at.desc()).all()
    return _serialize_jobs(jobs, db)


@router.post("", response_model=ServiceJobResponse, status_code=status.HTTP_201_CREATED)
def create_service_job(
    data: ServiceJobCreate,
    current_user: User = Depends(require_roles(UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    verify_workshop_access(db, current_user, data.workshop_id)

    vehicle = db.query(Vehicle).filter(Vehicle.id == data.vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found.")

    if data.appointment_id:
        existing_job = db.query(ServiceJob).filter(ServiceJob.appointment_id == data.appointment_id).first()
        if existing_job:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A service job for this appointment has already been opened.",
            )
        appt = db.query(Appointment).filter(Appointment.id == data.appointment_id).first()
        if not appt or appt.workshop_id != data.workshop_id:
            raise HTTPException(status_code=404, detail="Appointment not found in this branch.")
        appt.status = AppointmentStatus.COMPLETED

    job = ServiceJob(
        appointment_id=data.appointment_id,
        vehicle_id=data.vehicle_id,
        workshop_id=data.workshop_id,
        manager_id=current_user.id,
        status=JobStatus.CHECKED_IN,
        check_in_time=datetime.now(timezone.utc),
        symptoms=data.symptoms,
        notes=data.notes,
    )
    db.add(job)
    db.flush()

    for idx, t in enumerate(data.tasks or []):
        if t.mechanic_id:
            mech = db.query(User).filter(User.id == t.mechanic_id, User.workshop_id == data.workshop_id).first()
            if not mech:
                raise HTTPException(status_code=400, detail=f"Mechanic #{t.mechanic_id} does not belong to this branch.")
        task = JobTask(
            job_id=job.id,
            description=t.description.strip(),
            mechanic_id=t.mechanic_id,
            priority=t.priority or idx,
            estimated_cost=t.estimated_cost,
            is_additional=t.is_additional,
            customer_approved=None if t.is_additional else True,
            status=TaskStatus.PENDING if t.is_additional else TaskStatus.IN_PROGRESS,
            notes=t.notes,
        )
        db.add(task)

    customer = db.query(User).filter(User.id == vehicle.customer_id).first()
    if customer:
        dispatch_notification(
            db,
            recipient=customer,
            title="Vehicle Checked In",
            message=f"Service job #{job.id} opened for {vehicle.make} {vehicle.model} ({vehicle.registration_number}).",
            notification_type=NotificationType.JOB_UPDATE,
            workshop_id=job.workshop_id,
            reference_type="service_job",
            reference_id=job.id,
        )

    log_audit_event(
        db,
        user_id=current_user.id,
        action="JOB_CREATED",
        entity_type="service_job",
        entity_id=job.id,
        new_values={"status": job.status.value, "workshop_id": job.workshop_id},
    )
    db.commit()
    db.refresh(job)
    return _serialize_job(job, db)


@router.post("/walk-in", response_model=ServiceJobResponse, status_code=status.HTTP_201_CREATED)
def create_walk_in_car_job(
    data: WalkInCarCreate,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    """Manager/Owner registers a physical walk-in car, creates/updates customer login, and assigns tasks to a mechanic."""
    target_workshop_id = data.workshop_id or current_user.workshop_id
    if not target_workshop_id:
        raise HTTPException(status_code=400, detail="Workshop branch is required.")
    verify_workshop_access(db, current_user, target_workshop_id)

    clean_tasks = [t.strip() for t in data.tasks if t and t.strip()]
    if not clean_tasks:
        raise HTTPException(status_code=400, detail="At least one service task is required.")

    mech = (
        db.query(User)
        .filter(
            User.id == data.mechanic_id,
            User.workshop_id == target_workshop_id,
            User.role.in_([UserRole.EMPLOYEE, UserRole.STAFF]),
            User.is_active == True,
        )
        .first()
    )
    if not mech:
        raise HTTPException(status_code=400, detail="Selected mechanic does not belong to this branch.")

    ws = db.query(Workshop).filter(Workshop.id == target_workshop_id).first()
    owner_email = format_branch_email(
        data.owner_email,
        ws.name if ws else None,
        ws.city if ws else None,
        "customer",
        target_workshop_id,
    )
    customer = db.query(User).filter(User.email == owner_email).first()
    if customer:
        if customer.role != UserRole.CUSTOMER:
            raise HTTPException(
                status_code=409,
                detail="This email belongs to a staff/manager/owner account. Use a customer email.",
            )
        customer.full_name = data.owner_name.strip()
        customer.hashed_password = hash_password(data.owner_password)
        customer.display_password = data.owner_password
        if not customer.workshop_id:
            customer.workshop_id = target_workshop_id
        if data.owner_phone and data.owner_phone.strip():
            customer.phone = data.owner_phone.strip()
    else:
        customer = User(
            full_name=data.owner_name.strip(),
            workshop_name=ws.name if ws else "AutoCare AI",
            email=owner_email,
            phone=data.owner_phone.strip() if data.owner_phone else None,
            hashed_password=hash_password(data.owner_password),
            display_password=data.owner_password,
            role=UserRole.CUSTOMER,
            workshop_id=target_workshop_id,
            is_active=True,
        )
        db.add(customer)
        db.flush()

    reg = data.registration_number.strip().upper()
    vehicle = db.query(Vehicle).filter(Vehicle.registration_number == reg).first()
    parts = data.car_name.strip().split(None, 1)
    make = parts[0]
    model = parts[1] if len(parts) > 1 else ""
    year = data.model_year or datetime.now(timezone.utc).year

    if vehicle:
        if vehicle.customer_id != customer.id:
            vehicle.customer_id = customer.id
        vehicle.make = make
        vehicle.model = model
        if data.model_year:
            vehicle.year = data.model_year
    else:
        vehicle = Vehicle(
            registration_number=reg,
            make=make,
            model=model,
            year=year,
            customer_id=customer.id,
        )
        db.add(vehicle)
        db.flush()

    appt = Appointment(
        customer_id=customer.id,
        vehicle_id=vehicle.id,
        workshop_id=target_workshop_id,
        preferred_date=datetime.now(timezone.utc).date(),
        service_description="; ".join(clean_tasks),
        requested_tasks=clean_tasks,
        status=AppointmentStatus.COMPLETED,
        source=AppointmentSource.WALK_IN,
    )
    db.add(appt)
    db.flush()

    job = ServiceJob(
        appointment_id=appt.id,
        vehicle_id=vehicle.id,
        workshop_id=target_workshop_id,
        manager_id=current_user.id,
        status=JobStatus.CHECKED_IN,
        check_in_time=datetime.now(timezone.utc),
        notes=data.notes,
    )
    db.add(job)
    db.flush()

    for idx, desc in enumerate(clean_tasks):
        db.add(
            JobTask(
                job_id=job.id,
                description=desc,
                mechanic_id=mech.id,
                priority=idx,
                is_additional=False,
                customer_approved=True,
                status=TaskStatus.IN_PROGRESS,
            )
        )

    dispatch_notification(
        db,
        recipient=customer,
        title="Car Checked In at Workshop",
        message=f"Your vehicle {data.car_name.strip()} ({reg}) has been checked in (Job #{job.id}).",
        notification_type=NotificationType.JOB_UPDATE,
        workshop_id=target_workshop_id,
        reference_type="service_job",
        reference_id=job.id,
    )
    dispatch_notification(
        db,
        recipient=mech,
        title="New Walk-In Car Assigned",
        message=f"Job #{job.id}: {data.car_name.strip()} ({reg}) with {len(clean_tasks)} task(s) assigned to you.",
        notification_type=NotificationType.JOB_UPDATE,
        workshop_id=target_workshop_id,
        reference_type="service_job",
        reference_id=job.id,
    )

    log_audit_event(
        db,
        user_id=current_user.id,
        action="WALK_IN_CAR_CREATED",
        entity_type="service_job",
        entity_id=job.id,
        new_values={"vehicle_reg": reg, "customer_email": owner_email, "mechanic_id": mech.id},
    )
    db.commit()
    db.refresh(job)
    return _serialize_job(job, db)


@router.get("/{job_id}", response_model=ServiceJobResponse)
def get_service_job(
    job_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = db.query(ServiceJob).filter(ServiceJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")

    if current_user.role == UserRole.CUSTOMER:
        vehicle = db.query(Vehicle).filter(Vehicle.id == job.vehicle_id).first()
        if not vehicle or vehicle.customer_id != current_user.id:
            raise HTTPException(status_code=403, detail="Access denied.")
    else:
        verify_workshop_access(db, current_user, job.workshop_id)

    return _serialize_job(job, db)


def sync_job_invoice(db: Session, job: ServiceJob, actor_id: int) -> None:
    """Create or update the job's invoice with all completed tasks and consumed spare parts."""
    import uuid
    from decimal import Decimal
    from app.models.inventory import InventoryItem, StockMovement, MovementType
    from app.models.invoice import Invoice, InvoiceLine, InvoiceStatus, InvoiceLineType

    veh = db.query(Vehicle).filter(Vehicle.id == job.vehicle_id).first()
    if not veh:
        return

    completed_tasks = [
        tk for tk in job.tasks
        if tk.status == TaskStatus.COMPLETED and tk.customer_approved is not False
    ]
    all_task_ids = [tk.id for tk in job.tasks]
    mvs = (
        db.query(StockMovement)
        .filter(
            StockMovement.job_task_id.in_(all_task_ids),
            StockMovement.movement_type == MovementType.CONSUMPTION,
        )
        .all()
        if all_task_ids
        else []
    )
    if not completed_tasks and not mvs:
        return

    now_utc = datetime.now(timezone.utc)
    inv = db.query(Invoice).filter(Invoice.job_id == job.id).first()
    if not inv:
        inv = Invoice(
            invoice_number=f"INV-{job.workshop_id:02d}-{now_utc.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}",
            job_id=job.id,
            workshop_id=job.workshop_id,
            customer_id=veh.customer_id,
            status=InvoiceStatus.FINALIZED if job.status in (JobStatus.COMPLETED, JobStatus.RELEASED) else InvoiceStatus.DRAFT,
            discount_amount=Decimal("0.00"),
            tax_rate=Decimal("0.00"),
            finalized_by=actor_id if job.status in (JobStatus.COMPLETED, JobStatus.RELEASED) else None,
            finalized_at=now_utc if job.status in (JobStatus.COMPLETED, JobStatus.RELEASED) else None,
        )
        db.add(inv)
        db.flush()
    else:
        db.query(InvoiceLine).filter(
            InvoiceLine.invoice_id == inv.id,
            InvoiceLine.job_task_id != None,
        ).delete(synchronize_session=False)
        if job.status in (JobStatus.COMPLETED, JobStatus.RELEASED):
            inv.status = InvoiceStatus.FINALIZED
            inv.finalized_by = inv.finalized_by or actor_id
            inv.finalized_at = inv.finalized_at or now_utc

    manual_lines = (
        db.query(InvoiceLine)
        .filter(InvoiceLine.invoice_id == inv.id, InvoiceLine.job_task_id == None)
        .all()
    )
    subtotal = sum((Decimal(ml.total_price) for ml in manual_lines), Decimal("0.00"))
    for tk in completed_tasks:
        cost = tk.actual_cost if tk.actual_cost is not None else (tk.estimated_cost or Decimal("0.00"))
        if cost > 0:
            db.add(InvoiceLine(
                invoice_id=inv.id,
                description=tk.description,
                line_type=InvoiceLineType.SERVICE,
                quantity=Decimal("1"),
                unit_price=cost,
                total_price=cost,
                job_task_id=tk.id,
            ))
            subtotal += Decimal(cost)

    if mvs:
        pids = {mv.item_id for mv in mvs}
        pmap = {p.id: p for p in db.query(InventoryItem).filter(InventoryItem.id.in_(pids)).all()}
        for mv in mvs:
            part = pmap.get(mv.item_id)
            if part:
                qty = Decimal(mv.quantity)
                lt = qty * part.selling_price
                db.add(InvoiceLine(
                    invoice_id=inv.id,
                    description=f"Part: {part.name}",
                    line_type=InvoiceLineType.PART,
                    quantity=qty,
                    unit_price=part.selling_price,
                    total_price=lt,
                    job_task_id=mv.job_task_id,
                    inventory_item_id=part.id,
                ))
                subtotal += lt

    inv.subtotal = subtotal
    taxable = max(Decimal("0.00"), subtotal - (inv.discount_amount or Decimal("0.00")))
    inv.tax_amount = (taxable * (inv.tax_rate or Decimal("0.00")) / Decimal("100.00")).quantize(Decimal("0.01"))
    inv.total_amount = (taxable + inv.tax_amount).quantize(Decimal("0.01"))


@router.patch("/{job_id}/status", response_model=ServiceJobResponse)
def update_job_status(
    job_id: int,
    data: ServiceJobStatusUpdate,
    current_user: User = Depends(require_roles(UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    job = db.query(ServiceJob).filter(ServiceJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")
    verify_workshop_access(db, current_user, job.workshop_id)

    old_status = job.status
    new_status = JobStatus(data.status)

    # Prevent silently moving completed/released invoiced job backward
    if old_status in (JobStatus.COMPLETED, JobStatus.RELEASED) and new_status in (
        JobStatus.CHECKED_IN,
        JobStatus.IN_PROGRESS,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot move an invoiced/completed job backward. Issue a traceable invoice adjustment instead.",
        )

    if new_status == JobStatus.READY_FOR_BILLING:
        pending_approvals = [
            t for t in job.tasks if t.is_additional and t.customer_approved is None and t.status != TaskStatus.CANCELLED
        ]
        if pending_approvals:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot move to ready_for_billing while additional work awaits customer approval.",
            )

    job.status = new_status
    if new_status == JobStatus.RELEASED:
        job.check_out_time = datetime.now(timezone.utc)
    if data.notes:
        job.notes = data.notes
    if new_status in (JobStatus.READY_FOR_BILLING, JobStatus.COMPLETED, JobStatus.RELEASED):
        sync_job_invoice(db, job, current_user.id)

    log_audit_event(
        db,
        user_id=current_user.id,
        action="JOB_STATUS_CHANGED",
        entity_type="service_job",
        entity_id=job.id,
        old_values={"status": old_status.value},
        new_values={"status": new_status.value, "reason": data.reason},
    )
    db.commit()
    db.refresh(job)
    return _serialize_job(job, db)


@router.post("/{job_id}/tasks", response_model=JobTaskResponse, status_code=status.HTTP_201_CREATED)
def add_job_task(
    job_id: int,
    data: JobTaskCreate,
    current_user: User = Depends(require_roles(UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    job = db.query(ServiceJob).filter(ServiceJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")
    verify_workshop_access(db, current_user, job.workshop_id)

    # Mechanics can only propose additional repairs (is_additional=True)
    if current_user.role in (UserRole.EMPLOYEE, UserRole.STAFF) and not data.is_additional:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Mechanics can only propose additional work (is_additional=true).",
        )

    task = JobTask(
        job_id=job.id,
        description=data.description.strip(),
        mechanic_id=data.mechanic_id or (current_user.id if current_user.role in (UserRole.EMPLOYEE, UserRole.STAFF) else None),
        priority=data.priority,
        estimated_cost=data.estimated_cost,
        is_additional=data.is_additional,
        customer_approved=None if data.is_additional else True,
        status=TaskStatus.PENDING if data.is_additional else TaskStatus.IN_PROGRESS,
        notes=data.notes,
    )
    db.add(task)

    if data.is_additional:
        job.status = JobStatus.WAITING_APPROVAL
        vehicle = db.query(Vehicle).filter(Vehicle.id == job.vehicle_id).first()
        customer = db.query(User).filter(User.id == vehicle.customer_id).first() if vehicle else None
        if customer:
            dispatch_notification(
                db,
                recipient=customer,
                title="Additional Repair Approval Requested",
                message=f"Extra repair proposed for Job #{job.id}: {data.description} (Est: PKR {data.estimated_cost}). Please approve or reject.",
                notification_type=NotificationType.APPROVAL_REQUEST,
                workshop_id=job.workshop_id,
                reference_type="job_task",
                reference_id=task.id,
            )

    db.flush()
    log_audit_event(
        db,
        user_id=current_user.id,
        action="TASK_ADDED",
        entity_type="job_task",
        entity_id=task.id,
        new_values={"job_id": job.id, "is_additional": data.is_additional},
    )
    db.commit()
    db.refresh(task)
    mech = db.query(User).filter(User.id == task.mechanic_id).first() if task.mechanic_id else None
    return JobTaskResponse(
        id=task.id,
        job_id=task.job_id,
        description=task.description,
        mechanic_id=task.mechanic_id,
        mechanic_name=mech.full_name if mech else None,
        status=task.status.value,
        priority=task.priority,
        is_additional=task.is_additional,
        customer_approved=task.customer_approved,
        estimated_cost=task.estimated_cost,
        actual_cost=task.actual_cost,
        notes=task.notes,
        completion_method=task.completion_method,
        created_at=task.created_at,
    )


@router.get("/feedback/list", response_model=List[ServiceFeedbackResponse])
def list_service_feedback(
    workshop_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(ServiceFeedback)
    if current_user.role == UserRole.CUSTOMER:
        query = query.filter(ServiceFeedback.customer_id == current_user.id)
    else:
        accessible = get_accessible_workshop_ids(db, current_user)
        if workshop_id is not None:
            verify_workshop_access(db, current_user, workshop_id)
            query = query.filter(ServiceFeedback.workshop_id == workshop_id)
        else:
            if not accessible:
                return []
            query = query.filter(ServiceFeedback.workshop_id.in_(accessible))

    items = query.order_by(ServiceFeedback.created_at.desc()).all()
    out = []
    for f in items:
        cust = db.query(User).filter(User.id == f.customer_id).first()
        out.append(
            ServiceFeedbackResponse(
                id=f.id,
                job_id=f.job_id,
                workshop_id=f.workshop_id,
                customer_id=f.customer_id,
                customer_name=cust.full_name if cust else None,
                rating=f.rating,
                comment=f.comment,
                has_dispute=f.has_dispute,
                disputed_item=f.disputed_item,
                dispute_status=f.dispute_status,
                manager_resolution_note=f.manager_resolution_note,
                reviewed_by=f.reviewed_by,
                created_at=f.created_at,
            )
        )
    return out


@router.post("/{job_id}/feedback", response_model=ServiceFeedbackResponse, status_code=status.HTTP_201_CREATED)
def submit_service_feedback(
    job_id: int,
    data: ServiceFeedbackCreate,
    current_user: User = Depends(require_roles(UserRole.CUSTOMER)),
    db: Session = Depends(get_db),
):
    job = db.query(ServiceJob).filter(ServiceJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")

    vehicle = db.query(Vehicle).filter(Vehicle.id == job.vehicle_id).first()
    if not vehicle or vehicle.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied. You can only review your own service jobs.")

    if job.status not in (JobStatus.COMPLETED, JobStatus.RELEASED):
        raise HTTPException(
            status_code=400,
            detail="Feedback can be submitted after service completion.",
        )

    existing = db.query(ServiceFeedback).filter(ServiceFeedback.job_id == job.id).first()
    if existing:
        raise HTTPException(status_code=409, detail="Feedback has already been submitted for this job.")

    fb = ServiceFeedback(
        job_id=job.id,
        workshop_id=job.workshop_id,
        customer_id=current_user.id,
        rating=data.rating,
        comment=data.comment,
        has_dispute=data.has_dispute,
        disputed_item=data.disputed_item.strip() if data.disputed_item else None,
        dispute_status="pending_review" if data.has_dispute else "none",
    )
    db.add(fb)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        action="CUSTOMER_FEEDBACK_SUBMITTED",
        entity_type="service_feedback",
        entity_id=fb.id,
        new_values={"job_id": job.id, "rating": data.rating, "has_dispute": data.has_dispute},
    )
    db.commit()
    db.refresh(fb)
    return ServiceFeedbackResponse(
        id=fb.id,
        job_id=fb.job_id,
        workshop_id=fb.workshop_id,
        customer_id=fb.customer_id,
        customer_name=current_user.full_name,
        rating=fb.rating,
        comment=fb.comment,
        has_dispute=fb.has_dispute,
        disputed_item=fb.disputed_item,
        dispute_status=fb.dispute_status,
        manager_resolution_note=fb.manager_resolution_note,
        reviewed_by=fb.reviewed_by,
        created_at=fb.created_at,
    )


@router.delete("/{job_id}", status_code=status.HTTP_200_OK)
def delete_service_job(
    job_id: int,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    from app.models.inventory import StockMovement
    from app.models.invoice import Invoice, InvoiceLine, InvoiceAdjustment

    job = db.query(ServiceJob).filter(ServiceJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")
    verify_workshop_access(db, current_user, job.workshop_id)

    task_ids = [t.id for t in job.tasks]
    if task_ids:
        db.query(StockMovement).filter(StockMovement.job_task_id.in_(task_ids)).update(
            {StockMovement.job_task_id: None}, synchronize_session=False
        )

    db.query(ServiceFeedback).filter(ServiceFeedback.job_id == job.id).delete(synchronize_session=False)

    inv = db.query(Invoice).filter(Invoice.job_id == job.id).first()
    if inv:
        db.query(InvoiceAdjustment).filter(InvoiceAdjustment.invoice_id == inv.id).delete(synchronize_session=False)
        db.query(InvoiceLine).filter(InvoiceLine.invoice_id == inv.id).delete(synchronize_session=False)
        db.delete(inv)

    log_audit_event(
        db,
        user_id=current_user.id,
        action="JOB_DELETED",
        entity_type="service_job",
        entity_id=job.id,
        old_values={"status": job.status.value, "workshop_id": job.workshop_id},
    )
    db.delete(job)
    db.commit()
    return {"message": f"Service job #{job_id} deleted."}


@router.patch("/feedback/{feedback_id}/review", response_model=ServiceFeedbackResponse)
def review_feedback_dispute(
    feedback_id: int,
    data: ServiceFeedbackReview,
    current_user: User = Depends(require_roles(UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    fb = db.query(ServiceFeedback).filter(ServiceFeedback.id == feedback_id).first()
    if not fb:
        raise HTTPException(status_code=404, detail="Feedback record not found.")
    verify_workshop_access(db, current_user, fb.workshop_id)

    fb.dispute_status = data.dispute_status
    fb.manager_resolution_note = data.manager_resolution_note.strip()
    fb.reviewed_by = current_user.id

    log_audit_event(
        db,
        user_id=current_user.id,
        action="DISPUTE_REVIEWED",
        entity_type="service_feedback",
        entity_id=fb.id,
        new_values={"dispute_status": data.dispute_status},
    )
    db.commit()
    db.refresh(fb)
    cust = db.query(User).filter(User.id == fb.customer_id).first()
    return ServiceFeedbackResponse(
        id=fb.id,
        job_id=fb.job_id,
        workshop_id=fb.workshop_id,
        customer_id=fb.customer_id,
        customer_name=cust.full_name if cust else None,
        rating=fb.rating,
        comment=fb.comment,
        has_dispute=fb.has_dispute,
        disputed_item=fb.disputed_item,
        dispute_status=fb.dispute_status,
        manager_resolution_note=fb.manager_resolution_note,
        reviewed_by=fb.reviewed_by,
        created_at=fb.created_at,
    )


@router.delete("/{job_id}", status_code=status.HTTP_200_OK)
def delete_service_job(
    job_id: int,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    from app.models.inventory import StockMovement
    from app.models.invoice import Invoice, InvoiceLine, InvoiceAdjustment

    job = db.query(ServiceJob).filter(ServiceJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")
    verify_workshop_access(db, current_user, job.workshop_id)

    task_ids = [t.id for t in job.tasks]
    if task_ids:
        db.query(StockMovement).filter(StockMovement.job_task_id.in_(task_ids)).update(
            {StockMovement.job_task_id: None}, synchronize_session=False
        )

    db.query(ServiceFeedback).filter(ServiceFeedback.job_id == job.id).delete(synchronize_session=False)

    inv = db.query(Invoice).filter(Invoice.job_id == job.id).first()
    if inv:
        db.query(InvoiceAdjustment).filter(InvoiceAdjustment.invoice_id == inv.id).delete(synchronize_session=False)
        db.query(InvoiceLine).filter(InvoiceLine.invoice_id == inv.id).delete(synchronize_session=False)
        db.delete(inv)

    log_audit_event(
        db,
        user_id=current_user.id,
        action="JOB_DELETED",
        entity_type="service_job",
        entity_id=job.id,
        old_values={"status": job.status.value, "workshop_id": job.workshop_id},
    )
    db.delete(job)
    db.commit()
    return {"message": f"Service job #{job_id} deleted."}


@router.patch("/tasks/{task_id}", response_model=JobTaskResponse)
def update_job_task(
    task_id: int,
    data: JobTaskUpdate,
    current_user: User = Depends(require_roles(UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    task = db.query(JobTask).filter(JobTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found.")

    job = db.query(ServiceJob).filter(ServiceJob.id == task.job_id).first()
    verify_workshop_access(db, current_user, job.workshop_id)

    if current_user.role in (UserRole.EMPLOYEE, UserRole.STAFF):
        if task.mechanic_id is not None and task.mechanic_id != current_user.id:
            raise HTTPException(status_code=403, detail="You can only update tasks assigned to you.")
        if task.mechanic_id is None:
            task.mechanic_id = current_user.id

    if task.is_additional and task.customer_approved is False and data.status == "completed":
        raise HTTPException(status_code=400, detail="Cannot complete a customer-rejected additional repair.")

    old_vals = {"status": task.status.value, "mechanic_id": task.mechanic_id}

    if data.status is not None:
        if task.status == TaskStatus.COMPLETED and data.status != "completed":
            if current_user.role != UserRole.MANAGER or not data.reopen_reason:
                raise HTTPException(status_code=400, detail="Reopening a completed task requires manager role and a reason.")
        task.status = TaskStatus(data.status)

    if data.mechanic_id is not None and current_user.role == UserRole.MANAGER:
        task.mechanic_id = data.mechanic_id
    if data.actual_cost is not None:
        task.actual_cost = data.actual_cost
    if data.notes is not None:
        task.notes = data.notes
    if data.completion_method is not None:
        task.completion_method = data.completion_method

    db.flush()
    active_tasks = [
        t for t in job.tasks
        if t.status != TaskStatus.CANCELLED and t.customer_approved is not False
    ]
    if active_tasks and all(t.status == TaskStatus.COMPLETED for t in active_tasks):
        job.status = JobStatus.COMPLETED
        if job.appointment_id:
            appt = db.query(Appointment).filter(Appointment.id == job.appointment_id).first()
            if appt:
                appt.status = AppointmentStatus.COMPLETED
    elif data.status in ("in_progress", "completed") and job.status == JobStatus.CHECKED_IN:
        job.status = JobStatus.IN_PROGRESS

    if data.status == "completed":
        sync_job_invoice(db, job, current_user.id)

    log_audit_event(
        db,
        user_id=current_user.id,
        action="TASK_UPDATED",
        entity_type="job_task",
        entity_id=task.id,
        old_values=old_vals,
        new_values=data.model_dump(exclude_unset=True),
    )
    db.commit()
    db.refresh(task)
    mech = db.query(User).filter(User.id == task.mechanic_id).first() if task.mechanic_id else None
    return JobTaskResponse(
        id=task.id,
        job_id=task.job_id,
        description=task.description,
        mechanic_id=task.mechanic_id,
        mechanic_name=mech.full_name if mech else None,
        status=task.status.value,
        priority=task.priority,
        is_additional=task.is_additional,
        customer_approved=task.customer_approved,
        estimated_cost=task.estimated_cost,
        actual_cost=task.actual_cost,
        notes=task.notes,
        completion_method=task.completion_method,
        created_at=task.created_at,
    )


@router.get("/feedback/list", response_model=List[ServiceFeedbackResponse])
def list_service_feedback(
    workshop_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(ServiceFeedback)
    if current_user.role == UserRole.CUSTOMER:
        query = query.filter(ServiceFeedback.customer_id == current_user.id)
    else:
        accessible = get_accessible_workshop_ids(db, current_user)
        if workshop_id is not None:
            verify_workshop_access(db, current_user, workshop_id)
            query = query.filter(ServiceFeedback.workshop_id == workshop_id)
        else:
            if not accessible:
                return []
            query = query.filter(ServiceFeedback.workshop_id.in_(accessible))

    items = query.order_by(ServiceFeedback.created_at.desc()).all()
    out = []
    for f in items:
        cust = db.query(User).filter(User.id == f.customer_id).first()
        out.append(
            ServiceFeedbackResponse(
                id=f.id,
                job_id=f.job_id,
                workshop_id=f.workshop_id,
                customer_id=f.customer_id,
                customer_name=cust.full_name if cust else None,
                rating=f.rating,
                comment=f.comment,
                has_dispute=f.has_dispute,
                disputed_item=f.disputed_item,
                dispute_status=f.dispute_status,
                manager_resolution_note=f.manager_resolution_note,
                reviewed_by=f.reviewed_by,
                created_at=f.created_at,
            )
        )
    return out


@router.post("/{job_id}/feedback", response_model=ServiceFeedbackResponse, status_code=status.HTTP_201_CREATED)
def submit_service_feedback(
    job_id: int,
    data: ServiceFeedbackCreate,
    current_user: User = Depends(require_roles(UserRole.CUSTOMER)),
    db: Session = Depends(get_db),
):
    job = db.query(ServiceJob).filter(ServiceJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")

    vehicle = db.query(Vehicle).filter(Vehicle.id == job.vehicle_id).first()
    if not vehicle or vehicle.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied. You can only review your own service jobs.")

    if job.status not in (JobStatus.COMPLETED, JobStatus.RELEASED):
        raise HTTPException(
            status_code=400,
            detail="Feedback can be submitted after service completion.",
        )

    existing = db.query(ServiceFeedback).filter(ServiceFeedback.job_id == job.id).first()
    if existing:
        raise HTTPException(status_code=409, detail="Feedback has already been submitted for this job.")

    fb = ServiceFeedback(
        job_id=job.id,
        workshop_id=job.workshop_id,
        customer_id=current_user.id,
        rating=data.rating,
        comment=data.comment,
        has_dispute=data.has_dispute,
        disputed_item=data.disputed_item.strip() if data.disputed_item else None,
        dispute_status="pending_review" if data.has_dispute else "none",
    )
    db.add(fb)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        action="CUSTOMER_FEEDBACK_SUBMITTED",
        entity_type="service_feedback",
        entity_id=fb.id,
        new_values={"job_id": job.id, "rating": data.rating, "has_dispute": data.has_dispute},
    )
    db.commit()
    db.refresh(fb)
    return ServiceFeedbackResponse(
        id=fb.id,
        job_id=fb.job_id,
        workshop_id=fb.workshop_id,
        customer_id=fb.customer_id,
        customer_name=current_user.full_name,
        rating=fb.rating,
        comment=fb.comment,
        has_dispute=fb.has_dispute,
        disputed_item=fb.disputed_item,
        dispute_status=fb.dispute_status,
        manager_resolution_note=fb.manager_resolution_note,
        reviewed_by=fb.reviewed_by,
        created_at=fb.created_at,
    )


@router.delete("/{job_id}", status_code=status.HTTP_200_OK)
def delete_service_job(
    job_id: int,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    from app.models.inventory import StockMovement
    from app.models.invoice import Invoice, InvoiceLine, InvoiceAdjustment

    job = db.query(ServiceJob).filter(ServiceJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")
    verify_workshop_access(db, current_user, job.workshop_id)

    task_ids = [t.id for t in job.tasks]
    if task_ids:
        db.query(StockMovement).filter(StockMovement.job_task_id.in_(task_ids)).update(
            {StockMovement.job_task_id: None}, synchronize_session=False
        )

    db.query(ServiceFeedback).filter(ServiceFeedback.job_id == job.id).delete(synchronize_session=False)

    inv = db.query(Invoice).filter(Invoice.job_id == job.id).first()
    if inv:
        db.query(InvoiceAdjustment).filter(InvoiceAdjustment.invoice_id == inv.id).delete(synchronize_session=False)
        db.query(InvoiceLine).filter(InvoiceLine.invoice_id == inv.id).delete(synchronize_session=False)
        db.delete(inv)

    log_audit_event(
        db,
        user_id=current_user.id,
        action="JOB_DELETED",
        entity_type="service_job",
        entity_id=job.id,
        old_values={"status": job.status.value, "workshop_id": job.workshop_id},
    )
    db.delete(job)
    db.commit()
    return {"message": f"Service job #{job_id} deleted."}


@router.patch("/feedback/{feedback_id}/review", response_model=ServiceFeedbackResponse)
def review_feedback_dispute(
    feedback_id: int,
    data: ServiceFeedbackReview,
    current_user: User = Depends(require_roles(UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    fb = db.query(ServiceFeedback).filter(ServiceFeedback.id == feedback_id).first()
    if not fb:
        raise HTTPException(status_code=404, detail="Feedback record not found.")
    verify_workshop_access(db, current_user, fb.workshop_id)

    fb.dispute_status = data.dispute_status
    fb.manager_resolution_note = data.manager_resolution_note.strip()
    fb.reviewed_by = current_user.id

    log_audit_event(
        db,
        user_id=current_user.id,
        action="DISPUTE_REVIEWED",
        entity_type="service_feedback",
        entity_id=fb.id,
        new_values={"dispute_status": data.dispute_status},
    )
    db.commit()
    db.refresh(fb)
    cust = db.query(User).filter(User.id == fb.customer_id).first()
    return ServiceFeedbackResponse(
        id=fb.id,
        job_id=fb.job_id,
        workshop_id=fb.workshop_id,
        customer_id=fb.customer_id,
        customer_name=cust.full_name if cust else None,
        rating=fb.rating,
        comment=fb.comment,
        has_dispute=fb.has_dispute,
        disputed_item=fb.disputed_item,
        dispute_status=fb.dispute_status,
        manager_resolution_note=fb.manager_resolution_note,
        reviewed_by=fb.reviewed_by,
        created_at=fb.created_at,
    )


@router.delete("/{job_id}", status_code=status.HTTP_200_OK)
def delete_service_job(
    job_id: int,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    from app.models.inventory import StockMovement
    from app.models.invoice import Invoice, InvoiceLine, InvoiceAdjustment

    job = db.query(ServiceJob).filter(ServiceJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")
    verify_workshop_access(db, current_user, job.workshop_id)

    task_ids = [t.id for t in job.tasks]
    if task_ids:
        db.query(StockMovement).filter(StockMovement.job_task_id.in_(task_ids)).update(
            {StockMovement.job_task_id: None}, synchronize_session=False
        )

    db.query(ServiceFeedback).filter(ServiceFeedback.job_id == job.id).delete(synchronize_session=False)

    inv = db.query(Invoice).filter(Invoice.job_id == job.id).first()
    if inv:
        db.query(InvoiceAdjustment).filter(InvoiceAdjustment.invoice_id == inv.id).delete(synchronize_session=False)
        db.query(InvoiceLine).filter(InvoiceLine.invoice_id == inv.id).delete(synchronize_session=False)
        db.delete(inv)

    log_audit_event(
        db,
        user_id=current_user.id,
        action="JOB_DELETED",
        entity_type="service_job",
        entity_id=job.id,
        old_values={"status": job.status.value, "workshop_id": job.workshop_id},
    )
    db.delete(job)
    db.commit()
    return {"message": f"Service job #{job_id} deleted."}


@router.post("/tasks/{task_id}/approve", response_model=JobTaskResponse)
def approve_additional_work(
    task_id: int,
    decision: AdditionalWorkDecision,
    current_user: User = Depends(require_roles(UserRole.CUSTOMER)),
    db: Session = Depends(get_db),
):
    task = db.query(JobTask).filter(JobTask.id == task_id).first()
    if not task or not task.is_additional:
        raise HTTPException(status_code=404, detail="Additional work proposal not found.")

    job = db.query(ServiceJob).filter(ServiceJob.id == task.job_id).first()
    vehicle = db.query(Vehicle).filter(Vehicle.id == job.vehicle_id).first()
    if not vehicle or vehicle.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied. Only the vehicle owner can approve extra work.")

    if task.customer_approved is not None:
        raise HTTPException(status_code=409, detail="Customer decision has already been recorded for this proposal.")

    task.customer_approved = decision.approved
    if not decision.approved:
        task.status = TaskStatus.CANCELLED
        task.notes = f"Customer rejected: {decision.reason or 'No reason provided'}"
        remaining_pending = (
            db.query(JobTask)
            .filter(
                JobTask.job_id == job.id,
                JobTask.id != task.id,
                JobTask.is_additional == True,
                JobTask.customer_approved == None,
            )
            .count()
        )
        if remaining_pending == 0 and job.status == JobStatus.WAITING_APPROVAL:
            job.status = JobStatus.IN_PROGRESS
    else:
        task.status = TaskStatus.IN_PROGRESS
        if task.mechanic_id is None:
            primary_mech_task = (
                db.query(JobTask)
                .filter(JobTask.job_id == job.id, JobTask.mechanic_id != None)
                .first()
            )
            if primary_mech_task:
                task.mechanic_id = primary_mech_task.mechanic_id
        job.status = JobStatus.IN_PROGRESS

    log_audit_event(
        db,
        user_id=current_user.id,
        action="ADDITIONAL_WORK_DECISION",
        entity_type="job_task",
        entity_id=task.id,
        new_values={"approved": decision.approved, "reason": decision.reason},
    )
    db.commit()
    db.refresh(task)
    mech = db.query(User).filter(User.id == task.mechanic_id).first() if task.mechanic_id else None
    return JobTaskResponse(
        id=task.id,
        job_id=task.job_id,
        description=task.description,
        mechanic_id=task.mechanic_id,
        mechanic_name=mech.full_name if mech else None,
        status=task.status.value,
        priority=task.priority,
        is_additional=task.is_additional,
        customer_approved=task.customer_approved,
        estimated_cost=task.estimated_cost,
        actual_cost=task.actual_cost,
        notes=task.notes,
        completion_method=task.completion_method,
        created_at=task.created_at,
    )


@router.get("/feedback/list", response_model=List[ServiceFeedbackResponse])
def list_service_feedback(
    workshop_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(ServiceFeedback)
    if current_user.role == UserRole.CUSTOMER:
        query = query.filter(ServiceFeedback.customer_id == current_user.id)
    else:
        accessible = get_accessible_workshop_ids(db, current_user)
        if workshop_id is not None:
            verify_workshop_access(db, current_user, workshop_id)
            query = query.filter(ServiceFeedback.workshop_id == workshop_id)
        else:
            if not accessible:
                return []
            query = query.filter(ServiceFeedback.workshop_id.in_(accessible))

    items = query.order_by(ServiceFeedback.created_at.desc()).all()
    out = []
    for f in items:
        cust = db.query(User).filter(User.id == f.customer_id).first()
        out.append(
            ServiceFeedbackResponse(
                id=f.id,
                job_id=f.job_id,
                workshop_id=f.workshop_id,
                customer_id=f.customer_id,
                customer_name=cust.full_name if cust else None,
                rating=f.rating,
                comment=f.comment,
                has_dispute=f.has_dispute,
                disputed_item=f.disputed_item,
                dispute_status=f.dispute_status,
                manager_resolution_note=f.manager_resolution_note,
                reviewed_by=f.reviewed_by,
                created_at=f.created_at,
            )
        )
    return out


@router.post("/{job_id}/feedback", response_model=ServiceFeedbackResponse, status_code=status.HTTP_201_CREATED)
def submit_service_feedback(
    job_id: int,
    data: ServiceFeedbackCreate,
    current_user: User = Depends(require_roles(UserRole.CUSTOMER)),
    db: Session = Depends(get_db),
):
    job = db.query(ServiceJob).filter(ServiceJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")

    vehicle = db.query(Vehicle).filter(Vehicle.id == job.vehicle_id).first()
    if not vehicle or vehicle.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied. You can only review your own service jobs.")

    if job.status not in (JobStatus.COMPLETED, JobStatus.RELEASED):
        raise HTTPException(
            status_code=400,
            detail="Feedback can be submitted after service completion.",
        )

    existing = db.query(ServiceFeedback).filter(ServiceFeedback.job_id == job.id).first()
    if existing:
        raise HTTPException(status_code=409, detail="Feedback has already been submitted for this job.")

    fb = ServiceFeedback(
        job_id=job.id,
        workshop_id=job.workshop_id,
        customer_id=current_user.id,
        rating=data.rating,
        comment=data.comment,
        has_dispute=data.has_dispute,
        disputed_item=data.disputed_item.strip() if data.disputed_item else None,
        dispute_status="pending_review" if data.has_dispute else "none",
    )
    db.add(fb)
    db.flush()

    log_audit_event(
        db,
        user_id=current_user.id,
        action="CUSTOMER_FEEDBACK_SUBMITTED",
        entity_type="service_feedback",
        entity_id=fb.id,
        new_values={"job_id": job.id, "rating": data.rating, "has_dispute": data.has_dispute},
    )
    db.commit()
    db.refresh(fb)
    return ServiceFeedbackResponse(
        id=fb.id,
        job_id=fb.job_id,
        workshop_id=fb.workshop_id,
        customer_id=fb.customer_id,
        customer_name=current_user.full_name,
        rating=fb.rating,
        comment=fb.comment,
        has_dispute=fb.has_dispute,
        disputed_item=fb.disputed_item,
        dispute_status=fb.dispute_status,
        manager_resolution_note=fb.manager_resolution_note,
        reviewed_by=fb.reviewed_by,
        created_at=fb.created_at,
    )


@router.delete("/{job_id}", status_code=status.HTTP_200_OK)
def delete_service_job(
    job_id: int,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    from app.models.inventory import StockMovement
    from app.models.invoice import Invoice, InvoiceLine, InvoiceAdjustment

    job = db.query(ServiceJob).filter(ServiceJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")
    verify_workshop_access(db, current_user, job.workshop_id)

    task_ids = [t.id for t in job.tasks]
    if task_ids:
        db.query(StockMovement).filter(StockMovement.job_task_id.in_(task_ids)).update(
            {StockMovement.job_task_id: None}, synchronize_session=False
        )

    db.query(ServiceFeedback).filter(ServiceFeedback.job_id == job.id).delete(synchronize_session=False)

    inv = db.query(Invoice).filter(Invoice.job_id == job.id).first()
    if inv:
        db.query(InvoiceAdjustment).filter(InvoiceAdjustment.invoice_id == inv.id).delete(synchronize_session=False)
        db.query(InvoiceLine).filter(InvoiceLine.invoice_id == inv.id).delete(synchronize_session=False)
        db.delete(inv)

    log_audit_event(
        db,
        user_id=current_user.id,
        action="JOB_DELETED",
        entity_type="service_job",
        entity_id=job.id,
        old_values={"status": job.status.value, "workshop_id": job.workshop_id},
    )
    db.delete(job)
    db.commit()
    return {"message": f"Service job #{job_id} deleted."}


@router.patch("/feedback/{feedback_id}/review", response_model=ServiceFeedbackResponse)
def review_feedback_dispute(
    feedback_id: int,
    data: ServiceFeedbackReview,
    current_user: User = Depends(require_roles(UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    fb = db.query(ServiceFeedback).filter(ServiceFeedback.id == feedback_id).first()
    if not fb:
        raise HTTPException(status_code=404, detail="Feedback record not found.")
    verify_workshop_access(db, current_user, fb.workshop_id)

    fb.dispute_status = data.dispute_status
    fb.manager_resolution_note = data.manager_resolution_note.strip()
    fb.reviewed_by = current_user.id

    log_audit_event(
        db,
        user_id=current_user.id,
        action="DISPUTE_REVIEWED",
        entity_type="service_feedback",
        entity_id=fb.id,
        new_values={"dispute_status": data.dispute_status},
    )
    db.commit()
    db.refresh(fb)
    cust = db.query(User).filter(User.id == fb.customer_id).first()
    return ServiceFeedbackResponse(
        id=fb.id,
        job_id=fb.job_id,
        workshop_id=fb.workshop_id,
        customer_id=fb.customer_id,
        customer_name=cust.full_name if cust else None,
        rating=fb.rating,
        comment=fb.comment,
        has_dispute=fb.has_dispute,
        disputed_item=fb.disputed_item,
        dispute_status=fb.dispute_status,
        manager_resolution_note=fb.manager_resolution_note,
        reviewed_by=fb.reviewed_by,
        created_at=fb.created_at,
    )


@router.delete("/{job_id}", status_code=status.HTTP_200_OK)
def delete_service_job(
    job_id: int,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    from app.models.inventory import StockMovement
    from app.models.invoice import Invoice, InvoiceLine, InvoiceAdjustment

    job = db.query(ServiceJob).filter(ServiceJob.id == job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Service job not found.")
    verify_workshop_access(db, current_user, job.workshop_id)

    task_ids = [t.id for t in job.tasks]
    if task_ids:
        db.query(StockMovement).filter(StockMovement.job_task_id.in_(task_ids)).update(
            {StockMovement.job_task_id: None}, synchronize_session=False
        )

    db.query(ServiceFeedback).filter(ServiceFeedback.job_id == job.id).delete(synchronize_session=False)

    inv = db.query(Invoice).filter(Invoice.job_id == job.id).first()
    if inv:
        db.query(InvoiceAdjustment).filter(InvoiceAdjustment.invoice_id == inv.id).delete(synchronize_session=False)
        db.query(InvoiceLine).filter(InvoiceLine.invoice_id == inv.id).delete(synchronize_session=False)
        db.delete(inv)

    log_audit_event(
        db,
        user_id=current_user.id,
        action="JOB_DELETED",
        entity_type="service_job",
        entity_id=job.id,
        old_values={"status": job.status.value, "workshop_id": job.workshop_id},
    )
    db.delete(job)
    db.commit()
    return {"message": f"Service job #{job_id} deleted."}
