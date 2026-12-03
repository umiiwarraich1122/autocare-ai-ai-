-- AutoCare AI — Phase 1 Documented PostgreSQL Migration
-- Author: Amna Iqbal (23011519-004)
-- Description: Multi-branch workshop schema, branch-scoped inventory,
-- procurement ledger, billing, WhatsApp outbox/fallback, and audit trail.

-- Note: Safe additive migration on top of existing users table.
ALTER TABLE users ADD COLUMN IF NOT EXISTS workshop_id INTEGER;

-- All core tables are created and kept in sync via SQLAlchemy Base.metadata.create_all()
-- Entities:
--   1. workshops (multi-branch profiles & owner scope)
--   2. users (owner, manager, employee, customer, staff with branch foreign key)
--   3. vehicles (customer vehicle registry)
--   4. appointments (requested, confirmed, rescheduled, rejected, cancelled, completed)
--   5. service_jobs & job_tasks (state machine + additional work customer approvals)
--   6. inventory_items & stock_movements (branch-scoped stock + idempotency + audit trail)
--   7. suppliers, procurement_orders, procurement_items (draft -> received goods receipt)
--   8. invoices & invoice_lines (draft -> immutable finalized invoice)
--   9. whatsapp_configs & message_outbox (Meta Cloud API config + portal fallback)
--  10. notifications & audit_logs (immutable operational audit history)
