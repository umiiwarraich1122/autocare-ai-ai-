import {
  CalendarDays,
  CarFront,
  ClipboardCheck,
  Package,
  ShieldCheck,
  Sparkles,
  Users,
  Wrench,
} from "lucide-react";

export const NAV_LINKS = [
  { label: "Home", href: "#home" },
  { label: "About", href: "#about" },
  { label: "Services", href: "#services" },
  { label: "Features", href: "#features" },
  { label: "Contact", href: "#contact" },
];

export const SERVICES = [
  {
    title: "Vehicle Inspection",
    description:
      "Organize vehicle inspections and maintain detailed inspection records.",
    icon: ClipboardCheck,
  },
  {
    title: "Repair Management",
    description:
      "Track repair jobs, assign mechanics and monitor service progress.",
    icon: Wrench,
  },
  {
    title: "Appointment Booking",
    description:
      "Manage customer appointments and organize workshop schedules.",
    icon: CalendarDays,
  },
  {
    title: "Inventory Management",
    description:
      "Monitor spare parts, stock movements and inventory requirements.",
    icon: Package,
  },
];

export const FEATURES = [
  {
    title: "Multi-Branch Management",
    description:
      "Manage multiple workshop branches through one centralized system.",
    icon: CarFront,
  },
  {
    title: "Smart Damage Detection",
    description:
      "AI-powered vehicle damage identification to support inspection workflows.",
    icon: Sparkles,
  },
  {
    title: "Voice-Enabled Updates",
    description:
      "Allow workshop staff to record service updates through voice commands.",
    icon: Users,
  },
  {
    title: "Secure Operations",
    description:
      "Role-based access and organized workshop records.",
    icon: ShieldCheck,
  },
];