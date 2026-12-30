export type UserRole = "owner" | "manager" | "employee" | "customer" | "staff";

export interface User {
  id: number;
  full_name: string;
  workshop_name: string;
  email: string;
  phone: string;
  role: UserRole;
  workshop_id?: number | null;
  display_password?: string | null;
  is_active: boolean;
  created_at?: string;
}

export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface Workshop {
  id: number;
  name: string;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  phone?: string | null;
  email?: string | null;
  operating_hours?: string | null;
  owner_id: number;
  is_active: boolean;
  manager_email?: string | null;
  manager_password?: string | null;
  created_at: string;
}

export interface Vehicle {
  id: number;
  registration_number: string;
  make: string;
  model: string;
  year?: number | null;
  color?: string | null;
  vin_number?: string | null;
  customer_id: number;
  created_at: string;
}

export interface Appointment {
  id: number;
  customer_id: number;
  vehicle_id: number;
  workshop_id: number;
  preferred_date: string;
  preferred_time?: string | null;
  service_description: string;
  tasks?: string[] | null;
  status: "requested" | "confirmed" | "rescheduled" | "rejected" | "cancelled" | "completed";
  source: "online" | "walk_in" | "phone";
  manager_notes?: string | null;
  rejection_reason?: string | null;
  rescheduled_date?: string | null;
  rescheduled_time?: string | null;
  created_at: string;
  customer_name?: string | null;
  vehicle_label?: string | null;
  workshop_name?: string | null;
}

export interface JobTask {
  id: number;
  job_id: number;
  description: string;
  mechanic_id?: number | null;
  mechanic_name?: string | null;
  status: "pending" | "in_progress" | "completed" | "blocked" | "cancelled";
  priority: number;
  is_additional: boolean;
  customer_approved?: boolean | null;
  estimated_cost?: number | string | null;
  actual_cost?: number | string | null;
  notes?: string | null;
  completion_method?: string | null;
  created_at: string;
}

export interface ServiceJob {
  id: number;
  appointment_id?: number | null;
  vehicle_id: number;
  workshop_id: number;
  manager_id?: number | null;
  status: "checked_in" | "in_progress" | "waiting_approval" | "ready_for_billing" | "completed" | "released";
  check_in_time?: string | null;
  check_out_time?: string | null;
  notes?: string | null;
  symptoms?: string | null;
  created_at: string;
  updated_at?: string | null;
  vehicle_label?: string | null;
  customer_name?: string | null;
  workshop_name?: string | null;
  tasks: JobTask[];
  parts_used?: Array<{
    task_id?: number;
    item_id?: number;
    name: string;
    quantity: number;
    unit_price: string | number;
    total_price: string | number;
  }>;
  invoice_id?: number | null;
  invoice_total?: string | number | null;
}

export interface InventoryItem {
  id: number;
  workshop_id: number;
  name: string;
  sku?: string | null;
  category?: string | null;
  unit_of_measure: string;
  quantity_on_hand: number;
  reserved_quantity: number;
  available_quantity: number;
  reorder_threshold: number;
  buying_price: number | string;
  selling_price: number | string;
  supplier_id?: number | null;
  is_low_stock: boolean;
  is_active: boolean;
  created_at: string;
}

export interface StockMovement {
  id: number;
  item_id: number;
  item_name?: string | null;
  workshop_id: number;
  job_task_id?: number | null;
  movement_type: string;
  quantity: number;
  previous_quantity?: number | null;
  new_quantity?: number | null;
  reference_note?: string | null;
  performed_by: number;
  performer_name?: string | null;
  idempotency_key?: string | null;
  created_at: string;
}

export interface Supplier {
  id: number;
  workshop_id: number;
  name: string;
  contact_person?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ProcurementItem {
  id: number;
  order_id: number;
  item_id: number;
  item_name?: string | null;
  quantity_ordered: number;
  quantity_received: number;
  unit_price: number | string;
}

export interface ProcurementOrder {
  id: number;
  workshop_id: number;
  supplier_id: number;
  supplier_name?: string | null;
  status: "draft" | "ordered" | "received" | "cancelled";
  invoice_reference?: string | null;
  receipt_filename?: string | null;
  total_amount: number | string;
  notes?: string | null;
  created_by: number;
  received_by?: number | null;
  order_date?: string | null;
  received_date?: string | null;
  created_at: string;
  items: ProcurementItem[];
}

export interface InvoiceLine {
  id: number;
  invoice_id: number;
  description: string;
  line_type: "service" | "part" | "labor" | "discount";
  quantity: number | string;
  unit_price: number | string;
  total_price: number | string;
}

export interface InvoiceAdjustment {
  id: number;
  invoice_id: number;
  adjustment_type: "credit_note" | "surcharge";
  amount: number | string;
  reason: string;
  created_by: number;
  created_at: string;
}

export interface Invoice {
  id: number;
  invoice_number: string;
  job_id: number;
  workshop_id: number;
  workshop_name?: string | null;
  customer_id: number;
  customer_name?: string | null;
  vehicle_label?: string | null;
  status: "draft" | "finalized" | "adjusted" | "cancelled";
  subtotal: number | string;
  discount_amount: number | string;
  tax_rate: number | string;
  tax_amount: number | string;
  total_amount: number | string;
  notes?: string | null;
  finalized_by?: number | null;
  finalized_at?: string | null;
  created_at: string;
  lines: InvoiceLine[];
  adjustments?: InvoiceAdjustment[];
}

export interface WhatsAppConfig {
  id?: number | null;
  workshop_id: number;
  provider: string;
  is_enabled: boolean;
  phone_number_id?: string | null;
  business_account_id?: string | null;
  template_namespace?: string | null;
  fallback_to_portal: boolean;
  updated_at?: string | null;
}

export interface MessageOutboxItem {
  id: number;
  workshop_id?: number | null;
  recipient_user_id: number;
  destination_phone?: string | null;
  channel: string;
  message_type: string;
  reference_type?: string | null;
  reference_id?: number | null;
  payload_summary: string;
  delivery_status: "queued" | "sent" | "failed" | "fallback_portal";
  retry_count: number;
  error_detail?: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  title: string;
  message: string;
  notification_type: string;
  reference_id?: number | null;
  reference_type?: string | null;
  is_read: boolean;
  created_at: string;
}

export interface BranchSummaryItem {
  workshop_id: number;
  workshop_name: string;
  city?: string | null;
  is_active: boolean;
  total_jobs: number;
  completed_jobs: number;
  active_jobs: number;
  invoiced_revenue: number | string;
  procurement_spend: number | string;
  provisional_operational_balance: number | string;
  low_stock_count: number;
  staff_count: number;
}

export interface DashboardOverview {
  role: string;
  total_workshops: number;
  total_customers: number;
  total_vehicles: number;
  total_appointments: number;
  pending_appointments: number;
  active_jobs: number;
  completed_jobs: number;
  ready_for_billing_jobs: number;
  low_stock_alerts: number;
  total_invoiced_revenue: number | string;
  total_procurement_spend: number | string;
  provisional_operational_balance: number | string;
  branch_comparison: BranchSummaryItem[];
  recent_jobs: Array<{
    id: number;
    customer?: string;
    vehicle?: string;
    branch?: string;
    service?: string;
    status: string;
    created_at?: string;
    invoice_id?: number | null;
    invoice_total?: string | number | null;
    parts_used?: Array<{
      name: string;
      quantity: number;
      unit_price: string | number;
      total_price: string | number;
    }>;
    pending_additional_tasks?: Array<{
      id: number;
      description: string;
      estimated_cost: string | number;
    }>;
    tasks?: Array<{
      id: number;
      description: string;
      status: string;
      is_additional: boolean;
      customer_approved?: boolean | null;
    }>;
  }>;
  recent_appointments: Array<{
    id: number;
    customer?: string;
    vehicle?: string;
    preferred_date: string;
    status: string;
    service_description: string;
  }>;
}

export interface AuditLogEntry {
  id: number;
  user_id?: number | null;
  actor_name: string;
  actor_role?: string | null;
  action: string;
  entity_type: string;
  entity_id?: number | null;
  old_values?: string | null;
  new_values?: string | null;
  created_at: string;
}

export interface StockSignalItem {
  item_id: number;
  item_name: string;
  workshop_name: string;
  quantity_on_hand: number;
  reorder_threshold: number;
  avg_daily_usage?: number | null;
  estimated_days_remaining?: number | null;
  estimated_days_min?: number | null;
  estimated_days_max?: number | null;
  lead_time_days: number;
  evidence_status: "sufficient" | "insufficient_evidence";
  recommendation: string;
}

export interface ForecastHistoryPoint {
  label: string;
  sales: number | string;
}

export interface SalesForecastSummary {
  horizon_days: number;
  forecast_start_date?: string | null;
  forecast_end_date?: string | null;
  recent_period_sales: number | string;
  projected_next_period_sales: number | string;
  naive_baseline_sales?: number | string;
  baseline_method: string;
  validation_mae?: number | string | null;
  naive_validation_mae?: number | string | null;
  validation_smape_pct?: number | null;
  history_points?: ForecastHistoryPoint[];
  is_low_data: boolean;
  warning?: string | null;
}

export interface BranchAnalyticsDetail {
  workshop_id: number;
  workshop_name: string;
  city?: string | null;
  is_active: boolean;
  staff_count: number;
  vehicles_received: number;
  jobs_opened: number;
  jobs_completed: number;
  vehicles_released: number;
  cancellations: number;
  invoiced_sales: number | string;
  discounts_given: number | string;
  procurement_spend: number | string;
  provisional_operational_balance: number | string;
  low_stock_count: number;
  is_low_data: boolean;
}

export interface OwnerAnalyticsResponse {
  period: string;
  period_label: string;
  service_category?: string;
  total_branches: number;
  active_branches: number;
  total_staff: number;
  vehicles_received: number;
  jobs_opened: number;
  jobs_completed: number;
  vehicles_released: number;
  new_customers: number;
  returning_customers: number;
  repeat_vehicles: number;
  repeat_customers: number;
  invoiced_sales: number | string;
  discounts_given: number | string;
  cancellations: number;
  procurement_spend: number | string;
  provisional_operational_balance: number | string;
  balance_disclaimer: string;
  branches: BranchAnalyticsDetail[];
  sales_forecast: SalesForecastSummary;
  stock_signals: StockSignalItem[];
}

export interface AssistantQueryResponse {
  supported: boolean;
  intent: string;
  answer: string;
  metrics?: Record<string, string | number> | null;
  suggestions: string[];
}

export interface ServiceFeedback {
  id: number;
  job_id: number;
  workshop_id: number;
  customer_id: number;
  customer_name?: string | null;
  rating: number;
  comment?: string | null;
  has_dispute: boolean;
  disputed_item?: string | null;
  dispute_status: "none" | "pending_review" | "reviewed" | "resolved";
  manager_resolution_note?: string | null;
  reviewed_by?: number | null;
  created_at: string;
}

export interface ManagerOperationalQueue {
  expected_arrivals: Array<{
    appointment_id: number;
    customer_name: string;
    vehicle_label: string;
    preferred_date: string;
    status: string;
    service_description: string;
  }>;
  active_queue: Array<{
    job_id: number;
    workshop_id: number;
    customer_name: string;
    vehicle_label: string;
    status: string;
    service_age: string;
    age_minutes: number;
    tasks_total: number;
    tasks_completed: number;
    pending_approvals: number;
  }>;
  mechanic_workload: Array<{
    mechanic_id: number;
    mechanic_name: string;
    workshop_id: number;
    open_tasks: number;
    completed_tasks: number;
  }>;
  summary: {
    expected_arrivals_count: number;
    occupied_slots: number;
    waiting_approval_count: number;
    ready_for_billing_count: number;
  };
}

// ==========================================
// MODULE 5: AI VEHICLE INSPECTION TYPES
// ==========================================
export type InspectionAngle = "front" | "rear" | "left_side" | "right_side";
export type InspectionPhase = "gate_in" | "gate_out";
export type DamageClass = "scratch" | "dent" | "paint_damage";

export interface AIDetectionBox {
  id: string;
  damage_class: DamageClass;
  label: string;
  confidence: number; // 0 - 1
  x: number; // percentage 0-100
  y: number;
  w: number;
  h: number;
  source: "yolov8_candidate" | "manual_inspector";
  review_status: "pending" | "accepted" | "rejected";
  reviewer_note?: string;
}

export interface InspectionPhotoRecord {
  angle: InspectionAngle;
  image_url: string;
  captured_at: string;
  captured_by: string;
  quality_flag: "ok" | "glare_warning" | "blur_warning";
  detections: AIDetectionBox[];
}

export interface InspectionComparisonRow {
  angle: InspectionAngle;
  status: "matched_pre_existing" | "possible_new_damage" | "inconclusive" | "clean";
  summary: string;
  human_decision?: "confirmed_pre_existing" | "confirmed_new_review" | "dismissed_lighting" | null;
  reviewer_name?: string;
  reviewed_at?: string;
}

export interface VehicleInspectionRecord {
  job_id: number;
  version: number;
  ai_mode: "yolov8_assisted" | "manual_fallback";
  gate_in: Partial<Record<InspectionAngle, InspectionPhotoRecord>>;
  gate_out: Partial<Record<InspectionAngle, InspectionPhotoRecord>>;
  comparisons: InspectionComparisonRow[];
  finalized_by?: string | null;
  updated_at: string;
}

// ==========================================
// MODULE 3: MECHANIC VOICE COMMAND LOG
// ==========================================
export interface VoiceCommandLogEntry {
  id: string;
  timestamp: string;
  transcript: string;
  matched_task_id?: number | null;
  matched_task_title?: string | null;
  confidence: number;
  outcome: "confirmed" | "cancelled" | "ambiguous_fallback" | "unsupported";
}
