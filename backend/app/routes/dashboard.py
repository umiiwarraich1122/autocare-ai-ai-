from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.workshop import Workshop
from app.models.vehicle import Vehicle
from app.models.appointment import Appointment, AppointmentStatus
from app.models.service_job import ServiceJob, JobStatus
from app.models.inventory import InventoryItem
from app.models.procurement import ProcurementOrder, ProcurementStatus
from app.models.invoice import Invoice, InvoiceStatus
from app.models.audit_log import AuditLog
from app.schemas.dashboard import DashboardOverview, BranchSummaryItem
from app.core.dependencies import (
    get_current_user,
    require_roles,
    get_accessible_workshop_ids,
    verify_workshop_access,
)


router = APIRouter(prefix="/dashboard", tags=["Dashboard & Analytics"])


@router.get("/overview", response_model=DashboardOverview)
def get_dashboard_overview(
    workshop_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == UserRole.CUSTOMER:
        my_vehicles = db.query(Vehicle).filter(Vehicle.customer_id == current_user.id).all()
        vids = [v.id for v in my_vehicles]
        appts = (
            db.query(Appointment)
            .filter(Appointment.customer_id == current_user.id)
            .order_by(Appointment.created_at.desc())
            .all()
        )
        jobs = (
            db.query(ServiceJob)
            .filter(ServiceJob.vehicle_id.in_(vids))
            .order_by(ServiceJob.created_at.desc())
            .all()
            if vids
            else []
        )
        invs = (
            db.query(Invoice)
            .filter(Invoice.customer_id == current_user.id, Invoice.status == InvoiceStatus.FINALIZED)
            .all()
        )
        total_billed = sum((i.total_amount for i in invs), Decimal("0.00"))
        return DashboardOverview(
            role=current_user.role.value,
            total_vehicles=len(my_vehicles),
            total_appointments=len(appts),
            pending_appointments=sum(1 for a in appts if a.status == AppointmentStatus.REQUESTED),
            active_jobs=sum(1 for j in jobs if j.status not in (JobStatus.COMPLETED, JobStatus.RELEASED)),
            completed_jobs=sum(1 for j in jobs if j.status in (JobStatus.COMPLETED, JobStatus.RELEASED)),
            total_invoiced_revenue=total_billed,
            recent_jobs=[
                {
                    "id": j.id,
                    "status": j.status.value,
                    "vehicle_id": j.vehicle_id,
                    "created_at": j.created_at,
                }
                for j in jobs[:5]
            ],
            recent_appointments=[
                {
                    "id": a.id,
                    "status": a.status.value,
                    "preferred_date": str(a.preferred_date),
                    "service_description": a.service_description,
                }
                for a in appts[:5]
            ],
        )

    accessible_ids = get_accessible_workshop_ids(db, current_user)
    if workshop_id is not None:
        verify_workshop_access(db, current_user, workshop_id)
        scoped_ids = [workshop_id]
    else:
        scoped_ids = accessible_ids

    if not scoped_ids:
        return DashboardOverview(role=current_user.role.value)

    branches = db.query(Workshop).filter(Workshop.id.in_(scoped_ids)).order_by(Workshop.id.asc()).all()
    branch_summaries = []

    total_jobs_active = 0
    total_jobs_completed = 0
    total_ready_billing = 0
    total_low_stock = 0
    grand_revenue = Decimal("0.00")
    grand_spend = Decimal("0.00")

    for b in branches:
        b_jobs = db.query(ServiceJob).filter(ServiceJob.workshop_id == b.id).all()
        b_active = sum(1 for j in b_jobs if j.status not in (JobStatus.COMPLETED, JobStatus.RELEASED))
        b_completed = sum(1 for j in b_jobs if j.status in (JobStatus.COMPLETED, JobStatus.RELEASED))
        b_ready = sum(1 for j in b_jobs if j.status == JobStatus.READY_FOR_BILLING)

        b_rev = (
            db.query(func.coalesce(func.sum(Invoice.total_amount), 0))
            .filter(Invoice.workshop_id == b.id, Invoice.status == InvoiceStatus.FINALIZED)
            .scalar()
        ) or Decimal("0.00")

        b_spend = (
            db.query(func.coalesce(func.sum(ProcurementOrder.total_amount), 0))
            .filter(
                ProcurementOrder.workshop_id == b.id,
                ProcurementOrder.status == ProcurementStatus.RECEIVED,
            )
            .scalar()
        ) or Decimal("0.00")

        b_items = (
            db.query(InventoryItem)
            .filter(InventoryItem.workshop_id == b.id, InventoryItem.is_active == True)
            .all()
        )
        b_low = sum(1 for it in b_items if (it.quantity_on_hand - it.reserved_quantity) <= it.reorder_threshold)

        b_staff = (
            db.query(User)
            .filter(
                User.workshop_id == b.id,
                User.role.in_([UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF]),
                User.is_active == True,
            )
            .count()
        )

        total_jobs_active += b_active
        total_jobs_completed += b_completed
        total_ready_billing += b_ready
        total_low_stock += b_low
        grand_revenue += Decimal(b_rev)
        grand_spend += Decimal(b_spend)

        branch_summaries.append(
            BranchSummaryItem(
                workshop_id=b.id,
                workshop_name=b.name,
                city=b.city,
                is_active=b.is_active,
                total_jobs=len(b_jobs),
                completed_jobs=b_completed,
                active_jobs=b_active,
                invoiced_revenue=Decimal(b_rev),
                procurement_spend=Decimal(b_spend),
                provisional_operational_balance=Decimal(b_rev) - Decimal(b_spend),
                low_stock_count=b_low,
                staff_count=b_staff,
            )
        )

    appts_all = db.query(Appointment).filter(Appointment.workshop_id.in_(scoped_ids)).all()
    recent_jobs = (
        db.query(ServiceJob)
        .filter(ServiceJob.workshop_id.in_(scoped_ids))
        .order_by(ServiceJob.created_at.desc())
        .limit(8)
        .all()
    )
    recent_appts = (
        db.query(Appointment)
        .filter(Appointment.workshop_id.in_(scoped_ids))
        .order_by(Appointment.created_at.desc())
        .limit(8)
        .all()
    )

    # Distinct vehicles and customers served in scoped branches
    job_vids = {j.vehicle_id for j in db.query(ServiceJob).filter(ServiceJob.workshop_id.in_(scoped_ids)).all()}
    appt_vids = {a.vehicle_id for a in appts_all}
    all_vids = job_vids | appt_vids
    cust_count = db.query(User).filter(User.role == UserRole.CUSTOMER).count()

    recent_jobs_out = []
    for j in recent_jobs:
        v = db.query(Vehicle).filter(Vehicle.id == j.vehicle_id).first()
        c = db.query(User).filter(User.id == v.customer_id).first() if v else None
        w = db.query(Workshop).filter(Workshop.id == j.workshop_id).first()
        recent_jobs_out.append(
            {
                "id": j.id,
                "customer": c.full_name if c else "Walk-in",
                "vehicle": f"{v.make} {v.model} ({v.registration_number})" if v else f"Vehicle #{j.vehicle_id}",
                "branch": w.name if w else f"Branch #{j.workshop_id}",
                "service": j.symptoms or "General Service",
                "status": j.status.value,
                "created_at": j.created_at.isoformat() if j.created_at else None,
            }
        )

    recent_appts_out = []
    for a in recent_appts:
        v = db.query(Vehicle).filter(Vehicle.id == a.vehicle_id).first()
        c = db.query(User).filter(User.id == a.customer_id).first()
        recent_appts_out.append(
            {
                "id": a.id,
                "customer": c.full_name if c else "Customer",
                "vehicle": f"{v.make} {v.model} ({v.registration_number})" if v else f"Vehicle #{a.vehicle_id}",
                "preferred_date": str(a.preferred_date),
                "status": a.status.value,
                "service_description": a.service_description,
            }
        )

    return DashboardOverview(
        role=current_user.role.value,
        total_workshops=len(branches),
        total_customers=cust_count,
        total_vehicles=len(all_vids) if all_vids else db.query(Vehicle).count(),
        total_appointments=len(appts_all),
        pending_appointments=sum(1 for a in appts_all if a.status == AppointmentStatus.REQUESTED),
        active_jobs=total_jobs_active,
        completed_jobs=total_jobs_completed,
        ready_for_billing_jobs=total_ready_billing,
        low_stock_alerts=total_low_stock,
        total_invoiced_revenue=grand_revenue,
        total_procurement_spend=grand_spend,
        provisional_operational_balance=grand_revenue - grand_spend,
        branch_comparison=branch_summaries,
        recent_jobs=recent_jobs_out,
        recent_appointments=recent_appts_out,
    )


@router.get("/audit-logs")
def list_audit_logs(
    limit: int = 50,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(min(limit, 200)).all()
    result = []
    for log in logs:
        actor = db.query(User).filter(User.id == log.user_id).first() if log.user_id else None
        result.append(
            {
                "id": log.id,
                "user_id": log.user_id,
                "actor_name": actor.full_name if actor else "System",
                "actor_role": actor.role.value if actor else None,
                "action": log.action,
                "entity_type": log.entity_type,
                "entity_id": log.entity_id,
                "old_values": log.old_values,
                "new_values": log.new_values,
                "created_at": log.created_at.isoformat() if log.created_at else None,
            }
        )
    return result
