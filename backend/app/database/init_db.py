"""
Database migration & realistic Phase 1 seed script for AutoCare AI.
Run from backend folder:
    python -m app.database.init_db
"""
from datetime import date, time, datetime, timezone, timedelta
from decimal import Decimal
from sqlalchemy import text

from app.database.connection import engine, SessionLocal, Base
import app.models  # noqa: F401 - registers all models
from app.models import (
    User, UserRole, Workshop, Vehicle, Appointment, AppointmentStatus, AppointmentSource,
    ServiceJob, JobTask, JobStatus, TaskStatus,
    InventoryItem, StockMovement, MovementType,
    Supplier, ProcurementOrder, ProcurementItem, ProcurementStatus,
    Invoice, InvoiceLine, InvoiceStatus, InvoiceLineType,
    WhatsAppConfig, Notification, NotificationType, AuditLog,
)
from app.core.security import hash_password


def run_schema_migration() -> None:
    print("Creating/verifying database tables...")
    Base.metadata.create_all(bind=engine)

    # Safely add workshop_id column to pre-existing users table if missing
    with engine.begin() as conn:
        conn.execute(
            text("ALTER TABLE users ADD COLUMN IF NOT EXISTS workshop_id INTEGER REFERENCES workshops(id);")
        )
    print("Schema migration complete.")


def seed_demo_data() -> None:
    db = SessionLocal()
    try:
        # Check if demo owner already exists
        demo_owner = db.query(User).filter(User.email == "amna.owner@autocare.ai").first()
        if demo_owner:
            print("Demo data already seeded. Skipping duplicate seed.")
            return

        print("Seeding Phase 1 multi-branch demo data...")
        pwd = hash_password("AutoCare@2026")

        # 1. Owner Account
        owner = User(
            full_name="Amna Iqbal",
            workshop_name="AutoCare AI Motors",
            email="amna.owner@autocare.ai",
            phone="+92 300 1112233",
            hashed_password=pwd,
            role=UserRole.OWNER,
            is_active=True,
        )
        db.add(owner)
        db.flush()

        # 2. Two Workshop Branches (Proposal Sec 3.3: at least two workshop branches)
        branch1 = Workshop(
            name="AutoCare AI — Gujrat Main",
            address="GT Road, Opposite Service Industries",
            city="Gujrat",
            state="Punjab",
            phone="+92 53 3511001",
            email="gujrat@autocare.ai",
            operating_hours="Mon-Sat 09:00 AM - 08:00 PM",
            owner_id=owner.id,
            is_active=True,
        )
        branch2 = Workshop(
            name="AutoCare AI — Mandi Bahauddin",
            address="Phalia Road, Near UOG Sub Campus",
            city="Mandi Bahauddin",
            state="Punjab",
            phone="+92 54 6502202",
            email="mbdin@autocare.ai",
            operating_hours="Mon-Sat 09:00 AM - 07:00 PM",
            owner_id=owner.id,
            is_active=True,
        )
        db.add_all([branch1, branch2])
        db.flush()
        owner.workshop_id = branch1.id

        # Link any existing pre-created owner accounts to a branch if needed
        existing_owners = db.query(User).filter(User.role == UserRole.OWNER, User.workshop_id == None).all()
        for eo in existing_owners:
            b = Workshop(
                name=eo.workshop_name or f"{eo.full_name}'s Workshop",
                phone=eo.phone,
                email=eo.email,
                operating_hours="Mon-Sat 09:00 AM - 07:00 PM",
                owner_id=eo.id,
                is_active=True,
            )
            db.add(b)
            db.flush()
            eo.workshop_id = b.id

        # 3. Branch Managers & Mechanics
        mgr1 = User(
            full_name="Hassan Raza",
            workshop_name=branch1.name,
            email="manager.gujrat@autocare.ai",
            phone="+92 301 2223344",
            hashed_password=pwd,
            role=UserRole.MANAGER,
            workshop_id=branch1.id,
            is_active=True,
        )
        mgr2 = User(
            full_name="Bilal Ahmed",
            workshop_name=branch2.name,
            email="manager.mbdin@autocare.ai",
            phone="+92 302 3334455",
            hashed_password=pwd,
            role=UserRole.MANAGER,
            workshop_id=branch2.id,
            is_active=True,
        )
        mech1 = User(
            full_name="Usman Tariq",
            workshop_name=branch1.name,
            email="mechanic.gujrat@autocare.ai",
            phone="+92 303 4445566",
            hashed_password=pwd,
            role=UserRole.EMPLOYEE,
            workshop_id=branch1.id,
            is_active=True,
        )
        mech2 = User(
            full_name="Kamran Ali",
            workshop_name=branch2.name,
            email="mechanic.mbdin@autocare.ai",
            phone="+92 304 5556677",
            hashed_password=pwd,
            role=UserRole.EMPLOYEE,
            workshop_id=branch2.id,
            is_active=True,
        )
        cust1 = User(
            full_name="Zainab Fatima",
            workshop_name=branch1.name,
            email="customer1@autocare.ai",
            phone="+92 321 6667788",
            hashed_password=pwd,
            role=UserRole.CUSTOMER,
            workshop_id=branch1.id,
            is_active=True,
        )
        cust2 = User(
            full_name="Hamza Malik",
            workshop_name=branch2.name,
            email="customer2@autocare.ai",
            phone="+92 333 7778899",
            hashed_password=pwd,
            role=UserRole.CUSTOMER,
            workshop_id=branch2.id,
            is_active=True,
        )
        db.add_all([mgr1, mgr2, mech1, mech2, cust1, cust2])
        db.flush()

        # 4. Vehicles
        v1 = Vehicle(
            registration_number="LEA-2023-418",
            make="Toyota",
            model="Corolla Altis",
            year=2023,
            color="Pearl White",
            customer_id=cust1.id,
        )
        v2 = Vehicle(
            registration_number="GUJ-2021-902",
            make="Honda",
            model="Civic RS",
            year=2021,
            color="Meteoroid Gray",
            customer_id=cust1.id,
        )
        v3 = Vehicle(
            registration_number="MBD-2022-115",
            make="Suzuki",
            model="Swift GLX",
            year=2022,
            color="Solid White",
            customer_id=cust2.id,
        )
        db.add_all([v1, v2, v3])
        db.flush()

        # 5. Suppliers & Branch-Scoped Inventory
        sup1 = Supplier(
            workshop_id=branch1.id,
            name="Punjab Auto Parts Co.",
            contact_person="Tariq Mehmood",
            phone="+92 300 8889900",
            email="orders@punjabautoparts.pk",
            address="Badami Bagh Auto Market, Lahore",
        )
        sup2 = Supplier(
            workshop_id=branch2.id,
            name="Chenab Lubricants & Spares",
            contact_person="Sajid Khan",
            phone="+92 345 9990011",
            email="sales@chenablubes.pk",
            address="Sargodha Road, Mandi Bahauddin",
        )
        db.add_all([sup1, sup2])
        db.flush()

        item1 = InventoryItem(
            workshop_id=branch1.id,
            name="Synthetic Engine Oil 5W-30 (4L)",
            sku="OIL-5W30-01",
            category="Lubricants",
            unit_of_measure="bottle",
            quantity_on_hand=24,
            reorder_threshold=6,
            buying_price=Decimal("6800.00"),
            selling_price=Decimal("8500.00"),
            supplier_id=sup1.id,
        )
        item2 = InventoryItem(
            workshop_id=branch1.id,
            name="Front Ceramic Brake Pads",
            sku="BRK-PAD-02",
            category="Brakes",
            unit_of_measure="set",
            quantity_on_hand=3,  # Intentionally low stock for alert demo!
            reorder_threshold=5,
            buying_price=Decimal("4500.00"),
            selling_price=Decimal("6200.00"),
            supplier_id=sup1.id,
        )
        item3 = InventoryItem(
            workshop_id=branch2.id,
            name="Air & Cabin Filter Kit",
            sku="FLT-AIR-03",
            category="Filters",
            unit_of_measure="kit",
            quantity_on_hand=15,
            reorder_threshold=4,
            buying_price=Decimal("2200.00"),
            selling_price=Decimal("3200.00"),
            supplier_id=sup2.id,
        )
        db.add_all([item1, item2, item3])
        db.flush()

        # 6. Procurement Orders (1 Received, 1 Draft)
        po1 = ProcurementOrder(
            workshop_id=branch1.id,
            supplier_id=sup1.id,
            status=ProcurementStatus.RECEIVED,
            invoice_reference="PAP-2026-104",
            total_amount=Decimal("136000.00"),
            notes="Monthly synthetic oil restock",
            created_by=mgr1.id,
            received_by=mgr1.id,
            order_date=date.today() - timedelta(days=5),
            received_date=date.today() - timedelta(days=3),
        )
        db.add(po1)
        db.flush()
        db.add(ProcurementItem(
            order_id=po1.id,
            item_id=item1.id,
            quantity_ordered=20,
            quantity_received=20,
            unit_price=Decimal("6800.00"),
        ))

        # 7. Appointments
        appt1 = Appointment(
            customer_id=cust1.id,
            vehicle_id=v1.id,
            workshop_id=branch1.id,
            preferred_date=date.today(),
            preferred_time=time(10, 30),
            service_description="40,000 km periodic maintenance, oil change and brake inspection",
            status=AppointmentStatus.COMPLETED,
            source=AppointmentSource.ONLINE,
        )
        appt2 = Appointment(
            customer_id=cust1.id,
            vehicle_id=v2.id,
            workshop_id=branch1.id,
            preferred_date=date.today() + timedelta(days=1),
            preferred_time=time(14, 0),
            service_description="Engine knocking check and AC cooling service",
            status=AppointmentStatus.REQUESTED,
            source=AppointmentSource.ONLINE,
        )
        appt3 = Appointment(
            customer_id=cust2.id,
            vehicle_id=v3.id,
            workshop_id=branch2.id,
            preferred_date=date.today(),
            preferred_time=time(11, 0),
            service_description="Full wheel alignment and air filter replacement",
            status=AppointmentStatus.CONFIRMED,
            source=AppointmentSource.WALK_IN,
        )
        db.add_all([appt1, appt2, appt3])
        db.flush()

        # 8. Service Jobs & Tasks + Finalized Invoice
        job1 = ServiceJob(
            appointment_id=appt1.id,
            vehicle_id=v1.id,
            workshop_id=branch1.id,
            manager_id=mgr1.id,
            status=JobStatus.COMPLETED,
            check_in_time=datetime.now(timezone.utc) - timedelta(hours=5),
            check_out_time=datetime.now(timezone.utc) - timedelta(hours=1),
            symptoms="Routine 40,000 km service & slight brake squeak",
        )
        job2 = ServiceJob(
            appointment_id=appt3.id,
            vehicle_id=v3.id,
            workshop_id=branch2.id,
            manager_id=mgr2.id,
            status=JobStatus.WAITING_APPROVAL,
            check_in_time=datetime.now(timezone.utc) - timedelta(hours=2),
            symptoms="Air filter clogged and steering vibration",
        )
        db.add_all([job1, job2])
        db.flush()

        t1 = JobTask(
            job_id=job1.id,
            description="Synthetic Oil & Filter Change",
            mechanic_id=mech1.id,
            status=TaskStatus.COMPLETED,
            estimated_cost=Decimal("3500.00"),
            actual_cost=Decimal("3500.00"),
            completion_method="manual",
            customer_approved=True,
        )
        t2 = JobTask(
            job_id=job2.id,
            description="Replace Air & Cabin Filter",
            mechanic_id=mech2.id,
            status=TaskStatus.COMPLETED,
            estimated_cost=Decimal("1500.00"),
            actual_cost=Decimal("1500.00"),
            completion_method="manual",
            customer_approved=True,
        )
        t3 = JobTask(
            job_id=job2.id,
            description="Additional: Front Lower Arm Bush Replacement",
            mechanic_id=mech2.id,
            status=TaskStatus.PENDING,
            is_additional=True,
            customer_approved=None,  # Awaiting customer approval!
            estimated_cost=Decimal("6500.00"),
        )
        db.add_all([t1, t2, t3])
        db.flush()

        # Stock movement for job1
        db.add(StockMovement(
            item_id=item1.id,
            workshop_id=branch1.id,
            job_task_id=t1.id,
            movement_type=MovementType.CONSUMPTION,
            quantity=1,
            previous_quantity=25,
            new_quantity=24,
            reference_note=f"Used on Job #{job1.id}",
            performed_by=mech1.id,
        ))

        # Finalized Invoice for job1
        inv1 = Invoice(
            invoice_number="INV-01-20261128-DEMO01",
            job_id=job1.id,
            workshop_id=branch1.id,
            customer_id=cust1.id,
            status=InvoiceStatus.FINALIZED,
            subtotal=Decimal("12000.00"),
            discount_amount=Decimal("500.00"),
            tax_rate=Decimal("16.00"),
            tax_amount=Decimal("1840.00"),
            total_amount=Decimal("13340.00"),
            finalized_by=mgr1.id,
            finalized_at=datetime.now(timezone.utc) - timedelta(hours=1),
        )
        db.add(inv1)
        db.flush()
        db.add_all([
            InvoiceLine(
                invoice_id=inv1.id,
                description="Synthetic Oil & Filter Change (Labor)",
                line_type=InvoiceLineType.SERVICE,
                quantity=Decimal("1"),
                unit_price=Decimal("3500.00"),
                total_price=Decimal("3500.00"),
                job_task_id=t1.id,
            ),
            InvoiceLine(
                invoice_id=inv1.id,
                description="Part: Synthetic Engine Oil 5W-30 (4L)",
                line_type=InvoiceLineType.PART,
                quantity=Decimal("1"),
                unit_price=Decimal("8500.00"),
                total_price=Decimal("8500.00"),
                job_task_id=t1.id,
                inventory_item_id=item1.id,
            ),
        ])

        # 9. WhatsApp Configs (Branch 1 fallback active, Branch 2 Meta Cloud configured)
        db.add_all([
            WhatsAppConfig(
                workshop_id=branch1.id,
                provider="meta_cloud_api",
                is_enabled=False,
                fallback_to_portal=True,
                updated_by=owner.id,
            ),
            WhatsAppConfig(
                workshop_id=branch2.id,
                provider="meta_cloud_api",
                is_enabled=True,
                phone_number_id="109283746501234",
                business_account_id="987654321098765",
                template_namespace="autocare_service_updates",
                fallback_to_portal=True,
                updated_by=owner.id,
            ),
        ])

        # 10. Sample Notification & Audit Log
        db.add(Notification(
            user_id=cust2.id,
            title="Additional Repair Approval Requested",
            message="Front Lower Arm Bush Replacement (Est: PKR 6,500) awaiting your approval on Job #2.",
            notification_type=NotificationType.APPROVAL_REQUEST,
            reference_type="job_task",
            reference_id=t3.id,
        ))
        import json
        db.add(AuditLog(
            user_id=owner.id,
            action="PHASE1_DEMO_SEEDED",
            entity_type="system",
            new_values=json.dumps({"branches": 2, "accounts": 7}),
        ))

        db.commit()
        print("Phase 1 multi-branch demo data seeded successfully!")
    except Exception as exc:
        db.rollback()
        print("Error seeding demo data:", exc)
        raise
    finally:
        db.close()


if __name__ == "__main__":
    run_schema_migration()
    seed_demo_data()
