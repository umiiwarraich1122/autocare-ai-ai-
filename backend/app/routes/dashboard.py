import csv
import io
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse, JSONResponse
from sqlalchemy.orm import Session, selectinload
from sqlalchemy import func

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.workshop import Workshop
from app.models.vehicle import Vehicle
from app.models.appointment import Appointment, AppointmentStatus
from app.models.service_job import ServiceJob, JobTask, JobStatus, TaskStatus
from app.models.inventory import InventoryItem, StockMovement, MovementType
from app.models.procurement import ProcurementOrder, ProcurementStatus
from app.models.invoice import Invoice, InvoiceStatus
from app.models.audit_log import AuditLog
from app.schemas.dashboard import (
    AssistantQueryRequest,
    AssistantQueryResponse,
    BranchAnalyticsDetail,
    BranchSummaryItem,
    DashboardOverview,
    ForecastHistoryPoint,
    OwnerAnalyticsResponse,
    SalesForecastSummary,
    StockSignalItem,
)
from app.core.dependencies import (
    get_current_user,
    require_roles,
    get_accessible_workshop_ids,
    verify_workshop_access,
)
from app.core.audit import log_audit_event


router = APIRouter(prefix="/dashboard", tags=["Dashboard & Analytics"])


def _fmt_vehicle(v: Optional[Vehicle], fallback_id: int) -> str:
    if not v:
        return f"Vehicle #{fallback_id}"
    base = f"{v.make} {v.model}".strip()
    if v.registration_number and not v.registration_number.startswith("CAR-"):
        return f"{base} ({v.registration_number})"
    return base


def _period_window(period: str) -> tuple[Optional[datetime], str]:
    now = datetime.now(timezone.utc)
    p = (period or "monthly").lower()
    if p == "daily":
        return now - timedelta(days=1), "Last 24 Hours (Daily)"
    if p == "weekly":
        return now - timedelta(days=7), "Last 7 Days (Weekly)"
    if p == "monthly":
        return now - timedelta(days=30), "Last 30 Days (Monthly)"
    return None, "All-Time History"


def _matches_service_category(job: ServiceJob, category: str) -> bool:
    cat = (category or "all").lower()
    if cat == "all":
        return True
    text = " ".join(
        [job.symptoms or "", job.notes or ""] + [t.description or "" for t in job.tasks]
    ).lower()
    keywords = {
        "maintenance": ["oil", "filter", "periodic", "tune", "service", "alignment"],
        "brakes": ["brake", "pad", "rotor", "suspension", "arm", "bush", "wheel"],
        "engine": ["engine", "knock", "ac", "cooling", "spark", "battery", "gear"],
        "inspection": ["inspect", "check", "diagnostic", "gate", "scan"],
    }
    return any(kw in text for kw in keywords.get(cat, []))


@router.get("/overview", response_model=DashboardOverview)
def get_dashboard_overview(
    workshop_id: Optional[int] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.role == UserRole.CUSTOMER:
        my_vehicles = db.query(Vehicle).filter(Vehicle.customer_id == current_user.id).all()
        v_map = {v.id: v for v in my_vehicles}
        vids = [v.id for v in my_vehicles]
        appts = (
            db.query(Appointment)
            .filter(Appointment.customer_id == current_user.id)
            .order_by(Appointment.created_at.desc())
            .all()
        )
        jobs = (
            db.query(ServiceJob)
            .options(selectinload(ServiceJob.tasks))
            .filter(ServiceJob.vehicle_id.in_(vids))
            .order_by(ServiceJob.created_at.desc())
            .all()
            if vids
            else []
        )
        jids = [j.id for j in jobs[:5]]
        tids = [t.id for j in jobs[:5] for t in j.tasks]
        parts_by_job: dict = {}
        if tids:
            task_to_job = {t.id: j.id for j in jobs[:5] for t in j.tasks}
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
                            "name": p.name,
                            "quantity": m.quantity,
                            "unit_price": str(p.selling_price),
                            "total_price": str(m.quantity * p.selling_price),
                        })
        inv_by_job = {
            i.job_id: i for i in db.query(Invoice).filter(Invoice.job_id.in_(jids)).all()
        } if jids else {}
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
                    "vehicle": _fmt_vehicle(v_map.get(j.vehicle_id), j.vehicle_id),
                    "service": j.symptoms or "General Service",
                    "created_at": j.created_at,
                    "invoice_id": inv_by_job[j.id].id if j.id in inv_by_job else None,
                    "invoice_total": str(inv_by_job[j.id].total_amount) if j.id in inv_by_job else None,
                    "parts_used": parts_by_job.get(j.id, []),
                    "pending_additional_tasks": [
                        {
                            "id": t.id,
                            "description": t.description,
                            "estimated_cost": str(t.estimated_cost or 0),
                        }
                        for t in j.tasks
                        if t.is_additional and t.customer_approved is None and t.status != TaskStatus.CANCELLED
                    ],
                    "tasks": [
                        {
                            "id": t.id,
                            "description": t.description,
                            "status": t.status.value,
                            "is_additional": t.is_additional,
                            "customer_approved": t.customer_approved,
                        }
                        for t in sorted(j.tasks, key=lambda x: (x.priority, x.id))
                        if t.status != TaskStatus.CANCELLED and t.customer_approved is not False
                    ],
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

    jobs_query = db.query(ServiceJob).options(selectinload(ServiceJob.tasks)).filter(ServiceJob.workshop_id.in_(scoped_ids))
    if current_user.role in (UserRole.EMPLOYEE, UserRole.STAFF):
        relevant_job_ids = db.query(JobTask.job_id).filter(
            (JobTask.mechanic_id == current_user.id) | (JobTask.mechanic_id == None)
        )
        jobs_query = jobs_query.filter(ServiceJob.id.in_(relevant_job_ids))
    all_scoped_jobs = jobs_query.all()
    all_scoped_invs = (
        db.query(Invoice)
        .filter(Invoice.workshop_id.in_(scoped_ids), Invoice.status == InvoiceStatus.FINALIZED)
        .all()
    )
    all_scoped_pos = (
        db.query(ProcurementOrder)
        .filter(ProcurementOrder.workshop_id.in_(scoped_ids), ProcurementOrder.status == ProcurementStatus.RECEIVED)
        .all()
    )
    all_scoped_items = (
        db.query(InventoryItem)
        .filter(InventoryItem.workshop_id.in_(scoped_ids), InventoryItem.is_active == True)
        .all()
    )
    all_scoped_staff = (
        db.query(User)
        .filter(
            User.workshop_id.in_(scoped_ids),
            User.role.in_([UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF]),
            User.is_active == True,
        )
        .all()
    )

    total_jobs_active = 0
    total_jobs_completed = 0
    total_ready_billing = 0
    total_low_stock = 0
    grand_revenue = Decimal("0.00")
    grand_spend = Decimal("0.00")

    for b in branches:
        b_jobs = [j for j in all_scoped_jobs if j.workshop_id == b.id]
        b_active = sum(1 for j in b_jobs if j.status not in (JobStatus.COMPLETED, JobStatus.RELEASED))
        b_completed = sum(1 for j in b_jobs if j.status in (JobStatus.COMPLETED, JobStatus.RELEASED))
        b_ready = sum(1 for j in b_jobs if j.status == JobStatus.READY_FOR_BILLING)

        b_rev = sum((Decimal(i.total_amount) for i in all_scoped_invs if i.workshop_id == b.id), Decimal("0.00"))
        b_spend = sum((Decimal(o.total_amount) for o in all_scoped_pos if o.workshop_id == b.id), Decimal("0.00"))
        b_items = [it for it in all_scoped_items if it.workshop_id == b.id]
        b_low = sum(1 for it in b_items if (it.quantity_on_hand - it.reserved_quantity) <= it.reorder_threshold)
        b_staff = sum(1 for u in all_scoped_staff if u.workshop_id == b.id)

        total_jobs_active += b_active
        total_jobs_completed += b_completed
        total_ready_billing += b_ready
        total_low_stock += b_low
        grand_revenue += b_rev
        grand_spend += b_spend

        branch_summaries.append(
            BranchSummaryItem(
                workshop_id=b.id,
                workshop_name=b.name,
                city=b.city,
                is_active=b.is_active,
                total_jobs=len(b_jobs),
                completed_jobs=b_completed,
                active_jobs=b_active,
                invoiced_revenue=b_rev,
                procurement_spend=b_spend,
                provisional_operational_balance=b_rev - b_spend,
                low_stock_count=b_low,
                staff_count=b_staff,
            )
        )

    appts_all = (
        db.query(Appointment)
        .filter(Appointment.workshop_id.in_(scoped_ids))
        .order_by(Appointment.created_at.desc())
        .all()
    )
    recent_jobs = sorted(all_scoped_jobs, key=lambda j: j.created_at, reverse=True)[:8]
    recent_appts = appts_all[:8]

    job_vids = {j.vehicle_id for j in all_scoped_jobs}
    appt_vids = {a.vehicle_id for a in appts_all}
    all_vids = job_vids | appt_vids
    cust_count = db.query(User).filter(User.role == UserRole.CUSTOMER).count()

    vids_batch = {j.vehicle_id for j in recent_jobs} | {a.vehicle_id for a in recent_appts}
    v_batch = {v.id: v for v in db.query(Vehicle).filter(Vehicle.id.in_(vids_batch)).all()} if vids_batch else {}
    cids_batch = {v.customer_id for v in v_batch.values()} | {a.customer_id for a in recent_appts}
    c_batch = {u.id: u for u in db.query(User).filter(User.id.in_(cids_batch)).all()} if cids_batch else {}
    w_batch = {b.id: b for b in branches}

    recent_jobs_out = []
    for j in recent_jobs:
        v = v_batch.get(j.vehicle_id)
        c = c_batch.get(v.customer_id) if v else None
        w = w_batch.get(j.workshop_id)
        recent_jobs_out.append(
            {
                "id": j.id,
                "customer": c.full_name if c else "Walk-in",
                "vehicle": _fmt_vehicle(v, j.vehicle_id),
                "branch": w.name if w else f"Branch #{j.workshop_id}",
                "service": j.symptoms or "General Service",
                "status": j.status.value,
                "created_at": j.created_at.isoformat() if j.created_at else None,
            }
        )

    recent_appts_out = []
    for a in recent_appts:
        v = v_batch.get(a.vehicle_id)
        c = c_batch.get(a.customer_id)
        recent_appts_out.append(
            {
                "id": a.id,
                "customer": c.full_name if c else "Customer",
                "vehicle": _fmt_vehicle(v, a.vehicle_id),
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


def _compute_owner_analytics(
    db: Session,
    current_user: User,
    period: str,
    workshop_id: Optional[int],
    service_category: str = "all",
) -> OwnerAnalyticsResponse:
    accessible_ids = get_accessible_workshop_ids(db, current_user)
    if workshop_id is not None:
        verify_workshop_access(db, current_user, workshop_id)
        scoped_ids = [workshop_id]
    else:
        scoped_ids = accessible_ids

    start_dt, period_label = _period_window(period)
    today = date.today()
    f_start = today + timedelta(days=1)
    f_end = today + timedelta(days=14)

    if not scoped_ids:
        return OwnerAnalyticsResponse(
            period=period,
            period_label=period_label,
            service_category=service_category,
            total_branches=0,
            active_branches=0,
            total_staff=0,
            vehicles_received=0,
            jobs_opened=0,
            jobs_completed=0,
            vehicles_released=0,
            new_customers=0,
            returning_customers=0,
            repeat_vehicles=0,
            repeat_customers=0,
            invoiced_sales=Decimal("0.00"),
            discounts_given=Decimal("0.00"),
            cancellations=0,
            procurement_spend=Decimal("0.00"),
            provisional_operational_balance=Decimal("0.00"),
            balance_disclaimer="Provisional operational balance (Invoiced Sales minus Stock Purchases), not audited net profit.",
            branches=[],
            sales_forecast=SalesForecastSummary(
                forecast_start_date=str(f_start),
                forecast_end_date=str(f_end),
                recent_period_sales=Decimal("0.00"),
                projected_next_period_sales=Decimal("0.00"),
                baseline_method="Moving-Average vs. Naive Baseline",
                is_low_data=True,
                warning="No active branches found.",
            ),
            stock_signals=[],
        )

    branches = db.query(Workshop).filter(Workshop.id.in_(scoped_ids)).order_by(Workshop.id.asc()).all()
    branch_details: list[BranchAnalyticsDetail] = []

    total_staff = 0
    agg_vehicles: set[int] = set()
    agg_opened = 0
    agg_completed = 0
    agg_released = 0
    agg_sales = Decimal("0.00")
    agg_discounts = Decimal("0.00")
    agg_cancellations = 0
    agg_spend = Decimal("0.00")

    for b in branches:
        staff_cnt = (
            db.query(User)
            .filter(
                User.workshop_id == b.id,
                User.role.in_([UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF]),
                User.is_active == True,
            )
            .count()
        )
        total_staff += staff_cnt

        jobs_q = db.query(ServiceJob).filter(ServiceJob.workshop_id == b.id)
        if start_dt:
            jobs_q = jobs_q.filter(ServiceJob.created_at >= start_dt)
        b_jobs = [j for j in jobs_q.all() if _matches_service_category(j, service_category)]
        matched_job_ids = {j.id for j in b_jobs}

        b_vids = {j.vehicle_id for j in b_jobs}
        agg_vehicles |= b_vids
        b_opened = len(b_jobs)
        b_completed = sum(1 for j in b_jobs if j.status in (JobStatus.COMPLETED, JobStatus.RELEASED))
        b_released = sum(1 for j in b_jobs if j.status == JobStatus.RELEASED or j.check_out_time is not None)

        inv_q = db.query(Invoice).filter(
            Invoice.workshop_id == b.id,
            Invoice.status == InvoiceStatus.FINALIZED,
        )
        if start_dt:
            inv_q = inv_q.filter(Invoice.created_at >= start_dt)
        b_invs = inv_q.all()
        if service_category != "all":
            b_invs = [i for i in b_invs if i.job_id in matched_job_ids]

        b_sales = sum((Decimal(i.total_amount) for i in b_invs), Decimal("0.00"))
        b_disc = sum((Decimal(i.discount_amount) for i in b_invs), Decimal("0.00"))

        po_q = db.query(ProcurementOrder).filter(
            ProcurementOrder.workshop_id == b.id,
            ProcurementOrder.status == ProcurementStatus.RECEIVED,
        )
        if start_dt:
            po_q = po_q.filter(ProcurementOrder.created_at >= start_dt)
        b_spend = sum((Decimal(o.total_amount) for o in po_q.all()), Decimal("0.00"))

        appt_cancel_q = db.query(Appointment).filter(
            Appointment.workshop_id == b.id,
            Appointment.status.in_([AppointmentStatus.CANCELLED, AppointmentStatus.REJECTED]),
        )
        if start_dt:
            appt_cancel_q = appt_cancel_q.filter(Appointment.created_at >= start_dt)
        b_cancels = appt_cancel_q.count()

        b_items = (
            db.query(InventoryItem)
            .filter(InventoryItem.workshop_id == b.id, InventoryItem.is_active == True)
            .all()
        )
        b_low = sum(1 for it in b_items if (it.quantity_on_hand - it.reserved_quantity) <= it.reorder_threshold)

        agg_opened += b_opened
        agg_completed += b_completed
        agg_released += b_released
        agg_sales += b_sales
        agg_discounts += b_disc
        agg_cancellations += b_cancels
        agg_spend += b_spend

        branch_details.append(
            BranchAnalyticsDetail(
                workshop_id=b.id,
                workshop_name=b.name,
                city=b.city,
                is_active=b.is_active,
                staff_count=staff_cnt,
                vehicles_received=len(b_vids),
                jobs_opened=b_opened,
                jobs_completed=b_completed,
                vehicles_released=b_released,
                cancellations=b_cancels,
                invoiced_sales=b_sales,
                discounts_given=b_disc,
                procurement_spend=b_spend,
                provisional_operational_balance=b_sales - b_spend,
                low_stock_count=b_low,
                is_low_data=len(b_invs) < 3,
            )
        )

    # Customer growth & repeat metrics across scoped branches
    all_scoped_jobs = db.query(ServiceJob).filter(ServiceJob.workshop_id.in_(scoped_ids)).all()
    vehicle_visit_counts: dict[int, int] = {}
    customer_visit_counts: dict[int, int] = {}
    customer_first_visit: dict[int, datetime] = {}

    vehicle_map = {
        v.id: v.customer_id
        for v in db.query(Vehicle).filter(Vehicle.id.in_({j.vehicle_id for j in all_scoped_jobs} or {-1})).all()
    }

    for j in all_scoped_jobs:
        vehicle_visit_counts[j.vehicle_id] = vehicle_visit_counts.get(j.vehicle_id, 0) + 1
        cid = vehicle_map.get(j.vehicle_id)
        if cid:
            customer_visit_counts[cid] = customer_visit_counts.get(cid, 0) + 1
            if j.created_at and (cid not in customer_first_visit or j.created_at < customer_first_visit[cid]):
                customer_first_visit[cid] = j.created_at

    repeat_vehicles = sum(1 for cnt in vehicle_visit_counts.values() if cnt > 1)
    repeat_customers = sum(1 for cnt in customer_visit_counts.values() if cnt > 1)

    new_customers = 0
    returning_customers = 0
    for cid, cnt in customer_visit_counts.items():
        first_dt = customer_first_visit.get(cid)
        if first_dt and first_dt.tzinfo is None:
            first_dt = first_dt.replace(tzinfo=timezone.utc)
        if cnt > 1 or (start_dt and first_dt and first_dt < start_dt):
            returning_customers += 1
        else:
            new_customers += 1

    # Chronological Sales Forecast Baseline vs. Naive Baseline (Proposal Sec 6.1 & 7.4)
    all_finalized = (
        db.query(Invoice)
        .filter(Invoice.workshop_id.in_(scoped_ids), Invoice.status == InvoiceStatus.FINALIZED)
        .order_by(Invoice.created_at.asc())
        .all()
    )
    is_low_data = len(all_finalized) < 5
    history_points = [
        ForecastHistoryPoint(
            label=inv.created_at.strftime("%b %d") if inv.created_at else inv.invoice_number[-6:],
            sales=Decimal(inv.total_amount),
        )
        for inv in all_finalized[-7:]
    ]

    val_mae = None
    naive_mae = None
    smape_pct = None
    naive_proj = Decimal("0.00")
    projected_14d = Decimal("0.00")

    if all_finalized:
        vals = [float(i.total_amount) for i in all_finalized]
        window = vals[-5:]
        avg_ticket = sum(window) / len(window)
        projected_14d = Decimal(str(round(avg_ticket * max(1, len(window)), 2)))
        naive_proj = Decimal(str(round(vals[-1] * max(1, len(window)), 2)))

        if len(vals) >= 3:
            # Chronological hold-out on last ticket
            train, actual = vals[:-1], vals[-1]
            pred_ma = sum(train[-3:]) / len(train[-3:])
            pred_naive = train[-1]
            val_mae = Decimal(str(round(abs(actual - pred_ma), 2)))
            naive_mae = Decimal(str(round(abs(actual - pred_naive), 2)))
            denom = abs(actual) + abs(pred_ma)
            if denom > 0:
                smape_pct = round(200.0 * abs(actual - pred_ma) / denom, 1)

    forecast = SalesForecastSummary(
        horizon_days=14,
        forecast_start_date=str(f_start),
        forecast_end_date=str(f_end),
        recent_period_sales=agg_sales,
        projected_next_period_sales=projected_14d,
        naive_baseline_sales=naive_proj,
        baseline_method="3-Point Moving-Average vs. Seasonal-Naive Baseline (Chronological Split)",
        validation_mae=val_mae,
        naive_validation_mae=naive_mae,
        validation_smape_pct=smape_pct,
        history_points=history_points,
        is_low_data=is_low_data,
        warning=(
            "Low-data warning: Fewer than 5 finalized invoices available. MAPE omitted due to zero/low-volume instability; showing baseline advisory guidance only."
            if is_low_data
            else "Advisory baseline only (sMAPE/MAE evaluated chronologically). Forecasts cannot auto-approve purchases."
        ),
    )

    # Stock run-out signals with lead-time & uncertainty band
    inv_items = (
        db.query(InventoryItem)
        .filter(InventoryItem.workshop_id.in_(scoped_ids), InventoryItem.is_active == True)
        .order_by(InventoryItem.quantity_on_hand.asc())
        .all()
    )
    branch_name_map = {b.id: b.name for b in branches}
    signals: list[StockSignalItem] = []
    thirty_days_ago = datetime.now(timezone.utc) - timedelta(days=30)

    for it in inv_items[:15]:
        consumed_total = (
            db.query(func.coalesce(func.sum(StockMovement.quantity), 0))
            .filter(
                StockMovement.item_id == it.id,
                StockMovement.movement_type == MovementType.CONSUMPTION,
                StockMovement.created_at >= thirty_days_ago,
            )
            .scalar()
        ) or 0
        available = max(0, it.quantity_on_hand - it.reserved_quantity)
        if consumed_total > 0:
            avg_daily = round(float(consumed_total) / 30.0, 2)
            days_left = int(available / avg_daily) if avg_daily > 0 else None
            days_min = max(0, int(days_left * 0.8)) if days_left is not None else None
            days_max = int(days_left * 1.2) + 1 if days_left is not None else None
            rec = (
                f"Reorder advised (est. {days_min}-{days_max}d remaining; 5d supplier lead time)."
                if (days_left is not None and days_left <= 10) or available <= it.reorder_threshold
                else f"Healthy stock (~{days_min}-{days_max}d supply at recent usage)."
            )
            signals.append(
                StockSignalItem(
                    item_id=it.id,
                    item_name=it.name,
                    workshop_name=branch_name_map.get(it.workshop_id, f"Branch #{it.workshop_id}"),
                    quantity_on_hand=it.quantity_on_hand,
                    reorder_threshold=it.reorder_threshold,
                    avg_daily_usage=avg_daily,
                    estimated_days_remaining=days_left,
                    estimated_days_min=days_min,
                    estimated_days_max=days_max,
                    evidence_status="sufficient",
                    recommendation=rec,
                )
            )
        else:
            rec = (
                "Below threshold — manual reorder review advised (zero 30d consumption history)."
                if available <= it.reorder_threshold
                else "Insufficient consumption evidence for run-out estimate (0 units consumed in 30d)."
            )
            signals.append(
                StockSignalItem(
                    item_id=it.id,
                    item_name=it.name,
                    workshop_name=branch_name_map.get(it.workshop_id, f"Branch #{it.workshop_id}"),
                    quantity_on_hand=it.quantity_on_hand,
                    reorder_threshold=it.reorder_threshold,
                    avg_daily_usage=None,
                    estimated_days_remaining=None,
                    estimated_days_min=None,
                    estimated_days_max=None,
                    evidence_status="insufficient_evidence",
                    recommendation=rec,
                )
            )

    return OwnerAnalyticsResponse(
        period=period,
        period_label=period_label,
        service_category=service_category,
        total_branches=len(branches),
        active_branches=sum(1 for b in branches if b.is_active),
        total_staff=total_staff,
        vehicles_received=len(agg_vehicles),
        jobs_opened=agg_opened,
        jobs_completed=agg_completed,
        vehicles_released=agg_released,
        new_customers=new_customers,
        returning_customers=returning_customers,
        repeat_vehicles=repeat_vehicles,
        repeat_customers=repeat_customers,
        invoiced_sales=agg_sales,
        discounts_given=agg_discounts,
        cancellations=agg_cancellations,
        procurement_spend=agg_spend,
        provisional_operational_balance=agg_sales - agg_spend,
        balance_disclaimer="Provisional operational balance = Invoiced Sales minus Received Stock Purchases (not audited net profit).",
        branches=branch_details,
        sales_forecast=forecast,
        stock_signals=signals,
    )


@router.get("/owner-analytics", response_model=OwnerAnalyticsResponse)
def get_owner_analytics(
    period: str = Query(default="monthly", pattern="^(daily|weekly|monthly|all)$"),
    workshop_id: Optional[int] = None,
    service_category: str = Query(default="all", pattern="^(all|maintenance|brakes|engine|inspection)$"),
    current_user: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
):
    return _compute_owner_analytics(db, current_user, period, workshop_id, service_category)


@router.post("/assistant", response_model=AssistantQueryResponse)
def bounded_analytics_assistant(
    payload: AssistantQueryRequest,
    current_user: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
):
    """
    Deterministic, permission-checked natural-language business assistant (Proposal Sec 6.1 & 7.4).
    Rejects unsupported queries rather than inventing unverified numbers.
    """
    q = payload.question.lower().strip()
    analytics = _compute_owner_analytics(db, current_user, "all", payload.workshop_id)
    suggestions = [
        "Which branch had the highest invoiced sales?",
        "Which branch had the lowest invoiced sales?",
        "Rank branches by provisional operational balance",
        "Show low-stock alerts across branches",
        "Show 14-day sales forecast",
        "Show cancellations and discounts",
        "How many repeat customers and vehicles do we have?",
    ]

    def _reply(supported: bool, intent: str, answer: str, metrics: Optional[dict] = None):
        log_audit_event(
            db,
            user_id=current_user.id,
            action="ASSISTANT_QUERY",
            entity_type="analytics_assistant",
            new_values={"intent": intent, "supported": supported},
        )
        db.commit()
        return AssistantQueryResponse(
            supported=supported,
            intent=intent,
            answer=answer,
            metrics=metrics,
            suggestions=suggestions,
        )

    if not analytics.branches:
        return _reply(
            True,
            "no_branches",
            "You currently have no workshop branches in your accessible scope.",
        )

    if ("lowest" in q or "least" in q or "minimum" in q) and ("sale" in q or "revenue" in q or "branch" in q):
        lowest = min(analytics.branches, key=lambda b: b.invoiced_sales)
        return _reply(
            True,
            "lowest_branch_sales",
            f"{lowest.workshop_name} currently has the lowest invoiced sales at PKR {lowest.invoiced_sales:,.0f} across {lowest.jobs_opened} job(s).",
            {"branch": lowest.workshop_name, "invoiced_sales": str(lowest.invoiced_sales)},
        )

    if ("highest" in q or "top" in q or "best" in q or "most" in q) and ("sale" in q or "revenue" in q or "branch" in q):
        best = max(analytics.branches, key=lambda b: b.invoiced_sales)
        return _reply(
            True,
            "highest_branch_sales",
            f"{best.workshop_name} leads in invoiced sales with PKR {best.invoiced_sales:,.0f} ({best.jobs_completed} completed jobs).",
            {"branch": best.workshop_name, "invoiced_sales": str(best.invoiced_sales)},
        )

    if "rank" in q:
        ranked = sorted(analytics.branches, key=lambda b: b.provisional_operational_balance, reverse=True)
        ranking_str = " > ".join(
            f"#{i + 1} {b.workshop_name} (PKR {b.provisional_operational_balance:,.0f})"
            for i, b in enumerate(ranked)
        )
        return _reply(
            True,
            "branch_ranking_balance",
            f"Branch ranking by Provisional Operational Balance: {ranking_str}.",
        )

    if "forecast" in q or "predict" in q or "projection" in q:
        sf = analytics.sales_forecast
        return _reply(
            True,
            "sales_forecast",
            f"14-day advisory projection ({sf.forecast_start_date} to {sf.forecast_end_date}): PKR {sf.projected_next_period_sales:,.0f} (Naive baseline: PKR {sf.naive_baseline_sales:,.0f}). {sf.warning or ''}",
            {"projected": str(sf.projected_next_period_sales), "low_data": sf.is_low_data},
        )

    if "cancel" in q or "discount" in q:
        return _reply(
            True,
            "cancellations_discounts",
            f"Recorded cancellations/rejections: {analytics.cancellations}. Total discounts applied on finalized invoices: PKR {analytics.discounts_given:,.0f}.",
            {"cancellations": analytics.cancellations, "discounts_given": str(analytics.discounts_given)},
        )

    if "low" in q and ("stock" in q or "inventory" in q or "part" in q or "alert" in q):
        low_items = [s for s in analytics.stock_signals if s.quantity_on_hand <= s.reorder_threshold]
        if not low_items:
            return _reply(
                True,
                "low_stock_check",
                "All active parts across your authorized branches are currently above their reorder thresholds.",
            )
        names = ", ".join(f"{s.item_name} ({s.workshop_name}: {s.quantity_on_hand} left)" for s in low_items[:5])
        return _reply(
            True,
            "low_stock_check",
            f"Found {len(low_items)} low-stock item(s): {names}.",
            {"low_stock_count": len(low_items)},
        )

    if "balance" in q or "profit" in q or "revenue" in q or "spend" in q or "purchase" in q:
        return _reply(
            True,
            "financial_summary",
            f"Across {analytics.total_branches} branch(es): Invoiced Sales = PKR {analytics.invoiced_sales:,.0f}, Stock Purchases = PKR {analytics.procurement_spend:,.0f}, Provisional Operational Balance = PKR {analytics.provisional_operational_balance:,.0f}. (Note: Provisional indicator only, not audited net profit.)",
            {
                "invoiced_sales": str(analytics.invoiced_sales),
                "procurement_spend": str(analytics.procurement_spend),
                "provisional_operational_balance": str(analytics.provisional_operational_balance),
            },
        )

    if "repeat" in q or "customer" in q or "vehicle" in q or "inflow" in q:
        return _reply(
            True,
            "customer_inflow",
            f"Total vehicles serviced: {analytics.vehicles_received} ({analytics.repeat_vehicles} repeat vehicles). Customers: {analytics.new_customers} new and {analytics.returning_customers} returning ({analytics.repeat_customers} repeat customers).",
            {
                "vehicles_received": analytics.vehicles_received,
                "new_customers": analytics.new_customers,
                "returning_customers": analytics.returning_customers,
            },
        )

    if "staff" in q or "mechanic" in q or "branch" in q or "compare" in q:
        summary = " | ".join(
            f"{b.workshop_name}: {b.staff_count} staff, {b.jobs_opened} jobs, PKR {b.invoiced_sales:,.0f} sales"
            for b in analytics.branches
        )
        return _reply(True, "branch_comparison", f"Branch summary: {summary}.")

    return _reply(
        False,
        "unsupported_query",
        "This query is outside the bounded analytics query set. To avoid inventing unverified numbers, please select one of the supported report queries below or inspect the Branch Comparison table.",
    )


@router.get("/export-summary")
def export_branch_summary_csv(
    period: str = Query(default="all", pattern="^(daily|weekly|monthly|all)$"),
    workshop_id: Optional[int] = None,
    service_category: str = Query(default="all", pattern="^(all|maintenance|brakes|engine|inspection)$"),
    current_user: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
):
    analytics = _compute_owner_analytics(db, current_user, period, workshop_id, service_category)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "Period",
        "Category",
        "Branch ID",
        "Branch Name",
        "City",
        "Active",
        "Staff Count",
        "Vehicles Received",
        "Jobs Opened",
        "Jobs Completed",
        "Vehicles Released",
        "Cancellations",
        "Invoiced Sales (PKR)",
        "Discounts (PKR)",
        "Stock Purchases (PKR)",
        "Provisional Operational Balance (PKR)",
        "Low Stock Alerts",
    ])
    for b in analytics.branches:
        writer.writerow([
            analytics.period_label,
            service_category,
            b.workshop_id,
            b.workshop_name,
            b.city or "",
            "Yes" if b.is_active else "No",
            b.staff_count,
            b.vehicles_received,
            b.jobs_opened,
            b.jobs_completed,
            b.vehicles_released,
            b.cancellations,
            f"{b.invoiced_sales:.2f}",
            f"{b.discounts_given:.2f}",
            f"{b.procurement_spend:.2f}",
            f"{b.provisional_operational_balance:.2f}",
            b.low_stock_count,
        ])

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="autocare-branch-summary-{period}.csv"'},
    )


@router.get("/backup-snapshot")
def export_owner_backup_snapshot(
    current_user: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
):
    """
    Sanitized JSON backup export of owner's branches, jobs, inventory, procurement & invoices
    for Proposal Sec 6.8 / 7.5 backup & restore verification (excludes secrets/passwords).
    """
    branch_ids = get_accessible_workshop_ids(db, current_user)
    branches = db.query(Workshop).filter(Workshop.id.in_(branch_ids or [-1])).all()
    jobs = db.query(ServiceJob).filter(ServiceJob.workshop_id.in_(branch_ids or [-1])).all()
    invoices = db.query(Invoice).filter(Invoice.workshop_id.in_(branch_ids or [-1])).all()
    inventory = db.query(InventoryItem).filter(InventoryItem.workshop_id.in_(branch_ids or [-1])).all()
    pos = db.query(ProcurementOrder).filter(ProcurementOrder.workshop_id.in_(branch_ids or [-1])).all()

    snapshot = {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "owner_id": current_user.id,
        "owner_email": current_user.email,
        "counts": {
            "branches": len(branches),
            "service_jobs": len(jobs),
            "invoices": len(invoices),
            "inventory_items": len(inventory),
            "procurement_orders": len(pos),
        },
        "branches": [{"id": b.id, "name": b.name, "city": b.city, "is_active": b.is_active} for b in branches],
        "service_jobs": [{"id": j.id, "workshop_id": j.workshop_id, "vehicle_id": j.vehicle_id, "status": j.status.value} for j in jobs],
        "invoices": [{"id": i.id, "invoice_number": i.invoice_number, "job_id": i.job_id, "workshop_id": i.workshop_id, "total_amount": str(i.total_amount), "status": i.status.value} for i in invoices],
        "inventory": [{"id": it.id, "workshop_id": it.workshop_id, "name": it.name, "quantity_on_hand": it.quantity_on_hand} for it in inventory],
    }

    log_audit_event(
        db,
        user_id=current_user.id,
        action="BACKUP_SNAPSHOT_EXPORTED",
        entity_type="system",
        new_values=snapshot["counts"],
    )
    db.commit()

    return JSONResponse(
        content=snapshot,
        headers={"Content-Disposition": 'attachment; filename="autocare-backup-snapshot.json"'},
    )


@router.get("/manager-queue")
def get_manager_operational_queue(
    workshop_id: Optional[int] = None,
    current_user: User = Depends(require_roles(UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    """
    Module 2 Daily Operational Dashboard Queue:
    Expected arrivals, checked-in vehicles, service age, jobs awaiting approval/billing,
    and assigned mechanic workload.
    """
    accessible = get_accessible_workshop_ids(db, current_user)
    if workshop_id is not None:
        verify_workshop_access(db, current_user, workshop_id)
        scoped_ids = [workshop_id]
    else:
        scoped_ids = accessible

    if not scoped_ids:
        return {
            "expected_arrivals": [],
            "active_queue": [],
            "mechanic_workload": [],
            "summary": {
                "expected_arrivals_count": 0,
                "occupied_slots": 0,
                "waiting_approval_count": 0,
                "ready_for_billing_count": 0,
            },
        }

    now = datetime.now(timezone.utc)

    # Expected arrivals = confirmed or requested appointments without an open job yet
    existing_appt_ids = {
        j.appointment_id
        for j in db.query(ServiceJob).filter(ServiceJob.workshop_id.in_(scoped_ids), ServiceJob.appointment_id != None).all()
    }
    appts = (
        db.query(Appointment)
        .filter(
            Appointment.workshop_id.in_(scoped_ids),
            Appointment.status.in_([AppointmentStatus.REQUESTED, AppointmentStatus.CONFIRMED, AppointmentStatus.RESCHEDULED]),
        )
        .order_by(Appointment.preferred_date.asc())
        .all()
    )
    expected_arrivals = []
    for a in appts:
        if a.id in existing_appt_ids:
            continue
        cust = db.query(User).filter(User.id == a.customer_id).first()
        veh = db.query(Vehicle).filter(Vehicle.id == a.vehicle_id).first()
        expected_arrivals.append({
            "appointment_id": a.id,
            "customer_name": cust.full_name if cust else "Customer",
            "vehicle_label": _fmt_vehicle(veh, a.vehicle_id),
            "preferred_date": str(a.preferred_date),
            "status": a.status.value,
            "service_description": a.service_description,
        })

    # Active workshop queue with service age
    active_jobs = (
        db.query(ServiceJob)
        .filter(
            ServiceJob.workshop_id.in_(scoped_ids),
            ServiceJob.status != JobStatus.RELEASED,
        )
        .order_by(ServiceJob.created_at.asc())
        .all()
    )
    active_queue = []
    for j in active_jobs:
        ref_time = j.check_in_time or j.created_at
        if ref_time and ref_time.tzinfo is None:
            ref_time = ref_time.replace(tzinfo=timezone.utc)
        age_mins = int((now - ref_time).total_seconds() // 60) if ref_time else 0
        age_label = f"{age_mins // 60}h {age_mins % 60}m" if age_mins >= 60 else f"{age_mins}m"
        veh = db.query(Vehicle).filter(Vehicle.id == j.vehicle_id).first()
        cust = db.query(User).filter(User.id == veh.customer_id).first() if veh else None
        active_queue.append({
            "job_id": j.id,
            "workshop_id": j.workshop_id,
            "customer_name": cust.full_name if cust else "Walk-in",
            "vehicle_label": _fmt_vehicle(veh, j.vehicle_id),
            "status": j.status.value,
            "service_age": age_label,
            "age_minutes": age_mins,
            "tasks_total": len(j.tasks),
            "tasks_completed": sum(1 for t in j.tasks if t.status == TaskStatus.COMPLETED),
            "pending_approvals": sum(1 for t in j.tasks if t.is_additional and t.customer_approved is None),
        })

    # Mechanic workload
    mechanics = (
        db.query(User)
        .filter(
            User.workshop_id.in_(scoped_ids),
            User.role.in_([UserRole.EMPLOYEE, UserRole.STAFF]),
            User.is_active == True,
        )
        .all()
    )
    mechanic_workload = []
    for m in mechanics:
        open_tasks = (
            db.query(JobTask)
            .filter(
                JobTask.mechanic_id == m.id,
                JobTask.status.in_([TaskStatus.PENDING, TaskStatus.IN_PROGRESS]),
            )
            .count()
        )
        done_tasks = (
            db.query(JobTask)
            .filter(JobTask.mechanic_id == m.id, JobTask.status == TaskStatus.COMPLETED)
            .count()
        )
        mechanic_workload.append({
            "mechanic_id": m.id,
            "mechanic_name": m.full_name,
            "workshop_id": m.workshop_id,
            "open_tasks": open_tasks,
            "completed_tasks": done_tasks,
        })

    return {
        "expected_arrivals": expected_arrivals,
        "active_queue": active_queue,
        "mechanic_workload": mechanic_workload,
        "summary": {
            "expected_arrivals_count": len(expected_arrivals),
            "occupied_slots": sum(1 for q in active_queue if q["status"] in ("checked_in", "in_progress", "waiting_approval")),
            "waiting_approval_count": sum(1 for q in active_queue if q["status"] == "waiting_approval"),
            "ready_for_billing_count": sum(1 for q in active_queue if q["status"] == "ready_for_billing"),
        },
    }


@router.get("/audit-logs")
def list_audit_logs(
    limit: int = 50,
    current_user: User = Depends(require_roles(UserRole.OWNER)),
    db: Session = Depends(get_db),
):
    accessible_ids = get_accessible_workshop_ids(db, current_user)
    scoped_user_ids = [
        u.id
        for u in db.query(User).filter(
            (User.id == current_user.id) | (User.workshop_id.in_(accessible_ids or [-1]))
        ).all()
    ]
    query = db.query(AuditLog)
    if current_user.role != UserRole.OWNER:
        query = query.filter(AuditLog.user_id.in_(scoped_user_ids or [-1]))

    logs = query.order_by(AuditLog.created_at.desc()).limit(min(limit, 200)).all()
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
