import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.main import app
from app.database.connection import Base, get_db
from app.models.user import User, UserRole
from app.models.workshop import Workshop
from app.core.security import hash_password


# Isolated in-memory SQLite DB for fast, repeatable RBAC & branch-isolation tests
SQLALCHEMY_DATABASE_URL = "sqlite://"
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture(autouse=True)
def setup_db():
    Base.metadata.create_all(bind=engine)
    app.dependency_overrides[get_db] = override_get_db
    yield
    Base.metadata.drop_all(bind=engine)
    app.dependency_overrides.clear()


client = TestClient(app)


def _seed_two_branches():
    db = TestingSessionLocal()
    pwd = hash_password("TestPass@123")
    owner = User(
        full_name="Owner One",
        workshop_name="AutoCare Group",
        email="owner@test.com",
        phone="03001112233",
        hashed_password=pwd,
        role=UserRole.OWNER,
    )
    db.add(owner)
    db.flush()

    b1 = Workshop(name="Branch Gujrat", owner_id=owner.id, is_active=True)
    b2 = Workshop(name="Branch Lahore", owner_id=owner.id, is_active=True)
    db.add_all([b1, b2])
    db.flush()
    owner.workshop_id = b1.id

    mgr1 = User(
        full_name="Manager Gujrat",
        workshop_name=b1.name,
        email="mgr1@test.com",
        phone="03001110001",
        hashed_password=pwd,
        role=UserRole.MANAGER,
        workshop_id=b1.id,
    )
    mgr2 = User(
        full_name="Manager Lahore",
        workshop_name=b2.name,
        email="mgr2@test.com",
        phone="03001110002",
        hashed_password=pwd,
        role=UserRole.MANAGER,
        workshop_id=b2.id,
    )
    cust1 = User(
        full_name="Customer One",
        workshop_name=b1.name,
        email="cust1@test.com",
        phone="03001110003",
        hashed_password=pwd,
        role=UserRole.CUSTOMER,
        workshop_id=b1.id,
    )
    cust2 = User(
        full_name="Customer Two",
        workshop_name=b2.name,
        email="cust2@test.com",
        phone="03001110004",
        hashed_password=pwd,
        role=UserRole.CUSTOMER,
        workshop_id=b2.id,
    )
    db.add_all([mgr1, mgr2, cust1, cust2])
    db.commit()
    ids = {"owner": owner.id, "b1": b1.id, "b2": b2.id, "mgr1": mgr1.id, "mgr2": mgr2.id, "cust1": cust1.id, "cust2": cust2.id}
    db.close()
    return ids


def _login(email: str, password: str = "TestPass@123") -> dict:
    r = client.post("/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200
    token = r.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_cross_branch_isolation_for_managers():
    ids = _seed_two_branches()
    h_mgr1 = _login("mgr1@test.com")
    h_mgr2 = _login("mgr2@test.com")

    # Manager 1 creates inventory item in Branch 1
    r = client.post(
        "/inventory",
        headers=h_mgr1,
        json={
            "workshop_id": ids["b1"],
            "name": "Oil Filter",
            "quantity_on_hand": 10,
            "reorder_threshold": 2,
            "buying_price": 500,
            "selling_price": 800,
        },
    )
    assert r.status_code == 201
    item_id = r.json()["id"]

    # Manager 2 (Branch 2) MUST be denied from reading Branch 1 inventory
    r_denied = client.get(f"/inventory?workshop_id={ids['b1']}", headers=h_mgr2)
    assert r_denied.status_code == 403

    # Manager 2 MUST be denied from consuming Branch 1 item
    r_consume_denied = client.post(
        "/inventory/movements",
        headers=h_mgr2,
        json={"item_id": item_id, "movement_type": "consumption", "quantity": 1},
    )
    assert r_consume_denied.status_code == 403


def test_negative_stock_and_idempotency():
    ids = _seed_two_branches()
    h_mgr1 = _login("mgr1@test.com")

    item_res = client.post(
        "/inventory",
        headers=h_mgr1,
        json={"workshop_id": ids["b1"], "name": "Spark Plug", "quantity_on_hand": 2, "reorder_threshold": 1},
    )
    assert item_res.status_code == 201
    item_id = item_res.json()["id"]

    # First consumption with idempotency_key deducts 1 -> remaining 1
    r1 = client.post(
        "/inventory/movements",
        headers=h_mgr1,
        json={"item_id": item_id, "movement_type": "consumption", "quantity": 1, "idempotency_key": "deduct-1"},
    )
    assert r1.status_code == 201
    assert r1.json()["new_quantity"] == 1

    # Duplicate tap with same idempotency_key does NOT deduct again!
    r_dup = client.post(
        "/inventory/movements",
        headers=h_mgr1,
        json={"item_id": item_id, "movement_type": "consumption", "quantity": 1, "idempotency_key": "deduct-1"},
    )
    assert r_dup.status_code == 201
    assert r_dup.json()["new_quantity"] == 1

    # Trying to consume 5 when only 1 left -> rejected 409 Conflict
    r_neg = client.post(
        "/inventory/movements",
        headers=h_mgr1,
        json={"item_id": item_id, "movement_type": "consumption", "quantity": 5},
    )
    assert r_neg.status_code == 409


def test_customer_ownership_and_appointment_to_invoice_flow():
    ids = _seed_two_branches()
    h_cust1 = _login("cust1@test.com")
    h_cust2 = _login("cust2@test.com")
    h_mgr1 = _login("mgr1@test.com")

    # Customer 1 registers vehicle
    v_res = client.post(
        "/vehicles",
        headers=h_cust1,
        json={"registration_number": "UOG-123", "make": "Honda", "model": "City", "year": 2022},
    )
    assert v_res.status_code == 201
    vid = v_res.json()["id"]

    # Customer 2 cannot view Customer 1's vehicle
    assert client.get(f"/vehicles/{vid}", headers=h_cust2).status_code == 403

    # Customer 1 books appointment
    a_res = client.post(
        "/appointments",
        headers=h_cust1,
        json={
            "vehicle_id": vid,
            "workshop_id": ids["b1"],
            "preferred_date": "2026-12-01",
            "service_description": "Brake Service",
        },
    )
    assert a_res.status_code == 201
    aid = a_res.json()["id"]

    # Manager confirms appointment & creates job
    assert client.patch(f"/appointments/{aid}/decision", headers=h_mgr1, json={"status": "confirmed"}).status_code == 200
    j_res = client.post(
        "/jobs",
        headers=h_mgr1,
        json={
            "appointment_id": aid,
            "vehicle_id": vid,
            "workshop_id": ids["b1"],
            "symptoms": "Brake squeak",
            "tasks": [{"description": "Brake Pad Inspection", "estimated_cost": 2500}],
        },
    )
    assert j_res.status_code == 201
    jid = j_res.json()["id"]

    # Generate and finalize invoice
    inv_res = client.post("/invoices/generate", headers=h_mgr1, json={"job_id": jid, "tax_rate": 16})
    assert inv_res.status_code == 201
    inv_id = inv_res.json()["id"]

    fin_res = client.post(f"/invoices/{inv_id}/finalize", headers=h_mgr1, json={})
    assert fin_res.status_code == 200
    assert fin_res.json()["status"] == "finalized"

    # Duplicate finalization rejected
    assert client.post(f"/invoices/{inv_id}/finalize", headers=h_mgr1, json={}).status_code == 409

    # Customer 1 can see invoice, Customer 2 gets 403
    assert client.get(f"/invoices/{inv_id}", headers=h_cust1).status_code == 200
    assert client.get(f"/invoices/{inv_id}", headers=h_cust2).status_code == 403


def test_owner_analytics_assistant_and_csv_export():
    ids = _seed_two_branches()
    h_owner = _login("owner@test.com")
    h_mgr2 = _login("mgr2@test.com")
    h_cust1 = _login("cust1@test.com")

    # Owner gets cross-branch analytics for both branches
    r_owner = client.get("/dashboard/owner-analytics?period=all", headers=h_owner)
    assert r_owner.status_code == 200
    body = r_owner.json()
    assert body["total_branches"] == 2
    assert len(body["branches"]) == 2
    assert "sales_forecast" in body
    assert "balance_disclaimer" in body

    # Manager 2 cannot view Branch 1 analytics (branch isolation)
    assert client.get(f"/dashboard/owner-analytics?workshop_id={ids['b1']}", headers=h_mgr2).status_code == 403

    # Customer cannot access Owner/Manager analytics, assistant, or CSV export
    assert client.get("/dashboard/owner-analytics", headers=h_cust1).status_code == 403
    assert client.post("/dashboard/assistant", headers=h_cust1, json={"question": "Show revenue"}).status_code == 403
    assert client.get("/dashboard/export-summary", headers=h_cust1).status_code == 403

    # Bounded Assistant handles supported and unsupported queries safely
    a_ok = client.post(
        "/dashboard/assistant",
        headers=h_owner,
        json={"question": "Which branch had the highest invoiced sales?"},
    )
    assert a_ok.status_code == 200
    assert a_ok.json()["supported"] is True

    a_unsup = client.post(
        "/dashboard/assistant",
        headers=h_owner,
        json={"question": "What is the weather in Gujrat tomorrow?"},
    )
    assert a_unsup.status_code == 200
    assert a_unsup.json()["supported"] is False

    # CSV export returns valid text/csv response
    csv_res = client.get("/dashboard/export-summary?period=all", headers=h_owner)
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert "Branch Gujrat" in csv_res.text
    assert "Branch Lahore" in csv_res.text

    # Service category filter + forecast date range + backup snapshot (Owner only!)
    cat_res = client.get("/dashboard/owner-analytics?period=monthly&service_category=maintenance", headers=h_owner)
    assert cat_res.status_code == 200
    assert cat_res.json()["service_category"] == "maintenance"
    assert cat_res.json()["sales_forecast"]["forecast_start_date"] is not None

    rank_res = client.post(
        "/dashboard/assistant",
        headers=h_owner,
        json={"question": "Rank branches by provisional operational balance"},
    )
    assert rank_res.status_code == 200
    assert rank_res.json()["supported"] is True
    assert rank_res.json()["intent"] == "branch_ranking_balance"

    # Backup snapshot is Owner-only (Manager & Customer denied 403)
    assert client.get("/dashboard/backup-snapshot", headers=h_mgr2).status_code == 403
    assert client.get("/dashboard/backup-snapshot", headers=h_cust1).status_code == 403
    bak_res = client.get("/dashboard/backup-snapshot", headers=h_owner)
    assert bak_res.status_code == 200
    assert bak_res.json()["counts"]["branches"] == 2


def test_module2_and_module4_queue_receipts_adjustments_and_feedback():
    ids = _seed_two_branches()
    h_mgr1 = _login("mgr1@test.com")
    h_mgr2 = _login("mgr2@test.com")
    h_cust1 = _login("cust1@test.com")
    h_cust2 = _login("cust2@test.com")

    # 1. Manager Queue access & isolation
    q1 = client.get("/dashboard/manager-queue", headers=h_mgr1)
    assert q1.status_code == 200
    assert "summary" in q1.json()
    assert client.get(f"/dashboard/manager-queue?workshop_id={ids['b1']}", headers=h_mgr2).status_code == 403
    assert client.get("/dashboard/manager-queue", headers=h_cust1).status_code == 403

    # 2. Procurement supplier receipt upload validation & private retrieval
    sup = client.post(
        "/procurement/suppliers",
        headers=h_mgr1,
        json={"workshop_id": ids["b1"], "name": "Test Auto Spares"},
    ).json()
    item = client.post(
        "/inventory",
        headers=h_mgr1,
        json={"workshop_id": ids["b1"], "name": "Brake Disc", "quantity_on_hand": 5},
    ).json()
    po = client.post(
        "/procurement/orders",
        headers=h_mgr1,
        json={
            "workshop_id": ids["b1"],
            "supplier_id": sup["id"],
            "items": [{"item_id": item["id"], "quantity_ordered": 2, "unit_price": 3000}],
        },
    ).json()

    # Reject invalid MIME type
    bad_up = client.post(
        f"/procurement/orders/{po['id']}/receipt-upload",
        headers=h_mgr1,
        files={"file": ("malware.exe", b"MZ...", "application/octet-stream")},
    )
    assert bad_up.status_code == 400

    # Accept valid PNG receipt and verify cross-branch manager cannot read it
    ok_up = client.post(
        f"/procurement/orders/{po['id']}/receipt-upload",
        headers=h_mgr1,
        files={"file": ("receipt.png", b"\x89PNG\r\n\x1a\nfake", "image/png")},
    )
    assert ok_up.status_code == 200
    assert ok_up.json()["receipt_filename"] is not None
    assert client.get(f"/procurement/orders/{po['id']}/receipt-file", headers=h_mgr1).status_code == 200
    assert client.get(f"/procurement/orders/{po['id']}/receipt-file", headers=h_mgr2).status_code == 403

    # 3. Job -> Invoice Finalize -> Traceable Adjustment + Customer Feedback/Dispute
    v = client.post(
        "/vehicles",
        headers=h_cust1,
        json={"registration_number": "MOD-204", "make": "Suzuki", "model": "Alto", "year": 2023},
    ).json()
    job = client.post(
        "/jobs",
        headers=h_mgr1,
        json={
            "vehicle_id": v["id"],
            "workshop_id": ids["b1"],
            "symptoms": "Oil service",
            "tasks": [{"description": "Oil Change", "estimated_cost": 3000}],
        },
    ).json()
    inv = client.post("/invoices/generate", headers=h_mgr1, json={"job_id": job["id"]}).json()
    fin = client.post(f"/invoices/{inv['id']}/finalize", headers=h_mgr1, json={}).json()
    assert fin["status"] == "finalized"

    adj = client.post(
        f"/invoices/{inv['id']}/adjust",
        headers=h_mgr1,
        json={"adjustment_type": "credit_note", "amount": 500, "reason": "Goodwill discount"},
    )
    assert adj.status_code == 200
    assert adj.json()["status"] == "adjusted"
    assert len(adj.json()["adjustments"]) == 1

    # Customer 2 cannot review Customer 1's job
    assert (
        client.post(
            f"/jobs/{job['id']}/feedback",
            headers=h_cust2,
            json={"rating": 1, "has_dispute": False},
        ).status_code
        == 403
    )

    # Customer 1 submits rating + dispute, Manager 1 resolves it
    fb = client.post(
        f"/jobs/{job['id']}/feedback",
        headers=h_cust1,
        json={"rating": 4, "comment": "Good service", "has_dispute": True, "disputed_item": "Oil brand check"},
    )
    assert fb.status_code == 201
    fb_id = fb.json()["id"]
    assert fb.json()["dispute_status"] == "pending_review"

    rev = client.patch(
        f"/jobs/feedback/{fb_id}/review",
        headers=h_mgr1,
        json={"dispute_status": "resolved", "manager_resolution_note": "Verified oil batch with customer."},
    )
    assert rev.status_code == 200
    assert rev.json()["dispute_status"] == "resolved"


def test_strict_role_separation_owner_manager_mechanic():
    ids = _seed_two_branches()
    # Add a mechanic in branch 1
    db = TestingSessionLocal()
    mech = User(
        full_name="Mechanic One",
        workshop_name="Branch Gujrat",
        email="mech1@test.com",
        phone="03001110099",
        hashed_password=hash_password("TestPass@123"),
        role=UserRole.EMPLOYEE,
        workshop_id=ids["b1"],
    )
    db.add(mech)
    db.commit()
    db.close()

    h_owner = _login("owner@test.com")
    h_mgr1 = _login("mgr1@test.com")
    h_mech1 = _login("mech1@test.com")

    # 1. Manager CANNOT access Owner-only analytics, assistant, export, audit-logs, or WhatsApp config
    assert client.get("/dashboard/owner-analytics", headers=h_mgr1).status_code == 403
    assert client.post("/dashboard/assistant", headers=h_mgr1, json={"question": "Show revenue"}).status_code == 403
    assert client.get("/dashboard/export-summary", headers=h_mgr1).status_code == 403
    assert client.get("/dashboard/audit-logs", headers=h_mgr1).status_code == 403
    assert client.get(f"/whatsapp/config/{ids['b1']}", headers=h_mgr1).status_code == 403

    # 2. Owner CANNOT access Branch Manager daily queue or perform operational writes
    assert client.get("/dashboard/manager-queue", headers=h_owner).status_code == 403
    assert client.post(
        "/inventory",
        headers=h_owner,
        json={"workshop_id": ids["b1"], "name": "Owner Blocked Part", "quantity_on_hand": 5},
    ).status_code == 403
    assert client.post(
        "/procurement/suppliers",
        headers=h_owner,
        json={"workshop_id": ids["b1"], "name": "Owner Blocked Supplier"},
    ).status_code == 403
    assert client.post(
        "/vehicles",
        headers=h_owner,
        json={"registration_number": "OWN-999", "make": "Toyota", "model": "Corolla", "customer_id": ids["cust1"]},
    ).status_code == 403

    # 3. Manager CAN list branch customers and register a walk-in vehicle
    custs = client.get("/vehicles/customers", headers=h_mgr1)
    assert custs.status_code == 200
    assert any(c["id"] == ids["cust1"] for c in custs.json())

    # 4. Mechanic CANNOT log stock movement without a job_task_id
    item = client.post(
        "/inventory",
        headers=h_mgr1,
        json={"workshop_id": ids["b1"], "name": "Air Filter", "quantity_on_hand": 10},
    ).json()
    r_no_task = client.post(
        "/inventory/movements",
        headers=h_mech1,
        json={"item_id": item["id"], "movement_type": "consumption", "quantity": 1},
    )
    assert r_no_task.status_code == 400
