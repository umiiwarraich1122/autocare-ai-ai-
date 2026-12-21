"use client";

import { useRef, useState } from "react";
import {
  Mic,
  MicOff,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Volume2,
  Sparkles,
} from "lucide-react";

import type { JobTask, ServiceJob, VoiceCommandLogEntry } from "@/types";

interface VoiceTaskControlProps {
  jobs: ServiceJob[];
  onConfirmVoiceAction: (
    taskId: number,
    nextStatus: "in_progress" | "completed"
  ) => Promise<void>;
}

interface ParsedIntent {
  transcript: string;
  action: "completed" | "in_progress" | null;
  candidates: Array<{ job: ServiceJob; task: JobTask; score: number }>;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function parseMechanicIntent(transcript: string, jobs: ServiceJob[]): ParsedIntent {
  const clean = transcript.toLowerCase().trim();

  const isComplete = /\b(complete|completed|done|finish|finished|ready)\b/.test(clean);
  const isStart = /\b(start|started|begin|working|in progress)\b/.test(clean);
  const action: "completed" | "in_progress" | null = isComplete
    ? "completed"
    : isStart
    ? "in_progress"
    : null;

  const stopWords = new Set([
    "mark", "task", "the", "as", "is", "complete", "completed", "done",
    "finish", "finished", "start", "started", "begin", "working", "on", "job",
  ]);
  const tokens = clean
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));

  const candidates: Array<{ job: ServiceJob; task: JobTask; score: number }> = [];

  for (const job of jobs) {
    for (const task of job.tasks) {
      if (task.status === "completed" || task.status === "cancelled") continue;
      if (task.is_additional && task.customer_approved !== true) continue;

      const desc = task.description.toLowerCase();
      if (tokens.length === 0) continue;

      let hits = 0;
      for (const tok of tokens) {
        if (desc.includes(tok)) hits += 1;
      }
      if (hits > 0) {
        const score = Math.min(0.98, 0.55 + (hits / tokens.length) * 0.4);
        candidates.push({ job, task, score });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return { transcript, action, candidates };
}

export default function VoiceTaskControl({
  jobs,
  onConfirmVoiceAction,
}: VoiceTaskControlProps) {
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [pendingIntent, setPendingIntent] = useState<ParsedIntent | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [logs, setLogs] = useState<VoiceCommandLogEntry[]>([]);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  const actionableTasks = jobs.flatMap((job) =>
    job.tasks
      .filter(
        (t) =>
          t.status !== "completed" &&
          t.status !== "cancelled" &&
          (!t.is_additional || t.customer_approved === true)
      )
      .map((task) => ({ job, task }))
  );

  const appendLog = (entry: Omit<VoiceCommandLogEntry, "id" | "timestamp">) => {
    setLogs((prev) => [
      {
        ...entry,
        id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString(),
      },
      ...prev.slice(0, 5),
    ]);
  };

  const evaluateTranscript = (transcript: string) => {
    const parsed = parseMechanicIntent(transcript, jobs);
    setPendingIntent(parsed);
    if (!parsed.action || parsed.candidates.length === 0) {
      appendLog({
        transcript,
        confidence: 0.35,
        outcome: "unsupported",
      });
    }
  };

  const startVoiceCapture = () => {
    setMicError(null);
    setPendingIntent(null);

    const w = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;

    if (!SpeechRec) {
      setMicError(
        "Browser speech recognition is unavailable on this browser. Use a sample voice command below or tap Complete Task manually."
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = "en-US";
      rec.interimResults = false;
      rec.maxAlternatives = 1;

      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || "";
        setListening(false);
        if (transcript) {
          evaluateTranscript(transcript);
        }
      };

      rec.onerror = (event) => {
        setListening(false);
        if (event.error === "not-allowed") {
          setMicError(
            "Microphone permission denied. Please allow mic access in browser settings or use the manual task buttons below."
          );
        } else {
          setMicError(
            `Voice capture error (${event.error}). Manual task buttons remain active.`
          );
        }
      };

      rec.onend = () => {
        setListening(false);
      };

      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setMicError("Could not start microphone capture. Manual controls remain available.");
    }
  };

  const stopVoiceCapture = () => {
    recognitionRef.current?.stop();
    setListening(false);
  };

  const handleConfirm = async (
    task: JobTask,
    action: "completed" | "in_progress",
    confidence: number,
    transcript: string
  ) => {
    setSubmitting(true);
    try {
      await onConfirmVoiceAction(task.id, action);
      appendLog({
        transcript,
        matched_task_id: task.id,
        matched_task_title: task.description,
        confidence,
        outcome: "confirmed",
      });
      setPendingIntent(null);
    } finally {
      setSubmitting(false);
    }
  };

  const sampleTask = actionableTasks[0]?.task;

  return (
    <section className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-white via-blue-50/30 to-indigo-50/30 p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
            <Volume2 size={20} />
          </div>
          <div>
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              Voice-Enabled Task Progress Control
              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                Constrained Intent + Confirmation
              </span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Press and speak e.g.{" "}
              <em>&ldquo;{sampleTask ? `${sampleTask.description.split(" ").slice(0, 3).join(" ")} complete` : "Oil change complete"}&rdquo;</em>.
              Every recognized command requires your explicit confirmation before updating the job card.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={listening ? stopVoiceCapture : startVoiceCapture}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-sm transition ${
              listening
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-blue-600 hover:bg-blue-700"
            }`}
          >
            {listening ? <MicOff size={15} /> : <Mic size={15} />}
            {listening ? "Listening... Tap to Stop" : "Press to Speak Command"}
          </button>

          {sampleTask && (
            <button
              type="button"
              onClick={() =>
                evaluateTranscript(`${sampleTask.description} complete`)
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Sparkles size={14} className="text-blue-600" />
              Test Voice Command
            </button>
          )}
        </div>
      </div>

      {/* Microphone Error / Fallback Notice */}
      {micError && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span>{micError}</span>
        </div>
      )}

      {/* Mandatory Human Confirmation Prompt */}
      {pendingIntent && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Recognized Transcript
          </p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            &ldquo;{pendingIntent.transcript}&rdquo;
          </p>

          {pendingIntent.action && pendingIntent.candidates.length === 1 ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
              <div className="text-xs text-emerald-950">
                <p className="font-bold">
                  Mark &ldquo;{pendingIntent.candidates[0].task.description}&rdquo; (Job #
                  {pendingIntent.candidates[0].job.id}) as{" "}
                  <span className="uppercase">
                    {pendingIntent.action.replace("_", " ")}
                  </span>
                  ?
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-700">
                  Intent confidence: {Math.round(pendingIntent.candidates[0].score * 100)}% ·
                  Method will be logged as <code>voice</code>
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    handleConfirm(
                      pendingIntent.candidates[0].task,
                      pendingIntent.action!,
                      pendingIntent.candidates[0].score,
                      pendingIntent.transcript
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 size={14} />
                  {submitting ? "Updating..." : "Confirm Update"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    appendLog({
                      transcript: pendingIntent.transcript,
                      matched_task_id: pendingIntent.candidates[0].task.id,
                      matched_task_title: pendingIntent.candidates[0].task.description,
                      confidence: pendingIntent.candidates[0].score,
                      outcome: "cancelled",
                    });
                    setPendingIntent(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  <XCircle size={14} />
                  Cancel
                </button>
              </div>
            </div>
          ) : pendingIntent.action && pendingIntent.candidates.length > 1 ? (
            <div className="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
              <p className="text-xs font-bold text-amber-900">
                Ambiguous match ({pendingIntent.candidates.length} tasks matched) — choose the exact task below:
              </p>
              <div className="flex flex-wrap gap-2">
                {pendingIntent.candidates.map((c) => (
                  <button
                    key={c.task.id}
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      handleConfirm(
                        c.task,
                        pendingIntent.action!,
                        c.score,
                        pendingIntent.transcript
                      )
                    }
                    className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-amber-100"
                  >
                    Job #{c.job.id}: {c.task.description} ({Math.round(c.score * 100)}%)
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    appendLog({
                      transcript: pendingIntent.transcript,
                      confidence: 0.5,
                      outcome: "ambiguous_fallback",
                    });
                    setPendingIntent(null);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-500"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-800">
              <span>
                No authorized assigned task matched that command. Please retry with a task keyword + &ldquo;complete&rdquo; / &ldquo;start&rdquo;, or use manual buttons below.
              </span>
              <button
                type="button"
                onClick={() => setPendingIntent(null)}
                className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700"
              >
                Close
              </button>
            </div>
          )}
        </div>
      )}

      {/* Session Command Audit Log */}
      {logs.length > 0 && (
        <div className="mt-3 border-t border-slate-200/70 pt-3">
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Recent Voice Command Log (Audio Not Retained)
          </p>
          <div className="flex flex-wrap gap-2">
            {logs.map((l) => (
              <span
                key={l.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600"
              >
                <strong className="text-slate-800">{l.timestamp}</strong>
                <span>&ldquo;{l.transcript}&rdquo;</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    l.outcome === "confirmed"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {l.outcome}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
