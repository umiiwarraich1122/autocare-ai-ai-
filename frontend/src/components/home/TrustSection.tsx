import {
  Building2,
  ClipboardCheck,
  Wrench,
  Layers3,
  ArrowUpRight,
} from "lucide-react";

const trustItems = [
  {
    number: "01",
    icon: Building2,
    title: "Multi-Branch Control",
    description:
      "Manage multiple workshop locations through one centralized platform.",
  },
  {
    number: "02",
    icon: ClipboardCheck,
    title: "Smart Inspections",
    description:
      "Maintain organized vehicle inspection records and damage details.",
  },
  {
    number: "03",
    icon: Wrench,
    title: "Repair Management",
    description:
      "Track repair jobs, monitor progress and organize service activities.",
  },
  {
    number: "04",
    icon: Layers3,
    title: "Unified Operations",
    description:
      "Connect your workshop operations with a single management system.",
  },
];

export default function TrustSection() {
  return (
    <section
      className="trust-section"
      aria-labelledby="trust-heading"
    >
      <div className="container">

        {/* Section Heading */}
        <div className="trust-heading">
          <span className="trust-eyebrow">
            <span className="trust-eyebrow-dot" />
            BUILT FOR MODERN WORKSHOPS
          </span>

          <h2 id="trust-heading">
            Everything Your Workshop Needs
            <span> In One Place.</span>
          </h2>

          <p className="trust-subtitle">
            Simplify daily workshop operations with connected,
            organized and intelligent management tools.
          </p>
        </div>

        {/* Feature Cards */}
        <div className="trust-grid">
          {trustItems.map((item, index) => {
            const Icon = item.icon;

            return (
              <article
                className="trust-card"
                key={item.number}
                style={{
                  animationDelay: `${index * 130}ms`,
                }}
              >
                <div className="trust-card-top">

                  <div className="trust-icon">
                    <Icon
                      size={24}
                      strokeWidth={1.8}
                    />
                  </div>

                  <span className="trust-number">
                    {item.number}
                  </span>

                </div>

                <div className="trust-card-content">
                  <h3>{item.title}</h3>

                  <p>{item.description}</p>
                </div>

                <div className="trust-card-footer">
                  <span className="trust-card-line" />

                  <ArrowUpRight
                    size={18}
                    className="trust-card-arrow"
                  />
                </div>

              </article>
            );
          })}
        </div>

      </div>
    </section>
  );
}