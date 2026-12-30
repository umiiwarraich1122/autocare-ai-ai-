import type {
  Appointment,
  AssistantQueryResponse,
  AuditLogEntry,
  DashboardOverview,
  InventoryItem,
  Invoice,
  JobTask,
  LoginResponse,
  ManagerOperationalQueue,
  MessageOutboxItem,
  NotificationItem,
  OwnerAnalyticsResponse,
  ProcurementOrder,
  ServiceFeedback,
  ServiceJob,
  StockMovement,
  Supplier,
  User,
  Vehicle,
  WhatsAppConfig,
  Workshop,
} from "@/types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("access_token") || sessionStorage.getItem("access_token");
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("refresh_token") || sessionStorage.getItem("refresh_token");
}

export function getStoredUser(): User | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("user") || sessionStorage.getItem("user");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function saveAuthSession(data: LoginResponse, rememberMe = true): void {
  if (typeof window === "undefined") return;
  const storage = rememberMe ? localStorage : sessionStorage;
  storage.setItem("access_token", data.access_token);
  if (data.refresh_token) {
    storage.setItem("refresh_token", data.refresh_token);
  }
  storage.setItem("user", JSON.stringify(data.user));
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem("access_token");
  localStorage.removeItem("refresh_token");
  localStorage.removeItem("user");
  sessionStorage.removeItem("access_token");
  sessionStorage.removeItem("refresh_token");
  sessionStorage.removeItem("user");
}

function extractErrorMessage(data: unknown, fallback = "Request failed. Please try again."): string {
  if (!data || typeof data !== "object") return fallback;
  const obj = data as Record<string, unknown>;
  if (typeof obj.detail === "string") return obj.detail;
  if (Array.isArray(obj.detail)) {
    return obj.detail
      .map((err) => {
        if (typeof err === "object" && err !== null && "msg" in err) {
          const e = err as { loc?: unknown[]; msg: string };
          const field = Array.isArray(e.loc) ? e.loc[e.loc.length - 1] : "";
          return field ? `${field}: ${e.msg}` : e.msg;
        }
        return String(err);
      })
      .join(", ");
  }
  return fallback;
}

async function apiFetch<T>(
  path: string,
  options: RequestInit & { silent?: boolean } = {},
  retry = true
): Promise<T> {
  const { silent, ...fetchOptions } = options;
  const token = getAccessToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(fetchOptions.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  if (typeof window !== "undefined" && !silent) {
    window.dispatchEvent(new CustomEvent("autocare:busy", { detail: 1 }));
  }

  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...fetchOptions,
      headers,
    });

    if (res.status === 401 && retry) {
      const refresh = getRefreshToken();
      if (refresh) {
        const refRes = await fetch(`${API_URL}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: refresh }),
        });
        if (refRes.ok) {
          const refData = (await refRes.json()) as { access_token: string };
          if (localStorage.getItem("refresh_token")) {
            localStorage.setItem("access_token", refData.access_token);
          } else {
            sessionStorage.setItem("access_token", refData.access_token);
          }
          return apiFetch<T>(path, options, false);
        }
      }
    }

    let data: unknown = null;
    const text = await res.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { detail: text };
      }
    }

    if (!res.ok) {
      throw new Error(extractErrorMessage(data, `Error ${res.status}`));
    }

    return data as T;
  } finally {
    if (typeof window !== "undefined" && !silent) {
      window.dispatchEvent(new CustomEvent("autocare:busy", { detail: -1 }));
    }
  }
}

// ==========================================
// AUTHENTICATION
// ==========================================
export async function loginUser(email: string, password: string): Promise<LoginResponse> {
  return apiFetch<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function registerOwner(payload: {
  full_name: string;
  workshop_name: string;
  email: string;
  phone: string;
  password: string;
}): Promise<User> {
  return apiFetch<User>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function registerCustomer(payload: {
  full_name: string;
  email: string;
  phone: string;
  password: string;
  workshop_id?: number | null;
}): Promise<User> {
  return apiFetch<User>("/auth/register-customer", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchCurrentUser(): Promise<User> {
  return apiFetch<User>("/auth/me");
}

export async function requestPasswordReset(email: string): Promise<{ message: string; reset_token?: string }> {
  return apiFetch("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function confirmPasswordReset(token: string, new_password: string): Promise<{ message: string }> {
  return apiFetch("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, new_password }),
  });
}

// ==========================================
// DASHBOARD & AUDIT
// ==========================================
export async function fetchDashboardOverview(
  workshopId?: number,
  silent = false
): Promise<DashboardOverview> {
  const q = workshopId ? `?workshop_id=${workshopId}` : "";
  return apiFetch<DashboardOverview>(`/dashboard/overview${q}`, { silent });
}

export async function fetchOwnerAnalytics(
  period: "daily" | "weekly" | "monthly" | "all" = "monthly",
  workshopId?: number,
  serviceCategory = "all"
): Promise<OwnerAnalyticsResponse> {
  const params = new URLSearchParams({ period, service_category: serviceCategory });
  if (workshopId) params.set("workshop_id", String(workshopId));
  return apiFetch<OwnerAnalyticsResponse>(`/dashboard/owner-analytics?${params.toString()}`);
}

export async function queryAnalyticsAssistant(
  question: string,
  workshopId?: number
): Promise<AssistantQueryResponse> {
  return apiFetch<AssistantQueryResponse>("/dashboard/assistant", {
    method: "POST",
    body: JSON.stringify({ question, workshop_id: workshopId ?? null }),
  });
}

export async function downloadBranchSummaryCsv(
  period: "daily" | "weekly" | "monthly" | "all" = "all",
  workshopId?: number,
  serviceCategory = "all"
): Promise<void> {
  const token = getAccessToken();
  const params = new URLSearchParams({ period, service_category: serviceCategory });
  if (workshopId) params.set("workshop_id", String(workshopId));
  const res = await fetch(`${API_URL}/dashboard/export-summary?${params.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error("Failed to export branch summary CSV.");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `autocare-branch-summary-${period}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function downloadOwnerBackupSnapshot(): Promise<void> {
  const token = getAccessToken();
  const res = await fetch(`${API_URL}/dashboard/backup-snapshot`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error("Failed to export backup snapshot.");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `autocare-backup-snapshot.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function fetchAuditLogs(limit = 40): Promise<AuditLogEntry[]> {
  return apiFetch<AuditLogEntry[]>(`/dashboard/audit-logs?limit=${limit}`);
}

// ==========================================
// WORKSHOPS & STAFF
// ==========================================
export async function fetchWorkshops(): Promise<Workshop[]> {
  return apiFetch<Workshop[]>("/workshops");
}

export async function createWorkshop(payload: {
  name: string;
  address?: string;
  city?: string;
  state?: string;
  phone?: string;
  email?: string;
  manager_name?: string;
  manager_password?: string;
  operating_hours?: string;
}): Promise<Workshop> {
  return apiFetch<Workshop>("/workshops", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateWorkshop(
  workshopId: number,
  payload: Partial<Workshop>
): Promise<Workshop> {
  return apiFetch<Workshop>(`/workshops/${workshopId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchBranchStaff(workshopId: number): Promise<User[]> {
  return apiFetch<User[]>(`/workshops/${workshopId}/staff`);
}

export async function createStaffAccount(payload: {
  full_name: string;
  email: string;
  phone: string;
  password: string;
  role: "manager" | "employee" | "staff";
  workshop_id: number;
}): Promise<User> {
  return apiFetch<User>("/workshops/staff", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateStaffAccount(
  userId: number,
  payload: { is_active?: boolean; role?: string; workshop_id?: number }
): Promise<User> {
  return apiFetch<User>(`/workshops/staff/${userId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteStaffAccount(userId: number): Promise<{ message: string }> {
  return apiFetch<{ message: string }>(`/workshops/staff/${userId}`, {
    method: "DELETE",
  });
}

// ==========================================
// VEHICLES & APPOINTMENTS
// ==========================================
export async function fetchVehicles(): Promise<Vehicle[]> {
  return apiFetch<Vehicle[]>("/vehicles");
}

export async function fetchBranchCustomers(): Promise<
  Array<{ id: number; full_name: string; email: string; phone: string }>
> {
  return apiFetch<Array<{ id: number; full_name: string; email: string; phone: string }>>("/vehicles/customers");
}

export async function createVehicle(payload: {
  registration_number: string;
  make: string;
  model: string;
  year?: number;
  color?: string;
  customer_id?: number;
}): Promise<Vehicle> {
  return apiFetch<Vehicle>("/vehicles", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchAppointments(
  workshopId?: number,
  silent = false
): Promise<Appointment[]> {
  const q = workshopId ? `?workshop_id=${workshopId}` : "";
  return apiFetch<Appointment[]>(`/appointments${q}`, { silent });
}

export async function createAppointment(payload: {
  vehicle_id?: number;
  vehicle_name?: string;
  vehicle_number?: string;
  customer_id?: number;
  workshop_id: number;
  preferred_date: string;
  preferred_time?: string;
  service_description: string;
  tasks?: string[];
  source?: string;
}): Promise<Appointment> {
  return apiFetch<Appointment>("/appointments", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function decideAppointment(
  appointmentId: number,
  payload: {
    status: "confirmed" | "rescheduled" | "rejected" | "cancelled" | "completed";
    manager_notes?: string;
    rejection_reason?: string;
    rescheduled_date?: string;
  }
): Promise<Appointment> {
  return apiFetch<Appointment>(`/appointments/${appointmentId}/decision`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteAppointment(appointmentId: number): Promise<{ message: string }> {
  return apiFetch<{ message: string }>(`/appointments/${appointmentId}`, {
    method: "DELETE",
  });
}

// ==========================================
// SERVICE JOBS & TASKS
// ==========================================
export async function fetchServiceJobs(
  workshopId?: number,
  silent = false
): Promise<ServiceJob[]> {
  const q = workshopId ? `?workshop_id=${workshopId}` : "";
  return apiFetch<ServiceJob[]>(`/jobs${q}`, { silent });
}

export async function createServiceJob(payload: {
  appointment_id?: number;
  vehicle_id: number;
  workshop_id: number;
  symptoms?: string;
  notes?: string;
  tasks?: Array<{
    description: string;
    mechanic_id?: number;
    estimated_cost?: number;
  }>;
}): Promise<ServiceJob> {
  return apiFetch<ServiceJob>("/jobs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateServiceJobStatus(
  jobId: number,
  status: string,
  reason?: string
): Promise<ServiceJob> {
  return apiFetch<ServiceJob>(`/jobs/${jobId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status, reason }),
  });
}

export async function deleteServiceJob(jobId: number): Promise<{ message: string }> {
  return apiFetch<{ message: string }>(`/jobs/${jobId}`, {
    method: "DELETE",
  });
}

export async function addJobTask(
  jobId: number,
  payload: {
    description: string;
    mechanic_id?: number;
    estimated_cost?: number;
    is_additional?: boolean;
  }
): Promise<JobTask> {
  return apiFetch<JobTask>(`/jobs/${jobId}/tasks`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateJobTask(
  taskId: number,
  payload: {
    status?: string;
    mechanic_id?: number;
    actual_cost?: number;
    notes?: string;
    completion_method?: "manual" | "voice";
  }
): Promise<JobTask> {
  return apiFetch<JobTask>(`/jobs/tasks/${taskId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function approveAdditionalTask(
  taskId: number,
  approved: boolean,
  reason?: string
): Promise<JobTask> {
  return apiFetch<JobTask>(`/jobs/tasks/${taskId}/approve`, {
    method: "POST",
    body: JSON.stringify({ approved, reason }),
  });
}

// ==========================================
// INVENTORY & PROCUREMENT
// ==========================================
export async function fetchInventory(
  workshopId?: number,
  lowStockOnly = false,
  silent = false
): Promise<InventoryItem[]> {
  const params = new URLSearchParams();
  if (workshopId) params.set("workshop_id", String(workshopId));
  if (lowStockOnly) params.set("low_stock_only", "true");
  const q = params.toString() ? `?${params.toString()}` : "";
  return apiFetch<InventoryItem[]>(`/inventory${q}`, { silent });
}

export async function createInventoryItem(payload: {
  workshop_id: number;
  name: string;
  sku?: string;
  category?: string;
  unit_of_measure?: string;
  quantity_on_hand: number;
  reorder_threshold: number;
  buying_price: number;
  selling_price: number;
}): Promise<InventoryItem> {
  return apiFetch<InventoryItem>("/inventory", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function recordStockMovement(payload: {
  item_id: number;
  movement_type: "consumption" | "return" | "adjustment";
  quantity: number;
  job_task_id?: number;
  reference_note?: string;
  idempotency_key?: string;
  adjustment_direction?: "add" | "subtract";
}): Promise<StockMovement> {
  return apiFetch<StockMovement>("/inventory/movements", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchStockMovements(
  workshopId?: number,
  silent = false
): Promise<StockMovement[]> {
  const q = workshopId ? `?workshop_id=${workshopId}` : "";
  return apiFetch<StockMovement[]>(`/inventory/movements${q}`, { silent });
}

export async function fetchSuppliers(workshopId?: number): Promise<Supplier[]> {
  const q = workshopId ? `?workshop_id=${workshopId}` : "";
  return apiFetch<Supplier[]>(`/procurement/suppliers${q}`);
}

export async function createSupplier(payload: {
  workshop_id: number;
  name: string;
  contact_person?: string;
  phone?: string;
  email?: string;
  address?: string;
}): Promise<Supplier> {
  return apiFetch<Supplier>("/procurement/suppliers", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchProcurementOrders(workshopId?: number): Promise<ProcurementOrder[]> {
  const q = workshopId ? `?workshop_id=${workshopId}` : "";
  return apiFetch<ProcurementOrder[]>(`/procurement/orders${q}`);
}

export async function createProcurementOrder(payload: {
  workshop_id: number;
  supplier_id: number;
  invoice_reference?: string;
  notes?: string;
  items: Array<{ item_id: number; quantity_ordered: number; unit_price: number }>;
}): Promise<ProcurementOrder> {
  return apiFetch<ProcurementOrder>("/procurement/orders", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function receiveProcurementOrder(
  orderId: number,
  idempotencyKey?: string
): Promise<ProcurementOrder> {
  return apiFetch<ProcurementOrder>(`/procurement/orders/${orderId}/receive`, {
    method: "POST",
    body: JSON.stringify({ idempotency_key: idempotencyKey }),
  });
}

// ==========================================
// INVOICES, NOTIFICATIONS & WHATSAPP
// ==========================================
export async function fetchInvoices(workshopId?: number): Promise<Invoice[]> {
  const q = workshopId ? `?workshop_id=${workshopId}` : "";
  return apiFetch<Invoice[]>(`/invoices${q}`);
}

export async function fetchInvoiceByJob(jobId: number): Promise<Invoice> {
  return apiFetch<Invoice>(`/invoices/by-job/${jobId}`);
}

export async function addExtraBillLine(
  jobId: number,
  payload: {
    description: string;
    line_type: "service" | "part" | "labor";
    quantity: number;
    unit_price: number;
  }
): Promise<Invoice> {
  return apiFetch<Invoice>(`/invoices/by-job/${jobId}/extra-line`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function generateInvoiceDraft(payload: {
  job_id: number;
  discount_amount?: number;
  tax_rate?: number;
  notes?: string;
}): Promise<Invoice> {
  return apiFetch<Invoice>("/invoices/generate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function finalizeInvoice(invoiceId: number): Promise<Invoice> {
  return apiFetch<Invoice>(`/invoices/${invoiceId}/finalize`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function fetchNotifications(silent = false): Promise<NotificationItem[]> {
  return apiFetch<NotificationItem[]>("/notifications", { silent });
}

export async function markAllNotificationsRead(): Promise<{ message: string }> {
  return apiFetch("/notifications/read-all", { method: "POST" });
}

export async function fetchWhatsAppConfig(workshopId: number): Promise<WhatsAppConfig> {
  return apiFetch<WhatsAppConfig>(`/whatsapp/config/${workshopId}`);
}

export async function updateWhatsAppConfig(payload: {
  workshop_id: number;
  provider?: string;
  is_enabled: boolean;
  phone_number_id?: string;
  business_account_id?: string;
  template_namespace?: string;
  fallback_to_portal: boolean;
}): Promise<WhatsAppConfig> {
  return apiFetch<WhatsAppConfig>("/whatsapp/config", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function fetchOutboxMessages(workshopId?: number): Promise<MessageOutboxItem[]> {
  const q = workshopId ? `?workshop_id=${workshopId}` : "";
  return apiFetch<MessageOutboxItem[]>(`/whatsapp/outbox${q}`);
}

export async function retryOutboxMessage(outboxId: number): Promise<MessageOutboxItem> {
  return apiFetch<MessageOutboxItem>(`/whatsapp/outbox/${outboxId}/retry`, {
    method: "POST",
  });
}

// ==========================================
// MODULE 2 & 4 ENHANCEMENTS
// ==========================================
export async function fetchManagerQueue(
  workshopId?: number,
  silent = false
): Promise<ManagerOperationalQueue> {
  const q = workshopId ? `?workshop_id=${workshopId}` : "";
  return apiFetch<ManagerOperationalQueue>(`/dashboard/manager-queue${q}`, { silent });
}

export async function uploadProcurementReceipt(orderId: number, file: File): Promise<ProcurementOrder> {
  const token = getAccessToken();
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_URL}/procurement/orders/${orderId}/receipt-upload`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(extractErrorMessage(data, "Receipt upload failed."));
  }
  return data as ProcurementOrder;
}

export async function downloadProcurementReceipt(orderId: number, filename?: string | null): Promise<void> {
  const token = getAccessToken();
  const res = await fetch(`${API_URL}/procurement/orders/${orderId}/receipt-file`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Failed to download supplier receipt.");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename || `po_${orderId}_receipt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function createInvoiceAdjustment(
  invoiceId: number,
  payload: { adjustment_type: "credit_note" | "surcharge"; amount: number; reason: string }
): Promise<Invoice> {
  return apiFetch<Invoice>(`/invoices/${invoiceId}/adjust`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchServiceFeedback(
  workshopId?: number,
  silent = false
): Promise<ServiceFeedback[]> {
  const q = workshopId ? `?workshop_id=${workshopId}` : "";
  return apiFetch<ServiceFeedback[]>(`/jobs/feedback/list${q}`, { silent });
}

export async function triggerSupabaseSync(): Promise<{
  synced: boolean;
  status?: string;
  detail?: string;
  rows_synced?: number;
  reason?: string;
}> {
  return apiFetch("/api/sync/supabase", { method: "POST" });
}

export function formatBranchEmailPreview(
  rawInput: string,
  branchName?: string | null,
  branchCity?: string | null,
  role: "manager" | "employee" | "staff" | "customer" = "customer"
): string {
  const name = (branchName || "").trim();
  const city = (branchCity || "").trim();
  const raw = name.toLowerCase().startsWith("autocare") && city ? city : name || city || "branch";
  const firstWord = raw.split(/\s+/)[0] || raw;
  const bslug = firstWord.toLowerCase().replace(/[^a-z0-9]/g, "") || "branch";

  let local = (rawInput || "").trim().toLowerCase();
  if (local.includes("@")) {
    local = local.split("@")[0];
  }
  for (const suffix of [`.manager.${bslug}`, `.manger.${bslug}`, `.${bslug}`]) {
    if (local.endsWith(suffix)) {
      local = local.slice(0, -suffix.length);
      break;
    }
  }
  local = local.replace(/[^a-z0-9._-]/g, "").replace(/^[._-]+|[._-]+$/g, "") || "name";
  return role === "manager"
    ? `${local}.manager.${bslug}@gmail.com`
    : `${local}.${bslug}@gmail.com`;
}

export async function createWalkInCarJob(payload: {
  workshop_id?: number;
  car_name: string;
  model_year?: number;
  registration_number: string;
  owner_name: string;
  owner_email: string;
  owner_password: string;
  owner_phone?: string;
  mechanic_id: number;
  tasks: string[];
  notes?: string;
}): Promise<ServiceJob> {
  return apiFetch<ServiceJob>("/jobs/walk-in", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function submitServiceFeedback(
  jobId: number,
  payload: { rating: number; comment?: string; has_dispute: boolean; disputed_item?: string }
): Promise<ServiceFeedback> {
  return apiFetch<ServiceFeedback>(`/jobs/${jobId}/feedback`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function reviewServiceFeedback(
  feedbackId: number,
  payload: { dispute_status: "reviewed" | "resolved"; manager_resolution_note: string }
): Promise<ServiceFeedback> {
  return apiFetch<ServiceFeedback>(`/jobs/feedback/${feedbackId}/review`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
