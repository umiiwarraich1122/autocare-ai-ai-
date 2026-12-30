import threading
import time
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.core.dependencies import get_current_user
from app.models.user import User, UserRole
from app.database.connection import test_database_connection
from app.database.sync_supabase import sync_local_to_supabase, get_last_sync_status
from app.routes.auth import router as auth_router
from app.routes.workshops import router as workshops_router
from app.routes.vehicles import router as vehicles_router
from app.routes.appointments import router as appointments_router
from app.routes.jobs import router as jobs_router
from app.routes.inventory import router as inventory_router
from app.routes.procurement import router as procurement_router
from app.routes.invoices import router as invoices_router
from app.routes.whatsapp import router as whatsapp_router
from app.routes.dashboard import router as dashboard_router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    stop_event = threading.Event()

    def _bg_sync():
        # Wait briefly after startup, then sync every 60s when internet is available
        while not stop_event.wait(60):
            sync_local_to_supabase()

    t = threading.Thread(target=_bg_sync, daemon=True)
    t.start()
    try:
        yield
    finally:
        stop_event.set()


app = FastAPI(
    title="AutoCare AI API",
    description="Intelligent Multi-Branch Workshop Management System — Phase 1 Core Architecture & Operations",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register all Phase 1 Routers
app.include_router(auth_router)
app.include_router(workshops_router)
app.include_router(vehicles_router)
app.include_router(appointments_router)
app.include_router(jobs_router)
app.include_router(inventory_router)
app.include_router(procurement_router)
app.include_router(invoices_router)
app.include_router(whatsapp_router)
app.include_router(dashboard_router)


@app.get("/")
def home():
    return {
        "message": "Welcome to AutoCare AI Backend!",
        "status": "Running",
        "version": "1.0.0",
    }


@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "project": "AutoCare AI",
    }


@app.get("/api/database/health")
def database_health():
    try:
        test_database_connection()
        return {
            "status": "connected",
            "database": "Local SQLite + Auto Supabase Sync",
            "sync": get_last_sync_status(),
        }
    except Exception as error:
        raise HTTPException(
            status_code=503,
            detail=f"Database Error: {type(error).__name__}: {str(error)}",
        )


@app.post("/api/sync/supabase")
def trigger_supabase_sync(current_user: User = Depends(get_current_user)):
    if current_user.role == UserRole.OWNER:
        return sync_local_to_supabase(workshop_id=None)
    if current_user.role == UserRole.MANAGER:
        if not current_user.workshop_id:
            raise HTTPException(status_code=400, detail="Manager is not assigned to a branch.")
        return sync_local_to_supabase(workshop_id=current_user.workshop_id)
    raise HTTPException(status_code=403, detail="Only Super Owner or Branch Manager can sync to cloud.")


@app.get("/api/sync/status")
def supabase_sync_status():
    return get_last_sync_status()
