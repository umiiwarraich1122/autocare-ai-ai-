"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Mail,
  ShieldCheck,
} from "lucide-react";

import { requestPasswordReset } from "@/lib/api";
import "./forgot-password.css";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email.trim()) return;
    setError("");
    try {
      setLoading(true);
      const res = await requestPasswordReset(email.trim());
      if (res.reset_token) setResetToken(res.reset_token);
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit request.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="forgot-page">
      <div className="forgot-container">
        <section className="forgot-brand-panel">
          <div className="forgot-brand-content">
            <Link href="/" className="forgot-logo">
              <div className="forgot-logo-icon">
                <ShieldCheck size={25} />
              </div>
              <div className="forgot-logo-text">
                <span className="forgot-logo-name">AutoCare AI</span>
                <span className="forgot-logo-tagline">WORKSHOP MANAGEMENT</span>
              </div>
            </Link>

            <div className="forgot-brand-message">
              <span className="forgot-badge">
                <ShieldCheck size={15} />
                ACCOUNT SECURITY
              </span>
              <h1>
                Your workshop.
                <br />
                Your account.
                <br />
                <span>Always secure.</span>
              </h1>
              <p>
                Keep your workshop operations secure and accessible. Recover your account
                and get back to managing your business.
              </p>
            </div>

            <div className="forgot-brand-footer">
              <span>SECURE WORKSPACE MANAGEMENT</span>
              <span>© 2026 AutoCare AI</span>
            </div>
          </div>
        </section>

        <section className="forgot-form-panel">
          <div className="forgot-form-content">
            <Link href="/login" className="forgot-back-link">
              <ArrowLeft size={17} />
              Back to Login
            </Link>

            {!submitted ? (
              <>
                <div className="forgot-icon">
                  <Mail size={27} />
                </div>
                <span className="forgot-eyebrow">ACCOUNT RECOVERY</span>
                <h2>Forgot your password?</h2>
                <p className="forgot-description">
                  Enter the email address associated with your account to generate a secure
                  password reset token.
                </p>

                {error && (
                  <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="forgot-form">
                  <div className="forgot-field">
                    <label htmlFor="forgot-email">Email Address</label>
                    <div className="forgot-input-wrapper">
                      <Mail size={19} />
                      <input
                        id="forgot-email"
                        type="email"
                        placeholder="name@workshop.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <button type="submit" disabled={loading} className="forgot-submit">
                    {loading ? <Loader2 size={18} className="animate-spin" /> : null}
                    {loading ? "Requesting..." : "Send Reset Link"}
                    <ArrowRight size={18} />
                  </button>
                </form>

                <div className="forgot-help">
                  Remember your password? <Link href="/login">Sign in</Link>
                </div>
              </>
            ) : (
              <div className="forgot-success">
                <div className="forgot-success-icon">
                  <CheckCircle2 size={34} />
                </div>
                <span className="forgot-eyebrow">REQUEST SUBMITTED</span>
                <h2>Reset link ready</h2>
                <p>
                  If an account exists with <strong>{email}</strong>, password reset
                  instructions have been issued.
                </p>

                {resetToken && (
                  <div className="my-4 rounded-xl border border-blue-200 bg-blue-50 p-3 text-left">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                      Prototype Reset Link
                    </p>
                    <Link
                      href={`/reset-password?token=${encodeURIComponent(resetToken)}`}
                      className="mt-1 inline-block break-all text-xs font-semibold text-blue-600 underline"
                    >
                      Click here to reset password now →
                    </Link>
                  </div>
                )}

                <Link href="/login" className="forgot-submit forgot-success-button">
                  Back to Login
                  <ArrowRight size={18} />
                </Link>

                <button
                  type="button"
                  className="forgot-resend"
                  onClick={() => {
                    setSubmitted(false);
                    setResetToken(null);
                  }}
                >
                  Try another email address
                </button>
              </div>
            )}

            <div className="forgot-security">
              <ShieldCheck size={16} />
              <span>Your account security is our priority.</span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
