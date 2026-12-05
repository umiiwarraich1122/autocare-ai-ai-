from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.models.user import User, UserRole
from app.models.vehicle import Vehicle
from app.models.workshop import Workshop
from app.models.appointment import Appointment, AppointmentStatus
from app.models.service_job import ServiceJob, JobTask, JobStatus, TaskStatus
from app.models.feedback import ServiceFeedback
from app.models.notification import NotificationType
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


def _serialize_job(job: ServiceJob, db: Session) -> ServiceJobResponse:
    vehicle = db.query(Vehicle).filter(Vehicle.id == job.vehicle_id).first()
    workshop = db.query(Workshop).filter(Workshop.id == job.workshop_id).first()
    customer = db.query(User).filter(User.id == vehicle.customer_id).first() if vehicle else None

    task_list: List[JobTaskResponse] = []
    for t in sorted(job.tasks, key=lambda x: (x.priority, x.id)):
        mech = db.query(User).filter(User.id == t.mechanic_id).first() if t.mechanic_id else None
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
        vehicle_label=f"{vehicle.make} {vehicle.model} ({vehicle.registration_number})" if vehicle else None,
        customer_name=customer.full_name if customer else None,
        workshop_name=workshop.name if workshop else None,
        tasks=task_list,
    )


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
        # Mechanics see jobs in their branch where at least one task is assigned to them
        verify_workshop_access(db, current_user, current_user.workshop_id)
        assigned_job_ids = db.query(JobTask.job_id).filter(JobTask.mechanic_id == current_user.id)
        query = query.filter(
            ServiceJob.workshop_id == current_user.workshop_id,
            ServiceJob.id.in_(assigned_job_ids),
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
        query = query.filter(ServiceJob.status == JobStatus(status_filter))

    jobs = query.order_by(ServiceJob.created_at.desc()).all()
    return [_serialize_job(j, db) for j in jobs]


@router.post("", response_model=ServiceJobResponse, status_code=status.HTTP_201_CREATED)
def create_service_job(
    data: ServiceJobCreate,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
    db: Session = Depends(get_db),
):
    verify_workshop_access(db, current_user, data.workshop_id)

    vehicle = db.query(Vehicle).filter(Vehicle.id == data.vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found.")

    if data.appointment_id:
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


@router.patch("/{job_id}/status", response_model=ServiceJobResponse)
def update_job_status(
    job_id: int,
    data: ServiceJobStatusUpdate,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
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
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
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


@router.patch("/feedback/{feedback_id}/review", response_model=ServiceFeedbackResponse)
def review_feedback_dispute(
    feedback_id: int,
    data: ServiceFeedbackReview,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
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


@router.patch("/tasks/{task_id}", response_model=JobTaskResponse)
def update_job_task(
    task_id: int,
    data: JobTaskUpdate,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER, UserRole.EMPLOYEE, UserRole.STAFF)),
    db: Session = Depends(get_db),
):
    task = db.query(JobTask).filter(JobTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found.")

    job = db.query(ServiceJob).filter(ServiceJob.id == task.job_id).first()
    verify_workshop_access(db, current_user, job.workshop_id)

    if current_user.role in (UserRole.EMPLOYEE, UserRole.STAFF) and task.mechanic_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only update tasks assigned to you.")

    if task.is_additional and task.customer_approved is False and data.status == "completed":
        raise HTTPException(status_code=400, detail="Cannot complete a customer-rejected additional repair.")

    old_vals = {"status": task.status.value, "mechanic_id": task.mechanic_id}

    if data.status is not None:
        if task.status == TaskStatus.COMPLETED and data.status != "completed":
            if current_user.role not in (UserRole.OWNER, UserRole.MANAGER) or not data.reopen_reason:
                raise HTTPException(status_code=400, detail="Reopening a completed task requires manager role and a reason.")
        task.status = TaskStatus(data.status)

    if data.mechanic_id is not None and current_user.role in (UserRole.OWNER, UserRole.MANAGER):
        task.mechanic_id = data.mechanic_id
    if data.actual_cost is not None:
        task.actual_cost = data.actual_cost
    if data.notes is not None:
        task.notes = data.notes
    if data.completion_method is not None:
        task.completion_method = data.completion_method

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


@router.patch("/feedback/{feedback_id}/review", response_model=ServiceFeedbackResponse)
def review_feedback_dispute(
    feedback_id: int,
    data: ServiceFeedbackReview,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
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
    else:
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


@router.patch("/feedback/{feedback_id}/review", response_model=ServiceFeedbackResponse)
def review_feedback_dispute(
    feedback_id: int,
    data: ServiceFeedbackReview,
    current_user: User = Depends(require_roles(UserRole.OWNER, UserRole.MANAGER)),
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
