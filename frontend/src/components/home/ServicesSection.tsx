import ScrollReveal from "@/components/home/ScrollReveal";

import {
  ArrowUpRight,
  ClipboardCheck,
  Wrench,
  Building2,
  Mic,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";

const services = [
  {
    number: "01",
    tag: "INSPECTION",
    title: "Vehicle Inspection Management",
    description:
      "Organize vehicle inspections, document vehicle conditions and maintain structured inspection records throughout the service process.",
    icon: ClipboardCheck,
    color: "blue",
    points: [
      "Digital inspection records",
      "Vehicle condition tracking",
      "Organized inspection workflow",
    ],
  },
  {
    number: "02",
    tag: "REPAIR WORKFLOW",
    title: "Repair & Job Tracking",
    description:
      "Manage repair activities from service initiation to completion while keeping workshop teams informed about job progress.",
    icon: Wrench,
    color: "cyan",
    points: [
      "Repair job management",
      "Service progress tracking",
      "Organized repair history",
    ],
  },
  {
    number: "03",
    tag: "BRANCH CONTROL",
    title: "Multi-Branch Management",
    description:
      "Connect multiple workshop locations through one centralized platform and maintain better visibility of daily operations.",
    icon: Building2,
    color: "purple",
    points: [
      "Centralized management",
      "Branch-wise operations",
      "Connected workshop workflow",
    ],
  },
  {
    number: "04",
    tag: "VOICE TECHNOLOGY",
    title: "Voice-Enabled Service Tracking",
    description:
      "Make service tracking more convenient with voice-enabled interaction for recording and accessing workshop service information.",
    icon: Mic,
    color: "orange",
    points: [
      "Voice-based interaction",
      "Convenient service updates",
      "Improved information access",
    ],
  },
];

export default function ServicesSection() {
  return (
    <section className="services-section" id="services">
      <div className="services-container">

        {/* SECTION HEADER */}

        <div className="services-header">

          {/* HEADING ANIMATION */}

          <ScrollReveal
            direction="up"
            className="services-heading-content"
          >
            <div className="services-label">
              <span className="services-label-line" />
              WHAT WE OFFER
            </div>

            <h2>
              Powerful Services for
              <span> Smarter Workshops.</span>
            </h2>

            <p>
              Everything your automotive workshop needs to organize
              inspections, manage repairs and coordinate operations
              through one connected platform.
            </p>
          </ScrollReveal>

          {/* BADGE ANIMATION */}

          <ScrollReveal direction="right" delay={150}>
            <div className="services-header-badge">
              <div className="services-badge-icon">
                <ShieldCheck size={21} />
              </div>

              <div>
                <strong>One Connected Platform</strong>
                <span>Built for modern workshops</span>
              </div>
            </div>
          </ScrollReveal>

        </div>

        {/* SERVICES GRID */}

        <div className="services-grid">

          {services.map((service, index) => {
            const Icon = service.icon;

            return (

              /* INDIVIDUAL CARD ANIMATION */

              <ScrollReveal
                key={service.number}
                direction="up"
                delay={index * 130}
              >

                <article
                  className={`service-card ${service.color}`}
                >

                  <div className="service-card-top">

                    <div className="service-icon-wrapper">
                      <Icon size={25} strokeWidth={1.8} />
                    </div>

                    <span className="service-number">
                      {service.number}
                    </span>

                  </div>

                  <div className="service-tag">
                    <span />
                    {service.tag}
                  </div>

                  <h3>{service.title}</h3>

                  <p className="service-description">
                    {service.description}
                  </p>

                  <div className="service-divider" />

                  <div className="service-points">

                    {service.points.map((point) => (
                      <div
                        className="service-point"
                        key={point}
                      >
                        <CheckCircle2 size={16} />
                        <span>{point}</span>
                      </div>
                    ))}

                  </div>

                  <div className="service-card-bottom">

                    <span>Explore Service</span>

                    <div className="service-arrow">
                      <ArrowUpRight size={19} />
                    </div>

                  </div>

                </article>

              </ScrollReveal>
            );
          })}

        </div>

        {/* BOTTOM NOTE ANIMATION */}

        <ScrollReveal direction="up" delay={150}>
          <div className="services-bottom">

            <div className="services-bottom-icon">
              <ShieldCheck size={19} />
            </div>

            <p>
              <strong>Everything in one place.</strong>
              {" "}A connected approach to managing your workshop operations.
            </p>

          </div>
        </ScrollReveal>

      </div>
    </section>
  );
}