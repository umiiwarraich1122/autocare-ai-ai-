import Link from "next/link";

import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  Zap,
} from "lucide-react";

export default function HeroSection() {
  return (
    <section className="hero-section">
      <div className="container hero-container">

        {/* LEFT CONTENT */}
        <div className="hero-content">

          <div className="hero-badge">
            <Zap size={16} fill="currentColor" />
            Intelligent Workshop Management
          </div>

          <h1 className="hero-title">
            Smarter Workshop.
            <br />
            <span>Better Operations.</span>
            <br />
            Stronger Business.
          </h1>

          <p className="hero-description">
            Transform your automotive workshop with AutoCare AI.
            Manage vehicle inspections, repair workflows, appointments
            and multiple branches through one intelligent platform.
          </p>

          <div className="hero-actions">

            <Link href="/signup" className="hero-primary-btn">
              Get Started
              <ArrowUpRight size={19} />
            </Link>

            <Link href="#services" className="hero-secondary-btn">
              Explore Services
              <ArrowRight size={18} />
            </Link>

          </div>

          {/* BENEFITS */}
          <div className="hero-benefits">

            <div className="hero-benefit">
              <ShieldCheck size={23} />
              <span>
                Organized
                <br />
                Operations
              </span>
            </div>

            <div className="hero-benefit-divider" />

            <div className="hero-benefit">
              <Clock3 size={23} />
              <span>
                Efficient
                <br />
                Workflows
              </span>
            </div>

            <div className="hero-benefit-divider" />

            <div className="hero-benefit">
              <CheckCircle2 size={23} />
              <span>
                Better Service
                <br />
                Tracking
              </span>
            </div>

          </div>
        </div>

        {/* RIGHT VISUAL */}
        <div className="hero-visual">

          <div className="hero-image-wrapper">
            <div className="hero-image-overlay" />
          </div>

          {/* FLOATING SERVICE CARD */}
          <div className="hero-floating-card">

            <div className="floating-card-header">

              <div className="floating-card-icon">
                <CheckCircle2 size={20} />
              </div>

              <div>
                <h3>Service Workflow</h3>
                <p>Workshop activity</p>
              </div>

            </div>

            <div className="floating-card-item">
              <span className="workflow-dot completed" />
              Vehicle Inspection
              <CheckCircle2 size={16} />
            </div>

            <div className="floating-card-item">
              <span className="workflow-dot progress" />
              Repair in Progress
              <Clock3 size={16} />
            </div>

            <div className="floating-card-item">
              <span className="workflow-dot completed" />
              Service Tracking
              <CheckCircle2 size={16} />
            </div>

          </div>

        </div>

      </div>
    </section>
  );
}