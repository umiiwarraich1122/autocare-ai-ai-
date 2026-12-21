"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Mic,
  Wrench,
  CheckCircle2,
  ShieldCheck,
  ArrowUpRight,
  Clock3,
} from "lucide-react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import VoiceTaskControl from "@/components/dashboard/VoiceTaskControl";
import "./voice.css";

import { fetchServiceJobs, updateJobTask } from "@/lib/api";
import type { ServiceJob, User } from "@/types";

function VoiceTrackingContent({
  user,
  selectedWorkshopId,
}: {
  user: User;
  selectedWorkshopId?: number;
}) {
  const isMechanicOrStaff = user.role === "employee" || user.role === "staff";
  const [jobs, setJobs] = useState<ServiceJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadJobs = async () => {
    try {
      const list = await fetchServiceJobs(selectedWorkshopId);
      setJobs(list);
    } catch (err) {
      setMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to load assigned jobs.",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isMechanicOrStaff) return;
    loadJobs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorkshopId, isMechanicOrStaff]);

  if (!isMechanicOrStaff) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
        <ShieldCheck size={24} className="mx-auto text-amber-600" />
        <h3 className="mt-2 text-sm font-bold text-slate-900">
          Mechanic Workspace Feature
        </h3>
        <p className="mt-1 text-xs text-slate-600">
          Voice-enabled task progress updates are restricted to assigned Mechanics and Workshop Staff.
        </p>
      </div>
    );
  }

  const assignedTasks = jobs.flatMap((job) =>
    job.tasks.map((task) => ({ job, task }))
  );

  return (
    <div className="voice-page">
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

      {/* MAIN VOICE CONTROL PANEL */}
      <VoiceTaskControl
        jobs={jobs}
        onConfirmVoiceAction={async (taskId, nextStatus) => {
          setMsg(null);
          try {
            await updateJobTask(taskId, {
              status: nextStatus,
              completion_method: "voice",
            });
            setMsg({
              type: "ok",
              text: `Task #${taskId} updated to "${nextStatus.replace("_", " ")}" via confirmed voice command!`,
            });
            await loadJobs();
          } catch (err) {
            setMsg({
              type: "err",
              text: err instanceof Error ? err.message : "Failed to update task.",
            });
          }
        }}
      />

      {/* SUPPORTED VOICE COMMANDS GUIDE */}
      <div className="voice-guide-grid">
        <div className="voice-guide-card">
          <h4>1. Complete a Task</h4>
          <p>
            Say <strong>&ldquo;Oil change complete&rdquo;</strong> or{" "}
            <strong>&ldquo;Filter replacement done&rdquo;</strong> to mark an assigned task finished after confirmation.
          </p>
        </div>
        <div className="voice-guide-card">
          <h4>2. Start a Task</h4>
          <p>
            Say <strong>&ldquo;Start brake inspection&rdquo;</strong> or{" "}
            <strong>&ldquo;Working on alignment&rdquo;</strong> to move a pending task to in-progress.
          </p>
        </div>
        <div className="voice-guide-card">
          <h4>3. Workshop Noise Fallback</h4>
          <p>
            If audio is noisy or ambiguous, AutoCare AI never guesses silently — it shows candidate tasks for safe manual tap confirmation.
          </p>
        </div>
      </div>

      {/* ASSIGNED TASKS QUICK TABLE */}
      <section className="voice-tasks-card">
        <div className="voice-tasks-header">
          <div>
            <h3 className="flex items-center gap-2">
              <Wrench size={16} className="text-blue-600" />
              Your Assigned Job Tasks ({assignedTasks.length})
            </h3>
            <p>
              Manual fallback buttons remain available alongside voice commands at all times.
            </p>
          </div>
          <Link
            href="/dashboard/jobs"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Full Service Jobs <ArrowUpRight size={14} />
          </Link>
        </div>

        {loading ? (
          <p className="p-6 text-center text-xs text-slate-400">Loading assigned tasks...</p>
        ) : assignedTasks.length === 0 ? (
          <p className="p-6 text-center text-xs text-slate-400">
            No tasks assigned to your account right now.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {assignedTasks.map(({ job, task }) => {
              const canComplete =
                task.status !== "completed" &&
                task.status !== "cancelled" &&
                (!task.is_additional || task.customer_approved === true);

              return (
                <div
                  key={task.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold text-slate-900">
                        {task.description}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                        {task.status.replace("_", " ")}
                      </span>
                      {task.completion_method && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                          {task.completion_method === "voice" ? (
                            <Mic size={10} />
                          ) : (
                            <Clock3 size={10} />
                          )}
                          {task.completion_method}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Job #{job.id} · {job.vehicle_label || `Vehicle #${job.vehicle_id}`}
                    </p>
                  </div>

                  {canComplete && (
                    <button
                      type="button"
                      onClick={async () => {
                        setMsg(null);
                        try {
                          await updateJobTask(task.id, {
                            status: "completed",
                            completion_method: "manual",
                          });
                          setMsg({
                            type: "ok",
                            text: `Task "${task.description}" marked completed (manual).`,
                          });
                          await loadJobs();
                        } catch (err) {
                          setMsg({
                            type: "err",
                            text: err instanceof Error ? err.message : "Failed to complete task.",
                          });
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 size={14} />
                      Mark Complete (Manual)
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default function VoiceTrackingPage() {
  return (
    <DashboardShell
      title="Voice-Enabled Service Tracking"
      subtitle="Speak task updates hands-free with constrained intent matching & confirmation"
    >
      {({ user, selectedWorkshopId }) => (
        <VoiceTrackingContent user={user} selectedWorkshopId={selectedWorkshopId} />
      )}
    </DashboardShell>
  );
}
