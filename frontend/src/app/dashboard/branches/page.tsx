"use client";

import { useEffect, useState } from "react";
import {
  Building2,
  Plus,
  UserPlus,
  Shield,
  Power,
  MapPin,
  Clock,
  Phone,
  Pencil,
  Trash2,
} from "lucide-react";

import ConfirmDeleteModal from "@/components/dashboard/ConfirmDeleteModal";
import DashboardShell from "@/components/dashboard/DashboardShell";
import "./branches.css";

import {
  createStaffAccount,
  createWorkshop,
  deleteStaffAccount,
  fetchBranchStaff,
  updateStaffAccount,
  updateWorkshop,
  formatBranchEmailPreview,
} from "@/lib/api";

import type { User, Workshop } from "@/types";

function BranchesContent({
  user,
  workshops,
  refreshShell,
}: {
  user: User;
  workshops: Workshop[];
  refreshShell: () => void;
}) {
  const [activeBranchId, setActiveBranchId] = useState<number | undefined>(
    workshops[0]?.id
  );

  const [staff, setStaff] = useState<User[]>([]);

  const [msg, setMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Branch Form (Create & Edit)
  const [showBranchForm, setShowBranchForm] = useState(false);
  const [editingBranchId, setEditingBranchId] = useState<number | null>(null);

  const [bName, setBName] = useState("");
  const [bCity, setBCity] = useState("");
  const [bAddress, setBAddress] = useState("");
  const [bPhone, setBPhone] = useState("");
  const [bManagerName, setBManagerName] = useState("");
  const [bEmail, setBEmail] = useState("");
  const [bPassword, setBPassword] = useState("");
  const [bHours, setBHours] = useState(
    "Mon-Sat 09:00 AM - 07:00 PM"
  );

  // Staff Form
  const [showStaffForm, setShowStaffForm] = useState(false);
  const [sBranchId, setSBranchId] = useState<number | "">(
    workshops[0]?.id || ""
  );

  const [sName, setSName] = useState("");
  const [sEmail, setSEmail] = useState("");
  const [sPhone, setSPhone] = useState("");
  const [sPassword, setSPassword] = useState("");
  const [deleteStaffTarget, setDeleteStaffTarget] = useState<User | null>(null);
  const [deletingStaff, setDeletingStaff] = useState(false);

  const [sRole, setSRole] = useState<"manager" | "employee" | "staff">(
    "employee"
  );

  // Keep selected branch updated
  useEffect(() => {
    if (!activeBranchId && workshops.length > 0) {
      setActiveBranchId(workshops[0].id);
    }
    if (!sBranchId && workshops.length > 0) {
      setSBranchId(activeBranchId || workshops[0].id);
    }
  }, [workshops, activeBranchId, sBranchId]);

  useEffect(() => {
    if (activeBranchId) {
      setSBranchId(activeBranchId);
    }
  }, [activeBranchId]);

  // Load Branch Staff
  const loadStaff = async (branchId: number) => {
    try {
      const list = await fetchBranchStaff(branchId);
      setStaff(list);
    } catch {
      setStaff([]);
    }
  };

  useEffect(() => {
    if (activeBranchId) {
      loadStaff(activeBranchId);
    } else {
      setStaff([]);
    }
  }, [activeBranchId]);

  // Create or Update Branch
  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();

    setMsg(null);

    try {
      if (editingBranchId) {
        const updated = await updateWorkshop(editingBranchId, {
          name: bName,
          city: bCity,
          address: bAddress,
          phone: bPhone,
          operating_hours: bHours,
        });
        setMsg({
          type: "ok",
          text: `Branch '${updated.name}' updated successfully.`,
        });
      } else {
        const created = await createWorkshop({
          name: bName,
          city: bCity,
          address: bAddress,
          phone: bPhone,
          email: bEmail.trim() || undefined,
          manager_name: bManagerName.trim() || undefined,
          manager_password: bPassword || undefined,
          operating_hours: bHours,
        });
        setMsg({
          type: "ok",
          text: `Branch '${created.name}' created with Manager login (${created.manager_email || bEmail}).`,
        });
        setActiveBranchId(created.id);
      }

      setBName("");
      setBCity("");
      setBAddress("");
      setBPhone("");
      setBManagerName("");
      setBEmail("");
      setBPassword("");
      setEditingBranchId(null);
      setShowBranchForm(false);

      refreshShell();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to save branch.",
      });
    }
  };

  const openEditBranch = (branch: Workshop) => {
    setEditingBranchId(branch.id);
    setBName(branch.name);
    setBCity(branch.city || "");
    setBAddress(branch.address || "");
    setBPhone(branch.phone || "");
    setBHours(branch.operating_hours || "Mon-Sat 09:00 AM - 07:00 PM");
    setShowBranchForm(true);
  };

  const promoteOrDemoteRole = async (member: User, newRole: "manager" | "employee") => {
    try {
      await updateStaffAccount(member.id, { role: newRole });
      setMsg({
        type: "ok",
        text: `Updated ${member.full_name}'s role to ${newRole === "manager" ? "Branch Manager" : "Mechanic"}.`,
      });
      if (activeBranchId) loadStaff(activeBranchId);
    } catch (err) {
      setMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to update role.",
      });
    }
  };

  // Create Staff
  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();

    const targetBranchId = Number(sBranchId || activeBranchId);
    if (!targetBranchId) {
      setMsg({ type: "err", text: "Please select a workshop branch first." });
      return;
    }

    setMsg(null);

    try {
      const created = await createStaffAccount({
        full_name: sName,
        email: sEmail,
        phone: sPhone,
        password: sPassword,
        role: sRole,
        workshop_id: targetBranchId,
      });

      const targetBranchName =
        workshops.find((w) => w.id === targetBranchId)?.name ||
        `Branch #${targetBranchId}`;

      setMsg({
        type: "ok",
        text: `Staff account '${created.full_name}' (${created.role}) saved to Supabase under ${targetBranchName}.`,
      });

      setSName("");
      setSEmail("");
      setSPhone("");
      setSPassword("");

      setShowStaffForm(false);
      setActiveBranchId(targetBranchId);

      await loadStaff(targetBranchId);
      refreshShell();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to create staff.",
      });
    }
  };

  // Toggle Staff Status
  const toggleStaffStatus = async (member: User) => {
    try {
      await updateStaffAccount(member.id, {
        is_active: !member.is_active,
      });

      if (activeBranchId) {
        loadStaff(activeBranchId);
      }
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Action denied.",
      });
    }
  };

  // Toggle Branch Status
  const toggleBranchStatus = async (branch: Workshop) => {
    try {
      await updateWorkshop(branch.id, {
        is_active: !branch.is_active,
      });

      refreshShell();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to update branch.",
      });
    }
  };

  const selectedBranch = workshops.find(
    (b) => b.id === activeBranchId
  );

  return (
    <div className="branches-page">
      <div className="space-y-6">

        {/* Status Message */}
        {msg && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
              msg.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {msg.text}
          </div>
        )}

        {/* BRANCH MANAGEMENT (Owner multi-branch control only) */}
        {user.role === "owner" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">

            <div>
              <h3 className="text-base font-bold text-slate-900">
                Workshop Branches
              </h3>

              <p className="text-xs text-slate-500">
                Select a branch to manage its scoped staff accounts.
                Disabled branches preserve audit history.
              </p>
            </div>

            {user.role === "owner" && (
              <button
                onClick={() => {
                  setEditingBranchId(null);
                  setBName("");
                  setBCity("");
                  setBAddress("");
                  setBPhone("");
                  setBHours("Mon-Sat 09:00 AM - 07:00 PM");
                  setShowBranchForm(!showBranchForm);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
              >
                <Plus size={16} />
                New Branch
              </button>
            )}

          </div>

          {/* CREATE / EDIT BRANCH FORM */}
          {showBranchForm && (
            <form
              onSubmit={handleSaveBranch}
              className="mt-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-3"
            >

              <input
                required
                placeholder="Branch Name"
                value={bName}
                onChange={(e) => setBName(e.target.value)}
              />

              <input
                placeholder="City"
                value={bCity}
                onChange={(e) => setBCity(e.target.value)}
              />

              <input
                placeholder="Phone"
                value={bPhone}
                onChange={(e) => setBPhone(e.target.value)}
              />

              <input
                placeholder="Address"
                value={bAddress}
                onChange={(e) => setBAddress(e.target.value)}
                className="sm:col-span-2"
              />

              <input
                placeholder="Operating Hours"
                value={bHours}
                onChange={(e) => setBHours(e.target.value)}
              />

              {!editingBranchId && (
                <>
                  <input
                    placeholder="Manager Name (optional)"
                    value={bManagerName}
                    onChange={(e) => setBManagerName(e.target.value)}
                  />
                  <div className="flex flex-col gap-1">
                    <input
                      required
                      type="text"
                      placeholder="Manager Email Prefix (e.g. bilal)"
                      value={bEmail}
                      onChange={(e) => setBEmail(e.target.value)}
                    />
                    <span className="px-1 text-[11px] font-medium text-blue-700">
                      Login: {formatBranchEmailPreview(bEmail || bManagerName || "name", bName, bCity, "manager")}
                    </span>
                  </div>
                  <input
                    required
                    type="text"
                    minLength={8}
                    placeholder="Manager Password (min 8 chars)"
                    value={bPassword}
                    onChange={(e) => setBPassword(e.target.value)}
                  />
                </>
              )}

              <div className="flex gap-2 sm:col-span-2 lg:col-span-3">

                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
                >
                  Save Branch
                </button>

                <button
                  type="button"
                  onClick={() => setShowBranchForm(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>

              </div>
            </form>
          )}

          {/* BRANCH CARDS */}
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">

            {workshops.map((w) => {
              const selected = w.id === activeBranchId;

              return (
                <div
                  key={w.id}
                  onClick={() => setActiveBranchId(w.id)}
                  className={`cursor-pointer rounded-2xl border p-4 transition ${
                    selected
                      ? "border-blue-500 bg-blue-50/40 ring-2 ring-blue-500/20"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >

                  <div className="flex items-start justify-between">

                    <div className="flex items-center gap-2.5">

                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
                        <Building2 size={18} />
                      </div>

                      <div>
                        <h4 className="text-sm font-bold text-slate-900">
                          {w.name}
                        </h4>

                        <span
                          className={`text-[10px] font-bold uppercase ${
                            w.is_active
                              ? "text-emerald-600"
                              : "text-rose-600"
                          }`}
                        >
                          {w.is_active
                            ? "Active Branch"
                            : "Disabled"}
                        </span>
                      </div>

                    </div>

                    {user.role === "owner" && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditBranch(w);
                          }}
                          title="Edit Branch Details"
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-blue-600"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleBranchStatus(w);
                          }}
                          title="Toggle Active Status"
                          className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:text-slate-900"
                        >
                          <Power size={14} />
                        </button>
                      </div>
                    )}

                  </div>

                  <div className="mt-3 space-y-1 text-[11px] text-slate-500">

                    <p className="flex items-center gap-1.5">
                      <MapPin size={12} />
                      {w.address || w.city || "Address not set"}
                    </p>

                    <p className="flex items-center gap-1.5">
                      <Phone size={12} />
                      {w.phone || "No phone"}
                    </p>

                    <p className="flex items-center gap-1.5">
                      <Clock size={12} />
                      {w.operating_hours || "Mon-Sat 9-7"}
                    </p>

                    {(w.manager_email || w.email) && (
                      <div className="mt-2 rounded-lg border border-blue-100 bg-blue-50/70 px-2.5 py-1.5 text-[11px] text-slate-700">
                        <div className="truncate font-semibold">
                          Manager Email: <span className="text-blue-700">{w.manager_email || w.email}</span>
                        </div>
                        {w.manager_password && (
                          <div className="mt-0.5 font-semibold">
                            Password: <span className="font-mono text-slate-900">{w.manager_password}</span>
                          </div>
                        )}
                      </div>
                    )}

                  </div>

                </div>
              );
            })}

          </div>

        </section>
        )}

        {/* STAFF MANAGEMENT */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">

          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">

            <div>
              <h3 className="text-base font-bold text-slate-900">
                Branch Staff &amp; Permissions
              </h3>

              <p className="text-xs text-slate-500">
                Showing staff scoped to{" "}
                <span className="font-bold text-slate-800">
                  {selectedBranch?.name || "Selected Branch"}
                </span>
              </p>
            </div>

            <button
              onClick={() => setShowStaffForm(!showStaffForm)}
              disabled={!activeBranchId}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <UserPlus size={16} />
              Add Staff Member
            </button>

          </div>

          {/* CREATE STAFF FORM */}
          {showStaffForm && (
            <form
              onSubmit={handleCreateStaff}
              className="mt-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-3"
            >

              <select
                required
                value={sBranchId}
                disabled={user.role !== "owner"}
                onChange={(e) =>
                  setSBranchId(e.target.value ? Number(e.target.value) : "")
                }
                aria-label="Select branch for staff member"
              >
                <option value="">Select Workshop Branch</option>
                {workshops.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} {w.city ? `(${w.city})` : ""}
                  </option>
                ))}
              </select>

              <input
                required
                placeholder="Full Name"
                value={sName}
                onChange={(e) => setSName(e.target.value)}
              />

              <div className="flex flex-col gap-1">
                <input
                  required
                  type="text"
                  placeholder="Email Prefix (e.g. umair)"
                  value={sEmail}
                  onChange={(e) => setSEmail(e.target.value)}
                />
                <span className="px-1 text-[11px] font-medium text-blue-700">
                  Login:{" "}
                  {(() => {
                    const targetWs = workshops.find(
                      (w) => w.id === Number(sBranchId || activeBranchId)
                    );
                    return formatBranchEmailPreview(
                      sEmail || sName || "name",
                      targetWs?.name,
                      targetWs?.city,
                      sRole
                    );
                  })()}
                </span>
              </div>

              <input
                required
                placeholder="Phone"
                value={sPhone}
                onChange={(e) => setSPhone(e.target.value)}
              />

              <input
                required
                type="text"
                minLength={8}
                placeholder="Temp Password"
                value={sPassword}
                onChange={(e) => setSPassword(e.target.value)}
              />

              <select
                value={sRole}
                onChange={(e) =>
                  setSRole(
                    e.target.value as "manager" | "employee" | "staff"
                  )
                }
              >
                <option value="employee">
                  Mechanic (Employee)
                </option>

                <option value="staff">
                  Gate / Inspection Staff
                </option>

                {user.role === "owner" && (
                  <option value="manager">
                    Branch Manager
                  </option>
                )}
              </select>

              <div className="flex gap-2 sm:col-span-2 lg:col-span-3">

                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
                >
                  Create Scoped Account
                </button>

                <button
                  type="button"
                  onClick={() => setShowStaffForm(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>

              </div>

            </form>
          )}

          {/* STAFF TABLE */}
          <div className="mt-5 overflow-x-auto">

            <table className="w-full min-w-[650px] text-left">

              <thead className="bg-slate-50">

                <tr>
                  {[
                    "Name",
                    "Email",
                    "Phone",
                    "Role",
                    "Status",
                    "Action",
                  ].map((h) => (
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

                {staff.length === 0 ? (

                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-6 text-center text-xs text-slate-400"
                    >
                      No staff members assigned to this branch yet.
                    </td>
                  </tr>

                ) : (

                  staff.map((m) => (

                    <tr key={m.id}>

                      <td className="px-4 py-3 text-xs font-bold text-slate-900">
                        {m.full_name}
                      </td>

                      <td className="px-4 py-3 text-xs text-slate-500">
                        <div>{m.email}</div>
                        {m.display_password && (
                          <div className="mt-0.5 text-[11px] font-semibold text-slate-600">
                            Password: <span className="font-mono text-slate-800">{m.display_password}</span>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 text-xs text-slate-500">
                        {m.phone}
                      </td>

                      <td className="px-4 py-3">

                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold capitalize text-blue-700">
                          <Shield size={11} />
                          {m.role === "employee"
                            ? "Mechanic"
                            : m.role}
                        </span>

                      </td>

                      <td className="px-4 py-3">

                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            m.is_active
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {m.is_active
                            ? "Active"
                            : "Disabled"}
                        </span>

                      </td>

                      <td className="px-4 py-3">

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            onClick={() => toggleStaffStatus(m)}
                            className="rounded-lg border border-slate-200 px-3 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {m.is_active
                              ? "Disable"
                              : "Enable"}
                          </button>
                          {user.role === "owner" && (
                            <button
                              onClick={() =>
                                promoteOrDemoteRole(
                                  m,
                                  m.role === "manager" ? "employee" : "manager"
                                )
                              }
                              className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                            >
                              {m.role === "manager" ? "Set Mechanic" : "Appoint Manager"}
                            </button>
                          )}
                          {m.id !== user.id &&
                            (user.role === "owner" || m.role !== "manager") && (
                              <button
                                type="button"
                                onClick={() => setDeleteStaffTarget(m)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                <Trash2 size={11} />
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

        </section>

      </div>

      <ConfirmDeleteModal
        open={deleteStaffTarget !== null}
        title="Delete Staff Member?"
        description={`Are you sure you want to permanently remove ${deleteStaffTarget?.full_name || "this staff member"} (${deleteStaffTarget?.email || ""})?`}
        loading={deletingStaff}
        onConfirm={async () => {
          if (!deleteStaffTarget) return;
          setDeletingStaff(true);
          setMsg(null);
          const target = deleteStaffTarget;
          try {
            await deleteStaffAccount(target.id);
            setStaff((prev) => prev.filter((s) => s.id !== target.id));
            setDeleteStaffTarget(null);
            setMsg({
              type: "ok",
              text: `${target.full_name} deleted from branch staff.`,
            });
          } catch (err) {
            setMsg({
              type: "err",
              text:
                err instanceof Error
                  ? err.message
                  : "Failed to delete staff member.",
            });
            setDeleteStaffTarget(null);
          } finally {
            setDeletingStaff(false);
          }
        }}
        onCancel={() => setDeleteStaffTarget(null)}
      />
    </div>
  );
}

export default function BranchesPage() {
  return (
    <DashboardShell
      title={(u) =>
        u.role === "manager"
          ? "Branch Staff Administration"
          : "Branches & Staff Administration"
      }
      subtitle={(u) =>
        u.role === "manager"
          ? "Manage mechanics and staff accounts assigned to your branch"
          : "Multi-branch configuration, manager appointments & scoped permissions"
      }
    >
      {({ user, workshops, refreshShell }) => (
        <BranchesContent
          user={user}
          workshops={workshops}
          refreshShell={refreshShell}
        />
      )}
    </DashboardShell>
  );
}