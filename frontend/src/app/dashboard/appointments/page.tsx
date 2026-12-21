"use client";

import { useEffect, useState } from "react";
import {
  CalendarDays,
  CarFront,
  Check,
  Plus,
  X,
  Wrench,
  Building2,
  Clock3,
  ChevronRight,
  PlusCircle,
} from "lucide-react";

import "./appointments.css";
import DashboardShell from "@/components/dashboard/DashboardShell";

import {
  createAppointment,
  createServiceJob,
  createVehicle,
  decideAppointment,
  fetchAppointments,
  fetchBranchCustomers,
  fetchVehicles,
} from "@/lib/api";

import type {
  Appointment,
  User,
  Vehicle,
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
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [customers, setCustomers] = useState<
    Array<{ id: number; full_name: string; email: string; phone: string }>
  >([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | "">("");

  const [msg, setMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Add Vehicle Form
  const [showVForm, setShowVForm] = useState(false);
  const [regNo, setRegNo] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("2022");

  // Book Appointment Form
  const [showAForm, setShowAForm] = useState(false);

  const [vehicleId, setVehicleId] = useState<number | "">("");

  const [branchId, setBranchId] = useState<number | "">(
    selectedWorkshopId || workshops[0]?.id || ""
  );

  const [prefDate, setPrefDate] = useState(
    () => new Date().toISOString().split("T")[0]
  );

  const [serviceDesc, setServiceDesc] = useState("");
  const [bookingSource, setBookingSource] = useState<"walk_in" | "phone">("phone");

  // Loading state
  const [loading, setLoading] = useState(true);

  // --------------------------------
  // LOAD DATA
  // --------------------------------

  const loadAll = async () => {
    try {
      const [vList, aList] = await Promise.all([
        fetchVehicles(),
        fetchAppointments(selectedWorkshopId),
      ]);

      setVehicles(vList);
      setAppointments(aList);

      if (user.role === "manager") {
        try {
          const cList = await fetchBranchCustomers();
          setCustomers(cList);
          if (!selectedCustomerId && cList.length > 0) {
            setSelectedCustomerId(cList[0].id);
          }
        } catch {
          setCustomers([]);
        }
      }

      if (!vehicleId && vList.length > 0) {
        setVehicleId(vList[0].id);
      }

      if (!branchId && workshops.length > 0) {
        setBranchId(selectedWorkshopId || workshops[0].id);
      }
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to load appointment data.",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user.role === "owner") return;
    loadAll();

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
  // ADD VEHICLE
  // --------------------------------

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);

    try {
      if (user.role !== "customer" && !selectedCustomerId) {
        setMsg({
          type: "err",
          text: "Please select a customer before registering a walk-in vehicle.",
        });
        return;
      }

      const v = await createVehicle({
        registration_number: regNo,
        make,
        model,
        year: year ? Number(year) : undefined,
        customer_id:
          user.role === "customer" ? undefined : Number(selectedCustomerId),
      });

      setMsg({
        type: "ok",
        text: `Vehicle ${v.registration_number} registered successfully.`,
      });

      setRegNo("");
      setMake("");
      setModel("");
      setShowVForm(false);

      await loadAll();

      setVehicleId(v.id);
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to register vehicle.",
      });
    }
  };

  // --------------------------------
  // BOOK APPOINTMENT
  // --------------------------------

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!vehicleId || !branchId) return;

    setMsg(null);

    try {
      await createAppointment({
        vehicle_id: Number(vehicleId),
        workshop_id: Number(branchId),
        preferred_date: prefDate,
        service_description: serviceDesc,
        source: user.role === "customer" ? "online" : bookingSource,
      });

      setMsg({
        type: "ok",
        text: "Appointment submitted successfully.",
      });

      setServiceDesc("");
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
    status: "confirmed" | "rejected" | "cancelled"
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

      setMsg({
        type: "ok",
        text: `Appointment #${id} marked as ${status}.`,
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

  // --------------------------------
  // CHECK-IN AND CREATE JOB
  // --------------------------------

  const handleCheckInToJob = async (appt: Appointment) => {
    setMsg(null);

    try {
      const job = await createServiceJob({
        appointment_id: appt.id,
        vehicle_id: appt.vehicle_id,
        workshop_id: appt.workshop_id,
        symptoms: appt.service_description,
        tasks: [
          {
            description: appt.service_description,
            estimated_cost: 2500,
          },
        ],
      });

      setMsg({
        type: "ok",
        text: `Service Job #${job.id} opened successfully.`,
      });

      await loadAll();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to open service job.",
      });
    }
  };

  // --------------------------------
  // STATUS CLASS
  // --------------------------------

  const getStatusClass = (status: string) => {
    switch (status.toLowerCase()) {
      case "confirmed":
        return "ap-status-confirmed";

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
          VEHICLE REGISTRY
      ================================= */}

      <section className="ap-card">

        {/* CARD HEADER */}

        <div className="ap-card-header">

          <div className="ap-heading-content">

            <div className="ap-heading-icon ap-icon-blue">
              <CarFront size={21} />
            </div>

            <div>
              <div className="ap-title-row">
                <h2>Vehicle Registry</h2>

                <span className="ap-count-badge">
                  {vehicles.length} Vehicles
                </span>
              </div>

              <p>
                Manage registered vehicles and create new appointments.
              </p>
            </div>

          </div>

          <div className="ap-header-actions">

            <button
              type="button"
              onClick={() => {
                setShowVForm(!showVForm);
                setShowAForm(false);
              }}
              className="ap-btn ap-btn-secondary"
            >
              <PlusCircle size={17} />
              Add Vehicle
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAForm(!showAForm);
                setShowVForm(false);
              }}
              className="ap-btn ap-btn-primary"
            >
              <Plus size={17} />
              Book Appointment
            </button>

          </div>

        </div>

        {/* ADD VEHICLE FORM */}

        {showVForm && (
          <div className="ap-form-container">

            <div className="ap-form-heading">
              <div>
                <h3>Register New Vehicle</h3>
                <p>Enter the vehicle details below.</p>
              </div>

              <button
                type="button"
                onClick={() => setShowVForm(false)}
                className="ap-close-btn"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddVehicle} className="ap-form-grid">

              {user.role !== "customer" && (
                <div className="ap-field">
                  <label>Vehicle Owner (Customer)</label>

                  <select
                    required
                    value={selectedCustomerId}
                    onChange={(e) =>
                      setSelectedCustomerId(
                        e.target.value ? Number(e.target.value) : ""
                      )
                    }
                  >
                    <option value="">Select Customer</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.full_name} ({c.email})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="ap-field">
                <label>Registration Number</label>

                <input
                  required
                  placeholder="e.g. LEA-2024-777"
                  value={regNo}
                  onChange={(e) => setRegNo(e.target.value)}
                />
              </div>

              <div className="ap-field">
                <label>Vehicle Make</label>

                <input
                  required
                  placeholder="e.g. Toyota"
                  value={make}
                  onChange={(e) => setMake(e.target.value)}
                />
              </div>

              <div className="ap-field">
                <label>Vehicle Model</label>

                <input
                  required
                  placeholder="e.g. Corolla"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                />
              </div>

              <div className="ap-field">
                <label>Manufacturing Year</label>

                <input
                  type="number"
                  placeholder="e.g. 2022"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                />
              </div>

              <div className="ap-form-actions">

                <button type="submit" className="ap-btn ap-btn-primary">
                  <Check size={16} />
                  Save Vehicle
                </button>

                <button
                  type="button"
                  onClick={() => setShowVForm(false)}
                  className="ap-btn ap-btn-light"
                >
                  Cancel
                </button>

              </div>

            </form>
          </div>
        )}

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
                <label>Select Vehicle</label>

                <select
                  required
                  value={vehicleId}
                  onChange={(e) =>
                    setVehicleId(
                      e.target.value ? Number(e.target.value) : ""
                    )
                  }
                >
                  <option value="">Choose a vehicle</option>

                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.make} {v.model} ({v.registration_number})
                    </option>
                  ))}
                </select>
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

              {user.role === "manager" && (
                <div className="ap-field">
                  <label>Booking Source</label>

                  <select
                    value={bookingSource}
                    onChange={(e) =>
                      setBookingSource(e.target.value as "walk_in" | "phone")
                    }
                  >
                    <option value="phone">Phone Call</option>
                    <option value="walk_in">Walk-In Customer</option>
                  </select>
                </div>
              )}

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

        {/* REGISTERED VEHICLES */}

        <div className="ap-vehicle-section">

          <div className="ap-subsection-heading">
            <div>
              <h3>Registered Vehicles</h3>
              <p>Vehicles available for service booking.</p>
            </div>
          </div>

          {loading ? (
            <div className="ap-empty-state">
              Loading vehicles...
            </div>
          ) : vehicles.length > 0 ? (

            <div className="ap-vehicle-grid">

              {vehicles.map((v) => (
                <div key={v.id} className="ap-vehicle-card">

                  <div className="ap-vehicle-icon">
                    <CarFront size={23} />
                  </div>

                  <div className="ap-vehicle-details">

                    <h4>
                      {v.make} {v.model}
                    </h4>

                    <p>{v.registration_number}</p>

                    <span>
                      {v.year || "Year not specified"}
                    </span>

                  </div>

                  <ChevronRight
                    size={17}
                    className="ap-vehicle-arrow"
                  />

                </div>
              ))}

            </div>

          ) : (

            <div className="ap-empty-state">

              <div className="ap-empty-icon">
                <CarFront size={25} />
              </div>

              <h4>No Vehicles Registered</h4>

              <p>
                Add your first vehicle to start booking appointments.
              </p>

              <button
                type="button"
                onClick={() => setShowVForm(true)}
                className="ap-text-btn"
              >
                <Plus size={15} />
                Register Vehicle
              </button>

            </div>

          )}

        </div>

      </section>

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
                      <div className="ap-service-cell">
                        {a.service_description}
                      </div>
                    </td>

                    <td>
                      <span
                        className={`ap-status-badge ${getStatusClass(
                          a.status
                        )}`}
                      >
                        <span className="ap-status-dot" />
                        {a.status}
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
                            <button
                              type="button"
                              onClick={() => handleCheckInToJob(a)}
                              className="ap-action-checkin"
                            >
                              <Wrench size={13} />
                              Check-In & Open Job
                            </button>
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

    </div>
  );
}

export default function AppointmentsPage() {
  return (
    <DashboardShell
      title={(u) =>
        u.role === "customer"
          ? "My Vehicles & Bookings"
          : "Appointments & Check-In"
      }
      subtitle={(u) =>
        u.role === "customer"
          ? "Register your vehicles, request service appointments & track booking status"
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