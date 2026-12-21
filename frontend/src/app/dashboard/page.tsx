"use client";

import "./dashboard.css";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  Building2,
  Wrench,
  CalendarDays,
  AlertTriangle,
  TrendingUp,
  ArrowUpRight,
  Receipt,
  CheckCircle2,
  Clock,
  ShoppingBag,
  CarFront,
  Users,
  Download,
  Sparkles,
  Send,
  BarChart3,
  Package,
  Info,
  DatabaseBackup,
  Printer,
  Trophy,
} from "lucide-react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import {
  downloadBranchSummaryCsv,
  downloadOwnerBackupSnapshot,
  fetchDashboardOverview,
  fetchManagerQueue,
  fetchOwnerAnalytics,
  queryAnalyticsAssistant,
} from "@/lib/api";
import type {
  AssistantQueryResponse,
  DashboardOverview,
  ManagerOperationalQueue,
  OwnerAnalyticsResponse,
  User,
} from "@/types";

type PeriodKey = "daily" | "weekly" | "monthly" | "all";
type CategoryKey = "all" | "maintenance" | "brakes" | "engine" | "inspection";
type RankMeasure = "invoiced_sales" | "provisional_operational_balance" | "jobs_completed";

function formatPKR(val: number | string) {
  const num = Number(val || 0);
  return `PKR ${num.toLocaleString("en-PK", { maximumFractionDigits: 0 })}`;
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
    released: "bg-emerald-50 text-emerald-700 border-emerald-200",
    confirmed: "bg-emerald-50 text-emerald-700 border-emerald-200",
    in_progress: "bg-blue-50 text-blue-700 border-blue-200",
    checked_in: "bg-sky-50 text-sky-700 border-sky-200",
    waiting_approval: "bg-amber-50 text-amber-700 border-amber-200",
    requested: "bg-amber-50 text-amber-700 border-amber-200",
    ready_for_billing: "bg-indigo-50 text-indigo-700 border-indigo-200",
    rejected: "bg-rose-50 text-rose-700 border-rose-200",
    cancelled: "bg-slate-100 text-slate-600 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold capitalize ${
        map[status] || "bg-slate-50 text-slate-700 border-slate-200"
      }`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {status.replace(/_/g, " ")}
    </span>
  );
}

function OverviewContent({
  user,
  selectedWorkshopId,
}: {
  user: User;
  selectedWorkshopId?: number;
}) {
  const isOwner = user.role === "owner";
  const isManager = user.role === "manager";
  const [period, setPeriod] = useState<PeriodKey>("all");
  const [serviceCategory, setServiceCategory] = useState<CategoryKey>("all");
  const [rankBy, setRankBy] = useState<RankMeasure>("invoiced_sales");
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [ownerData, setOwnerData] = useState<OwnerAnalyticsResponse | null>(null);
  const [mgrQueue, setMgrQueue] = useState<ManagerOperationalQueue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [backingUp, setBackingUp] = useState(false);

  // Bounded Owner Analytics Assistant state
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [assistantReply, setAssistantReply] = useState<AssistantQueryResponse | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    const tasks: Promise<void>[] = [
      fetchDashboardOverview(selectedWorkshopId).then((res) => {
        if (active) setData(res);
      }),
    ];

    if (isOwner) {
      tasks.push(
        fetchOwnerAnalytics(period, selectedWorkshopId, serviceCategory).then((res) => {
          if (active) setOwnerData(res);
        })
      );
    } else if (isManager) {
      tasks.push(
        fetchManagerQueue(selectedWorkshopId).then((res) => {
          if (active) setMgrQueue(res);
        })
      );
    }

    Promise.all(tasks)
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load dashboard.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedWorkshopId, period, serviceCategory, isOwner, isManager]);

  const handleExportCsv = async () => {
    try {
      setExporting(true);
      await downloadBranchSummaryCsv(period, selectedWorkshopId, serviceCategory);
    } catch (err) {
      setError(err instanceof Error ? err.message : "CSV export failed.");
    } finally {
      setExporting(false);
    }
  };

  const handleBackupSnapshot = async () => {
    try {
      setBackingUp(true);
      await downloadOwnerBackupSnapshot();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Backup export failed.");
    } finally {
      setBackingUp(false);
    }
  };

  const handleAskAssistant = async (e: FormEvent, preset?: string) => {
    e.preventDefault();
    const q = (preset || question).trim();
    if (!q) return;
    setQuestion(q);
    try {
      setAsking(true);
      const reply = await queryAnalyticsAssistant(q, selectedWorkshopId);
      setAssistantReply(reply);
    } catch (err) {
      setAssistantReply({
        supported: false,
        intent: "error",
        answer: err instanceof Error ? err.message : "Assistant query failed.",
        suggestions: [],
      });
    } finally {
      setAsking(false);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white p-5" />
        ))}
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
        {error || "Unable to load dashboard metrics."}
      </div>
    );
  }

  const isCustomer = data.role === "customer";

  // Dedicated Branch Manager Overview (Module 2 — Single-Branch Operations)
  if (isManager) {
    const managerCards = [
      { title: "Pending Appointments", value: String(data.pending_appointments), sub: `${data.total_appointments} total branch bookings`, icon: CalendarDays, tone: "bg-amber-50 text-amber-600" },
      { title: "Active Service Jobs", value: String(data.active_jobs), sub: `${data.completed_jobs} completed jobs`, icon: Wrench, tone: "bg-blue-50 text-blue-600" },
      { title: "Ready for Billing", value: String(data.ready_for_billing_jobs), sub: "Awaiting invoice finalization", icon: Receipt, tone: "bg-indigo-50 text-indigo-600" },
      { title: "Low-Stock Alerts", value: String(data.low_stock_alerts), sub: `${data.total_vehicles} branch vehicles`, icon: AlertTriangle, tone: "bg-rose-50 text-rose-600" },
    ];

    return (
      <div className="dashboard-overview space-y-6">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {managerCards.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.title} className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.tone}`}>
                    <Icon size={20} />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Branch</span>
                </div>
                <p className="mt-4 text-xs font-semibold text-slate-500">{card.title}</p>
                <h3 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">{card.value}</h3>
                <p className="mt-1.5 text-[11px] text-slate-400">{card.sub}</p>
              </div>
            );
          })}
        </div>

        {/* MANAGER DAILY OPERATIONAL QUEUE (Module 2) */}
        {mgrQueue && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Clock size={17} className="text-blue-600" /> Daily Operational Queue &amp; Service Age
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Expected arrivals: <strong>{mgrQueue.summary.expected_arrivals_count}</strong> · Occupied slots:{" "}
                  <strong>{mgrQueue.summary.occupied_slots}</strong> · Waiting customer approval:{" "}
                  <strong>{mgrQueue.summary.waiting_approval_count}</strong> · Ready for billing:{" "}
                  <strong>{mgrQueue.summary.ready_for_billing_count}</strong>
                </p>
              </div>
              <Link
                href="/dashboard/appointments"
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Manage Arrivals →
              </Link>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-4">
                <p className="text-xs font-bold text-slate-800">Expected Arrivals ({mgrQueue.expected_arrivals.length})</p>
                <div className="mt-2.5 max-h-52 space-y-2 overflow-y-auto">
                  {mgrQueue.expected_arrivals.length === 0 ? (
                    <p className="text-[11px] text-slate-400">No pending arrivals.</p>
                  ) : (
                    mgrQueue.expected_arrivals.map((ea) => (
                      <div key={ea.appointment_id} className="rounded-lg border border-slate-200 bg-white p-2.5 text-[11px]">
                        <div className="flex justify-between font-bold text-slate-900">
                          <span>{ea.customer_name}</span>
                          <span className="text-blue-600">{ea.preferred_date}</span>
                        </div>
                        <p className="text-slate-500">{ea.vehicle_label}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-4">
                <p className="text-xs font-bold text-slate-800">Active Workshop Queue ({mgrQueue.active_queue.length})</p>
                <div className="mt-2.5 max-h-52 space-y-2 overflow-y-auto">
                  {mgrQueue.active_queue.length === 0 ? (
                    <p className="text-[11px] text-slate-400">No active vehicles in bays.</p>
                  ) : (
                    mgrQueue.active_queue.map((q) => (
                      <div key={q.job_id} className="rounded-lg border border-slate-200 bg-white p-2.5 text-[11px]">
                        <div className="flex items-center justify-between font-bold text-slate-900">
                          <span>Job #{q.job_id} · {q.vehicle_label}</span>
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] text-amber-700">
                            Age: {q.service_age}
                          </span>
                        </div>
                        <p className="mt-0.5 text-slate-500">
                          {q.status.replace(/_/g, " ")} · {q.tasks_completed}/{q.tasks_total} tasks done
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-4">
                <p className="text-xs font-bold text-slate-800">Mechanic Workload ({mgrQueue.mechanic_workload.length})</p>
                <div className="mt-2.5 max-h-52 space-y-2 overflow-y-auto">
                  {mgrQueue.mechanic_workload.length === 0 ? (
                    <p className="text-[11px] text-slate-400">No mechanics assigned.</p>
                  ) : (
                    mgrQueue.mechanic_workload.map((mw) => (
                      <div key={mw.mechanic_id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-2.5 text-[11px]">
                        <span className="font-bold text-slate-900">{mw.mechanic_name}</span>
                        <span className="text-slate-600">
                          <strong className="text-blue-600">{mw.open_tasks}</strong> open /{" "}
                          <strong className="text-emerald-600">{mw.completed_tasks}</strong> done
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 p-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Recent Service Jobs</h3>
                <p className="text-xs text-slate-400">Active jobs in your branch</p>
              </div>
              <Link href="/dashboard/jobs" className="text-xs font-bold text-blue-600 hover:text-blue-700">
                Manage Jobs →
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {data.recent_jobs.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">No service jobs recorded yet.</p>
              ) : (
                data.recent_jobs.map((j) => (
                  <div key={j.id} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">Job #{j.id} · {j.vehicle || `Vehicle #${j.id}`}</p>
                      <p className="truncate text-[11px] text-slate-500">{j.customer ? `${j.customer} · ` : ""}{j.service || "General Maintenance"}</p>
                    </div>
                    <StatusBadge status={j.status} />
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 p-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Recent Appointments</h3>
                <p className="text-xs text-slate-400">Pending confirmations &amp; scheduled arrivals</p>
              </div>
              <Link href="/dashboard/appointments" className="text-xs font-bold text-blue-600 hover:text-blue-700">
                Manage →
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {data.recent_appointments.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">No appointments scheduled yet.</p>
              ) : (
                data.recent_appointments.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">{a.customer || "Booking"} · {a.preferred_date}</p>
                      <p className="truncate text-[11px] text-slate-500">{a.service_description}</p>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Customer / Mechanic view
  if (!isOwner || !ownerData) {
    const basicCards = isCustomer
      ? [
          { title: "My Vehicles", value: String(data.total_vehicles), sub: "Registered vehicles", icon: CarFront, tone: "bg-blue-50 text-blue-600" },
          { title: "Appointments", value: String(data.total_appointments), sub: `${data.pending_appointments} pending confirmation`, icon: CalendarDays, tone: "bg-amber-50 text-amber-600" },
          { title: "Active Service Jobs", value: String(data.active_jobs), sub: `${data.completed_jobs} completed visits`, icon: Wrench, tone: "bg-indigo-50 text-indigo-600" },
          { title: "Total Billed", value: formatPKR(data.total_invoiced_revenue), sub: "Finalized invoices", icon: Receipt, tone: "bg-emerald-50 text-emerald-600" },
        ]
      : [
          { title: "Assigned Active Jobs", value: String(data.active_jobs), sub: `${data.completed_jobs} completed`, icon: Wrench, tone: "bg-blue-50 text-blue-600" },
          { title: "Ready for Billing", value: String(data.ready_for_billing_jobs), sub: "Awaiting manager clearance", icon: Receipt, tone: "bg-indigo-50 text-indigo-600" },
          { title: "Low-Stock Alerts", value: String(data.low_stock_alerts), sub: "Branch parts needing attention", icon: AlertTriangle, tone: "bg-rose-50 text-rose-600" },
          { title: "Branch Vehicles", value: String(data.total_vehicles), sub: "Active service vehicles", icon: CarFront, tone: "bg-emerald-50 text-emerald-600" },
        ];

    return (
      <div className="dashboard-overview space-y-6">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {basicCards.map((card) => {
            const Icon = card.icon;
            return (
              <div key={card.title} className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.tone}`}>
                    <Icon size={20} />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Live</span>
                </div>
                <p className="mt-4 text-xs font-semibold text-slate-500">{card.title}</p>
                <h3 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">{card.value}</h3>
                <p className="mt-1.5 text-[11px] text-slate-400">{card.sub}</p>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 p-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Recent Service Jobs</h3>
                <p className="text-xs text-slate-400">Live workflow state across your scope</p>
              </div>
              <Link href="/dashboard/jobs" className="text-xs font-bold text-blue-600 hover:text-blue-700">
                View All →
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {data.recent_jobs.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">No service jobs recorded yet.</p>
              ) : (
                data.recent_jobs.map((j) => (
                  <div key={j.id} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">Job #{j.id} · {j.vehicle || `Vehicle #${j.id}`}</p>
                      <p className="truncate text-[11px] text-slate-500">{j.service || "General Maintenance"}</p>
                    </div>
                    <StatusBadge status={j.status} />
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 p-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Recent Appointments</h3>
                <p className="text-xs text-slate-400">Booking requests &amp; scheduled arrivals</p>
              </div>
              <Link href="/dashboard/appointments" className="text-xs font-bold text-blue-600 hover:text-blue-700">
                Manage →
              </Link>
            </div>
            <div className="divide-y divide-slate-100">
              {data.recent_appointments.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">No appointments scheduled yet.</p>
              ) : (
                data.recent_appointments.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">{a.customer || "Booking"} · {a.preferred_date}</p>
                      <p className="truncate text-[11px] text-slate-500">{a.service_description}</p>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Compute max bar value for visual Branch Comparison chart & ranked branch list
  const maxChartAmount = Math.max(
    1,
    ...ownerData.branches.map((b) => Math.max(Number(b.invoiced_sales), Number(b.procurement_spend)))
  );

  const rankedBranches = [...ownerData.branches].sort((a, b) => {
    if (rankBy === "jobs_completed") return b.jobs_completed - a.jobs_completed;
    if (rankBy === "provisional_operational_balance") {
      return Number(b.provisional_operational_balance) - Number(a.provisional_operational_balance);
    }
    return Number(b.invoiced_sales) - Number(a.invoiced_sales);
  });

  const rankMeasureLabel =
    rankBy === "jobs_completed"
      ? "Completed Job Volume"
      : rankBy === "provisional_operational_balance"
      ? "Provisional Operational Balance"
      : "Gross Invoiced Sales";

  const historyPts = ownerData.sales_forecast.history_points || [];
  const maxHistorySale = Math.max(1, ...historyPts.map((pt) => Number(pt.sales)));

  return (
    <div className="dashboard-overview space-y-6">
      {/* ===================================================
          SUPER OWNER EXECUTIVE CONTROL BAR
         =================================================== */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200/90 bg-gradient-to-r from-[#0b1220] via-[#111c31] to-[#172554] p-5 text-white shadow-lg xl:flex-row xl:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-blue-400/30 bg-blue-500/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-300">
              {user.role === "owner" ? "Super Owner Command Center" : "Branch Manager Operations"}
            </span>
            <span className="text-[11px] text-slate-300">
              {ownerData.active_branches}/{ownerData.total_branches} Active Branches · {ownerData.total_staff} Staff
            </span>
          </div>
          <h3 className="mt-1.5 text-lg font-extrabold tracking-tight text-white">
            {ownerData.period_label}
          </h3>
          <p className="mt-0.5 text-xs text-slate-300">
            Cross-branch inflow, provisional revenue balance, predictive stock signals &amp; bounded analytics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-white/15 bg-white/10 p-1">
            {(
              [
                { key: "daily", label: "Daily" },
                { key: "weekly", label: "Weekly" },
                { key: "monthly", label: "Monthly" },
                { key: "all", label: "All Time" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriod(opt.key)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  period === opt.key
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={serviceCategory}
            onChange={(e) => setServiceCategory(e.target.value as CategoryKey)}
            aria-label="Filter by service category"
            className="h-9 rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-bold text-white outline-none"
          >
            <option value="all" className="text-slate-900">All Categories</option>
            <option value="maintenance" className="text-slate-900">Maintenance &amp; Oil</option>
            <option value="brakes" className="text-slate-900">Brakes &amp; Suspension</option>
            <option value="engine" className="text-slate-900">Engine &amp; AC</option>
            <option value="inspection" className="text-slate-900">Inspection &amp; Diagnostics</option>
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-slate-900 shadow-sm transition hover:bg-blue-50 disabled:opacity-50"
          >
            <Download size={14} />
            {exporting ? "Exporting..." : "Export CSV"}
          </button>

          {user.role === "owner" && (
            <button
              type="button"
              onClick={handleBackupSnapshot}
              disabled={backingUp}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/20 disabled:opacity-50"
            >
              <DatabaseBackup size={14} />
              {backingUp ? "Saving..." : "Backup JSON"}
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-white transition hover:bg-white/20 print:hidden"
          >
            <Printer size={14} />
            Print
          </button>
        </div>
      </div>

      {/* ===================================================
          ROW 1: EXECUTIVE KPI CARDS
         =================================================== */}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <TrendingUp size={21} />
            </div>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
              {period.toUpperCase()}
            </span>
          </div>
          <p className="mt-4 text-xs font-semibold text-slate-500">Invoiced Sales</p>
          <h3 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">
            {formatPKR(ownerData.invoiced_sales)}
          </h3>
          <p className="mt-1.5 text-[11px] text-slate-400">
            Discounts: {formatPKR(ownerData.discounts_given)} · Cancellations: {ownerData.cancellations}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <ShoppingBag size={21} />
            </div>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700">
              PROVISIONAL
            </span>
          </div>
          <p className="mt-4 text-xs font-semibold text-slate-500">Operational Balance</p>
          <h3 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">
            {formatPKR(ownerData.provisional_operational_balance)}
          </h3>
          <p className="mt-1.5 text-[11px] text-slate-400">
            Sales − Purchases ({formatPKR(ownerData.procurement_spend)}). Not audited net profit.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <CarFront size={21} />
            </div>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-blue-700">
              INFLOW
            </span>
          </div>
          <p className="mt-4 text-xs font-semibold text-slate-500">Vehicles &amp; Jobs Flow</p>
          <h3 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">
            {ownerData.vehicles_received} Vehicles
          </h3>
          <p className="mt-1.5 text-[11px] text-slate-400">
            {ownerData.jobs_opened} opened · {ownerData.jobs_completed} completed · {ownerData.vehicles_released} released
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
              <Users size={21} />
            </div>
            <span className="rounded-full bg-purple-50 px-2.5 py-0.5 text-[10px] font-bold text-purple-700">
              GROWTH
            </span>
          </div>
          <p className="mt-4 text-xs font-semibold text-slate-500">Customer Retention</p>
          <h3 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900">
            {ownerData.new_customers} New / {ownerData.returning_customers} Returning
          </h3>
          <p className="mt-1.5 text-[11px] text-slate-400">
            Repeat customers: {ownerData.repeat_customers} · Repeat vehicles: {ownerData.repeat_vehicles}
          </p>
        </div>
      </div>

      {/* ===================================================
          ROW 2: BRANCH COMPARISON CHART + TABLE
         =================================================== */}
      {ownerData.branches.length > 0 && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          {/* Visual Bar Chart */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <BarChart3 size={17} className="text-blue-600" /> Revenue vs. Stock Purchases
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">Side-by-side branch comparison</p>
              </div>
            </div>

            <div className="mt-5 space-y-5">
              {ownerData.branches.map((b) => {
                const salesPct = Math.round((Number(b.invoiced_sales) / maxChartAmount) * 100);
                const spendPct = Math.round((Number(b.procurement_spend) / maxChartAmount) * 100);
                return (
                  <div key={b.workshop_id} className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800">{b.workshop_name}</span>
                      <span className="text-[11px] text-slate-500">{b.jobs_opened} jobs</span>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="w-16 text-[10px] font-semibold text-slate-500">Sales</span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-blue-600 transition-all duration-500"
                            style={{ width: `${Math.max(4, salesPct)}%` }}
                          />
                        </div>
                        <span className="w-24 text-right text-[11px] font-bold text-slate-900">
                          {formatPKR(b.invoiced_sales)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-16 text-[10px] font-semibold text-slate-500">Purchases</span>
                        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-indigo-400 transition-all duration-500"
                            style={{ width: `${Math.max(4, spendPct)}%` }}
                          />
                        </div>
                        <span className="w-24 text-right text-[11px] font-semibold text-slate-600">
                          {formatPKR(b.procurement_spend)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 flex items-center gap-4 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Invoiced Sales
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-indigo-400" /> Stock Purchases
              </span>
            </div>
          </div>

          {/* Branch Reconciliation & Ranking Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm xl:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Trophy size={16} className="text-amber-500" /> Branch Ranking &amp; Reconciliation
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Ranked by <strong className="text-slate-700">{rankMeasureLabel}</strong> · {ownerData.balance_disclaimer}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={rankBy}
                  onChange={(e) => setRankBy(e.target.value as RankMeasure)}
                  aria-label="Rank branches by measure"
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 outline-none focus:border-blue-500"
                >
                  <option value="invoiced_sales">Rank: Gross Invoiced Sales</option>
                  <option value="provisional_operational_balance">Rank: Operational Balance</option>
                  <option value="jobs_completed">Rank: Completed Jobs</option>
                </select>
                <Link
                  href="/dashboard/branches"
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Manage <ArrowUpRight size={14} />
                </Link>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left">
                <thead className="bg-slate-50/80">
                  <tr>
                    {["Rank", "Branch", "Staff", "Inflow / Jobs", "Sales", "Purchases", "Balance", "Alerts"].map((h) => (
                      <th
                        key={h}
                        className="px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-400"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rankedBranches.map((b, idx) => (
                    <tr key={b.workshop_id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold ${
                            idx === 0
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          #{idx + 1}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                            <Building2 size={15} />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-slate-900">{b.workshop_name}</p>
                            <p className="text-[11px] text-slate-400">
                              {b.city || "Primary"} · {b.is_active ? "Active" : "Disabled"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-semibold text-slate-700">{b.staff_count}</td>
                      <td className="px-4 py-3.5 text-xs text-slate-700">
                        {b.vehicles_received} veh · <strong className="text-blue-600">{b.jobs_opened}</strong> open /{" "}
                        <strong className="text-emerald-600">{b.jobs_completed}</strong> done
                      </td>
                      <td className="px-4 py-3.5 text-xs font-bold text-slate-900">{formatPKR(b.invoiced_sales)}</td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">{formatPKR(b.procurement_spend)}</td>
                      <td className="px-4 py-3.5 text-xs font-bold text-indigo-700">
                        {formatPKR(b.provisional_operational_balance)}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            b.low_stock_count > 0 ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-600"
                          }`}
                        >
                          {b.low_stock_count} low
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================
          ROW 3: PREDICTIVE FORECAST, STOCK SIGNALS & ASSISTANT
         =================================================== */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {/* Predictive Sales & Stock Run-Out Signals */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Package size={17} className="text-blue-600" /> Predictive Sales &amp; Stock Signals
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">{ownerData.sales_forecast.baseline_method}</p>
            </div>
            {ownerData.sales_forecast.is_low_data && (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                Low-Data Guidance
              </span>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-semibold text-slate-500">
                Projected ({ownerData.sales_forecast.forecast_start_date || "Next"} →{" "}
                {ownerData.sales_forecast.forecast_end_date || `${ownerData.sales_forecast.horizon_days}d`})
              </p>
              <p className="mt-1 text-lg font-extrabold text-blue-700">
                {formatPKR(ownerData.sales_forecast.projected_next_period_sales)}
              </p>
              <p className="text-[10px] text-slate-400">
                Naive baseline: {formatPKR(ownerData.sales_forecast.naive_baseline_sales || 0)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-500">Holdout Validation MAE</p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">
                {ownerData.sales_forecast.validation_mae !== null &&
                ownerData.sales_forecast.validation_mae !== undefined
                  ? formatPKR(ownerData.sales_forecast.validation_mae)
                  : "Insufficient data"}
              </p>
              {ownerData.sales_forecast.naive_validation_mae != null && (
                <p className="text-[10px] text-slate-400">
                  Naive MAE: {formatPKR(ownerData.sales_forecast.naive_validation_mae)}
                </p>
              )}
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-500">Chronological sMAPE</p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">
                {ownerData.sales_forecast.validation_smape_pct != null
                  ? `${ownerData.sales_forecast.validation_smape_pct}%`
                  : "N/A"}
              </p>
              <p className="text-[10px] text-slate-400">Horizon: {ownerData.sales_forecast.horizon_days} days</p>
            </div>
            {historyPts.length > 0 && (
              <div className="col-span-2 sm:col-span-3 pt-2 border-t border-slate-200/70">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Recent Finalized Invoice History
                </p>
                <div className="flex items-end gap-2 h-14">
                  {historyPts.map((pt, idx) => (
                    <div key={idx} className="flex-1 flex flex-col items-center gap-1">
                      <div
                        className="w-full rounded-t bg-blue-500/80"
                        style={{ height: `${Math.max(18, Math.round((Number(pt.sales) / maxHistorySale) * 38))}px` }}
                        title={`${pt.label}: ${formatPKR(pt.sales)}`}
                      />
                      <span className="text-[9px] text-slate-400 truncate max-w-full">{pt.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {ownerData.sales_forecast.warning && (
              <p className="col-span-2 sm:col-span-3 flex items-start gap-1.5 text-[11px] text-amber-800">
                <Info size={13} className="mt-0.5 shrink-0" />
                {ownerData.sales_forecast.warning}
              </p>
            )}
          </div>

          <h4 className="mt-5 text-xs font-bold uppercase tracking-wider text-slate-400">
            Inventory Run-Out Estimates
          </h4>
          <div className="mt-2.5 max-h-60 space-y-2.5 overflow-y-auto pr-1">
            {ownerData.stock_signals.length === 0 ? (
              <p className="text-xs text-slate-400">No active stock items found.</p>
            ) : (
              ownerData.stock_signals.map((sig) => (
                <div
                  key={sig.item_id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">
                      {sig.item_name}{" "}
                      <span className="font-normal text-slate-500">({sig.workshop_name})</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">{sig.recommendation}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        sig.quantity_on_hand <= sig.reorder_threshold
                          ? "bg-rose-50 text-rose-700"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {sig.quantity_on_hand} left
                    </span>
                    <p className="mt-1 text-[10px] text-slate-400">
                      {sig.evidence_status === "sufficient" && sig.avg_daily_usage
                        ? `${sig.avg_daily_usage}/day`
                        : "Zero 30d usage"}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Bounded Owner Natural-Language Business Assistant */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Sparkles size={17} className="text-blue-600" /> Bounded Business Analytics Assistant
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Permission-checked natural-language queries backed directly by PostgreSQL records. Unsupported queries are safely rejected.
            </p>
          </div>

          <form onSubmit={(e) => handleAskAssistant(e)} className="mt-4 flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask e.g. Which branch had the lowest invoiced sales?"
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
            />
            <button
              type="submit"
              disabled={asking}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Send size={14} />
              {asking ? "Checking..." : "Ask"}
            </button>
          </form>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {[
              "Which branch had the highest invoiced sales?",
              "Which branch had the lowest invoiced sales?",
              "Show low-stock alerts",
              "What is the provisional operational balance?",
              "How many repeat customers?",
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={(e) => handleAskAssistant(e, chip)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
              >
                {chip}
              </button>
            ))}
          </div>

          <div className="mt-4 flex-1 rounded-xl border border-slate-200 bg-slate-50/80 p-4">
            {assistantReply ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      assistantReply.supported
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {assistantReply.supported ? `Verified Intent: ${assistantReply.intent}` : "Unsupported Query"}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-800">{assistantReply.answer}</p>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Select a preset question above or type your own query to inspect verified branch revenue, stock alerts, customer retention, or provisional operational balance.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* ===================================================
          ROW 4: RECENT JOBS & APPOINTMENTS + QUICK LINKS
         =================================================== */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 p-5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Recent Service Jobs</h3>
              <p className="text-xs text-slate-400">Cross-branch summary (managed by Branch Managers)</p>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-500">
              Oversight
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recent_jobs.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">No service jobs recorded yet.</p>
            ) : (
              data.recent_jobs.map((j) => (
                <div key={j.id} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900">
                      Job #{j.id} · {j.vehicle || `Vehicle #${j.id}`}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {j.customer ? `${j.customer} · ` : ""}
                      {j.service || "General Maintenance"}
                    </p>
                  </div>
                  <StatusBadge status={j.status} />
                </div>
              ))
            )}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 p-5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Recent Appointments</h3>
              <p className="text-xs text-slate-400">Cross-branch booking activity (managed by Branch Managers)</p>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-500">
              Oversight
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {data.recent_appointments.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-400">No appointments scheduled yet.</p>
            ) : (
              data.recent_appointments.map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900">
                      {a.customer || "Booking"} · {a.preferred_date}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">{a.service_description}</p>
                  </div>
                  <StatusBadge status={a.status} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Quick Actions Bar (Owner oversight links) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Branches & Staff", desc: "Add workshops & appoint branch managers", href: "/dashboard/branches", icon: Building2 },
          { label: "Branch Inventory", desc: "Monitor cross-branch stock & alerts", href: "/dashboard/inventory", icon: Clock },
          { label: "Procurement Ledger", desc: "Review supplier spend & receipts", href: "/dashboard/procurement", icon: ShoppingBag },
          { label: "Billing & Invoices", desc: "Inspect finalized branch revenue", href: "/dashboard/invoices", icon: Receipt },
        ].map((q) => {
          const Icon = q.icon;
          return (
            <Link
              key={q.href}
              href={q.href}
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-blue-300 hover:bg-blue-50/40"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Icon size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900">{q.label}</p>
                <p className="truncate text-[11px] text-slate-500">{q.desc}</p>
              </div>
              <ArrowUpRight size={16} className="text-slate-400" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <DashboardShell
      title={(u) =>
        u.role === "owner"
          ? "Super Owner Overview"
          : u.role === "manager"
          ? "Branch Manager Overview"
          : u.role === "customer"
          ? "Customer Portal"
          : "Mechanic Workspace"
      }
      subtitle={(u) =>
        u.role === "owner"
          ? "Multi-branch executive analytics, vehicle inflow, forecasts & bounded AI insights"
          : u.role === "manager"
          ? "Daily operational queue, expected arrivals, active bays & mechanic workload"
          : u.role === "customer"
          ? "Your vehicles, service bookings, live repair progress & digital invoices"
          : "Assigned service jobs, task progress & branch parts status"
      }
    >
      {({ user, selectedWorkshopId }) => (
        <OverviewContent user={user} selectedWorkshopId={selectedWorkshopId} />
      )}
    </DashboardShell>
  );
}
