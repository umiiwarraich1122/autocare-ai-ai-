import Link from "next/link";
import {
  ArrowUpRight,
  CarFront,
  Menu,
  X,
} from "lucide-react";

import { NAV_LINKS } from "@/lib/constants";

export default function Navbar() {
  return (
    <header className="navbar-wrapper">
      <nav className="container navbar-container">

        {/* Brand Logo */}
        <Link href="#home" className="brand-logo">
          <div className="brand-icon overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/Logo.jpeg"
              alt="AutoCare AI Logo"
              className="h-full w-full object-cover"
            />
          </div>

          <div className="brand-text">
            <span className="brand-name">
              AutoCare<span className="brand-highlight">AI</span>
            </span>

            <span className="brand-tagline">
              SMART WORKSHOP SOLUTIONS
            </span>
          </div>
        </Link>

        {/* Desktop Navigation */}
        <div className="desktop-navigation">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.label}
              href={link.href}
              className="nav-link"
            >
              {link.label}
            </Link>
          ))}
        </div>

        {/* Desktop Actions */}
        <div className="desktop-actions">
          <Link href="/login" className="login-link">
            Login
          </Link>

          <Link href="/signup" className="nav-cta">
            <span>Get Started</span>
            <ArrowUpRight size={17} strokeWidth={2} />
          </Link>
        </div>

        {/* Mobile Navigation */}
        <div className="mobile-navigation">
          <details className="mobile-menu">

            <summary className="mobile-menu-button">
              <Menu
                size={24}
                className="menu-open-icon"
              />

              <X
                size={24}
                className="menu-close-icon"
              />
            </summary>

            <div className="mobile-menu-panel">

              {NAV_LINKS.map((link) => (
                <Link
                  key={link.label}
                  href={link.href}
                  className="mobile-nav-link"
                >
                  {link.label}
                </Link>
              ))}

              <div className="mobile-menu-divider" />

              <Link href="/login" className="mobile-login">
                Login
              </Link>

              <Link href="/signup" className="mobile-cta">
                Get Started
                <ArrowUpRight size={17} />
              </Link>

            </div>
          </details>
        </div>

      </nav>
    </header>
  );
}