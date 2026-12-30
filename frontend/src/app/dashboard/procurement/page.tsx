"use client";

import { useEffect, useState } from "react";
import {
  ShoppingBag,
  Plus,
  CheckCircle2,
  Truck,
  Building2,
  Package,
  ClipboardList,
  X,
  Phone,
  UserRound,
  Upload,
  FileText,
} from "lucide-react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import {
  createInventoryItem,
  createProcurementOrder,
  createSupplier,
  downloadProcurementReceipt,
  fetchInventory,
  fetchProcurementOrders,
  fetchSuppliers,
  receiveProcurementOrder,
  uploadProcurementReceipt,
} from "@/lib/api";

import type {
  InventoryItem,
  ProcurementOrder,
  Supplier,
  User,
  Workshop,
} from "@/types";

import "./procurement.css";

function ProcurementContent({
  user,
  workshops,
  selectedWorkshopId,
}: {
  user: User;
  workshops: Workshop[];
  selectedWorkshopId?: number;
}) {
  const isManager = user.role === "manager";
  const [ownerBranchId, setOwnerBranchId] = useState<number | undefined>(
    selectedWorkshopId || workshops[0]?.id
  );
  const effectiveWorkshopId =
    user.role === "owner" ? ownerBranchId : selectedWorkshopId;
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<ProcurementOrder[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);

  const [msg, setMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Add Supplier
  const [showSupForm, setShowSupForm] = useState(false);
  const [supBranch, setSupBranch] = useState<number | "">(
    selectedWorkshopId || workshops[0]?.id || ""
  );

  const [supName, setSupName] = useState("");
  const [supContact, setSupContact] = useState("");
  const [supPhone, setSupPhone] = useState("");

  // Create Purchase Order
  const [showPoForm, setShowPoForm] = useState(false);

  const [poBranch, setPoBranch] = useState<number | "">(
    selectedWorkshopId || workshops[0]?.id || ""
  );

  const [poSupplier, setPoSupplier] = useState<number | "" | "__custom__">("");
  const [customSupplierName, setCustomSupplierName] = useState("");
  const [poRef, setPoRef] = useState("");
  const [poItem, setPoItem] = useState<number | "" | "__custom__">("");
  const [customPartName, setCustomPartName] = useState("");
  const [poQty, setPoQty] = useState("10");
  const [poPrice, setPoPrice] = useState("2500");

  // Loading states
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [creatingPO, setCreatingPO] = useState(false);
  const [receivingOrderId, setReceivingOrderId] = useState<number | null>(
    null
  );

  // Load Procurement Data
  const loadAll = async () => {
    try {
      const [sList, oList, iList] = await Promise.all([
        fetchSuppliers(effectiveWorkshopId),
        fetchProcurementOrders(effectiveWorkshopId),
        fetchInventory(effectiveWorkshopId),
      ]);

      setSuppliers(sList);
      setOrders(oList);
      setItems(iList);

      if (!poSupplier && sList.length > 0) {
        setPoSupplier(sList[0].id);
      }

      if (!poItem && iList.length > 0) {
        setPoItem(iList[0].id);
      }
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to load procurement data.",
      });
    }
  };

  useEffect(() => {
    if (user.role === "owner" && !ownerBranchId && workshops.length > 0) {
      setOwnerBranchId(selectedWorkshopId || workshops[0].id);
      return;
    }

    loadAll();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorkshopId, ownerBranchId, workshops.length]);

  // Add Supplier
  const handleAddSupplier = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!supBranch) {
      setMsg({
        type: "err",
        text: "Please select a branch.",
      });
      return;
    }

    setMsg(null);
    setSavingSupplier(true);

    try {
      const s = await createSupplier({
        workshop_id: Number(supBranch),
        name: supName,
        contact_person: supContact,
        phone: supPhone,
      });

      setMsg({
        type: "ok",
        text: `Supplier '${s.name}' added successfully.`,
      });

      setSupName("");
      setSupContact("");
      setSupPhone("");

      setShowSupForm(false);

      await loadAll();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to add supplier.",
      });
    } finally {
      setSavingSupplier(false);
    }
  };

  // Create Purchase Order
  const handleCreatePO = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!poBranch || !poSupplier || !poItem) {
      setMsg({
        type: "err",
        text: "Please select branch, supplier and spare part.",
      });
      return;
    }

    if (poSupplier === "__custom__" && !customSupplierName.trim()) {
      setMsg({ type: "err", text: "Please enter the new supplier name." });
      return;
    }

    if (poItem === "__custom__" && !customPartName.trim()) {
      setMsg({ type: "err", text: "Please enter the new spare part name." });
      return;
    }

    if (Number(poQty) < 1 || Number(poPrice) < 0) {
      setMsg({
        type: "err",
        text: "Please enter valid quantity and price.",
      });
      return;
    }

    setMsg(null);
    setCreatingPO(true);

    try {
      let supplierId = poSupplier === "__custom__" ? 0 : Number(poSupplier);
      if (poSupplier === "__custom__") {
        const createdSup = await createSupplier({
          workshop_id: Number(poBranch),
          name: customSupplierName.trim(),
        });
        supplierId = createdSup.id;
      }

      let itemId = poItem === "__custom__" ? 0 : Number(poItem);
      if (poItem === "__custom__") {
        const createdItem = await createInventoryItem({
          workshop_id: Number(poBranch),
          name: customPartName.trim(),
          category: "Spare Parts",
          quantity_on_hand: 0,
          reorder_threshold: 5,
          buying_price: Number(poPrice),
          selling_price: Math.round(Number(poPrice) * 1.25),
        });
        itemId = createdItem.id;
      }

      const po = await createProcurementOrder({
        workshop_id: Number(poBranch),
        supplier_id: supplierId,
        invoice_reference: poRef || undefined,
        items: [
          {
            item_id: itemId,
            quantity_ordered: Number(poQty),
            unit_price: Number(poPrice),
          },
        ],
      });

      setMsg({
        type: "ok",
        text: `Draft Purchase Order #${po.id} created successfully.`,
      });

      setPoRef("");
      setCustomPartName("");
      setCustomSupplierName("");
      setShowPoForm(false);

      await loadAll();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to create purchase order.",
      });
    } finally {
      setCreatingPO(false);
    }
  };

  // Confirm Goods Receipt
  const handleReceive = async (orderId: number) => {
    setMsg(null);
    setReceivingOrderId(orderId);

    try {
      await receiveProcurementOrder(
        orderId,
        `po-recv-${orderId}-${Date.now()}`
      );

      setMsg({
        type: "ok",
        text: `Purchase Order #${orderId} received successfully. Branch inventory updated.`,
      });

      await loadAll();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to receive purchase order.",
      });
    } finally {
      setReceivingOrderId(null);
    }
  };

  // Calculate Summary
  const totalOrders = orders.length;

  const receivedOrders = orders.filter(
    (o) => o.status === "received"
  ).length;

  const pendingOrders = orders.filter(
    (o) => o.status === "draft" || o.status === "ordered"
  ).length;

  const totalPurchaseValue = orders.reduce(
    (sum, o) => sum + Number(o.total_amount || 0),
    0
  );

  return (
    <div className="procurement-page">

      {user.role === "owner" && workshops.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Building2 size={17} className="text-blue-600" /> Select Branch to View Procurement &amp; Purchase Orders
              </h3>
              <p className="text-xs text-slate-500">
                Click any branch below to view its suppliers, purchase orders, and expense tracking.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {workshops.map((w) => {
              const active = w.id === ownerBranchId;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setOwnerBranchId(w.id)}
                  className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition ${
                    active
                      ? "border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20"
                      : "border-slate-200 bg-slate-50/50 hover:border-blue-300 hover:bg-white"
                  }`}
                >
                  <div>
                    <p className="text-xs font-extrabold text-slate-900">{w.name}</p>
                    <p className="text-[11px] text-slate-500">{w.city || "Branch"}</p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      active ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {active ? "Selected" : "View"}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* PAGE SUMMARY */}

      <div className="procurement-summary-grid">

        <div className="procurement-summary-card">
          <div className="procurement-summary-icon blue">
            <ClipboardList size={21} />
          </div>

          <div>
            <p>Total Purchase Orders</p>
            <h3>{totalOrders}</h3>
            <span>All recorded orders</span>
          </div>
        </div>

        <div className="procurement-summary-card">
          <div className="procurement-summary-icon amber">
            <Package size={21} />
          </div>

          <div>
            <p>Pending Orders</p>
            <h3>{pendingOrders}</h3>
            <span>Awaiting goods receipt</span>
          </div>
        </div>

        <div className="procurement-summary-card">
          <div className="procurement-summary-icon green">
            <CheckCircle2 size={21} />
          </div>

          <div>
            <p>Received Orders</p>
            <h3>{receivedOrders}</h3>
            <span>Successfully received</span>
          </div>
        </div>

        <div className="procurement-summary-card">
          <div className="procurement-summary-icon purple">
            <ShoppingBag size={21} />
          </div>

          <div>
            <p>Total Purchase Value</p>
            <h3>
              PKR {totalPurchaseValue.toLocaleString()}
            </h3>
            <span>Recorded order value</span>
          </div>
        </div>

      </div>

      {/* STATUS MESSAGE */}

      {msg && (
        <div
          className={`procurement-message ${
            msg.type === "ok" ? "success" : "error"
          }`}
          role="status"
        >
          <span>{msg.text}</span>

          <button
            type="button"
            onClick={() => setMsg(null)}
            aria-label="Dismiss notification"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* SUPPLIERS SECTION */}

      <section className="procurement-card">

        <div className="procurement-card-header">

          <div className="procurement-heading">
            <div className="procurement-heading-icon">
              <Truck size={20} />
            </div>

            <div>
              <h3>Supplier Management</h3>
              <p>
                Manage your workshop suppliers and their contact information.
              </p>
            </div>
          </div>

          {isManager && (
          <button
            type="button"
            onClick={() => {
              setShowSupForm(!showSupForm);
              setShowPoForm(false);
            }}
            className="procurement-secondary-btn"
          >
            <Plus size={16} />
            Add Supplier
          </button>
          )}

        </div>

        {/* ADD SUPPLIER FORM */}

        {showSupForm && (
          <form
            onSubmit={handleAddSupplier}
            className="procurement-form supplier-form"
          >

            <div className="procurement-form-heading">
              <div>
                <h4>Add New Supplier</h4>
                <p>Enter supplier details to register a new supplier.</p>
              </div>

              <button
                type="button"
                onClick={() => setShowSupForm(false)}
                className="procurement-close-btn"
                aria-label="Close supplier form"
              >
                <X size={17} />
              </button>
            </div>

            <div className="procurement-form-grid">

              <div className="procurement-field">
                <label>Workshop Branch</label>

                <select
                  required
                  value={supBranch}
                  onChange={(e) =>
                    setSupBranch(
                      e.target.value ? Number(e.target.value) : ""
                    )
                  }
                >
                  <option value="">Select Branch</option>

                  {workshops.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="procurement-field">
                <label>Supplier Name</label>

                <input
                  required
                  placeholder="Enter supplier name"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                />
              </div>

              <div className="procurement-field">
                <label>Contact Person</label>

                <input
                  placeholder="Contact person's name"
                  value={supContact}
                  onChange={(e) => setSupContact(e.target.value)}
                />
              </div>

              <div className="procurement-field">
                <label>Phone Number</label>

                <input
                  placeholder="03XX-XXXXXXX"
                  value={supPhone}
                  onChange={(e) => setSupPhone(e.target.value)}
                />
              </div>

            </div>

            <div className="procurement-form-actions">

              <button
                type="submit"
                disabled={savingSupplier}
                className="procurement-primary-btn"
              >
                {savingSupplier ? "Saving..." : "Save Supplier"}
              </button>

              <button
                type="button"
                onClick={() => setShowSupForm(false)}
                className="procurement-cancel-btn"
              >
                Cancel
              </button>

            </div>

          </form>
        )}

        {/* SUPPLIER LIST */}

        <div className="procurement-supplier-section">

          <div className="procurement-list-heading">
            <h4>Registered Suppliers</h4>
            <span>{suppliers.length} Suppliers</span>
          </div>

          {suppliers.length === 0 ? (
            <div className="procurement-empty">
              <Truck size={25} />
              <p>No suppliers registered yet.</p>
              <span>Add a supplier to get started.</span>
            </div>
          ) : (
            <div className="procurement-supplier-grid">

              {suppliers.map((s) => (
                <div key={s.id} className="procurement-supplier-item">

                  <div className="procurement-supplier-avatar">
                    <Building2 size={19} />
                  </div>

                  <div className="procurement-supplier-info">
                    <h4>{s.name}</h4>

                    {s.contact_person && (
                      <p>
                        <UserRound size={12} />
                        {s.contact_person}
                      </p>
                    )}

                    {s.phone && (
                      <p>
                        <Phone size={12} />
                        {s.phone}
                      </p>
                    )}
                  </div>

                </div>
              ))}

            </div>
          )}

        </div>

      </section>

      {/* PURCHASE ORDER SECTION */}

      <section className="procurement-card">

        <div className="procurement-card-header">

          <div className="procurement-heading">
            <div className="procurement-heading-icon purple">
              <ShoppingBag size={20} />
            </div>

            <div>
              <h3>Purchase Orders</h3>
              <p>
                Create purchase orders for workshop spare parts and supplies.
              </p>
            </div>
          </div>

          {isManager && (
          <button
            type="button"
            onClick={() => {
              setShowPoForm(!showPoForm);
              setShowSupForm(false);
            }}
            className="procurement-primary-btn"
          >
            <Plus size={16} />
            Create Purchase Order
          </button>
          )}

        </div>

        {/* CREATE PURCHASE ORDER FORM */}

        {showPoForm && (
          <form
            onSubmit={handleCreatePO}
            className="procurement-form po-form"
          >

            <div className="procurement-form-heading">
              <div>
                <h4>Create New Purchase Order</h4>
                <p>
                  Select a supplier and spare part to prepare your purchase order.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowPoForm(false)}
                className="procurement-close-btn"
                aria-label="Close purchase order form"
              >
                <X size={17} />
              </button>
            </div>

            <div className="procurement-form-grid">

              <div className="procurement-field">
                <label>Workshop Branch</label>

                <select
                  required
                  value={poBranch}
                  onChange={(e) => {
                    setPoBranch(
                      e.target.value ? Number(e.target.value) : ""
                    );

                    setPoItem("");
                  }}
                >
                  <option value="">Select Branch</option>

                  {workshops.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="procurement-field">
                <label>Supplier</label>

                <select
                  required
                  value={poSupplier}
                  onChange={(e) => {
                    const v = e.target.value;
                    setPoSupplier(
                      v === "__custom__" ? "__custom__" : v ? Number(v) : ""
                    );
                  }}
                >
                  <option value="">Select Supplier</option>

                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}

                  <option value="__custom__">+ Add New Supplier Manually...</option>
                </select>

                {poSupplier === "__custom__" && (
                  <input
                    required
                    placeholder="Enter new supplier name"
                    value={customSupplierName}
                    onChange={(e) => setCustomSupplierName(e.target.value)}
                    className="mt-2"
                  />
                )}
              </div>

              <div className="procurement-field">
                <label>Spare Part</label>

                <select
                  required
                  value={poItem}
                  onChange={(e) => {
                    const v = e.target.value;
                    setPoItem(
                      v === "__custom__" ? "__custom__" : v ? Number(v) : ""
                    );
                  }}
                >
                  <option value="">Select Spare Part</option>

                  {items
                    .filter(
                      (i) =>
                        !poBranch ||
                        i.workshop_id === Number(poBranch)
                    )
                    .map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name}
                      </option>
                    ))}

                  <option value="__custom__">+ Add New Part Manually...</option>
                </select>

                {poItem === "__custom__" && (
                  <input
                    required
                    placeholder="Enter new spare part name (e.g. Brake Disc)"
                    value={customPartName}
                    onChange={(e) => setCustomPartName(e.target.value)}
                    className="mt-2"
                  />
                )}
              </div>

              <div className="procurement-field">
                <label>Quantity</label>

                <input
                  required
                  type="number"
                  min={1}
                  value={poQty}
                  onChange={(e) => setPoQty(e.target.value)}
                />
              </div>

              <div className="procurement-field">
                <label>Unit Price (PKR)</label>

                <input
                  required
                  type="number"
                  min={0}
                  value={poPrice}
                  onChange={(e) => setPoPrice(e.target.value)}
                />
              </div>

              <div className="procurement-field">
                <label>Supplier Invoice Reference</label>

                <input
                  placeholder="Optional invoice reference"
                  value={poRef}
                  onChange={(e) => setPoRef(e.target.value)}
                />
              </div>

            </div>

            <div className="procurement-form-actions">

              <button
                type="submit"
                disabled={creatingPO}
                className="procurement-primary-btn"
              >
                {creatingPO ? "Creating..." : "Create Draft PO"}
              </button>

              <button
                type="button"
                onClick={() => setShowPoForm(false)}
                className="procurement-cancel-btn"
              >
                Cancel
              </button>

            </div>

            <div className="procurement-info-note">
              <AlertNote />
              <p>
                Creating a draft purchase order does not update inventory.
                Stock is updated only after Goods Receipt confirmation.
              </p>
            </div>

          </form>
        )}

        {/* PURCHASE ORDERS TABLE */}

        <div className="procurement-table-section">

          <div className="procurement-list-heading">
            <h4>Purchase Orders &amp; Goods Receipts</h4>
            <span>{orders.length} Orders</span>
          </div>

          <div className="procurement-table-wrap">

            <table className="procurement-table">

              <thead>
                <tr>
                  {[
                    "PO Number",
                    "Supplier",
                    "Invoice Reference",
                    "Items",
                    "Total Amount",
                    "Status",
                    "Action",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>

              <tbody>

                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <div className="procurement-empty">
                        <ShoppingBag size={25} />
                        <p>No purchase orders found.</p>
                        <span>Create a purchase order to get started.</span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  orders.map((o) => (
                    <tr key={o.id}>

                      <td>
                        <span className="procurement-po-number">
                          PO #{o.id}
                        </span>
                      </td>

                      <td>
                        <span className="procurement-table-strong">
                          {o.supplier_name || `Supplier #${o.supplier_id}`}
                        </span>
                      </td>

                      <td>
                        {o.invoice_reference || "—"}
                      </td>

                      <td>
                        <div className="procurement-items-list">
                          {o.items
                            .map(
                              (pi) =>
                                `${pi.item_name || `Item #${pi.item_id}`} × ${pi.quantity_ordered}`
                            )
                            .join(", ")}
                        </div>
                      </td>

                      <td>
                        <span className="procurement-amount">
                          PKR {Number(o.total_amount).toLocaleString()}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`procurement-status ${
                            o.status === "received"
                              ? "received"
                              : o.status === "cancelled"
                              ? "cancelled"
                              : "draft"
                          }`}
                        >
                          {o.status}
                        </span>
                      </td>

                      <td>
                        <div className="flex flex-wrap items-center gap-2">
                          {isManager && (o.status === "draft" || o.status === "ordered") && (
                            <button
                              type="button"
                              onClick={() => handleReceive(o.id)}
                              disabled={receivingOrderId === o.id}
                              className="procurement-receive-btn"
                            >
                              <CheckCircle2 size={14} />

                              {receivingOrderId === o.id
                                ? "Receiving..."
                                : "Confirm Receipt"}
                            </button>
                          )}

                          {o.status === "received" && (
                            <span className="procurement-completed-label">
                              <CheckCircle2 size={14} />
                              Received
                            </span>
                          )}

                          {o.status === "cancelled" && (
                            <span className="procurement-cancelled-label">
                              Cancelled
                            </span>
                          )}

                          {isManager && (
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50">
                            <Upload size={12} />
                            {o.receipt_filename ? "Replace Receipt" : "Upload Receipt"}
                            <input
                              type="file"
                              accept=".jpg,.jpeg,.png,.webp,.pdf"
                              className="hidden"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                try {
                                  await uploadProcurementReceipt(o.id, f);
                                  setMsg({ type: "ok", text: `Supplier receipt uploaded privately for PO #${o.id}.` });
                                  loadAll();
                                } catch (err) {
                                  setMsg({ type: "err", text: err instanceof Error ? err.message : "Upload failed." });
                                }
                              }}
                            />
                          </label>
                          )}

                          {o.receipt_filename && (
                            <button
                              type="button"
                              onClick={() => downloadProcurementReceipt(o.id, o.receipt_filename)}
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100"
                            >
                              <FileText size={12} /> View Receipt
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

        </div>

      </section>

    </div>
  );
}

function AlertNote() {
  return (
    <span className="procurement-note-icon">
      <CheckCircle2 size={15} />
    </span>
  );
}

export default function ProcurementPage() {
  return (
    <DashboardShell
      title="Procurement & Expense Tracking"
      subtitle="Supplier management, purchase orders & goods receipt management"
    >
      {({ user, workshops, selectedWorkshopId }) => (
        <ProcurementContent
          user={user}
          workshops={workshops}
          selectedWorkshopId={selectedWorkshopId}
        />
      )}
    </DashboardShell>
  );
}