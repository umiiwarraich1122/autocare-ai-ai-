"use client";

import { useEffect, useState } from "react";
import {
  Package,
  Plus,
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  History,
  X,
  Boxes,
  Building2,
  Warehouse,
  RefreshCw,
} from "lucide-react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import "./inventory.css";

import {
  createInventoryItem,
  fetchInventory,
  fetchStockMovements,
  recordStockMovement,
} from "@/lib/api";

import type {
  InventoryItem,
  StockMovement,
  User,
  Workshop,
} from "@/types";

function InventoryContent({
  user,
  workshops,
  selectedWorkshopId,
}: {
  user: User;
  workshops: Workshop[];
  selectedWorkshopId?: number;
}) {
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [ownerBranchId, setOwnerBranchId] = useState<number | undefined>(
    selectedWorkshopId || workshops[0]?.id
  );
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [msg, setMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [branchId, setBranchId] = useState<number | "">(
    selectedWorkshopId || workshops[0]?.id || ""
  );

  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [category, setCategory] = useState("Spare Parts");
  const [qty, setQty] = useState("10");
  const [threshold, setThreshold] = useState("4");
  const [buyPrice, setBuyPrice] = useState("1500");
  const [sellPrice, setSellPrice] = useState("2200");

  const [activeItem, setActiveItem] = useState<InventoryItem | null>(null);
  const [mvType, setMvType] = useState<
    "consumption" | "return" | "adjustment"
  >("consumption");
  const [mvQty, setMvQty] = useState("1");
  const [mvNote, setMvNote] = useState("");

  const effectiveWorkshopId =
    user.role === "owner" ? ownerBranchId : selectedWorkshopId;

  const loadData = async (silent = false) => {
    try {
      const [invList, mvList] = await Promise.all([
        fetchInventory(effectiveWorkshopId, lowStockOnly, silent),
        fetchStockMovements(effectiveWorkshopId, silent),
      ]);

      setItems(invList);
      setMovements(mvList);
    } catch (err) {
      if (!silent) {
        setMsg({
          type: "err",
          text:
            err instanceof Error
              ? err.message
              : "Failed to load inventory.",
        });
      }
    }
  };

  useEffect(() => {
    if (user.role === "owner" && !ownerBranchId && workshops.length > 0) {
      setOwnerBranchId(selectedWorkshopId || workshops[0].id);
      return;
    }

    loadData();

    if (!branchId && workshops.length > 0) {
      setBranchId(effectiveWorkshopId || workshops[0].id);
    }

    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadData(true);
      }
    }, 4000);

    const onFocus = () => loadData(true);
    window.addEventListener("focus", onFocus);

    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorkshopId, ownerBranchId, lowStockOnly, workshops.length]);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!branchId) return;

    setMsg(null);

    try {
      const created = await createInventoryItem({
        workshop_id: Number(branchId),
        name,
        sku: sku || undefined,
        category,
        quantity_on_hand: Number(qty),
        reorder_threshold: Number(threshold),
        buying_price: Number(buyPrice),
        selling_price: Number(sellPrice),
      });

      setMsg({
        type: "ok",
        text: `Added '${created.name}' to branch stock.`,
      });

      setName("");
      setSku("");
      setShowAdd(false);

      await loadData();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Failed to add item.",
      });
    }
  };

  const handleMovement = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!activeItem) return;

    setMsg(null);

    try {
      const idempKey = `ui-${activeItem.id}-${mvType}-${Date.now()}`;

      const res = await recordStockMovement({
        item_id: activeItem.id,
        movement_type: mvType,
        quantity: Number(mvQty),
        reference_note: mvNote || `${mvType} via dashboard`,
        idempotency_key: idempKey,
      });

      setMsg({
        type: "ok",
        text: `Stock updated for '${activeItem.name}': ${res.previous_quantity} → ${res.new_quantity}.`,
      });

      setActiveItem(null);
      setMvNote("");

      await loadData();
    } catch (err) {
      setMsg({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Movement rejected.",
      });
    }
  };

  const totalItems = items.length;

  const lowStockCount = items.filter(
    (item) => item.is_low_stock
  ).length;

  const totalQuantity = items.reduce(
    (total, item) => total + Number(item.quantity_on_hand || 0),
    0
  );

  const totalStockValue = items.reduce(
    (total, item) =>
      total +
      Number(item.quantity_on_hand || 0) *
        Number(item.buying_price || 0),
    0
  );

  const totalUsedUnits = movements
    .filter((m) => m.movement_type === "consumption")
    .reduce((sum, m) => sum + Number(m.quantity || 0), 0);

  return (
    <div className="inventory-page">

      {user.role === "owner" && workshops.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Building2 size={17} className="text-blue-600" /> Select Branch to View Inventory &amp; Usage
              </h3>
              <p className="text-xs text-slate-500">
                Click any branch below to inspect its stock levels, low-stock items, and consumed parts.
              </p>
            </div>
            <span className="rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-blue-700">
              Used in Branch: {totalUsedUnits} units
            </span>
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

      {/* Page Notification */}
      {msg && (
        <div
          className={`inventory-message ${
            msg.type === "ok" ? "success" : "error"
          }`}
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

      {/* Inventory Overview Cards */}
      <div className="inventory-stats-grid">

        <div className="inventory-stat-card">
          <div className="inventory-stat-top">
            <div className="inventory-stat-icon blue">
              <Package size={20} />
            </div>
            <span className="inventory-stat-label">CATALOG</span>
          </div>

          <div className="inventory-stat-value">{totalItems}</div>

          <p className="inventory-stat-description">
            Total inventory items
          </p>
        </div>

        <div className="inventory-stat-card">
          <div className="inventory-stat-top">
            <div className="inventory-stat-icon violet">
              <Boxes size={20} />
            </div>
            <span className="inventory-stat-label">STOCK</span>
          </div>

          <div className="inventory-stat-value">
            {totalQuantity.toLocaleString()}
          </div>

          <p className="inventory-stat-description">
            Total units available
          </p>
        </div>

        <div className="inventory-stat-card">
          <div className="inventory-stat-top">
            <div className="inventory-stat-icon amber">
              <AlertTriangle size={20} />
            </div>
            <span className="inventory-stat-label">ATTENTION</span>
          </div>

          <div className="inventory-stat-value">{lowStockCount}</div>

          <p className="inventory-stat-description">
            Low-stock items in current view
          </p>
        </div>

        <div className="inventory-stat-card">
          <div className="inventory-stat-top">
            <div className="inventory-stat-icon emerald">
              <Warehouse size={20} />
            </div>
            <span className="inventory-stat-label">VALUATION</span>
          </div>

          <div className="inventory-stat-value inventory-money">
            PKR {totalStockValue.toLocaleString()}
          </div>

          <p className="inventory-stat-description">
            Estimated stock purchase value
          </p>
        </div>

      </div>

      {/* Inventory Catalog */}
      <section className="inventory-card">

        <div className="inventory-card-header">
          <div className="inventory-heading">
            <div className="inventory-heading-icon">
              <Package size={19} />
            </div>

            <div>
              <h2>Inventory Catalog</h2>
              <p>
                Manage spare parts, stock levels and branch inventory.
              </p>
            </div>
          </div>

          <div className="inventory-header-actions">

            <label className="inventory-filter">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
              />
              <span>Low Stock Only</span>
            </label>

            {user.role === "manager" && (
              <button
                type="button"
                onClick={() => {
                  setShowAdd(!showAdd);
                  setActiveItem(null);
                }}
                className="inventory-primary-btn"
              >
                <Plus size={16} />
                Add Spare Part
              </button>
            )}

          </div>
        </div>

        {/* Add Inventory Form */}
        {showAdd && (
          <form onSubmit={handleAddItem} className="inventory-form-panel">

            <div className="inventory-form-heading">
              <div>
                <h3>Add New Spare Part</h3>
                <p>Enter item details to add it to branch inventory.</p>
              </div>

              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="inventory-close-btn"
              >
                <X size={18} />
              </button>
            </div>

            <div className="inventory-form-grid">

              <div className="inventory-field">
                <label>Workshop / Branch</label>
                <select
                  required
                  value={branchId}
                  onChange={(e) => setBranchId(Number(e.target.value))}
                >
                  <option value="">Select Branch</option>

                  {workshops.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="inventory-field">
                <label>Part Name</label>
                <input
                  required
                  placeholder="e.g. Brake Pads"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="inventory-field">
                <label>SKU</label>
                <input
                  placeholder="Optional product code"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                />
              </div>

              <div className="inventory-field">
                <label>Category</label>
                <input
                  placeholder="e.g. Spare Parts"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                />
              </div>

              <div className="inventory-field">
                <label>Opening Quantity</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                />
              </div>

              <div className="inventory-field">
                <label>Reorder Threshold</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                />
              </div>

              <div className="inventory-field">
                <label>Buying Price (PKR)</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={buyPrice}
                  onChange={(e) => setBuyPrice(e.target.value)}
                />
              </div>

              <div className="inventory-field">
                <label>Selling Price (PKR)</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={sellPrice}
                  onChange={(e) => setSellPrice(e.target.value)}
                />
              </div>

            </div>

            <div className="inventory-form-actions">
              <button type="submit" className="inventory-primary-btn">
                <Plus size={15} />
                Save Spare Part
              </button>

              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="inventory-secondary-btn"
              >
                Cancel
              </button>
            </div>

          </form>
        )}

        {/* Stock Movement Form */}
        {activeItem && (
          <form onSubmit={handleMovement} className="inventory-movement-panel">

            <div className="inventory-movement-heading">
              <div>
                <h3>Update Stock</h3>
                <p>
                  {activeItem.name} · Current quantity:{" "}
                  <strong>{activeItem.quantity_on_hand}</strong>
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActiveItem(null)}
                className="inventory-close-btn"
              >
                <X size={18} />
              </button>
            </div>

            <div className="inventory-movement-grid">

              <div className="inventory-field">
                <label>Movement Type</label>

                <select
                  value={mvType}
                  onChange={(e) =>
                    setMvType(
                      e.target.value as
                        | "consumption"
                        | "return"
                        | "adjustment"
                    )
                  }
                >
                  <option value="consumption">Consume Stock (-)</option>
                  <option value="return">Return Stock (+)</option>

                  {(user.role === "owner" || user.role === "manager") && (
                    <option value="adjustment">Manual Adjustment</option>
                  )}
                </select>
              </div>

              <div className="inventory-field">
                <label>Quantity</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={mvQty}
                  onChange={(e) => setMvQty(e.target.value)}
                />
              </div>

              <div className="inventory-field inventory-note-field">
                <label>Reason / Job Reference</label>
                <input
                  required={mvType === "adjustment"}
                  placeholder="Enter reason or job reference"
                  value={mvNote}
                  onChange={(e) => setMvNote(e.target.value)}
                />
              </div>

            </div>

            <div className="inventory-form-actions">
              <button type="submit" className="inventory-primary-btn">
                <RefreshCw size={15} />
                Apply Transaction
              </button>

              <button
                type="button"
                onClick={() => setActiveItem(null)}
                className="inventory-secondary-btn"
              >
                Cancel
              </button>
            </div>

          </form>
        )}

        {/* Inventory Table */}
        <div className="inventory-table-container">

          <table className="inventory-table">
            <thead>
              <tr>
                {[
                  "Part / SKU",
                  "Branch",
                  "Available Stock",
                  "Threshold",
                  "Buy / Sell (PKR)",
                  "Stock Status",
                  "Action",
                ].map((heading) => (
                  <th key={heading}>{heading}</th>
                ))}
              </tr>
            </thead>

            <tbody>

              {items.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <div className="inventory-empty-state">
                      <div className="inventory-empty-icon">
                        <Package size={26} />
                      </div>

                      <h3>No Inventory Items Found</h3>

                      <p>
                        {lowStockOnly
                          ? "There are no low-stock items in this view."
                          : "Add your first spare part to start managing inventory."}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                items.map((it) => (
                  <tr key={it.id}>

                    <td>
                      <div className="inventory-product-cell">
                        <div className="inventory-product-icon">
                          <Package size={17} />
                        </div>

                        <div>
                          <strong>{it.name}</strong>
                          <span>
                            {it.sku || "No SKU"} · {it.category || "General"}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td>
                      <span className="inventory-branch-name">
                        {workshops.find(
                          (w) => w.id === it.workshop_id
                        )?.name || `Branch #${it.workshop_id}`}
                      </span>
                    </td>

                    <td>
                      <strong className="inventory-quantity">
                        {it.quantity_on_hand}{" "}
                        <small>{it.unit_of_measure}</small>
                      </strong>
                    </td>

                    <td>
                      <span className="inventory-threshold">
                        {it.reorder_threshold}
                      </span>
                    </td>

                    <td>
                      <div className="inventory-prices">
                        <span>
                          {Number(it.buying_price).toLocaleString()}
                        </span>
                        <strong>
                          {Number(it.selling_price).toLocaleString()}
                        </strong>
                      </div>
                    </td>

                    <td>
                      {it.is_low_stock ? (
                        <span className="inventory-status low">
                          <AlertTriangle size={13} />
                          Low Stock
                        </span>
                      ) : (
                        <span className="inventory-status healthy">
                          <span className="inventory-status-dot" />
                          In Stock
                        </span>
                      )}
                    </td>

                    <td>
                      {user.role === "manager" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveItem(it);
                          setShowAdd(false);
                          setMvType("consumption");
                          setMvQty("1");
                          setMvNote("");
                        }}
                        className="inventory-action-btn"
                      >
                        Update Stock
                      </button>
                      ) : (
                        <span className="text-xs font-semibold text-slate-400">
                          Read-only
                        </span>
                      )}
                    </td>

                  </tr>
                ))
              )}

            </tbody>
          </table>

        </div>

        <div className="inventory-table-footer">
          <span>
            Showing <strong>{items.length}</strong> inventory items
          </span>
          <span>Branch-scoped inventory</span>
        </div>

      </section>

      {/* Stock Movement Audit Ledger */}
      <section className="inventory-card">

        <div className="inventory-card-header">
          <div className="inventory-heading">
            <div className="inventory-heading-icon history">
              <History size={19} />
            </div>

            <div>
              <h2>Stock Movement History</h2>
              <p>
                Track stock consumption, returns and inventory adjustments.
              </p>
            </div>
          </div>

          <div className="inventory-ledger-count">
            {movements.length} Transactions
          </div>
        </div>

        <div className="inventory-table-container">

          <table className="inventory-table ledger-table">
            <thead>
              <tr>
                {[
                  "Part Name",
                  "Movement Type",
                  "Quantity Change",
                  "Performed By",
                  "Reference / Note",
                ].map((heading) => (
                  <th key={heading}>{heading}</th>
                ))}
              </tr>
            </thead>

            <tbody>

              {movements.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <div className="inventory-empty-state">
                      <div className="inventory-empty-icon">
                        <History size={26} />
                      </div>

                      <h3>No Stock Movements Yet</h3>

                      <p>
                        Stock transactions will appear here when inventory is updated.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                movements.map((m) => (
                  <tr key={m.id}>

                    <td>
                      <div className="inventory-product-cell">
                        <div className="inventory-product-icon">
                          <Package size={16} />
                        </div>

                        <strong>
                          {m.item_name || `Item #${m.item_id}`}
                        </strong>
                      </div>
                    </td>

                    <td>
                      <span
                        className={`inventory-movement-type ${
                          m.movement_type === "consumption"
                            ? "consumption"
                            : m.movement_type === "return"
                              ? "return"
                              : "adjustment"
                        }`}
                      >
                        {m.movement_type === "consumption" ? (
                          <ArrowDownCircle size={14} />
                        ) : (
                          <ArrowUpCircle size={14} />
                        )}

                        {m.movement_type.replace(/_/g, " ")}
                      </span>
                    </td>

                    <td>
                      <div className="inventory-change">
                        <strong>
                          {m.previous_quantity} → {m.new_quantity}
                        </strong>
                        <span>{m.quantity} units</span>
                      </div>
                    </td>

                    <td>
                      <span className="inventory-actor">
                        {m.performer_name || `User #${m.performed_by}`}
                      </span>
                    </td>

                    <td>
                      <span className="inventory-reference">
                        {m.reference_note || "—"}
                      </span>
                    </td>

                  </tr>
                ))
              )}

            </tbody>
          </table>

        </div>

      </section>

    </div>
  );
}

export default function InventoryPage() {
  return (
    <DashboardShell
      title="Inventory & Stock Control"
      subtitle="Branch-isolated spare parts catalog, low-stock alerts & stock ledger"
    >
      {({ user, workshops, selectedWorkshopId }) => (
        <InventoryContent
          user={user}
          workshops={workshops}
          selectedWorkshopId={selectedWorkshopId}
        />
      )}
    </DashboardShell>
  );
}