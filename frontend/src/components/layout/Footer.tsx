
import Link from "next/link";
import {
  ArrowUpRight,
  Wrench,
  Mail,
  ArrowRight,
  Globe,
  MessageCircle,
  Users,
  Send,
} from "lucide-react";

const quickLinks = [
  { name: "Home", href: "#home" },
  { name: "About Us", href: "#about" },
  { name: "Services", href: "#services" },
  { name: "Features", href: "#features" },
];

const solutionLinks = [
  { name: "Vehicle Inspection", href: "#services" },
  { name: "Repair Tracking", href: "#services" },
  { name: "Multi-Branch Management", href: "#services" },
  { name: "Voice-Enabled Tracking", href: "#services" },
];

const platformLinks = [
  { name: "How It Works", href: "#how-it-works" },
  { name: "Why AutoCare AI", href: "#why-choose-us" },
  { name: "Get Started", href: "#cta" },
];

export default function Footer() {
  return (
    <footer className="footer-section" id="contact">
      <div className="footer-container">

        {/* Main Footer */}
        <div className="footer-main">

          {/* Brand Column */}
          <div className="footer-brand-column">

            <Link href="#home" className="footer-logo">
              <span className="footer-logo-icon overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/Logo.jpeg"
                  alt="AutoCare AI Logo"
                  className="h-full w-full object-cover"
                />
              </span>

              <span className="footer-logo-text">
                AutoCare <span>AI</span>
              </span>
            </Link>

            <p className="footer-brand-description">
              A smarter way to manage workshop operations.
              Simplify vehicle inspections, track repairs, and
              manage multiple branches through one connected platform.
            </p>

            {/* Social Links */}
            <div className="footer-social-links">

              <a href="#contact" aria-label="Website">
                <Globe size={17} />
              </a>

              <a href="#contact" aria-label="Community">
                <Users size={17} />
              </a>

              <a href="#contact" aria-label="Messages">
                <MessageCircle size={17} />
              </a>

              <a href="#contact" aria-label="Contact">
                <Send size={17} />
              </a>

            </div>
          </div>

          {/* Quick Links */}
          <div className="footer-links-column">
            <h3>Quick Links</h3>

            <ul>
              {quickLinks.map((link) => (
                <li key={link.name}>
                  <Link href={link.href}>
                    <ArrowUpRight size={14} />
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Solutions */}
          <div className="footer-links-column">
            <h3>Our Solutions</h3>

            <ul>
              {solutionLinks.map((link) => (
                <li key={link.name}>
                  <Link href={link.href}>
                    <ArrowUpRight size={14} />
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Platform */}
          <div className="footer-links-column">
            <h3>Platform</h3>

            <ul>
              {platformLinks.map((link) => (
                <li key={link.name}>
                  <Link href={link.href}>
                    <ArrowUpRight size={14} />
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>

            <div className="footer-contact-box">

              <span className="footer-contact-icon">
                <Mail size={17} />
              </span>

              <div>
                <span>Have a question?</span>
                <Link href="#cta">Let's connect</Link>
              </div>

            </div>
          </div>

        </div>

        {/* Footer Bottom */}
        <div className="footer-bottom">

          <p>
  © 2026 AutoCare AI. All rights reserved.
</p>
          <div className="footer-bottom-links">
            <Link href="#privacy">Privacy Policy</Link>
            <Link href="#terms">Terms & Conditions</Link>
          </div>

          <a href="#home" className="footer-back-top">
            Back to top
            <ArrowRight size={15} />
          </a>

        </div>

      </div>
    </footer>
  );
}
