import ScrollReveal from "@/components/home/ScrollReveal";
import {
  ArrowRight,
  ShieldCheck,
  Zap,
  Building2,
  CheckCircle2,
} from "lucide-react";

export default function CTASection() {
  return (
    <section className="cta-section" id="cta">

      <div className="cta-background-glow cta-glow-one" />
      <div className="cta-background-glow cta-glow-two" />

      <div className="cta-container">

        <ScrollReveal direction="up" className="cta-content-wrapper">

          {/* Top Badge */}
          <div className="cta-badge">
            <span className="cta-badge-icon">
              <Zap size={15} />
            </span>

            <span>BUILT FOR MODERN WORKSHOPS</span>
          </div>

          {/* Main Heading */}
          <h2 className="cta-heading">
            Ready to Transform
            <br />
            Your Workshop
            <span className="cta-heading-highlight">
              {" "}Management?
            </span>
          </h2>

          {/* Description */}
          <p className="cta-description">
            Bring inspections, repair tracking, and multi-branch
            operations together in one organized platform.
            Make your workshop workflow smarter, faster, and more efficient.
          </p>

          {/* CTA Buttons */}
          <div className="cta-buttons">

            <a href="/register" className="cta-primary-button">
              Get Started Today

              <span className="cta-button-icon">
                <ArrowRight size={18} />
              </span>
            </a>

            <a href="#how-it-works" className="cta-secondary-button">
              Explore How It Works
            </a>

          </div>

          {/* Trust Indicators */}
          <div className="cta-trust-row">

            <div className="cta-trust-item">
              <CheckCircle2 size={17} />
              <span>Organized Workflows</span>
            </div>

            <div className="cta-trust-item">
              <ShieldCheck size={17} />
              <span>Centralized Records</span>
            </div>

            <div className="cta-trust-item">
              <Building2 size={17} />
              <span>Multi-Branch Support</span>
            </div>

          </div>

        </ScrollReveal>

        {/* Decorative Bottom Element */}
        <div className="cta-bottom-line" />

      </div>
    </section>
  );
}