# AutoCare AI

**Intelligent Multi-Branch Workshop Management & Voice-Enabled Service Tracking System**

Built with **Next.js (React + TypeScript)**, **FastAPI (Python + SQLAlchemy)**, and **Supabase PostgreSQL**.

## Features
- **Super Owner Portal:** Multi-branch administration, branch/staff management, cross-branch analytics, sales forecasting, bounded AI assistant, CSV export, backup snapshots, and WhatsApp/audit logs.
- **Branch Manager Portal:** Daily operational queue with service age, phone/walk-in appointments, walk-in vehicle registration, job & mechanic assignment, branch-scoped inventory, procurement & private supplier receipts, and immutable billing with credit notes/adjustments.
- **Mechanic Workspace:** Assigned jobs, manual & voice-enabled task completion with confirmation, additional repair proposals, inline part consumption linked to tasks, and Gate-In/Gate-Out inspections.
- **Customer Portal:** Vehicle registry, online appointment booking, live service timeline, extra-work approval/rejection, before/after inspection reports, printable/PDF digital invoices, and ratings/disputes.
- **AI Vehicle Inspections:** 4-angle Gate-In & Gate-Out photo capture, YOLOv8 damage candidate overlays, human review controls, and side-by-side before/after comparison reports.

## Quick Setup

### 1. Backend (FastAPI + Supabase PostgreSQL)
```powershell
cd backend
copy .env.example .env
# Edit .env with your Supabase DATABASE_URL and SECRET_KEY
.\.venv\Scripts\python.exe -m app.database.init_db
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

### 2. Frontend (Next.js)
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.
