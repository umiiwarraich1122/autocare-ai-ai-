"use client";

import "./register.css";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useRef, type FormEvent } from "react";
import {
  ArrowRight,
  ShieldCheck,
  Eye,
  EyeOff,
  User,
  Building2,
  Mail,
  Phone,
  LockKeyhole,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
} from "lucide-react";

import { registerOwner, registerCustomer, loginUser, saveAuthSession } from "@/lib/api";

type AccountType = "owner" | "customer";

export default function RegisterPage() {
  const router = useRouter();
  const [accountType, setAccountType] = useState<AccountType>("owner");
  const [fullName, setFullName] = useState("");
  const [workshopName, setWorkshopName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; title: string; message: string } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (type: "success" | "error", title: string, message: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast({ type, title, message });
    timerRef.current = setTimeout(() => setToast(null), 4500);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!agreeTerms) {
      showToast("error", "Terms Required", "Please accept the Terms and Conditions.");
      return;
    }

    if (password.length < 8) {
      showToast("error", "Weak Password", "Password must be at least 8 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      showToast("error", "Password Mismatch", "Password and Confirm Password do not match.");
      return;
    }

    try {
      setIsSubmitting(true);
      if (accountType === "owner") {
        await registerOwner({
          full_name: fullName.trim(),
          workshop_name: workshopName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
        });
      } else {
        await registerCustomer({
          full_name: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
        });
      }

      // Automatically log in the newly created account and redirect to dashboard
      const loginRes = await loginUser(email.trim(), password);
      saveAuthSession(loginRes, true);

      showToast(
        "success",
        "Account Created!",
        `Welcome to AutoCare AI, ${loginRes.user.full_name}. Redirecting to your workspace...`
      );
      setTimeout(() => router.push("/dashboard"), 700);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Registration failed. Please try again.";
      showToast("error", "Registration Failed", msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="register-page">
      {toast && (
        <div className="fixed right-5 top-5 z-[9999] w-[calc(100%-40px)] max-w-[390px]" role="alert">
          <div
            className={`relative flex items-start gap-3 overflow-hidden rounded-2xl border bg-white p-4 shadow-2xl ${
              toast.type === "success" ? "border-emerald-200" : "border-rose-200"
            }`}
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                toast.type === "success" ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"
              }`}
            >
              {toast.type === "success" ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
            </div>
            <div className="flex-1 pt-0.5">
              <h3 className="text-sm font-semibold text-slate-900">{toast.title}</h3>
              <p className="mt-0.5 text-xs leading-5 text-slate-500">{toast.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      <div className="register-container">
        {/* LEFT BRANDING PANEL */}
        <section className="register-brand-panel">
          <div className="register-brand-top">
            <Link href="/" className="register-logo">
              <div className="register-logo-icon overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/Logo.jpeg"
                  alt="AutoCare AI Logo"
                  className="h-full w-full object-cover"
                />
              </div>
              <div>
                <h1>
                  AutoCare <span>AI</span>
                </h1>
                <p>WORKSHOP MANAGEMENT</p>
              </div>
            </Link>
          </div>

          <div className="register-brand-content">
            <div className="register-badge">
              <ShieldCheck size={16} />
              JOIN AUTOCARE AI
            </div>

            <h2>
              Start Managing
              <br />
              Your Workshop.
              <br />
              <span>Smarter.</span>
            </h2>

            <p className="register-brand-description">
              Create your workshop owner or customer account and bring appointments,
              inspections, branch inventory, and digital billing into one organized platform.
            </p>

            <div className="register-benefits">
              {[
                "Manage multi-branch workshops & staff roles",
                "Track live vehicle service & inventory ledger",
                "Transparent approvals & immutable PDF invoices",
              ].map((item, index) => (
                <div key={index} className="register-benefit">
                  <div className="register-benefit-icon">
                    <CheckCircle2 size={16} />
                  </div>
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="register-brand-footer">© 2026 AutoCare AI. All rights reserved.</div>
        </section>

        {/* RIGHT REGISTRATION PANEL */}
        <section className="register-form-panel">
          <div className="register-form-content">
            <Link href="/" className="register-mobile-logo">
              <div className="register-logo-icon">A</div>
              <div>
                <h2>
                  AutoCare <span>AI</span>
                </h2>
                <p>WORKSHOP MANAGEMENT</p>
              </div>
            </Link>

            <div className="register-heading-section">
              <p className="register-welcome">GET STARTED</p>
              <h2 className="register-heading">Create your account</h2>
              <p className="register-description">
                Choose your account type and enter your details below.
              </p>
            </div>

            {/* Account Type Toggle */}
            <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setAccountType("owner")}
                className={`rounded-lg py-2 text-xs font-bold transition ${
                  accountType === "owner"
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Workshop Owner
              </button>
              <button
                type="button"
                onClick={() => setAccountType("customer")}
                className={`rounded-lg py-2 text-xs font-bold transition ${
                  accountType === "customer"
                    ? "bg-blue-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Vehicle Owner (Customer)
              </button>
            </div>

            <form onSubmit={handleSubmit} className="register-form">
              <div className="register-field">
                <label htmlFor="fullName">Full Name</label>
                <div className="register-input-wrapper">
                  <User size={18} className="register-input-icon" />
                  <input
                    id="fullName"
                    name="fullName"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    autoComplete="name"
                    minLength={3}
                    required
                  />
                </div>
              </div>

              {accountType === "owner" && (
                <div className="register-field">
                  <label htmlFor="workshopName">Workshop / Business Name</label>
                  <div className="register-input-wrapper">
                    <Building2 size={18} className="register-input-icon" />
                    <input
                      id="workshopName"
                      name="workshopName"
                      type="text"
                      value={workshopName}
                      onChange={(e) => setWorkshopName(e.target.value)}
                      placeholder="e.g. AutoCare AI Motors"
                      minLength={2}
                      required
                    />
                  </div>
                </div>
              )}

              <div className="register-field">
                <label htmlFor="email">Email Address</label>
                <div className="register-input-wrapper">
                  <Mail size={18} className="register-input-icon" />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              <div className="register-field">
                <label htmlFor="phone">Phone Number</label>
                <div className="register-input-wrapper">
                  <Phone size={18} className="register-input-icon" />
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+92 300 1234567"
                    autoComplete="tel"
                    minLength={7}
                    required
                  />
                </div>
              </div>

              <div className="register-field">
                <label htmlFor="password">Password</label>
                <div className="register-input-wrapper">
                  <LockKeyhole size={18} className="register-input-icon" />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                  <button
                    type="button"
                    className="register-password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                <p className="register-field-hint">Use at least 8 characters.</p>
              </div>

              <div className="register-field">
                <label htmlFor="confirmPassword">Confirm Password</label>
                <div className="register-input-wrapper">
                  <LockKeyhole size={18} className="register-input-icon" />
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type={showConfirmPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm your password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                  />
                  <button
                    type="button"
                    className="register-password-toggle"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                  >
                    {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="register-terms">
                <input
                  id="terms"
                  type="checkbox"
                  checked={agreeTerms}
                  onChange={(e) => setAgreeTerms(e.target.checked)}
                  required
                />
                <label htmlFor="terms">
                  I agree to the Terms and Conditions and Privacy Policy of AutoCare AI.
                </label>
              </div>

              <button type="submit" disabled={isSubmitting} className="register-submit">
                {isSubmitting ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Creating Account...
                  </>
                ) : (
                  <>
                    Create Account
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            <div className="register-login-link">
              <p>
                Already have an account? <Link href="/login">Sign In</Link>
              </p>
            </div>

            <div className="register-security">
              <ShieldCheck size={16} />
              <span>Your information is hashed &amp; protected server-side.</span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
