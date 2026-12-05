"use client";

import { useState } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";

interface PasswordInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  error?: string;
  autoComplete?: string;
}

export default function PasswordInput({
  value,
  onChange,
  placeholder = "Enter your password",
  label = "Password",
  error,
  autoComplete = "current-password",
}: PasswordInputProps) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="password-field-wrapper">
      <label className="auth-input-label">
        {label}
      </label>

      <div
        className={`password-input-container ${
          error ? "input-error" : ""
        }`}
      >
        <LockKeyhole
          className="password-input-icon"
          size={18}
        />

        <input
          type={showPassword ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={Boolean(error)}
          aria-label={label}
        />

        <button
          type="button"
          className="password-toggle-button"
          onClick={() => setShowPassword((previous) => !previous)}
          aria-label={showPassword ? "Hide password" : "Show password"}
          aria-pressed={showPassword}
        >
          {showPassword ? (
            <EyeOff size={19} />
          ) : (
            <Eye size={19} />
          )}
        </button>
      </div>

      {error && (
        <span className="auth-input-error">
          {error}
        </span>
      )}
    </div>
  );
}