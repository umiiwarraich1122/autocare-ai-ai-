"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";

import { confirmPasswordReset } from "@/lib/api";
import "./reset-password.css";

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const initialToken = searchParams.get("token") || "";

  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");

    if (!token.trim()) {
      setError("Reset token is required. Use the link from Forgot Password.");
      return;
    }
    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match. Please try again.");
      return;
    }

    try {
      setLoading(true);
      await confirmPasswordReset(token.trim(), password);
      setSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="reset-page">
      <div className="reset-container">
        <section className="reset-brand-panel">
          <div className="reset-brand-content">
            <Link href="/" className="reset-logo">
              <div className="reset-logo-icon">
                <ShieldCheck size={25} />
              </div>
              <div>
                <span className="reset-logo-name">AutoCare AI</span>
                <span className="reset-logo-tagline">WORKSHOP MANAGEMENT</span>
              </div>
            </Link>

            <div className="reset-brand-message">
              <span className="reset-badge">
                <ShieldCheck size={15} />
                ACCOUNT PROTECTION
              </span>
              <h1>
                Protect your
                <br />
                account.
                <br />
                <span>Stay secure.</span>
              </h1>
              <p>
                Your workshop data deserves the highest level of protection. Create a strong
                password to keep your account safe and secure.
              </p>
            </div>

            <div className="reset-brand-footer">
              <span>SECURE WORKSPACE MANAGEMENT</span>
              <span>© 2026 AutoCare AI</span>
            </div>
          </div>
        </section>

        <section className="reset-form-panel">
          <div className="reset-form-content">
            <Link href="/login" className="reset-back-link">
              <ArrowLeft size={17} />
              Back to Login
            </Link>

            {!submitted ? (
              <>
                <div className="reset-icon">
                  <LockKeyhole size={27} />
                </div>
                <span className="reset-eyebrow">PASSWORD RECOVERY</span>
                <h2>Create new password</h2>
                <p className="reset-description">
                  Choose a strong password for your AutoCare AI account. Make sure it is at
                  least 8 characters long.
                </p>

                <form onSubmit={handleSubmit} className="reset-form">
                  {!initialToken && (
                    <div className="reset-field">
                      <label htmlFor="reset-token">Reset Token</label>
                      <div className="reset-input-wrapper">
                        <ShieldCheck size={18} />
                        <input
                          id="reset-token"
                          type="text"
                          placeholder="Paste reset token"
                          value={token}
                          onChange={(e) => setToken(e.target.value)}
                          required
                        />
                      </div>
                    </div>
                  )}

                  <div className="reset-field">
                    <label htmlFor="new-password">New Password</label>
                    <div className="reset-input-wrapper">
                      <LockKeyhole size={18} />
                      <input
                        id="new-password"
                        type={showPassword ? "text" : "password"}
                        placeholder="Enter new password"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          setError("");
                        }}
                        minLength={8}
                        required
                      />
                      <button
                        type="button"
                        className="reset-toggle-password"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>

                  <div className="reset-field">
                    <label htmlFor="confirm-password">Confirm New Password</label>
                    <div className="reset-input-wrapper">
                      <LockKeyhole size={18} />
                      <input
                        id="confirm-password"
                        type={showConfirmPassword ? "text" : "password"}
                        placeholder="Confirm new password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          setError("");
                        }}
                        required
                      />
                      <button
                        type="button"
                        className="reset-toggle-password"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                      >
                        {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>

                  <div className="reset-password-hint">
                    <ShieldCheck size={16} />
                    <span>Use at least 8 characters for a stronger password.</span>
                  </div>

                  {error && <div className="reset-error">{error}</div>}

                  <button type="submit" disabled={loading} className="reset-submit">
                    {loading ? <Loader2 size={18} className="animate-spin" /> : null}
                    {loading ? "Updating..." : "Reset Password"}
                    <ArrowRight size={18} />
                  </button>
                </form>

                <div className="reset-help">
                  Remember your password? <Link href="/login">Sign in</Link>
                </div>
              </>
            ) : (
              <div className="reset-success">
                <div className="reset-success-icon">
                  <CheckCircle2 size={35} />
                </div>
                <span className="reset-eyebrow">PASSWORD UPDATED</span>
                <h2>Password reset successful!</h2>
                <p>
                  Your password has been securely updated in the database. You can now sign
                  in with your new credentials.
                </p>
                <Link href="/login" className="reset-submit reset-success-button">
                  Continue to Login
                  <ArrowRight size={18} />
                </Link>
              </div>
            )}

            <div className="reset-security">
              <ShieldCheck size={16} />
              <span>Your account security is our priority.</span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-sm text-slate-500">Loading...</div>}>
      <ResetPasswordContent />
    </Suspense>
  );
}
