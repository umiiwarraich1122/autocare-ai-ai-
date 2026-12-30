"use client";

import { useState, useRef, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  ArrowRight,
  Mail,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  X,
  Loader2,
} from "lucide-react";

import PasswordInput from "./PasswordInput";
import { clearAuthSession, loginUser, saveAuthSession } from "@/lib/api";


type ToastType = "success" | "error";

interface ToastData {
  type: ToastType;
  title: string;
  message: string;
}


export default function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [rememberMe, setRememberMe] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [toast, setToast] = useState<ToastData | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);


  // PROFESSIONAL TOAST NOTIFICATION
  const showToast = (
    type: ToastType,
    title: string,
    message: string
  ) => {
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }

    setToast({ type, title, message });

    toastTimer.current = setTimeout(() => {
      setToast(null);
    }, 4000);
  };


  // CLOSE TOAST
  const closeToast = () => {
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }

    setToast(null);
  };


  // LOGIN FORM SUBMISSION
  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    console.log("LOGIN BUTTON CLICKED");

    if (!email.trim()) {
      showToast(
        "error",
        "Email Required",
        "Please enter your registered email address."
      );
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      showToast(
        "error",
        "Invalid Email",
        "Please enter a valid email address."
      );
      return;
    }

    if (!password) {
      showToast(
        "error",
        "Password Required",
        "Please enter your account password."
      );
      return;
    }

    try {
      setIsSubmitting(true);

      // BACKEND LOGIN API
      const response = await loginUser(email.trim(), password);

      // SAVE AUTHENTICATION DATA (clear any stale session first)
      clearAuthSession();
      saveAuthSession(response, rememberMe);

      // SUCCESS POPUP
      showToast(
        "success",
        "Welcome Back!",
        `You have successfully signed in to AutoCare AI, ${response.user.full_name}. Redirecting...`
      );

      router.push("/dashboard");

    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.";

      // ERROR POPUP
      showToast(
        "error",
        "Login Failed",
        message
      );

    } finally {
      setIsSubmitting(false);
    }
  };


  return (
    <div className="login-panel">

      {/* PROFESSIONAL TOAST POPUP */}
      {toast && (
        <div
          className="fixed right-5 top-5 z-[9999] w-[calc(100%-40px)] max-w-[390px] animate-in slide-in-from-top-3 fade-in duration-300"
          role="alert"
        >
          <div
            className={`relative flex items-start gap-3 overflow-hidden rounded-2xl border bg-white p-4 shadow-2xl ${
              toast.type === "success"
                ? "border-green-100"
                : "border-red-100"
            }`}
          >

            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                toast.type === "success"
                  ? "bg-green-50 text-green-600"
                  : "bg-red-50 text-red-600"
              }`}
            >
              {toast.type === "success" ? (
                <CheckCircle2 size={23} />
              ) : (
                <AlertCircle size={23} />
              )}
            </div>

            <div className="flex-1 pt-0.5">

              <h3 className="text-sm font-semibold text-slate-900">
                {toast.title}
              </h3>

              <p className="mt-1 text-sm leading-5 text-slate-500">
                {toast.message}
              </p>

            </div>

            <button
              type="button"
              onClick={closeToast}
              className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close notification"
            >
              <X size={18} />
            </button>

            <div
              className={`absolute bottom-0 left-0 h-1 w-full ${
                toast.type === "success"
                  ? "bg-green-500"
                  : "bg-red-500"
              }`}
            />

          </div>
        </div>
      )}


      <div className="login-panel-inner">

        {/* MOBILE BRAND */}
        <div className="login-mobile-brand">
          <Sparkles size={22} />
          <span>AutoCare AI</span>
        </div>


        {/* HEADING */}
        <div className="login-heading">

          <span className="auth-eyebrow">
            Welcome Back
          </span>

          <h1>Sign in to your workspace</h1>

          <p>
            Enter your credentials to access your workshop dashboard.
          </p>

        </div>


        {/* LOGIN FORM */}
        <form
          className="login-form"
          onSubmit={handleSubmit}
        >

          {/* EMAIL */}
          <div className="login-field">

            <label className="auth-input-label">
              Email Address
            </label>

            <div className="login-input-container">

              <Mail
                className="password-input-icon"
                size={19}
              />

              <input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
              />

            </div>

          </div>


          {/* PASSWORD */}
          <div className="login-field">

            <PasswordInput
              value={password}
              onChange={setPassword}
              label="Password"
              placeholder="Enter your password"
              autoComplete="current-password"
            />

          </div>


          {/* FORM OPTIONS */}
          <div className="login-form-options">

            <label className="remember-me">

              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(event) =>
                  setRememberMe(event.target.checked)
                }
              />

              <span>Remember me</span>

            </label>

            <Link
              href="/forgot-password"
              className="forgot-password-link"
            >
              Forgot password?
            </Link>

          </div>


          {/* LOGIN BUTTON */}
          <button
            type="submit"
            className="login-submit-button"
            disabled={isSubmitting}
          >

            <span>
              {isSubmitting
                ? "Signing In..."
                : "Sign In to Workspace"}
            </span>

            {isSubmitting ? (
              <Loader2
                size={19}
                className="animate-spin"
              />
            ) : (
              <ArrowRight size={19} />
            )}

          </button>

        </form>


        {/* DEMO ROLE QUICK-FILL */}
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Quick Demo Accounts (Password: AutoCare@2026)
          </p>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {[
              { label: "Owner", email: "amna.owner@autocare.ai" },
              { label: "Manager", email: "manager.gujrat@autocare.ai" },
              { label: "Mechanic", email: "mechanic.gujrat@autocare.ai" },
              { label: "Car Owner", email: "customer1@autocare.ai" },
            ].map((demo) => (
              <button
                key={demo.email}
                type="button"
                onClick={() => {
                  setEmail(demo.email);
                  setPassword("AutoCare@2026");
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
              >
                {demo.label}
              </button>
            ))}
          </div>
        </div>


        {/* SECURITY NOTE */}
        <div className="login-security-note">

          <ShieldCheck size={18} />

          <span>
            Your account information is protected.
          </span>

        </div>


        {/* REGISTER LINK */}
        <div className="login-form-footer">

          Don't have an account?{" "}

          <Link href="/register">
            Create an account
          </Link>

        </div>

      </div>
    </div>
  );
}