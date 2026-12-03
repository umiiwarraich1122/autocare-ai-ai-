from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.database.connection import test_database_connection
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


app = FastAPI(
    title="AutoCare AI API",
    description="Intelligent Multi-Branch Workshop Management System — Phase 1 Core Architecture & Operations",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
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
            "database": "Supabase PostgreSQL",
        }
    except Exception as error:
        raise HTTPException(
            status_code=503,
            detail=f"Database Error: {type(error).__name__}: {str(error)}",
        )
