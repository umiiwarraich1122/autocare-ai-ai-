"use client";

import { useEffect, useState } from "react";
import {
  CalendarDays,
  CarFront,
  Check,
  CheckCircle2,
  Plus,
  Trash2,
  X,
  Wrench,
  Building2,
  Clock3,
} from "lucide-react";

import "./appointments.css";
import ConfirmDeleteModal from "@/components/dashboard/ConfirmDeleteModal";
import DashboardShell from "@/components/dashboard/DashboardShell";

import {
  createAppointment,
  createServiceJob,
  decideAppointment,
  deleteAppointment,
  fetchAppointments,
  fetchBranchStaff,
} from "@/lib/api";

import type {
  Appointment,
  User,
  Workshop,
} from "@/types";

function AppointmentsContent({
  user,
  workshops,
  selectedWorkshopId,
}: {
  user: User;
  workshops: Workshop[];
  selectedWorkshopId?: number;
}) {
  const [appointments, setAppointments] = useState<Appointment[]>([]);

  const [msg, setMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Book Appointment Form (Customer only)
  const [showAForm, setShowAForm] = useState(false);

  const [vehicleName, setVehicleName] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");

  const [branchId, setBranchId] = useState<number | "">(
    selectedWorkshopId || workshops[0]?.id || ""
  );

  const [prefDate, setPrefDate] = useState(
    () => new Date().toISOString().split("T")[0]
  );

  const [serviceDesc, setServiceDesc] = useState("");
  const [taskInputs, setTaskInputs] = useState<string[]>([""]);

  // Loading state
  const [loading, setLoading] = useState(true);
  const [checkingInApptId, setCheckingInApptId] = useState<number | null>(null);
  const [handoverAppt, setHandoverAppt] = useState<Appointment | null>(null);
  const [branchStaff, setBranchStaff] = useState<User[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState<number | "">("");
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);

  // --------------------------------
  // LOAD DATA
  // --------------------------------

  const loadAll = async (silent = false) => {
    try {
      const aList = await fetchAppointments(selectedWorkshopId, silent);
      setAppointments(aList);

      if (user.role === "manager" && !silent) {
        const wid = selectedWorkshopId || user.workshop_id;
        if (wid) {
          try {
            const staffList = await fetchBranchStaff(wid);
            const mechanics = staffList.filter(
              (s) => s.is_active && (s.role === "employee" || s.role === "staff")
            );
            setBranchStaff(mechanics);
            if (!selectedStaffId && mechanics.length > 0) {
              setSelectedStaffId(mechanics[0].id);
            }
          } catch {
            setBranchStaff([]);
          }
        }
      }

      if (!branchId && workshops.length > 0) {
        setBranchId(selectedWorkshopId || workshops[0].id);
      }
    } catch (err) {
      if (!silent) {
        setMsg({
          type: "err",
          text:
            err instanceof Error
              ? err.message
              : "Failed to load appointment data.",
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    if (user.role === "owner") return;
    loadAll();

    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadAll(true);
      }
    }, 3000);

    const onFocus = () => loadAll(true);
    window.addEventListener("focus", onFocus);

    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorkshopId]);

  if (user.role === "owner") {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
        <h3 className="text-sm font-bold text-slate-900">
          Branch Manager &amp; Customer Workspace
        </h3>
        <p className="mt-1 text-xs text-slate-600">
          Vehicle registration, phone/walk-in appointments, and check-ins are handled by Branch Managers (and Customers for their own vehicles). Super Owners monitor cross-branch metrics from Overview.
        </p>
      </div>
    );
  }

  // --------------------------------
  // BOOK APPOINTMENT
  // --------------------------------

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();

    const trimmedCar = vehicleName.trim();
    const trimmedNumber = vehicleNumber.trim();
    if (!trimmedCar || !trimmedNumber || !branchId) return;

    setMsg(null);

    const cleanTasks = taskInputs.map((t) => t.trim()).filter(Boolean);

    try {
      await createAppointment({
        vehicle_name: trimmedCar,
        vehicle_number: trimmedNumber,
        workshop_id: Number(branchId),
        preferred_date: prefDate,
        service_description: serviceDesc,
        tasks: cleanTasks,
        source: "online",
      });

      setMsg({
        type: "ok",
        text: "Appointment submitted successfully.",
      });

      setVehicleName("");
      setVehicleNumber("");
      setServiceDesc("");
      setTaskInputs([""]);
      setShowAForm(false);

      await loadAll();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to book appointment.",
      });
    }
  };

  // --------------------------------
  // APPOINTMENT DECISION
  // --------------------------------

  const handleDecision = async (
    id: number,
    status: "confirmed" | "rejected" | "cancelled" | "completed"
  ) => {
    setMsg(null);

    try {
      await decideAppointment(id, {
        status,
        rejection_reason:
          status === "rejected"
            ? "Slot unavailable at selected branch."
            : undefined,
      });

      const statusText =
        status === "confirmed"
          ? "Appointment Booked"
          : status === "completed"
          ? "Complete"
          : status;

      setMsg({
        type: "ok",
        text: `Appointment #${id} marked as ${statusText}.`,
      });

      await loadAll();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to update appointment.",
      });
    }
  };

  const handleConfirmDeleteAppointment = async () => {
    if (deleteTargetId === null) return;
    setDeleting(true);
    setMsg(null);
    const id = deleteTargetId;
    try {
      await deleteAppointment(id);
      setAppointments((prev) => prev.filter((a) => a.id !== id));
      setDeleteTargetId(null);
      setMsg({
        type: "ok",
        text: `Appointment #${id} deleted.`,
      });
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to delete appointment.",
      });
    } finally {
      setDeleting(false);
    }
  };

  // --------------------------------
  // CHECK-IN AND CREATE JOB
  // --------------------------------

  const handleOpenHandover = async (appt: Appointment) => {
    setHandoverAppt(appt);
    if (branchStaff.length === 0) {
      const wid = appt.workshop_id || selectedWorkshopId || user.workshop_id;
      if (wid) {
        try {
          const staffList = await fetchBranchStaff(wid);
          const mechanics = staffList.filter(
            (s) => s.is_active && (s.role === "employee" || s.role === "staff")
          );
          setBranchStaff(mechanics);
          if (mechanics.length > 0) setSelectedStaffId(mechanics[0].id);
        } catch {
          setBranchStaff([]);
        }
      }
    }
  };

  const handleCheckInToJob = async (appt: Appointment, mechanicId?: number) => {
    if (checkingInApptId === appt.id) return;
    setCheckingInApptId(appt.id);
    setMsg(null);

    try {
      const apptTasks =
        appt.tasks && appt.tasks.length > 0
          ? appt.tasks
          : [appt.service_description];

      const job = await createServiceJob({
        appointment_id: appt.id,
        vehicle_id: appt.vehicle_id,
        workshop_id: appt.workshop_id,
        symptoms: appt.service_description,
        tasks: apptTasks.map((desc) => ({
          description: desc,
          mechanic_id: mechanicId,
          estimated_cost: 2500,
        })),
      });

      const assignedMember = branchStaff.find((s) => s.id === mechanicId);
      setMsg({
        type: "ok",
        text: assignedMember
          ? `Service Job #${job.id} opened and handed over to ${assignedMember.full_name}.`
          : `Service Job #${job.id} opened successfully.`,
      });

      setHandoverAppt(null);
      await loadAll();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to open service job.",
      });
    } finally {
      setCheckingInApptId(null);
    }
  };

  // --------------------------------
  // STATUS CLASS
  // --------------------------------

  const getStatusClass = (status: string) => {
    switch (status.toLowerCase()) {
      case "confirmed":
        return "ap-status-confirmed";

      case "completed":
        return "ap-status-completed";

      case "requested":
        return "ap-status-requested";

      case "rejected":
        return "ap-status-rejected";

      case "cancelled":
        return "ap-status-cancelled";

      default:
        return "ap-status-default";
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status.toLowerCase()) {
      case "confirmed":
        return "Appointment Booked";

      case "completed":
        return "Complete";

      case "requested":
        return "Requested";

      case "rejected":
        return "Rejected";

      case "cancelled":
        return "Cancelled";

      case "rescheduled":
        return "Rescheduled";

      default:
        return status;
    }
  };

  return (
    <div className="appointments-page">

      {/* PAGE NOTIFICATION */}

      {msg && (
        <div
          className={`ap-message ${
            msg.type === "ok" ? "ap-message-success" : "ap-message-error"
          }`}
        >
          <span className="ap-message-indicator" />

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
          BOOK APPOINTMENT (CUSTOMER ONLY)
      ================================= */}

      {user.role === "customer" && (
        <section className="ap-card">

          {/* CARD HEADER */}

          <div className="ap-card-header">

            <div className="ap-heading-content">

              <div className="ap-heading-icon ap-icon-blue">
                <CarFront size={21} />
              </div>

              <div>
                <div className="ap-title-row">
                  <h2>Service Appointments</h2>
                </div>

                <p>
                  Request a new service appointment by entering your car name and branch.
                </p>
              </div>

            </div>

            <div className="ap-header-actions">

              <button
                type="button"
                onClick={() => setShowAForm(!showAForm)}
                className="ap-btn ap-btn-primary"
              >
                <Plus size={17} />
                Book Appointment
              </button>

            </div>

          </div>

          {/* BOOK APPOINTMENT FORM */}

          {showAForm && (
            <div className="ap-form-container ap-booking-form">

              <div className="ap-form-heading">
                <div>
                  <h3>Book New Appointment</h3>
                  <p>Provide booking details to schedule a service.</p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAForm(false)}
                  className="ap-close-btn"
                >
                  <X size={18} />
                </button>
              </div>

              <form
                onSubmit={handleBookAppointment}
                className="ap-form-grid"
              >

                <div className="ap-field">
                  <label>Car Name</label>

                  <input
                    required
                    placeholder="e.g. Honda Civic RS, Toyota Corolla Altis"
                    value={vehicleName}
                    onChange={(e) => setVehicleName(e.target.value)}
                  />
                </div>

                <div className="ap-field">
                  <label>Car Number</label>

                  <input
                    required
                    placeholder="e.g. LEA-2024-777"
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value)}
                  />
                </div>

                <div className="ap-field">
                  <label>Select Branch</label>

                  <select
                    required
                    value={branchId}
                    onChange={(e) =>
                      setBranchId(
                        e.target.value ? Number(e.target.value) : ""
                      )
                    }
                  >
                    <option value="">Choose a branch</option>

                    {workshops.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="ap-field">
                  <label>Preferred Date</label>

                  <input
                    required
                    type="date"
                    value={prefDate}
                    onChange={(e) => setPrefDate(e.target.value)}
                  />
                </div>

                <div className="ap-field ap-field-full">
                  <div className="flex items-center justify-between gap-2">
                    <label>Tasks</label>
                    <button
                      type="button"
                      onClick={() => setTaskInputs((prev) => [...prev, ""])}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100"
                    >
                      <Plus size={12} />
                      Add New Task
                    </button>
                  </div>

                  <div className="mt-1.5 space-y-2">
                    {taskInputs.map((taskVal, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          placeholder={`Task ${idx + 1} (e.g. Oil Change, Brake Check)`}
                          value={taskVal}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTaskInputs((prev) =>
                              prev.map((item, i) => (i === idx ? val : item))
                            );
                          }}
                        />
                        {taskInputs.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setTaskInputs((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-600 hover:bg-rose-100"
                            aria-label="Remove task"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="ap-field ap-field-full">
                  <label>Service Description</label>

                  <input
                    required
                    placeholder="Describe service or vehicle symptoms..."
                    value={serviceDesc}
                    onChange={(e) => setServiceDesc(e.target.value)}
                  />
                </div>

                <div className="ap-form-actions">

                  <button type="submit" className="ap-btn ap-btn-primary">
                    <CalendarDays size={16} />
                    Submit Booking
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAForm(false)}
                    className="ap-btn ap-btn-light"
                  >
                    Cancel
                  </button>

                </div>

              </form>
            </div>
          )}

        </section>
      )}

      {/* =================================
          APPOINTMENTS QUEUE
      ================================= */}

      <section className="ap-card ap-queue-card">

        <div className="ap-card-header ap-queue-header">

          <div className="ap-heading-content">

            <div className="ap-heading-icon ap-icon-purple">
              <CalendarDays size={21} />
            </div>

            <div>
              <div className="ap-title-row">
                <h2>{user.role === "customer" ? "My Bookings" : "Appointments Queue"}</h2>

                <span className="ap-count-badge">
                  {appointments.length} Total
                </span>
              </div>

              <p>
                {user.role === "customer"
                  ? "Track your service requests, confirmations, and scheduled visits."
                  : "Review appointment requests, confirmations and check-ins."}
              </p>
            </div>

          </div>

          <div className="ap-queue-summary">
            <Clock3 size={16} />
            <span>Live Booking Records</span>
          </div>

        </div>

        {/* TABLE */}

        <div className="ap-table-container">

          <table className="ap-table">

            <thead>
              <tr>
                <th>Appointment ID</th>
                <th>Customer & Vehicle</th>
                <th>Branch</th>
                <th>Preferred Date</th>
                <th>Service Request</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>

              {loading ? (

                <tr>
                  <td colSpan={7} className="ap-table-empty">
                    Loading appointments...
                  </td>
                </tr>

              ) : appointments.length === 0 ? (

                <tr>
                  <td colSpan={7}>

                    <div className="ap-table-empty-state">

                      <div className="ap-empty-icon">
                        <CalendarDays size={25} />
                      </div>

                      <h4>No Appointments Found</h4>

                      <p>
                        New appointment requests will appear here.
                      </p>

                    </div>

                  </td>
                </tr>

              ) : (

                appointments.map((a) => (

                  <tr key={a.id}>

                    <td>
                      <span className="ap-appointment-id">
                        #{a.id}
                      </span>
                    </td>

                    <td>
                      <div className="ap-customer-cell">

                        <div className="ap-customer-avatar">
                          {(a.customer_name || "C").charAt(0).toUpperCase()}
                        </div>

                        <div>
                          <strong>
                            {a.customer_name || `Customer #${a.customer_id}`}
                          </strong>

                          <span>
                            {a.vehicle_label || `Vehicle #${a.vehicle_id}`}
                          </span>
                        </div>

                      </div>
                    </td>

                    <td>
                      <div className="ap-branch-cell">
                        <Building2 size={15} />

                        {a.workshop_name || `Branch #${a.workshop_id}`}
                      </div>
                    </td>

                    <td>
                      <span className="ap-date-cell">
                        {a.preferred_date}
                      </span>
                    </td>

                    <td>
                      <div className="ap-service-cell space-y-1.5">
                        {a.tasks && a.tasks.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {a.tasks.map((taskItem, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 ring-1 ring-blue-200"
                              >
                                {idx + 1}. {taskItem}
                              </span>
                            ))}
                          </div>
                        )}
                        <p>{a.service_description}</p>
                      </div>
                    </td>

                    <td>
                      <span
                        className={`ap-status-badge ${getStatusClass(
                          a.status
                        )}`}
                      >
                        <span className="ap-status-dot" />
                        {getStatusLabel(a.status)}
                      </span>
                    </td>

                    <td>

                      <div className="ap-action-buttons">

                        {user.role === "manager" &&
                          a.status === "requested" && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDecision(a.id, "confirmed")
                                }
                                className="ap-action-confirm"
                              >
                                <Check size={13} />
                                Confirm
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  handleDecision(a.id, "rejected")
                                }
                                className="ap-action-reject"
                              >
                                <X size={13} />
                                Reject
                              </button>
                            </>
                          )}

                        {user.role === "manager" &&
                          a.status === "confirmed" && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDecision(a.id, "completed")
                                }
                                className="ap-action-complete"
                              >
                                <CheckCircle2 size={13} />
                                Complete Work
                              </button>

                              <button
                                type="button"
                                disabled={checkingInApptId === a.id}
                                onClick={() => handleOpenHandover(a)}
                                className="ap-action-checkin disabled:opacity-60"
                              >
                                <Wrench size={13} />
                                {checkingInApptId === a.id
                                  ? "Opening..."
                                  : "Check-In & Open Job"}
                              </button>
                            </>
                          )}

                        {user.role === "customer" &&
                          ["requested", "confirmed"].includes(a.status) && (
                            <button
                              type="button"
                              onClick={() =>
                                handleDecision(a.id, "cancelled")
                              }
                              className="ap-action-cancel"
                            >
                              Cancel
                            </button>
                          )}

                        {(user.role === "customer" || user.role === "manager") && (
                          <button
                            type="button"
                            onClick={() => setDeleteTargetId(a.id)}
                            className="ap-action-reject"
                          >
                            <Trash2 size={13} />
                            Delete
                          </button>
                        )}

                      </div>

                    </td>

                  </tr>

                ))

              )}

            </tbody>

          </table>

        </div>

        {/* TABLE FOOTER */}

        <div className="ap-table-footer">
          <span>
            Showing {appointments.length} appointment records
          </span>
        </div>

      </section>

      <ConfirmDeleteModal
        open={deleteTargetId !== null}
        title="Delete Appointment?"
        description={`Are you sure you want to permanently delete Appointment #${deleteTargetId}?`}
        loading={deleting}
        onConfirm={handleConfirmDeleteAppointment}
        onCancel={() => setDeleteTargetId(null)}
      />

      {handoverAppt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Handover Car to Branch Staff
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Select which branch staff / mechanic will receive{" "}
                  <strong>{handoverAppt.vehicle_label || `Appointment #${handoverAppt.id}`}</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHandoverAppt(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                Branch Staff / Mechanic
              </label>
              <select
                value={selectedStaffId}
                onChange={(e) =>
                  setSelectedStaffId(e.target.value ? Number(e.target.value) : "")
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
              >
                <option value="">Any Branch Mechanic (Unassigned)</option>
                {branchStaff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.role === "employee" ? "Mechanic" : "Branch Staff"})
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setHandoverAppt(null)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={checkingInApptId === handoverAppt.id}
                onClick={() =>
                  handleCheckInToJob(
                    handoverAppt,
                    selectedStaffId ? Number(selectedStaffId) : undefined
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
              >
                <Wrench size={14} />
                {checkingInApptId === handoverAppt.id
                  ? "Handing Over..."
                  : "Confirm Handover"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default function AppointmentsPage() {
  return (
    <DashboardShell
      title={(u) =>
        u.role === "customer"
          ? "My Bookings"
          : "Appointments & Check-In"
      }
      subtitle={(u) =>
        u.role === "customer"
          ? "Request service appointments & track booking status"
          : "Review booking requests, walk-in vehicles, confirmations & job check-in"
      }
    >
      {({ user, workshops, selectedWorkshopId }) => (
        <AppointmentsContent
          user={user}
          workshops={workshops}
          selectedWorkshopId={selectedWorkshopId}
        />
      )}
    </DashboardShell>
  );
}