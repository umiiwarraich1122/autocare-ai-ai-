-- AutoCare AI — Complete Supabase PostgreSQL Schema
-- Generated directly from SQLAlchemy models (11 ENUMs, 19 tables, indexes)

-- 1. ENUM TYPES
DO $$ BEGIN CREATE TYPE userrole AS ENUM ('OWNER', 'MANAGER', 'EMPLOYEE', 'CUSTOMER', 'STAFF'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE deliverystatus AS ENUM ('QUEUED', 'SENT', 'FAILED', 'FALLBACK_PORTAL'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE notificationtype AS ENUM ('APPOINTMENT', 'JOB_UPDATE', 'APPROVAL_REQUEST', 'INVOICE', 'INVENTORY_ALERT', 'SYSTEM'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE appointmentstatus AS ENUM ('REQUESTED', 'CONFIRMED', 'RESCHEDULED', 'REJECTED', 'CANCELLED', 'COMPLETED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE appointmentsource AS ENUM ('ONLINE', 'WALK_IN', 'PHONE'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE procurementstatus AS ENUM ('DRAFT', 'ORDERED', 'RECEIVED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE jobstatus AS ENUM ('CHECKED_IN', 'IN_PROGRESS', 'WAITING_APPROVAL', 'READY_FOR_BILLING', 'COMPLETED', 'RELEASED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE invoicestatus AS ENUM ('DRAFT', 'FINALIZED', 'ADJUSTED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE taskstatus AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'BLOCKED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE invoicelinetype AS ENUM ('SERVICE', 'PART', 'LABOR', 'DISCOUNT'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE movementtype AS ENUM ('PURCHASE_RECEIPT', 'CONSUMPTION', 'RETURN', 'ADJUSTMENT', 'TRANSFER'); EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 2. TABLES
CREATE TABLE IF NOT EXISTS users (
	id SERIAL NOT NULL, 
	full_name VARCHAR(100) NOT NULL, 
	workshop_name VARCHAR(150) NOT NULL, 
	email VARCHAR(150) NOT NULL, 
	phone VARCHAR(20) NOT NULL, 
	hashed_password VARCHAR(255) NOT NULL, 
	role userrole NOT NULL, 
	workshop_id INTEGER, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS workshops (
	id SERIAL NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	address TEXT, 
	city VARCHAR(100), 
	state VARCHAR(100), 
	phone VARCHAR(20), 
	email VARCHAR(150), 
	operating_hours VARCHAR(200), 
	owner_id INTEGER NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(owner_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
	id SERIAL NOT NULL, 
	user_id INTEGER, 
	action VARCHAR(100) NOT NULL, 
	entity_type VARCHAR(50) NOT NULL, 
	entity_id INTEGER, 
	old_values TEXT, 
	new_values TEXT, 
	ip_address VARCHAR(45), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS message_outbox (
	id SERIAL NOT NULL, 
	workshop_id INTEGER, 
	recipient_user_id INTEGER NOT NULL, 
	destination_phone VARCHAR(30), 
	channel VARCHAR(30) NOT NULL, 
	message_type VARCHAR(50) NOT NULL, 
	reference_type VARCHAR(50), 
	reference_id INTEGER, 
	payload_summary TEXT NOT NULL, 
	delivery_status deliverystatus NOT NULL, 
	retry_count INTEGER NOT NULL, 
	provider_message_id VARCHAR(150), 
	error_detail TEXT, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(workshop_id) REFERENCES workshops (id), 
	FOREIGN KEY(recipient_user_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS notifications (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	message TEXT NOT NULL, 
	notification_type notificationtype NOT NULL, 
	reference_id INTEGER, 
	reference_type VARCHAR(50), 
	is_read BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS suppliers (
	id SERIAL NOT NULL, 
	workshop_id INTEGER NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	contact_person VARCHAR(100), 
	phone VARCHAR(20), 
	email VARCHAR(150), 
	address TEXT, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(workshop_id) REFERENCES workshops (id)
);

CREATE TABLE IF NOT EXISTS vehicles (
	id SERIAL NOT NULL, 
	registration_number VARCHAR(30) NOT NULL, 
	make VARCHAR(50) NOT NULL, 
	model VARCHAR(50) NOT NULL, 
	year INTEGER, 
	color VARCHAR(30), 
	vin_number VARCHAR(50), 
	customer_id INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(customer_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS whatsapp_configs (
	id SERIAL NOT NULL, 
	workshop_id INTEGER NOT NULL, 
	provider VARCHAR(50) NOT NULL, 
	is_enabled BOOLEAN NOT NULL, 
	phone_number_id VARCHAR(100), 
	business_account_id VARCHAR(100), 
	template_namespace VARCHAR(100), 
	fallback_to_portal BOOLEAN NOT NULL, 
	updated_by INTEGER, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	UNIQUE (workshop_id), 
	FOREIGN KEY(workshop_id) REFERENCES workshops (id), 
	FOREIGN KEY(updated_by) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS appointments (
	id SERIAL NOT NULL, 
	customer_id INTEGER NOT NULL, 
	vehicle_id INTEGER NOT NULL, 
	workshop_id INTEGER NOT NULL, 
	preferred_date DATE NOT NULL, 
	preferred_time TIME WITHOUT TIME ZONE, 
	service_description TEXT NOT NULL, 
	status appointmentstatus NOT NULL, 
	source appointmentsource NOT NULL, 
	manager_notes TEXT, 
	rejection_reason TEXT, 
	rescheduled_date DATE, 
	rescheduled_time TIME WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(customer_id) REFERENCES users (id), 
	FOREIGN KEY(vehicle_id) REFERENCES vehicles (id), 
	FOREIGN KEY(workshop_id) REFERENCES workshops (id)
);

CREATE TABLE IF NOT EXISTS inventory_items (
	id SERIAL NOT NULL, 
	workshop_id INTEGER NOT NULL, 
	name VARCHAR(200) NOT NULL, 
	sku VARCHAR(50), 
	category VARCHAR(100), 
	unit_of_measure VARCHAR(30), 
	quantity_on_hand INTEGER NOT NULL, 
	reserved_quantity INTEGER NOT NULL, 
	reorder_threshold INTEGER NOT NULL, 
	buying_price NUMERIC(12, 2), 
	selling_price NUMERIC(12, 2), 
	supplier_id INTEGER, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(workshop_id) REFERENCES workshops (id), 
	FOREIGN KEY(supplier_id) REFERENCES suppliers (id)
);

CREATE TABLE IF NOT EXISTS procurement_orders (
	id SERIAL NOT NULL, 
	workshop_id INTEGER NOT NULL, 
	supplier_id INTEGER NOT NULL, 
	status procurementstatus NOT NULL, 
	invoice_reference VARCHAR(100), 
	receipt_filename VARCHAR(255), 
	receipt_content_type VARCHAR(100), 
	total_amount NUMERIC(14, 2), 
	notes TEXT, 
	created_by INTEGER NOT NULL, 
	received_by INTEGER, 
	order_date DATE, 
	received_date DATE, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(workshop_id) REFERENCES workshops (id), 
	FOREIGN KEY(supplier_id) REFERENCES suppliers (id), 
	FOREIGN KEY(created_by) REFERENCES users (id), 
	FOREIGN KEY(received_by) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS procurement_items (
	id SERIAL NOT NULL, 
	order_id INTEGER NOT NULL, 
	item_id INTEGER NOT NULL, 
	quantity_ordered INTEGER NOT NULL, 
	quantity_received INTEGER, 
	unit_price NUMERIC(12, 2) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(order_id) REFERENCES procurement_orders (id), 
	FOREIGN KEY(item_id) REFERENCES inventory_items (id)
);

CREATE TABLE IF NOT EXISTS service_jobs (
	id SERIAL NOT NULL, 
	appointment_id INTEGER, 
	vehicle_id INTEGER NOT NULL, 
	workshop_id INTEGER NOT NULL, 
	manager_id INTEGER, 
	status jobstatus NOT NULL, 
	check_in_time TIMESTAMP WITH TIME ZONE, 
	check_out_time TIMESTAMP WITH TIME ZONE, 
	notes TEXT, 
	symptoms TEXT, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(appointment_id) REFERENCES appointments (id), 
	FOREIGN KEY(vehicle_id) REFERENCES vehicles (id), 
	FOREIGN KEY(workshop_id) REFERENCES workshops (id), 
	FOREIGN KEY(manager_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS invoices (
	id SERIAL NOT NULL, 
	invoice_number VARCHAR(50) NOT NULL, 
	job_id INTEGER NOT NULL, 
	workshop_id INTEGER NOT NULL, 
	customer_id INTEGER NOT NULL, 
	status invoicestatus NOT NULL, 
	subtotal NUMERIC(14, 2), 
	discount_amount NUMERIC(14, 2), 
	tax_rate NUMERIC(5, 2), 
	tax_amount NUMERIC(14, 2), 
	total_amount NUMERIC(14, 2), 
	notes TEXT, 
	finalized_by INTEGER, 
	finalized_at TIMESTAMP WITH TIME ZONE, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(job_id) REFERENCES service_jobs (id), 
	FOREIGN KEY(workshop_id) REFERENCES workshops (id), 
	FOREIGN KEY(customer_id) REFERENCES users (id), 
	FOREIGN KEY(finalized_by) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS job_tasks (
	id SERIAL NOT NULL, 
	job_id INTEGER NOT NULL, 
	description TEXT NOT NULL, 
	mechanic_id INTEGER, 
	status taskstatus NOT NULL, 
	priority INTEGER, 
	is_additional BOOLEAN, 
	customer_approved BOOLEAN, 
	estimated_cost NUMERIC(12, 2), 
	actual_cost NUMERIC(12, 2), 
	notes TEXT, 
	completion_method VARCHAR(20), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(job_id) REFERENCES service_jobs (id), 
	FOREIGN KEY(mechanic_id) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS service_feedback (
	id SERIAL NOT NULL, 
	job_id INTEGER NOT NULL, 
	workshop_id INTEGER NOT NULL, 
	customer_id INTEGER NOT NULL, 
	rating INTEGER NOT NULL, 
	comment TEXT, 
	has_dispute BOOLEAN NOT NULL, 
	disputed_item VARCHAR(300), 
	dispute_status VARCHAR(30) NOT NULL, 
	manager_resolution_note TEXT, 
	reviewed_by INTEGER, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(), 
	PRIMARY KEY (id), 
	FOREIGN KEY(job_id) REFERENCES service_jobs (id), 
	FOREIGN KEY(workshop_id) REFERENCES workshops (id), 
	FOREIGN KEY(customer_id) REFERENCES users (id), 
	FOREIGN KEY(reviewed_by) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS invoice_adjustments (
	id SERIAL NOT NULL, 
	invoice_id INTEGER NOT NULL, 
	workshop_id INTEGER NOT NULL, 
	adjustment_type VARCHAR(30) NOT NULL, 
	amount NUMERIC(14, 2) NOT NULL, 
	reason TEXT NOT NULL, 
	created_by INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(invoice_id) REFERENCES invoices (id), 
	FOREIGN KEY(workshop_id) REFERENCES workshops (id), 
	FOREIGN KEY(created_by) REFERENCES users (id)
);

CREATE TABLE IF NOT EXISTS invoice_lines (
	id SERIAL NOT NULL, 
	invoice_id INTEGER NOT NULL, 
	description VARCHAR(300) NOT NULL, 
	line_type invoicelinetype NOT NULL, 
	quantity NUMERIC(10, 2), 
	unit_price NUMERIC(12, 2) NOT NULL, 
	total_price NUMERIC(14, 2) NOT NULL, 
	job_task_id INTEGER, 
	inventory_item_id INTEGER, 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(invoice_id) REFERENCES invoices (id), 
	FOREIGN KEY(job_task_id) REFERENCES job_tasks (id), 
	FOREIGN KEY(inventory_item_id) REFERENCES inventory_items (id)
);

CREATE TABLE IF NOT EXISTS stock_movements (
	id SERIAL NOT NULL, 
	item_id INTEGER NOT NULL, 
	workshop_id INTEGER NOT NULL, 
	job_task_id INTEGER, 
	movement_type movementtype NOT NULL, 
	quantity INTEGER NOT NULL, 
	previous_quantity INTEGER, 
	new_quantity INTEGER, 
	reference_note TEXT, 
	performed_by INTEGER NOT NULL, 
	idempotency_key VARCHAR(100), 
	created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(item_id) REFERENCES inventory_items (id), 
	FOREIGN KEY(workshop_id) REFERENCES workshops (id), 
	FOREIGN KEY(job_task_id) REFERENCES job_tasks (id), 
	FOREIGN KEY(performed_by) REFERENCES users (id), 
	UNIQUE (idempotency_key)
);

-- 3. DEFERRED CIRCULAR FOREIGN KEY (users.workshop_id -> workshops.id)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_users_workshop_id'
    ) THEN
        ALTER TABLE users
            ADD CONSTRAINT fk_users_workshop_id
            FOREIGN KEY (workshop_id) REFERENCES workshops (id);
    END IF;
END $$;

-- 4. INDEXES
CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email);
CREATE INDEX IF NOT EXISTS ix_users_id ON users (id);
CREATE INDEX IF NOT EXISTS ix_workshops_id ON workshops (id);
CREATE INDEX IF NOT EXISTS ix_audit_logs_id ON audit_logs (id);
CREATE INDEX IF NOT EXISTS ix_message_outbox_id ON message_outbox (id);
CREATE INDEX IF NOT EXISTS ix_notifications_id ON notifications (id);
CREATE INDEX IF NOT EXISTS ix_suppliers_id ON suppliers (id);
CREATE INDEX IF NOT EXISTS ix_vehicles_id ON vehicles (id);
CREATE UNIQUE INDEX IF NOT EXISTS ix_vehicles_registration_number ON vehicles (registration_number);
CREATE INDEX IF NOT EXISTS ix_whatsapp_configs_id ON whatsapp_configs (id);
CREATE INDEX IF NOT EXISTS ix_appointments_id ON appointments (id);
CREATE INDEX IF NOT EXISTS ix_inventory_items_id ON inventory_items (id);
CREATE INDEX IF NOT EXISTS ix_procurement_orders_id ON procurement_orders (id);
CREATE INDEX IF NOT EXISTS ix_procurement_items_id ON procurement_items (id);
CREATE INDEX IF NOT EXISTS ix_service_jobs_id ON service_jobs (id);
CREATE INDEX IF NOT EXISTS ix_invoices_id ON invoices (id);
CREATE UNIQUE INDEX IF NOT EXISTS ix_invoices_invoice_number ON invoices (invoice_number);
CREATE INDEX IF NOT EXISTS ix_job_tasks_id ON job_tasks (id);
CREATE INDEX IF NOT EXISTS ix_service_feedback_id ON service_feedback (id);
CREATE INDEX IF NOT EXISTS ix_invoice_adjustments_id ON invoice_adjustments (id);
CREATE INDEX IF NOT EXISTS ix_invoice_lines_id ON invoice_lines (id);
CREATE INDEX IF NOT EXISTS ix_stock_movements_id ON stock_movements (id);
