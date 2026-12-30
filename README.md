# AutoCare AI

**Intelligent Multi-Branch Automotive Workshop Management & Service Tracking System**

AutoCare AI is a full-stack, multi-branch workshop operations platform designed for **Super Owners**, **Branch Managers**, **Mechanics / Staff**, and **Car Owners**. It combines a fast local-first **SQLite** database with **conflict-free automatic & on-demand Supabase PostgreSQL cloud synchronization**, role-based operational dashboards, real-time job/task tracking, inventory & procurement control, and digital PDF billing.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | Next.js (App Router), React, TypeScript, Tailwind CSS, Lucide Icons |
| **Backend** | FastAPI (Python), SQLAlchemy ORM, Pydantic, JWT + Argon2 (`pwdlib`) |
| **Primary Database** | Local SQLite (`autocare_local.db`) for sub-50ms local performance |
| **Cloud Database** | Supabase PostgreSQL (Automatic 60s background sync + On-Demand Sync) |
| **Testing** | Pytest (Backend Security, Isolation & E2E Flow), TypeScript (`tsc --noEmit`) |

---

## System Architecture

```mermaid
flowchart LR
    UI["Next.js Frontend (3000 / 3001)"] --> API["FastAPI Backend (8000)"]
    API --> SQLite["Local SQLite (autocare_local.db)"]
    API -->|"Auto 60s + Sync Cloud Button\n(ON CONFLICT DO NOTHING)"| Supa["Supabase PostgreSQL"]
```

### Local-First + Conflict-Free Cloud Sync
- **Instant Local Speed:** All dashboard reads and operational writes run directly against local SQLite (`autocare_local.db`) so pages, modals, and buttons respond immediately even without internet access.
- **Automatic Background Sync:** A FastAPI `lifespan` background worker checks connectivity every **60 seconds** and syncs new records to Supabase PostgreSQL automatically, skipping gracefully when offline.
- **Top-Header `Sync Cloud` Button (with Uploading Indicator):**
  - Available in the top header for **Super Owners** (syncs all branches) and **Branch Managers** (syncs only their assigned branch).
  - Displays a live `Uploading...` spinner (`cursor-wait`) until the sync completes and reports the exact number of newly synced records.
- **Conflict-Free Insert-Only Sync:** Uses PostgreSQL `ON CONFLICT DO NOTHING` across all 19 tables so records already saved in Supabase are never duplicated, overwritten, or deleted.

---

## Role-Based Portals & Implemented Features

### 1. Super Owner Command Center (`owner`)
- **Executive KPI Analytics:** View cross-branch or single-branch metrics across `Daily`, `Weekly`, `Monthly`, and `All-Time` periods, including **Invoiced Sales**, **Purchasing**, and separated **New vs. Returning Customer Retention**.
- **Branch & Manager Provisioning:** Create new branches with scoped manager credentials (`<name>.manager.<branch>@gmail.com`), edit branch details, and toggle active status.
- **Branch-Wise Inventory & Procurement Drill-Down:** Select any branch inside **Inventory & Stock** or **Procurement** to inspect its stock levels, low-stock alerts, consumption history, and purchase orders.
- **Right-Side AutoCare Chatbot Sidebar:** Full-height docked analytics assistant drawer on the right side for quick executive queries on branch sales, low-stock alerts, and customer retention.
- **Exports & Audit:** Export branch summary CSVs, download full JSON backup snapshots, and review system audit logs.

### 2. Branch Manager Portal (`manager`)
- **Walk-In "New Car" Check-In (`/dashboard/new-car`):**
  - Dedicated **New Car** tab in the left sidebar next to **Appointments**.
  - Register physically arriving vehicles (car name, registration number, model year), create Car Owner login credentials, add multiple tasks, and assign a mechanic in one step.
  - Displays a live **Branch Cars** table showing each added car as a row (Job #, Car & Number, Owner Name + Login Email & Password, Mechanic, Tasks, Status) with an **Add New Car** button below.
- **Appointment Queue & Check-In:** Confirm, reject, or delete customer appointments, check in vehicles (idempotent), and assign branch staff/mechanics.
- **Branch Staff Management:** View staff emails and temporary passwords, create scoped mechanic/inspection accounts, and delete departing staff.
- **Inventory & Procurement:** Manage branch-scoped spare parts, create manual or catalog purchase orders, and automatically increment branch inventory when orders are marked **Received**.

### 3. Mechanic Workspace (`employee` / `staff`)
- **Task-Wise Execution:** View assigned jobs and tasks, log spare part usage with **Yellow Done** (deducts inventory, updates bill, keeps task in progress), and mark tasks complete with **Green Done** (updates customer live timeline).
- **Additional Repair Proposals & Approval Flow:**
  - Propose extra repairs (`Approval Sent (In Progress)`) with estimated costs.
  - Proposals remain visible in the **Approval** filter tab and update dynamically to `Approved · In Progress` or `Rejected` based on the Car Owner's decision.
- **Extra Work Billing & Vehicle Release:** Add manual service charges before finalizing bills, view/print/save PDF invoices, and mark completed vehicles as **Released**.

### 4. Customer / Car Owner Portal (`customer`)
- **Online Booking & Walk-In Access:** Book service appointments by entering car name, registration number, branch, and task list — or log in directly using credentials created by the Branch Manager during walk-in check-in.
- **Live Service Tracking & Approvals:** Track individual task statuses in real time, approve or reject mechanic additional repair proposals, view spare parts consumed, inspect before/after Gate-In/Gate-Out reports, and print/save PDF bills.

---

## Compulsory Branch Email Convention

All branch-scoped accounts enforce a standardized email format (with live previews in all creation forms):

| Role | Format | Example (Gujrat Branch) |
| :--- | :--- | :--- |
| **Car Owner (Walk-In)** | `<name>.<branch>@gmail.com` | `umair.gujrat@gmail.com` |
| **Mechanic / Staff** | `<name>.<branch>@gmail.com` | `usman.gujrat@gmail.com` |
| **Branch Manager** | `<name>.manager.<branch>@gmail.com` | `hassan.manager.gujrat@gmail.com` |

---

## Key Backend Endpoints

| Area | Endpoints |
| :--- | :--- |
| **Auth & Users** | `POST /auth/login`, `POST /auth/register`, `GET /auth/me` |
| **Workshops & Staff** | `GET /workshops`, `POST /workshops`, `GET /workshops/{id}/staff`, `POST /workshops/staff`, `DELETE /workshops/staff/{id}` |
| **Appointments** | `GET /appointments`, `POST /appointments`, `PATCH /appointments/{id}/decision`, `DELETE /appointments/{id}` |
| **Service Jobs & Walk-In** | `GET /jobs`, `POST /jobs`, `POST /jobs/walk-in`, `POST /jobs/{id}/tasks`, `PATCH /jobs/tasks/{id}`, `POST /jobs/tasks/{id}/approve`, `PATCH /jobs/{id}/status` |
| **Inventory & Procurement** | `GET /inventory`, `POST /inventory/consume`, `GET /procurement/orders`, `POST /procurement/orders`, `POST /procurement/orders/{id}/receive` |
| **Billing & Invoices** | `GET /invoices`, `GET /invoices/by-job/{job_id}`, `POST /invoices/{id}/adjust`, `POST /invoices/{id}/finalize` |
| **Cloud Sync & Health** | `POST /api/sync/supabase`, `GET /api/sync/status`, `GET /api/database/health` |

---

## Quick Setup & Running Locally

### 1. Backend (FastAPI + Local SQLite + Supabase Sync)
```powershell
cd backend
copy .env.example .env
# Configure DATABASE_URL=sqlite:///./autocare_local.db and optional SUPABASE_URL in .env
.\.venv\Scripts\python.exe -m app.database.init_db
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### 2. Frontend (Next.js)
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` (and `http://127.0.0.1:8000/docs` for Swagger API docs).

---

## Verification & Testing

```powershell
# Backend security, isolation & end-to-end tests
cd backend
.\.venv\Scripts\python.exe -m pytest -q

# Frontend TypeScript check
cd frontend
npx tsc --noEmit
```
