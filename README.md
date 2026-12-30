# AutoCare AI

**Intelligent Multi-Branch Workshop Management & Service Tracking System**

Built with **Next.js (React + TypeScript)**, **FastAPI (Python + SQLAlchemy)**, **Local SQLite (`autocare_local.db`)**, and **Automatic Supabase PostgreSQL Cloud Sync**.

---

## Core Architecture & Cloud Sync
- **Fast Local-First Database:** Runs primarily on local SQLite (`autocare_local.db`) for instant response times across all dashboards, tables, and forms.
- **Automatic & On-Demand Supabase Sync:**
  - Background sync runs every **60 seconds** when internet connectivity is available and skips gracefully when offline.
  - Top-header **Sync Cloud** button (with live `Uploading...` spinner) lets **Super Owners** sync all branches and **Branch Managers** sync their own branch.
  - Uses conflict-free insert-only syncing (`ON CONFLICT DO NOTHING`) so existing Supabase records are never duplicated or overwritten.

---

## Role-Based Portals & Features

### 1. Super Owner Portal
- **Executive Analytics:** Multi-branch KPIs with `Daily`, `Weekly`, `Monthly`, and `All-Time` filters, Invoiced Sales, Purchasing totals, and separated New vs. Returning Customer Retention metrics.
- **Branch-Wise Oversight:** Drill down into any branch's **Inventory & Stock** (stock levels, low-stock alerts, consumption) and **Procurement** orders.
- **Branch & Manager Provisioning:** Create new branches with scoped manager credentials (`<name>.manager.<branch>@gmail.com`), export CSV summaries, download JSON backups, and inspect audit logs.
- **AutoCare Chatbot Sidebar:** Right-side docked analytics assistant drawer for quick queries on branch sales, low-stock alerts, and customer retention.

### 2. Branch Manager Portal
- **Walk-In "New Car" Check-In (`/dashboard/new-car`):** Register physical walk-in vehicles (car name, registration number, model year), create Car Owner login credentials, add multiple tasks, and assign a mechanic in one step. Added cars appear in a live table with an **Add New Car** button below.
- **Appointment Queue & Staff Assignment:** Confirm/reject/delete customer appointments, check in vehicles, and assign branch staff/mechanics.
- **Branch Staff Management:** View staff emails & passwords, create scoped mechanic/staff accounts, and delete departing staff.
- **Inventory & Procurement:** Branch-scoped stock tracking, manual/catalog purchase orders, and automatic inventory updates when orders are marked **Received**.

### 3. Mechanic Workspace
- **Task-Wise Execution:** View assigned jobs and complete tasks with **Yellow Done** (log spare part usage, keeps task in progress) and **Green Done** (marks task complete and updates customer timeline).
- **Additional Repair Proposals:** Propose extra repairs (`Approval Sent (In Progress)`) that appear in the **Approval** tab and update to `Approved · In Progress` or `Rejected` based on the customer's decision.
- **Extra Work Billing & Release:** Add manual service charges before finalizing bills, view/print/save PDF invoices, and mark completed vehicles as **Released**.

### 4. Customer (Car Owner) Portal
- **Online & Walk-In Access:** Book service appointments with car name, registration number, and task list — or log in with credentials created by the Branch Manager at walk-in check-in.
- **Live Tracking & Approvals:** View task-by-task progress, approve or reject additional repair proposals, inspect before/after Gate-In/Gate-Out reports, and view/download PDF bills.

---

## Standardized Branch Email Format
All branch-scoped accounts follow a compulsory naming convention (with live previews in the UI):
- **Car Owners & Mechanics / Staff:** `<name>.<branch>@gmail.com` (e.g., `umair.gujrat@gmail.com`)
- **Branch Managers:** `<name>.manager.<branch>@gmail.com` (e.g., `hassan.manager.gujrat@gmail.com`)

---

## Quick Setup

### 1. Backend (FastAPI + Local SQLite + Supabase Sync)
```powershell
cd backend
copy .env.example .env
# Configure DATABASE_URL=sqlite:///./autocare_local.db and SUPABASE_URL in .env
.\.venv\Scripts\python.exe -m app.database.init_db
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### 2. Frontend (Next.js)
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.
