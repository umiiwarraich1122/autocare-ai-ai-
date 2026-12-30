import type {
  AIDetectionBox,
  DamageClass,
  InspectionAngle,
  InspectionComparisonRow,
  InspectionPhase,
  VehicleInspectionRecord,
} from "@/types";

export const INSPECTION_ANGLES: Array<{
  key: InspectionAngle;
  label: string;
  guide: string;
}> = [
  { key: "front", label: "Front View", guide: "Center bumper, headlights & hood from 2m" },
  { key: "rear", label: "Rear View", guide: "Capture trunk, rear bumper & tail lights evenly" },
  { key: "left_side", label: "Left Side", guide: "Full driver-side panels, doors & fenders" },
  { key: "right_side", label: "Right Side", guide: "Full passenger-side panels, doors & fenders" },
];

const STORAGE_PREFIX = "autocare_inspection_v1_job_";

function makeVehicleAnglePlaceholder(angleLabel: string, phaseLabel: string, vehicleHint: string, accent: string): string {
  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#f8fafc"/>
        <stop offset="100%" stop-color="#e2e8f0"/>
      </linearGradient>
    </defs>
    <rect width="640" height="400" fill="url(#bg)"/>
    <rect x="20" y="20" width="600" height="360" rx="16" fill="#ffffff" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="6 4"/>
    <g transform="translate(150, 125)">
      <path d="M40 95 L70 42 C80 28 100 22 125 22 L215 22 C240 22 258 30 272 46 L305 95 Z" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-width="4"/>
      <rect x="24" y="92" width="296" height="58" rx="16" fill="${accent}" fill-opacity="0.22" stroke="${accent}" stroke-width="4"/>
      <circle cx="92" cy="152" r="24" fill="#1e293b"/>
      <circle cx="92" cy="152" r="10" fill="#94a3b8"/>
      <circle cx="252" cy="152" r="24" fill="#1e293b"/>
      <circle cx="252" cy="152" r="10" fill="#94a3b8"/>
      <line x1="170" y1="26" x2="170" y2="92" stroke="${accent}" stroke-width="3" opacity="0.6"/>
    </g>
    <text x="40" y="56" font-family="Inter, Arial, sans-serif" font-size="14" font-weight="800" fill="#0f172a">${phaseLabel} · ${angleLabel}</text>
    <text x="40" y="76" font-family="Inter, Arial, sans-serif" font-size="12" font-weight="600" fill="#64748b">${vehicleHint}</text>
    <text x="40" y="362" font-family="Inter, Arial, sans-serif" font-size="11" font-weight="700" fill="#94a3b8">Standardized Evidence Frame · AutoCare AI Inspection Prototype</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function buildSeededRecord(jobId: number, vehicleLabel: string): VehicleInspectionRecord {
  const now = new Date().toISOString();
  const earlier = new Date(Date.now() - 4 * 3600 * 1000).toISOString();

  if (jobId === 1) {
    return {
      job_id: jobId,
      version: 2,
      ai_mode: "yolov8_assisted",
      gate_in: {
        front: {
          angle: "front",
          image_url: makeVehicleAnglePlaceholder("Front View", "GATE-IN", vehicleLabel, "#2563eb"),
          captured_at: earlier,
          captured_by: "Gate Staff (Gujrat)",
          quality_flag: "ok",
          detections: [
            {
              id: "gi-f-1",
              damage_class: "scratch",
              label: "Front Bumper Surface Scratch",
              confidence: 0.88,
              x: 26,
              y: 54,
              w: 22,
              h: 16,
              source: "yolov8_candidate",
              review_status: "accepted",
              reviewer_note: "Confirmed pre-existing light scuff at check-in.",
            },
          ],
        },
        rear: {
          angle: "rear",
          image_url: makeVehicleAnglePlaceholder("Rear View", "GATE-IN", vehicleLabel, "#2563eb"),
          captured_at: earlier,
          captured_by: "Gate Staff (Gujrat)",
          quality_flag: "ok",
          detections: [],
        },
        left_side: {
          angle: "left_side",
          image_url: makeVehicleAnglePlaceholder("Left Side", "GATE-IN", vehicleLabel, "#2563eb"),
          captured_at: earlier,
          captured_by: "Gate Staff (Gujrat)",
          quality_flag: "ok",
          detections: [
            {
              id: "gi-l-1",
              damage_class: "dent",
              label: "Left Rear Door Minor Dent",
              confidence: 0.84,
              x: 54,
              y: 44,
              w: 18,
              h: 18,
              source: "yolov8_candidate",
              review_status: "accepted",
              reviewer_note: "Documented before service began.",
            },
          ],
        },
        right_side: {
          angle: "right_side",
          image_url: makeVehicleAnglePlaceholder("Right Side", "GATE-IN", vehicleLabel, "#2563eb"),
          captured_at: earlier,
          captured_by: "Gate Staff (Gujrat)",
          quality_flag: "glare_warning",
          detections: [],
        },
      },
      gate_out: {
        front: {
          angle: "front",
          image_url: makeVehicleAnglePlaceholder("Front View", "GATE-OUT", vehicleLabel, "#059669"),
          captured_at: now,
          captured_by: "Hassan Raza (Manager)",
          quality_flag: "ok",
          detections: [
            {
              id: "go-f-1",
              damage_class: "scratch",
              label: "Front Bumper Surface Scratch",
              confidence: 0.86,
              x: 27,
              y: 55,
              w: 21,
              h: 15,
              source: "yolov8_candidate",
              review_status: "accepted",
            },
          ],
        },
        rear: {
          angle: "rear",
          image_url: makeVehicleAnglePlaceholder("Rear View", "GATE-OUT", vehicleLabel, "#059669"),
          captured_at: now,
          captured_by: "Hassan Raza (Manager)",
          quality_flag: "ok",
          detections: [],
        },
        left_side: {
          angle: "left_side",
          image_url: makeVehicleAnglePlaceholder("Left Side", "GATE-OUT", vehicleLabel, "#059669"),
          captured_at: now,
          captured_by: "Hassan Raza (Manager)",
          quality_flag: "ok",
          detections: [
            {
              id: "go-l-1",
              damage_class: "dent",
              label: "Left Rear Door Minor Dent",
              confidence: 0.83,
              x: 54,
              y: 44,
              w: 18,
              h: 18,
              source: "yolov8_candidate",
              review_status: "accepted",
            },
          ],
        },
        right_side: {
          angle: "right_side",
          image_url: makeVehicleAnglePlaceholder("Right Side", "GATE-OUT", vehicleLabel, "#059669"),
          captured_at: now,
          captured_by: "Hassan Raza (Manager)",
          quality_flag: "glare_warning",
          detections: [
            {
              id: "go-r-1",
              damage_class: "paint_damage",
              label: "Right Fender Reflection / Paint Candidate",
              confidence: 0.61,
              x: 62,
              y: 48,
              w: 19,
              h: 15,
              source: "yolov8_candidate",
              review_status: "pending",
            },
          ],
        },
      },
      comparisons: [
        {
          angle: "front",
          status: "matched_pre_existing",
          summary: "Front bumper scratch matches Gate-In baseline (no new damage).",
          human_decision: "confirmed_pre_existing",
          reviewer_name: "Hassan Raza",
          reviewed_at: now,
        },
        {
          angle: "rear",
          status: "clean",
          summary: "No damage detected at Gate-In or Gate-Out.",
        },
        {
          angle: "left_side",
          status: "matched_pre_existing",
          summary: "Left rear door dent matches Gate-In record.",
          human_decision: "confirmed_pre_existing",
          reviewer_name: "Hassan Raza",
          reviewed_at: now,
        },
        {
          angle: "right_side",
          status: "inconclusive",
          summary: "Glare warning & low confidence (61%) on right fender — human side-by-side review required.",
          human_decision: null,
        },
      ],
      finalized_by: null,
      updated_at: now,
    };
  }

  return {
    job_id: jobId,
    version: 1,
    ai_mode: "yolov8_assisted",
    gate_in: {
      front: {
        angle: "front",
        image_url: makeVehicleAnglePlaceholder("Front View", "GATE-IN", vehicleLabel, "#2563eb"),
        captured_at: earlier,
        captured_by: "Gate Staff",
        quality_flag: "ok",
        detections: [
          {
            id: `gi-${jobId}-f-1`,
            damage_class: "scratch",
            label: "Hood Leading-Edge Scratch",
            confidence: 0.82,
            x: 36,
            y: 40,
            w: 22,
            h: 15,
            source: "yolov8_candidate",
            review_status: "pending",
          },
        ],
      },
      left_side: {
        angle: "left_side",
        image_url: makeVehicleAnglePlaceholder("Left Side", "GATE-IN", vehicleLabel, "#2563eb"),
        captured_at: earlier,
        captured_by: "Gate Staff",
        quality_flag: "ok",
        detections: [],
      },
    },
    gate_out: {},
    comparisons: recomputeComparisons(
      {
        front: {
          angle: "front",
          image_url: "",
          captured_at: earlier,
          captured_by: "Gate Staff",
          quality_flag: "ok",
          detections: [
            {
              id: `gi-${jobId}-f-1`,
              damage_class: "scratch",
              label: "Hood Leading-Edge Scratch",
              confidence: 0.82,
              x: 36,
              y: 40,
              w: 22,
              h: 15,
              source: "yolov8_candidate",
              review_status: "pending",
            },
          ],
        },
      },
      {}
    ),
    finalized_by: null,
    updated_at: now,
  };
}

export function recomputeComparisons(
  gateIn: VehicleInspectionRecord["gate_in"],
  gateOut: VehicleInspectionRecord["gate_out"],
  prev: InspectionComparisonRow[] = []
): InspectionComparisonRow[] {
  const prevMap = new Map(prev.map((r) => [r.angle, r]));

  return INSPECTION_ANGLES.map(({ key, label }) => {
    const inPhoto = gateIn[key];
    const outPhoto = gateOut[key];
    const existing = prevMap.get(key);

    if (!inPhoto || !outPhoto) {
      return {
        angle: key,
        status: "inconclusive",
        summary: !inPhoto && !outPhoto
          ? `${label}: Neither Gate-In nor Gate-Out photo captured yet.`
          : !outPhoto
          ? `${label}: Gate-In captured; awaiting Gate-Out release photo for comparison.`
          : `${label}: Gate-Out captured without Gate-In baseline — manual review required.`,
        human_decision: existing?.human_decision ?? null,
        reviewer_name: existing?.reviewer_name,
        reviewed_at: existing?.reviewed_at,
      };
    }

    const activeIn = inPhoto.detections.filter((d) => d.review_status !== "rejected");
    const activeOut = outPhoto.detections.filter((d) => d.review_status !== "rejected");

    if (inPhoto.quality_flag !== "ok" || outPhoto.quality_flag !== "ok") {
      return {
        angle: key,
        status: "inconclusive",
        summary: `${label}: Image quality warning (${outPhoto.quality_flag !== "ok" ? outPhoto.quality_flag : inPhoto.quality_flag}) — side-by-side manual confirmation required.`,
        human_decision: existing?.human_decision ?? null,
        reviewer_name: existing?.reviewer_name,
        reviewed_at: existing?.reviewed_at,
      };
    }

    if (activeIn.length === 0 && activeOut.length === 0) {
      return {
        angle: key,
        status: "clean",
        summary: `${label}: No damage detected at Gate-In or Gate-Out.`,
        human_decision: existing?.human_decision ?? null,
        reviewer_name: existing?.reviewer_name,
        reviewed_at: existing?.reviewed_at,
      };
    }

    if (activeOut.length > activeIn.length) {
      return {
        angle: key,
        status: "possible_new_damage",
        summary: `${label}: ${activeOut.length - activeIn.length} additional candidate finding(s) at Gate-Out — flagged as Possible New Damage pending human review.`,
        human_decision: existing?.human_decision ?? null,
        reviewer_name: existing?.reviewer_name,
        reviewed_at: existing?.reviewed_at,
      };
    }

    return {
      angle: key,
      status: "matched_pre_existing",
      summary: `${label}: Gate-Out findings consistent with Gate-In baseline (${activeIn.length} pre-existing item(s)).`,
      human_decision: existing?.human_decision ?? "confirmed_pre_existing",
      reviewer_name: existing?.reviewer_name,
      reviewed_at: existing?.reviewed_at,
    };
  });
}

function buildEmptyRecord(jobId: number): VehicleInspectionRecord {
  const now = new Date().toISOString();
  return {
    job_id: jobId,
    version: 1,
    ai_mode: "yolov8_assisted",
    gate_in: {},
    gate_out: {},
    comparisons: recomputeComparisons({}, {}),
    finalized_by: null,
    updated_at: now,
  };
}

export function loadInspectionRecord(jobId: number, _vehicleLabel: string): VehicleInspectionRecord {
  if (typeof window === "undefined") {
    return buildEmptyRecord(jobId);
  }
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${jobId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as VehicleInspectionRecord;
      const hasFakePlaceholder =
        Object.values(parsed.gate_in || {}).some((p) => p?.image_url?.startsWith("data:image/svg+xml")) ||
        Object.values(parsed.gate_out || {}).some((p) => p?.image_url?.startsWith("data:image/svg+xml"));
      if (!hasFakePlaceholder) {
        return parsed;
      }
    }
  } catch {
    // ignore invalid stored record
  }
  return buildEmptyRecord(jobId);
}

export function saveInspectionRecord(record: VehicleInspectionRecord): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${record.job_id}`, JSON.stringify(record));
  } catch {
    // ignore quota errors for very large uploaded images
  }
}

export function generateDemoYoloDetections(
  angle: InspectionAngle,
  phase: InspectionPhase
): AIDetectionBox[] {
  const templates: Record<InspectionAngle, Array<{ cls: DamageClass; label: string; x: number; y: number; w: number; h: number; conf: number }>> = {
    front: [
      { cls: "scratch", label: "Front Bumper Scuff", x: 24, y: 56, w: 24, h: 16, conf: 0.89 },
    ],
    rear: [
      { cls: "paint_damage", label: "Rear Bumper Paint Chip", x: 52, y: 58, w: 20, h: 15, conf: 0.78 },
    ],
    left_side: [
      { cls: "dent", label: "Left Door Panel Dent", x: 46, y: 44, w: 19, h: 18, conf: 0.85 },
    ],
    right_side: [
      { cls: "scratch", label: "Right Fender Line Scratch", x: 60, y: 46, w: 21, h: 14, conf: 0.81 },
    ],
  };

  const chosen = templates[angle];
  return chosen.map((t, idx) => ({
    id: `${phase}-${angle}-${Date.now()}-${idx}`,
    damage_class: t.cls,
    label: t.label,
    confidence: t.conf,
    x: t.x,
    y: t.y,
    w: t.w,
    h: t.h,
    source: "yolov8_candidate",
    review_status: "pending",
  }));
}
