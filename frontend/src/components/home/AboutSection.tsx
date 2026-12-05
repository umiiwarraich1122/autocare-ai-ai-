"use client";

import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  CarFront,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Gauge,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";

const features = [
  {
    icon: Building2,
    number: "01",
    title: "Multi-Branch Management",
    description:
      "Control multiple workshop locations from one centralized platform.",
    color: "blue",
  },
  {
    icon: ClipboardCheck,
    number: "02",
    title: "Intelligent Inspections",
    description:
      "Organize vehicle inspections and maintain detailed service records.",
    color: "cyan",
  },
  {
    icon: Wrench,
    number: "03",
    title: "Repair Management",
    description:
      "Monitor repair activities and keep every service job organized.",
    color: "purple",
  },
];

export default function AboutSection() {
  return (
    <section className="about-section" id="about">

      <div className="about-container">

        {/* LEFT: VISUAL DASHBOARD */}

        <div className="about-visual-wrapper">

          <div className="about-orb about-orb-one" />
          <div className="about-orb about-orb-two" />

          <div className="about-dashboard">

            {/* Dashboard Header */}

            <div className="about-dashboard-header">

              <div className="about-dashboard-brand">
                <div className="about-dashboard-logo">
                  <Wrench size={19} />
                </div>

                <div>
                  <strong>AutoCare AI</strong>
                  <span>Workshop Workspace</span>
                </div>
              </div>

              <div className="about-dashboard-menu">
                <span />
                <span />
                <span />
              </div>

            </div>

            {/* Welcome Area */}

            <div className="about-dashboard-welcome">
              <div>
                <span>WORKSHOP OVERVIEW</span>
                <h3>Manage Everything.</h3>
                <p>Your operations, connected in one place.</p>
              </div>

              <div className="about-welcome-icon">
                <Gauge size={25} />
              </div>
            </div>

            {/* Overview Cards */}

            <div className="about-overview-grid">

              <div className="about-overview-card">
                <div className="about-overview-top">
                  <span>Inspections</span>
                  <ClipboardCheck size={17} />
                </div>

                <strong>Vehicle</strong>
                <small>Inspection records</small>

                <div className="about-progress-track">
                  <span className="progress-blue" />
                </div>
              </div>

              <div className="about-overview-card">
                <div className="about-overview-top">
                  <span>Repairs</span>
                  <Wrench size={17} />
                </div>

                <strong>Service</strong>
                <small>Repair activities</small>

                <div className="about-progress-track">
                  <span className="progress-cyan" />
                </div>
              </div>

            </div>

            {/* Vehicle Management Panel */}

            <div className="about-vehicle-panel">

              <div className="about-panel-heading">
                <div>
                  <h4>Vehicle Management</h4>
                  <p>Organized service workflow</p>
                </div>

                <span className="about-panel-badge">
                  <span />
                  Active
                </span>
              </div>

              <div className="about-vehicle-content">

                <div className="about-car-icon">
                  <CarFront size={37} strokeWidth={1.5} />
                </div>

                <div className="about-vehicle-details">
                  <strong>Vehicle Inspection</strong>
                  <span>Inspection and service records</span>
                </div>

                <CheckCircle2
                  size={20}
                  className="about-vehicle-check"
                />

              </div>

              <div className="about-vehicle-content">

                <div className="about-car-icon cyan-icon">
                  <Wrench size={34} strokeWidth={1.5} />
                </div>

                <div className="about-vehicle-details">
                  <strong>Repair Tracking</strong>
                  <span>Monitor workshop activities</span>
                </div>

                <Clock3
                  size={19}
                  className="about-vehicle-clock"
                />

              </div>

            </div>

            {/* Dashboard Footer */}

            <div className="about-dashboard-footer">

              <div>
                <ShieldCheck size={16} />
                <span>Organized Operations</span>
              </div>

              <span>AutoCare AI Platform</span>

            </div>

          </div>

          {/* FLOATING CARD */}

          <div className="about-floating-notification">

            <div className="about-notification-icon">
              <Sparkles size={20} />
            </div>

            <div>
              <strong>Smart Workshop</strong>
              <span>Connected Management</span>
            </div>

            <Check size={17} />

          </div>

          {/* DECORATIVE DOTS */}

          <div className="about-dot-pattern" />

        </div>

        {/* RIGHT: ABOUT CONTENT */}

        <div className="about-content">

          <div className="about-section-label">
            <span />
            DISCOVER AUTOCARE AI
          </div>

          <h2>
            A Smarter Way to
            <br />
            <span>Manage Workshops.</span>
          </h2>

          <p className="about-main-description">
            Managing an automotive workshop involves multiple
            activities, from vehicle inspections and repairs to
            customer service and branch coordination.
          </p>

          <p className="about-secondary-description">
            AutoCare AI brings these operations together through
            an intelligent workshop management platform. It helps
            workshop owners and teams organize daily tasks, track
            service activities and manage multiple locations
            through one connected system.
          </p>

          {/* KEY POINTS */}

          <div className="about-key-points">

            <div>
              <CheckCircle2 size={18} />
              <span>Centralized workshop operations</span>
            </div>

            <div>
              <CheckCircle2 size={18} />
              <span>Organized vehicle service tracking</span>
            </div>

            <div>
              <CheckCircle2 size={18} />
              <span>Connected multi-branch management</span>
            </div>

          </div>

          <a href="#services" className="about-explore-button">
            Explore Our Platform

            <span>
              <ArrowRight size={18} />
            </span>
          </a>

        </div>

      </div>

      {/* BOTTOM FEATURE CARDS */}

      <div className="about-features-container">

        <div className="about-features-heading">
          <span>WHAT MAKES IT DIFFERENT</span>
          <h3>
            Everything Works Better
            <span> Together.</span>
          </h3>
        </div>

        <div className="about-features-grid">

          {features.map((feature) => {
            const Icon = feature.icon;

            return (
              <article
                className={`about-feature-card ${feature.color}`}
                key={feature.number}
              >

                <div className="about-feature-top">
                  <div className="about-feature-icon">
                    <Icon size={23} />
                  </div>

                  <span>{feature.number}</span>
                </div>

                <h4>{feature.title}</h4>

                <p>{feature.description}</p>

                <div className="about-feature-bottom">
                  <span />
                  <ArrowUpRight size={19} />
                </div>

              </article>
            );
          })}

        </div>

      </div>

    </section>
  );
}