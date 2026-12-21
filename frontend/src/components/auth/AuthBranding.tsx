import {
  Wrench,
  ShieldCheck,
  ClipboardCheck,
  Activity,
  ArrowUpRight,
} from "lucide-react";

const highlights = [
  {
    icon: ClipboardCheck,
    title: "Digital Inspections",
    description: "Organize vehicle inspections and service records.",
  },
  {
    icon: Activity,
    title: "Real-Time Tracking",
    description: "Keep track of repairs and workshop activities.",
  },
  {
    icon: ShieldCheck,
    title: "Connected Operations",
    description: "Manage workshop operations through one platform.",
  },
];

export default function AuthBranding() {
  return (
    <section className="auth-branding">
      <div className="auth-branding-glow auth-glow-one" />
      <div className="auth-branding-glow auth-glow-two" />

      <div className="auth-branding-content">
        <div className="auth-brand">
          <div className="auth-brand-icon overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/Logo.jpeg"
              alt="AutoCare AI Logo"
              className="h-full w-full object-cover"
            />
          </div>

          <div className="auth-brand-name">
            AutoCare <span>AI</span>
            <small>SMART WORKSHOP MANAGEMENT</small>
          </div>
        </div>

        <div className="auth-branding-main">
          <span className="auth-eyebrow">
            <span className="auth-eyebrow-dot" />
            INTELLIGENT WORKSHOP MANAGEMENT
          </span>

          <h1>
            Smarter Workshop
            <br />
            Management.
            <br />
            <span>Better Business.</span>
          </h1>

          <p className="auth-branding-description">
            Manage vehicle inspections, track repairs, and connect
            your workshop operations through one intelligent platform.
          </p>

          <div className="auth-highlights">
            {highlights.map((item) => {
              const Icon = item.icon;

              return (
                <div className="auth-highlight" key={item.title}>
                  <div className="auth-highlight-icon">
                    <Icon size={20} />
                  </div>

                  <div>
                    <h3>{item.title}</h3>
                    <p>{item.description}</p>
                  </div>

                  <ArrowUpRight
                    className="auth-highlight-arrow"
                    size={17}
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="auth-branding-footer">
          <span>Built for modern automotive workshops</span>
          <span className="auth-footer-indicator">
            <span />
            SMARTER OPERATIONS
          </span>
        </div>
      </div>
    </section>
  );
}