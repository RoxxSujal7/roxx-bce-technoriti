import React, { useEffect } from 'react';
import { Moon, Sun } from 'lucide-react';
import { AuthUI } from "../components/ui/auth-fuse";
import { TechnoritiEmblem, TechnoritiWordmark } from "../components/TechnoritiLogo";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { POST_AUTH_ORIGIN_KEY, POST_AUTH_REDIRECT_KEY, sanitizeInternalRedirect, useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

const DemoOne = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isLight, toggleTheme } = useTheme();
  const { session, profile, isPasswordRecovery, needsMfaChallenge, mfaLoadError, loading } = useAuth();
  const isSignInRoute = location.pathname !== "/signup";

  const params = new URLSearchParams(location.search);
  const safeRedirect = sanitizeInternalRedirect(params.get("redirect") || "/dashboard");

  useEffect(() => {
    if (!loading && session && profile?.is_active !== false && !isPasswordRecovery && !needsMfaChallenge && !mfaLoadError) {
      navigate(safeRedirect, { replace: true });
    }
  }, [loading, session, profile?.is_active, isPasswordRecovery, needsMfaChallenge, mfaLoadError, navigate, safeRedirect]);

  const handleToggleMode = () => {
    const targetPath = isSignInRoute ? "/signup" : "/signin";
    const qs = params.get("redirect") ? `?redirect=${encodeURIComponent(safeRedirect)}` : "";
    navigate(`${targetPath}${qs}`);
  };

  const handleBeforeOAuth = () => {
    try {
      sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, safeRedirect);
      sessionStorage.setItem(POST_AUTH_ORIGIN_KEY, location.pathname === "/signup" ? "/signup" : "/signin");
    } catch (_) {}
  };

  return (
    <div
      className={
        isLight
          ? "site-public-shell relative min-h-screen w-full bg-[#faf8fc] text-[#14111a] overflow-x-clip"
          : "relative min-h-screen w-full bg-black text-white overflow-x-clip"
      }
    >
      {/* Return to Home Brand Link */}
      <Link
        to="/"
        className={
          isLight
            ? "absolute top-6 left-6 z-50 flex items-center gap-2 text-[#14111a]/80 hover:text-[#14111a] transition-colors"
            : "absolute top-6 left-6 z-50 flex items-center gap-2 text-white/80 hover:text-white transition-colors"
        }
        style={{ textDecoration: "none", fontSize: "0.85rem", fontWeight: 700, letterSpacing: "1px" }}
      >
        <span style={{ fontSize: "1.1rem" }} aria-hidden="true">←</span>
        <TechnoritiEmblem style={{ height: "24px", width: "auto" }} />
        <TechnoritiWordmark style={{ height: "15px", width: "auto" }} />
      </Link>
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isLight ? "Switch to dark mode" : "Switch to light mode"}
        title={isLight ? "Switch to dark mode" : "Switch to light mode"}
        className={
          isLight
            ? "absolute top-5 right-6 z-50 inline-flex items-center justify-center w-9 h-9 rounded-full border border-[#9300a8]/30 bg-white/90 text-[#14111a] shadow-sm hover:border-[#9300a8] hover:text-[#9300a8] transition-colors cursor-pointer"
            : "absolute top-5 right-6 z-50 inline-flex items-center justify-center w-9 h-9 rounded-full border border-white/25 bg-[#121115]/80 text-white hover:border-[#e879f9] hover:text-[#e879f9] transition-colors cursor-pointer"
        }
      >
        {isLight ? <Moon size={17} aria-hidden="true" /> : <Sun size={17} aria-hidden="true" />}
      </button>
      <AuthUI
        initialIsSignIn={isSignInRoute}
        onToggleMode={handleToggleMode}
        onBeforeOAuth={handleBeforeOAuth}
      />
    </div>
  );
};

export default DemoOne;
export { DemoOne, DemoOne as Auth };
