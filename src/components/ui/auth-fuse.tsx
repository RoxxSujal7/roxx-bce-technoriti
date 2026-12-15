"use client";

import * as React from "react";
import { Suspense, lazy, useState, useId, useEffect, useRef } from "react";
import { Link, useInRouterContext } from "react-router-dom";
import { Slot } from "@radix-ui/react-slot";
import * as LabelPrimitive from "@radix-ui/react-label";
import { cva, type VariantProps } from "class-variance-authority";
import { Eye, EyeOff, Mail, ShieldCheck, UserPlus } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import ButtonWithIcon from "./ButtonWithIcon";
import { SpotlightCard } from "./spotlight-card";
import { PASSWORD_RECOVERY_ORIGIN_KEY, POST_AUTH_ORIGIN_KEY, POST_AUTH_REDIRECT_KEY, useAuth } from "../../context/AuthContext";
import { useMotion } from "../../context/MotionContext";
import { useTheme } from "../../context/ThemeContext";
import { useOAuthLoadingGuard } from "../../lib/useOAuthLoadingGuard";
import { canCheckAuthSignInMode, fetchAuthSignInMode, fetchMyAuthPasswordStatus, isRegistrationOpen, supabase } from "../../lib/supabaseClient";
import {
  getAuthRateCooldownSeconds,
  parseRetryAfterSeconds,
  setAuthRateCooldown,
} from "../../lib/deviceIdentity";
import TurnstileWidget, { preloadTurnstileScript, useSmartTurnstile } from "./TurnstileWidget";

const LightAsteroidPlanet = lazy(() => import("./lightesteriod"));

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function AuthRouteLink({
  to,
  className,
  children,
}: {
  to: string;
  className?: string;
  children: React.ReactNode;
}) {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return (
      <Link to={to} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={to} className={className}>
      {children}
    </a>
  );
}

export interface TypewriterProps {
  text: string | string[];
  speed?: number;
  cursor?: string;
  loop?: boolean;
  deleteSpeed?: number;
  delay?: number;
  className?: string;
}

export function Typewriter({
  text,
  speed = 100,
  cursor = "|",
  loop = false,
  deleteSpeed = 50,
  delay = 1500,
  className,
}: TypewriterProps) {
  const [displayText, setDisplayText] = useState("");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isDeleting, setIsDeleting] = useState(false);
  const [textArrayIndex, setTextArrayIndex] = useState(0);

  const textArray = Array.isArray(text) ? text : [text];
  const currentText = textArray[textArrayIndex] || "";
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setPrefersReducedMotion(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  useEffect(() => {
    if (!currentText || prefersReducedMotion) return;

    let delayTimeout: ReturnType<typeof setTimeout> | undefined;
    const timeout = setTimeout(
      () => {
        if (!isDeleting) {
          if (currentIndex < currentText.length) {
            setDisplayText((prev) => prev + currentText[currentIndex]);
            setCurrentIndex((prev) => prev + 1);
          } else if (loop) {
            delayTimeout = setTimeout(() => setIsDeleting(true), delay);
          }
        } else {
          if (displayText.length > 0) {
            setDisplayText((prev) => prev.slice(0, -1));
          } else {
            setIsDeleting(false);
            setCurrentIndex(0);
            setTextArrayIndex((prev) => (prev + 1) % textArray.length);
          }
        }
      },
      isDeleting ? deleteSpeed : speed,
    );

    return () => {
      clearTimeout(timeout);
      if (delayTimeout) clearTimeout(delayTimeout);
    };
  }, [
    currentIndex,
    isDeleting,
    currentText,
    loop,
    speed,
    deleteSpeed,
    delay,
    displayText,
    text,
    textArray.length,
    prefersReducedMotion,
  ]);

  if (prefersReducedMotion) {
    return <span className={className}>{currentText}</span>;
  }

  return (
    <span className={className}>
      {displayText}
      <span className="animate-pulse">{cursor}</span>
    </span>
  );
}

const labelVariants = cva(
  "text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
);

const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root> &
  VariantProps<typeof labelVariants>
>(({ className, ...props }, ref) => (
  <LabelPrimitive.Root
    className={cn(labelVariants(), className)}
    {...props}
    ref={ref}
  />
));
Label.displayName = LabelPrimitive.Root.displayName;

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-[#4f46e5] text-white hover:bg-[#4338ca] shadow-md shadow-[#6071e4]/20 border border-transparent font-medium",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline: "border border-white/20 bg-[#121215] text-white hover:bg-[#6071e4]/15 hover:border-[#6071e4] hover:text-white shadow-sm font-medium",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "bg-transparent text-white/80 hover:bg-white/10 hover:text-white",
        link: "bg-transparent border-0 text-[#93a6ff] hover:text-[#c7d2fe] underline-offset-4 hover:underline p-0 h-auto font-medium shadow-none focus-visible:ring-2 focus-visible:ring-[#93a6ff]",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-12 rounded-md px-6",
        icon: "h-8 w-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  }
);
Button.displayName = "Button";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-10 w-full rounded-lg border border-white/25 bg-[#0d0d10] px-3.5 py-2 text-base md:text-sm text-white shadow-sm transition-colors placeholder:text-white/55 focus-visible:border-[#93a6ff] focus-visible:ring-2 focus-visible:ring-[#93a6ff] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export interface PasswordInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}
const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ className, label, ...props }, ref) => {
    const id = useId();
    const [showPassword, setShowPassword] = useState(false);
    const togglePasswordVisibility = () => setShowPassword((prev) => !prev);
    return (
      <div className="grid w-full items-center gap-2">
        {label && <Label htmlFor={id} className="text-white">{label}</Label>}
        <div className="relative">
          <Input id={id} type={showPassword ? "text" : "password"} className={cn("pe-10", className)} ref={ref} {...props} />
          <button
            type="button"
            onClick={togglePasswordVisibility}
            className="absolute inset-y-0 end-0 flex h-full w-10 items-center justify-center bg-transparent border-0 text-white/70 transition-colors hover:text-white focus-visible:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded-md disabled:pointer-events-none disabled:opacity-50 cursor-pointer shadow-none"
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? (<EyeOff className="size-4" aria-hidden="true" />) : (<Eye className="size-4" aria-hidden="true" />)}
          </button>
        </div>
      </div>
    );
  }
);
PasswordInput.displayName = "PasswordInput";

export function validateStrongPassword(pw: string): string | null {
  if (pw.length < 12) {
    return "Password must be at least 12 characters long.";
  }
  const hasLower = /[a-z]/.test(pw);
  const hasUpper = /[A-Z]/.test(pw);
  const hasDigit = /\d/.test(pw);
  const hasSymbol = /[^A-Za-z0-9]/.test(pw);
  const classes = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  if (classes < 3) {
    return "Password must include at least 3 of: uppercase, lowercase, number, and symbol.";
  }
  return null;
}

export function getSafeAuthErrorMessage(err: { message?: string; status?: number } | null | undefined, fallback: string): string {
  const raw = String(err?.message || "").toLowerCase();
  if (raw.includes("captcha")) {
    return "Security verification failed. Please complete the check and try again.";
  }
  if (raw.includes("rate limit") || err?.status === 429) {
    const retryMatch = raw.match(/(\d+)\s*(?:s|sec|secs|second|seconds)\b/);
    if (retryMatch) {
      return `Too many requests. Please wait ${retryMatch[1]}s and try again.`;
    }
    return "Too many authentication attempts. Please wait a minute and try again.";
  }
  if (raw.includes("expired") || raw.includes("otp_expired")) {
    return "This verification code has expired. Request a new code and try again.";
  }
  if (raw.includes("invalid") && (raw.includes("token") || raw.includes("otp"))) {
    return "Invalid verification code. Please check the digits and try again.";
  }
  if (raw.includes("invalid login credentials")) {
    return "Invalid email or password. Please verify your credentials and try again.";
  }
  if (raw.includes("email not confirmed")) {
    return "Please verify your email address from your inbox before signing in.";
  }
  if (raw.includes("weak password") || raw.includes("password should be")) {
    return "Please choose a stronger password (minimum 12 characters with mixed characters).";
  }
  if (raw.includes("user already registered") || raw.includes("already been registered")) {
    return "Unable to complete sign up with those credentials. If you already registered, try signing in or resetting your password.";
  }
  if (raw.includes("signups not allowed")) {
    return "New account sign-ups are currently paused. Existing accounts can still sign in.";
  }
  if (raw.includes("reauthentication")) {
    return "For security, please sign in again or verify an email code before updating your password.";
  }
  if (raw.includes("new password should be different") || raw.includes("same_password")) {
    return "Choose a new password that is different from your current password.";
  }
  return fallback;
}

export function getRedirectUrl() {
  if (typeof window === "undefined") return undefined;
  return `${window.location.origin}/`;
}

export function GoogleMarkIcon({ className = "mr-2 h-4 w-4 shrink-0" }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
    </svg>
  );
}

type EmailAuthMode = "new" | "password" | "google_only" | "otp_only" | "unconfirmed";

type EmailAuthState = {
  exists: boolean | null;
  mode: EmailAuthMode;
  hasGoogle: boolean;
  hasPassword: boolean;
  checked: boolean;
};

function AuthAccountNoticeCard({
  icon,
  title,
  message,
}: {
  icon: React.ReactNode;
  title: string;
  message: string;
}) {
  return (
    <div role="status" className="auth-provider-notice flex items-start gap-3 rounded-xl px-3.5 py-3 text-left">
      <span className="auth-provider-notice-badge mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full">
        {icon}
      </span>
      <div className="grid gap-0.5">
        <p className="auth-provider-notice-title m-0 text-xs font-semibold tracking-tight">{title}</p>
        <p className="auth-provider-notice-text m-0 text-[11.5px] leading-relaxed">{message}</p>
      </div>
    </div>
  );
}

const AUTH_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function AuthSlideTransition({
  motionKey,
  direction = 1,
  children,
}: {
  motionKey: string;
  direction?: 1 | -1;
  children: React.ReactNode;
}) {
  const prefersReducedMotion = useReducedMotion();
  const offset = prefersReducedMotion ? 0 : 18 * direction;
  const duration = prefersReducedMotion ? 0 : 0.22;

  return (
    <AnimatePresence mode="wait" initial={false} custom={direction}>
      <motion.div
        key={motionKey}
        custom={direction}
        initial={{ opacity: 0, x: offset }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -offset }}
        transition={{ duration, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

function EmailStepField({
  emailId,
  email,
  onEmailChange,
  label = "Email",
  placeholder = "m@example.com",
  disabled = false,
  submitLabel = "Continue",
  middleSlot,
}: {
  emailId: string;
  email: string;
  onEmailChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  submitLabel?: string;
  middleSlot?: React.ReactNode;
}) {
  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor={emailId} className="text-white">{label}</Label>
        <Input
          id={emailId}
          name="email"
          type="email"
          value={email}
          onChange={(e) => onEmailChange(e.target.value)}
          placeholder={placeholder}
          required
          disabled={disabled}
          autoComplete="email"
        />
      </div>
      {middleSlot}
      <ButtonWithIcon type="submit" disabled={disabled} className="w-full">
        {submitLabel}
      </ButtonWithIcon>
    </>
  );
}

function SelectedEmailBar({
  email,
  onChangeEmail,
  disabled = false,
}: {
  email: string;
  onChangeEmail?: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="auth-email-chip flex items-center justify-between gap-2 rounded-lg border border-white/20 bg-white/5 px-3 py-2 text-xs text-white">
      <span className="truncate font-medium" title={email}>
        {email}
      </span>
      {onChangeEmail ? (
        <button
          type="button"
          disabled={disabled}
          onClick={onChangeEmail}
          className="shrink-0 bg-transparent border-0 p-0 text-xs font-semibold text-[#93a6ff] hover:text-[#c7d2fe] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer"
        >
          Change
        </button>
      ) : (
        <span className="shrink-0 text-[11px] font-semibold text-emerald-300">
          Verified
        </span>
      )}
    </div>
  );
}

export function SignInForm({
  onForgotPassword,
  onUseEmailOtp,
  onGoogleSignIn,
  googleLoading = false,
  onSwitchToSignUp,
  initialEmail = "",
  initialStep = "email",
  initialMode = "password",
  initialHasGoogle = false,
  onSuccess,
  onStepChange,
  onEmailCommitted,
  heading = "Sign in to your account",
  subtitle = "Use email or Google to continue",
  detailsSubtitle = "Enter your password to sign in",
  emailLabel = "Email",
  emailPlaceholder = "m@example.com",
  forgotLabel = "Forgot password?",
  hideHeader = false,
}: {
  onForgotPassword: () => void;
  onUseEmailOtp?: () => void;
  onGoogleSignIn?: () => void;
  googleLoading?: boolean;
  onSwitchToSignUp?: (email: string) => void;
  initialEmail?: string;
  initialStep?: "email" | "details";
  initialMode?: EmailAuthMode;
  initialHasGoogle?: boolean;
  onSuccess?: () => void;
  onStepChange?: (step: "email" | "details") => void;
  onEmailCommitted?: (email: string) => void;
  heading?: string;
  subtitle?: string;
  detailsSubtitle?: string;
  emailLabel?: string;
  emailPlaceholder?: string;
  forgotLabel?: string;
  hideHeader?: boolean;
}) {
  const {
    configured,
    authError,
    clearAuthError,
    registrationOpen: ctxRegOpen,
    signinOpen: ctxSigninOpen,
    signupOpen: ctxSignupOpen,
    registrationStatusLoading: ctxRegLoading,
    registrationStatusError,
    refreshRegistrationStatus,
  } = useAuth();
  const registrationOpen = typeof ctxRegOpen === "boolean" ? ctxRegOpen : isRegistrationOpen();
  const signinOpen = typeof ctxSigninOpen === "boolean" ? ctxSigninOpen : true;
  const signupOpen = typeof ctxSignupOpen === "boolean" ? ctxSignupOpen : isRegistrationOpen();
  const showSigninPausedNotice = !hideHeader && !ctxRegLoading && !signinOpen;
  const showRegClosedNotice = !hideHeader && !ctxRegLoading && !registrationStatusError && signinOpen && !registrationOpen;
  const showRegStatusErrorNotice = !hideHeader && Boolean(registrationStatusError);
  const signinLocked = !hideHeader && (Boolean(ctxRegLoading) || !signinOpen);
  const emailId = useId();
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    preloadTurnstileScript();
    return () => { mountedRef.current = false; };
  }, []);
  const [step, setStep] = useState<"email" | "details">(initialStep);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [signInMode, setSignInMode] = useState<EmailAuthMode>(initialMode);
  const [accountState, setAccountState] = useState<EmailAuthState | null>(
    initialStep === "details"
      ? { exists: true, mode: initialMode, hasGoogle: initialHasGoogle, hasPassword: initialMode === "password", checked: true }
      : null,
  );
  const [checkingProvider, setCheckingProvider] = useState(false);
  const emailCheckTurnstile = useSmartTurnstile();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const displayError = errorMsg || authError;

  const updateStep = (next: "email" | "details") => {
    setStep(next);
    onStepChange?.(next);
  };

  const executeSignInEmailCheck = async (cleanEmail: string, resolvedToken: string) => {
    setCheckingProvider(true);
    try {
      const res = (await fetchAuthSignInMode(cleanEmail, resolvedToken)) as EmailAuthState & {
        captchaError?: string;
      };
      if (!mountedRef.current) return;
      if (res?.captchaError) {
        setErrorMsg(res.captchaError);
        return;
      }
      setAccountState(res);
      setSignInMode(res?.mode || "password");
      updateStep("details");
    } finally {
      if (mountedRef.current) {
        setCheckingProvider(false);
        emailCheckTurnstile.reset();
      }
    }
  };

  const handleSignIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || checkingProvider || emailCheckTurnstile.waitingForVerification) return;
    setErrorMsg(null);
    clearAuthError?.();
    if (signinLocked) {
      setErrorMsg(
        ctxRegLoading
          ? "Checking sign-in status..."
          : "Participant sign-in is currently paused. Staff members can use Admin Login.",
      );
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (step === "email") {
      if (!AUTH_EMAIL_PATTERN.test(cleanEmail)) {
        setErrorMsg("Enter a valid email address.");
        return;
      }
      setEmail(cleanEmail);
      onEmailCommitted?.(cleanEmail);
      if (!canCheckAuthSignInMode()) {
        setAccountState(null);
        setSignInMode("password");
        updateStep("details");
        return;
      }
      emailCheckTurnstile.ensureVerifiedOrQueue(
        (resolvedToken) => void executeSignInEmailCheck(cleanEmail, resolvedToken),
        (msg) => setErrorMsg(msg),
      );
      return;
    }
    if (!configured || !supabase) {
      setErrorMsg("Authentication service is currently unavailable. Please try again later.");
      return;
    }
    if (!cleanEmail || !password) {
      setErrorMsg("Enter both email and password.");
      return;
    }
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (!mountedRef.current) return;
      if (error) {
        setErrorMsg(getSafeAuthErrorMessage(error, "Invalid email or password."));
        return;
      }
      onSuccess?.();
    } catch {
      if (mountedRef.current) {
        setErrorMsg("Unable to sign in right now. Please try again.");
      }
    } finally {
      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  return (
    <form onSubmit={handleSignIn} autoComplete="on" className="flex flex-col gap-3.5">
      {!hideHeader && (
        <div className="flex flex-col items-center gap-1 text-center">
          <h1 className="text-[1.35rem] sm:text-2xl font-bold tracking-tight text-white">{heading}</h1>
          <p className="text-balance text-xs sm:text-sm text-white/75">
            {step === "email"
              ? subtitle
              : signInMode === "google_only"
                ? "This account uses Google Sign-In"
                : signInMode === "otp_only"
                  ? "Sign in with a one-time email code"
                  : signInMode === "new" && accountState?.checked
                    ? "No account found for this email"
                    : detailsSubtitle}
          </p>
        </div>
      )}
      {registrationStatusError && (
        <div role="status" className="rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200 flex items-center justify-between gap-2">
          <span>{registrationStatusError}</span>
          {refreshRegistrationStatus && (
            <button
              type="button"
              disabled={Boolean(ctxRegLoading)}
              onClick={() => void refreshRegistrationStatus()}
              className="shrink-0 rounded border border-red-400/40 px-2 py-1 text-[11px] font-medium text-red-100 hover:bg-red-900/50 cursor-pointer disabled:opacity-60"
            >
              {ctxRegLoading ? "Retrying..." : "Retry"}
            </button>
          )}
        </div>
      )}
      {showSigninPausedNotice && (
        <div role="status" className="auth-closed-notice rounded-lg border border-amber-400/40 bg-amber-950/50 px-3 py-2 text-xs text-amber-100 text-center">
          Participant sign-in is currently paused. Staff members can still sign in via Admin Login.
        </div>
      )}
      {showRegStatusErrorNotice && (
        <div role="status" className="rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200 flex items-center justify-between gap-2">
          <span>{registrationStatusError}</span>
          {refreshRegistrationStatus && (
            <button
              type="button"
              disabled={Boolean(ctxRegLoading)}
              onClick={() => void refreshRegistrationStatus()}
              className="shrink-0 rounded border border-red-400/40 px-2 py-1 text-[11px] font-medium text-red-100 hover:bg-red-900/50 cursor-pointer disabled:opacity-60"
            >
              {ctxRegLoading ? "Retrying..." : "Retry"}
            </button>
          )}
        </div>
      )}
      {showRegClosedNotice && (
        <div role="status" className="auth-closed-notice rounded-lg border border-amber-400/40 bg-amber-950/50 px-3 py-2 text-xs text-amber-100 text-center">
          Registrations open soon. Existing staff and registered accounts can still sign in below.
        </div>
      )}
      {displayError && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200">
          {displayError}
        </div>
      )}
      <div className="grid gap-4">
        <AuthSlideTransition
          motionKey={step}
          direction={step === "details" ? 1 : -1}
        >
          <div className="grid gap-4">
            {step === "email" ? (
              <EmailStepField
                emailId={emailId}
                email={email}
                onEmailChange={setEmail}
                label={emailLabel}
                placeholder={emailPlaceholder}
                disabled={signinLocked || checkingProvider || emailCheckTurnstile.waitingForVerification}
                submitLabel={
                  emailCheckTurnstile.waitingForVerification
                    ? "Verifying security..."
                    : checkingProvider
                      ? "Checking..."
                      : "Continue"
                }
                middleSlot={
                  <TurnstileWidget
                    action="provider_check"
                    resetKey={emailCheckTurnstile.resetKey}
                    onToken={emailCheckTurnstile.setToken}
                    onStatusChange={emailCheckTurnstile.setStatus}
                    onRetry={() => setErrorMsg(null)}
                    className="flex justify-center"
                  />
                }
              />
            ) : (
              <>
                <SelectedEmailBar
                  email={email}
                  onChangeEmail={() => {
                    setErrorMsg(null);
                    setPassword("");
                    setAccountState(null);
                    setSignInMode("password");
                    updateStep("email");
                  }}
                />
                {signInMode === "google_only" ? (
                  <div className="grid gap-3">
                    <AuthAccountNoticeCard
                      icon={<GoogleMarkIcon className="h-3.5 w-3.5" />}
                      title="Google Sign-In account"
                      message="This account was created with Google and does not have a password set yet."
                    />
                    {onGoogleSignIn && (
                      <Button
                        variant="outline"
                        type="button"
                        disabled={googleLoading || signinLocked}
                        onClick={onGoogleSignIn}
                        className="h-10 w-full rounded-lg bg-[#111114] border-white/25 hover:border-[#93a6ff]/60 hover:bg-white/5 text-white font-medium flex items-center justify-center gap-2.5 transition-all cursor-pointer"
                      >
                        <GoogleMarkIcon className="h-4 w-4 shrink-0" />
                        <span>{googleLoading ? "Redirecting to Google..." : "Continue with Google"}</span>
                      </Button>
                    )}
                    {onUseEmailOtp && (
                      <button
                        type="button"
                        onClick={onUseEmailOtp}
                        className="bg-transparent border-0 p-0 text-xs text-[#93a6ff] hover:text-[#c7d2fe] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer text-center"
                      >
                        Or sign in &amp; set a password via email code
                      </button>
                    )}
                  </div>
                ) : signInMode === "otp_only" ? (
                  <div className="grid gap-3">
                    <AuthAccountNoticeCard
                      icon={<Mail className="h-3.5 w-3.5" aria-hidden="true" />}
                      title="Passwordless email account"
                      message="This account does not have a password set yet. Sign in with an email verification code to continue."
                    />
                    {onUseEmailOtp && (
                      <ButtonWithIcon type="button" onClick={onUseEmailOtp} disabled={signinLocked} className="w-full justify-between">
                        Use email code instead
                      </ButtonWithIcon>
                    )}
                    <button
                      type="button"
                      onClick={() => setSignInMode("password")}
                      className="bg-transparent border-0 p-0 text-xs text-[#93a6ff] hover:text-[#c7d2fe] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer text-center"
                    >
                      Enter password instead
                    </button>
                  </div>
                ) : signInMode === "new" && accountState?.checked ? (
                  <div className="grid gap-3">
                    <AuthAccountNoticeCard
                      icon={<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                      title="No account found"
                      message={
                        signupOpen
                          ? "No account is registered with this email yet. Create a new account or sign in with Google."
                          : "No existing account was found for this email address."
                      }
                    />
                    {signupOpen && onSwitchToSignUp && (
                      <ButtonWithIcon
                        type="button"
                        onClick={() => onSwitchToSignUp(email)}
                        disabled={signinLocked}
                        className="w-full justify-between"
                      >
                        Create an account
                      </ButtonWithIcon>
                    )}
                    {onGoogleSignIn && (
                      <Button
                        variant="outline"
                        type="button"
                        disabled={googleLoading || signinLocked}
                        onClick={onGoogleSignIn}
                        className="h-10 w-full rounded-lg bg-[#111114] border-white/25 hover:border-[#93a6ff]/60 hover:bg-white/5 text-white font-medium flex items-center justify-center gap-2.5 transition-all cursor-pointer"
                      >
                        <GoogleMarkIcon className="h-4 w-4 shrink-0" />
                        <span>{googleLoading ? "Redirecting to Google..." : "Continue with Google"}</span>
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSignInMode("password")}
                      className="bg-transparent border-0 p-0 text-xs text-[#93a6ff] hover:text-[#c7d2fe] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer text-center"
                    >
                      Try password sign-in anyway
                    </button>
                  </div>
                ) : (
                  <>
                    <PasswordInput
                      name="password"
                      label="Password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoFocus
                      autoComplete="current-password"
                      placeholder="Password"
                    />
                    <div className={cn("flex items-center gap-2", onUseEmailOtp ? "justify-between" : "justify-end")}>
                      {onUseEmailOtp && (
                        <button
                          type="button"
                          onClick={onUseEmailOtp}
                          className="bg-transparent border-0 p-0 text-xs text-[#93a6ff] hover:text-[#c7d2fe] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer"
                        >
                          Use email code instead
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onForgotPassword}
                        className="bg-transparent border-0 p-0 text-xs text-[#93a6ff] hover:text-[#c7d2fe] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer"
                      >
                        {forgotLabel}
                      </button>
                    </div>
                    <div className="mt-1 flex justify-center">
                      <ButtonWithIcon type="submit" disabled={submitting || signinLocked} className="w-full justify-between">
                        {submitting ? "Signing In..." : "Sign In"}
                      </ButtonWithIcon>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        </AuthSlideTransition>
      </div>
    </form>
  );
}

const OTP_RESEND_COOLDOWN_SECONDS = 60;
const MAX_OTP_VERIFY_ATTEMPTS = 5;
const OTP_CODE_PATTERN = /^\d{6,10}$/;

function SignUpForm({
  onStepChange,
  onSuccess,
  onUseEmailOtp,
  onGoogleSignIn,
  googleLoading = false,
  onSwitchToSignIn,
  onForgotPassword,
  initialEmail = "",
  initialStep = "email",
}: {
  onStepChange?: (step: "email" | "details") => void;
  onSuccess?: () => void;
  onUseEmailOtp?: (email?: string) => void;
  onGoogleSignIn?: () => void;
  googleLoading?: boolean;
  onSwitchToSignIn?: (email: string, state: EmailAuthState) => void;
  onForgotPassword?: (email: string) => void;
  initialEmail?: string;
  initialStep?: "email" | "details";
}) {
  const {
    configured,
    authError,
    clearAuthError,
    registrationOpen: ctxRegOpen,
    signupOpen: ctxSignupOpen,
    registrationStatusLoading: ctxRegLoading,
    registrationStatusError,
    refreshRegistrationStatus,
  } = useAuth();
  const { isLight } = useTheme();
  const fullNameId = useId();
  const emailId = useId();
  const codeId = useId();
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    preloadTurnstileScript();
    return () => { mountedRef.current = false; };
  }, []);
  const [step, setStep] = useState<"email" | "existing" | "details" | "code">(initialStep);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [checkingAccount, setCheckingAccount] = useState(false);
  const [existingAuth, setExistingAuth] = useState<EmailAuthState | null>(null);
  const emailCheckTurnstile = useSmartTurnstile();
  const signupTurnstile = useSmartTurnstile();
  const resendTurnstile = useSmartTurnstile();
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [existingAccountHint, setExistingAccountHint] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const displayError = errorMsg || authError;

  useEffect(() => {
    if (step === "code") {
      codeInputRef.current?.focus();
    }
  }, [step]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const updateStep = (next: "email" | "existing" | "details" | "code") => {
    setStep(next);
    onStepChange?.(next === "email" ? "email" : "details");
  };

  const registrationOpen = typeof ctxRegOpen === "boolean" ? ctxRegOpen : isRegistrationOpen();
  const signupOpen = typeof ctxSignupOpen === "boolean" ? ctxSignupOpen : isRegistrationOpen();
  const showClosedNotice = !ctxRegLoading && !registrationStatusError && !signupOpen;
  const signupLocked = Boolean(ctxRegLoading || registrationStatusError) || !signupOpen;

  const executeSignUp = async (cleanEmail: string, resolvedCaptchaToken: string) => {
    setSubmitting(true);
    try {
      const { data, error } = await supabase!.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: getRedirectUrl(),
          ...(resolvedCaptchaToken ? { captchaToken: resolvedCaptchaToken } : {}),
        },
      });
      if (!mountedRef.current) return;
      if (error) {
        if (error.status === 429 || String(error.message || "").toLowerCase().includes("rate limit")) {
          const waitSecs = parseRetryAfterSeconds(error, OTP_RESEND_COOLDOWN_SECONDS);
          setAuthRateCooldown(`signup:${cleanEmail}`, waitSecs);
          setCooldown(waitSecs);
        }
        setErrorMsg(getSafeAuthErrorMessage(error, "Registration could not be completed."));
        return;
      }
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setExistingAccountHint(true);
        setErrorMsg(
          "An account with this email may already exist (for example via Google or Email Code). Sign in with that method or use Email Code to set a password.",
        );
        return;
      }
      if (data?.user && !data.session) {
        setCode("");
        setFailedAttempts(0);
        setAuthRateCooldown(`signup:${cleanEmail}`, OTP_RESEND_COOLDOWN_SECONDS);
        setCooldown(OTP_RESEND_COOLDOWN_SECONDS);
        setInfoMsg("We sent a verification code to your email.");
        updateStep("code");
      } else {
        setInfoMsg("Account created and signed in.");
        onSuccess?.();
      }
    } catch {
      if (mountedRef.current) {
        setErrorMsg("Unable to create account right now. Please try again.");
      }
    } finally {
      if (mountedRef.current) {
        setSubmitting(false);
        signupTurnstile.reset();
      }
    }
  };

  const executeSignUpEmailCheck = async (cleanEmail: string, resolvedToken: string) => {
    setCheckingAccount(true);
    try {
      const res = (await fetchAuthSignInMode(cleanEmail, resolvedToken)) as EmailAuthState & {
        captchaError?: string;
      };
      if (!mountedRef.current) return;
      if (res?.captchaError) {
        setErrorMsg(res.captchaError);
        return;
      }
      if (res.checked && res.exists) {
        setExistingAuth(res);
        updateStep("existing");
        return;
      }
      setExistingAuth(null);
      updateStep("details");
    } finally {
      if (mountedRef.current) {
        setCheckingAccount(false);
        emailCheckTurnstile.reset();
      }
    }
  };

  const handleSignUp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || checkingAccount || emailCheckTurnstile.waitingForVerification || signupTurnstile.waitingForVerification) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setExistingAccountHint(false);
    clearAuthError?.();
      if (!signupOpen || ctxRegLoading || registrationStatusError) {
        setErrorMsg(
          ctxRegLoading
            ? "Checking sign-up status..."
          : registrationStatusError ||
    (registrationOpen
      ? "New account sign-ups are currently paused."
      : "Registrations open soon."),
      );
  return;
}
const cleanEmail = email.trim().toLowerCase();
if (step === "email") {
  if (!AUTH_EMAIL_PATTERN.test(cleanEmail)) {
    setErrorMsg("Enter a valid email address.");
    return;
  }
  setEmail(cleanEmail);
  if (!canCheckAuthSignInMode()) {
    setExistingAuth(null);
    updateStep("details");
    return;
  }
  emailCheckTurnstile.ensureVerifiedOrQueue(
    (resolvedToken) => void executeSignUpEmailCheck(cleanEmail, resolvedToken),
    (msg) => setErrorMsg(msg),
  );
  return;
}
const pwErr = validateStrongPassword(password);
if (pwErr) {
  setErrorMsg(pwErr);
  return;
}
if (password !== confirmPassword) {
  setErrorMsg("Passwords do not match.");
  return;
}
if (!configured || !supabase) {
  setErrorMsg("Authentication service is currently unavailable. Please try again later.");
  return;
}
const persistedCooldown = getAuthRateCooldownSeconds(`signup:${cleanEmail}`);
if (persistedCooldown > 0) {
  setCooldown(persistedCooldown);
  setErrorMsg(`Please wait ${persistedCooldown}s before requesting another verification email.`);
  return;
}
signupTurnstile.ensureVerifiedOrQueue(
  (resolvedToken) => void executeSignUp(cleanEmail, resolvedToken),
  (msg) => setErrorMsg(msg),
);
  };

const handleVerifySignupCode = async (event: React.FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  if (submitting) return;
  setErrorMsg(null);
  setInfoMsg(null);
  setExistingAccountHint(false);
  clearAuthError?.();
    if (!signupOpen || ctxRegLoading || registrationStatusError) {
      setErrorMsg(
        ctxRegLoading
          ? "Checking sign-up status..."
          : registrationStatusError ||
  (registrationOpen
    ? "New account sign-ups are currently paused."
    : "Registrations open soon."),
      );
return;
    }
if (failedAttempts >= MAX_OTP_VERIFY_ATTEMPTS) {
  setErrorMsg("Too many incorrect code attempts. Request a new code to continue.");
  return;
}
if (!configured || !supabase) {
  setErrorMsg("Authentication service is currently unavailable. Please try again later.");
  return;
}
const cleanCode = code.replace(/\s+/g, "").trim();
if (!OTP_CODE_PATTERN.test(cleanCode)) {
  setErrorMsg("Enter the 6 to 10-digit code from your email.");
  return;
}
setSubmitting(true);
try {
  const { error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: cleanCode,
    type: "signup",
  });
  if (!mountedRef.current) return;
  if (error) {
    const nextAttempts = failedAttempts + 1;
    setFailedAttempts(nextAttempts);
    setCode("");
    if (nextAttempts >= MAX_OTP_VERIFY_ATTEMPTS) {
      setErrorMsg("Too many incorrect code attempts. Request a new code to continue.");
    } else {
      setErrorMsg(getSafeAuthErrorMessage(error, "Verification failed. Check your code and try again."));
    }
    codeInputRef.current?.focus();
    return;
  }
  onSuccess?.();
} catch {
  if (mountedRef.current) {
    setCode("");
    setErrorMsg("Verification failed. Please try again.");
  }
} finally {
  if (mountedRef.current) {
    setSubmitting(false);
  }
}
  };

const executeResendSignupCode = async (cleanEmail: string, resolvedCaptchaToken: string) => {
  setSubmitting(true);
  try {
    const { error } = await supabase!.auth.resend({
      type: "signup",
      email: cleanEmail,
      ...(resolvedCaptchaToken ? { options: { captchaToken: resolvedCaptchaToken } } : {}),
    });
    if (!mountedRef.current) return;
    if (error) {
      if (error.status === 429 || String(error.message || "").toLowerCase().includes("rate limit")) {
        const waitSecs = parseRetryAfterSeconds(error, OTP_RESEND_COOLDOWN_SECONDS);
        setAuthRateCooldown(`signup:${cleanEmail}`, waitSecs);
        setCooldown(waitSecs);
      }
      setErrorMsg(getSafeAuthErrorMessage(error, "Unable to resend verification code. Please try again."));
      return;
    }
    setCode("");
    setFailedAttempts(0);
    setAuthRateCooldown(`signup:${cleanEmail}`, OTP_RESEND_COOLDOWN_SECONDS);
    setCooldown(OTP_RESEND_COOLDOWN_SECONDS);
    setInfoMsg("A new verification code has been sent to your email.");
  } catch {
    if (mountedRef.current) {
      setErrorMsg("Unable to resend verification code. Please try again.");
    }
  } finally {
    if (mountedRef.current) {
      setSubmitting(false);
      resendTurnstile.reset();
    }
  }
};

const handleResendSignupCode = async () => {
  if (submitting || resendTurnstile.waitingForVerification || cooldown > 0 || signupLocked) return;
  setErrorMsg(null);
  setInfoMsg(null);
  setExistingAccountHint(false);
  clearAuthError?.();
  if (!configured || !supabase) {
    setErrorMsg("Authentication service is currently unavailable. Please try again later.");
    return;
  }
  const cleanEmail = email.trim().toLowerCase();
  const persistedCooldown = getAuthRateCooldownSeconds(`signup:${cleanEmail}`);
  if (persistedCooldown > 0) {
    setCooldown(persistedCooldown);
    setErrorMsg(`Please wait ${persistedCooldown}s before requesting another code.`);
    return;
  }
  resendTurnstile.ensureVerifiedOrQueue(
    (resolvedToken) => void executeResendSignupCode(cleanEmail, resolvedToken),
    (msg) => setErrorMsg(msg),
  );
};

const handleUseDifferentEmail = () => {
  setErrorMsg(null);
  setInfoMsg(null);
  setExistingAccountHint(false);
  setCode("");
  setFailedAttempts(0);
  setCooldown(0);
  updateStep("email");
};

const isLockedOut = failedAttempts >= MAX_OTP_VERIFY_ATTEMPTS;

return (
  <form onSubmit={step === "code" ? handleVerifySignupCode : handleSignUp} autoComplete="on" className="flex flex-col gap-3.5">
    <div className="flex flex-col items-center gap-1 text-center">
      <h1 className="text-[1.35rem] sm:text-2xl font-bold tracking-tight text-white">
        {step === "code"
          ? "Verify your email"
          : step === "existing"
            ? "Account already exists"
            : "Create an account"}
      </h1>
      <p className="text-balance text-xs sm:text-sm text-white/75">
        {step === "email"
          ? "Use email or Google to continue"
          : step === "existing"
            ? existingAuth?.mode === "google_only"
              ? "Continue with Google to access your account"
              : "Sign in to your existing Technoriti account"
            : step === "details"
              ? "Complete your profile and password to finish"
              : "Enter the verification code sent to your inbox"}
      </p>
    </div>
      { registrationStatusError && (
        <div role="status" className="rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200 flex items-center justify-between gap-2">
          <span>{registrationStatusError}</span>
          {refreshRegistrationStatus && (
            <button
              type="button"
              disabled={Boolean(ctxRegLoading)}
              onClick={() => void refreshRegistrationStatus()}
              className="shrink-0 rounded border border-red-400/40 px-2 py-1 text-[11px] font-medium text-red-100 hover:bg-red-900/50 cursor-pointer disabled:opacity-60"
            >
              {ctxRegLoading ? "Retrying..." : "Retry"}
            </button>
          )}
        </div>
      )}
    {showClosedNotice && (
      <div role="status" className="auth-closed-notice rounded-lg border border-amber-400/40 bg-amber-950/50 px-3 py-2 text-xs text-amber-100 text-center">
        {registrationOpen
          ? "New account sign-ups are currently paused. Please check back soon."
          : "Registrations open soon. Account sign-up will unlock when registration opens."}
      </div>
    )}
    {displayError && (
      <div role="alert" className="rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200">
        <p className="m-0">{displayError}</p>
        {existingAccountHint && onUseEmailOtp && (
          <button
            type="button"
            onClick={() => onUseEmailOtp(email.trim().toLowerCase())}
            className="mt-2 inline-block bg-transparent border-0 p-0 text-xs font-semibold text-[#93a6ff] hover:text-[#c7d2fe] underline underline-offset-2 cursor-pointer"
          >
            Sign in / Set password with email code →
          </button>
        )}
      </div>
    )}
    {infoMsg && (
      <div role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-200">
        {infoMsg}
      </div>
    )}
    <div className="grid gap-3.5">
      <AuthSlideTransition
        motionKey={step}
        direction={step === "details" || step === "existing" ? 1 : -1}
      >
        <div className="grid gap-3.5">
          {step === "email" ? (
            <EmailStepField
              emailId={emailId}
              email={email}
              onEmailChange={setEmail}
              disabled={signupLocked || checkingAccount || emailCheckTurnstile.waitingForVerification}
              submitLabel={
                emailCheckTurnstile.waitingForVerification
                  ? "Verifying security..."
                  : checkingAccount
                    ? "Checking..."
                    : "Continue"
              }
              middleSlot={
                <TurnstileWidget
                  action="provider_check"
                  resetKey={emailCheckTurnstile.resetKey}
                  onToken={emailCheckTurnstile.setToken}
                  onStatusChange={emailCheckTurnstile.setStatus}
                  onRetry={() => setErrorMsg(null)}
                  className="flex justify-center"
                />
              }
            />
          ) : step === "existing" ? (
            <>
              <SelectedEmailBar
                email={email}
                onChangeEmail={() => {
                  setErrorMsg(null);
                  setInfoMsg(null);
                  setExistingAuth(null);
                  updateStep("email");
                }}
              />
              {existingAuth?.mode === "google_only" ? (
                <div className="grid gap-3">
                  <AuthAccountNoticeCard
                    icon={<GoogleMarkIcon className="h-3.5 w-3.5" />}
                    title="Already registered with Google"
                    message="This email is already linked to a Google account and does not have a password set yet."
                  />
                  {onGoogleSignIn && (
                    <Button
                      variant="outline"
                      type="button"
                      disabled={googleLoading}
                      onClick={onGoogleSignIn}
                      className="h-10 w-full rounded-lg bg-[#111114] border-white/25 hover:border-[#93a6ff]/60 hover:bg-white/5 text-white font-medium flex items-center justify-center gap-2.5 transition-all cursor-pointer"
                    >
                      <GoogleMarkIcon className="h-4 w-4 shrink-0" />
                      <span>{googleLoading ? "Redirecting to Google..." : "Continue with Google"}</span>
                    </Button>
                  )}
                  {onUseEmailOtp && (
                    <button
                      type="button"
                      onClick={() => onUseEmailOtp(email)}
                      className="bg-transparent border-0 p-0 text-xs text-[#93a6ff] hover:text-[#c7d2fe] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer text-center"
                    >
                      Or sign in &amp; set a password via email code
                    </button>
                  )}
                </div>
              ) : existingAuth?.mode === "otp_only" ? (
                <div className="grid gap-3">
                  <AuthAccountNoticeCard
                    icon={<Mail className="h-3.5 w-3.5" aria-hidden="true" />}
                    title="Account already registered"
                    message="This email is already registered without a password. Verify via email code to sign in and set a password."
                  />
                  {onUseEmailOtp && (
                    <ButtonWithIcon type="button" onClick={() => onUseEmailOtp(email)} className="w-full justify-between">
                      Sign in / Set password with email code
                    </ButtonWithIcon>
                  )}
                </div>
              ) : (
                <div className="grid gap-3">
                  <AuthAccountNoticeCard
                    icon={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                    title="Account already registered"
                    message={
                      existingAuth?.hasGoogle
                        ? "This email already has a Technoriti account (Password & Google). Sign in to continue."
                        : "An account with this email already exists. Please sign in with your password instead."
                    }
                  />
                  {onSwitchToSignIn && (
                    <ButtonWithIcon
                      type="button"
                      onClick={() =>
                        onSwitchToSignIn(
                          email,
                          existingAuth || {
                            exists: true,
                            mode: "password",
                            hasGoogle: false,
                            hasPassword: true,
                            checked: true,
                          },
                        )
                      }
                      className="w-full justify-between"
                    >
                      Sign in with password
                    </ButtonWithIcon>
                  )}
                  {existingAuth?.hasGoogle && onGoogleSignIn && (
                    <Button
                      variant="outline"
                      type="button"
                      disabled={googleLoading}
                      onClick={onGoogleSignIn}
                      className="h-10 w-full rounded-lg bg-[#111114] border-white/25 hover:border-[#93a6ff]/60 hover:bg-white/5 text-white font-medium flex items-center justify-center gap-2.5 transition-all cursor-pointer"
                    >
                      <GoogleMarkIcon className="h-4 w-4 shrink-0" />
                      <span>{googleLoading ? "Redirecting to Google..." : "Continue with Google"}</span>
                    </Button>
                  )}
                  <div className="flex items-center justify-center gap-4 text-xs">
                    {onUseEmailOtp && (
                      <button
                        type="button"
                        onClick={() => onUseEmailOtp(email)}
                        className="bg-transparent border-0 p-0 text-xs text-[#93a6ff] hover:text-[#c7d2fe] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer"
                      >
                        Use email code
                      </button>
                    )}
                    {onForgotPassword && (
                      <button
                        type="button"
                        onClick={() => onForgotPassword(email)}
                        className="bg-transparent border-0 p-0 text-xs text-[#93a6ff] hover:text-[#c7d2fe] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : step === "details" ? (
            <>
              <SelectedEmailBar
                email={email}
                onChangeEmail={() => {
                  signupTurnstile.reset();
                  setErrorMsg(null);
                  setInfoMsg(null);
                  updateStep("email");
                }}
              />
              <div className="grid gap-1">
                <Label htmlFor={fullNameId} className="text-white">Full Name</Label>
                <Input
                  id={fullNameId}
                  name="name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="John Doe"
                  required
                  autoFocus
                  autoComplete="name"
                />
              </div>
              <PasswordInput
                name="password"
                label="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={12}
                autoComplete="new-password"
                placeholder="Minimum 12 characters"
              />
              <PasswordInput
                name="confirm-password"
                label="Confirm Password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={12}
                autoComplete="new-password"
                placeholder="Re-enter your password"
              />
              <p className="m-0 text-[11px] text-white/75">
                Use at least 12 characters including 3 of: uppercase, lowercase, number, or symbol.
              </p>
              <TurnstileWidget
                action="signup"
                resetKey={signupTurnstile.resetKey}
                onToken={signupTurnstile.setToken}
                onStatusChange={signupTurnstile.setStatus}
                onRetry={() => setErrorMsg(null)}
                className="flex justify-center"
              />
              <div className="mt-1 flex justify-center">
                <ButtonWithIcon
                  type="submit"
                  disabled={submitting || signupTurnstile.waitingForVerification || signupLocked}
                  className="w-full justify-between"
                >
                  {signupTurnstile.waitingForVerification
                    ? "Verifying security..."
                    : submitting
                      ? "Creating Account..."
                      : "Sign Up"}
                </ButtonWithIcon>
              </div>
            </>
          ) : (
            <>
              <SelectedEmailBar
                email={email.trim().toLowerCase()}
                onChangeEmail={handleUseDifferentEmail}
                disabled={submitting}
              />
              <div className="grid gap-1.5">
                <Label htmlFor={codeId} className="text-white">Verification code</Label>
                <Input
                  ref={codeInputRef}
                  id={codeId}
                  name="signup-otp-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  maxLength={14}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Enter 6 to 10-digit code"
                  required
                  disabled={submitting || isLockedOut || signupLocked}
                />
                <p className="m-0 text-[11px] text-white/70">
                  Enter the 6 to 10-digit code from your email.
                  {failedAttempts > 0 && !isLockedOut
                    ? ` ${MAX_OTP_VERIFY_ATTEMPTS - failedAttempts} attempts remaining.`
                    : ""}
                </p>
              </div>
              <ButtonWithIcon type="submit" disabled={submitting || isLockedOut || signupLocked} className="w-full justify-between">
                {submitting ? "Verifying..." : "Verify code"}
              </ButtonWithIcon>
              <TurnstileWidget
                action="resend_signup"
                resetKey={resendTurnstile.resetKey}
                onToken={resendTurnstile.setToken}
                onStatusChange={resendTurnstile.setStatus}
                onRetry={() => setErrorMsg(null)}
                className="flex justify-center"
              />
              <div className="flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => void handleResendSignupCode()}
                  disabled={submitting || resendTurnstile.waitingForVerification || cooldown > 0 || signupLocked}
                  className={cn(
                    "bg-transparent border-0 p-0 text-xs font-medium text-[#93a6ff] hover:text-[#c7d2fe] disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer",
                    isLight ? "disabled:text-[#14111a]/45" : "disabled:text-white/40",
                  )}
                >
                  {resendTurnstile.waitingForVerification
                    ? "Verifying security..."
                    : cooldown > 0
                      ? `Resend code in ${cooldown}s`
                      : "Resend code"}
                </button>
                <button
                  type="button"
                  onClick={handleUseDifferentEmail}
                  disabled={submitting}
                  className="bg-transparent border-0 p-0 text-xs text-white/70 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer"
                >
                  Use a different email
                </button>
              </div>
            </>
          )}
        </div>
      </AuthSlideTransition>
    </div>
  </form>
);
}

export function RecoveryRequestForm({
  onBack,
  originPath,
  initialEmail = "",
}: {
  onBack: () => void;
  originPath?: string;
  initialEmail?: string;
}) {
  const { configured } = useAuth();
  const { isLight } = useTheme();
  const [email, setEmail] = useState(initialEmail);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const recoveryTurnstile = useSmartTurnstile();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const executeReset = async (cleanEmail: string, resolvedCaptchaToken: string) => {
    setSubmitting(true);
    try {
      if (originPath) {
        try {
          sessionStorage.setItem(PASSWORD_RECOVERY_ORIGIN_KEY, originPath);
        } catch (_) { }
      }
      const { error } = await supabase!.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: getRedirectUrl(),
        ...(resolvedCaptchaToken ? { captchaToken: resolvedCaptchaToken } : {}),
      });
      if (!mountedRef.current) return;
      if (error) {
        const msg = String(error.message || "").toLowerCase();
        if (error.status === 429 || msg.includes("rate limit")) {
          const waitSecs = parseRetryAfterSeconds(error, OTP_RESEND_COOLDOWN_SECONDS);
          setAuthRateCooldown(`recover:${cleanEmail}`, waitSecs);
          setCooldown(waitSecs);
          setErrorMsg(`Too many reset requests. Please wait ${waitSecs}s and try again.`);
        } else if (msg.includes("captcha")) {
          setErrorMsg("Security check failed. Please complete the verification and try again.");
        } else if (Number(error.status ?? 0) >= 500 || msg.includes("fetch") || msg.includes("network") || msg.includes("timeout")) {
          setErrorMsg("Recovery service temporarily unavailable. Please try again.");
        } else {
          setErrorMsg("Could not initiate password recovery. Check site configuration or try again.");
        }
        return;
      }
      setAuthRateCooldown(`recover:${cleanEmail}`, OTP_RESEND_COOLDOWN_SECONDS);
      setCooldown(OTP_RESEND_COOLDOWN_SECONDS);
      // Non-enumerating confirmation when request succeeded or email was unrecognized
      setStatusMsg("If an account exists for that email, a recovery link has been sent.");
    } catch {
      if (mountedRef.current) {
        setErrorMsg("Could not initiate password recovery.");
      }
    } finally {
      if (mountedRef.current) {
        setSubmitting(false);
        recoveryTurnstile.reset();
      }
    }
  };

  const handleReset = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting || recoveryTurnstile.waitingForVerification) return;
    setErrorMsg(null);
    setStatusMsg(null);
    if (!configured || !supabase) {
      setErrorMsg("Authentication service is currently unavailable. Please try again later.");
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const persistedCooldown = getAuthRateCooldownSeconds(`recover:${cleanEmail}`);
    if (persistedCooldown > 0) {
      setCooldown(persistedCooldown);
      setErrorMsg(`Please wait ${persistedCooldown}s before requesting another recovery link.`);
      return;
    }
    recoveryTurnstile.ensureVerifiedOrQueue(
      (resolvedToken) => void executeReset(cleanEmail, resolvedToken),
      (msg) => setErrorMsg(msg),
    );
  };

  return (
    <form onSubmit={handleReset} className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="text-2xl font-bold text-white">Reset password</h1>
        <p className="text-balance text-sm text-white/60">Enter your email for a recovery link</p>
      </div>
      {errorMsg && (
        <div
          role="alert"
          className={
            isLight
              ? "rounded-lg border border-red-500/40 bg-red-50 px-3 py-2 text-xs text-red-900"
              : "rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200"
          }
        >
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div
          role="status"
          className={
            isLight
              ? "rounded-lg border border-emerald-600/35 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
              : "rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-200"
          }
        >
          {statusMsg}
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor="recovery-email" className="text-white">Email</Label>
        <Input
          id="recovery-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="m@example.com"
        />
      </div>
      <TurnstileWidget
        action="recover"
        resetKey={recoveryTurnstile.resetKey}
        onToken={recoveryTurnstile.setToken}
        onStatusChange={recoveryTurnstile.setStatus}
        onRetry={() => setErrorMsg(null)}
        className="flex justify-center"
      />
      <ButtonWithIcon
        type="submit"
        disabled={submitting || recoveryTurnstile.waitingForVerification || cooldown > 0}
        className="w-full justify-between"
      >
        {recoveryTurnstile.waitingForVerification
          ? "Verifying security..."
          : submitting
            ? "Sending..."
            : cooldown > 0
              ? `Wait ${cooldown}s`
              : "Send Recovery Link"}
      </ButtonWithIcon>
      <Button type="button" variant="link" onClick={onBack} className="mx-auto">
        Back to Sign In
      </Button>
    </form>
  );
}

export function EmailOtpForm({
  onBack,
  onSuccess,
  initialEmail = "",
}: {
  onBack: () => void;
  onSuccess?: () => void;
  initialEmail?: string;
}) {
  const {
    configured,
    signinOpen: ctxSigninOpen,
    signupOpen: ctxSignupOpen,
    registrationStatusLoading: ctxRegLoading,
    registrationStatusError,
    refreshRegistrationStatus,
    beginOtpPasswordSetup,
    completeOtpPasswordSetup,
    refreshPasswordStatus,
  } = useAuth();
  const signinOpen = typeof ctxSigninOpen === "boolean" ? ctxSigninOpen : true;
  const showSigninPausedNotice = !ctxRegLoading && !signinOpen;
  const signinLocked = Boolean(ctxRegLoading) || !signinOpen;
  const { isLight } = useTheme();
  const [step, setStep] = useState<"email" | "code" | "password">("email");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const otpTurnstile = useSmartTurnstile();
  const [lastSentEmail, setLastSentEmail] = useState("");
  const [failedAttempts, setFailedAttempts] = useState(0);
  const emailId = useId();
  const codeId = useId();
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step === "code") {
      codeInputRef.current?.focus();
    }
  }, [step]);

  const executeSendOtp = async (cleanEmail: string, resolvedCaptchaToken: string) => {
    setSubmitting(true);
    try {
      const allowCreateUser = typeof ctxSignupOpen === "boolean" ? ctxSignupOpen : true;
      const { error } = await supabase!.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: allowCreateUser,
          ...(resolvedCaptchaToken ? { captchaToken: resolvedCaptchaToken } : {}),
        },
      });
      if (!mountedRef.current) return;
      if (error) {
        if (error.status === 429 || String(error.message || "").toLowerCase().includes("rate limit")) {
          const waitSecs = parseRetryAfterSeconds(error, OTP_RESEND_COOLDOWN_SECONDS);
          setAuthRateCooldown(`otp:${cleanEmail}`, waitSecs);
          setLastSentEmail(cleanEmail);
          setCooldown(waitSecs);
        }
        setErrorMsg(getSafeAuthErrorMessage(error, "Unable to send verification code. Please try again."));
        return;
      }
      setEmail(cleanEmail);
      setLastSentEmail(cleanEmail);
      setCode("");
      setFailedAttempts(0);
      setAuthRateCooldown(`otp:${cleanEmail}`, OTP_RESEND_COOLDOWN_SECONDS);
      setCooldown(OTP_RESEND_COOLDOWN_SECONDS);
      setStatusMsg("If an account exists for that email, a one-time code has been sent. Check your inbox.");
      setStep("code");
    } catch {
      if (mountedRef.current) {
        setErrorMsg("Unable to send verification code. Please try again.");
      }
    } finally {
      if (mountedRef.current) {
        setSubmitting(false);
        otpTurnstile.reset();
      }
    }
  };

  const sendOtpCode = async (targetEmail: string) => {
    if (submitting || otpTurnstile.waitingForVerification) return;
    setErrorMsg(null);
    setStatusMsg(null);
    if (signinLocked) {
      setErrorMsg(
        ctxRegLoading
          ? "Checking sign-in status..."
          : "Participant sign-in is currently paused. Staff members can use Admin Login.",
      );
      return;
    }
    if (!configured || !supabase) {
      setErrorMsg("Authentication service is currently unavailable. Please try again later.");
      return;
    }
    const cleanEmail = targetEmail.trim().toLowerCase();
    if (!AUTH_EMAIL_PATTERN.test(cleanEmail)) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }
    const persistedCooldown = getAuthRateCooldownSeconds(`otp:${cleanEmail}`);
    const activeCooldown = Math.max(cooldown > 0 && cleanEmail === lastSentEmail ? cooldown : 0, persistedCooldown);
    if (activeCooldown > 0) {
      setCooldown(activeCooldown);
      setErrorMsg(`Please wait ${activeCooldown}s before requesting another code.`);
      return;
    }
    otpTurnstile.ensureVerifiedOrQueue(
      (resolvedToken) => void executeSendOtp(cleanEmail, resolvedToken),
      (msg) => setErrorMsg(msg),
    );
  };

  const handleSendSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await sendOtpCode(email);
  };

  const handleVerifySubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    if (signinLocked) {
      setErrorMsg(
        ctxRegLoading
          ? "Checking sign-in status..."
          : "Participant sign-in is currently paused. Staff members can use Admin Login.",
      );
      return;
    }
    if (failedAttempts >= MAX_OTP_VERIFY_ATTEMPTS) {
      setErrorMsg("Too many incorrect code attempts. Request a new code to continue.");
      return;
    }
    if (!configured || !supabase) {
      setErrorMsg("Authentication service is currently unavailable. Please try again later.");
      return;
    }
    const cleanCode = code.replace(/\s+/g, "").trim();
    if (!OTP_CODE_PATTERN.test(cleanCode)) {
      setErrorMsg("Enter the 6 to 10-digit code from your email.");
      return;
    }
    setSubmitting(true);
    // Hold auth-route redirect before verifyOtp fires SIGNED_IN so passwordless users can create a password first.
    beginOtpPasswordSetup?.();
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: cleanCode,
        type: "email",
      });
      if (!mountedRef.current) return;
      if (error) {
        completeOtpPasswordSetup?.();
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        setCode("");
        if (nextAttempts >= MAX_OTP_VERIFY_ATTEMPTS) {
          setErrorMsg("Too many incorrect code attempts. Request a new code to continue.");
        } else {
          setErrorMsg(getSafeAuthErrorMessage(error, "Verification failed. Check your code and try again."));
        }
        codeInputRef.current?.focus();
        return;
      }

      if (typeof supabase.auth.mfa?.getAuthenticatorAssuranceLevel === "function") {
        const aalRes = await supabase.auth.mfa.getAuthenticatorAssuranceLevel().catch(() => null);
        if (!mountedRef.current) return;
        if (aalRes?.data?.nextLevel === "aal2" && aalRes?.data?.currentLevel !== "aal2") {
          completeOtpPasswordSetup?.();
          onSuccess?.();
          return;
        }
      }

      const pwStatus = await fetchMyAuthPasswordStatus(supabase);
      if (!mountedRef.current) return;
      if (pwStatus.hasPassword === true) {
        completeOtpPasswordSetup?.();
        onSuccess?.();
        return;
      }

      setCode("");
      setPassword("");
      setConfirmPassword("");
      setErrorMsg(null);
      setStatusMsg("Email verified! Create a password so you can also sign in with email and password next time.");
      setStep("password");
    } catch {
      completeOtpPasswordSetup?.();
      if (mountedRef.current) {
        setCode("");
        setErrorMsg("Verification failed. Please try again.");
      }
    } finally {
      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleSavePasswordSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setStatusMsg(null);
    const pwErr = validateStrongPassword(password);
    if (pwErr) {
      setErrorMsg(pwErr);
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }
    if (!configured || !supabase) {
      setErrorMsg("Authentication service is currently unavailable. Please try again later.");
      return;
    }
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (!mountedRef.current) return;
      if (error) {
        setErrorMsg(getSafeAuthErrorMessage(error, "Unable to save password. Please try again."));
        return;
      }
      await refreshPasswordStatus?.();
      if (!mountedRef.current) return;
      completeOtpPasswordSetup?.();
      onSuccess?.();
    } catch {
      if (mountedRef.current) {
        setErrorMsg("Unable to save password right now. Please try again.");
      }
    } finally {
      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleSkipPasswordSetup = () => {
    if (submitting) return;
    completeOtpPasswordSetup?.();
    onSuccess?.();
  };

  const handleChangeEmail = () => {
    completeOtpPasswordSetup?.();
    otpTurnstile.reset();
    setStep("email");
    setCode("");
    setPassword("");
    setConfirmPassword("");
    setErrorMsg(null);
    setStatusMsg(null);
    setFailedAttempts(0);
  };

  const isLockedOut = failedAttempts >= MAX_OTP_VERIFY_ATTEMPTS;

  return (
    <form
      onSubmit={
        step === "email"
          ? handleSendSubmit
          : step === "code"
            ? handleVerifySubmit
            : handleSavePasswordSubmit
      }
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="text-2xl font-bold text-white">
          {step === "password" ? "Create your password" : "Sign in with email code"}
        </h1>
        <p className="text-balance text-sm text-white/60">
          {step === "email"
            ? "We will email you a one-time numeric code"
            : step === "code"
              ? "Enter the numeric code sent to your inbox"
              : "Set a password so you can also sign in with email & password next time"}
        </p>
      </div>
      {registrationStatusError && (
        <div role="status" className="rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200 flex items-center justify-between gap-2">
          <span>{registrationStatusError}</span>
          {refreshRegistrationStatus && (
            <button
              type="button"
              disabled={Boolean(ctxRegLoading)}
              onClick={() => void refreshRegistrationStatus()}
              className="shrink-0 rounded border border-red-400/40 px-2 py-1 text-[11px] font-medium text-red-100 hover:bg-red-900/50 cursor-pointer disabled:opacity-60"
            >
              {ctxRegLoading ? "Retrying..." : "Retry"}
            </button>
          )}
        </div>
      )}
      {showSigninPausedNotice && (
        <div role="status" className="auth-closed-notice rounded-lg border border-amber-400/40 bg-amber-950/50 px-3 py-2 text-xs text-amber-100 text-center">
          Participant sign-in is currently paused. Staff members can still sign in via Admin Login.
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className={
            isLight
              ? "rounded-lg border border-red-500/40 bg-red-50 px-3 py-2 text-xs text-red-900"
              : "rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200"
          }
        >
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div
          role="status"
          className={
            isLight
              ? "rounded-lg border border-emerald-600/35 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
              : "rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-200"
          }
        >
          {statusMsg}
        </div>
      )}
      <div className="overflow-hidden">
        <AuthSlideTransition motionKey={step} direction={step === "email" ? -1 : 1}>
          <div className="grid gap-4">
            {step === "email" ? (
              <>
                <div className="grid gap-1.5">
                  <Label htmlFor={emailId} className="text-white">Email</Label>
                  <Input
                    id={emailId}
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="m@example.com"
                    required
                    disabled={submitting || signinLocked}
                    autoComplete="email"
                  />
                </div>
                <TurnstileWidget
                  action="otp"
                  resetKey={otpTurnstile.resetKey}
                  onToken={otpTurnstile.setToken}
                  onStatusChange={otpTurnstile.setStatus}
                  onRetry={() => setErrorMsg(null)}
                  className="flex justify-center"
                />
                <ButtonWithIcon
                  type="submit"
                  disabled={submitting || otpTurnstile.waitingForVerification || signinLocked}
                  className="w-full justify-between"
                >
                  {otpTurnstile.waitingForVerification
                    ? "Verifying security..."
                    : submitting
                      ? "Sending code..."
                      : "Send sign-in code"}
                </ButtonWithIcon>
              </>
            ) : step === "code" ? (
              <>
                <SelectedEmailBar email={email.trim().toLowerCase()} onChangeEmail={handleChangeEmail} disabled={submitting} />
                <div className="grid gap-1.5">
                  <Label htmlFor={codeId} className="text-white">Verification code</Label>
                  <Input
                    ref={codeInputRef}
                    id={codeId}
                    name="otp-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={14}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="Enter 6 to 10-digit code"
                    required
                    disabled={submitting || isLockedOut || signinLocked}
                  />
                  <p className="m-0 text-[11px] text-white/70">
                    Enter the 6 to 10-digit code from your email.
                    {failedAttempts > 0 && !isLockedOut
                      ? ` ${MAX_OTP_VERIFY_ATTEMPTS - failedAttempts} attempts remaining.`
                      : ""}
                  </p>
                </div>
                <ButtonWithIcon type="submit" disabled={submitting || isLockedOut || signinLocked} className="w-full justify-between">
                  {submitting ? "Verifying..." : "Verify code"}
                </ButtonWithIcon>
                <TurnstileWidget
                  action="otp_resend"
                  resetKey={otpTurnstile.resetKey}
                  onToken={otpTurnstile.setToken}
                  onStatusChange={otpTurnstile.setStatus}
                  onRetry={() => setErrorMsg(null)}
                  className="flex justify-center"
                />
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => void sendOtpCode(email)}
                    disabled={submitting || otpTurnstile.waitingForVerification || cooldown > 0 || signinLocked}
                    className={cn(
                      "bg-transparent border-0 p-0 text-xs font-medium text-[#93a6ff] hover:text-[#c7d2fe] disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer",
                      isLight ? "disabled:text-[#14111a]/45" : "disabled:text-white/40",
                    )}
                  >
                    {otpTurnstile.waitingForVerification
                      ? "Verifying security..."
                      : cooldown > 0
                        ? `Resend code in ${cooldown}s`
                        : "Resend code"}
                  </button>
                  <button
                    type="button"
                    onClick={handleChangeEmail}
                    disabled={submitting}
                    className="bg-transparent border-0 p-0 text-xs text-white/70 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer"
                  >
                    Use different email
                  </button>
                </div>
              </>
            ) : (
              <>
                <SelectedEmailBar email={email.trim().toLowerCase()} disabled={submitting} />
                <PasswordInput
                  name="otp-new-password"
                  label="Create Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={12}
                  autoFocus
                  autoComplete="new-password"
                  placeholder="Minimum 12 characters"
                  disabled={submitting}
                />
                <PasswordInput
                  name="otp-confirm-password"
                  label="Confirm Password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={12}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  disabled={submitting}
                />
                <p className="m-0 text-[11px] text-white/70">
                  Use at least 12 characters including 3 of: uppercase, lowercase, number, or symbol.
                </p>
                <ButtonWithIcon type="submit" disabled={submitting} className="w-full justify-between">
                  {submitting ? "Saving Password..." : "Save Password & Continue"}
                </ButtonWithIcon>
                <Button
                  type="button"
                  variant="link"
                  onClick={handleSkipPasswordSetup}
                  disabled={submitting}
                  className="mx-auto"
                >
                  Skip for now
                </Button>
              </>
            )}
          </div>
        </AuthSlideTransition>
      </div>
      {step !== "password" && (
        <Button
          type="button"
          variant="link"
          onClick={() => {
            completeOtpPasswordSetup?.();
            onBack();
          }}
          disabled={submitting}
          className="mx-auto"
        >
          Back to Sign In
        </Button>
      )}
    </form>
  );
}

export function UpdatePasswordForm({ onDone }: { onDone: () => void }) {
  const { clearPasswordRecovery, refreshPasswordStatus } = useAuth();
  const { isLight } = useTheme();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleUpdate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    const pwErr = validateStrongPassword(password);
    if (pwErr) {
      setErrorMsg(pwErr);
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }
    if (!supabase) {
      setErrorMsg("Authentication service is currently unavailable. Please try again later.");
      return;
    }
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (!mountedRef.current) return;
      if (error) {
        setErrorMsg(getSafeAuthErrorMessage(error, "Unable to update password."));
        return;
      }
      await refreshPasswordStatus?.();
      if (!mountedRef.current) return;
      setStatusMsg("Password updated successfully.");
      clearPasswordRecovery();
      onDone();
    } catch {
      if (mountedRef.current) {
        setErrorMsg("Unable to update password. Please request a new recovery link.");
      }
    } finally {
      if (mountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  return (
    <form onSubmit={handleUpdate} className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="text-2xl font-bold text-white">Set new password</h1>
        <p className="text-balance text-sm text-white/60">Choose a strong new password (12+ characters)</p>
      </div>
      {errorMsg && (
        <div
          role="alert"
          className={
            isLight
              ? "rounded-lg border border-red-500/40 bg-red-50 px-3 py-2 text-xs text-red-900"
              : "rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200"
          }
        >
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div
          role="status"
          className={
            isLight
              ? "rounded-lg border border-emerald-600/35 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
              : "rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-200"
          }
        >
          {statusMsg}
        </div>
      )}
      <PasswordInput
        name="new-password"
        label="New Password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
        minLength={12}
        autoComplete="new-password"
        placeholder="Minimum 12 characters"
      />
      <PasswordInput
        name="confirm-new-password"
        label="Confirm New Password"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        required
        minLength={12}
        autoComplete="new-password"
        placeholder="Re-enter new password"
      />
      <ButtonWithIcon type="submit" disabled={submitting} className="w-full justify-between">
        {submitting ? "Updating..." : "Update Password"}
      </ButtonWithIcon>
    </form>
  );
}

export function MfaChallengeForm({
  onSuccess,
}: {
  onSuccess?: (mfaState?: { currentLevel?: string | null; nextLevel?: string | null }) => void;
}) {
  const { mfaFactors, refreshMfaStatus, signOut } = useAuth();
  const factorSelectId = useId();
  const codeInputId = useId();
  const [selectedFactorId, setSelectedFactorId] = useState("");
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleVerify = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (verifying) return;
    setErrorMsg(null);
    const cleaned = code.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(cleaned)) {
      setErrorMsg("Enter the 6-digit verification code from your authenticator app.");
      return;
    }
    const factor = mfaFactors?.find((f) => f.id === selectedFactorId) ?? mfaFactors?.[0];
    if (!supabase?.auth?.mfa || !factor?.id) {
      setErrorMsg("MFA factor unavailable. Please sign in again.");
      return;
    }
    setVerifying(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: factor.id,
        code: cleaned,
      });
      if (!mountedRef.current) return;
      if (error) {
        setErrorMsg("Invalid or expired authenticator code. Please try again.");
        return;
      }
      const mfaState = await refreshMfaStatus();
      if (!mountedRef.current) return;
      onSuccess?.(mfaState);
    } catch {
      if (mountedRef.current) {
        setErrorMsg("Unable to verify authenticator code right now.");
      }
    } finally {
      if (mountedRef.current) {
        setVerifying(false);
      }
    }
  };

  const currentFactorId =
    mfaFactors?.find((f) => f.id === selectedFactorId)?.id ?? mfaFactors?.[0]?.id ?? "";

  return (
    <form onSubmit={handleVerify} className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-2 text-center">
        <h1 className="text-2xl font-bold text-white">Two-factor verification</h1>
        <p className="text-balance text-sm text-white/75">
          Enter the 6-digit TOTP code from your authenticator app to continue
        </p>
      </div>
      {errorMsg && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200">
          {errorMsg}
        </div>
      )}
      {Array.isArray(mfaFactors) && mfaFactors.length > 1 && (
        <div className="grid gap-2">
          <Label htmlFor={factorSelectId} className="text-white">Authenticator Device</Label>
          <select
            id={factorSelectId}
            value={currentFactorId}
            onChange={(e) => setSelectedFactorId(e.target.value)}
            className="h-11 w-full rounded-lg border border-white/25 bg-[#0d0d10] px-3 text-base md:text-sm text-white focus-visible:border-[#93a6ff] focus-visible:ring-2 focus-visible:ring-[#93a6ff] focus-visible:outline-none"
          >
            {mfaFactors.map((f: { id: string; friendly_name?: string }, idx: number) => (
              <option key={f.id} value={f.id}>
                {f.friendly_name || `Authenticator ${idx + 1}`}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor={codeInputId} className="text-white">Authenticator Code</Label>
        <Input
          id={codeInputId}
          name="mfa-code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          autoComplete="one-time-code"
          required
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="123456"
        />
      </div>
      <ButtonWithIcon type="submit" disabled={verifying} className="w-full justify-between">
        {verifying ? "Verifying..." : "Verify & Continue"}
      </ButtonWithIcon>
      <Button type="button" variant="link" onClick={() => signOut()} className="mx-auto">
        Sign out and use another account
      </Button>
    </form>
  );
}

function AuthFormContainer({
  isSignIn,
  onToggle,
  onBeforeOAuth,
  onAuthSuccess,
  onVisualSwitch,
}: {
  isSignIn: boolean;
  onToggle: () => void;
  onBeforeOAuth?: () => void;
  onAuthSuccess?: () => void;
  onVisualSwitch?: (direction: 1 | -1) => void;
}) {
  const {
    configured,
    session,
    profile,
    isPasswordRecovery,
    needsMfaChallenge,
    mfaLoadError,
    clearAuthError,
    completeOtpPasswordSetup,
    signOut,
    signupOpen: ctxSignupOpen,
    signinOpen: ctxSigninOpen,
    registrationStatusLoading: ctxRegLoading,
  } = useAuth();
  const signupOpen = typeof ctxSignupOpen === "boolean" ? ctxSignupOpen : isRegistrationOpen();
  const signinOpen = typeof ctxSigninOpen === "boolean" ? ctxSigninOpen : true;
  const prefersReducedMotion = useReducedMotion();
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    preloadTurnstileScript();
    return () => { mountedRef.current = false; };
  }, []);
  const [authStep, setAuthStep] = useState<"email" | "details">("email");
  const [committedEmail, setCommittedEmail] = useState("");
  const [handoff, setHandoff] = useState<{
    target: "signin" | "signup";
    email: string;
    mode?: EmailAuthMode;
    hasGoogle?: boolean;
  } | null>(null);
  const handoffRef = useRef<{
    target: "signin" | "signup";
    email: string;
    mode?: EmailAuthMode;
    hasGoogle?: boolean;
  } | null>(null);
  const [showRecovery, setShowRecovery] = useState(false);
  const [showEmailOtp, setShowEmailOtp] = useState(false);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [oauthLoading, setOauthLoading] = useState(false);

  useOAuthLoadingGuard(oauthLoading, setOauthLoading, {
    storageKeys: [POST_AUTH_REDIRECT_KEY, POST_AUTH_ORIGIN_KEY],
  });

  useEffect(() => {
    const pending = handoffRef.current;
    if (pending && pending.target === (isSignIn ? "signin" : "signup")) {
      handoffRef.current = null;
      setHandoff(pending);
      setCommittedEmail(pending.email);
      setAuthStep("details");
    } else {
      setHandoff(null);
      setAuthStep("email");
      setCommittedEmail("");
    }
    setShowRecovery(false);
    setShowEmailOtp(false);
    setOauthError(null);
    setOauthLoading(false);
  }, [isSignIn]);

  const handleGoogleSignIn = async () => {
    if (oauthLoading) return;
    setOauthError(null);
    clearAuthError?.();
    if (!configured || !supabase) {
      setOauthError("Authentication service is currently unavailable. Please try again later.");
      return;
    }
    onBeforeOAuth?.();
    setOauthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: getRedirectUrl(),
        },
      });
      if (error) {
        try {
          sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
          sessionStorage.removeItem(POST_AUTH_ORIGIN_KEY);
        } catch (_) { }
        if (!mountedRef.current) return;
        setOauthError(getSafeAuthErrorMessage(error, "Google sign-in unavailable."));
        setOauthLoading(false);
      }
    } catch {
      try {
        sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
        sessionStorage.removeItem(POST_AUTH_ORIGIN_KEY);
      } catch (_) { }
      if (!mountedRef.current) return;
      setOauthError("Unable to start Google OAuth flow.");
      setOauthLoading(false);
    }
  };

  const handleStepChange = (nextStep: "email" | "details") => {
    setAuthStep(nextStep);
    onVisualSwitch?.(nextStep === "details" ? 1 : -1);
  };

  const handleShowRecovery = (show: boolean) => {
    setShowRecovery(show);
    onVisualSwitch?.(show ? 1 : -1);
  };

  const handleShowEmailOtp = (show: boolean) => {
    if (!show) {
      completeOtpPasswordSetup?.();
    }
    setShowEmailOtp(show);
    onVisualSwitch?.(show ? 1 : -1);
  };

  if (session && mfaLoadError) {
    return (
      <div className="w-full grid gap-4 text-center">
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          Unable to verify your multi-factor authentication status. Please sign out and try again.
        </div>
        <Button type="button" variant="outline" onClick={() => signOut()} className="mx-auto">
          Sign out
        </Button>
      </div>
    );
  }

  if (session && profile?.is_active === false) {
    return (
      <div className="w-full grid gap-4 text-center">
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          Your account has been deactivated. Contact the Technoriti organizing team.
        </div>
        <Button type="button" variant="outline" onClick={() => signOut()} className="mx-auto">
          Sign out
        </Button>
      </div>
    );
  }

  if (needsMfaChallenge || isPasswordRecovery || showRecovery || showEmailOtp) {
    const viewKey = needsMfaChallenge
      ? "mfa"
      : isPasswordRecovery
        ? "recovery-update"
        : showRecovery
          ? "recovery-request"
          : "email-otp";
    return (
      <AuthSlideTransition motionKey={viewKey} direction={1}>
        <div className="w-full grid gap-4">
          {needsMfaChallenge ? (
            <MfaChallengeForm onSuccess={() => onAuthSuccess?.()} />
          ) : isPasswordRecovery ? (
            <UpdatePasswordForm onDone={() => onAuthSuccess?.()} />
          ) : showRecovery ? (
            <RecoveryRequestForm initialEmail={committedEmail} onBack={() => handleShowRecovery(false)} />
          ) : (
            <EmailOtpForm
              initialEmail={committedEmail}
              onBack={() => handleShowEmailOtp(false)}
              onSuccess={onAuthSuccess}
            />
          )}
        </div>
      </AuthSlideTransition>
    );
  }

  return (
    <AuthSlideTransition
      motionKey={isSignIn ? "signin" : "signup"}
      direction={isSignIn ? -1 : 1}
    >
      <div className="w-full flex flex-col gap-3">
        {isSignIn ? (
          <SignInForm
            key={handoff?.target === "signin" ? `signin:${handoff.email}` : "signin"}
            initialEmail={handoff?.target === "signin" ? handoff.email : ""}
            initialStep={handoff?.target === "signin" ? "details" : "email"}
            initialMode={handoff?.target === "signin" ? handoff.mode || "password" : "password"}
            initialHasGoogle={handoff?.target === "signin" ? Boolean(handoff.hasGoogle) : false}
            onForgotPassword={() => handleShowRecovery(true)}
            onUseEmailOtp={!ctxRegLoading && signinOpen ? () => handleShowEmailOtp(true) : undefined}
            onGoogleSignIn={!ctxRegLoading && signinOpen ? handleGoogleSignIn : undefined}
            googleLoading={oauthLoading}
            onSwitchToSignUp={!ctxRegLoading && signupOpen ? (em) => {
              handoffRef.current = { target: "signup", email: em };
              onToggle();
            } : undefined}
            onSuccess={onAuthSuccess}
            onStepChange={handleStepChange}
            onEmailCommitted={setCommittedEmail}
          />
        ) : (
          <SignUpForm
            key={handoff?.target === "signup" ? `signup:${handoff.email}` : "signup"}
            initialEmail={handoff?.target === "signup" ? handoff.email : ""}
            initialStep={handoff?.target === "signup" ? "details" : "email"}
            onStepChange={handleStepChange}
            onSuccess={onAuthSuccess}
            onGoogleSignIn={!ctxRegLoading && signinOpen ? handleGoogleSignIn : undefined}
            googleLoading={oauthLoading}
            onSwitchToSignIn={!ctxRegLoading && signinOpen ? (em, st) => {
              handoffRef.current = { target: "signin", email: em, mode: st.mode, hasGoogle: st.hasGoogle };
              onToggle();
            } : undefined}
            onForgotPassword={(em) => {
              setCommittedEmail(em);
              handleShowRecovery(true);
            }}
            onUseEmailOtp={!ctxRegLoading && signinOpen ? (em) => {
              if (em) setCommittedEmail(em);
              handleShowEmailOtp(true);
            } : undefined}
          />
        )}
        <AnimatePresence initial={false}>
          {authStep === "email" && ((isSignIn && !ctxRegLoading && signinOpen) || (!isSignIn && !ctxRegLoading && signupOpen)) && (
            <motion.div
              key="oauth-options"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden flex flex-col gap-2.5"
            >
              <div className="flex items-center gap-3">
                <span className="auth-divider-line h-px flex-1 bg-white/15" />
                <span className="text-[11px] font-medium uppercase tracking-widest text-white/60">Or</span>
                <span className="auth-divider-line h-px flex-1 bg-white/15" />
              </div>
              {oauthError && (
                <div role="alert" className="rounded-lg border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-200">
                  {oauthError}
                </div>
              )}
              <Button
                variant="outline"
                type="button"
                disabled={oauthLoading}
                onClick={handleGoogleSignIn}
                className="h-10 w-full rounded-lg bg-[#111114] border-white/25 hover:border-white/45 hover:bg-white/5 text-white font-medium flex items-center justify-center gap-2.5 transition-all cursor-pointer"
              >
                <GoogleMarkIcon className="h-4 w-4 shrink-0" />
                <span>{oauthLoading ? "Redirecting to Google..." : "Continue with Google"}</span>
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="auth-footer-sep border-t border-white/10 pt-2.5 mt-0.5 flex flex-col gap-1.5 text-center">
          <div className="text-xs sm:text-sm text-white/75">
            {isSignIn ? "New here?" : "Already have an account?"}
            <button
              type="button"
              onClick={onToggle}
              className="ml-1.5 inline bg-transparent border-0 p-0 text-xs sm:text-sm font-semibold text-[#93a6ff] hover:text-[#c7d2fe] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93a6ff] rounded cursor-pointer"
            >
              {isSignIn ? "Sign up" : "Sign in"}
            </button>
          </div>
          {isSignIn && authStep === "email" && (
            <div className="text-xs text-white/75">
              Staff?{" "}
              <AuthRouteLink
                to="/admin-login"
                className="font-medium text-[#93a6ff] hover:text-[#c7d2fe] underline-offset-4 hover:underline"
              >
                Admin Login
              </AuthRouteLink>
            </div>
          )}
          <p className="text-[11px] leading-snug text-white/70 m-0">
            By continuing, you agree to our{" "}
            <AuthRouteLink to="/policies" className="text-[#93a6ff] hover:text-[#c7d2fe] underline underline-offset-2">
              Policies &amp; Privacy
            </AuthRouteLink>
            .
          </p>
        </div>
      </div>
    </AuthSlideTransition>
  );
}

interface AuthContentProps {
  image?: {
    src: string;
    alt: string;
  };
  quote?: {
    text: string;
    author: string;
  }
}

interface AuthUIProps {
  signInContent?: AuthContentProps;
  signUpContent?: AuthContentProps;
  initialIsSignIn?: boolean;
  onToggleMode?: () => void;
  onBeforeOAuth?: () => void;
  onAuthSuccess?: () => void;
}

const defaultSignInContent = {
  image: {
    src: "/technoriti-signin-background.webp",
    alt: "Technoriti '27 Sign In Showcase"
  },
  quote: {
    text: "Welcome back. Your next challenge awaits.",
    author: "TECHNORITI '27"
  }
};

const defaultSignUpContent = {
  image: {
    src: "/technoriti-signup-background.webp",
    alt: "Technoriti '27 Sign Up Showcase"
  },
  quote: {
    text: "Create your account. Build something extraordinary.",
    author: "TECHNORITI '27"
  }
};

const MOBILE_PLANET_PARAMS = {
  center: [0.5, 0.22] as [number, number],
  size: 0.68,
};

const TABLET_PLANET_PARAMS = {
  center: [0.68, 0.48] as [number, number],
  size: 0.85,
};

type ViewportTier = "mobile" | "tablet" | "desktop";

function getViewportTier(): ViewportTier {
  if (typeof window === "undefined") return "desktop";
  if (window.matchMedia("(max-width: 767px)").matches) return "mobile";
  if (window.matchMedia("(max-width: 1023px)").matches) return "tablet";
  return "desktop";
}

function AuthSceneLoader({ isLight }: { isLight: boolean }) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      key="auth-scene-loader"
      role="status"
      aria-live="polite"
      aria-label="Loading"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{
        opacity: 0,
        transition: { duration: prefersReducedMotion ? 0 : 0.35, ease: "easeOut" },
      }}
      className={
        isLight
          ? "fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-[#faf9fc] text-[#14111a] select-none"
          : "fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-[#030306] text-white select-none"
      }
    >
      <span
        aria-hidden="true"
        className={
          isLight
            ? "h-7 w-7 rounded-full border-2 border-[#4338ca]/20 border-t-[#4338ca] animate-spin"
            : "h-7 w-7 rounded-full border-2 border-white/20 border-t-[#93a6ff] animate-spin"
        }
      />
      <span
        className={
          isLight
            ? "text-xs font-medium tracking-wide text-[#524b60]"
            : "text-xs font-medium tracking-wide text-white/65"
        }
      >
        Loading...
      </span>
    </motion.div>
  );
}

export function AuthUI({
  signInContent = {},
  signUpContent = {},
  initialIsSignIn = true,
  onToggleMode,
  onBeforeOAuth,
  onAuthSuccess,
}: AuthUIProps) {
  const { isLight } = useTheme();
  const { useStaticFallback } = useMotion();
  const [isSignIn, setIsSignIn] = useState(initialIsSignIn);
  const [viewportTier, setViewportTier] = useState<ViewportTier>(getViewportTier);
  const [planetReady, setPlanetReady] = useState(useStaticFallback);
  const [planetImpulse, setPlanetImpulse] = useState<{ key: number; direction: 1 | -1 }>({
    key: 0,
    direction: 1,
  });
  const prevSignInRef = useRef(initialIsSignIn);

  useEffect(() => {
    if (useStaticFallback) {
      setPlanetReady(true);
      return undefined;
    }
    const fallbackTimer = window.setTimeout(() => setPlanetReady(true), 4000);
    return () => window.clearTimeout(fallbackTimer);
  }, [useStaticFallback]);

  const triggerPlanetRotate = React.useCallback((direction: 1 | -1) => {
    setPlanetImpulse((prev) => ({ key: prev.key + 1, direction }));
  }, []);

  useEffect(() => {
    setIsSignIn(initialIsSignIn);
    if (prevSignInRef.current !== initialIsSignIn) {
      prevSignInRef.current = initialIsSignIn;
      triggerPlanetRotate(initialIsSignIn ? -1 : 1);
    }
  }, [initialIsSignIn, triggerPlanetRotate]);

  useEffect(() => {
    const mqMobile = window.matchMedia("(max-width: 767px)");
    const mqTablet = window.matchMedia("(max-width: 1023px)");
    const sync = () => setViewportTier(getViewportTier());
    sync();
    mqMobile.addEventListener("change", sync);
    mqTablet.addEventListener("change", sync);
    return () => {
      mqMobile.removeEventListener("change", sync);
      mqTablet.removeEventListener("change", sync);
    };
  }, []);

  const toggleForm = () => {
    if (onToggleMode) {
      onToggleMode();
    } else {
      setIsSignIn((prev) => {
        const next = !prev;
        prevSignInRef.current = next;
        triggerPlanetRotate(next ? -1 : 1);
        return next;
      });
    }
  };

  const finalSignInContent = {
    image: { ...defaultSignInContent.image, ...signInContent.image },
    quote: { ...defaultSignInContent.quote, ...signInContent.quote },
  };
  const finalSignUpContent = {
    image: { ...defaultSignUpContent.image, ...signUpContent.image },
    quote: { ...defaultSignUpContent.quote, ...signUpContent.quote },
  };

  const currentContent = isSignIn ? finalSignInContent : finalSignUpContent;
  const planetParams =
    viewportTier === "mobile"
      ? MOBILE_PLANET_PARAMS
      : viewportTier === "tablet"
        ? TABLET_PLANET_PARAMS
        : undefined;

  return (
    <div
      className={
        isLight
          ? "site-public-shell auth-fuse-shell relative isolate w-full min-h-screen overflow-hidden md:grid md:grid-cols-2"
          : "dark auth-fuse-shell relative isolate w-full min-h-screen overflow-hidden md:grid md:grid-cols-2"
      }
    >
      <AnimatePresence>
        {!planetReady && !useStaticFallback && <AuthSceneLoader isLight={isLight} />}
      </AnimatePresence>
      <div
        className={
          isLight
            ? "auth-fuse-planet absolute inset-0 z-0 bg-[#faf8fc]"
            : "auth-fuse-planet absolute inset-0 z-0 bg-[#000000]"
        }
      >
        {useStaticFallback ? (
          <img
            src={isLight ? "/auth-planet-light.webp" : "/auth-planet-dark.webp"}
            alt=""
            aria-hidden="true"
            decoding="async"
            className="h-full w-full object-cover object-[70%_20%] md:object-[72%_50%] lg:object-center select-none pointer-events-none"
          />
        ) : (
          <Suspense fallback={null}>
            <LightAsteroidPlanet
              isLight={isLight}
              height="100%"
              className="h-full w-full"
              interactive={true}
              params={planetParams}
              spinImpulseKey={planetImpulse.key}
              spinImpulseDirection={planetImpulse.direction}
              onReady={() => setPlanetReady(true)}
            />
          </Suspense>
        )}
      </div>
      <style>{`
        input[type="password"]::-ms-reveal,
        input[type="password"]::-ms-clear {
          display: none;
        }
      `}</style>
      <div className="auth-fuse-form-wrap relative z-10 pointer-events-none flex min-h-screen items-end justify-center px-3.5 pt-44 pb-5 md:h-auto md:items-center md:p-8 md:py-12">
        <SpotlightCard
          color={isLight ? "rgba(168,85,247,0.18)" : "rgba(232,121,249,0.22)"}
          size={340}
          className="auth-fuse-card w-full max-w-[390px] sm:max-w-[400px] pointer-events-auto bg-transparent text-inherit border-0 rounded-[18px]"
        >
          <AuthFormContainer
            isSignIn={isSignIn}
            onToggle={toggleForm}
            onBeforeOAuth={onBeforeOAuth}
            onAuthSuccess={onAuthSuccess}
            onVisualSwitch={triggerPlanetRotate}
          />
        </SpotlightCard>
      </div>

      <div className="hidden md:block relative z-10 pointer-events-none">

        <div className="relative z-10 flex h-full flex-col items-center justify-end p-6 pb-10">
          <blockquote className="auth-fuse-quote space-y-3 text-center text-white max-w-lg">
            <p className="text-xl font-medium tracking-wide">
              “{planetReady ? (
                <Typewriter
                  key={currentContent.quote.text}
                  text={currentContent.quote.text}
                  speed={50}
                />
              ) : (
                <span>{currentContent.quote.text}</span>
              )}”
            </p>
            <cite className="auth-fuse-quote-author block text-sm font-semibold tracking-wider text-[#93a6ff] not-italic">
              — {currentContent.quote.author}
            </cite>
          </blockquote>
        </div>
      </div>
    </div>
  );
}
