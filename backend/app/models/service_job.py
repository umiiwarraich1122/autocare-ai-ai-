from sqlalchemy import (
    Column, Integer, String, DateTime, ForeignKey, Text,
    Enum, Boolean, Numeric
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
import enum

from app.database.connection import Base


class JobStatus(str, enum.Enum):
    CHECKED_IN = "checked_in"
    IN_PROGRESS = "in_progress"
    WAITING_APPROVAL = "waiting_approval"
    READY_FOR_BILLING = "ready_for_billing"
    COMPLETED = "completed"
    RELEASED = "released"


class TaskStatus(str, enum.Enum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    BLOCKED = "blocked"
    CANCELLED = "cancelled"


class ServiceJob(Base):
    __tablename__ = "service_jobs"

    id = Column(Integer, primary_key=True, index=True)

    appointment_id = Column(
        Integer, ForeignKey("appointments.id"), nullable=True
    )

    vehicle_id = Column(
        Integer, ForeignKey("vehicles.id"), nullable=False
    )

    workshop_id = Column(
        Integer, ForeignKey("workshops.id"), nullable=False
    )

    manager_id = Column(
        Integer, ForeignKey("users.id"), nullable=True
    )

    status = Column(
        Enum(JobStatus, name="jobstatus"),
        default=JobStatus.CHECKED_IN,
        nullable=False
    )

    check_in_time = Column(DateTime(timezone=True), nullable=True)
    check_out_time = Column(DateTime(timezone=True), nullable=True)

    notes = Column(Text, nullable=True)
    symptoms = Column(Text, nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now()
    )

    # Relationships
    appointment = relationship("Appointment", back_populates="service_job")
    vehicle = relationship("Vehicle", back_populates="service_jobs")
    workshop = relationship("Workshop", back_populates="service_jobs")
    manager = relationship("User", foreign_keys=[manager_id])
    tasks = relationship("JobTask", back_populates="job", cascade="all, delete-orphan")
    invoice = relationship("Invoice", back_populates="job", uselist=False)


class JobTask(Base):
    __tablename__ = "job_tasks"

    id = Column(Integer, primary_key=True, index=True)

    job_id = Column(
        Integer, ForeignKey("service_jobs.id"), nullable=False
    )

    description = Column(Text, nullable=False)

    mechanic_id = Column(
        Integer, ForeignKey("users.id"), nullable=True
    )

    status = Column(
        Enum(TaskStatus, name="taskstatus"),
        default=TaskStatus.PENDING,
        nullable=False
    )

    priority = Column(Integer, default=0)

    is_additional = Column(Boolean, default=False)
    customer_approved = Column(Boolean, nullable=True)

    estimated_cost = Column(
        Numeric(12, 2), nullable=True
    )

    actual_cost = Column(
        Numeric(12, 2), nullable=True
    )

    notes = Column(Text, nullable=True)
    completion_method = Column(String(20), nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now()
    )

    # Relationships
    job = relationship("ServiceJob", back_populates="tasks")
    mechanic = relationship("User", foreign_keys=[mechanic_id])
    stock_movements = relationship("StockMovement", back_populates="job_task")
