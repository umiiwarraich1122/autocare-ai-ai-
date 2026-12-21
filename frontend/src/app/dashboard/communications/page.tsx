"use client";

import { useEffect, useState } from "react";
import { MessageSquare, RefreshCw, ShieldCheck, Save } from "lucide-react";
import "./communication.css";
import DashboardShell from "@/components/dashboard/DashboardShell";
import {
  fetchAuditLogs,
  fetchOutboxMessages,
  fetchWhatsAppConfig,
  retryOutboxMessage,
  updateWhatsAppConfig,
} from "@/lib/api";
import type { AuditLogEntry, MessageOutboxItem, User, WhatsAppConfig, Workshop } from "@/types";

function CommunicationsContent({
  user,
  workshops,
  selectedWorkshopId,
}: {
  user: User;
  workshops: Workshop[];
  selectedWorkshopId?: number;
}) {
  const isOwner = user.role === "owner";
  const targetBranchId = selectedWorkshopId || workshops[0]?.id;
  const [config, setConfig] = useState<WhatsAppConfig | null>(null);
  const [outbox, setOutbox] = useState<MessageOutboxItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadAll = async () => {
    try {
      const [outList, auditList, cfg] = await Promise.all([
        fetchOutboxMessages(selectedWorkshopId),
        fetchAuditLogs(30),
        targetBranchId ? fetchWhatsAppConfig(targetBranchId) : Promise.resolve(null),
      ]);
      setOutbox(outList);
      setAuditLogs(auditList);
      if (cfg) setConfig(cfg);
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Failed to load communication logs." });
    }
  };

  useEffect(() => {
    if (!isOwner) return;
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorkshopId, targetBranchId, isOwner]);

  if (!isOwner) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
        <ShieldCheck size={24} className="mx-auto text-amber-600" />
        <h3 className="mt-2 text-sm font-bold text-slate-900">
          Workshop Owner Access Required
        </h3>
        <p className="mt-1 text-xs text-slate-600">
          WhatsApp Cloud API configuration and cross-branch audit logs are restricted to the Super Admin / Workshop Owner role.
        </p>
      </div>
    );
  }

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config || !targetBranchId) return;
    setMsg(null);
    try {
      const updated = await updateWhatsAppConfig({
        workshop_id: targetBranchId,
        provider: config.provider,
        is_enabled: config.is_enabled,
        phone_number_id: config.phone_number_id || undefined,
        business_account_id: config.business_account_id || undefined,
        template_namespace: config.template_namespace || undefined,
        fallback_to_portal: config.fallback_to_portal,
      });
      setConfig(updated);
      setMsg({
        type: "ok",
        text: updated.is_enabled
          ? "WhatsApp Cloud API configuration saved for this branch."
          : "In-portal notification fallback active for this branch.",
      });
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Failed to update config." });
    }
  };

  const handleRetry = async (id: number) => {
    await retryOutboxMessage(id);
    loadAll();
  };

  return (
  <div className="communication-page space-y-6">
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

      {/* WhatsApp Business Cloud API & Fallback Configuration */}
      {config && (
        <form onSubmit={handleSaveConfig} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <MessageSquare size={18} className="text-emerald-600" /> WhatsApp Service Configuration &amp; Portal Fallback
              </h3>
              <p className="text-xs text-slate-500">
                Branch #{config.workshop_id} ({workshops.find((w) => w.id === config.workshop_id)?.name}).
                When WhatsApp is disabled or pending Meta approval, notices automatically fall back to the portal.
              </p>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
            >
              <Save size={15} /> Save Configuration
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">WhatsApp Phone Number ID</label>
              <input
                placeholder="Meta Cloud Phone Number ID"
                value={config.phone_number_id || ""}
                onChange={(e) => setConfig({ ...config, phone_number_id: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Business Account ID</label>
              <input
                placeholder="WABA ID"
                value={config.business_account_id || ""}
                onChange={(e) => setConfig({ ...config, business_account_id: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">Template Namespace</label>
              <input
                placeholder="autocare_service_updates"
                value={config.template_namespace || ""}
                onChange={(e) => setConfig({ ...config, template_namespace: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-6 text-xs font-semibold text-slate-700">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={config.is_enabled}
                onChange={(e) => setConfig({ ...config, is_enabled: e.target.checked })}
              />
              Enable Meta WhatsApp Cloud API Delivery
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={config.fallback_to_portal}
                onChange={(e) => setConfig({ ...config, fallback_to_portal: e.target.checked })}
              />
              Automatic In-Portal Fallback (Canonical Status)
            </label>
          </div>
        </form>
      )}

      {/* Message Outbox */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-5">
          <h3 className="text-sm font-bold text-slate-900">Notification &amp; WhatsApp Outbox</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left">
            <thead className="bg-slate-50">
              <tr>
                {["Channel", "Type", "Summary", "Status", "Retries", "Action"].map((h) => (
                  <th key={h} className="px-5 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {outbox.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-xs text-slate-400">
                    No outbound messages queued yet. Confirm an appointment or finalize an invoice to test.
                  </td>
                </tr>
              ) : (
                outbox.map((m) => (
                  <tr key={m.id}>
                    <td className="px-5 py-3 text-xs font-bold uppercase text-slate-800">{m.channel}</td>
                    <td className="px-5 py-3 text-xs capitalize text-slate-600">{m.message_type}</td>
                    <td className="max-w-sm px-5 py-3 text-xs text-slate-600">{m.payload_summary}</td>
                    <td className="px-5 py-3">
                      <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                        {m.delivery_status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{m.retry_count}</td>
                    <td className="px-5 py-3">
                      <button
                        onClick={() => handleRetry(m.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <RefreshCw size={12} /> Retry
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Immutable Audit Trail */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldCheck size={16} className="text-blue-600" /> System Audit Log (Immutable)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left">
            <thead className="bg-slate-50">
              <tr>
                {["Action", "Actor", "Entity", "Changes"].map((h) => (
                  <th key={h} className="px-5 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-5 py-3 text-xs font-bold text-slate-900">{log.action}</td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    {log.actor_name} {log.actor_role ? `(${log.actor_role})` : ""}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-500">
                    {log.entity_type} {log.entity_id ? `#${log.entity_id}` : ""}
                  </td>
                  <td className="max-w-md truncate px-5 py-3 font-mono text-[11px] text-slate-500">
                    {log.new_values || log.old_values || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function CommunicationsPage() {
  return (
    <DashboardShell
      title="WhatsApp Service & Audit Logs"
      subtitle="Meta Cloud API configuration, portal fallback outbox & immutable audit trail"
    >
      {({ user, workshops, selectedWorkshopId }) => (
        <CommunicationsContent user={user} workshops={workshops} selectedWorkshopId={selectedWorkshopId} />
      )}
    </DashboardShell>
  );
}
