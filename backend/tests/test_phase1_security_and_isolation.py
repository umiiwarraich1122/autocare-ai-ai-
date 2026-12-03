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
