"use client";

import "./login.css";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useRef, type FormEvent } from "react";
import {
  ArrowRight,
  ShieldCheck,
  Eye,
  EyeOff,
  Mail,
  LockKeyhole,
  Loader2,
  CheckCircle2,
  AlertCircle,
  X,
} from "lucide-react";

import { loginUser, saveAuthSession } from "@/lib/api";

type ToastType = "success" | "error";

interface ToastData {
  type: ToastType;
  title: string;
  message: string;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<ToastData | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (type: ToastType, title: string, message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ type, title, message });
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      showToast("error", "Missing Credentials", "Please enter your email and password.");
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await loginUser(email.trim(), password);
      saveAuthSession(res, rememberMe);
      showToast("success", "Welcome Back!", `Signed in as ${res.user.full_name} (${res.user.role}).`);
      setTimeout(() => {
        router.push("/dashboard");
      }, 450);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to sign in. Please verify your credentials.";
      showToast("error", "Sign In Failed", msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const fillDemoAccount = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword("AutoCare@2026");
  };

  return (
    <main className="login-page">
      {toast && (
        <div
          className="fixed right-5 top-5 z-[9999] w-[calc(100%-40px)] max-w-[390px]"
          role="alert"
        >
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
              aria-label="Close notification"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      <div className="login-container">
        {/* LEFT SIDE - BRANDING PANEL */}
        <section className="login-brand-panel">
          <div className="login-brand-content">
            <Link href="/" className="login-logo">
              <div className="login-logo-icon overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/Logo.jpeg"
                  alt="AutoCare AI Logo"
                  className="h-full w-full object-cover"
                />
              </div>
              <div>
                <h1 className="login-brand-title">
                  AutoCare <span style={{ color: "#60a5fa" }}>AI</span>
                </h1>
                <p className="login-brand-subtitle">WORKSHOP MANAGEMENT</p>
              </div>
            </Link>
          </div>

          <div className="login-brand-content">
            <div className="login-badge">
              <ShieldCheck size={16} />
              SMART WORKSHOP MANAGEMENT
            </div>

            <h2 className="login-brand-heading">
              Manage Your
              <br />
              Workshop.
              <br />
              <span>Smarter.</span>
            </h2>

            <p className="login-brand-description">
              Bring vehicle inspections, service records, branch-scoped inventory, and
              billing together in one secure platform.
            </p>

            <div className="login-benefits">
              {[
                "Multi-branch isolation & role-based permissions",
                "Real-time stock ledger & procurement tracking",
                "Immutable invoicing & WhatsApp/portal notifications",
              ].map((item, index) => (
                <div key={index} className="login-benefit">
                  <div className="login-benefit-icon">✓</div>
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="login-brand-footer">© 2026 AutoCare AI. All rights reserved.</div>
        </section>

        {/* RIGHT SIDE - LOGIN FORM */}
        <section className="login-form-panel">
          <div className="login-form-content">
            <Link href="/" className="login-mobile-logo">
              <div className="login-logo-icon overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/Logo.jpeg"
                  alt="AutoCare AI Logo"
                  className="h-full w-full object-cover"
                />
              </div>
              <div>
                <h2 className="login-brand-title">
                  AutoCare <span style={{ color: "#2563eb" }}>AI</span>
                </h2>
                <p className="login-brand-subtitle">WORKSHOP MANAGEMENT</p>
              </div>
            </Link>

            <div className="login-heading-section">
              <p className="login-welcome">WELCOME BACK</p>
              <h2 className="login-heading">Sign in to your account</h2>
              <p className="login-description">
                Enter your details below to access your role-scoped workshop dashboard.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="login-form">
              <div className="login-field">
                <label htmlFor="email" className="login-label">Email Address</label>
                <div className="login-input-wrapper">
                  <Mail size={18} className="login-input-icon" />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    required
                    autoComplete="email"
                    className="login-input"
                  />
                </div>
              </div>

              <div className="login-field">
                <label htmlFor="password" className="login-label">Password</label>
                <div className="login-input-wrapper">
                  <LockKeyhole size={18} className="login-input-icon" />
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                    autoComplete="current-password"
                    className="login-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="login-password-toggle"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="login-options">
                <label className="login-remember">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  <span>Remember me</span>
                </label>
                <Link href="/forgot-password" className="login-forgot">
                  Forgot password?
                </Link>
              </div>

              <button type="submit" disabled={isSubmitting} className="login-submit">
                {isSubmitting ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Signing In...
                  </>
                ) : (
                  <>
                    Sign In
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            {/* Quick Role Switcher for Demo / Defense */}
            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
              <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Quick Demo Accounts (Password: AutoCare@2026)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "Owner (Amna)", email: "amna.owner@autocare.ai" },
                  { label: "Manager (Gujrat)", email: "manager.gujrat@autocare.ai" },
                  { label: "Mechanic", email: "mechanic.gujrat@autocare.ai" },
                  { label: "Customer", email: "customer1@autocare.ai" },
                ].map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => fillDemoAccount(acc.email)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="login-register">
              <p>
                Don&apos;t have an account?{" "}
                <Link href="/register">Create an account</Link>
              </p>
            </div>

            <div className="login-security">
              <ShieldCheck size={16} />
              <span>Secure JWT &amp; RBAC protected workspace</span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
