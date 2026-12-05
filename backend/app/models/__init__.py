# Import all models so SQLAlchemy registers them with Base.metadata
from app.models.user import User, UserRole
from app.models.workshop import Workshop
from app.models.vehicle import Vehicle
from app.models.appointment import Appointment, AppointmentStatus, AppointmentSource
from app.models.service_job import ServiceJob, JobTask, JobStatus, TaskStatus
from app.models.inventory import InventoryItem, StockMovement, MovementType
from app.models.procurement import Supplier, ProcurementOrder, ProcurementItem, ProcurementStatus
from app.models.invoice import Invoice, InvoiceLine, InvoiceAdjustment, InvoiceStatus, InvoiceLineType
from app.models.notification import Notification, NotificationType
from app.models.audit_log import AuditLog
from app.models.whatsapp import WhatsAppConfig, MessageOutbox, DeliveryStatus
from app.models.feedback import ServiceFeedback

__all__ = [
    "User", "UserRole",
    "Workshop",
    "Vehicle",
    "Appointment", "AppointmentStatus", "AppointmentSource",
    "ServiceJob", "JobTask", "JobStatus", "TaskStatus",
    "InventoryItem", "StockMovement", "MovementType",
    "Supplier", "ProcurementOrder", "ProcurementItem", "ProcurementStatus",
    "Invoice", "InvoiceLine", "InvoiceAdjustment", "InvoiceStatus", "InvoiceLineType",
    "Notification", "NotificationType",
    "AuditLog",
    "WhatsAppConfig", "MessageOutbox", "DeliveryStatus",
    "ServiceFeedback",
]
