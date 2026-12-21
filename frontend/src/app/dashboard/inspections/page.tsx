"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Camera,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ScanEye,
  Printer,
  Upload,
  ShieldAlert,
  Sparkles,
  Plus,
  Layers,
  Info,
  FileCheck2,
} from "lucide-react";

import DashboardShell from "@/components/dashboard/DashboardShell";
import "./inspections.css";

import { fetchServiceJobs } from "@/lib/api";
import {
  INSPECTION_ANGLES,
  generateDemoYoloDetections,
  loadInspectionRecord,
  recomputeComparisons,
  saveInspectionRecord,
} from "@/lib/inspections";

import type {
  DamageClass,
  InspectionAngle,
  InspectionPhase,
  ServiceJob,
  User,
  VehicleInspectionRecord,
} from "@/types";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

function InspectionsContent({
  user,
  selectedWorkshopId,
}: {
  user: User;
  selectedWorkshopId?: number;
}) {
  const canEdit =
    user.role === "manager" ||
    user.role === "staff" ||
    user.role === "employee";
  const [jobs, setJobs] = useState<ServiceJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [record, setRecord] = useState<VehicleInspectionRecord | null>(null);
  const [activeTab, setActiveTab] = useState<"gate_in" | "gate_out" | "compare">("gate_in");
  const [runningAiAngle, setRunningAiAngle] = useState<InspectionAngle | null>(null);
  const [manualAngle, setManualAngle] = useState<InspectionAngle | null>(null);
  const [manualClass, setManualClass] = useState<DamageClass>("scratch");
  const [manualNote, setManualNote] = useState("");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchServiceJobs(selectedWorkshopId)
      .then((list) => {
        if (!active) return;
        setJobs(list);
        if (list.length > 0) {
          const initialId = selectedJobId && list.some((j) => j.id === selectedJobId)
            ? selectedJobId
            : list[0].id;
          setSelectedJobId(initialId);
        } else {
          setSelectedJobId(null);
          setRecord(null);
        }
      })
      .catch((err) => {
        if (active) {
          setMsg({
            type: "err",
            text: err instanceof Error ? err.message : "Failed to load service jobs.",
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorkshopId]);

  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) || null,
    [jobs, selectedJobId]
  );

  useEffect(() => {
    if (!selectedJob) return;
    const loaded = loadInspectionRecord(
      selectedJob.id,
      selectedJob.vehicle_label || `Vehicle #${selectedJob.vehicle_id}`
    );
    setRecord(loaded);
  }, [selectedJob]);

  const persistUpdate = (next: VehicleInspectionRecord) => {
    const withComparisons: VehicleInspectionRecord = {
      ...next,
      comparisons: recomputeComparisons(next.gate_in, next.gate_out, next.comparisons),
      version: next.version + 1,
      updated_at: new Date().toISOString(),
    };
    setRecord(withComparisons);
    saveInspectionRecord(withComparisons);
  };

  const handlePhotoUpload = (phase: InspectionPhase, angle: InspectionAngle, file: File) => {
    if (!record) return;
    setMsg(null);

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setMsg({
        type: "err",
        text: "Unsupported image format. Please upload JPEG, PNG, or WEBP photos.",
      });
      return;
    }

    if (file.size > MAX_PHOTO_BYTES) {
      setMsg({
        type: "err",
        text: "Image exceeds 5 MB limit. Please capture or upload a compressed photo.",
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const phaseData = { ...record[phase] };
      phaseData[angle] = {
        angle,
        image_url: dataUrl,
        captured_at: new Date().toISOString(),
        captured_by: `${user.full_name} (${user.role})`,
        quality_flag: "ok",
        detections: [],
      };
      persistUpdate({
        ...record,
        [phase]: phaseData,
      });
      setMsg({
        type: "ok",
        text: `${phase === "gate_in" ? "Gate-In" : "Gate-Out"} ${angle.replace("_", " ")} photo saved. Run YOLOv8 detection or add manual notes.`,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleRunYolo = (phase: InspectionPhase, angle: InspectionAngle) => {
    if (!record) return;
    const photo = record[phase][angle];
    if (!photo) return;
    setRunningAiAngle(angle);
    setMsg(null);

    setTimeout(() => {
      const candidates = generateDemoYoloDetections(angle, phase);
      const phaseData = { ...record[phase] };
      phaseData[angle] = {
        ...photo,
        detections: [...photo.detections, ...candidates],
      };
      persistUpdate({
        ...record,
        ai_mode: "yolov8_assisted",
        [phase]: phaseData,
      });
      setRunningAiAngle(null);
      setMsg({
        type: "ok",
        text: `YOLOv8 candidate scan complete for ${angle.replace("_", " ")} (${candidates.length} candidate finding(s) awaiting human review).`,
      });
    }, 650);
  };

  const handleReviewDetection = (
    phase: InspectionPhase,
    angle: InspectionAngle,
    detId: string,
    status: "accepted" | "rejected"
  ) => {
    if (!record) return;
    const photo = record[phase][angle];
    if (!photo) return;

    const updatedDetections = photo.detections.map((d) =>
      d.id === detId
        ? {
            ...d,
            review_status: status,
            reviewer_note:
              status === "accepted"
                ? `Confirmed by ${user.full_name}`
                : `Marked false positive by ${user.full_name}`,
          }
        : d
    );

    const phaseData = { ...record[phase] };
    phaseData[angle] = { ...photo, detections: updatedDetections };
    persistUpdate({ ...record, [phase]: phaseData });
  };

  const handleAddManualFinding = (phase: InspectionPhase, angle: InspectionAngle) => {
    if (!record || !manualNote.trim()) return;
    const photo = record[phase][angle];
    if (!photo) return;

    const manualBox = {
      id: `manual-${Date.now()}`,
      damage_class: manualClass,
      label: manualNote.trim(),
      confidence: 1,
      x: 34,
      y: 42,
      w: 26,
      h: 18,
      source: "manual_inspector" as const,
      review_status: "accepted" as const,
      reviewer_note: `Manually documented by ${user.full_name}`,
    };

    const phaseData = { ...record[phase] };
    phaseData[angle] = {
      ...photo,
      detections: [...photo.detections, manualBox],
    };
    persistUpdate({ ...record, [phase]: phaseData });
    setManualNote("");
    setManualAngle(null);
    setMsg({ type: "ok", text: "Manual inspector finding recorded in version history." });
  };

  const handleManualFallbackToggle = () => {
    if (!record) return;
    const nextMode =
      record.ai_mode === "yolov8_assisted" ? "manual_fallback" : "yolov8_assisted";
    persistUpdate({ ...record, ai_mode: nextMode });
    setMsg({
      type: "ok",
      text:
        nextMode === "manual_fallback"
          ? "Switched to Manual Inspection Fallback Mode (AI inference bypassed cleanly)."
          : "Switched to YOLOv8-Assisted Inspection Mode.",
    });
  };

  const handleComparisonDecision = (
    angle: InspectionAngle,
    decision: "confirmed_pre_existing" | "confirmed_new_review" | "dismissed_lighting"
  ) => {
    if (!record) return;
    const updatedComparisons = record.comparisons.map((c) =>
      c.angle === angle
        ? {
            ...c,
            human_decision: decision,
            reviewer_name: user.full_name,
            reviewed_at: new Date().toISOString(),
          }
        : c
    );
    const next: VehicleInspectionRecord = {
      ...record,
      comparisons: updatedComparisons,
      version: record.version + 1,
      updated_at: new Date().toISOString(),
    };
    setRecord(next);
    saveInspectionRecord(next);
    setMsg({
      type: "ok",
      text: `Human comparison decision saved for ${angle.replace("_", " ")} view (Report v${next.version}).`,
    });
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        Loading vehicle inspection workspace...
      </div>
    );
  }

  if (jobs.length === 0 || !selectedJob || !record) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
        <Camera size={28} className="mx-auto text-slate-400" />
        <h3 className="mt-3 text-sm font-bold text-slate-900">No Service Jobs Available</h3>
        <p className="mt-1 text-xs text-slate-500">
          Open a checked-in service job first to capture Gate-In / Gate-Out photos and generate inspection reports.
        </p>
      </div>
    );
  }

  const gateInCount = Object.keys(record.gate_in).length;
  const gateOutCount = Object.keys(record.gate_out).length;
  const allDetections = [
    ...Object.values(record.gate_in).flatMap((p) => p?.detections || []),
    ...Object.values(record.gate_out).flatMap((p) => p?.detections || []),
  ];
  const confirmedCount = allDetections.filter((d) => d.review_status === "accepted").length;
  const pendingReviewCount =
    allDetections.filter((d) => d.review_status === "pending").length +
    record.comparisons.filter(
      (c) => (c.status === "possible_new_damage" || c.status === "inconclusive") && !c.human_decision
    ).length;

  const currentPhase: InspectionPhase = activeTab === "gate_out" ? "gate_out" : "gate_in";
  const missingAngles = INSPECTION_ANGLES.filter((a) => !record[currentPhase][a.key]);

  return (
    <div className="inspections-page">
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

      {/* TOP BAR / JOB SELECTOR */}
      <div className="insp-intro">
        <div className="insp-intro-left">
          <div className="insp-intro-icon">
            <ScanEye size={22} />
          </div>
          <div>
            <h2>
              {user.role === "customer"
                ? "Vehicle Inspection Report"
                : "Gate-In & Gate-Out AI Vehicle Inspection"}
            </h2>
            <p>
              4-angle photographic documentation, reviewable YOLOv8 damage candidates &amp; human-verified before/after comparison (Report v{record.version}).
            </p>
          </div>
        </div>

        <div className="insp-controls insp-print-hide">
          <select
            value={selectedJob.id}
            onChange={(e) => setSelectedJobId(Number(e.target.value))}
            className="insp-job-select"
            aria-label="Select service job for inspection"
          >
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                Job #{j.id} · {j.vehicle_label || `Vehicle #${j.vehicle_id}`} ({j.status.replace(/_/g, " ")})
              </option>
            ))}
          </select>

          {canEdit && (
            <button
              type="button"
              onClick={handleManualFallbackToggle}
              className="insp-btn insp-btn-amber"
            >
              <ShieldAlert size={14} />
              {record.ai_mode === "manual_fallback" ? "Manual Fallback Active" : "Switch to Manual Fallback"}
            </button>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            className="insp-btn insp-btn-secondary"
          >
            <Printer size={14} />
            Print / Save Report PDF
          </button>
        </div>
      </div>

      {/* KPI SUMMARY */}
      <div className="insp-stats-grid">
        <div className="insp-stat-card">
          <div className="insp-stat-top">
            <div className="insp-stat-icon blue"><Camera size={18} /></div>
            <span className="insp-stat-tag">Gate-In</span>
          </div>
          <div className="insp-stat-value">{gateInCount} / 4</div>
          <p className="insp-stat-sub">Standard entry angles captured</p>
        </div>

        <div className="insp-stat-card">
          <div className="insp-stat-top">
            <div className="insp-stat-icon emerald"><FileCheck2 size={18} /></div>
            <span className="insp-stat-tag">Gate-Out</span>
          </div>
          <div className="insp-stat-value">{gateOutCount} / 4</div>
          <p className="insp-stat-sub">Release condition angles captured</p>
        </div>

        <div className="insp-stat-card">
          <div className="insp-stat-top">
            <div className="insp-stat-icon indigo"><Sparkles size={18} /></div>
            <span className="insp-stat-tag">Findings</span>
          </div>
          <div className="insp-stat-value">{confirmedCount}</div>
          <p className="insp-stat-sub">Human-confirmed ({allDetections.length} total candidates)</p>
        </div>

        <div className="insp-stat-card">
          <div className="insp-stat-top">
            <div className="insp-stat-icon amber"><AlertTriangle size={18} /></div>
            <span className="insp-stat-tag">Review Queue</span>
          </div>
          <div className="insp-stat-value">{pendingReviewCount}</div>
          <p className="insp-stat-sub">Items awaiting human confirmation</p>
        </div>
      </div>

      {/* MAIN WORKSPACE CARD */}
      <section className="insp-card">
        <div className="insp-card-header">
          <div>
            <h3>
              <Layers size={17} className="text-blue-600" />
              Job #{selectedJob.id} — {selectedJob.vehicle_label || `Vehicle #${selectedJob.vehicle_id}`}
            </h3>
            <p>
              Customer: <strong>{selectedJob.customer_name || "Registered Owner"}</strong> · Branch:{" "}
              <strong>{selectedJob.workshop_name || `Branch #${selectedJob.workshop_id}`}</strong> · Mode:{" "}
              <strong>{record.ai_mode === "manual_fallback" ? "Manual Inspection (AI Fallback)" : "YOLOv8-Assisted"}</strong>
            </p>
          </div>

          <div className="insp-tabs insp-print-hide">
            <button
              type="button"
              onClick={() => setActiveTab("gate_in")}
              className={`insp-tab ${activeTab === "gate_in" ? "active" : ""}`}
            >
              <Camera size={14} /> Gate-In ({gateInCount}/4)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("gate_out")}
              className={`insp-tab ${activeTab === "gate_out" ? "active" : ""}`}
            >
              <Camera size={14} /> Gate-Out ({gateOutCount}/4)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("compare")}
              className={`insp-tab ${activeTab === "compare" ? "active" : ""}`}
            >
              <ScanEye size={14} /> Before / After Report
            </button>
          </div>
        </div>

        {/* RESPONSIBLE AI DISCLAIMER (Proposal Sec 1.2 & 6.5) */}
        <div className="insp-alert info">
          <Info size={16} className="mt-0.5 shrink-0" />
          <span>
            <strong>Responsible AI Policy:</strong> YOLOv8 confidence scores indicate candidate detection uncertainty — not proof of workshop liability. Uncertain or glare-affected comparisons are flagged for explicit human review.
          </span>
        </div>

        {/* MISSING ANGLE WARNING */}
        {activeTab !== "compare" && missingAngles.length > 0 && (
          <div className="insp-alert warning">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>
              <strong>Missing Standard Views ({missingAngles.length}):</strong>{" "}
              {missingAngles.map((m) => m.label).join(", ")} not yet captured for{" "}
              {currentPhase === "gate_in" ? "Gate-In" : "Gate-Out"}. Capture all 4 angles for complete before/after matching.
            </span>
          </div>
        )}

        {/* GATE-IN / GATE-OUT 4-ANGLE CAPTURE GRID */}
        {activeTab !== "compare" && (
          <div className="insp-angle-grid">
            {INSPECTION_ANGLES.map((angleDef) => {
              const photo = record[currentPhase][angleDef.key];
              return (
                <div key={angleDef.key} className="insp-angle-card">
                  <div className="insp-angle-header">
                    <div className="insp-angle-title">
                      <Camera size={15} className="text-blue-600" />
                      {angleDef.label}
                      {photo?.quality_flag && photo.quality_flag !== "ok" && (
                        <span className="insp-badge inconclusive">
                          {photo.quality_flag.replace("_", " ")}
                        </span>
                      )}
                    </div>

                    {canEdit && (
                      <div className="flex items-center gap-2 insp-print-hide">
                        <label className="insp-btn insp-btn-secondary !px-2.5 !py-1 !text-[11px]">
                          <Upload size={12} />
                          {photo ? "Retake / Replace" : "Upload Photo"}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handlePhotoUpload(currentPhase, angleDef.key, f);
                            }}
                          />
                        </label>

                        {photo && record.ai_mode === "yolov8_assisted" && (
                          <button
                            type="button"
                            disabled={runningAiAngle === angleDef.key}
                            onClick={() => handleRunYolo(currentPhase, angleDef.key)}
                            className="insp-btn insp-btn-primary !px-2.5 !py-1 !text-[11px]"
                          >
                            <Sparkles size={12} />
                            {runningAiAngle === angleDef.key ? "Scanning..." : "Run YOLOv8"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* PHOTO CANVAS WITH BOUNDING BOX OVERLAYS */}
                  <div className="insp-photo-stage">
                    {photo ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={photo.image_url} alt={`${angleDef.label} ${currentPhase}`} />
                        {photo.detections.map((box) => (
                          <div
                            key={box.id}
                            className={`insp-bbox ${box.damage_class} ${
                              box.review_status === "rejected" ? "rejected" : ""
                            }`}
                            style={{
                              left: `${box.x}%`,
                              top: `${box.y}%`,
                              width: `${box.w}%`,
                              height: `${box.h}%`,
                            }}
                          >
                            <span className="insp-bbox-label">
                              {box.damage_class.replace("_", " ")} ·{" "}
                              {box.source === "manual_inspector"
                                ? "Manual"
                                : `${Math.round(box.confidence * 100)}%`}
                            </span>
                          </div>
                        ))}
                      </>
                    ) : (
                      <div className="insp-empty-photo">
                        <Camera size={26} className="mx-auto text-slate-400" />
                        <p>No {angleDef.label} photo captured yet</p>
                        <span>{angleDef.guide}</span>
                      </div>
                    )}
                  </div>

                  {/* DETECTIONS & INSPECTOR REVIEW CONTROLS */}
                  <div className="insp-angle-body">
                    {photo ? (
                      <>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>Captured by {photo.captured_by}</span>
                          <span>{new Date(photo.captured_at).toLocaleString()}</span>
                        </div>

                        {photo.detections.length === 0 ? (
                          <p className="text-xs text-slate-400">
                            No damage candidates flagged on this angle.
                          </p>
                        ) : (
                          photo.detections.map((det) => (
                            <div
                              key={det.id}
                              className={`insp-detection-row ${det.review_status}`}
                            >
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5 font-bold text-slate-900">
                                  <span>{det.label}</span>
                                  <span
                                    className={`insp-badge ${
                                      det.source === "manual_inspector"
                                        ? "manual"
                                        : det.review_status === "accepted"
                                        ? "verified"
                                        : "inconclusive"
                                    }`}
                                  >
                                    {det.source === "manual_inspector"
                                      ? "Manual Finding"
                                      : `AI ${Math.round(det.confidence * 100)}% · ${det.review_status}`}
                                  </span>
                                </div>
                                {det.reviewer_note && (
                                  <p className="mt-1 text-[11px] text-slate-500">
                                    {det.reviewer_note}
                                  </p>
                                )}
                              </div>

                              {canEdit && det.source === "yolov8_candidate" && (
                                <div className="flex items-center gap-1.5 insp-print-hide">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleReviewDetection(currentPhase, angleDef.key, det.id, "accepted")
                                    }
                                    className="rounded-lg bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                                  >
                                    <CheckCircle2 size={11} className="inline mr-1" />
                                    Accept
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleReviewDetection(currentPhase, angleDef.key, det.id, "rejected")
                                    }
                                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-100"
                                  >
                                    <XCircle size={11} className="inline mr-1" />
                                    False Positive
                                  </button>
                                </div>
                              )}
                            </div>
                          ))
                        )}

                        {canEdit && (
                          <div className="mt-1 insp-print-hide">
                            {manualAngle === angleDef.key ? (
                              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                                <select
                                  value={manualClass}
                                  onChange={(e) => setManualClass(e.target.value as DamageClass)}
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold"
                                >
                                  <option value="scratch">Scratch</option>
                                  <option value="dent">Dent</option>
                                  <option value="paint_damage">Paint Damage</option>
                                </select>
                                <input
                                  value={manualNote}
                                  onChange={(e) => setManualNote(e.target.value)}
                                  placeholder="Describe observed condition..."
                                  className="min-w-[160px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px]"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleAddManualFinding(currentPhase, angleDef.key)}
                                  className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setManualAngle(null)}
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setManualAngle(angleDef.key)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-700"
                              >
                                <Plus size={13} /> Add Manual Inspector Observation
                              </button>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-xs text-slate-400">
                        Upload or capture this angle to record vehicle condition.
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* BEFORE vs AFTER COMPARISON REPORT */}
        {activeTab === "compare" && (
          <div className="insp-compare-grid">
            {record.comparisons.map((row) => {
              const angleMeta = INSPECTION_ANGLES.find((a) => a.key === row.angle)!;
              const inPhoto = record.gate_in[row.angle];
              const outPhoto = record.gate_out[row.angle];

              const badgeClass =
                row.status === "possible_new_damage"
                  ? "possible-new"
                  : row.status === "inconclusive"
                  ? "inconclusive"
                  : row.status === "matched_pre_existing"
                  ? "pre-existing"
                  : "verified";

              const badgeText =
                row.status === "possible_new_damage"
                  ? "Possible New Damage — Pending Review"
                  : row.status === "inconclusive"
                  ? "Inconclusive — Manual Check Needed"
                  : row.status === "matched_pre_existing"
                  ? "Pre-Existing (Matched Gate-In)"
                  : "Clean / No Findings";

              return (
                <div key={row.angle} className="insp-compare-card">
                  <div className="insp-angle-header">
                    <div className="insp-angle-title">
                      <ScanEye size={15} className="text-blue-600" />
                      {angleMeta.label} Comparison
                      <span className={`insp-badge ${badgeClass}`}>{badgeText}</span>
                    </div>

                    {row.human_decision && (
                      <span className="insp-badge verified">
                        Human Review: {row.human_decision.replace(/_/g, " ")}
                      </span>
                    )}
                  </div>

                  <div className="insp-compare-pair">
                    <div>
                      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Gate-In (Check-In Baseline)
                      </p>
                      <div className="insp-photo-stage rounded-xl border border-slate-200">
                        {inPhoto ? (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={inPhoto.image_url} alt={`${angleMeta.label} Gate-In`} />
                            {inPhoto.detections
                              .filter((d) => d.review_status !== "rejected")
                              .map((box) => (
                                <div
                                  key={box.id}
                                  className={`insp-bbox ${box.damage_class}`}
                                  style={{
                                    left: `${box.x}%`,
                                    top: `${box.y}%`,
                                    width: `${box.w}%`,
                                    height: `${box.h}%`,
                                  }}
                                >
                                  <span className="insp-bbox-label">{box.damage_class}</span>
                                </div>
                              ))}
                          </>
                        ) : (
                          <p className="text-xs text-slate-400">No Gate-In photo</p>
                        )}
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Gate-Out (Release Condition)
                      </p>
                      <div className="insp-photo-stage rounded-xl border border-slate-200">
                        {outPhoto ? (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={outPhoto.image_url} alt={`${angleMeta.label} Gate-Out`} />
                            {outPhoto.detections
                              .filter((d) => d.review_status !== "rejected")
                              .map((box) => (
                                <div
                                  key={box.id}
                                  className={`insp-bbox ${box.damage_class}`}
                                  style={{
                                    left: `${box.x}%`,
                                    top: `${box.y}%`,
                                    width: `${box.w}%`,
                                    height: `${box.h}%`,
                                  }}
                                >
                                  <span className="insp-bbox-label">{box.damage_class}</span>
                                </div>
                              ))}
                          </>
                        ) : (
                          <p className="text-xs text-slate-400">Awaiting Gate-Out photo</p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-4 py-3 text-xs">
                    <span className="text-slate-700">{row.summary}</span>

                    {canEdit && (
                      <div className="flex flex-wrap gap-2 insp-print-hide">
                        <button
                          type="button"
                          onClick={() => handleComparisonDecision(row.angle, "confirmed_pre_existing")}
                          className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100"
                        >
                          Confirm Pre-Existing
                        </button>
                        <button
                          type="button"
                          onClick={() => handleComparisonDecision(row.angle, "dismissed_lighting")}
                          className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                        >
                          Dismiss (Glare / Angle)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleComparisonDecision(row.angle, "confirmed_new_review")}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                        >
                          Flag for Manager Review
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default function InspectionsPage() {
  return (
    <DashboardShell
      title={(u) =>
        u.role === "customer"
          ? "Vehicle Inspection Reports"
          : u.role === "owner"
          ? "Cross-Branch Inspection Oversight"
          : "Gate-In & Gate-Out Inspections"
      }
      subtitle={(u) =>
        u.role === "customer"
          ? "Before-and-after vehicle photos, AI-highlighted findings & verified inspector notes"
          : "4-angle photo capture, YOLOv8 candidate review & before/after comparison"
      }
    >
      {({ user, selectedWorkshopId }) => (
        <InspectionsContent user={user} selectedWorkshopId={selectedWorkshopId} />
      )}
    </DashboardShell>
  );
}
