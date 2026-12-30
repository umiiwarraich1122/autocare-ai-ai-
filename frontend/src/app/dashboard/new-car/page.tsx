"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  CarFront,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  Plus,
  Trash2,
  User as UserIcon,
  Wrench,
  X,
} from "lucide-react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import {
  createWalkInCarJob,
  fetchBranchStaff,
  fetchServiceJobs,
  fetchWorkshops,
  formatBranchEmailPreview,
} from "@/lib/api";
import type { ServiceJob, User, Workshop } from "@/types";

function NewCarWorkspace({
  user,
  selectedWorkshopId,
}: {
  user: User;
  selectedWorkshopId?: number;
}) {
  const workshopId = selectedWorkshopId || user.workshop_id || undefined;
  const [mechanics, setMechanics] = useState<User[]>([]);
  const [branchInfo, setBranchInfo] = useState<Workshop | null>(null);
  const [loadingStaff, setLoadingStaff] = useState(true);

  const [addedCars, setAddedCars] = useState<ServiceJob[]>([]);
  const [credentialsByJobId, setCredentialsByJobId] = useState<
    Record<number, { email: string; password: string }>
  >({});
  const [showForm, setShowForm] = useState(false);
  const [loadingCars, setLoadingCars] = useState(true);

  const [carName, setCarName] = useState("");
  const [modelYear, setModelYear] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");

  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");

  const [mechanicId, setMechanicId] = useState<number | "">("");
  const [tasks, setTasks] = useState<string[]>([""]);
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    let active = true;
    if (!workshopId) {
      setLoadingStaff(false);
      setLoadingCars(false);
      setShowForm(true);
      return;
    }
    setLoadingStaff(true);
    setLoadingCars(true);

    fetchWorkshops()
      .then((wsList) => {
        if (!active) return;
        const found = wsList.find((w) => w.id === workshopId) || null;
        setBranchInfo(found);
      })
      .catch(() => {});

    fetchBranchStaff(workshopId)
      .then((staff) => {
        if (!active) return;
        const mechs = staff.filter(
          (s) => s.is_active && (s.role === "employee" || s.role === "staff")
        );
        setMechanics(mechs);
        if (mechs.length > 0 && !mechanicId) {
          setMechanicId(mechs[0].id);
        }
      })
      .catch(() => {
        if (active) setMechanics([]);
      })
      .finally(() => {
        if (active) setLoadingStaff(false);
      });

    fetchServiceJobs(workshopId)
      .then((jobs) => {
        if (!active) return;
        setAddedCars(jobs);
        setShowForm(jobs.length === 0);
      })
      .catch(() => {
        if (active) setShowForm(true);
      })
      .finally(() => {
        if (active) setLoadingCars(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workshopId]);

  const handleAddTask = () => {
    setTasks((prev) => [...prev, ""]);
  };

  const handleRemoveTask = (idx: number) => {
    setTasks((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const handleTaskChange = (idx: number, val: string) => {
    setTasks((prev) => prev.map((t, i) => (i === idx ? val : t)));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    const cleanTasks = tasks.map((t) => t.trim()).filter(Boolean);
    if (cleanTasks.length === 0) {
      setError("Please enter at least one service task.");
      return;
    }
    if (!mechanicId) {
      setError("Please select a mechanic to assign this car.");
      return;
    }

    try {
      setSubmitting(true);
      const job = await createWalkInCarJob({
        workshop_id: workshopId,
        car_name: carName.trim(),
        model_year: modelYear ? Number(modelYear) : undefined,
        registration_number: registrationNumber.trim(),
        owner_name: ownerName.trim(),
        owner_email: ownerEmail.trim(),
        owner_password: ownerPassword,
        owner_phone: ownerPhone.trim() || undefined,
        mechanic_id: Number(mechanicId),
        tasks: cleanTasks,
        notes: notes.trim() || undefined,
      });

      const formattedEmail = formatBranchEmailPreview(
        ownerEmail,
        branchInfo?.name || user.workshop_name,
        branchInfo?.city,
        "customer"
      );

      setAddedCars((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
      setCredentialsByJobId((prev) => ({
        ...prev,
        [job.id]: { email: formattedEmail, password: ownerPassword },
      }));
      setSuccessMsg(
        `Car ${job.vehicle_label || carName.trim()} checked in (Job #${job.id}). Owner login: ${formattedEmail} / ${ownerPassword}`
      );

      // Reset form & collapse so manager sees the new car row + Add New Car button
      setCarName("");
      setModelYear("");
      setRegistrationNumber("");
      setOwnerName("");
      setOwnerEmail("");
      setOwnerPassword("");
      setOwnerPhone("");
      setTasks([""]);
      setNotes("");
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to register walk-in car.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {submitting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 backdrop-blur-sm">
          <div className="flex items-center gap-3 rounded-2xl bg-white px-6 py-4 shadow-xl">
            <Loader2 size={20} className="animate-spin text-blue-600" />
            <span className="text-sm font-bold text-slate-800">
              Checking in car &amp; creating owner login...
            </span>
          </div>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg("")}
            className="text-emerald-600 hover:text-emerald-900"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* ADDED CARS TABLE (Rows) */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <CarFront size={19} className="text-blue-600" />
              Branch Cars ({addedCars.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Cars checked in at this branch with assigned mechanic, tasks, and owner credentials.
            </p>
          </div>
        </div>

        {loadingCars ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs font-semibold text-slate-500">
            <Loader2 size={16} className="animate-spin text-blue-600" />
            Loading branch cars...
          </div>
        ) : addedCars.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-slate-500">
            No cars added yet. Fill out the form below to check in the first walk-in car.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Job</th>
                  <th className="px-5 py-3">Car &amp; Number</th>
                  <th className="px-5 py-3">Car Owner</th>
                  <th className="px-5 py-3">Mechanic</th>
                  <th className="px-5 py-3">Tasks</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {addedCars.map((car) => {
                  const creds = credentialsByJobId[car.id];
                  const mechName =
                    car.tasks.find((t) => t.mechanic_name)?.mechanic_name || "Assigned";
                  return (
                    <tr key={car.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-bold text-slate-900">#{car.id}</td>
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-slate-900">
                          {car.vehicle_label || `Vehicle #${car.vehicle_id}`}
                        </p>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-800">
                          {car.customer_name || "Car Owner"}
                        </p>
                        {creds && (
                          <p className="mt-0.5 text-[11px] font-medium text-blue-700">
                            {creds.email} · Pass: {creds.password}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-slate-700">{mechName}</td>
                      <td className="px-5 py-3.5 text-slate-600">
                        <span className="font-bold text-slate-800">
                          {car.tasks.length} task(s):
                        </span>{" "}
                        {car.tasks.map((t) => t.description).join(", ")}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="inline-flex rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-bold uppercase text-blue-700">
                          {car.status.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          href="/dashboard/jobs"
                          className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                        >
                          Open Job
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ADD NEW CAR BUTTON BELOW ROWS */}
        <div className="border-t border-slate-100 bg-slate-50/70 px-6 py-4">
          <button
            type="button"
            onClick={() => setShowForm((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700"
          >
            <Plus size={16} />
            {showForm ? "Hide Add Car Form" : "Add New Car"}
          </button>
        </div>
      </div>

      {/* WALK-IN REGISTRATION FORM */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-6"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <CarFront size={19} className="text-blue-600" />
                Register Walk-In Car &amp; Owner Account
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                When a car arrives physically at the workshop, enter vehicle details, create the owner&apos;s login credentials, add tasks, and assign a mechanic.
              </p>
            </div>
            {addedCars.length > 0 && (
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close form"
              >
                <X size={18} />
              </button>
            )}
          </div>

          {/* Vehicle Details */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                Car Name / Model *
              </label>
              <input
                type="text"
                required
                value={carName}
                onChange={(e) => setCarName(e.target.value)}
                placeholder="e.g. Honda Civic RS"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                Car Number (Registration) *
              </label>
              <input
                type="text"
                required
                value={registrationNumber}
                onChange={(e) => setRegistrationNumber(e.target.value)}
                placeholder="e.g. LEA-2024-512"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm uppercase text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                Model Year (Optional)
              </label>
              <input
                type="number"
                min={1950}
                max={2035}
                value={modelYear}
                onChange={(e) => setModelYear(e.target.value)}
                placeholder="e.g. 2022"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>
          </div>

          {/* Car Owner Details */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
              <UserIcon size={14} className="text-blue-600" />
              Car Owner Login &amp; Contact
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Owner Name *
                </label>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g. Umair"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Owner Email / Name *
                </label>
                <div className="relative">
                  <Mail size={14} className="absolute left-3 top-3 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    placeholder="e.g. umair"
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3.5 text-sm text-slate-900 outline-none focus:border-blue-500"
                  />
                </div>
                <p className="mt-1 text-[11px] font-medium text-blue-700">
                  Login:{" "}
                  {formatBranchEmailPreview(
                    ownerEmail || ownerName || "name",
                    branchInfo?.name || user.workshop_name,
                    branchInfo?.city,
                    "customer"
                  )}
                </p>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Owner Password *
                </label>
                <div className="relative">
                  <KeyRound size={14} className="absolute left-3 top-3 text-slate-400" />
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={ownerPassword}
                    onChange={(e) => setOwnerPassword(e.target.value)}
                    placeholder="Set login password"
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3.5 text-sm text-slate-900 outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Phone (Optional)
                </label>
                <input
                  type="text"
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  placeholder="0300-1234567"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          {/* Mechanic Assignment & Tasks */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Wrench size={14} className="text-blue-600" />
                  Assign Mechanic *
                </label>
                <select
                  required
                  value={mechanicId}
                  onChange={(e) => setMechanicId(e.target.value ? Number(e.target.value) : "")}
                  disabled={loadingStaff}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                >
                  <option value="">
                    {loadingStaff ? "Loading branch staff..." : "Select a mechanic"}
                  </option>
                  {mechanics.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} ({m.email})
                    </option>
                  ))}
                </select>
                {!loadingStaff && mechanics.length === 0 && (
                  <p className="mt-1.5 text-[11px] text-amber-600">
                    No active mechanics found in this branch. Add staff in Branch Staff first.
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Notes (Optional)
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any customer instructions or initial inspection notes..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>
            </div>

            <div className="lg:col-span-2 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">
                  Car Tasks / Work Items *
                </label>
                <button
                  type="button"
                  onClick={handleAddTask}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-blue-700 transition hover:bg-blue-100"
                >
                  <Plus size={14} />
                  Add Task
                </button>
              </div>

              <div className="space-y-2.5">
                {tasks.map((task, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      required
                      value={task}
                      onChange={(e) => handleTaskChange(idx, e.target.value)}
                      placeholder={`Task #${idx + 1} (e.g. Engine Oil Change, Brake Pad Check)`}
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                    />
                    {tasks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveTask(idx)}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        aria-label="Remove task"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            {addedCars.length > 0 && (
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={submitting || mechanics.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
            >
              <CarFront size={17} />
              {submitting ? "Checking In..." : "Check In Car & Assign Mechanic"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function NewCarPage() {
  return (
    <DashboardShell
      title="New Car (Walk-In)"
      subtitle="Register a walk-in vehicle, create owner login credentials, and assign tasks to a mechanic"
    >
      {({ user, selectedWorkshopId }) => (
        <NewCarWorkspace user={user} selectedWorkshopId={selectedWorkshopId} />
      )}
    </DashboardShell>
  );
}
