import ScrollReveal from "@/components/home/ScrollReveal";

import {
  CarFront,
  ClipboardCheck,
  Wrench,
  FileBarChart,
  ArrowRight,
  CheckCircle2,
  Workflow,
} from "lucide-react";

const steps = [
  {
    number: "01",
    tag: "STEP ONE",
    title: "Vehicle Check-In",
    description:
      "Register customer details and vehicle information to create an organized service record.",
    icon: CarFront,
    color: "blue",
    details: [
      "Customer information",
      "Vehicle registration",
    ],
  },
  {
    number: "02",
    tag: "STEP TWO",
    title: "Digital Inspection",
    description:
      "Inspect vehicle condition, document observations and maintain structured inspection records.",
    icon: ClipboardCheck,
    color: "cyan",
    details: [
      "Vehicle condition checks",
      "Inspection documentation",
    ],
  },
  {
    number: "03",
    tag: "STEP THREE",
    title: "Repair Tracking",
    description:
      "Organize repair jobs, assign workshop tasks and monitor service progress at every stage.",
    icon: Wrench,
    color: "purple",
    details: [
      "Repair job management",
      "Service progress tracking",
    ],
  },
  {
    number: "04",
    tag: "STEP FOUR",
    title: "Reports & History",
    description:
      "Access completed service records, inspection history and reports through one platform.",
    icon: FileBarChart,
    color: "green",
    details: [
      "Digital service history",
      "Workshop reports",
    ],
  },
];

export default function HowItWorksSection() {
  return (
    <section className="how-section" id="how-it-works">

      <div className="how-container">

        {/* SECTION HEADER */}

        <div className="how-header">

          <ScrollReveal direction="up">

            <div className="how-label">
              <span />
              SIMPLE WORKFLOW
            </div>

            <h2>
              How AutoCare AI
              <span> Works.</span>
            </h2>

            <p>
              From vehicle check-in to completed service records,
              manage your workshop workflow through four simple
              and organized steps.
            </p>

          </ScrollReveal>

          <ScrollReveal direction="right" delay={150}>

            <div className="how-header-badge">

              <div className="how-badge-icon">
                <Workflow size={21} />
              </div>

              <div>
                <strong>Simple & Connected</strong>
                <span>One streamlined workflow</span>
              </div>

            </div>

          </ScrollReveal>

        </div>

        {/* WORKFLOW TIMELINE */}

        <div className="how-workflow">

          {/* CONNECTING LINE */}

          <div className="how-connecting-line">
            <div />
          </div>

          <div className="how-grid">

            {steps.map((step, index) => {
              const Icon = step.icon;

              return (
                <ScrollReveal
                  key={step.number}
                  direction="up"
                  delay={index * 130}
                  className="how-step-wrapper"
                >

                  <article className={`how-step-card ${step.color}`}>

                    {/* STEP NUMBER */}

                    <div className="how-step-top">

                      <span className="how-step-number">
                        {step.number}
                      </span>

                      <span className="how-step-tag">
                        {step.tag}
                      </span>

                    </div>

                    {/* ICON */}

                    <div className="how-step-icon-area">

                      <div className="how-step-icon">
                        <Icon size={27} strokeWidth={1.8} />
                      </div>

                    </div>

                    {/* STEP CONTENT */}

                    <h3>{step.title}</h3>

                    <p className="how-step-description">
                      {step.description}
                    </p>

                    {/* DETAILS */}

                    <div className="how-step-divider" />

                    <div className="how-step-details">

                      {step.details.map((detail) => (
                        <div key={detail}>
                          <CheckCircle2 size={15} />
                          <span>{detail}</span>
                        </div>
                      ))}

                    </div>

                    {/* CARD FOOTER */}

                    <div className="how-step-footer">

                      <span>Workflow Stage</span>

                      <div>
                        <ArrowRight size={17} />
                      </div>

                    </div>

                  </article>

                  {/* MOBILE CONNECTOR */}

                  {index !== steps.length - 1 && (
                    <div className="how-mobile-connector">
                      <span />
                    </div>
                  )}

                </ScrollReveal>
              );
            })}

          </div>

        </div>

        {/* BOTTOM MESSAGE */}

        <ScrollReveal direction="up" delay={200}>

          <div className="how-bottom">

            <div className="how-bottom-icon">
              <CheckCircle2 size={20} />
            </div>

            <p>
              <strong>One connected process. Better workshop visibility.</strong>
              {" "}Keep every stage organized from initial inspection
              to final service documentation.
            </p>

          </div>

        </ScrollReveal>

      </div>

    </section>
  );
}