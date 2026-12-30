"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import {
  Wrench,
  Plus,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Receipt,
  CarFront,
  UserRound,
  Building2,
  Clock3,
  ClipboardList,
  X,
  Check,
  FileText,
  ChevronRight,
  Star,
  RefreshCw,
  MessageSquareWarning,
  CheckCheck,
  ScanEye,
  Trash2,
} from "lucide-react";

import ConfirmDeleteModal from "@/components/dashboard/ConfirmDeleteModal";
import DashboardShell from "@/components/dashboard/DashboardShell";
import JobBillModal from "@/components/dashboard/JobBillModal";

import "./jobs.css";

import {
  addExtraBillLine,
  addJobTask,
  approveAdditionalTask,
  deleteServiceJob,
  fetchInventory,
  fetchInvoiceByJob,
  fetchServiceFeedback,
  fetchServiceJobs,
  generateInvoiceDraft,
  recordStockMovement,
  reviewServiceFeedback,
  submitServiceFeedback,
  updateJobTask,
  updateServiceJobStatus,
} from "@/lib/api";

import type { InventoryItem, Invoice, ServiceFeedback, ServiceJob, User } from "@/types";

const JOB_STEPS = [
  { key: "checked_in", label: "Checked In" },
  { key: "in_progress", label: "In Progress" },
  { key: "waiting_approval", label: "Approval" },
  { key: "ready_for_billing", label: "Billing" },
  { key: "completed", label: "Completed" },
  { key: "released", label: "Released" },
];

function getStepIndex(status: string): number {
  const idx = JOB_STEPS.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : 0;
}

function JobsContent({
  user,
  selectedWorkshopId,
}: {
  user: User;
  selectedWorkshopId?: number;
}) {
  const [jobs, setJobs] = useState<ServiceJob[]>([]);
  const [feedbackList, setFeedbackList] = useState<ServiceFeedback[]>([]);
  const [lastRefreshed, setLastRefreshed] = useState<string>(() => new Date().toLocaleTimeString());

  // Feedback / Dispute form state
  const [reviewingJobId, setReviewingJobId] = useState<number | null>(null);
  const [ratingVal, setRatingVal] = useState<number>(5);
  const [fbComment, setFbComment] = useState("");
  const [hasDispute, setHasDispute] = useState(false);
  const [disputedItem, setDisputedItem] = useState("");

  // Manager dispute resolution state
  const [resolvingFbId, setResolvingFbId] = useState<number | null>(null);
  const [resolutionNote, setResolutionNote] = useState("");

  const [msg, setMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [deleteTargetJobId, setDeleteTargetJobId] = useState<number | null>(null);
  const [deletingJob, setDeletingJob] = useState(false);
  const [billModalInv, setBillModalInv] = useState<Invoice | null>(null);
  const [billLoading, setBillLoading] = useState(false);
  const [billError, setBillError] = useState("");
  const [extraBillJobId, setExtraBillJobId] = useState<number | null>(null);
  const [extraDesc, setExtraDesc] = useState("");
  const [extraType, setExtraType] = useState<"service" | "part" | "labor">("service");
  const [extraQty, setExtraQty] = useState("1");
  const [extraPrice, setExtraPrice] = useState("500");

  // Add Task Form
  const [addingTaskJobId, setAddingTaskJobId] = useState<number | null>(null);

  // Mechanic inline part consumption linked to job_task_id
  const [branchParts, setBranchParts] = useState<InventoryItem[]>([]);
  const [partTaskId, setPartTaskId] = useState<number | null>(null);
  const [selectedPartId, setSelectedPartId] = useState<number | "">("");
  const [partQty, setPartQty] = useState("1");

  const [taskDesc, setTaskDesc] = useState("");
  const [taskCost, setTaskCost] = useState("2500");

  const [isAdditional, setIsAdditional] = useState(
    user.role === "employee"
  );

  // --------------------------------
  // LOAD SERVICE JOBS
  // --------------------------------

  const loadJobs = async (silent = false) => {
    try {
      const [list, fbList] = await Promise.all([
        fetchServiceJobs(selectedWorkshopId, silent),
        fetchServiceFeedback(selectedWorkshopId, silent),
      ]);
      setJobs(list);
      setFeedbackList(fbList);
      setLastRefreshed(new Date().toLocaleTimeString());
    } catch (err) {
      if (!silent) {
        setMsg({
          type: "err",
          text:
            err instanceof Error
              ? err.message
              : "Failed to load service jobs.",
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadJobs();

    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadJobs(true);
      }
    }, 3000);

    const onFocus = () => loadJobs(true);
    window.addEventListener("focus", onFocus);

    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorkshopId]);

  // --------------------------------
  // ADD TASK
  // --------------------------------

  const handleAddTask = async (
    e: React.FormEvent,
    jobId: number
  ) => {
    e.preventDefault();

    setMsg(null);

    try {
      await addJobTask(jobId, {
        description: taskDesc,
        estimated_cost: Number(taskCost || 0),
        is_additional:
          user.role === "employee" || user.role === "staff"
            ? true
            : isAdditional,
      });

      setMsg({
        type: "ok",
        text: "Task added to service job successfully.",
      });

      setTaskDesc("");
      setTaskCost("2500");
      setAddingTaskJobId(null);

      await loadJobs();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to add task.",
      });
    }
  };

  // --------------------------------
  // COMPLETE TASK
  // --------------------------------

  const handleCompleteTask = async (taskId: number) => {
    setMsg(null);

    try {
      await updateJobTask(taskId, {
        status: "completed",
      });

      setMsg({
        type: "ok",
        text: `Task #${taskId} marked as completed.`,
      });

      await loadJobs();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Cannot update task.",
      });
    }
  };

  // --------------------------------
  // CUSTOMER APPROVAL
  // --------------------------------

  const handleCustomerApprove = async (
    taskId: number,
    approved: boolean
  ) => {
    setMsg(null);

    try {
      await approveAdditionalTask(
        taskId,
        approved,
        approved
          ? "Approved via portal"
          : "Declined by owner"
      );

      setMsg({
        type: "ok",
        text: approved
          ? "Additional repair approved successfully."
          : "Additional repair rejected. It will not be billed.",
      });

      await loadJobs();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to record decision.",
      });
    }
  };

  // --------------------------------
  // UPDATE JOB STATUS
  // --------------------------------

  const handleMoveStatus = async (
    jobId: number,
    status: string
  ) => {
    setMsg(null);

    try {
      await updateServiceJobStatus(jobId, status);

      setMsg({
        type: "ok",
        text: `Job #${jobId} moved to ${status.replace(/_/g, " ")}.`,
      });

      await loadJobs();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Transition blocked.",
      });
    }
  };

  // --------------------------------
  // GENERATE INVOICE
  // --------------------------------

  const handleGenerateBill = async (jobId: number) => {
    setMsg(null);

    try {
      const inv = await generateInvoiceDraft({
        job_id: jobId,
        tax_rate: 16,
      });

      setMsg({
        type: "ok",
        text: `Draft Invoice ${inv.invoice_number} generated successfully.`,
      });

      await loadJobs();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Job blocked for billing.",
      });
    }
  };

  // --------------------------------
  // STATUS CLASS
  // --------------------------------

  const getJobStatusClass = (status: string) => {
    switch (status.toLowerCase()) {
      case "completed":
        return "jobs-status-completed";

      case "ready_for_billing":
        return "jobs-status-billing";

      case "released":
        return "jobs-status-released";

      case "in_progress":
        return "jobs-status-progress";

      case "inspection":
        return "jobs-status-inspection";

      default:
        return "jobs-status-default";
    }
  };

  // --------------------------------
  // TASK STATUS CLASS
  // --------------------------------

  const getTaskStatusClass = (status: string) => {
    switch (status.toLowerCase()) {
      case "completed":
        return "jobs-task-completed";

      case "cancelled":
        return "jobs-task-cancelled";

      case "in_progress":
        return "jobs-task-progress";

      default:
        return "jobs-task-default";
    }
  };

  return (
    <div className="jobs-page">

      {/* =================================
          NOTIFICATION
      ================================= */}

      {msg && (
        <div
          className={`jobs-message ${
            msg.type === "ok"
              ? "jobs-message-success"
              : "jobs-message-error"
          }`}
        >
          <span className="jobs-message-indicator" />

          <p>{msg.text}</p>

          <button
            type="button"
            onClick={() => setMsg(null)}
            aria-label="Close notification"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* =================================
          PAGE INTRODUCTION
      ================================= */}

      <div className="jobs-intro">

        <div className="jobs-intro-content">

          <div className="jobs-intro-icon">
            <Wrench size={23} />
          </div>

          <div>
            <h2>Service Job Management</h2>

            <p>
              Monitor repair operations, manage tasks and track
              service progress across your workshop.
            </p>
          </div>

        </div>

        <div className="jobs-live-indicator">
          <span />
          Live Workflow
        </div>

      </div>

      {/* =================================
          JOB SUMMARY
      ================================= */}

      <div className="jobs-summary-grid">

        <div className="jobs-summary-card">

          <div className="jobs-summary-top">
            <div className="jobs-summary-icon jobs-summary-blue">
              <ClipboardList size={20} />
            </div>

            <span>Total Jobs</span>
          </div>

          <h3>{jobs.length}</h3>

          <p>Service records in current scope</p>

        </div>

        <div className="jobs-summary-card">

          <div className="jobs-summary-top">
            <div className="jobs-summary-icon jobs-summary-amber">
              <Clock3 size={20} />
            </div>

            <span>In Progress</span>
          </div>

          <h3>
            {
              jobs.filter(
                (job) =>
                  job.status !== "completed" &&
                  job.status !== "released" &&
                  job.status !== "ready_for_billing"
              ).length
            }
          </h3>

          <p>Jobs currently in workflow</p>

        </div>

        <div className="jobs-summary-card">

          <div className="jobs-summary-top">
            <div className="jobs-summary-icon jobs-summary-green">
              <CheckCircle2 size={20} />
            </div>

            <span>Completed</span>
          </div>

          <h3>
            {
              jobs.filter(
                (job) =>
                  job.status === "completed" ||
                  job.status === "released"
              ).length
            }
          </h3>

          <p>Completed or released jobs</p>

        </div>

        <div className="jobs-summary-card">

          <div className="jobs-summary-top">
            <div className="jobs-summary-icon jobs-summary-purple">
              <Receipt size={20} />
            </div>

            <span>Ready for Billing</span>
          </div>

          <h3>
            {
              jobs.filter(
                (job) => job.status === "ready_for_billing"
              ).length
            }
          </h3>

          <p>Jobs awaiting invoice generation</p>

        </div>

      </div>

      {/* =================================
          SERVICE JOBS SECTION
      ================================= */}

      <section className="jobs-section">

        <div className="jobs-section-header">

          <div className="jobs-section-heading">

            <div className="jobs-section-icon">
              <Wrench size={19} />
            </div>

            <div>
              <h2>Service Jobs</h2>

              <p>
                Manage vehicle repairs, tasks and customer approvals.
              </p>
            </div>

          </div>

          <span className="jobs-record-count">
            {jobs.length} Records
          </span>

        </div>

        {/* LOADING */}

        {loading ? (

          <div className="jobs-empty-state">
            <div className="jobs-loading-spinner" />
            <h3>Loading Service Jobs</h3>
            <p>Please wait while we retrieve your records.</p>
          </div>

        ) : jobs.length === 0 ? (

          /* EMPTY STATE */

          <div className="jobs-empty-state">

            <div className="jobs-empty-icon">
              <Wrench size={27} />
            </div>

            <h3>No Service Jobs Yet</h3>

            <p>
              There are no service jobs in your current scope.
              Confirm an appointment and use Check-In &amp; Open Job
              to begin.
            </p>

          </div>

        ) : (

          /* JOB LIST */

          <div className="jobs-list">

            {jobs.map((job) => (

              <article key={job.id} className="jobs-card">

                {/* JOB HEADER */}

                <div className="jobs-card-header">

                  <div className="jobs-card-main">

                    <div className="jobs-card-icon">
                      <Wrench size={21} />
                    </div>

                    <div className="jobs-card-title">

                      <div className="jobs-card-title-row">

                        <h3>
                          Service Job #{job.id}
                        </h3>

                        <span
                          className={`jobs-status-badge ${getJobStatusClass(
                            job.status
                          )}`}
                        >
                          <span />
                          {job.status === "completed"
                            ? "Complete Work"
                            : job.status.replace(/_/g, " ")}
                        </span>

                      </div>

                      <p>
                        {job.symptoms || "Routine Service"}
                      </p>

                    </div>

                  </div>

                  {/* JOB ACTIONS */}

                  <div className="jobs-header-actions">

                    {(user.role === "manager" ||
                      user.role === "staff" ||
                      user.role === "customer") && (
                      <Link
                        href="/dashboard/inspections"
                        className="jobs-btn jobs-btn-secondary"
                      >
                        <ScanEye size={15} />
                        {user.role === "customer"
                          ? "Inspection Report"
                          : "Gate Inspection"}
                      </Link>
                    )}

                    {user.role === "manager" && (

                      <>

                        <button
                          type="button"
                          onClick={() => {
                            setAddingTaskJobId(
                              addingTaskJobId === job.id
                                ? null
                                : job.id
                            );

                            setTaskDesc("");
                            setTaskCost("2500");
                          }}
                          className="jobs-btn jobs-btn-secondary"
                        >
                          <Plus size={15} />
                          Add Task
                        </button>

                        {job.status !== "completed" &&
                          job.status !== "released" && (
                            <button
                              type="button"
                              onClick={() =>
                                handleMoveStatus(
                                  job.id,
                                  "ready_for_billing"
                                )
                              }
                              className="jobs-btn jobs-btn-indigo"
                            >
                              <CheckCircle2 size={15} />
                              Mark Ready for Billing
                            </button>
                          )}

                        {job.status === "ready_for_billing" && (
                          <button
                            type="button"
                            onClick={() =>
                              handleGenerateBill(job.id)
                            }
                            className="jobs-btn jobs-btn-green"
                          >
                            <Receipt size={15} />
                            Generate Invoice
                          </button>
                        )}

                      </>

                    )}

                    {job.status === "completed" &&
                      (user.role === "manager" ||
                        user.role === "employee" ||
                        user.role === "staff") && (
                        <button
                          type="button"
                          onClick={() => handleMoveStatus(job.id, "released")}
                          className="jobs-btn jobs-btn-primary"
                        >
                          <CheckCheck size={15} />
                          Release Vehicle
                        </button>
                      )}

                    {(user.role === "employee" ||
                      user.role === "staff" ||
                      user.role === "manager") && (
                      <button
                        type="button"
                        onClick={() => {
                          setExtraBillJobId(
                            extraBillJobId === job.id ? null : job.id
                          );
                          setExtraDesc("");
                          setExtraType("service");
                          setExtraQty("1");
                          setExtraPrice("500");
                        }}
                        className="jobs-btn jobs-btn-indigo"
                      >
                        <Receipt size={15} />
                        Extra Work Billing
                      </button>
                    )}

                    {user.role === "employee" && (

                      <button
                        type="button"
                        onClick={() => {
                          setIsAdditional(true);

                          setAddingTaskJobId(
                            addingTaskJobId === job.id
                              ? null
                              : job.id
                          );

                          setTaskDesc("");
                          setTaskCost("2500");
                        }}
                        className="jobs-btn jobs-btn-amber"
                      >
                        <Plus size={15} />
                        Propose Extra Repair
                      </button>

                    )}

                    {(job.status === "completed" ||
                      job.status === "released" ||
                      job.invoice_id ||
                      job.tasks.some((t) => t.status === "completed") ||
                      (job.parts_used && job.parts_used.length > 0)) && (
                      <button
                        type="button"
                        onClick={async () => {
                          setBillError("");
                          setBillLoading(true);
                          try {
                            const inv = await fetchInvoiceByJob(job.id);
                            setBillModalInv(inv);
                          } catch (err) {
                            setBillError(
                              err instanceof Error
                                ? err.message
                                : "Failed to load bill."
                            );
                          } finally {
                            setBillLoading(false);
                          }
                        }}
                        className="jobs-btn jobs-btn-green"
                      >
                        <Receipt size={15} />
                        Bill{job.invoice_total ? ` (PKR ${Number(job.invoice_total).toLocaleString()})` : ""}
                      </button>
                    )}

                    {(user.role === "manager" ||
                      user.role === "employee" ||
                      user.role === "staff") && (
                      <button
                        type="button"
                        onClick={() => setDeleteTargetJobId(job.id)}
                        className="jobs-btn jobs-btn-red"
                      >
                        <Trash2 size={15} />
                        Delete
                      </button>
                    )}

                  </div>

                </div>

                {/* JOB INFORMATION */}

                <div className="jobs-info-grid">

                  <div className="jobs-info-item">
                    <div className="jobs-info-icon">
                      <CarFront size={16} />
                    </div>

                    <div>
                      <span>Vehicle</span>

                      <strong>
                        {job.vehicle_label ||
                          `Vehicle #${job.vehicle_id}`}
                      </strong>
                    </div>
                  </div>

                  <div className="jobs-info-item">
                    <div className="jobs-info-icon">
                      <UserRound size={16} />
                    </div>

                    <div>
                      <span>Customer</span>

                      <strong>
                        {job.customer_name || "Customer"}
                      </strong>
                    </div>
                  </div>

                  <div className="jobs-info-item">
                    <div className="jobs-info-icon">
                      <Building2 size={16} />
                    </div>

                    <div>
                      <span>Workshop Branch</span>

                      <strong>
                        {job.workshop_name ||
                          `Branch #${job.workshop_id}`}
                      </strong>
                    </div>
                  </div>

                  <div className="jobs-info-item">
                    <div className="jobs-info-icon">
                      <ClipboardList size={16} />
                    </div>

                    <div>
                      <span>Repair Tasks</span>

                      <strong>
                        {job.tasks.length} Tasks
                      </strong>
                    </div>
                  </div>

                </div>

                {/* EXTRA WORK BILLING FORM */}
                {extraBillJobId === job.id && (
                  <div className="jobs-add-task-panel">
                    <div className="jobs-add-task-heading">
                      <div>
                        <h4>Extra Work Billing</h4>
                        <p>
                          Manually add service charges or non-inventory parts to this car&apos;s bill.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExtraBillJobId(null)}
                        className="jobs-close-btn"
                      >
                        <X size={17} />
                      </button>
                    </div>

                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!extraDesc.trim()) return;
                        setMsg(null);
                        try {
                          const updatedInv = await addExtraBillLine(job.id, {
                            description: extraDesc.trim(),
                            line_type: extraType,
                            quantity: Number(extraQty || 1),
                            unit_price: Number(extraPrice || 0),
                          });
                          setMsg({
                            type: "ok",
                            text: `Added "${extraDesc.trim()}" to bill (Total: PKR ${Number(updatedInv.total_amount).toLocaleString()}).`,
                          });
                          setExtraBillJobId(null);
                          await loadJobs(true);
                        } catch (err) {
                          setMsg({
                            type: "err",
                            text:
                              err instanceof Error
                                ? err.message
                                : "Failed to add extra billing item.",
                          });
                        }
                      }}
                      className="jobs-task-form"
                    >
                      <div className="jobs-task-field jobs-task-description">
                        <label>Charge / Item Name</label>
                        <input
                          required
                          placeholder="e.g. Service Charges, Car Wash, External Part"
                          value={extraDesc}
                          onChange={(e) => setExtraDesc(e.target.value)}
                        />
                      </div>

                      <div className="jobs-task-field">
                        <label>Type</label>
                        <select
                          value={extraType}
                          onChange={(e) =>
                            setExtraType(e.target.value as "service" | "part" | "labor")
                          }
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                        >
                          <option value="service">Service Charges</option>
                          <option value="labor">Labor / Work</option>
                          <option value="part">Non-Inventory Part</option>
                        </select>
                      </div>

                      <div className="jobs-task-field">
                        <label>Qty</label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={extraQty}
                          onChange={(e) => setExtraQty(e.target.value)}
                        />
                      </div>

                      <div className="jobs-task-field">
                        <label>Unit Price (PKR)</label>
                        <input
                          type="number"
                          min={0}
                          required
                          value={extraPrice}
                          onChange={(e) => setExtraPrice(e.target.value)}
                        />
                      </div>

                      <div className="jobs-task-form-actions">
                        <button type="submit" className="jobs-btn jobs-btn-primary">
                          <Check size={15} />
                          Add to Bill
                        </button>
                        <button
                          type="button"
                          onClick={() => setExtraBillJobId(null)}
                          className="jobs-btn jobs-btn-light"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* ADD TASK FORM */}

                {addingTaskJobId === job.id && (

                  <div className="jobs-add-task-panel">

                    <div className="jobs-add-task-heading">

                      <div>
                        <h4>Add Repair Task</h4>

                        <p>
                          Provide details of the repair or additional work.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setAddingTaskJobId(null)}
                        className="jobs-close-btn"
                      >
                        <X size={17} />
                      </button>

                    </div>

                    <form
                      onSubmit={(e) =>
                        handleAddTask(e, job.id)
                      }
                      className="jobs-task-form"
                    >

                      <div className="jobs-task-field jobs-task-description">
                        <label>Task Description</label>

                        <input
                          required
                          placeholder="e.g. Replace brake pads"
                          value={taskDesc}
                          onChange={(e) =>
                            setTaskDesc(e.target.value)
                          }
                        />
                      </div>

                      <div className="jobs-task-field">
                        <label>Estimated Cost (PKR)</label>

                        <input
                          type="number"
                          min={0}
                          placeholder="2500"
                          value={taskCost}
                          onChange={(e) =>
                            setTaskCost(e.target.value)
                          }
                        />
                      </div>

                      {user.role !== "employee" && (

                        <label className="jobs-approval-checkbox">

                          <input
                            type="checkbox"
                            checked={isAdditional}
                            onChange={(e) =>
                              setIsAdditional(e.target.checked)
                            }
                          />

                          <span>
                            Requires Customer Approval
                          </span>

                        </label>

                      )}

                      <div className="jobs-task-form-actions">

                        <button
                          type="submit"
                          className="jobs-btn jobs-btn-primary"
                        >
                          <Check size={15} />
                          Save Task
                        </button>

                        <button
                          type="button"
                          onClick={() => setAddingTaskJobId(null)}
                          className="jobs-btn jobs-btn-light"
                        >
                          Cancel
                        </button>

                      </div>

                    </form>

                  </div>

                )}

                {/* LIVE SERVICE PROGRESS TIMELINE (Module 4) */}
                <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-4">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold uppercase tracking-wider text-slate-500">
                      Live Service Progress Timeline
                    </span>
                    <div className="flex items-center gap-3 text-slate-400">
                      <span>
                        Last updated:{" "}
                        {new Date(job.updated_at || job.created_at).toLocaleString()} (Refreshed {lastRefreshed})
                      </span>
                      <button
                        type="button"
                        onClick={() => loadJobs(false)}
                        className="inline-flex items-center gap-1 font-bold text-blue-600 hover:text-blue-700"
                      >
                        <RefreshCw size={12} /> Refresh
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {JOB_STEPS.map((st, idx) => {
                      const currentIdx = getStepIndex(job.status);
                      const reached = idx <= currentIdx;
                      const current = idx === currentIdx;
                      const canClickStep =
                        user.role === "manager" ||
                        user.role === "employee" ||
                        user.role === "staff";
                      return (
                        <button
                          key={st.key}
                          type="button"
                          disabled={!canClickStep}
                          onClick={() => {
                            if (canClickStep && st.key !== job.status) {
                              handleMoveStatus(job.id, st.key);
                            }
                          }}
                          className={`rounded-xl border px-2.5 py-2 text-center text-[11px] font-bold transition ${
                            current
                              ? "border-blue-500 bg-blue-600 text-white shadow-sm"
                              : reached
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              : "border-slate-200 bg-white text-slate-400 hover:border-blue-300 hover:text-slate-700"
                          } ${canClickStep ? "cursor-pointer" : "cursor-default"}`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* TASKS SECTION */}

                <div className="jobs-tasks-section">

                  <div className="jobs-tasks-heading">

                    <div>
                      <h4>Repair Tasks</h4>

                      <p>
                        Individual tasks and their completion status.
                      </p>
                    </div>

                    <span>
                      {job.tasks.length} Tasks
                    </span>

                  </div>

                  {(() => {
                    const visibleTasks =
                      user.role === "employee" || user.role === "staff"
                        ? job.tasks.filter(
                            (t) => !t.is_additional || t.customer_approved === true
                          )
                        : job.tasks;

                    if (visibleTasks.length === 0) {
                      return (
                        <div className="jobs-no-tasks">
                          <ClipboardList size={18} />
                          <span>No tasks assigned to this job yet.</span>
                        </div>
                      );
                    }

                    return (
                    <div className="jobs-task-list">

                      {visibleTasks.map((t) => (

                        <div key={t.id} className="jobs-task-card">

                          {/* TASK DETAILS */}

                          <div className="jobs-task-main">

                            <div className="jobs-task-icon">
                              <Wrench size={16} />
                            </div>

                            <div className="jobs-task-details">

                              <div className="jobs-task-title-row">

                                <h5>{t.description}</h5>

                                {t.is_additional && (
                                  <span className="jobs-tag jobs-tag-additional">
                                    Additional Work
                                  </span>
                                )}

                                {t.is_additional &&
                                  t.customer_approved === true && (
                                    <span className="jobs-tag jobs-tag-approved">
                                      Approved
                                    </span>
                                  )}

                                {t.is_additional &&
                                  t.customer_approved === false && (
                                    <span className="jobs-tag jobs-tag-rejected">
                                      Rejected
                                    </span>
                                  )}

                                {t.is_additional &&
                                  t.customer_approved === null && (
                                    <span className="jobs-tag jobs-tag-pending">
                                      <AlertCircle size={11} />
                                      Approval Sent
                                    </span>
                                  )}

                              </div>

                              <div className="jobs-task-meta">

                                <span>
                                  Est. PKR{" "}
                                  {Number(
                                    t.estimated_cost || 0
                                  ).toLocaleString()}
                                </span>

                                <span className="jobs-meta-divider" />

                                <span className="jobs-task-status">
                                  Status:
                                  <strong
                                    className={getTaskStatusClass(
                                      t.is_additional &&
                                        t.customer_approved === false
                                        ? "cancelled"
                                        : t.is_additional &&
                                          t.customer_approved === null
                                        ? "in_progress"
                                        : t.status === "pending" &&
                                          job.status === "checked_in" &&
                                          (!t.is_additional ||
                                            t.customer_approved === true)
                                        ? "in_progress"
                                        : t.status
                                    )}
                                  >
                                    {t.status === "completed"
                                      ? "✓ Done"
                                      : t.is_additional &&
                                        t.customer_approved === false
                                      ? "Rejected"
                                      : t.is_additional &&
                                        t.customer_approved === null
                                      ? "Approval Sent (In Progress)"
                                      : t.is_additional &&
                                        t.customer_approved === true
                                      ? "Approved · In Progress"
                                      : t.status === "pending" &&
                                        job.status === "checked_in" &&
                                        (!t.is_additional ||
                                          t.customer_approved === true)
                                      ? "in progress"
                                      : t.status.replace(/_/g, " ")}
                                  </strong>
                                </span>

                                {t.mechanic_name && (
                                  <>
                                    <span className="jobs-meta-divider" />

                                    <span>
                                      Assigned: {t.mechanic_name}
                                    </span>
                                  </>
                                )}

                              </div>

                            </div>

                          </div>

                          {/* TASK ACTIONS */}

                          <div className="jobs-task-actions">

                            {user.role === "customer" &&
                              t.is_additional &&
                              t.customer_approved === null && (

                                <>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCustomerApprove(t.id, true)
                                    }
                                    className="jobs-btn jobs-btn-green"
                                  >
                                    <CheckCircle2 size={14} />
                                    Approve
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCustomerApprove(t.id, false)
                                    }
                                    className="jobs-btn jobs-btn-red"
                                  >
                                    <XCircle size={14} />
                                    Reject
                                  </button>

                                </>

                              )}

                            {(user.role === "employee" ||
                              user.role === "staff") &&
                              t.status !== "completed" &&
                              t.status !== "cancelled" && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (partTaskId === t.id) {
                                      setPartTaskId(null);
                                      return;
                                    }
                                    setPartTaskId(t.id);
                                    setPartQty("1");
                                    if (branchParts.length === 0) {
                                      try {
                                        const inv = await fetchInventory();
                                        setBranchParts(inv);
                                        if (inv.length > 0) setSelectedPartId(inv[0].id);
                                      } catch {
                                        setBranchParts([]);
                                      }
                                    }
                                  }}
                                  className="jobs-btn jobs-btn-secondary"
                                >
                                  <Plus size={14} />
                                  Log Part
                                </button>
                              )}

                            {(user.role === "manager" ||
                              user.role === "employee" ||
                              user.role === "staff") &&
                              t.status !== "completed" &&
                              t.status !== "cancelled" &&
                              (!t.is_additional ||
                                t.customer_approved === true) && (

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCompleteTask(t.id)
                                  }
                                  className="jobs-btn jobs-btn-complete"
                                >
                                  <CheckCircle2 size={15} />
                                  Done
                                </button>

                              )}

                          </div>

                          {partTaskId === t.id && (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                if (!selectedPartId) return;
                                setMsg(null);
                                try {
                                  await recordStockMovement({
                                    item_id: Number(selectedPartId),
                                    movement_type: "consumption",
                                    quantity: Number(partQty),
                                    job_task_id: t.id,
                                    reference_note: `Consumed on Task #${t.id}`,
                                    idempotency_key: `task-${t.id}-part-${selectedPartId}-${Date.now()}`,
                                  });
                                  if (t.status === "pending") {
                                    await updateJobTask(t.id, {
                                      status: "in_progress",
                                    });
                                  }
                                  setMsg({
                                    type: "ok",
                                    text: `Part usage logged on Task #${t.id} (task remains In Progress until Done is clicked).`,
                                  });
                                  setPartTaskId(null);
                                  const [inv] = await Promise.all([
                                    fetchInventory(),
                                    loadJobs(),
                                  ]);
                                  setBranchParts(inv);
                                } catch (err) {
                                  setMsg({
                                    type: "err",
                                    text:
                                      err instanceof Error
                                        ? err.message
                                        : "Failed to log part usage.",
                                  });
                                }
                              }}
                              className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                            >
                              <select
                                required
                                value={selectedPartId}
                                onChange={(e) =>
                                  setSelectedPartId(
                                    e.target.value ? Number(e.target.value) : ""
                                  )
                                }
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                              >
                                <option value="">Select Spare Part</option>
                                {branchParts.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} (Available: {p.quantity_on_hand})
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                min={1}
                                required
                                value={partQty}
                                onChange={(e) => setPartQty(e.target.value)}
                                className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                              />
                              <button
                                type="submit"
                                className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-900 hover:bg-amber-500"
                              >
                                Done
                              </button>
                              <button
                                type="button"
                                onClick={() => setPartTaskId(null)}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600"
                              >
                                Cancel
                              </button>
                            </form>
                          )}

                        </div>

                      ))}

                    </div>
                    );
                  })()}

                  {job.parts_used && job.parts_used.length > 0 && (
                    <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                      <div className="mb-2 flex items-center justify-between text-xs font-bold text-emerald-800">
                        <span>Spare Parts Used ({job.parts_used.length})</span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                          ✓ Done
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {job.parts_used.map((pu, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 text-xs text-slate-700 ring-1 ring-emerald-100"
                          >
                            <span className="font-semibold">
                              {pu.name} × {pu.quantity}
                            </span>
                            <strong className="text-emerald-700">
                              PKR {Number(pu.total_price).toLocaleString()}
                            </strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                </div>

                {/* FEEDBACK & DISPUTE SECTION (Module 4) */}
                {(() => {
                  const jobFb = feedbackList.find((f) => f.job_id === job.id);
                  const canRate =
                    user.role === "customer" &&
                    (job.status === "completed" || job.status === "released") &&
                    !jobFb;

                  if (!jobFb && !canRate) return null;

                  return (
                    <div className="border-t border-slate-100 bg-slate-50/50 px-6 py-4">
                      {jobFb ? (
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-900">
                                Customer Rating: {jobFb.rating}/5 ★
                              </span>
                              {jobFb.has_dispute && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                                  <MessageSquareWarning size={11} /> Dispute ({jobFb.dispute_status.replace("_", " ")})
                                </span>
                              )}
                            </div>
                            {jobFb.comment && (
                              <p className="mt-1 text-xs text-slate-600">{jobFb.comment}</p>
                            )}
                            {jobFb.disputed_item && (
                              <p className="mt-1 text-xs font-semibold text-rose-700">
                                Disputed item: {jobFb.disputed_item}
                              </p>
                            )}
                            {jobFb.manager_resolution_note && (
                              <p className="mt-1 text-xs font-semibold text-emerald-700">
                                Manager Review Note: {jobFb.manager_resolution_note}
                              </p>
                            )}
                          </div>

                          {user.role === "manager" &&
                            jobFb.has_dispute &&
                            jobFb.dispute_status === "pending_review" && (
                              <div>
                                {resolvingFbId === jobFb.id ? (
                                  <form
                                    onSubmit={async (e) => {
                                      e.preventDefault();
                                      try {
                                        await reviewServiceFeedback(jobFb.id, {
                                          dispute_status: "resolved",
                                          manager_resolution_note: resolutionNote,
                                        });
                                        setResolvingFbId(null);
                                        setResolutionNote("");
                                        setMsg({ type: "ok", text: "Dispute marked as resolved." });
                                        loadJobs();
                                      } catch (err) {
                                        setMsg({ type: "err", text: err instanceof Error ? err.message : "Failed." });
                                      }
                                    }}
                                    className="flex flex-wrap items-center gap-2"
                                  >
                                    <input
                                      required
                                      minLength={3}
                                      placeholder="Resolution note"
                                      value={resolutionNote}
                                      onChange={(e) => setResolutionNote(e.target.value)}
                                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs"
                                    />
                                    <button
                                      type="submit"
                                      className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white"
                                    >
                                      Resolve
                                    </button>
                                  </form>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setResolvingFbId(jobFb.id)}
                                    className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800"
                                  >
                                    Review Dispute
                                  </button>
                                )}
                              </div>
                            )}
                        </div>
                      ) : (
                        <div>
                          {reviewingJobId === job.id ? (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                try {
                                  await submitServiceFeedback(job.id, {
                                    rating: ratingVal,
                                    comment: fbComment || undefined,
                                    has_dispute: hasDispute,
                                    disputed_item: hasDispute ? disputedItem : undefined,
                                  });
                                  setReviewingJobId(null);
                                  setFbComment("");
                                  setHasDispute(false);
                                  setDisputedItem("");
                                  setMsg({ type: "ok", text: "Thank you! Your feedback has been recorded." });
                                  loadJobs();
                                } catch (err) {
                                  setMsg({ type: "err", text: err instanceof Error ? err.message : "Failed." });
                                }
                              }}
                              className="space-y-3"
                            >
                              <div className="flex flex-wrap items-center gap-3">
                                <span className="text-xs font-bold text-slate-700">Rate Service:</span>
                                {[1, 2, 3, 4, 5].map((star) => (
                                  <button
                                    key={star}
                                    type="button"
                                    onClick={() => setRatingVal(star)}
                                    className={`rounded-lg px-2 py-1 text-xs font-bold ${
                                      ratingVal >= star ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-400"
                                    }`}
                                  >
                                    ★ {star}
                                  </button>
                                ))}
                              </div>
                              <input
                                placeholder="Share feedback on your service experience..."
                                value={fbComment}
                                onChange={(e) => setFbComment(e.target.value)}
                                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                              />
                              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                                <input
                                  type="checkbox"
                                  checked={hasDispute}
                                  onChange={(e) => setHasDispute(e.target.checked)}
                                />
                                Report a disputed item or complaint for manual manager review
                              </label>
                              {hasDispute && (
                                <input
                                  required
                                  placeholder="Describe the disputed item (separated from invoice/inspection facts)"
                                  value={disputedItem}
                                  onChange={(e) => setDisputedItem(e.target.value)}
                                  className="w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs"
                                />
                              )}
                              <div className="flex gap-2">
                                <button type="submit" className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-bold text-white">
                                  Submit Feedback
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setReviewingJobId(null)}
                                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold"
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setReviewingJobId(job.id)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
                            >
                              <Star size={14} /> Rate Service / Submit Dispute
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

              </article>

            ))}

          </div>

        )}

      </section>

      <ConfirmDeleteModal
        open={deleteTargetJobId !== null}
        title="Delete Service Job?"
        description={`Are you sure you want to permanently delete Service Job #${deleteTargetJobId} and its tasks?`}
        loading={deletingJob}
        onConfirm={async () => {
          if (deleteTargetJobId === null) return;
          setDeletingJob(true);
          setMsg(null);
          const id = deleteTargetJobId;
          try {
            await deleteServiceJob(id);
            setJobs((prev) => prev.filter((j) => j.id !== id));
            setDeleteTargetJobId(null);
            setMsg({
              type: "ok",
              text: `Service Job #${id} deleted.`,
            });
          } catch (err) {
            setMsg({
              type: "err",
              text:
                err instanceof Error
                  ? err.message
                  : "Failed to delete service job.",
            });
          } finally {
            setDeletingJob(false);
          }
        }}
        onCancel={() => setDeleteTargetJobId(null)}
      />

      <JobBillModal
        invoice={billModalInv}
        loading={billLoading}
        error={billError}
        onClose={() => {
          setBillModalInv(null);
          setBillError("");
        }}
      />

    </div>
  );
}

export default function JobsPage() {
  return (
    <DashboardShell
      title="Service Jobs & Repair Workflow"
      subtitle="Live state machine, mechanic tasks & customer additional-work approvals"
    >
      {({ user, selectedWorkshopId }) => (
        <JobsContent
          user={user}
          selectedWorkshopId={selectedWorkshopId}
        />
      )}
    </DashboardShell>
  );
}