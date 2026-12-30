"""
Local SQLite -> Supabase PostgreSQL Sync Engine.
Safely syncs new local SQLite records to Supabase when internet is available,
without overwriting or duplicating records already saved in Supabase.
Supports full-system sync (Super Owner) and branch-scoped sync (Branch Manager).
"""
import threading
from datetime import datetime, timezone
from sqlalchemy import create_engine, text
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.core.config import settings
from app.database.connection import engine as local_engine, Base
import app.models  # noqa: F401


_sync_lock = threading.Lock()
_last_sync_info: dict = {
    "last_synced_at": None,
    "status": "idle",
    "detail": "Not synced yet",
    "rows_synced": 0,
}

# Dependency-safe insertion order (handling users <-> workshops cycle separately)
SYNC_TABLE_ORDER = [
    "users",
    "workshops",
    "vehicles",
    "appointments",
    "service_jobs",
    "job_tasks",
    "suppliers",
    "inventory_items",
    "procurement_orders",
    "procurement_items",
    "stock_movements",
    "invoices",
    "invoice_lines",
    "invoice_adjustments",
    "service_feedback",
    "whatsapp_configs",
    "notifications",
    "message_outbox",
    "audit_logs",
]


def _get_supabase_url() -> str | None:
    url = settings.SUPABASE_URL
    if not url or not url.startswith("postgres"):
        return None
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    elif url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql+psycopg://", 1)
    return url


def get_last_sync_status() -> dict:
    return dict(_last_sync_info)


def _read_local_rows(workshop_id: int | None = None) -> dict[str, list[dict]]:
    """Read rows from local SQLite, optionally scoped to a single branch (workshop_id)."""
    raw_rows: dict[str, list[dict]] = {}
    with local_engine.connect() as lconn:
        for tname in SYNC_TABLE_ORDER:
            tbl = Base.metadata.tables.get(tname)
            if tbl is None:
                continue
            raw_rows[tname] = [dict(r._mapping) for r in lconn.execute(tbl.select()).fetchall()]

    if workshop_id is None:
        return raw_rows

    # Branch-scoped filtering while preserving foreign-key dependencies
    workshops = [w for w in raw_rows.get("workshops", []) if w["id"] == workshop_id]
    appointments = [a for a in raw_rows.get("appointments", []) if a["workshop_id"] == workshop_id]
    service_jobs = [j for j in raw_rows.get("service_jobs", []) if j["workshop_id"] == workshop_id]
    job_ids = {j["id"] for j in service_jobs}

    job_tasks = [t for t in raw_rows.get("job_tasks", []) if t["job_id"] in job_ids]
    suppliers = [s for s in raw_rows.get("suppliers", []) if s["workshop_id"] == workshop_id]
    inventory_items = [i for i in raw_rows.get("inventory_items", []) if i["workshop_id"] == workshop_id]
    procurement_orders = [p for p in raw_rows.get("procurement_orders", []) if p["workshop_id"] == workshop_id]
    order_ids = {p["id"] for p in procurement_orders}
    procurement_items = [pi for pi in raw_rows.get("procurement_items", []) if pi["order_id"] in order_ids]
    stock_movements = [m for m in raw_rows.get("stock_movements", []) if m["workshop_id"] == workshop_id]
    invoices = [inv for inv in raw_rows.get("invoices", []) if inv["workshop_id"] == workshop_id]
    invoice_ids = {inv["id"] for inv in invoices}
    invoice_lines = [il for il in raw_rows.get("invoice_lines", []) if il["invoice_id"] in invoice_ids]
    invoice_adjustments = [ia for ia in raw_rows.get("invoice_adjustments", []) if ia["workshop_id"] == workshop_id]
    service_feedback = [fb for fb in raw_rows.get("service_feedback", []) if fb["workshop_id"] == workshop_id]
    whatsapp_configs = [wc for wc in raw_rows.get("whatsapp_configs", []) if wc["workshop_id"] == workshop_id]
    message_outbox = [mo for mo in raw_rows.get("message_outbox", []) if mo["workshop_id"] == workshop_id]

    vehicle_ids = {a["vehicle_id"] for a in appointments if a.get("vehicle_id")} | {
        j["vehicle_id"] for j in service_jobs if j.get("vehicle_id")
    }
    vehicles = [v for v in raw_rows.get("vehicles", []) if v["id"] in vehicle_ids]

    branch_user_ids = {
        u["id"] for u in raw_rows.get("users", []) if u.get("workshop_id") == workshop_id
    }
    referenced_user_ids = (
        branch_user_ids
        | {w["owner_id"] for w in workshops if w.get("owner_id")}
        | {v["customer_id"] for v in vehicles if v.get("customer_id")}
        | {a["customer_id"] for a in appointments if a.get("customer_id")}
        | {j["manager_id"] for j in service_jobs if j.get("manager_id")}
        | {t["mechanic_id"] for t in job_tasks if t.get("mechanic_id")}
        | {p["created_by"] for p in procurement_orders if p.get("created_by")}
        | {p["received_by"] for p in procurement_orders if p.get("received_by")}
        | {m["performed_by"] for m in stock_movements if m.get("performed_by")}
        | {inv["customer_id"] for inv in invoices if inv.get("customer_id")}
        | {inv["finalized_by"] for inv in invoices if inv.get("finalized_by")}
        | {ia["created_by"] for ia in invoice_adjustments if ia.get("created_by")}
        | {fb["customer_id"] for fb in service_feedback if fb.get("customer_id")}
        | {fb["reviewed_by"] for fb in service_feedback if fb.get("reviewed_by")}
        | {wc["updated_by"] for wc in whatsapp_configs if wc.get("updated_by")}
        | {mo["recipient_user_id"] for mo in message_outbox if mo.get("recipient_user_id")}
    )
    users = [u for u in raw_rows.get("users", []) if u["id"] in referenced_user_ids]
    notifications = [n for n in raw_rows.get("notifications", []) if n.get("user_id") in branch_user_ids]
    audit_logs = [al for al in raw_rows.get("audit_logs", []) if al.get("user_id") in branch_user_ids]

    return {
        "users": users,
        "workshops": workshops,
        "vehicles": vehicles,
        "appointments": appointments,
        "service_jobs": service_jobs,
        "job_tasks": job_tasks,
        "suppliers": suppliers,
        "inventory_items": inventory_items,
        "procurement_orders": procurement_orders,
        "procurement_items": procurement_items,
        "stock_movements": stock_movements,
        "invoices": invoices,
        "invoice_lines": invoice_lines,
        "invoice_adjustments": invoice_adjustments,
        "service_feedback": service_feedback,
        "whatsapp_configs": whatsapp_configs,
        "notifications": notifications,
        "message_outbox": message_outbox,
        "audit_logs": audit_logs,
    }


def _insert_new_rows(sconn, tbl, rows: list[dict], chunk_size: int = 500) -> int:
    """Insert only rows that do not conflict with any PK or unique constraint in Supabase."""
    inserted = 0
    for i in range(0, len(rows), chunk_size):
        chunk = rows[i : i + chunk_size]
        stmt = pg_insert(tbl).values(chunk).on_conflict_do_nothing()
        res = sconn.execute(stmt)
        if res.rowcount and res.rowcount > 0:
            inserted += res.rowcount
    return inserted


def sync_local_to_supabase(workshop_id: int | None = None) -> dict:
    global _last_sync_info

    if not settings.DATABASE_URL.startswith("sqlite"):
        return {"synced": False, "reason": "Already running directly on remote database."}

    supa_url = _get_supabase_url()
    if not supa_url:
        return {"synced": False, "reason": "SUPABASE_URL is not configured."}

    if not _sync_lock.acquire(blocking=False):
        return {"synced": False, "reason": "Sync already in progress."}

    supa_engine = None
    try:
        supa_engine = create_engine(
            supa_url,
            connect_args={"connect_timeout": 4},
            pool_pre_ping=False,
        )

        # Quick connectivity check
        with supa_engine.connect() as conn:
            conn.execute(text("SELECT 1"))

        # Ensure schema & new columns exist on Supabase
        Base.metadata.create_all(bind=supa_engine)
        with supa_engine.begin() as conn:
            conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS workshop_id INTEGER REFERENCES workshops(id);"))
            conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS display_password VARCHAR(100);"))
            conn.execute(text("ALTER TABLE appointments ADD COLUMN IF NOT EXISTS requested_tasks JSON;"))

        table_rows = _read_local_rows(workshop_id=workshop_id)
        inserted_count = 0

        # Conflict-free insert-only sync into Supabase PostgreSQL (never truncates or duplicates existing rows)
        with supa_engine.begin() as sconn:
            # 1. Insert new users with workshop_id=None first to avoid circular FK with workshops
            user_workshop_updates = []
            if table_rows.get("users"):
                users_tbl = Base.metadata.tables["users"]
                clean_users = []
                for u in table_rows["users"]:
                    u_copy = dict(u)
                    if u_copy.get("workshop_id") is not None:
                        user_workshop_updates.append({"uid": u_copy["id"], "wid": u_copy["workshop_id"]})
                        u_copy["workshop_id"] = None
                    clean_users.append(u_copy)
                inserted_count += _insert_new_rows(sconn, users_tbl, clean_users)

            # 2. Insert workshops and remaining tables in dependency order (ON CONFLICT DO NOTHING)
            for tname in SYNC_TABLE_ORDER:
                if tname == "users":
                    continue
                rows = table_rows.get(tname)
                if rows:
                    tbl = Base.metadata.tables[tname]
                    inserted_count += _insert_new_rows(sconn, tbl, rows)

            # 3. Restore users.workshop_id only if not already set and target workshop exists in Supabase
            for upd in user_workshop_updates:
                sconn.execute(
                    text(
                        "UPDATE users SET workshop_id = :wid "
                        "WHERE id = :uid AND workshop_id IS NULL "
                        "AND EXISTS (SELECT 1 FROM workshops WHERE id = :wid)"
                    ),
                    upd,
                )

            # 4. Reset PostgreSQL sequences so future inserts never collide
            for tname in SYNC_TABLE_ORDER:
                if table_rows.get(tname):
                    sconn.execute(
                        text(
                            f"SELECT setval(pg_get_serial_sequence('{tname}', 'id'), "
                            f"COALESCE((SELECT MAX(id) FROM {tname}), 1), true)"
                        )
                    )

        scope_label = f"Branch #{workshop_id}" if workshop_id is not None else "All branches"
        detail_msg = (
            f"{scope_label}: Synced {inserted_count} new records to Supabase."
            if inserted_count > 0
            else f"{scope_label}: Already up to date (0 new records)."
        )
        _last_sync_info = {
            "last_synced_at": datetime.now(timezone.utc).isoformat(),
            "status": "synced",
            "detail": detail_msg,
            "rows_synced": inserted_count,
        }
        return {"synced": True, **_last_sync_info}
    except Exception as exc:
        _last_sync_info = {
            "last_synced_at": _last_sync_info.get("last_synced_at"),
            "status": "offline",
            "detail": f"Supabase sync skipped ({type(exc).__name__})",
            "rows_synced": 0,
        }
        return {"synced": False, "reason": str(exc)}
    finally:
        if supa_engine is not None:
            supa_engine.dispose()
        _sync_lock.release()
