import ScrollReveal from "@/components/home/ScrollReveal";

import {
  LayoutDashboard,
  ClipboardCheck,
  Wrench,
  Building2,
  Mic,
  FileBarChart,
  ArrowUpRight,
  CheckCircle2,
  Sparkles,
} from "lucide-react";

const features = [
  {
    number: "01",
    tag: "WORKSPACE",
    title: "Centralized Dashboard",
    description:
      "Access important workshop information through one organized dashboard and maintain better visibility of daily operations.",
    icon: LayoutDashboard,
    color: "blue",
    points: [
      "Unified workshop overview",
      "Organized operational information",
    ],
  },
  {
    number: "02",
    tag: "INSPECTION",
    title: "Digital Vehicle Inspections",
    description:
      "Create structured vehicle inspection records and document vehicle conditions throughout the inspection process.",
    icon: ClipboardCheck,
    color: "cyan",
    points: [
      "Digital inspection records",
      "Vehicle condition documentation",
    ],
  },
  {
    number: "03",
    tag: "REPAIR MANAGEMENT",
    title: "Smart Repair Tracking",
    description:
      "Keep repair jobs organized, monitor service progress and maintain a clear view of ongoing workshop activities.",
    icon: Wrench,
    color: "purple",
    points: [
      "Repair job monitoring",
      "Service progress updates",
    ],
  },
  {
    number: "04",
    tag: "BRANCH OPERATIONS",
    title: "Multi-Branch Control",
    description:
      "Manage multiple workshop locations through a connected platform with centralized operational visibility.",
    icon: Building2,
    color: "indigo",
    points: [
      "Branch-wise management",
      "Centralized operations",
    ],
  },
  {
    number: "05",
    tag: "VOICE TECHNOLOGY",
    title: "Voice-Enabled Interaction",
    description:
      "Use voice-based interaction to make accessing and recording workshop service information more convenient.",
    icon: Mic,
    color: "orange",
    points: [
      "Voice-based interaction",
      "Convenient service updates",
    ],
  },
  {
    number: "06",
    tag: "REPORTING",
    title: "Service History & Reports",
    description:
      "Keep service records organized and access workshop history to support better operational decisions.",
    icon: FileBarChart,
    color: "green",
    points: [
      "Organized service history",
      "Workshop activity reports",
    ],
  },
];

export default function FeaturesSection() {
  return (
    <section className="features-section" id="features">

      <div className="features-container">

        {/* SECTION HEADER */}

        <div className="features-header">

          <ScrollReveal direction="up">
            <div className="features-label">
              <span />
              PLATFORM CAPABILITIES
            </div>

            <h2>
              Everything You Need.
              <span> All in One Platform.</span>
            </h2>

            <p>
              Explore the powerful capabilities designed to simplify
              workshop operations, organize service activities and
              connect your automotive business.
            </p>
          </ScrollReveal>

          <ScrollReveal direction="right" delay={150}>
            <div className="features-header-badge">

              <div className="features-badge-icon">
                <Sparkles size={21} />
              </div>

              <div>
                <strong>Built for Efficiency</strong>
                <span>One connected workspace</span>
              </div>

            </div>
          </ScrollReveal>

        </div>

        {/* FEATURES GRID */}

        <div className="features-grid">

          {features.map((feature, index) => {
            const Icon = feature.icon;

            return (
              <ScrollReveal
                key={feature.number}
                direction="up"
                delay={(index % 3) * 120}
                className="feature-reveal-wrapper"
              >

                <article
                  className={`platform-feature-card ${feature.color}`}
                >

                  {/* DECORATIVE BACKGROUND */}

                  <div className="feature-card-glow" />

                  {/* CARD TOP */}

                  <div className="platform-feature-top">

                    <div className="platform-feature-icon">
                      <Icon size={25} strokeWidth={1.8} />
                    </div>

                    <span className="platform-feature-number">
                      {feature.number}
                    </span>

                  </div>

                  {/* CATEGORY */}

                  <div className="platform-feature-tag">
                    <span />
                    {feature.tag}
                  </div>

                  {/* CARD CONTENT */}

                  <h3>{feature.title}</h3>

                  <p className="platform-feature-description">
                    {feature.description}
                  </p>

                  {/* DIVIDER */}

                  <div className="platform-feature-divider" />

                  {/* FEATURE POINTS */}

                  <div className="platform-feature-points">

                    {feature.points.map((point) => (
                      <div key={point}>
                        <CheckCircle2 size={16} />
                        <span>{point}</span>
                      </div>
                    ))}

                  </div>

                  {/* CARD FOOTER */}

                  <div className="platform-feature-footer">

                    <span>Platform Capability</span>

                    <div>
                      <ArrowUpRight size={18} />
                    </div>

                  </div>

                </article>

              </ScrollReveal>
            );
          })}

        </div>

        {/* BOTTOM MESSAGE */}

        <ScrollReveal direction="up" delay={150}>

          <div className="features-bottom">

            <div className="features-bottom-icon">
              <CheckCircle2 size={20} />
            </div>

            <p>
              <strong>Designed around your workflow.</strong>
              {" "}Manage inspections, repairs and workshop operations
              through one connected platform.
            </p>

          </div>

        </ScrollReveal>

      </div>

    </section>
  );
}