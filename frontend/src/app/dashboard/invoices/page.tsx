"use client";

import { useEffect, useState } from "react";
import { Receipt, Lock, Printer, Eye, X, FilePlus2 } from "lucide-react";
import "./invoice.css";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { createInvoiceAdjustment, fetchInvoices, finalizeInvoice } from "@/lib/api";
import type { Invoice, User } from "@/types";

function InvoicesContent({ user, selectedWorkshopId }: { user: User; selectedWorkshopId?: number }) {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [adjType, setAdjType] = useState<"credit_note" | "surcharge">("credit_note");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjReason, setAdjReason] = useState("");

  const loadInvoices = async () => {
    try {
      const list = await fetchInvoices(selectedWorkshopId);
      setInvoices(list);
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Failed to load invoices." });
    }
  };

  useEffect(() => {
    loadInvoices();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorkshopId]);

  const handleFinalize = async (invId: number) => {
    setMsg(null);
    try {
      const fin = await finalizeInvoice(invId);
      setMsg({
        type: "ok",
        text: `Invoice ${fin.invoice_number} finalized & locked! Notification queued for customer.`,
      });
      loadInvoices();
      if (selectedInvoice?.id === invId) setSelectedInvoice(fin);
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Finalization failed." });
    }
  };

  return (
  <div className="invoices-page space-y-6">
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

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-6">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Receipt size={18} className="text-blue-600" /> Invoices &amp; Job-Clearance Billing
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Finalized invoices are immutable and linked to customer, vehicle, branch, and approved tasks.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left">
            <thead className="bg-slate-50">
              <tr>
                {["Invoice #", "Customer & Vehicle", "Branch", "Subtotal", "Tax", "Total Due", "Status", "Actions"].map(
                  (h) => (
                    <th key={h} className="px-5 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-xs text-slate-400">
                    No invoices found.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 text-xs font-bold text-slate-900">{inv.invoice_number}</td>
                    <td className="px-5 py-3.5">
                      <p className="text-xs font-bold text-slate-900">{inv.customer_name || `Customer #${inv.customer_id}`}</p>
                      <p className="text-[11px] text-slate-500">{inv.vehicle_label || `Job #${inv.job_id}`}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{inv.workshop_name || `Branch #${inv.workshop_id}`}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-700">PKR {Number(inv.subtotal).toLocaleString()}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">PKR {Number(inv.tax_amount).toLocaleString()}</td>
                    <td className="px-5 py-3.5 text-xs font-extrabold text-slate-900">
                      PKR {Number(inv.total_amount).toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                          inv.status === "finalized"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {inv.status === "finalized" && <Lock size={11} />}
                        {inv.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex gap-2">
                        <button
                          onClick={() => setSelectedInvoice(inv)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                        >
                          <Eye size={13} /> View / Print
                        </button>
                        {(user.role === "owner" || user.role === "manager") && inv.status === "draft" && (
                          <button
                            onClick={() => handleFinalize(inv.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-blue-700"
                          >
                            <Lock size={13} /> Finalize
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

      {/* Printable Invoice Receipt Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-7 shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-blue-600">
                  AutoCare AI Digital Invoice
                </p>
                <h2 className="mt-1 text-xl font-extrabold text-slate-900">{selectedInvoice.invoice_number}</h2>
                <p className="text-xs text-slate-500">
                  Branch: {selectedInvoice.workshop_name} · Status:{" "}
                  <strong className="uppercase">{selectedInvoice.status}</strong>
                </p>
              </div>
              <div className="flex gap-2 print:hidden">
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700"
                >
                  <Printer size={15} /> Print / Save PDF
                </button>
                <button
                  onClick={() => setSelectedInvoice(null)}
                  className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="my-4 grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400">Billed To</p>
                <p className="mt-0.5 font-bold text-slate-900">{selectedInvoice.customer_name}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400">Vehicle &amp; Service Job</p>
                <p className="mt-0.5 font-bold text-slate-900">
                  {selectedInvoice.vehicle_label || `Job #${selectedInvoice.job_id}`}
                </p>
              </div>
            </div>

            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="py-2">Description</th>
                  <th className="py-2">Type</th>
                  <th className="py-2 text-right">Qty</th>
                  <th className="py-2 text-right">Unit Price</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedInvoice.lines.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 font-semibold text-slate-800">{l.description}</td>
                    <td className="py-2.5 capitalize text-slate-500">{l.line_type}</td>
                    <td className="py-2.5 text-right">{Number(l.quantity)}</td>
                    <td className="py-2.5 text-right">PKR {Number(l.unit_price).toLocaleString()}</td>
                    <td className="py-2.5 text-right font-bold">PKR {Number(l.total_price).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-5 space-y-1.5 border-t border-slate-200 pt-4 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>PKR {Number(selectedInvoice.subtotal).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Discount</span>
                <span>- PKR {Number(selectedInvoice.discount_amount).toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Tax ({Number(selectedInvoice.tax_rate)}%)</span>
                <span>PKR {Number(selectedInvoice.tax_amount).toLocaleString()}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
                <span>Total Amount Due</span>
                <span>PKR {Number(selectedInvoice.total_amount).toLocaleString()}</span>
              </div>
            </div>

            {/* Traceable Adjustments / Credit Notes */}
            {selectedInvoice.adjustments && selectedInvoice.adjustments.length > 0 && (
              <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs">
                <p className="font-bold text-amber-900">Linked Traceable Adjustments / Credit Notes</p>
                <div className="mt-2 space-y-1.5">
                  {selectedInvoice.adjustments.map((a) => (
                    <div key={a.id} className="flex justify-between text-amber-800">
                      <span>
                        <strong className="uppercase">{a.adjustment_type.replace("_", " ")}:</strong> {a.reason}
                      </span>
                      <span className="font-bold">
                        {a.adjustment_type === "credit_note" ? "-" : "+"} PKR {Number(a.amount).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(user.role === "owner" || user.role === "manager") &&
              (selectedInvoice.status === "finalized" || selectedInvoice.status === "adjusted") && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const updated = await createInvoiceAdjustment(selectedInvoice.id, {
                        adjustment_type: adjType,
                        amount: Number(adjAmount),
                        reason: adjReason,
                      });
                      setSelectedInvoice(updated);
                      setAdjAmount("");
                      setAdjReason("");
                      setMsg({ type: "ok", text: `Traceable adjustment recorded for ${updated.invoice_number}.` });
                      loadInvoices();
                    } catch (err) {
                      setMsg({ type: "err", text: err instanceof Error ? err.message : "Adjustment failed." });
                    }
                  }}
                  className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 print:hidden"
                >
                  <p className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <FilePlus2 size={14} className="text-blue-600" /> Issue Traceable Credit Note / Adjustment
                  </p>
                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <select
                      value={adjType}
                      onChange={(e) => setAdjType(e.target.value as "credit_note" | "surcharge")}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                    >
                      <option value="credit_note">Credit Note (-)</option>
                      <option value="surcharge">Surcharge (+)</option>
                    </select>
                    <input
                      required
                      type="number"
                      min={1}
                      placeholder="Amount (PKR)"
                      value={adjAmount}
                      onChange={(e) => setAdjAmount(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      required
                      minLength={3}
                      placeholder="Adjustment Reason"
                      value={adjReason}
                      onChange={(e) => setAdjReason(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    className="mt-2.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    Record Adjustment
                  </button>
                </form>
              )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function InvoicesPage() {
  return (
    <DashboardShell
      title="Billing & Digital Invoices"
      subtitle="Clearance-gated draft generation, immutable finalization & PDF receipt"
    >
      {({ user, selectedWorkshopId }) => (
        <InvoicesContent user={user} selectedWorkshopId={selectedWorkshopId} />
      )}
    </DashboardShell>
  );
}
