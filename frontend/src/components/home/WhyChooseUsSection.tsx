import ScrollReveal from "@/components/home/ScrollReveal";

import {
  ShieldCheck,
  Gauge,
  Network,
  FolderCheck,
  Check,
  ArrowUpRight,
  ClipboardCheck,
  Wrench,
  Building2,
  TrendingUp,
  Activity,
  Clock3,
  Sparkles,
} from "lucide-react";

const benefits = [
  {
    number: "01",
    title: "Centralized Management",
    description:
      "Manage workshop activities through one connected platform and keep important operations organized.",
    icon: Network,
  },
  {
    number: "02",
    title: "Improved Efficiency",
    description:
      "Reduce repetitive manual work and organize daily inspection and repair activities.",
    icon: Gauge,
  },
  {
    number: "03",
    title: "Multi-Branch Visibility",
    description:
      "Monitor multiple workshop locations through centralized operational management.",
    icon: Building2,
  },
  {
    number: "04",
    title: "Organized Digital Records",
    description:
      "Maintain structured inspection reports, repair information and service history.",
    icon: FolderCheck,
  },
];

const activities = [
  {
    title: "Vehicle Inspection",
    subtitle: "Inspection record updated",
    time: "Recently",
    icon: ClipboardCheck,
    color: "blue",
  },
  {
    title: "Repair Progress",
    subtitle: "Service job in progress",
    time: "12 min ago",
    icon: Wrench,
    color: "purple",
  },
  {
    title: "Branch Operations",
    subtitle: "Workshop activity recorded",
    time: "25 min ago",
    icon: Building2,
    color: "green",
  },
];

export default function WhyChooseUsSection() {
  return (
    <section className="why-section" id="why-choose-us">

      <div className="why-container">

        {/* SECTION HEADER */}

        <ScrollReveal direction="up">
          <div className="why-section-heading">

            <div className="why-label">
              <span />
              WHY AUTОCARE AI
            </div>

            <h2>
              A Smarter Way to
              <span> Manage Your Workshop.</span>
            </h2>

            <p>
              Bring your workshop operations together with a platform
              designed to improve visibility, organize workflows and
              simplify everyday management.
            </p>

          </div>
        </ScrollReveal>

        {/* MAIN CONTENT */}

        <div className="why-main-grid">

          {/* LEFT BENEFITS */}

          <div className="why-benefits">

            <ScrollReveal direction="left">

              <div className="why-intro">

                <div className="why-intro-icon">
                  <ShieldCheck size={23} />
                </div>

                <div>
                  <h3>Built Around Your Workshop</h3>

                  <p>
                    Everything works together to make workshop
                    management more organized and efficient.
                  </p>
                </div>

              </div>

            </ScrollReveal>

            {/* BENEFIT LIST */}

            <div className="why-benefit-list">

              {benefits.map((benefit, index) => {
                const Icon = benefit.icon;

                return (
                  <ScrollReveal
                    key={benefit.number}
                    direction="up"
                    delay={index * 100}
                  >

                    <article className="why-benefit-item">

                      <div className="why-benefit-number">
                        {benefit.number}
                      </div>

                      <div className="why-benefit-icon">
                        <Icon size={21} strokeWidth={1.8} />
                      </div>

                      <div className="why-benefit-content">

                        <h4>{benefit.title}</h4>

                        <p>{benefit.description}</p>

                      </div>

                      <div className="why-benefit-check">
                        <Check size={15} />
                      </div>

                    </article>

                  </ScrollReveal>
                );
              })}

            </div>

          </div>

          {/* RIGHT DASHBOARD VISUAL */}

          <ScrollReveal direction="right" delay={150}>

            <div className="why-visual">

              {/* DASHBOARD MAIN CARD */}

              <div className="why-dashboard">

                {/* DASHBOARD TOPBAR */}

                <div className="why-dashboard-topbar">

                  <div className="why-dashboard-brand">

                    <div className="why-dashboard-logo">
                      <Wrench size={17} />
                    </div>

                    <div>
                      <strong>AutoCare</strong>
                      <span>WORKSPACE</span>
                    </div>

                  </div>

                  <div className="why-dashboard-status">
                    <span />
                    Live Overview
                  </div>

                </div>

                {/* DASHBOARD CONTENT */}

                <div className="why-dashboard-content">

                  <div className="why-dashboard-heading">

                    <div>
                      <span>WORKSHOP OVERVIEW</span>
                      <h3>Operations Dashboard</h3>
                    </div>

                    <div className="why-dashboard-menu">
                      <span />
                      <span />
                      <span />
                    </div>

                  </div>

                  {/* STAT CARDS */}

                  <div className="why-stats-grid">

                    <div className="why-stat-card">

                      <div className="why-stat-top">
                        <span>Inspections</span>

                        <ClipboardCheck size={17} />
                      </div>

                      <strong>24</strong>

                      <small>
                        <TrendingUp size={12} />
                        Daily records
                      </small>

                    </div>

                    <div className="why-stat-card">

                      <div className="why-stat-top">
                        <span>Active Repairs</span>

                        <Wrench size={17} />
                      </div>

                      <strong>12</strong>

                      <small>
                        <Activity size={12} />
                        Ongoing jobs
                      </small>

                    </div>

                  </div>

                  {/* ACTIVITY SECTION */}

                  <div className="why-activity-section">

                    <div className="why-activity-heading">

                      <div>
                        <h4>Recent Activities</h4>
                        <span>Workshop activity overview</span>
                      </div>

                      <ArrowUpRight size={17} />

                    </div>

                    <div className="why-activity-list">

                      {activities.map((activity) => {
                        const Icon = activity.icon;

                        return (
                          <div
                            className="why-activity-item"
                            key={activity.title}
                          >

                            <div
                              className={`why-activity-icon ${activity.color}`}
                            >
                              <Icon size={17} />
                            </div>

                            <div className="why-activity-info">
                              <strong>{activity.title}</strong>
                              <span>{activity.subtitle}</span>
                            </div>

                            <small>{activity.time}</small>

                          </div>
                        );
                      })}

                    </div>

                  </div>

                  {/* DASHBOARD FOOTER */}

                  <div className="why-dashboard-footer">

                    <div>
                      <CheckCircle2Icon />
                      <span>Workspace connected</span>
                    </div>

                    <span>AutoCare AI</span>

                  </div>

                </div>

              </div>

              {/* FLOATING CARD */}

              <div className="why-floating-card">

                <div className="why-floating-icon">
                  <Sparkles size={19} />
                </div>

                <div>
                  <strong>One Connected Platform</strong>
                  <span>Everything in one workspace</span>
                </div>

                <div className="why-floating-check">
                  <Check size={14} />
                </div>

              </div>

              {/* DECORATIVE ELEMENT */}

              <div className="why-visual-decoration" />

            </div>

          </ScrollReveal>

        </div>

        {/* BOTTOM TRUST MESSAGE */}

        <ScrollReveal direction="up" delay={150}>

          <div className="why-bottom">

            <div className="why-bottom-icon">
              <ShieldCheck size={21} />
            </div>

            <p>
              <strong>Everything your workshop needs, connected in one place.</strong>
              {" "}Organize operations, maintain service records and
              manage your workshop with greater visibility.
            </p>

          </div>

        </ScrollReveal>

      </div>

    </section>
  );
}

/* SMALL ICON COMPONENT */

function CheckCircle2Icon() {
  return (
    <span className="why-connected-check">
      <Check size={11} />
    </span>
  );
}