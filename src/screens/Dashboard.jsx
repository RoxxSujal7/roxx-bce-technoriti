import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Container, Row, Col, Card, Form, Button, Badge, Modal } from 'react-bootstrap';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Calendar, Check, ChevronDown, Copy, CreditCard, Eye, EyeOff, KeyRound, LayoutDashboard, Loader2, LogOut, Pencil, Plus, Printer, RefreshCw, Share2, Trophy, User, UserPlus, Users, X } from 'lucide-react';
import { getSafeAuthErrorMessage, validateStrongPassword } from '../components/ui/auth-fuse';
import RegistrationDetailsPanel, { buildPassDisplayData } from '../components/RegistrationDetailsPanel';
import {
  deriveAccommodationId,
  deriveFlagsFromAccommodationId,
  formatAccommodationChoiceLabel,
  getAccommodationStatusMeta,
} from '../lib/accommodation';
import EntryPassPrintModal from '../components/EntryPassPrintModal';
import { TechnoritiEmblem, TechnoritiWordmark } from '../components/TechnoritiLogo';
import { ThemedGravityStars } from '../components/ui/themed-gravity-stars';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { competitionsList, groupCompetitionsByCategory, mergeCompetitionsWithDb } from '../content/events';
import { biharEngineeringColleges } from '../content/colleges';
import CollegeSelect from '../components/ui/CollegeSelect';
import ThemedSelect from '../components/ui/ThemedSelect';
import PaymentScreenshotField, {
  attachPaymentScreenshot,
  uploadPaymentScreenshot,
} from '../components/ui/PaymentScreenshotField';
import {
  getMissingProfileFields,
  PROFILE_REQUIRED_FIELDS,
  TSHIRT_SIZE_OPTIONS,
  YEAR_OF_STUDY_OPTIONS,
} from '../lib/profileRequirements';
import {
  STAY_DAYS_OPTIONS,
  STAY_PLAN_META,
  buildDefaultAdditionalEntry,
  clampStayDays,
  clampTeamSize,
  collectUserParticipatingArenas,
  computeIndividualStayFee,
  formatStayWithDays,
  formatTeamModeSummary,
  getTeamSizeOptions,
  normalizeTeamName,
  parseTeamRange,
} from '../lib/competitionSelection';
import {
  callEdgeFunction,
  checkTeamNameAvailability,
  fetchPublicCompetitionsCatalog,
  isRegistrationOpen,
  isSupabaseConfigured,
  supabase,
} from '../lib/supabaseClient';
import {
  AnimatedSidebar,
  AnimatedSidebarClose,
  AnimatedSidebarContent,
  AnimatedSidebarFooter,
  AnimatedSidebarGroup,
  AnimatedSidebarGroupContent,
  AnimatedSidebarGroupLabel,
  AnimatedSidebarHeader,
  AnimatedSidebarInset,
  AnimatedSidebarMenu,
  AnimatedSidebarMenuBadge,
  AnimatedSidebarMenuButton,
  AnimatedSidebarMenuItem,
  AnimatedSidebarProvider,
  AnimatedSidebarRail,
  AnimatedSidebarTrigger,
} from '../components/ui/animated-sidebar';
import './Register.scss';

const STATUS_BADGE = {
  PENDING_PAYMENT: 'warning',
  PENDING_VERIFICATION: 'info',
  VERIFIED: 'success',
  REJECTED: 'danger',
  REFUND_REVIEW: 'danger',
  REFUNDED: 'secondary',
};

function sortPaymentsNewestFirst(payments) {
  if (!Array.isArray(payments)) return [];
  return [...payments].sort(
    (a, b) => new Date(b?.submitted_at || 0).getTime() - new Date(a?.submitted_at || 0).getTime(),
  );
}

const STAY_PLAN_ORDER = ['none', 'lodging', 'mess', 'both'];

function DashboardLoadingState({ label, cards = 0 }) {
  return (
    <div className="dash-loading-state" role="status" aria-live="polite" aria-busy="true">
      <div className="dash-loading-status">
        <span className="dash-loading-spinner" aria-hidden="true">
          <Loader2 size={15} className="spin-icon" />
        </span>
        <span className="dash-loading-label">{label}</span>
      </div>

      {cards > 0 && (
        <div className="d-flex flex-column gap-3 mt-3" aria-hidden="true">
          {Array.from({ length: cards }, (_, idx) => (
            <div key={idx} className="dashboard-reg-card dash-loading-card p-3 p-sm-4">
              <div className="dash-loading-topbar">
                <span className="dash-skeleton-pill dash-skeleton-shimmer" />
                <span className="dash-skeleton-badge dash-skeleton-shimmer" />
              </div>
              <div className="dash-skeleton-title dash-skeleton-shimmer mt-3" />
              <div className="dash-skeleton-subtitle dash-skeleton-shimmer mt-2" />
              <div className="dash-loading-meta-grid mt-3">
                <div className="dash-skeleton-tile dash-skeleton-shimmer" />
                <div className="dash-skeleton-tile dash-skeleton-shimmer" />
              </div>
              <div className="dash-loading-actions mt-3">
                <span className="dash-skeleton-btn dash-skeleton-shimmer" />
                <span className="dash-skeleton-btn is-sm dash-skeleton-shimmer" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StayPlanSelector({
  title = 'Choose Your Campus Stay & Dining',
  subtitle = 'Individual stay for you only — billed per day.',
  accommodationId = 'none',
  accommodationDays = 1,
  accomRates,
  eventFeeInr = 0,
  eventFeeLabel = 'Event Join Fee',
  totalLabel = 'Final Bill',
  disabled = false,
  onChange,
}) {
  const cleanId = STAY_PLAN_META[accommodationId] ? accommodationId : 'none';
  const days = cleanId === 'none' ? 1 : clampStayDays(accommodationDays);
  const dailyRate = Math.max(0, Number(accomRates?.[cleanId] ?? 0));
  const stayFee = computeIndividualStayFee(cleanId, days, accomRates);
  const baseEventFee = Math.max(0, Number(eventFeeInr) || 0);
  const finalBill = baseEventFee + stayFee;

  return (
    <div
      className="p-3 rounded-3 mt-3"
      style={{
        background: 'rgba(18, 12, 28, 0.72)',
        border: '1px solid rgba(133, 151, 247, 0.28)',
      }}
    >
      <div className="d-flex flex-wrap align-items-baseline justify-content-between gap-2 mb-2">
        <div>
          <div className="text-white fw-semibold small">{title}</div>
          {subtitle && (
            <div className="text-white-50" style={{ fontSize: '0.76rem' }}>
              {subtitle}
            </div>
          )}
        </div>
        <span className="badge bg-purple-glow">
          {formatStayWithDays(cleanId, days)}
        </span>
      </div>

      <div className="row g-2" role="group" aria-label="Select your campus stay plan">
        {STAY_PLAN_ORDER.map((planId) => {
          const meta = STAY_PLAN_META[planId];
          const active = cleanId === planId;
          const rate = Math.max(0, Number(accomRates?.[planId] ?? 0));
          return (
            <div key={planId} className="col-6 col-md-3">
              <button
                type="button"
                disabled={disabled}
                aria-pressed={active}
                onClick={() => onChange({ accommodation_id: planId, accommodation_days: planId === 'none' ? 1 : days })}
                className="w-100 h-100 text-start p-2.5 rounded-3"
                style={{
                  minHeight: '44px',
                  background: active ? 'rgba(96, 113, 228, 0.2)' : 'rgba(255, 255, 255, 0.04)',
                  border: active ? '1px solid rgba(217, 70, 239, 0.85)' : '1px solid rgba(255, 255, 255, 0.14)',
                  color: '#fff',
                  transition: 'border-color 0.15s ease, background 0.15s ease',
                }}
              >
                <div className="fw-semibold" style={{ fontSize: '0.82rem' }}>{meta.shortLabel}</div>
                <div className={planId === 'both' ? 'text-purple fw-bold' : 'text-white-75 fw-semibold'} style={{ fontSize: '0.8rem' }}>
                  {planId === 'none' ? `₹${rate}` : `₹${rate} / day`}
                </div>
                <div className="text-white-50" style={{ fontSize: '0.7rem', lineHeight: 1.25 }}>
                  {meta.desc}
                </div>
              </button>
            </div>
          );
        })}
      </div>

      {cleanId !== 'none' && (
        <div className="mt-3 pt-2 border-top border-secondary d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div>
            <div className="text-white fw-semibold" style={{ fontSize: '0.8rem' }}>
              Stay Duration (Days)
            </div>
            <div className="text-white-50" style={{ fontSize: '0.75rem' }}>
              ₹{dailyRate}/day × {days} {days === 1 ? 'day' : 'days'} = <strong className="text-purple">₹{stayFee}</strong>
            </div>
          </div>
          <div className="d-flex flex-wrap gap-1" role="group" aria-label="Select stay duration in days">
            {STAY_DAYS_OPTIONS.map((opt) => {
              const isDayActive = String(days) === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={disabled}
                  aria-pressed={isDayActive}
                  className={`btn btn-sm rounded-pill px-2.5 py-1 ${isDayActive ? 'btn-purple' : 'btn-outline-light'}`}
                  onClick={() => onChange({ accommodation_id: cleanId, accommodation_days: Number(opt.value) })}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div
        className="mt-3 pt-2 border-top border-secondary d-flex flex-wrap align-items-center justify-content-between gap-2 small"
        aria-live="polite"
      >
        <div className="text-white-75 d-flex flex-wrap align-items-center gap-2">
          <span>{eventFeeLabel}: <strong className="text-white">₹{baseEventFee}</strong></span>
          <span className="text-white-50">+</span>
          <span>
            Stay ({formatStayWithDays(cleanId, days)}): <strong className="text-white">₹{stayFee}</strong>
          </span>
        </div>
        <div className="d-flex align-items-center gap-2">
          <span className="text-white-50">{totalLabel}:</span>
          <span className="fs-6 fw-bold text-purple">₹{finalBill}</span>
        </div>
      </div>
    </div>
  );
}

const Dashboard = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isLight } = useTheme();
  const {
    configured,
    loading: authLoading,
    session,
    profile,
    profileLoadError,
    mfaLoadError,
    hasPassword,
    registrationOpen: ctxRegOpen,
    registrationStatusLoading: ctxRegLoading,
    registrationStatusError,
    refreshPasswordStatus,
    refreshProfile,
    refreshRegistrationStatus,
    signOut,
  } = useAuth();
  const registrationOpen = typeof ctxRegOpen === 'boolean' ? ctxRegOpen : isRegistrationOpen();

  const initialJoinCode = useMemo(() => {
    const raw = new URLSearchParams(location.search).get('join') || '';
    return raw.trim().toUpperCase();
  }, [location.search]);

  const editRouteId = useMemo(() => {
    const match = String(location.pathname || '').match(/^\/dashboard\/edit\/([^/]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  }, [location.pathname]);
  const isEditPage = Boolean(editRouteId);

  const [registrations, setRegistrations] = useState([]);
  const [joinedRegistrations, setJoinedRegistrations] = useState([]);
  const [pricingSettings, setPricingSettings] = useState({ first_team_fee_inr: 250, repeat_team_fee_inr: 100 });
  const [hasPaidFirstPass, setHasPaidFirstPass] = useState(Boolean(profile?.has_paid_first_pass));
  const [paymentDetails, setPaymentDetails] = useState({
    configured: false,
    bank_name: '',
    account_number: '',
    ifsc_code: '',
  });
  const [loadingData, setLoadingData] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState(null);
  const [dataError, setDataError] = useState('');

  // Editable Profile State (non-privileged fields only)
  const [profileForm, setProfileForm] = useState({
    full_name: '',
    roll_number: '',
    phone: '',
    college: '',
    branch: '',
    year_of_study: '',
    tshirt_size: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [activeSection, setActiveSection] = useState(initialJoinCode ? 'joined' : 'overview');
  const [isOtherCollege, setIsOtherCollege] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileError, setProfileError] = useState('');
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [accountPassword, setAccountPassword] = useState('');
  const [accountConfirmPassword, setAccountConfirmPassword] = useState('');
  const [showAccountPassword, setShowAccountPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState('');
  const [passwordError, setPasswordError] = useState('');

  // UTR Submission Modal State
  const [activeReg, setActiveReg] = useState(null);
  const [utrInput, setUtrInput] = useState('');
  const [utrScreenshot, setUtrScreenshot] = useState(null);
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [utrCompressing, setUtrCompressing] = useState(false);
  const [utrError, setUtrError] = useState('');
  const [copiedBankField, setCopiedBankField] = useState('');

  // Standalone / Late Payment Screenshot Upload State
  const [proofModalTarget, setProofModalTarget] = useState(null);
  const [standaloneScreenshot, setStandaloneScreenshot] = useState(null);
  const [uploadingScreenshot, setUploadingScreenshot] = useState(false);
  const [standaloneCompressing, setStandaloneCompressing] = useState(false);
  const profileFormDirtyRef = useRef(false);
  const lastSyncedProfileIdRef = useRef('');
  const [screenshotStatusMsg, setScreenshotStatusMsg] = useState('');
  const [screenshotErrMsg, setScreenshotErrMsg] = useState('');

  // Registration Edit Modal State
  const [catalog, setCatalog] = useState(competitionsList);
  const [accomRates, setAccomRates] = useState({ none: 0, lodging: 50, mess: 125, both: 175 });
  const [editingReg, setEditingReg] = useState(null);
  const [editForm, setEditForm] = useState({
    full_name: '',
    roll_number: '',
    phone: '',
    college: '',
    branch: '',
    year_of_study: '',
    team_name: '',
    primary_arena_id: competitionsList[0]?.id || 'hackathon',
    team_size: 1,
    additional_arena_ids: [],
    accommodation_id: 'none',
    accommodation_days: 1,
  });
  const [updatingAccomKey, setUpdatingAccomKey] = useState('');
  const [isEditOtherCollege, setIsEditOtherCollege] = useState(false);
  const [editAdditionalSelection, setEditAdditionalSelection] = useState('');
  const [editAdditionalConfigs, setEditAdditionalConfigs] = useState({});
  const [editAdditionalNameChecks, setEditAdditionalNameChecks] = useState({});
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');
  const [editTeamNameCheck, setEditTeamNameCheck] = useState({ status: 'idle', conflicts: [] });
  const [editPrimaryNameRetryNonce, setEditPrimaryNameRetryNonce] = useState(0);
  const [editAdditionalNameRetryNonce, setEditAdditionalNameRetryNonce] = useState(0);
  const [dashboardNotice, setDashboardNotice] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState(initialJoinCode);
  const [joinPreviewRetryNonce, setJoinPreviewRetryNonce] = useState(0);
  const [joinStayConfig, setJoinStayConfig] = useState({ accommodation_id: 'none', accommodation_days: 1 });
  const [pendingJoinCode, setPendingJoinCode] = useState('');
  const [pendingRegisterRedirect, setPendingRegisterRedirect] = useState(false);
  const [serverProfile, setServerProfile] = useState(null);
  const [profileMissingKeys, setProfileMissingKeys] = useState([]);
  const [joiningTeam, setJoiningTeam] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [joinPreview, setJoinPreview] = useState({ status: 'idle', matches: [], code: '' });
  const [editingMemberStayId, setEditingMemberStayId] = useState('');
  const [memberStayDraft, setMemberStayDraft] = useState({ accommodation_id: 'none', accommodation_days: 1 });
  const [savingMemberStay, setSavingMemberStay] = useState(false);
  const [memberStayError, setMemberStayError] = useState('');
  const [copiedTarget, setCopiedTarget] = useState('');
  const [printingPassData, setPrintingPassData] = useState(null);
  const [expandedDetailsIds, setExpandedDetailsIds] = useState({});
  const [removeMemberTarget, setRemoveMemberTarget] = useState(null);
  const [removingMemberId, setRemovingMemberId] = useState('');
  const [removeMemberError, setRemoveMemberError] = useState('');

  const toggleDetailsFor = (key) => {
    setExpandedDetailsIds((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  const copyTimerRef = useRef(null);
  const profileCardRef = useRef(null);
  const userId = session?.user?.id || '';

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCodeInput(initialJoinCode);
      setActiveSection('joined');
    }
  }, [initialJoinCode]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!editingReg?.id || !editForm.primary_arena_id) {
      setEditTeamNameCheck({ status: 'idle', conflicts: [] });
      return;
    }
    const cleaned = normalizeTeamName(editForm.team_name);
    if (cleaned.length < 2) {
      setEditTeamNameCheck({ status: 'idle', conflicts: [] });
      return;
    }

    const compId = editForm.primary_arena_id;
    let cancelled = false;
    setEditTeamNameCheck({ status: 'checking', conflicts: [] });
    const timer = window.setTimeout(() => {
      checkTeamNameAvailability(cleaned, [compId], editingReg.id)
        .then((res) => {
          if (cancelled) return;
          if (res?.available === false) {
            setEditTeamNameCheck({
              status: 'taken',
              conflicts: Array.isArray(res.conflicting_competition_ids) ? res.conflicting_competition_ids : [compId],
            });
          } else {
            setEditTeamNameCheck({ status: 'available', conflicts: [] });
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setEditTeamNameCheck({
              status: 'error',
              conflicts: [],
              error: err?.message || 'Unable to verify team name right now.',
            });
          }
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [editingReg?.id, editForm.team_name, editForm.primary_arena_id, editPrimaryNameRetryNonce]);

  const editAdditionalCheckKey = useMemo(
    () =>
      JSON.stringify(
        (editForm.additional_arena_ids || []).map((id) => ({
          id,
          teamName: normalizeTeamName(editAdditionalConfigs[id]?.teamName),
        })),
      ),
    [editForm.additional_arena_ids, editAdditionalConfigs],
  );

  useEffect(() => {
    if (!editingReg?.id) {
      setEditAdditionalNameChecks({});
      return;
    }
    const entries = JSON.parse(editAdditionalCheckKey);
    if (!entries.length) {
      setEditAdditionalNameChecks({});
      return;
    }

    const immediate = {};
    const pending = [];
    for (const entry of entries) {
      if (entry.teamName.length < 2) {
        immediate[entry.id] = { status: 'idle' };
      } else {
        immediate[entry.id] = { status: 'checking' };
        pending.push(entry);
      }
    }
    setEditAdditionalNameChecks(immediate);
    if (!pending.length) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      Promise.all(
        pending.map(async (entry) => {
          try {
            const res = await checkTeamNameAvailability(entry.teamName, [entry.id], editingReg.id);
            return [entry.id, { status: res?.available === false ? 'taken' : 'available' }];
          } catch (err) {
            return [entry.id, { status: 'error', error: err?.message || 'Unable to verify team name right now.' }];
          }
        }),
      ).then((results) => {
        if (cancelled) return;
        setEditAdditionalNameChecks((prev) => {
          const next = { ...prev };
          for (const [id, state] of results) {
            next[id] = state;
          }
          return next;
        });
      });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [editingReg?.id, editAdditionalCheckKey, editAdditionalNameRetryNonce]);

  useEffect(() => {
    if (!authLoading && configured && !userId) {
      const target = `/dashboard${location.search || ''}`;
      navigate(`/signin?redirect=${encodeURIComponent(target)}`, { replace: true });
    }
  }, [authLoading, configured, userId, navigate, location.search]);

  useEffect(() => {
    if (profile) {
      const nextId = String(profile.id || '');
      const switchedUser = lastSyncedProfileIdRef.current !== nextId;
      if (!profileFormDirtyRef.current || switchedUser) {
        lastSyncedProfileIdRef.current = nextId;
        profileFormDirtyRef.current = false;
        const collegeVal = profile.college || '';
        setProfileForm({
          full_name: profile.full_name || '',
          roll_number: profile.roll_number || '',
          phone: profile.phone || '',
          college: collegeVal,
          branch: profile.branch || '',
          year_of_study: profile.year_of_study || '',
          tshirt_size: profile.tshirt_size || '',
        });
        setIsOtherCollege(Boolean(collegeVal) && !biharEngineeringColleges.includes(collegeVal));
      }
      if (typeof profile.has_paid_first_pass === 'boolean') {
        setHasPaidFirstPass(profile.has_paid_first_pass);
      }
    }
  }, [profile]);

  const isProfileActive = Boolean(profile && profile.is_active !== false);

  const loadDashboard = useCallback(async ({ silent = false } = {}) => {
    if (!configured || !userId || authLoading || profileLoadError || !isProfileActive) return null;
    const seq = ++loadSeqRef.current;
    if (!silent) {
      setLoadingData(true);
    }
    setDataError('');
    try {
      const res = await callEdgeFunction('get-my-registrations', { method: 'GET' });
      if (!mountedRef.current || seq !== loadSeqRef.current) return null;
      setRegistrations(Array.isArray(res.registrations) ? res.registrations : []);
      setJoinedRegistrations(Array.isArray(res.joined_registrations) ? res.joined_registrations : []);
      if (res.profile) {
        setServerProfile(res.profile);
      }
      if (res.pricing_settings) {
        setPricingSettings({
          first_team_fee_inr: Number(res.pricing_settings.first_team_fee_inr ?? 250),
          repeat_team_fee_inr: Number(res.pricing_settings.repeat_team_fee_inr ?? 100),
        });
      }
      const verifiedFallback =
        (Array.isArray(res.registrations) && res.registrations.some((r) => r.status === 'VERIFIED')) ||
        (Array.isArray(res.joined_registrations) && res.joined_registrations.some((r) => r.member_payment_status === 'VERIFIED'));
      const resolvedPaid =
        typeof res.has_paid_first_pass === 'boolean'
          ? res.has_paid_first_pass
          : typeof res.profile?.has_paid_first_pass === 'boolean'
            ? res.profile.has_paid_first_pass
            : Boolean(verifiedFallback || profile?.has_paid_first_pass);
      setHasPaidFirstPass(resolvedPaid);
      const rawPayDetails = res.payment_details || res.upi_config || {};
      const bankNameVal = String(rawPayDetails.bank_name || '').trim();
      const accountNumberVal = String(rawPayDetails.account_number || '').trim();
      const ifscCodeVal = String(rawPayDetails.ifsc_code || '').trim().toUpperCase();
      setPaymentDetails({
        configured: Boolean(rawPayDetails.configured && bankNameVal && accountNumberVal && ifscCodeVal),
        bank_name: bankNameVal,
        account_number: accountNumberVal,
        ifsc_code: ifscCodeVal,
      });
      setLastRefreshedAt(new Date());
      return res;
    } catch (err) {
      if (!mountedRef.current || seq !== loadSeqRef.current) return null;
      setDataError(err.message || 'Unable to load dashboard.');
      return null;
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current && !silent) {
        setLoadingData(false);
      }
    }
  }, [configured, userId, authLoading, profileLoadError, isProfileActive, profile?.has_paid_first_pass]);

  const handleRefreshDashboard = useCallback(async () => {
    if (refreshing || loadingData) return;
    setRefreshing(true);
    try {
      await Promise.all([
        loadDashboard({ silent: true }),
        typeof refreshProfile === 'function' ? refreshProfile().catch(() => null) : Promise.resolve(null),
        typeof refreshRegistrationStatus === 'function' ? refreshRegistrationStatus().catch(() => null) : Promise.resolve(null),
      ]);
    } finally {
      if (mountedRef.current) {
        setRefreshing(false);
      }
    }
  }, [refreshing, loadingData, loadDashboard, refreshProfile, refreshRegistrationStatus]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Sync active competitions & accommodation plans for registration editing
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let mounted = true;
    Promise.all([
      fetchPublicCompetitionsCatalog(),
      supabase.from('accommodation_plans').select('id, price_per_person_inr, is_active').eq('is_active', true),
    ]).then(([cRes, aRes]) => {
      if (!mounted) return;
      if (Array.isArray(cRes.data) && cRes.data.length > 0) {
        const nextCatalog = mergeCompetitionsWithDb(cRes.data);
        if (nextCatalog.length > 0) {
          setCatalog(nextCatalog);
        }
      }
      if (Array.isArray(aRes.data) && aRes.data.length > 0) {
        const nextRates = { none: 0, lodging: 50, mess: 125, both: 175 };
        for (const row of aRes.data) {
          nextRates[row.id] = Number(row.price_per_person_inr);
        }
        setAccomRates(nextRates);
      }
    }).catch(() => { });
    return () => {
      mounted = false;
    };
  }, []);

  const handleCopyBankField = async (value, fieldKey) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedBankField(fieldKey);
      window.setTimeout(() => setCopiedBankField(''), 2000);
    } catch {
      setUtrError(`Copy failed — please enter manually: ${value}`);
    }
  };

  const openProfileForAction = useCallback((message, missingList = [], { joinCode = '', redirectAfterSave = false } = {}) => {
    setPendingJoinCode(joinCode);
    setPendingRegisterRedirect(redirectAfterSave);
    setShowProfile(true);
    setProfileMsg('');
    setProfileError(message);
    setProfileMissingKeys(missingList.map((f) => f.key));
    if (joinCode) {
      setJoinError(`Complete your profile details above to join team ${joinCode}.`);
    }
    window.setTimeout(() => {
      profileCardRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      const firstInputId = missingList[0]?.inputId;
      if (firstInputId) {
        document.getElementById(firstInputId)?.focus?.();
      }
    }, 60);
  }, []);

  const openProfileForJoin = useCallback((code, message, missingList = []) => {
    openProfileForAction(message, missingList, { joinCode: code, redirectAfterSave: false });
  }, [openProfileForAction]);

  const handleStartNewRegistration = () => {
    const missingForm = getMissingProfileFields(profileForm);
    const missingSaved = getMissingProfileFields(serverProfile || profile || {});
    if (missingForm.length > 0 || missingSaved.length > 0) {
      const missingToShow = missingForm.length > 0 ? missingForm : missingSaved;
      const msg = missingForm.length > 0
        ? `Complete ${missingForm.map((f) => f.label).join(', ')} and save your profile before creating a new registration.`
        : 'Save your complete Account Profile details before creating a new registration.';
      openProfileForAction(msg, missingToShow, { joinCode: '', redirectAfterSave: true });
      return;
    }
    navigate('/register');
  };

  useEffect(() => {
    const cleaned = joinCodeInput.trim().toUpperCase().replace(/\s+/g, '');
    if (!registrationOpen || !configured || !userId || authLoading || profileLoadError || !isProfileActive || cleaned.length < 4) {
      setJoinPreview({ status: 'idle', matches: [], code: cleaned });
      return;
    }

    let cancelled = false;
    setJoinPreview((prev) => ({
      status: 'loading',
      matches: prev.code === cleaned ? prev.matches : [],
      code: cleaned,
    }));

    const timer = window.setTimeout(async () => {
      try {
        const res = await callEdgeFunction('join-registration', {
          method: 'POST',
          body: { action: 'preview', pass_code: cleaned },
        });
        if (cancelled || !mountedRef.current) return;
        if (res?.payment_details) {
          const pd = res.payment_details;
          const bName = String(pd.bank_name || '').trim();
          const accNum = String(pd.account_number || '').trim();
          const ifsc = String(pd.ifsc_code || '').trim().toUpperCase();
          if (bName && accNum && ifsc) {
            setPaymentDetails({
              configured: true,
              bank_name: bName,
              account_number: accNum,
              ifsc_code: ifsc,
            });
          }
        }
        if (Array.isArray(res?.accommodation_plans) && res.accommodation_plans.length > 0) {
          setAccomRates((prev) => {
            const next = { ...prev };
            for (const row of res.accommodation_plans) {
              if (row?.id && row.price_per_person_inr != null) {
                next[row.id] = Number(row.price_per_person_inr);
              }
            }
            return next;
          });
        }
        if (Array.isArray(res?.matches)) {
          setJoinPreview({
            status: res.matches.length > 0 ? 'found' : 'not_found',
            matches: res.matches,
            code: cleaned,
          });
        } else {
          setJoinPreview({
            status: 'error',
            matches: [],
            code: cleaned,
            error: 'Unable to verify team code right now. Please retry.',
          });
        }
      } catch (err) {
        if (!cancelled && mountedRef.current) {
          setJoinPreview({
            status: 'error',
            matches: [],
            code: cleaned,
            error: err?.message || 'Unable to verify team code right now.',
          });
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [joinCodeInput, registrationOpen, configured, userId, authLoading, profileLoadError, isProfileActive, joinPreviewRetryNonce]);

  const executeJoinByCode = async (code, previewHint = null) => {
    setJoinError('');
    setDashboardNotice('');
    setJoiningTeam(true);
    const chosenStayId = STAY_PLAN_META[joinStayConfig.accommodation_id] ? joinStayConfig.accommodation_id : 'none';
    const chosenStayDays = chosenStayId === 'none' ? 1 : clampStayDays(joinStayConfig.accommodation_days);
    try {
      const res = await callEdgeFunction('join-registration', {
        method: 'POST',
        body: chosenStayId !== 'none'
          ? {
            pass_code: code,
            accommodation_id: chosenStayId,
            accommodation_days: chosenStayDays,
          }
          : { pass_code: code },
      });
      if (!mountedRef.current) return;
      const membership = res?.membership;
      const resPayment = res?.payment_details || res?.upi_payment;
      if (resPayment) {
        const bName = String(resPayment.bank_name || '').trim();
        const accNum = String(resPayment.account_number || '').trim();
        const ifsc = String(resPayment.ifsc_code || '').trim().toUpperCase();
        if (bName && accNum && ifsc) {
          setPaymentDetails({
            configured: true,
            bank_name: bName,
            account_number: accNum,
            ifsc_code: ifsc,
          });
        }
      }
      setJoinCodeInput('');
      setJoinPreview({ status: 'idle', matches: [], code: '' });
      setJoinStayConfig({ accommodation_id: 'none', accommodation_days: 1 });
      setPendingJoinCode('');
      setProfileMissingKeys([]);
      setDashboardNotice(
        membership?.already_joined
          ? `You are already part of team ${membership.pass_code}.`
          : membership?.fee_inr > 0 && membership?.payment_status !== 'VERIFIED'
            ? `Joined team ${membership?.pass_code || code}! Your total bill is ₹${membership.fee_inr}. Complete payment below and submit your 12-digit UTR.`
            : `Joined team ${membership?.pass_code || code} successfully.`,
      );
      const shouldOpenPaymentModal = Boolean(
        membership &&
        membership.member_id &&
        Number(membership.fee_inr) > 0 &&
        membership.payment_status !== 'VERIFIED',
      );
      if (shouldOpenPaymentModal) {
        setUtrError('');
        setUtrInput('');
        setUtrScreenshot(null);
        setActiveReg({
          id: membership.registration_id,
          member_id: membership.member_id,
          pass_code: membership.pass_code || code,
          team_name: membership.team_name || previewHint?.team_name || '',
          primary_competition: membership.primary_competition || (previewHint?.competition_title ? { title: previewHint.competition_title } : null),
          primary_arena_id: membership.primary_arena_id || previewHint?.primary_arena_id || '',
          accommodation_id: membership.accommodation_id || chosenStayId || 'none',
          accommodation_days: clampStayDays(membership.accommodation_days || chosenStayDays),
          accommodation_fee_snapshot_inr: Number(membership.accommodation_fee_snapshot_inr ?? 0),
          event_fee_inr: Number(membership.event_fee_snapshot_inr ?? Math.max(0, Number(membership.fee_inr ?? 0) - Number(membership.accommodation_fee_snapshot_inr ?? 0))),
          computed_total_inr: Number(membership.fee_inr),
          is_member_payment: true,
          justJoined: !membership.already_joined,
        });
      }
      const dashRes = await loadDashboard();
      if (mountedRef.current && shouldOpenPaymentModal && Array.isArray(dashRes?.joined_registrations)) {
        const matchedRow = dashRes.joined_registrations.find(
          (r) => String(r.member_id) === String(membership.member_id) || String(r.id) === String(membership.registration_id),
        );
        if (matchedRow) {
          setActiveReg((prev) =>
            prev && String(prev.id) === String(matchedRow.id)
              ? {
                ...prev,
                team_name: matchedRow.team_name || prev.team_name,
                primary_competition: matchedRow.primary_competition || prev.primary_competition,
                primary_arena_id: matchedRow.primary_arena_id || prev.primary_arena_id,
                accommodation_id: matchedRow.member_accommodation_id || prev.accommodation_id,
                accommodation_days: clampStayDays(matchedRow.member_accommodation_days || prev.accommodation_days),
                accommodation_fee_snapshot_inr: Number(matchedRow.member_accommodation_fee_inr ?? prev.accommodation_fee_snapshot_inr ?? 0),
                event_fee_inr: Number(matchedRow.member_event_fee_inr ?? prev.event_fee_inr ?? 0),
              }
              : prev,
          );
        }
      }
    } catch (err) {
      if (mountedRef.current) {
        const msg = err?.message || 'Unable to join with that team code.';
        if (msg.toLowerCase().includes('complete your profile')) {
          const missing = getMissingProfileFields(profileForm);
          openProfileForJoin(
            code,
            msg,
            missing.length > 0 ? missing : PROFILE_REQUIRED_FIELDS,
          );
        } else {
          setPendingJoinCode('');
          setJoinError(msg);
        }
      }
    } finally {
      if (mountedRef.current) {
        setJoiningTeam(false);
      }
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!supabase || !userId) return;
    const cleanPhone = profileForm.phone.replace(/\D/g, '').slice(0, 10);
    if (cleanPhone && cleanPhone.length !== 10) {
      setProfileMissingKeys((prev) => (prev.includes('phone') ? prev : [...prev, 'phone']));
      setProfileError('Phone number must be exactly 10 digits.');
      setProfileMsg('');
      return;
    }

    const normalizedValues = {
      full_name: profileForm.full_name.trim(),
      roll_number: profileForm.roll_number.trim(),
      phone: cleanPhone,
      college: profileForm.college.trim(),
      branch: profileForm.branch.trim(),
      year_of_study: profileForm.year_of_study.trim(),
      tshirt_size: profileForm.tshirt_size.trim().toUpperCase(),
    };

    const missing = getMissingProfileFields(normalizedValues);
    if (missing.length > 0) {
      setProfileMissingKeys(missing.map((f) => f.key));
      setProfileError(
        pendingJoinCode
          ? `Please fill in ${missing.map((f) => f.label).join(', ')} to join team ${pendingJoinCode}.`
          : `Please fill in ${missing.map((f) => f.label).join(', ')} to complete your Account Profile.`,
      );
      setProfileMsg('');
      document.getElementById(missing[0].inputId)?.focus?.();
      return;
    }

    setSavingProfile(true);
    setProfileMsg('');
    setProfileError('');
    try {
      const { data: updatedRow, error } = await supabase
        .from('profiles')
        .update(normalizedValues)
        .eq('id', userId)
        .select('id')
        .maybeSingle();
      if (error) {
        if (mountedRef.current) {
          setProfileError(error.message || 'Unable to save profile.');
        }
        return;
      }
      if (!updatedRow) {
        if (mountedRef.current) {
          setProfileError('Unable to save profile. Your account may be inactive or missing.');
        }
        return;
      }
      profileFormDirtyRef.current = false;
      const updated = await refreshProfile();
      if (!mountedRef.current) return;
      setServerProfile((prev) => ({ ...(prev || {}), ...(updated || {}), ...normalizedValues }));
      setProfileMissingKeys([]);
      if (pendingJoinCode) {
        const codeToJoin = pendingJoinCode;
        setPendingJoinCode('');
        setPendingRegisterRedirect(false);
        setShowProfile(false);
        setActiveSection('joined');
        await executeJoinByCode(codeToJoin);
        return;
      }
      if (pendingRegisterRedirect) {
        setPendingRegisterRedirect(false);
        setShowProfile(false);
        navigate('/register');
        return;
      }
      if (updated) {
        setProfileMsg('');
        setDashboardNotice('Profile saved.');
        setShowProfile(false);
        setActiveSection((prev) => (prev === 'profile' ? 'overview' : prev));
      } else {
        setProfileError('Profile saved, but could not refresh the latest server view. Reload to verify.');
      }
    } catch (err) {
      if (mountedRef.current) {
        setProfileError(err?.message || 'Unable to update profile right now.');
      }
    } finally {
      if (mountedRef.current) {
        setSavingProfile(false);
      }
    }
  };

  const handleSaveAccountPassword = async (e) => {
    e.preventDefault();
    if (savingPassword) return;
    setPasswordMsg('');
    setPasswordError('');

    const pwErr = validateStrongPassword(accountPassword);
    if (pwErr) {
      setPasswordError(pwErr);
      return;
    }
    if (accountPassword !== accountConfirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }
    if (!configured || !supabase?.auth?.updateUser) {
      setPasswordError('Authentication service is currently unavailable. Please try again later.');
      return;
    }

    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: accountPassword });
      if (!mountedRef.current) return;
      if (error) {
        setPasswordError(getSafeAuthErrorMessage(error, 'Unable to update password right now.'));
        return;
      }
      await refreshPasswordStatus?.();
      if (!mountedRef.current) return;
      setAccountPassword('');
      setAccountConfirmPassword('');
      setShowPasswordForm(false);
      setPasswordMsg('Password saved. You can now sign in with email and password.');
    } catch {
      if (mountedRef.current) {
        setPasswordError('Unable to update password right now.');
      }
    } finally {
      if (mountedRef.current) {
        setSavingPassword(false);
      }
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!removeMemberTarget?.reg?.id || !removeMemberTarget?.member?.id) return;
    const { reg, member } = removeMemberTarget;
    if (member.payment_status === 'VERIFIED') {
      setRemoveMemberError('Verified team members cannot be removed by the team leader.');
      return;
    }
    setRemovingMemberId(member.id);
    setRemoveMemberError('');
    try {
      await callEdgeFunction('join-registration', {
        method: 'DELETE',
        body: {
          registration_id: reg.id,
          member_id: member.id,
        },
      });
      if (!mountedRef.current) return;
      setRemoveMemberTarget(null);
      setDashboardNotice(
        `Removed ${member.full_name || 'teammate'} from ${reg.team_name ? `Team ${reg.team_name}` : reg.pass_code}.`,
      );
      await loadDashboard();
    } catch (err) {
      if (mountedRef.current) {
        setRemoveMemberError(err?.message || 'Unable to remove this team member.');
      }
    } finally {
      if (mountedRef.current) {
        setRemovingMemberId('');
      }
    }
  };

  const handleSaveStandaloneScreenshot = async ({ targetType, targetId, compressed }) => {
    if (!compressed || !targetId) return;
    setUploadingScreenshot(true);
    setScreenshotErrMsg('');
    setScreenshotStatusMsg('');
    try {
      await attachPaymentScreenshot({ targetType, targetId, compressed });
      if (!mountedRef.current) return;
      setStandaloneScreenshot(null);
      setScreenshotStatusMsg('Payment screenshot compressed, uploaded & attached cleanly.');
      await loadDashboard();
      if (proofModalTarget) {
        setDashboardNotice('Payment screenshot uploaded & attached for admin verification.');
        setProofModalTarget(null);
      }
    } catch (err) {
      if (mountedRef.current) {
        setScreenshotErrMsg(err?.message || 'Could not upload payment screenshot.');
      }
    } finally {
      if (mountedRef.current) {
        setUploadingScreenshot(false);
      }
    }
  };

  const handleSubmitUtr = async (e) => {
    e.preventDefault();
    if (submittingUtr || utrCompressing) return;
    setUtrError('');
    if (!registrationOpen) {
      setUtrError('Registrations open soon.');
      setUtrError(registrationStatusError || 'Registrations open soon.');
      return;
    }
    if (!activeReg?.id) {
      setUtrError('No active registration selected.');
      return;
    }
    const clean = utrInput.trim();
    if (!/^\d{12}$/.test(clean)) {
      setUtrError('UTR must be exactly 12 numeric digits.');
      return;
    }
    setSubmittingUtr(true);
    try {
      let screenshotPath = null;
      if (utrScreenshot) {
        const isMemberTarget =
          (activeReg.target_type === 'member' || activeReg.is_member_payment) &&
          Boolean(activeReg.target_id || activeReg.member_id);
        screenshotPath = await uploadPaymentScreenshot({
          targetType: isMemberTarget ? 'member' : 'registration',
          targetId: isMemberTarget ? (activeReg.target_id || activeReg.member_id) : activeReg.id,
          compressed: utrScreenshot,
        });
      }
      const payload = activeReg.is_accommodation_payment && activeReg.target_type && activeReg.target_id
        ? {
          action: 'submit_accommodation_utr',
          target_type: activeReg.target_type,
          target_id: activeReg.target_id,
          utr_number: clean,
          ...(screenshotPath ? { screenshot_path: screenshotPath } : {}),
        }
        : activeReg.is_member_payment && activeReg.member_id
          ? {
            member_id: activeReg.member_id,
            utr_number: clean,
            ...(screenshotPath ? { screenshot_path: screenshotPath } : {}),
          }
          : {
            registration_id: activeReg.id,
            utr_number: clean,
            ...(screenshotPath ? { screenshot_path: screenshotPath } : {}),
          };
      const utrRes = await callEdgeFunction('submit-utr', {
        method: 'POST',
        body: payload,
      });
      if (!mountedRef.current) return;
      if (utrRes?.message) {
        setDashboardNotice(utrRes.message);
      }
      setActiveReg(null);
      setUtrInput('');
      setUtrScreenshot(null);
      await loadDashboard();
    } catch (err) {
      if (mountedRef.current) {
        setUtrError(err.message || 'UTR submission failed.');
      }
    } finally {
      if (mountedRef.current) {
        setSubmittingUtr(false);
      }
    }
  };

  const handleUpdateAccommodationChoice = async ({ registrationId, memberId = null, wantsMess, wantsStay }) => {
    const key = memberId ? `member:${memberId}` : `leader:${registrationId}`;
    setUpdatingAccomKey(key);
    setDashboardNotice('');
    setDataError('');
    try {
      await callEdgeFunction('join-registration', {
        method: 'PATCH',
        body: {
          action: 'update_accommodation',
          registration_id: registrationId,
          member_id: memberId,
          wants_mess: Boolean(wantsMess),
          wants_stay: Boolean(wantsStay),
        },
      });
      if (!mountedRef.current) return;
      setDashboardNotice('Mess & Stay selection updated.');
      await loadDashboard({ silent: true });
    } catch (err) {
      if (mountedRef.current) {
        setDataError(err.message || 'Could not update Mess & Stay choice.');
      }
    } finally {
      if (mountedRef.current) {
        setUpdatingAccomKey('');
      }
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/signin');
  };

  const getTeamInviteUrl = (passCode) => {
    if (typeof window === 'undefined' || !passCode) return '';
    return `${window.location.origin}/dashboard?join=${encodeURIComponent(passCode)}`;
  };

  const handleCopyText = async (text, targetKey) => {
    if (!text) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      if (!mountedRef.current) return;
      setCopiedTarget(targetKey);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) setCopiedTarget('');
      }, 2200);
    } catch {
      // Ignore clipboard permission denials cleanly
    }
  };

  const handleShareInvite = async (reg) => {
    if (!reg?.pass_code) return;
    const inviteUrl = getTeamInviteUrl(reg.pass_code);
    const title = `Join my Technoriti '27 team (${reg.pass_code})`;
    const eventName = reg.primary_competition?.title || reg.primary_arena_id || 'Technoriti';
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title,
          text: `Join ${eventName} with code ${reg.pass_code}:`,
          url: inviteUrl,
        });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await handleCopyText(inviteUrl, `link:${reg.pass_code}`);
  };

  const openJoinedPaymentFromMatch = useCallback(
    (match) => {
      if (!match) return;
      const joinedRow = joinedRegistrations.find(
        (r) => String(r.id) === String(match.registration_id) || String(r.pass_code) === String(match.pass_code),
      );
      setUtrError('');
      setUtrInput('');
      setUtrScreenshot(null);
      setActiveReg({
        id: joinedRow?.id || match.registration_id,
        member_id: joinedRow?.member_id || match.member_id,
        pass_code: joinedRow?.pass_code || match.pass_code,
        team_name: joinedRow?.team_name || match.team_name || '',
        primary_competition:
          joinedRow?.primary_competition ||
          (match.competition_title ? { title: match.competition_title } : null),
        primary_arena_id: joinedRow?.primary_arena_id || match.primary_arena_id || '',
        accommodation_id: joinedRow?.member_accommodation_id || 'none',
        accommodation_days: clampStayDays(joinedRow?.member_accommodation_days),
        accommodation_fee_snapshot_inr: Number(joinedRow?.member_accommodation_fee_inr ?? match.your_accommodation_fee_inr ?? 0),
        event_fee_inr: Number(joinedRow?.member_event_fee_inr ?? match.your_event_fee_inr ?? 0),
        computed_total_inr: Number(joinedRow?.member_fee_inr ?? match.your_fee_inr ?? 0),
        is_member_payment: true,
        justJoined: false,
      });
    },
    [joinedRegistrations],
  );

  const handleSaveMemberStay = async (reg) => {
    if (!reg?.member_id) return;
    setMemberStayError('');
    setSavingMemberStay(true);
    const nextStayId = STAY_PLAN_META[memberStayDraft.accommodation_id] ? memberStayDraft.accommodation_id : 'none';
    const nextStayDays = nextStayId === 'none' ? 1 : clampStayDays(memberStayDraft.accommodation_days);
    try {
      const res = await callEdgeFunction('join-registration', {
        method: 'PATCH',
        body: {
          member_id: reg.member_id,
          accommodation_id: nextStayId,
          accommodation_days: nextStayDays,
        },
      });
      if (!mountedRef.current) return;
      const updated = res?.membership;
      setEditingMemberStayId('');
      setDashboardNotice(
        `Updated your campus stay for ${reg.pass_code || 'team'} (${formatStayWithDays(nextStayId, nextStayDays)}). New bill: ₹${updated?.fee_inr ?? reg.member_fee_inr}.`,
      );
      await loadDashboard({ silent: true });
    } catch (err) {
      if (mountedRef.current) {
        setMemberStayError(err?.message || 'Unable to update your stay plan.');
      }
    } finally {
      if (mountedRef.current) {
        setSavingMemberStay(false);
      }
    }
  };

  const runJoinForCode = async (targetCode, previewHint = null) => {
    if (joiningTeam) return;
    if (!registrationOpen) {
      setJoinError('Registrations open soon.');
      setJoinError(registrationStatusError || 'Registrations open soon.');
      return;
    }
    const code = String(targetCode || '').trim().toUpperCase();
    if (!code) return;

    if (previewHint?.is_leader) {
      setJoinError(
        `You are already registered as the team leader for ${previewHint.competition_title || 'this event'}. You cannot join your own team again.`,
      );
      return;
    }
    if (previewHint?.already_joined) {
      const memberStatus = String(previewHint.member_payment_status || 'PENDING_PAYMENT').toUpperCase();
      const needsPay =
        (memberStatus === 'PENDING_PAYMENT' || memberStatus === 'REJECTED') &&
        Number(previewHint.your_fee_inr) > 0;
      if (needsPay) {
        openJoinedPaymentFromMatch(previewHint);
        return;
      }
      if (memberStatus === 'PENDING_VERIFICATION') {
        setJoinError(
          `Your payment for team ${previewHint.pass_code || code} is already submitted and pending admin verification.`,
        );
        return;
      }
      setJoinError(
        `You have already joined team ${previewHint.pass_code || code} for ${previewHint.competition_title || 'this event'}.`,
      );
      return;
    }
    if (previewHint?.already_in_event) {
      setJoinError(
        `You are already registered or part of a team for ${previewHint.conflicting_event_title || previewHint.competition_title || 'this event'}. You cannot join another team for the same event.`,
      );
      return;
    }

    const missingForm = getMissingProfileFields(profileForm);
    const missingSaved = getMissingProfileFields(effectiveSavedProfile || {});
    if (missingForm.length > 0 || missingSaved.length > 0) {
      const missingToShow = missingForm.length > 0 ? missingForm : missingSaved;
      const msg = missingForm.length > 0
        ? `Complete ${missingForm.map((f) => f.label).join(', ')} before joining team ${code}.`
        : `Save your profile details to join team ${code}.`;
      openProfileForJoin(code, msg, missingToShow);
      return;
    }

    await executeJoinByCode(code, previewHint);
  };

  const handleJoinByCode = async (e) => {
    e.preventDefault();
    const matchedExact = joinPreview.matches.find(
      (m) => String(m.pass_code || '').toUpperCase() === joinCodeInput.trim().toUpperCase(),
    );
    await runJoinForCode(joinCodeInput, matchedExact || null);
  };

  const editPrimaryComp = useMemo(
    () => catalog.find((c) => c.id === editForm.primary_arena_id) || catalog[0],
    [catalog, editForm.primary_arena_id],
  );
  const editTeamRange = useMemo(() => parseTeamRange(editPrimaryComp), [editPrimaryComp]);

  const otherParticipatingMap = useMemo(
    () =>
      collectUserParticipatingArenas({
        registrations,
        joinedRegistrations,
        excludeRegistrationId: editingReg?.id || '',
      }),
    [registrations, joinedRegistrations, editingReg?.id],
  );

  const editPrimaryGroups = useMemo(
    () =>
      groupCompetitionsByCategory(catalog).map((group) => ({
        label: `${group.code} — ${group.label.toUpperCase()}`,
        options: group.items.map((c) => {
          const joinedInfo = otherParticipatingMap.get(c.id);
          return {
            value: c.id,
            label: joinedInfo ? `${c.title} — Already Joined` : `${c.title} (${c.team_size})`,
            disabled: Boolean(joinedInfo),
          };
        }),
      })),
    [catalog, otherParticipatingMap],
  );

  const editTeamSizeOptions = useMemo(
    () => getTeamSizeOptions(editPrimaryComp),
    [editPrimaryComp],
  );

  const editAdditionalGroups = useMemo(
    () =>
      groupCompetitionsByCategory(
        catalog.filter((c) => c.id !== editForm.primary_arena_id && !editForm.additional_arena_ids.includes(c.id)),
      ).map((group) => ({
        label: `${group.code} — ${group.label.toUpperCase()}`,
        options: group.items.map((c) => {
          const joinedInfo = otherParticipatingMap.get(c.id);
          return {
            value: c.id,
            label: joinedInfo
              ? `${c.title} — Already Joined`
              : `${c.title} (+₹${pricingSettings.repeat_team_fee_inr})`,
            disabled: Boolean(joinedInfo),
          };
        }),
      })),
    [catalog, editForm.primary_arena_id, editForm.additional_arena_ids, pricingSettings.repeat_team_fee_inr, otherParticipatingMap],
  );

  const editAccomOptions = useMemo(
    () => [
      { value: 'none', label: `No Stay (₹${accomRates.none})` },
      { value: 'lodging', label: `Lodging Only (₹${accomRates.lodging} / day)` },
      { value: 'mess', label: `Mess Only (₹${accomRates.mess} / day)` },
      { value: 'both', label: `Stay + Mess Combo (₹${accomRates.both} / day)` },
    ],
    [accomRates.both, accomRates.lodging, accomRates.mess, accomRates.none],
  );

  const editPassSubtotal = useMemo(() => {
    const passFee = hasPaidFirstPass ? pricingSettings.repeat_team_fee_inr : pricingSettings.first_team_fee_inr;
    const additionalCost = editForm.additional_arena_ids.length * pricingSettings.repeat_team_fee_inr;
    return passFee + additionalCost;
  }, [hasPaidFirstPass, pricingSettings, editForm.additional_arena_ids.length]);

  const editStayDays = editForm.accommodation_id === 'none' ? 1 : clampStayDays(editForm.accommodation_days);

  const editStayFee = useMemo(
    () => computeIndividualStayFee(editForm.accommodation_id, editStayDays, accomRates),
    [editForm.accommodation_id, editStayDays, accomRates],
  );

  const editPreviewTotal = editPassSubtotal + editStayFee;

  const hydrateEditForm = useCallback((reg) => {
    if (!reg) return;
    const rawExtras = Array.isArray(reg.arenas)
      ? reg.arenas.filter((a) => !a.is_primary && a.competition_id && a.competition_id !== reg.primary_arena_id)
      : [];
    const additionalIds = rawExtras.map((a) => a.competition_id);
    const nextAdditionalConfigs = {};
    for (const a of rawExtras) {
      const comp = catalog.find((c) => c.id === a.competition_id) || a.competition || null;
      const size = clampTeamSize(comp, a.team_size ?? reg.team_size);
      nextAdditionalConfigs[a.competition_id] = {
        teamSize: String(size),
        teamName: normalizeTeamName(a.team_name || reg.team_name || ''),
      };
    }
    const collegeVal = reg.college || '';
    const comp = catalog.find((c) => c.id === reg.primary_arena_id) || catalog[0];
    const range = parseTeamRange(comp);
    const clampedTeam = Math.min(Math.max(Number(reg.team_size) || range.min, range.min), range.max);
    const regAccomId = reg.accommodation_id || 'none';
    setEditForm({
      full_name: reg.full_name || profileForm.full_name || '',
      roll_number: reg.roll_number || profileForm.roll_number || '',
      phone: reg.phone || profileForm.phone || '',
      college: collegeVal,
      branch: reg.branch || profileForm.branch || '',
      year_of_study: reg.year_of_study || profileForm.year_of_study || '',
      team_name: reg.team_name || '',
      primary_arena_id: reg.primary_arena_id || catalog[0]?.id || 'hackathon',
      team_size: clampedTeam,
      additional_arena_ids: additionalIds,
      accommodation_id: regAccomId,
      accommodation_days: regAccomId === 'none' ? 1 : clampStayDays(reg.accommodation_days),
    });
    setEditAdditionalConfigs(nextAdditionalConfigs);
    setEditAdditionalNameChecks({});
    setIsEditOtherCollege(Boolean(collegeVal) && !biharEngineeringColleges.includes(collegeVal));
    setEditAdditionalSelection('');
    setEditError('');
    setEditTeamNameCheck({ status: 'idle', conflicts: [] });
    setEditingReg(reg);
  }, [catalog, profileForm.branch, profileForm.full_name, profileForm.phone, profileForm.roll_number, profileForm.year_of_study]);

  const handleAddEditArena = (overrideId) => {
    const targetId = typeof overrideId === 'string' ? overrideId : editAdditionalSelection;
    if (targetId && otherParticipatingMap.has(targetId)) {
      const info = otherParticipatingMap.get(targetId);
      setEditError(
        `You are already registered or part of a team for ${info?.title || targetId}. You cannot register again for the same event.`,
      );
      setEditAdditionalSelection('');
      return;
    }
    if (!targetId || targetId === editForm.primary_arena_id || editForm.additional_arena_ids.includes(targetId)) {
      return;
    }
    const comp = catalog.find((c) => c.id === targetId) || null;
    setEditForm((p) => ({
      ...p,
      additional_arena_ids: [...p.additional_arena_ids, targetId],
    }));
    setEditAdditionalConfigs((prev) => ({
      ...prev,
      [targetId]: buildDefaultAdditionalEntry(comp, editForm.team_name),
    }));
    setEditAdditionalSelection('');
  };

  const handleRemoveEditArena = (id) => {
    setEditForm((p) => ({
      ...p,
      additional_arena_ids: p.additional_arena_ids.filter((x) => x !== id),
    }));
    setEditAdditionalConfigs((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setEditAdditionalNameChecks((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const updateEditAdditionalConfig = (id, patch) => {
    setEditAdditionalConfigs((prev) => {
      const comp = catalog.find((c) => c.id === id) || null;
      const cur = prev[id] || buildDefaultAdditionalEntry(comp, '');
      return {
        ...prev,
        [id]: { ...cur, ...patch },
      };
    });
  };

  const editStructuredAdditionalArenas = useMemo(
    () =>
      (editForm.additional_arena_ids || []).map((aId) => {
        const comp = catalog.find((c) => c.id === aId) || null;
        const cfg = editAdditionalConfigs[aId];
        return {
          competition_id: aId,
          team_size: clampTeamSize(comp, cfg?.teamSize),
          team_name: normalizeTeamName(cfg?.teamName) || normalizeTeamName(editForm.team_name),
        };
      }),
    [editForm.additional_arena_ids, editForm.team_name, editAdditionalConfigs, catalog],
  );

  useEffect(() => {
    if (!editRouteId) {
      if (editingReg) setEditingReg(null);
      return;
    }
    const matched = registrations.find(
      (r) => String(r.id) === editRouteId || String(r.pass_code) === editRouteId,
    );
    if (matched && editingReg?.id !== matched.id) {
      hydrateEditForm(matched);
    }
  }, [editRouteId, registrations, editingReg, hydrateEditForm]);

  const openEditPage = (reg) => {
    setDashboardNotice('');
    hydrateEditForm(reg);
    navigate(`/dashboard/edit/${encodeURIComponent(reg.id)}`);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingReg?.id) return;
    if (savingEdit || !editingReg?.id) return;
    if (!registrationOpen) {
      setEditError('Registrations open soon.');
      setEditError(registrationStatusError || 'Registrations open soon.');
      return;
    }
    setEditError('');
    const cleanPhone = editForm.phone.replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      setEditError('Mobile number must be exactly 10 digits.');
      return;
    }
    const cleanFullName = editForm.full_name.trim();
    const cleanRollNumber = editForm.roll_number.trim();
    const cleanCollege = editForm.college.trim();
    const cleanBranch = editForm.branch.trim();
    const cleanYear = editForm.year_of_study.trim();
    const cleanTeamName = editForm.team_name.trim();

    if (cleanFullName.length < 2 || cleanFullName.length > 120) {
      setEditError('Full Name must be between 2 and 120 characters.');
      return;
    }
    if (cleanRollNumber.length < 2 || cleanRollNumber.length > 40) {
      setEditError('College Registration Number must be between 2 and 40 characters.');
      return;
    }
    if (cleanCollege.length < 2 || cleanCollege.length > 160) {
      setEditError('College must be between 2 and 160 characters.');
      return;
    }
    if (cleanBranch.length < 2 || cleanBranch.length > 120) {
      setEditError('Branch must be between 2 and 120 characters.');
      return;
    }
    if (!YEAR_OF_STUDY_OPTIONS.includes(cleanYear)) {
      setEditError('Please select a valid Year of Study.');
      return;
    }
    if (cleanTeamName.length < 2 || cleanTeamName.length > 80) {
      setEditError('Please enter a Team Name (2 to 80 characters).');
      return;
    }
    if (editTeamNameCheck.status === 'taken') {
      setEditError('This Team Name is Not Available for your selected primary competition.');
      return;
    }
    if (editTeamNameCheck.status === 'checking' || editTeamNameCheck.status === 'error') {
      setEditError('Could not verify team name availability for your primary competition. Please wait or retry.');
      return;
    }
    const editSelectedArenas = [editForm.primary_arena_id, ...(editForm.additional_arena_ids || [])].filter(Boolean);
    const editConflictId = editSelectedArenas.find((id) => otherParticipatingMap.has(id));
    if (editConflictId) {
      const info = otherParticipatingMap.get(editConflictId);
      setEditError(
        `You are already registered or part of a team for ${info?.title || editConflictId}. You cannot register again for the same event.`,
      );
      return;
    }
    for (const addEntry of editStructuredAdditionalArenas) {
      if (addEntry.team_name.length < 2 || addEntry.team_name.length > 80) {
        const compTitle = catalog.find((c) => c.id === addEntry.competition_id)?.title || addEntry.competition_id;
        setEditError(`Please enter a Team / Entry Name (2 to 80 characters) for ${compTitle}.`);
        return;
      }
      const addCheckStatus = editAdditionalNameChecks[addEntry.competition_id]?.status;
      if (addCheckStatus === 'taken') {
        const compTitle = catalog.find((c) => c.id === addEntry.competition_id)?.title || addEntry.competition_id;
        setEditError(`The chosen Team Name is already taken in ${compTitle}.`);
        return;
      }
      if (addCheckStatus === 'checking' || addCheckStatus === 'error') {
        const compTitle = catalog.find((c) => c.id === addEntry.competition_id)?.title || addEntry.competition_id;
        setEditError(`Could not verify team name availability in ${compTitle}. Please wait or retry.`);
        return;
      }
    }

    setSavingEdit(true);
    try {
      await callEdgeFunction('update-registration', {
        method: 'PATCH',
        body: {
          registration_id: editingReg.id,
          full_name: editForm.full_name.trim(),
          roll_number: editForm.roll_number.trim(),
          phone: cleanPhone,
          college: editForm.college.trim(),
          branch: editForm.branch.trim(),
          year_of_study: editForm.year_of_study.trim(),
          team_name: editForm.team_name.trim(),
          primary_arena_id: editForm.primary_arena_id,
          team_size: Number(editForm.team_size),
          additional_arena_ids: editForm.additional_arena_ids,
          ...(editStructuredAdditionalArenas.length > 0 ? { additional_arenas: editStructuredAdditionalArenas } : {}),
          accommodation_id: editForm.accommodation_id,
          accommodation_days: editForm.accommodation_id === 'none' ? 1 : clampStayDays(editForm.accommodation_days),
          accommodation_payment_mode: 'individual',
          leader_wants_mess: deriveFlagsFromAccommodationId(editForm.accommodation_id).wantsMess,
          leader_wants_stay: deriveFlagsFromAccommodationId(editForm.accommodation_id).wantsStay,
        },
      });
      if (!mountedRef.current) return;
      const savedPass = editingReg.pass_code;
      setEditingReg(null);
      setDashboardNotice(`Registration ${savedPass} updated successfully.`);
      navigate('/dashboard');
      await Promise.all([loadDashboard(), refreshProfile()]);
    } catch (err) {
      if (mountedRef.current) {
        setEditError(err.message || 'Could not update registration.');
      }
    } finally {
      if (mountedRef.current) {
        setSavingEdit(false);
      }
    }
  };

  const isAccountDisabled = Boolean(profile && profile.is_active === false);
  const isProfileLocked = Boolean(isAccountDisabled || profileLoadError || (session && !authLoading && !profile));
  const isStaff = Boolean(
    profile?.is_active === true &&
    profile?.role &&
    ['super_admin', 'admin', 'coordinator'].includes(profile.role),
  );
  const effectiveSavedProfile = useMemo(
    () => serverProfile || profile || null,
    [profile, serverProfile],
  );
  const missingSavedProfileFields = useMemo(
    () => (effectiveSavedProfile ? getMissingProfileFields(effectiveSavedProfile) : []),
    [effectiveSavedProfile],
  );
  const isProfileIncomplete = Boolean(
    userId && !isStaff && !isProfileLocked && effectiveSavedProfile && missingSavedProfileFields.length > 0,
  );
  const isSidebarLocked = Boolean(
    isProfileLocked ||
    isProfileIncomplete ||
    pendingJoinCode ||
    pendingRegisterRedirect ||
    profileMissingKeys.length > 0,
  );

  const closeProfilePanel = useCallback(() => {
    setShowProfile(false);
    setPendingJoinCode('');
    setPendingRegisterRedirect(false);
    setProfileMissingKeys([]);
    setProfileMsg('');
    setProfileError('');
    setActiveSection((prev) => (prev === 'profile' ? 'overview' : prev));
  }, []);

  // Immediately prompt user to complete Account Profile right after login if any required field is missing
  useEffect(() => {
    if (!isEditPage && !isProfileLocked && isProfileIncomplete) {
      setShowProfile(true);
      setProfileMissingKeys((prev) =>
        prev.length > 0 ? prev : missingSavedProfileFields.map((f) => f.key),
      );
    }
  }, [isEditPage, isProfileLocked, isProfileIncomplete, missingSavedProfileFields]);

  useEffect(() => {
    if (isSidebarLocked) {
      setActiveSection('profile');
      if (!isProfileLocked) {
        setShowProfile(true);
      }
    }
  }, [isSidebarLocked, isProfileLocked]);

  const handleSelectSection = useCallback(
    (section) => {
      if (isSidebarLocked && section !== 'profile') {
        setActiveSection('profile');
        if (!isProfileLocked) {
          setShowProfile(true);
        }
        return;
      }
      setActiveSection(section);
      if (section === 'profile') {
        setShowProfile(true);
      }
    },
    [isSidebarLocked, isProfileLocked],
  );

  const pendingPaymentCount =
    registrations.filter((r) => r.status === 'PENDING_PAYMENT' || r.status === 'REJECTED').length +
    joinedRegistrations.filter(
      (r) =>
        Number(r.member_fee_inr ?? 0) > 0 &&
        (r.member_payment_status === 'PENDING_PAYMENT' ||
          r.member_payment_status === 'REJECTED' ||
          !r.member_payment_status),
    ).length;

  const sectionLabels = {
    overview: 'Overview',
    registrations: 'My Registrations',
    joined: 'Joined Teams',
    payments: 'Payments',
    profile: 'Profile',
  };

  const showProfileCard = !isProfileLocked && (showProfile || activeSection === 'profile');
  const showOverviewFallback = isProfileIncomplete && activeSection === 'profile';
  const showMainWorkspace =
    isProfileLocked ||
    isProfileIncomplete ||
    activeSection === 'overview' ||
    activeSection === 'registrations' ||
    activeSection === 'joined' ||
    activeSection === 'payments';
  const showJoinTeamBox = activeSection === 'overview' || activeSection === 'joined' || showOverviewFallback;
  const showOwnedRegistrations =
    activeSection === 'overview' || activeSection === 'registrations' || activeSection === 'payments' || showOverviewFallback;
  const showJoinedRegistrations =
    activeSection === 'overview' || activeSection === 'joined' || activeSection === 'payments' || showOverviewFallback;

  const editTargetReg = editingReg || (
    editRouteId
      ? registrations.find((r) => String(r.id) === editRouteId || String(r.pass_code) === editRouteId) || null
      : null
  );
  const canEditTargetReg = Boolean(
    editTargetReg && (editTargetReg.status === 'PENDING_PAYMENT' || editTargetReg.status === 'REJECTED'),
  );
  const canUploadProofOnEdit = Boolean(
    editTargetReg &&
    (editTargetReg.status === 'PENDING_PAYMENT' ||
      editTargetReg.status === 'PENDING_VERIFICATION' ||
      editTargetReg.status === 'REJECTED'),
  );
  const editLatestPay = sortPaymentsNewestFirst(editTargetReg?.payments)[0] || null;
  const editExistingProofUrl = editLatestPay?.screenshot_url || editTargetReg?.pending_screenshot_url || null;

  return (
    <div className="register-page-wrapper dashboard-no-hero">
      <ThemedGravityStars count={180}>
        <Container className="dashboard-no-hero-container pb-4 pb-sm-5 px-2 px-sm-4">
          {!configured ? (
            <Card className="registration-card p-3 p-sm-4 rounded-4 text-center">
              <h4 className="text-white">Service Temporarily Unavailable</h4>
              <p className="text-white-50 small mb-0">
                Account services are currently offline. Please try again shortly.
              </p>
            </Card>
          ) : authLoading || !session ? (
            <Card className="registration-card p-3 p-sm-4 rounded-4">
              <DashboardLoadingState label="Loading your delegate dashboard..." />
            </Card>
          ) : isEditPage && registrationOpen && !isProfileLocked ? (
            <Row className="justify-content-center">
              <Col lg={9} xl={8}>
                <div className="mb-3 d-flex align-items-center justify-content-between flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline-light"
                    className="rounded-pill px-3 d-inline-flex align-items-center gap-2"
                    disabled={savingEdit}
                    onClick={() => navigate('/dashboard')}
                  >
                    <ArrowLeft size={15} aria-hidden="true" />
                    <span>Back to Dashboard</span>
                  </Button>
                  <div className="d-flex align-items-center flex-wrap gap-2">
                    {editTargetReg && (
                      <>
                        <span className="badge bg-purple-glow font-monospace">{editTargetReg.pass_code}</span>
                        <Badge
                          bg={STATUS_BADGE[editTargetReg.status] || 'secondary'}
                          className={
                            editTargetReg.status === 'PENDING_PAYMENT' || editTargetReg.status === 'PENDING_VERIFICATION'
                              ? 'text-dark fw-semibold'
                              : ''
                          }
                        >
                          {(editTargetReg.status || 'UNKNOWN').replace(/_/g, ' ')}
                        </Badge>
                      </>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline-light"
                      className="rounded-pill px-3 d-inline-flex align-items-center gap-2"
                      disabled={refreshing || loadingData || savingEdit}
                      onClick={handleRefreshDashboard}
                      aria-label="Refresh dashboard"
                      title="Refresh live status"
                    >
                      <RefreshCw size={14} className={refreshing || loadingData ? 'spin-icon' : ''} aria-hidden="true" />
                      <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
                    </Button>
                  </div>
                </div>

                {loadingData && !editTargetReg ? (
                  <Card className="registration-card p-3 p-sm-4 rounded-4">
                    <DashboardLoadingState label="Loading registration details..." cards={1} />
                  </Card>
                ) : !editTargetReg && dataError ? (
                  <Card className="registration-card p-4 p-sm-5 rounded-4 text-center">
                    <h4 className="text-white fw-bold mb-2">Unable to Load Registration</h4>
                    <p role="alert" className="text-danger small mb-4">
                      {dataError}
                    </p>
                    <div className="d-flex flex-wrap justify-content-center gap-2">
                      <Button
                        type="button"
                        variant="purple"
                        className="rounded-pill px-4"
                        disabled={loadingData}
                        onClick={() => void loadDashboard()}
                      >
                        {loadingData ? 'Retrying...' : 'Retry'}
                      </Button>
                      <Button
                        type="button"
                        variant="outline-light"
                        className="rounded-pill px-4"
                        onClick={() => navigate('/dashboard')}
                      >
                        Return to Dashboard
                      </Button>
                    </div>
                  </Card>
                ) : !editTargetReg ? (
                  <Card className="registration-card p-4 p-sm-5 rounded-4 text-center">
                    <h4 className="text-white fw-bold mb-2">Registration Not Found</h4>
                    <p className="text-white-50 small mb-4">
                      This registration could not be found under your account.
                    </p>
                    <div>
                      <Button
                        type="button"
                        variant="purple"
                        className="rounded-pill px-4"
                        onClick={() => navigate('/dashboard')}
                      >
                        Return to Dashboard
                      </Button>
                    </div>
                  </Card>
                ) : !canEditTargetReg ? (
                  <div className="d-flex flex-column gap-3">
                    <Card className="registration-card p-4 p-sm-5 rounded-4 text-center">
                      <h4 className="text-white fw-bold mb-2">
                        {editTargetReg.status === 'VERIFIED'
                          ? 'Registration Verified — Editing Locked'
                          : 'Registration Details Locked During Verification'}
                      </h4>
                      <p className="text-white-50 small mb-4">
                        {editTargetReg.status === 'VERIFIED'
                          ? 'This registration is verified. Event selections and team details can no longer be modified.'
                          : 'Event & team details cannot be altered while accounts verification is underway. If an admin contacted you about your payment proof, you can still upload or update your payment screenshot below.'}
                      </p>
                      <div>
                        <Button
                          type="button"
                          variant="purple"
                          className="rounded-pill px-4"
                          onClick={() => navigate('/dashboard')}
                        >
                          Back to Dashboard
                        </Button>
                      </div>
                    </Card>

                    {canUploadProofOnEdit && (
                      <Card className="registration-card p-2 p-sm-4 rounded-4">
                        <h5 className="text-white fw-bold mb-1">Upload / Update Payment Screenshot</h5>
                        <p className="text-white-50 small mb-3">
                          Pass <code className="text-purple">{editTargetReg.pass_code}</code> • Amount ₹{editTargetReg.computed_total_inr}
                          {editLatestPay?.utr_number ? ` • UTR ${editLatestPay.utr_number}` : ''}
                        </p>
                        {screenshotStatusMsg && (
                          <div role="status" className="alert alert-success py-2 px-3 small mb-3">
                            {screenshotStatusMsg}
                          </div>
                        )}
                        {screenshotErrMsg && (
                          <div role="alert" className="alert alert-danger py-2 px-3 small mb-3">
                            {screenshotErrMsg}
                          </div>
                        )}
                        <PaymentScreenshotField
                          id="edit-locked-payment-screenshot"
                          value={standaloneScreenshot}
                          onChange={setStandaloneScreenshot}
                          existingUrl={editExistingProofUrl}
                          existingLabel="Current Payment Proof"
                          savingStandalone={uploadingScreenshot}
                          onSaveStandalone={(compressed) =>
                            handleSaveStandaloneScreenshot({
                              targetType: 'registration',
                              targetId: editTargetReg.id,
                              compressed,
                            })
                          }
                        />
                      </Card>
                    )}
                  </div>
                ) : (
                  <Card className="registration-card p-3 p-sm-4 p-md-5 rounded-4">
                    <div className="mb-4">
                      <h2 className="register-form-title text-white fw-bold mb-1">
                        Edit Registration
                      </h2>
                      <p className="text-white-50 small mb-0">
                        Team <span className="text-white fw-semibold">{editForm.team_name || editTargetReg.team_name || editTargetReg.pass_code}</span> · Changes update your payable fee automatically.
                      </p>
                    </div>

                    {/* Team Invite Bar */}
                    <div className="edit-section-card p-3 mb-4 d-flex flex-column flex-sm-row justify-content-between align-items-start align-items-sm-center gap-3">
                      <div className="small text-white-75">
                        Invite teammates with code{' '}
                        <code className="text-purple fw-bold">{editTargetReg.pass_code}</code>
                      </div>
                      <div className="d-flex align-items-center gap-2 flex-wrap">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline-light"
                          className="rounded-pill px-3 d-inline-flex align-items-center gap-1"
                          onClick={() => handleCopyText(editTargetReg.pass_code, `edit-code:${editTargetReg.pass_code}`)}
                        >
                          {copiedTarget === `edit-code:${editTargetReg.pass_code}` ? (
                            <Check size={13} aria-hidden="true" />
                          ) : (
                            <Copy size={13} aria-hidden="true" />
                          )}
                          <span>{copiedTarget === `edit-code:${editTargetReg.pass_code}` ? 'Copied' : 'Copy Code'}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline-light"
                          className="rounded-pill px-3 d-inline-flex align-items-center gap-1"
                          onClick={() => handleShareInvite(editTargetReg)}
                        >
                          {copiedTarget === `link:${editTargetReg.pass_code}` ? (
                            <Check size={13} aria-hidden="true" />
                          ) : (
                            <Share2 size={13} aria-hidden="true" />
                          )}
                          <span>{copiedTarget === `link:${editTargetReg.pass_code}` ? 'Link Copied' : 'Share Link'}</span>
                        </Button>
                      </div>
                    </div>

                    {editError && <div role="alert" className="alert alert-danger small mb-4">{editError}</div>}

                    <Form id="edit-registration-form" onSubmit={handleSaveEdit}>
                      {/* Section 1: Team & Event Selection (Competition -> Solo/Team Size -> Team Name -> Additional) */}
                      <div className="edit-section-card p-3 p-sm-4 mb-4">
                        <div className="edit-section-heading mb-3">Team &amp; Event Details</div>
                        <Row className="gy-3">
                          <Col xs={12} md={8}>
                            <Form.Group controlId="edit-reg-primary">
                              <div className="register-field-header">
                                <Form.Label className="register-field-label text-white mb-0">Primary Competition *</Form.Label>
                              </div>
                              <ThemedSelect
                                id="edit-reg-primary"
                                ariaLabel="Primary Competition *"
                                searchable
                                required
                                placeholder="Select primary competition..."
                                searchPlaceholder="Search competition..."
                                value={editForm.primary_arena_id}
                                groups={editPrimaryGroups}
                                onChange={(nextId) => {
                                  const nextComp = catalog.find((c) => c.id === nextId);
                                  const range = parseTeamRange(nextComp);
                                  setEditForm((p) => ({
                                    ...p,
                                    primary_arena_id: nextId,
                                    team_size: Math.min(Math.max(Number(p.team_size) || range.min, range.min), range.max),
                                    additional_arena_ids: p.additional_arena_ids.filter((id) => id !== nextId),
                                  }));
                                  setEditAdditionalConfigs((prev) => {
                                    if (!prev[nextId]) return prev;
                                    const next = { ...prev };
                                    delete next[nextId];
                                    return next;
                                  });
                                }}
                              />
                            </Form.Group>
                          </Col>
                          <Col xs={12} md={4}>
                            <Form.Group controlId="edit-reg-team-size">
                              <div className="register-field-header">
                                <Form.Label className="register-field-label text-white mb-0">Team Size *</Form.Label>
                                {editPrimaryComp && editTeamRange.min === 1 && editTeamRange.max > 1 && (
                                  <div className="register-mode-toggle" role="group" aria-label="Primary participation mode">
                                    <button
                                      type="button"
                                      aria-pressed={Number(editForm.team_size) === 1}
                                      className={`register-mode-pill ${Number(editForm.team_size) === 1 ? 'is-active' : ''}`}
                                      onClick={() => setEditForm((p) => ({ ...p, team_size: 1 }))}
                                    >
                                      Solo
                                    </button>
                                    <button
                                      type="button"
                                      aria-pressed={Number(editForm.team_size) > 1}
                                      className={`register-mode-pill ${Number(editForm.team_size) > 1 ? 'is-active' : ''}`}
                                      onClick={() => setEditForm((p) => ({ ...p, team_size: Math.max(2, Number(p.team_size) || 2) }))}
                                    >
                                      Team
                                    </button>
                                  </div>
                                )}
                              </div>
                              <ThemedSelect
                                id="edit-reg-team-size"
                                ariaLabel="Team Size *"
                                required
                                value={String(editForm.team_size)}
                                options={editTeamSizeOptions}
                                onChange={(nextVal) => setEditForm((p) => ({ ...p, team_size: Number(nextVal) }))}
                              />
                            </Form.Group>
                          </Col>
                          {editPrimaryComp && (
                            <Col xs={12}>
                              <div className="register-meta-strip">
                                <span className="register-meta-pill">
                                  {formatTeamModeSummary(editPrimaryComp, editForm.team_size)}
                                </span>
                                {editPrimaryComp.venue && (
                                  <span className="register-meta-pill">
                                    Venue: {editPrimaryComp.venue}
                                  </span>
                                )}
                              </div>
                            </Col>
                          )}
                          <Col xs={12}>
                            <Form.Group controlId="edit-reg-team-name">
                              <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-1">
                                <Form.Label className="register-field-label text-white mb-0">Team Name *</Form.Label>
                                <span className="register-label-hint small">
                                  {Number(editForm.team_size) === 1 ? 'Solo Entry / Handle' : `Team of ${editForm.team_size} Members`}
                                </span>
                              </div>
                              <Form.Control
                                className="dark-input"
                                required
                                minLength={2}
                                maxLength={80}
                                placeholder={
                                  Number(editForm.team_size) === 1
                                    ? `Enter unique solo entry name for ${editPrimaryComp?.title || 'this event'}`
                                    : `Enter unique team name for ${editPrimaryComp?.title || 'this event'}`
                                }
                                value={editForm.team_name}
                                onChange={(e) => setEditForm((p) => ({ ...p, team_name: e.target.value }))}
                              />
                              <div className="mt-1 small" aria-live="polite">
                                {editTeamNameCheck.status === 'checking' && (
                                  <span className="text-white-50">Checking team name availability...</span>
                                )}
                                {editTeamNameCheck.status === 'available' && editForm.team_name.trim().length >= 2 && (
                                  <span className="text-success fw-semibold">
                                    ✓ Available in {editPrimaryComp?.title || 'selected event'}.
                                  </span>
                                )}
                                {editTeamNameCheck.status === 'taken' && (
                                  <span className="text-danger fw-semibold" role="alert">
                                    ✕ Not Available — already taken in{' '}
                                    {editTeamNameCheck.conflicts
                                      .map((cid) => catalog.find((c) => c.id === cid)?.title || cid)
                                      .join(', ') || 'your selected event'}.
                                  </span>
                                )}
                                {editTeamNameCheck.status === 'error' && (
                                  <span className="text-danger fw-semibold d-inline-flex align-items-center flex-wrap gap-2" role="alert">
                                    <span>✕ {editTeamNameCheck.error || 'Unable to verify team name right now.'}</span>
                                    <button
                                      type="button"
                                      className="register-inline-action-pill"
                                      onClick={() => setEditPrimaryNameRetryNonce((n) => n + 1)}
                                    >
                                      Retry
                                    </button>
                                  </span>
                                )}
                              </div>
                            </Form.Group>
                          </Col>
                          <Col xs={12}>
                            <Form.Label htmlFor="edit-reg-additional" className="register-field-label text-white">
                              Additional Competitions <span className="register-label-hint">(Optional · ₹{pricingSettings.repeat_team_fee_inr} each)</span>
                            </Form.Label>
                            <div className="d-flex flex-column flex-sm-row gap-2 align-items-stretch align-items-sm-center">
                              <ThemedSelect
                                id="edit-reg-additional"
                                ariaLabel="Additional Competitions (Optional)"
                                searchable
                                className="flex-grow-1 min-w-0"
                                placeholder="Select another competition to add..."
                                searchPlaceholder="Search extra competition..."
                                value={editAdditionalSelection}
                                groups={editAdditionalGroups}
                                onChange={(nextVal) => {
                                  if (nextVal) {
                                    handleAddEditArena(nextVal);
                                  } else {
                                    setEditAdditionalSelection('');
                                  }
                                }}
                              />
                              <Button
                                type="button"
                                variant="purple"
                                disabled={!editAdditionalSelection}
                                className="btn-mobile-full d-inline-flex align-items-center justify-content-center gap-1 px-4 flex-shrink-0"
                                onClick={() => handleAddEditArena()}
                              >
                                <Plus size={15} aria-hidden="true" />
                                <span>Add</span>
                              </Button>
                            </div>
                            {editForm.additional_arena_ids.length > 0 && (
                              <div className="mt-3 d-flex flex-column gap-3">
                                {editForm.additional_arena_ids.map((aId) => {
                                  const comp = catalog.find((c) => c.id === aId) || null;
                                  const compRange = parseTeamRange(comp);
                                  const cfg = editAdditionalConfigs[aId] || buildDefaultAdditionalEntry(comp, editForm.team_name);
                                  const sizeNum = clampTeamSize(comp, cfg.teamSize);
                                  const sizeOpts = getTeamSizeOptions(comp);
                                  const checkState = editAdditionalNameChecks[aId] || { status: 'idle' };

                                  return (
                                    <div key={aId} className="edit-section-card p-3 rounded-3">
                                      <div className="d-flex justify-content-between align-items-start gap-2 mb-3 flex-wrap">
                                        <div>
                                          <div className="text-white fw-semibold d-flex align-items-center flex-wrap gap-2">
                                            <span>{comp?.title || aId}</span>
                                            <Badge bg="secondary" className="register-arena-chip">
                                              +₹{pricingSettings.repeat_team_fee_inr}
                                            </Badge>
                                          </div>
                                          <div className="text-white-50 small">
                                            {formatTeamModeSummary(comp, sizeNum)}
                                          </div>
                                        </div>
                                        <button
                                          type="button"
                                          aria-label={`Remove ${comp?.title || aId}`}
                                          className="btn btn-outline-light btn-sm rounded-pill px-2 py-1 d-inline-flex align-items-center gap-1"
                                          onClick={() => handleRemoveEditArena(aId)}
                                        >
                                          <X size={13} aria-hidden="true" />
                                          <span className="small">Remove</span>
                                        </button>
                                      </div>
                                      <Row className="gy-3">
                                        <Col xs={12} md={5}>
                                          <Form.Group controlId={`edit-add-size-${aId}`}>
                                            <div className="register-field-header">
                                              <Form.Label className="register-field-label text-white mb-0">
                                                Team Size *
                                              </Form.Label>
                                              {compRange.min === 1 && compRange.max > 1 && (
                                                <div className="register-mode-toggle" role="group" aria-label={`Participation mode for ${comp?.title || aId}`}>
                                                  <button
                                                    type="button"
                                                    aria-pressed={sizeNum === 1}
                                                    className={`register-mode-pill ${sizeNum === 1 ? 'is-active' : ''}`}
                                                    onClick={() => updateEditAdditionalConfig(aId, { teamSize: '1' })}
                                                  >
                                                    Solo
                                                  </button>
                                                  <button
                                                    type="button"
                                                    aria-pressed={sizeNum > 1}
                                                    className={`register-mode-pill ${sizeNum > 1 ? 'is-active' : ''}`}
                                                    onClick={() => updateEditAdditionalConfig(aId, { teamSize: String(Math.max(2, sizeNum)) })}
                                                  >
                                                    Team
                                                  </button>
                                                </div>
                                              )}
                                            </div>
                                            <ThemedSelect
                                              id={`edit-add-size-${aId}`}
                                              ariaLabel={`Team Size for ${comp?.title || aId}`}
                                              value={String(sizeNum)}
                                              options={sizeOpts}
                                              onChange={(nextVal) => updateEditAdditionalConfig(aId, { teamSize: nextVal })}
                                            />
                                          </Form.Group>
                                        </Col>
                                        <Col xs={12} md={7}>
                                          <Form.Group controlId={`edit-add-name-${aId}`}>
                                            <div className="register-field-header flex-wrap">
                                              <Form.Label className="register-field-label text-white mb-0">
                                                {sizeNum === 1 ? 'Entry / Solo Name *' : 'Team Name for this Competition *'}
                                              </Form.Label>
                                              {editForm.team_name.trim().length >= 2 &&
                                                normalizeTeamName(cfg.teamName) !== normalizeTeamName(editForm.team_name) && (
                                                  <button
                                                    type="button"
                                                    className="register-inline-action-pill"
                                                    onClick={() =>
                                                      updateEditAdditionalConfig(aId, {
                                                        teamName: normalizeTeamName(editForm.team_name),
                                                      })
                                                    }
                                                  >
                                                    Same as Primary
                                                  </button>
                                                )}
                                            </div>
                                            <Form.Control
                                              type="text"
                                              required
                                              minLength={2}
                                              maxLength={80}
                                              className="dark-input"
                                              aria-label={`Team or entry name for ${comp?.title || aId}`}
                                              value={cfg.teamName}
                                              onChange={(e) => updateEditAdditionalConfig(aId, { teamName: e.target.value })}
                                            />
                                            <div className="mt-1 small" aria-live="polite">
                                              {checkState.status === 'checking' && (
                                                <span className="text-white-50">Checking availability in {comp?.title || aId}...</span>
                                              )}
                                              {checkState.status === 'available' && normalizeTeamName(cfg.teamName).length >= 2 && (
                                                <span className="text-success fw-semibold">
                                                  ✓ Available in {comp?.title || aId}.
                                                </span>
                                              )}
                                              {checkState.status === 'taken' && (
                                                <span className="text-danger fw-semibold" role="alert">
                                                  ✕ Not Available — already taken in {comp?.title || aId}.
                                                </span>
                                              )}
                                              {checkState.status === 'error' && (
                                                <span className="text-danger fw-semibold d-inline-flex align-items-center flex-wrap gap-2" role="alert">
                                                  <span>✕ {checkState.error || `Unable to verify team name in ${comp?.title || aId}.`}</span>
                                                  <button
                                                    type="button"
                                                    className="register-inline-action-pill"
                                                    onClick={() => setEditAdditionalNameRetryNonce((n) => n + 1)}
                                                  >
                                                    Retry
                                                  </button>
                                                </span>
                                              )}
                                            </div>
                                          </Form.Group>
                                        </Col>
                                      </Row>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </Col>
                          <Col xs={12}>
                            <Form.Group controlId="edit-reg-accom">
                              <Form.Label className="register-field-label text-white">Your Campus Stay &amp; Dining (Individual) *</Form.Label>
                              <div className="small text-white-50 mb-2">
                                Applies to you only — billed per day. Teammates choose &amp; pay for their own stay when joining.
                              </div>
                              <ThemedSelect
                                id="edit-reg-accom"
                                ariaLabel="Your Campus Stay & Dining (Individual) *"
                                required
                                value={editForm.accommodation_id}
                                options={editAccomOptions}
                                onChange={(nextVal) =>
                                  setEditForm((p) => ({
                                    ...p,
                                    accommodation_id: nextVal,
                                    accommodation_days: nextVal === 'none' ? 1 : clampStayDays(p.accommodation_days),
                                  }))
                                }
                              />
                            </Form.Group>
                          </Col>
                          {editForm.accommodation_id !== 'none' && (
                            <Col xs={12}>
                              <div className="p-3 rounded-3 border border-secondary border-opacity-50 bg-dark bg-opacity-50">
                                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                                  <div>
                                    <div className="text-white fw-semibold small">
                                      Stay Duration (Days) *
                                    </div>
                                    <div className="text-white-50" style={{ fontSize: '0.78rem' }}>
                                      ₹{accomRates[editForm.accommodation_id] ?? 0}/day × {editStayDays} {editStayDays === 1 ? 'day' : 'days'} ={' '}
                                      <strong className="text-purple">₹{editStayFee}</strong> (for you only)
                                    </div>
                                  </div>
                                  <div className="d-flex flex-wrap gap-1" role="group" aria-label="Edit stay duration in days">
                                    {STAY_DAYS_OPTIONS.map((opt) => {
                                      const isDayActive = String(editStayDays) === opt.value;
                                      return (
                                        <button
                                          key={opt.value}
                                          type="button"
                                          aria-pressed={isDayActive}
                                          className={`btn btn-sm rounded-pill px-2.5 py-1 ${isDayActive ? 'btn-purple' : 'btn-outline-light'}`}
                                          onClick={() => setEditForm((p) => ({ ...p, accommodation_days: Number(opt.value) }))}
                                        >
                                          {opt.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>
                            </Col>
                          )}
                        </Row>
                      </div>

                      {/* Section 2: Participant Details */}
                      <div className="edit-section-card p-3 p-sm-4 mb-4">
                        <div className="edit-section-heading mb-3">Participant Details</div>
                        <Row className="gy-3">
                          <Col xs={12} md={6}>
                            <Form.Group controlId="edit-reg-name">
                              <Form.Label className="register-field-label text-white">Full Name *</Form.Label>
                              <Form.Control
                                required
                                minLength={2}
                                maxLength={120}
                                className="dark-input"
                                value={editForm.full_name}
                                onChange={(e) => setEditForm((p) => ({ ...p, full_name: e.target.value }))}
                              />
                            </Form.Group>
                          </Col>
                          <Col xs={12} md={6}>
                            <Form.Group controlId="edit-reg-roll">
                              <Form.Label className="register-field-label text-white">College Registration Number *</Form.Label>
                              <Form.Control
                                required
                                minLength={2}
                                maxLength={40}
                                placeholder="Enter your college registration number (e.g. 24103123001)"
                                className="dark-input"
                                value={editForm.roll_number}
                                onChange={(e) => setEditForm((p) => ({ ...p, roll_number: e.target.value }))}
                              />
                            </Form.Group>
                          </Col>
                          <Col xs={12} md={6}>
                            <Form.Group controlId="edit-reg-phone">
                              <Form.Label className="register-field-label text-white">Mobile Number (10 digits) *</Form.Label>
                              <Form.Control
                                required
                                type="tel"
                                inputMode="numeric"
                                pattern="\d{10}"
                                maxLength={10}
                                className="dark-input"
                                value={editForm.phone}
                                onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value.replace(/\D/g, '').slice(0, 10) }))}
                              />
                            </Form.Group>
                          </Col>
                          <Col xs={12} md={6}>
                            <Form.Group controlId="edit-reg-branch">
                              <Form.Label className="register-field-label text-white">Branch &amp; Department *</Form.Label>
                              <Form.Control
                                required
                                minLength={2}
                                maxLength={120}
                                className="dark-input"
                                value={editForm.branch}
                                onChange={(e) => setEditForm((p) => ({ ...p, branch: e.target.value }))}
                              />
                            </Form.Group>
                          </Col>
                          <Col xs={12} md={6}>
                            <Form.Group controlId="edit-reg-year">
                              <Form.Label className="register-field-label text-white">Year of Study *</Form.Label>
                              <ThemedSelect
                                id="edit-reg-year"
                                ariaLabel="Year of Study *"
                                required
                                value={editForm.year_of_study}
                                placeholder="Select your year"
                                options={YEAR_OF_STUDY_OPTIONS.map((yr) => ({ value: yr, label: yr }))}
                                onChange={(nextYear) => setEditForm((p) => ({ ...p, year_of_study: nextYear }))}
                              />
                            </Form.Group>
                          </Col>
                          <Col xs={12} md={6}>
                            <Form.Group controlId="edit-reg-college">
                              <Form.Label className="register-field-label text-white">College / University Name *</Form.Label>
                              <CollegeSelect
                                id="edit-reg-college"
                                otherInputId="edit-reg-college-other"
                                ariaLabel="College / University Name *"
                                value={editForm.college}
                                isOther={isEditOtherCollege}
                                required
                                placeholder="Search or select college..."
                                otherPlaceholder="Enter your college / university name"
                                onSelectCollege={(collegeName) => {
                                  setIsEditOtherCollege(false);
                                  setEditForm((p) => ({ ...p, college: collegeName }));
                                }}
                                onSelectOther={(prefill) => {
                                  setIsEditOtherCollege(true);
                                  setEditForm((p) => ({ ...p, college: prefill || '' }));
                                }}
                                onCustomChange={(nextVal) => setEditForm((p) => ({ ...p, college: nextVal }))}
                              />
                            </Form.Group>
                          </Col>
                        </Row>
                      </div>

                      {/* Optional Payment Screenshot / Late Proof Upload */}
                      <div className="edit-section-card p-3 p-sm-4 mb-4">
                        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                          <h6 className="edit-section-heading mb-0">Payment Screenshot</h6>
                          <span className="text-white-50 small">₹{editTargetReg.computed_total_inr}</span>
                        </div>
                        <p className="text-white-50 small mb-3">
                          Attach or update your UPI payment screenshot anytime.
                        </p>
                        {screenshotStatusMsg && (
                          <div role="status" className="alert alert-success py-2 px-3 small mb-3">
                            {screenshotStatusMsg}
                          </div>
                        )}
                        {screenshotErrMsg && (
                          <div role="alert" className="alert alert-danger py-2 px-3 small mb-3">
                            {screenshotErrMsg}
                          </div>
                        )}
                        <PaymentScreenshotField
                          id="edit-reg-payment-screenshot"
                          value={standaloneScreenshot}
                          onChange={setStandaloneScreenshot}
                          existingUrl={editExistingProofUrl}
                          existingLabel="Uploaded Proof"
                          savingStandalone={uploadingScreenshot}
                          onSaveStandalone={(compressed) =>
                            handleSaveStandaloneScreenshot({
                              targetType: 'registration',
                              targetId: editTargetReg.id,
                              compressed,
                            })
                          }
                        />
                      </div>

                      {/* Footer Summary & Actions */}
                      <div className="fee-summary-strip p-3 p-sm-4 d-flex flex-column flex-sm-row justify-content-between align-items-stretch align-items-sm-center gap-3">
                        <div>
                          <div className="text-white-50 small">Updated Payable Total (Your Pass + Stay)</div>
                          <div className="fs-3 fw-bold text-purple lh-sm mt-1">₹{editPreviewTotal}</div>
                          <div className="text-white-50" style={{ fontSize: '0.78rem' }}>
                            Pass ₹{editPassSubtotal}
                            {editStayFee > 0 ? ` + Your Stay (${formatStayWithDays(editForm.accommodation_id, editStayDays)}) ₹${editStayFee}` : ' + No Stay (₹0)'}
                          </div>
                        </div>
                        <div className="d-flex flex-column-reverse flex-sm-row align-items-stretch align-items-sm-center gap-2">
                          <Button
                            type="button"
                            variant="outline-light"
                            className="btn-mobile-full rounded-pill px-4"
                            disabled={savingEdit}
                            onClick={() => navigate('/dashboard')}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="submit"
                            form="edit-registration-form"
                            variant="purple"
                            className="btn-mobile-full rounded-pill px-4"
                            disabled={
                              savingEdit ||
                              editTeamNameCheck.status === 'taken' ||
                              editTeamNameCheck.status === 'checking' ||
                              editTeamNameCheck.status === 'error' ||
                              Object.values(editAdditionalNameChecks).some(
                                (c) => c?.status === 'taken' || c?.status === 'checking' || c?.status === 'error',
                              )
                            }
                          >
                            {savingEdit ? 'Saving...' : 'Save Changes'}
                          </Button>
                        </div>
                      </div>
                    </Form>
                  </Card>
                )}
              </Col>
            </Row>
          ) : (
            <AnimatedSidebarProvider className="rounded-4">
              <AnimatedSidebar
                variant="inset"
                collapsible="icon"
                aria-label="Dashboard navigation"
              >
                <AnimatedSidebarHeader className="px-3 pt-3 pb-2">
                  <div className="d-flex align-items-center justify-content-between gap-2 px-1">
                    <div className="d-flex align-items-center gap-2 min-w-0">
                      <TechnoritiEmblem className="flex-shrink-0" style={{ height: '26px', width: 'auto' }} />
                      <div className="min-w-0 animated-sidebar-hide-collapsed">
                        <TechnoritiWordmark
                          className="d-block"
                          style={{ height: '18px', width: 'auto', maxWidth: '100%' }}
                        />
                        <div className="fw-bold text-truncate small" style={{ color: 'var(--sb-fg)', marginTop: '2px' }}>
                          {profile?.full_name || session?.user?.email}
                        </div>
                      </div>
                    </div>
                    <AnimatedSidebarClose aria-label="Close dashboard navigation" className="md:hidden" />
                  </div>
                </AnimatedSidebarHeader>

                <AnimatedSidebarContent className="px-2">
                  <AnimatedSidebarGroup>
                    <AnimatedSidebarGroupLabel>Workspace</AnimatedSidebarGroupLabel>
                    <AnimatedSidebarGroupContent>
                      <AnimatedSidebarMenu>
                        <AnimatedSidebarMenuItem>
                          <AnimatedSidebarMenuButton
                            type="button"
                            icon={<LayoutDashboard size={16} />}
                            isActive={activeSection === 'overview'}
                            disabled={isSidebarLocked}
                            tooltip={isSidebarLocked ? 'Complete profile to unlock' : 'Overview'}
                            onClick={() => handleSelectSection('overview')}
                          >
                            Overview
                          </AnimatedSidebarMenuButton>
                        </AnimatedSidebarMenuItem>

                        <AnimatedSidebarMenuItem>
                          <AnimatedSidebarMenuButton
                            type="button"
                            icon={<Trophy size={16} />}
                            isActive={activeSection === 'registrations'}
                            disabled={isSidebarLocked}
                            tooltip={isSidebarLocked ? 'Complete profile to unlock' : 'My Registrations'}
                            onClick={() => handleSelectSection('registrations')}
                            badge={
                              registrations.length > 0 ? (
                                <AnimatedSidebarMenuBadge>{registrations.length}</AnimatedSidebarMenuBadge>
                              ) : undefined
                            }
                          >
                            My Registrations
                          </AnimatedSidebarMenuButton>
                        </AnimatedSidebarMenuItem>

                        <AnimatedSidebarMenuItem>
                          <AnimatedSidebarMenuButton
                            type="button"
                            icon={<Users size={16} />}
                            isActive={activeSection === 'joined'}
                            disabled={isSidebarLocked}
                            tooltip={isSidebarLocked ? 'Complete profile to unlock' : 'Joined Teams'}
                            onClick={() => handleSelectSection('joined')}
                            badge={
                              joinedRegistrations.length > 0 ? (
                                <AnimatedSidebarMenuBadge>{joinedRegistrations.length}</AnimatedSidebarMenuBadge>
                              ) : undefined
                            }
                          >
                            Joined Teams
                          </AnimatedSidebarMenuButton>
                        </AnimatedSidebarMenuItem>

                        <AnimatedSidebarMenuItem>
                          <AnimatedSidebarMenuButton
                            type="button"
                            icon={<CreditCard size={16} />}
                            isActive={activeSection === 'payments'}
                            disabled={isSidebarLocked}
                            tooltip={isSidebarLocked ? 'Complete profile to unlock' : 'Payments'}
                            onClick={() => handleSelectSection('payments')}
                            badge={
                              pendingPaymentCount > 0 ? (
                                <AnimatedSidebarMenuBadge>{pendingPaymentCount}</AnimatedSidebarMenuBadge>
                              ) : undefined
                            }
                          >
                            Payments
                          </AnimatedSidebarMenuButton>
                        </AnimatedSidebarMenuItem>

                        <AnimatedSidebarMenuItem>
                          <AnimatedSidebarMenuButton
                            type="button"
                            icon={<User size={16} />}
                            isActive={activeSection === 'profile'}
                            tooltip="Profile"
                            onClick={() => handleSelectSection('profile')}
                          >
                            Profile
                          </AnimatedSidebarMenuButton>
                        </AnimatedSidebarMenuItem>
                      </AnimatedSidebarMenu>
                    </AnimatedSidebarGroupContent>
                  </AnimatedSidebarGroup>

                  <AnimatedSidebarGroup>
                    <AnimatedSidebarGroupLabel>Explore</AnimatedSidebarGroupLabel>
                    <AnimatedSidebarGroupContent>
                      <AnimatedSidebarMenu>
                        <AnimatedSidebarMenuItem>
                          <AnimatedSidebarMenuButton
                            type="button"
                            icon={<Calendar size={16} />}
                            disabled={isSidebarLocked}
                            tooltip={isSidebarLocked ? 'Complete profile to unlock' : 'Events'}
                            onClick={() => navigate('/events')}
                          >
                            Events
                          </AnimatedSidebarMenuButton>
                        </AnimatedSidebarMenuItem>

                        <AnimatedSidebarMenuItem>
                          {registrationOpen ? (
                            <AnimatedSidebarMenuButton
                              type="button"
                              icon={<UserPlus size={16} />}
                              disabled={isSidebarLocked}
                              tooltip={isSidebarLocked ? 'Complete profile to unlock' : 'Register'}
                              onClick={() => navigate('/register')}
                            >
                              Register
                            </AnimatedSidebarMenuButton>
                          ) : (
                            <AnimatedSidebarMenuButton
                              type="button"
                              icon={<UserPlus size={16} />}
                              disabled
                              aria-disabled="true"
                              tooltip="Registrations open soon"
                              className="opacity-60"
                            >
                              Registrations open soon
                            </AnimatedSidebarMenuButton>
                          )}
                        </AnimatedSidebarMenuItem>
                      </AnimatedSidebarMenu>
                    </AnimatedSidebarGroupContent>
                  </AnimatedSidebarGroup>
                </AnimatedSidebarContent>

                <AnimatedSidebarFooter className="px-2 pb-3">
                  <AnimatedSidebarMenu>
                    <AnimatedSidebarMenuItem>
                      <AnimatedSidebarMenuButton
                        type="button"
                        icon={<LogOut size={16} />}
                        tooltip="Sign Out"
                        onClick={handleSignOut}
                      >
                        Sign Out
                      </AnimatedSidebarMenuButton>
                    </AnimatedSidebarMenuItem>
                  </AnimatedSidebarMenu>
                </AnimatedSidebarFooter>
                <AnimatedSidebarRail />
              </AnimatedSidebar>

              <AnimatedSidebarInset className="min-w-0 bg-transparent">
                <div className="d-flex align-items-center justify-content-between gap-2 mb-3 pb-2 border-bottom border-secondary border-opacity-25">
                  <div className="d-flex align-items-center gap-2 min-w-0">
                    <AnimatedSidebarTrigger aria-label="Toggle dashboard sidebar" />
                    <span className="fw-semibold small text-truncate" style={{ color: 'var(--site-fg, #ffffff)' }}>
                      {sectionLabels[activeSection] || 'Overview'}
                    </span>
                  </div>
                  <div className="d-flex align-items-center gap-2 flex-shrink-0">
                    {isSidebarLocked && (
                      <span role="status" className="badge bg-warning text-dark">
                        {isProfileLocked ? 'Account Locked' : 'Complete Profile to Unlock'}
                      </span>
                    )}
                    {!isProfileLocked && (
                      <>
                        {lastRefreshedAt && (
                          <span
                            className="d-none d-sm-inline text-white-50"
                            style={{ fontSize: '0.72rem' }}
                            aria-live="polite"
                          >
                            Synced {lastRefreshedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </span>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline-light"
                          className="rounded-pill px-3 d-inline-flex align-items-center gap-2"
                          disabled={refreshing || loadingData}
                          onClick={handleRefreshDashboard}
                          aria-label="Refresh dashboard"
                          title="Refresh live passes, team slots & payment status"
                        >
                          <RefreshCw size={14} className={refreshing || loadingData ? 'spin-icon' : ''} aria-hidden="true" />
                          <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                <Row className="justify-content-center gy-4">
                  <Col xs={12}>
                    {(activeSection === 'overview' || activeSection === 'profile' || isProfileLocked) && (
                      <>
                        {/* Compact Account Bar with Profile Icon Trigger */}
                        <Card className="registration-card p-2 p-sm-4 rounded-4 mb-4">
                          <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3">
                            <div className="d-flex align-items-center gap-3 min-w-0">
                              <button
                                type="button"
                                onClick={() => {
                                  if (isProfileIncomplete) {
                                    setShowProfile(true);
                                    setActiveSection('profile');
                                  } else if (activeSection === 'profile' || showProfile) {
                                    closeProfilePanel();
                                  } else {
                                    setShowProfile(true);
                                  }
                                }}
                                aria-expanded={showProfileCard}
                                aria-label="Open Account Profile"
                                title="Account Profile"
                                className={`dash-avatar-btn ${showProfile ? 'is-active' : ''}`}
                              >
                                <User size={20} aria-hidden="true" />
                              </button>
                              <div className="min-w-0">
                                <div className="d-flex align-items-center flex-wrap gap-2">
                                  <h5 className="text-white fw-bold mb-0 text-truncate">
                                    {profileForm.full_name || profile?.full_name || 'Participant Account'}
                                  </h5>
                                  <Badge bg="secondary" className="text-uppercase">
                                    {profile?.role || 'participant'}
                                  </Badge>
                                </div>
                                <div className="d-flex align-items-center flex-wrap gap-2 mt-1">
                                  <span className="text-white-50 small text-break">
                                    {profile?.email || session?.user?.email}
                                  </span>
                                  {profileForm.tshirt_size && (
                                    <Badge bg="secondary" className="text-uppercase">
                                      T-Shirt: {profileForm.tshirt_size}
                                    </Badge>
                                  )}
                                  {!loadingData && (hasPaidFirstPass || registrations.length > 0 || joinedRegistrations.length > 0) && (
                                    <Badge bg={hasPaidFirstPass ? 'success' : 'warning'} className={hasPaidFirstPass ? '' : 'text-dark'}>
                                      {hasPaidFirstPass
                                        ? `First Pass Verified ✓ • Repeat Rate ₹${pricingSettings.repeat_team_fee_inr}`
                                        : `First Pass Unverified • ₹${pricingSettings.first_team_fee_inr} Due`}
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="dash-account-actions">
                              <Button
                                type="button"
                                size="sm"
                                variant={showProfileCard ? 'purple' : 'outline-light'}
                                className="rounded-pill px-3 d-inline-flex align-items-center justify-content-center gap-1"
                                aria-expanded={showProfileCard}
                                onClick={() => {
                                  if (isProfileIncomplete) {
                                    setShowProfile(true);
                                    setActiveSection('profile');
                                  } else if (activeSection === 'profile' || showProfile) {
                                    closeProfilePanel();
                                  } else {
                                    setShowProfile(true);
                                  }
                                }}
                              >
                                <User size={14} aria-hidden="true" />
                                <span>Account Details</span>
                                <ChevronDown
                                  size={14}
                                  aria-hidden="true"
                                  className={`dash-profile-chevron ${showProfile ? 'is-open' : ''}`}
                                />
                              </Button>
                              {isStaff && (
                                <Link to="/admin" className="btn btn-outline-light btn-sm rounded-pill px-3">
                                  Admin Desk →
                                </Link>
                              )}
                              <Button
                                type="button"
                                variant="outline-light"
                                size="sm"
                                className="rounded-pill px-3 d-inline-flex align-items-center gap-1"
                                onClick={handleSignOut}
                              >
                                <LogOut size={13} aria-hidden="true" />
                                <span>Sign Out</span>
                              </Button>
                            </div>
                          </div>

                          {profileLoadError && (
                            <div role="alert" className="alert alert-danger py-2 px-3 small mt-3 mb-0">
                              Unable to load your profile record from the server. Some fields may be out of sync.
                            </div>
                          )}
                          {isAccountDisabled && (
                            <div role="alert" className="alert alert-danger py-2 px-3 small">
                              Your account has been deactivated. Please contact the event organizers.
                            </div>
                          )}
                          {mfaLoadError && (
                            <div role="alert" className="alert alert-warning text-dark py-2 px-3 small mt-3 mb-0">
                              Multi-factor status could not be verified. Sign out and back in if staff actions are restricted.
                            </div>
                          )}
                          {isProfileLocked && (
                            <div className="d-grid gap-2 mt-3">
                              <Button type="button" variant="outline-light" size="sm" onClick={handleSignOut}>
                                Sign Out
                              </Button>
                            </div>
                          )}
                        </Card>

                        {/* Expandable Account Profile Panel (hidden until Profile icon is clicked or incomplete profile attempts to join) */}
                        {showProfileCard && (
                          <Card ref={profileCardRef} className="registration-card p-3 p-sm-4 rounded-4 mb-4">
                            <div className="d-flex justify-content-between align-items-start gap-2 mb-3 pb-3 border-bottom border-secondary">
                              <div className="d-flex align-items-start gap-2 min-w-0">
                                <User size={18} className="text-purple mt-1 flex-shrink-0" aria-hidden="true" />
                                <div className="min-w-0">
                                  <h5 className="text-white fw-bold mb-0">Account Profile</h5>
                                  <p className="text-white-50 mb-0 mt-1" style={{ fontSize: '0.78rem' }}>
                                    Required for event passes, team joins &amp; fest T-shirt kit allocation.
                                  </p>
                                </div>
                              </div>
                              {!isProfileIncomplete && (
                                <button
                                  type="button"
                                  aria-label="Close Account Profile"
                                  onClick={closeProfilePanel}
                                  className="college-select-icon-btn position-static flex-shrink-0"
                                >
                                  <X size={16} aria-hidden="true" />
                                </button>
                              )}
                            </div>

                            {isProfileIncomplete && !pendingJoinCode && !profileError && (
                              <div role="status" className="alert alert-warning text-dark py-2 px-3 small mb-3">
                                <strong>Profile Setup Required:</strong> Complete and save your Full Name, College Registration Number, 10-digit Phone, Branch, Year of Study, Your T-Shirt Size, and College before creating a new registration or joining any team.
                              </div>
                            )}
                            {pendingJoinCode && !profileError && (
                              <div role="status" className="alert alert-warning text-dark py-2 px-3 small mb-3">
                                Complete your details below to join team <strong>{pendingJoinCode}</strong>.
                              </div>
                            )}
                            {profileError && <div role="alert" className="alert alert-danger py-2 px-3 small">{profileError}</div>}
                            {profileMsg && <div role="status" className="alert alert-info text-dark py-2 px-3 small">{profileMsg}</div>}

                            <Form onSubmit={handleSaveProfile}>
                              <Row className="gy-3">
                                <Col xs={12} md={6}>
                                  <Form.Group controlId="dash-full-name">
                                    <Form.Label className="register-field-label text-white">Full Name *</Form.Label>
                                    <Form.Control
                                      required={Boolean(pendingJoinCode)}
                                      minLength={2}
                                      maxLength={120}
                                      placeholder="Enter your full name"
                                      className={`dark-input${profileMissingKeys.includes('full_name') ? ' is-missing-field' : ''}`}
                                      value={profileForm.full_name}
                                      onChange={(e) => {
                                        profileFormDirtyRef.current = true;
                                        setProfileMissingKeys((prev) => prev.filter((k) => k !== 'full_name'));
                                        setProfileForm((p) => ({ ...p, full_name: e.target.value }));
                                      }}
                                    />
                                  </Form.Group>
                                </Col>
                                <Col xs={12} md={6}>
                                  <Form.Group controlId="dash-roll-number">
                                    <Form.Label className="register-field-label text-white">College Registration Number *</Form.Label>
                                    <Form.Control
                                      required={Boolean(pendingJoinCode)}
                                      minLength={2}
                                      maxLength={40}
                                      placeholder="Enter your college registration number (e.g. 24103123001)"
                                      className={`dark-input${profileMissingKeys.includes('roll_number') ? ' is-missing-field' : ''}`}
                                      value={profileForm.roll_number}
                                      onChange={(e) => {
                                        profileFormDirtyRef.current = true;
                                        setProfileMissingKeys((prev) => prev.filter((k) => k !== 'roll_number'));
                                        setProfileForm((p) => ({ ...p, roll_number: e.target.value }));
                                      }}
                                    />
                                  </Form.Group>
                                </Col>
                                <Col xs={12} md={6}>
                                  <Form.Group controlId="dash-phone">
                                    <Form.Label className="register-field-label text-white">Phone (10 digits) *</Form.Label>
                                    <Form.Control
                                      required={Boolean(pendingJoinCode)}
                                      type="tel"
                                      inputMode="numeric"
                                      minLength={10}
                                      maxLength={10}
                                      placeholder="10-digit mobile number"
                                      className={`dark-input${profileMissingKeys.includes('phone') ? ' is-missing-field' : ''}`}
                                      value={profileForm.phone}
                                      onChange={(e) => {
                                        profileFormDirtyRef.current = true;
                                        setProfileMissingKeys((prev) => prev.filter((k) => k !== 'phone'));
                                        setProfileForm((p) => ({ ...p, phone: e.target.value.replace(/\D/g, '').slice(0, 10) }));
                                      }}
                                    />
                                  </Form.Group>
                                </Col>
                                <Col xs={12} md={6}>
                                  <Form.Group controlId="dash-branch">
                                    <Form.Label className="register-field-label text-white">Branch *</Form.Label>
                                    <Form.Control
                                      required={Boolean(pendingJoinCode)}
                                      minLength={2}
                                      maxLength={120}
                                      placeholder="e.g. CSE, ECE, ME, CE"
                                      className={`dark-input${profileMissingKeys.includes('branch') ? ' is-missing-field' : ''}`}
                                      value={profileForm.branch}
                                      onChange={(e) => {
                                        profileFormDirtyRef.current = true;
                                        setProfileMissingKeys((prev) => prev.filter((k) => k !== 'branch'));
                                        setProfileForm((p) => ({ ...p, branch: e.target.value }));
                                      }}
                                    />
                                  </Form.Group>
                                </Col>
                                <Col xs={12} md={6}>
                                  <Form.Group controlId="dash-year-of-study">
                                    <Form.Label className="register-field-label text-white">Year of Study *</Form.Label>
                                    <ThemedSelect
                                      id="dash-year-of-study"
                                      ariaLabel="Year of Study *"
                                      required={Boolean(pendingJoinCode)}
                                      inputClassName={profileMissingKeys.includes('year_of_study') ? 'is-missing-field' : ''}
                                      value={profileForm.year_of_study}
                                      placeholder="Select your year"
                                      options={YEAR_OF_STUDY_OPTIONS.map((yr) => ({ value: yr, label: yr }))}
                                      onChange={(nextYear) => {
                                        profileFormDirtyRef.current = true;
                                        setProfileMissingKeys((prev) => prev.filter((k) => k !== 'year_of_study'));
                                        setProfileForm((p) => ({ ...p, year_of_study: nextYear }));
                                      }}
                                    />
                                  </Form.Group>
                                </Col>
                                <Col xs={12} md={6}>
                                  <Form.Group controlId="dash-tshirt-size">
                                    <Form.Label className="register-field-label text-white">Your T-Shirt Size *</Form.Label>
                                    <ThemedSelect
                                      id="dash-tshirt-size"
                                      ariaLabel="Your T-Shirt Size *"
                                      required={Boolean(pendingJoinCode)}
                                      inputClassName={profileMissingKeys.includes('tshirt_size') ? 'is-missing-field' : ''}
                                      value={profileForm.tshirt_size}
                                      placeholder="Select your T-shirt size"
                                      options={TSHIRT_SIZE_OPTIONS}
                                      onChange={(nextSize) => {
                                        profileFormDirtyRef.current = true;
                                        setProfileMissingKeys((prev) => prev.filter((k) => k !== 'tshirt_size'));
                                        setProfileForm((p) => ({ ...p, tshirt_size: nextSize }));
                                      }}
                                    />
                                  </Form.Group>
                                </Col>
                                <Col xs={12}>
                                  <Form.Group controlId="dash-college">
                                    <Form.Label className="register-field-label text-white">College *</Form.Label>
                                    <CollegeSelect
                                      id="dash-college"
                                      otherInputId="dash-college-other"
                                      ariaLabel="College"
                                      value={profileForm.college}
                                      isOther={isOtherCollege}
                                      required={Boolean(pendingJoinCode)}
                                      inputClassName={profileMissingKeys.includes('college') ? 'is-missing-field' : ''}
                                      placeholder="Search or select college..."
                                      otherLabel="Enter college name"
                                      otherPlaceholder="Enter college name"
                                      onSelectCollege={(collegeName) => {
                                        profileFormDirtyRef.current = true;
                                        setIsOtherCollege(false);
                                        setProfileMissingKeys((prev) => prev.filter((k) => k !== 'college'));
                                        setProfileForm((p) => ({ ...p, college: collegeName }));
                                      }}
                                      onSelectOther={(prefill) => {
                                        profileFormDirtyRef.current = true;
                                        setIsOtherCollege(true);
                                        setProfileMissingKeys((prev) => prev.filter((k) => k !== 'college'));
                                        setProfileForm((p) => ({ ...p, college: prefill || '' }));
                                      }}
                                      onCustomChange={(nextVal) => {
                                        profileFormDirtyRef.current = true;
                                        setProfileMissingKeys((prev) => prev.filter((k) => k !== 'college'));
                                        setProfileForm((p) => ({ ...p, college: nextVal }));
                                      }}
                                    />
                                  </Form.Group>
                                </Col>
                              </Row>
                              <div className="d-flex flex-column-reverse flex-sm-row justify-content-end gap-2 mt-4">
                                {!isProfileIncomplete && (
                                  <Button
                                    type="button"
                                    variant="outline-light"
                                    size="sm"
                                    className="rounded-pill px-3"
                                    onClick={closeProfilePanel}
                                  >
                                    Close
                                  </Button>
                                )}
                                <Button
                                  type="submit"
                                  variant="purple"
                                  size="sm"
                                  className="rounded-pill px-4"
                                  disabled={savingProfile || joiningTeam}
                                >
                                  {pendingJoinCode
                                    ? (savingProfile || joiningTeam ? 'Saving & Joining...' : 'Save & Join Team')
                                    : pendingRegisterRedirect
                                      ? (savingProfile ? 'Saving...' : 'Save & Continue to Registration')
                                      : isProfileIncomplete
                                        ? (savingProfile ? 'Saving...' : 'Save Account Profile')
                                        : (savingProfile ? 'Saving...' : 'Update Profile')}
                                </Button>
                              </div>
                            </Form>

                            <div className="dash-security-strip mt-4">
                              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                                <div className="d-flex align-items-center gap-2 flex-wrap">
                                  <KeyRound size={15} className="text-purple" aria-hidden="true" />
                                  <span className="text-white fw-semibold small">Sign-In Password</span>
                                  {hasPassword === true && (
                                    <Badge bg="success" className="rounded-pill">Password Enabled</Badge>
                                  )}
                                  {hasPassword === false && (
                                    <Badge bg="warning" text="dark" className="rounded-pill">Not Set Yet</Badge>
                                  )}
                                </div>
                                {!(hasPassword === false && !passwordMsg) && (
                                  <Button
                                    type="button"
                                    variant="outline-light"
                                    size="sm"
                                    className="rounded-pill px-3"
                                    onClick={() => {
                                      setPasswordError('');
                                      setPasswordMsg('');
                                      setShowPasswordForm((prev) => !prev);
                                    }}
                                  >
                                    {showPasswordForm
                                      ? 'Cancel'
                                      : hasPassword === true
                                        ? 'Change Password'
                                        : 'Set Password'}
                                  </Button>
                                )}
                              </div>

                              {hasPassword === false && !passwordMsg && (
                                <p className="text-white-50 small mb-2">
                                  Create a password below so you can also sign in with email and password next time.
                                </p>
                              )}

                              {passwordError && (
                                <div role="alert" className="alert alert-danger py-2 px-3 small mb-2">
                                  {passwordError}
                                </div>
                              )}
                              {passwordMsg && (
                                <div role="status" className="alert alert-success py-2 px-3 small mb-2">
                                  {passwordMsg}
                                </div>
                              )}

                              {(showPasswordForm || (hasPassword === false && !passwordMsg)) && (
                                <Form onSubmit={handleSaveAccountPassword} className="mt-2">
                                  <Row className="gy-3">
                                    <Col xs={12} md={6}>
                                      <Form.Group controlId="dash-account-password">
                                        <Form.Label className="register-field-label text-white">
                                          {hasPassword ? 'New Password' : 'Create Password'}
                                        </Form.Label>
                                        <div className="position-relative">
                                          <Form.Control
                                            type={showAccountPassword ? 'text' : 'password'}
                                            required
                                            minLength={12}
                                            autoComplete="new-password"
                                            placeholder="Minimum 12 characters"
                                            className="dark-input pe-5"
                                            value={accountPassword}
                                            onChange={(e) => setAccountPassword(e.target.value)}
                                            disabled={savingPassword}
                                          />
                                          <button
                                            type="button"
                                            aria-label={showAccountPassword ? 'Hide password' : 'Show password'}
                                            onClick={() => setShowAccountPassword((prev) => !prev)}
                                            className="btn btn-link position-absolute top-50 end-0 translate-middle-y p-2"
                                            style={{ color: isLight ? '#524a62' : 'rgba(255, 255, 255, 0.7)' }}
                                          >
                                            {showAccountPassword ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                                          </button>
                                        </div>
                                      </Form.Group>
                                    </Col>
                                    <Col xs={12} md={6}>
                                      <Form.Group controlId="dash-account-confirm-password">
                                        <Form.Label className="register-field-label text-white">Confirm Password</Form.Label>
                                        <Form.Control
                                          type={showAccountPassword ? 'text' : 'password'}
                                          required
                                          minLength={12}
                                          autoComplete="new-password"
                                          placeholder="Re-enter password"
                                          className="dark-input"
                                          value={accountConfirmPassword}
                                          onChange={(e) => setAccountConfirmPassword(e.target.value)}
                                          disabled={savingPassword}
                                        />
                                      </Form.Group>
                                    </Col>
                                  </Row>
                                  <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-2">
                                    <span className="text-white-50" style={{ fontSize: '0.75rem' }}>
                                      Minimum 12 characters with 3 of: uppercase, lowercase, number, or symbol.
                                    </span>
                                    <Button
                                      type="submit"
                                      variant="purple"
                                      size="sm"
                                      className="rounded-pill px-4"
                                      disabled={savingPassword}
                                    >
                                      {savingPassword ? 'Saving Password...' : hasPassword ? 'Update Password' : 'Save Password'}
                                    </Button>
                                  </div>
                                </Form>
                              )}
                            </div>
                          </Card>
                        )}
                      </>
                    )}

                    {/* Registrations Main Section */}
                    {showMainWorkspace && (
                      <Card className="registration-card p-3 p-sm-4 rounded-4">
                        <div className="dash-section-header mb-3 mb-sm-4">
                          <div className="min-w-0">
                            <h4 className="text-white fw-bold mb-0 mb-sm-1 dash-section-title">
                              {activeSection === 'joined'
                                ? 'Joined Teams'
                                : activeSection === 'payments'
                                  ? 'Payments & Proofs'
                                  : 'My Passes'}
                            </h4>
                            <p className="text-white-50 small mb-0 d-none d-sm-block">
                              {activeSection === 'joined'
                                ? 'Join a team with an invite code or manage joined passes'
                                : activeSection === 'payments'
                                  ? 'Submit UTR references and payment screenshots'
                                  : 'Track your registrations, team codes, and payments'}
                            </p>
                          </div>
                          {!isProfileLocked && registrationOpen && (
                            <Button
                              type="button"
                              size="sm"
                              variant="purple"
                              aria-label="New Registration"
                              className="rounded-pill px-3 dash-new-reg-btn flex-shrink-0"
                              onClick={handleStartNewRegistration}
                            >
                              <span className="d-none d-sm-inline">＋ New Registration</span>
                              <span className="d-sm-none">＋ Register</span>
                            </Button>
                          )}
                        </div>

                        {isProfileLocked ? (
                          <div className="text-center py-5 dashboard-reg-card">
                            <p className="text-white-50 mb-0">
                              {isAccountDisabled
                                ? 'Account access is disabled. Registration and team actions are unavailable.'
                                : 'Profile verification is required before accessing registrations.'}
                            </p>
                          </div>
                        ) : (
                          <>
                            {isEditPage && !registrationOpen && !registrationStatusError && !ctxRegLoading && (
                              <div role="alert" className="alert alert-warning text-dark small">
                                <strong>Registration Editing Unavailable:</strong> Registrations open soon. Editing saved registrations is currently paused while registrations are closed.
                              </div>
                            )}
                            {registrationStatusError && (
                              <div role="alert" className="alert alert-danger small d-flex flex-wrap align-items-center justify-content-between gap-2">
                                <span>{registrationStatusError}</span>
                                {refreshRegistrationStatus && (
                                  <button
                                    type="button"
                                    className="btn btn-outline-light btn-sm"
                                    onClick={() => void refreshRegistrationStatus()}
                                    disabled={ctxRegLoading}
                                  >
                                    {ctxRegLoading ? 'Retrying...' : 'Retry'}
                                  </button>
                                )}
                              </div>
                            )}
                            {dataError && (
                              <div role="alert" className="alert alert-danger small d-flex flex-wrap align-items-center justify-content-between gap-2">
                                <span>{dataError}</span>
                                <button
                                  type="button"
                                  className="btn btn-outline-light btn-sm"
                                  onClick={() => void loadDashboard()}
                                  disabled={loadingData}
                                >
                                  {loadingData ? 'Retrying...' : 'Retry'}
                                </button>
                              </div>
                            )}
                            {dashboardNotice && <div role="status" className="alert alert-info text-dark small">{dashboardNotice}</div>}

                            {/* Join Team by Code / Invite Link */}
                            {showJoinTeamBox && (
                              <div className="p-3 p-sm-4 mb-3 mb-sm-4 dashboard-reg-card">
                                <Form onSubmit={handleJoinByCode} className="dash-join-form">
                                  <div className="dash-join-copy min-w-0">
                                    <div className="dash-join-header-row">
                                      <div className="d-flex align-items-center gap-2 min-w-0">
                                        <Users size={15} className="text-purple flex-shrink-0" aria-hidden="true" />
                                        <span className="fw-semibold text-white small">Have a teammate&apos;s code?</span>
                                      </div>
                                      {registrationOpen && (
                                        <span className="dash-join-rate-pill">
                                          {hasPaidFirstPass
                                            ? `Join pass fee: ₹${pricingSettings.repeat_team_fee_inr} ✓`
                                            : `Join pass fee: ₹${pricingSettings.first_team_fee_inr}`}
                                        </span>
                                      )}
                                    </div>
                                    {!registrationOpen && !registrationStatusError && !ctxRegLoading && (
                                      <div className="text-white-50 mt-1" style={{ fontSize: '0.76rem' }}>
                                        Registrations open soon. Team join and payment are currently paused.
                                      </div>
                                    )}
                                  </div>
                                  <div className="dash-join-input-row">
                                    <Form.Control
                                      size="sm"
                                      aria-label="Team invite code"
                                      placeholder="Code (TR27-...)"
                                      enterKeyHint="go"
                                      spellCheck={false}
                                      autoComplete="off"
                                      autoCorrect="off"
                                      autoCapitalize="characters"
                                      className="dark-input flex-grow-1 min-w-0 font-monospace dash-join-code-input"
                                      value={joinCodeInput}
                                      disabled={!registrationOpen}
                                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                                    />
                                    <Button
                                      type="submit"
                                      size="sm"
                                      variant="purple"
                                      aria-label="Join Team"
                                      className="rounded-pill px-3 flex-shrink-0 dash-join-submit-btn"
                                      disabled={!registrationOpen || joiningTeam || !joinCodeInput.trim()}
                                    >
                                      {joiningTeam ? 'Joining...' : 'Join Team'}
                                    </Button>
                                  </div>
                                </Form>
                                {registrationOpen && joinPreview.status !== 'idle' && (() => {
                                  const selectedStayId = STAY_PLAN_META[joinStayConfig.accommodation_id] ? joinStayConfig.accommodation_id : 'none';
                                  const selectedStayDays = selectedStayId === 'none' ? 1 : clampStayDays(joinStayConfig.accommodation_days);
                                  const selectedStayFee = computeIndividualStayFee(selectedStayId, selectedStayDays, accomRates);
                                  const fallbackBaseEventFee = hasPaidFirstPass
                                    ? pricingSettings.repeat_team_fee_inr
                                    : pricingSettings.first_team_fee_inr;
                                  const joinableMatch = joinPreview.matches.find(
                                    (m) => !m.is_leader && !m.already_joined && !m.already_in_event && m.can_join,
                                  );
                                  const previewEventFee = Number(
                                    joinableMatch?.your_event_fee_inr ?? joinableMatch?.your_fee_inr ?? fallbackBaseEventFee,
                                  );
                                  const showJoinStaySelector = Boolean(joinableMatch);

                                  return (
                                    <div className="mt-3 pt-3 border-top border-secondary" aria-live="polite">
                                      {joinPreview.status === 'loading' && joinPreview.matches.length === 0 && (
                                        <div className="small text-white-50 d-flex align-items-center gap-2">
                                          <Loader2 size={14} className="spin-icon" aria-hidden="true" />
                                          <span>Searching team for code <code className="text-purple">{joinPreview.code}</code>...</span>
                                        </div>
                                      )}
                                      {joinPreview.matches.length > 0 && (
                                        <div className="d-flex flex-column gap-2">
                                          <div className="text-uppercase text-white-50" style={{ fontSize: '0.68rem', letterSpacing: '0.08em' }}>
                                            Matching Team Suggestion{joinPreview.matches.length > 1 ? 's' : ''}
                                          </div>
                                          {joinPreview.matches.map((match) => {
                                            const extraCount = Array.isArray(match.additional_arenas) ? match.additional_arenas.length : 0;
                                            const needsPay =
                                              match.already_joined &&
                                              !['VERIFIED', 'PENDING_VERIFICATION', 'REFUND_REVIEW', 'REFUNDED'].includes(
                                                String(match.member_payment_status || ''),
                                              ) &&
                                              Number(match.your_fee_inr) > 0;
                                            const matchEventFee = Number(match.your_event_fee_inr ?? match.your_fee_inr ?? fallbackBaseEventFee);
                                            const matchFinalBill = needsPay
                                              ? Number(match.your_fee_inr ?? 0)
                                              : matchEventFee + selectedStayFee;
                                            return (
                                              <div
                                                key={match.registration_id || match.pass_code}
                                                className="p-3 rounded-3 d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between gap-3"
                                                style={{
                                                  background: 'rgba(96, 113, 228, 0.08)',
                                                  border: '1px solid rgba(133, 151, 247, 0.35)',
                                                }}
                                              >
                                                <div className="min-w-0">
                                                  <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                                                    <span className="badge bg-purple-glow font-monospace">{match.pass_code}</span>
                                                    <span className="text-white fw-semibold">
                                                      {match.team_name ? `Team: ${match.team_name}` : `${match.leader_name || 'Delegate'}'s Team`}
                                                    </span>
                                                  </div>
                                                  <div className="small text-white-75 d-flex flex-wrap gap-2">
                                                    <span>{match.competition_title || match.primary_arena_id}</span>
                                                    {extraCount > 0 && <span className="text-white-50">+ {extraCount} more arena{extraCount > 1 ? 's' : ''}</span>}
                                                    <span className="text-white-50">• Leader: {match.leader_name || 'Registered Delegate'}</span>
                                                    <span className="text-white-50">• Slots: {match.occupied_slots}/{match.team_size}</span>
                                                  </div>
                                                </div>
                                                <div className="dash-suggestion-cta-wrap">
                                                  {match.is_leader ? (
                                                    <Badge bg="secondary">Your Own Team</Badge>
                                                  ) : match.already_joined && match.member_payment_status === 'VERIFIED' ? (
                                                    <Badge bg="success">Already Joined ✓</Badge>
                                                  ) : match.already_joined && !needsPay ? (
                                                    <Badge bg="warning" text="dark">Payment Under Review</Badge>
                                                  ) : !match.already_joined && match.already_in_event ? (
                                                    <Badge bg="warning" text="dark">
                                                      Already in {match.conflicting_event_title || 'this event'}
                                                    </Badge>
                                                  ) : !match.can_join && !needsPay ? (
                                                    <Badge bg="danger">Team Full</Badge>
                                                  ) : (
                                                    <Button
                                                      type="button"
                                                      size="sm"
                                                      variant="purple"
                                                      className="rounded-pill px-3 dash-suggestion-cta"
                                                      disabled={joiningTeam}
                                                      onClick={() => {
                                                        if (match.already_joined && needsPay) {
                                                          openJoinedPaymentFromMatch(match);
                                                          return;
                                                        }
                                                        setJoinCodeInput(match.pass_code);
                                                        runJoinForCode(match.pass_code, match);
                                                      }}
                                                    >
                                                      {joiningTeam
                                                        ? 'Joining...'
                                                        : needsPay
                                                          ? `Pay ₹${matchFinalBill} Now →`
                                                          : `Join & Pay ₹${matchFinalBill} →`}
                                                    </Button>
                                                  )}
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                      {joinPreview.status === 'not_found' && joinPreview.code.length >= 9 && (
                                        <div className="small text-white-50">
                                          No team found matching <code className="text-white-75">{joinPreview.code}</code>. Verify the TR27- code with your team leader.
                                        </div>
                                      )}
                                      {joinPreview.status === 'error' && (
                                        <div
                                          role="alert"
                                          className="p-2.5 px-3 rounded-3 d-flex flex-wrap align-items-center justify-content-between gap-2 small"
                                          style={{
                                            background: 'rgba(239, 68, 68, 0.12)',
                                            border: '1px solid rgba(239, 68, 68, 0.35)',
                                          }}
                                        >
                                          <span className="text-danger">
                                            {joinPreview.error || 'Unable to verify team code right now.'}
                                          </span>
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="outline-light"
                                            className="rounded-pill px-3"
                                            disabled={joiningTeam}
                                            onClick={() => setJoinPreviewRetryNonce((n) => n + 1)}
                                          >
                                            Retry
                                          </Button>
                                        </div>
                                      )}
                                      {showJoinStaySelector && (
                                        <StayPlanSelector
                                          title="Want Campus Stay or Mess? (Optional)"
                                          subtitle="Your team leader pays only for themselves. Pick any stay plan & days for yourself to see your Final Bill."
                                          accommodationId={selectedStayId}
                                          accommodationDays={selectedStayDays}
                                          accomRates={accomRates}
                                          eventFeeInr={previewEventFee}
                                          eventFeeLabel="Event Join Fee"
                                          totalLabel="Your Final Bill"
                                          disabled={joiningTeam}
                                          onChange={(nextCfg) => setJoinStayConfig(nextCfg)}
                                        />
                                      )}
                                    </div>
                                  );
                                })()}
                                {joinError && (
                                  <div role="alert" className="text-danger small mt-2">{joinError}</div>
                                )}
                              </div>
                            )}

                            {loadingData ? (
                              <DashboardLoadingState label="Loading your registrations..." cards={2} />
                            ) : ((activeSection === 'registrations' && registrations.length === 0) ||
                              (activeSection === 'joined' && joinedRegistrations.length === 0) ||
                              (registrations.length === 0 && joinedRegistrations.length === 0)) && dataError ? (
                              <div className="text-center py-4 py-sm-5 px-3 dashboard-reg-card">
                                <p className="text-danger small mb-3">
                                  Unable to load your registrations right now.
                                </p>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="purple"
                                  className="rounded-pill px-4"
                                  disabled={loadingData}
                                  onClick={() => void loadDashboard()}
                                >
                                  {loadingData ? 'Retrying...' : 'Retry'}
                                </Button>
                              </div>
                            ) : (activeSection === 'registrations' && registrations.length === 0) ||
                              (activeSection === 'joined' && joinedRegistrations.length === 0) ||
                              (registrations.length === 0 && joinedRegistrations.length === 0) ? (
                              <div className="text-center py-4 py-sm-5 px-3 dashboard-reg-card">
                                <p className="text-white-50 small mb-3">
                                  {activeSection === 'joined'
                                    ? 'You have not joined any teams yet.'
                                    : 'You have not registered for any arenas yet.'}
                                </p>
                                {registrationOpen ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="purple"
                                    className="rounded-pill px-4"
                                    onClick={handleStartNewRegistration}
                                  >
                                    Register Now
                                  </Button>
                                ) : (
                                ): !registrationStatusError && !ctxRegLoading ? (
                                <p className="text-white-50 small mb-0">Registrations open soon.</p>
                    )}
                    ) : null}
                              </div>
                            ) : (
                              <div className="d-flex flex-column gap-3">
                                {showOwnedRegistrations && registrations.map((reg) => {
                                  const payments = sortPaymentsNewestFirst(reg.payments);
                                  const latestPay = payments[0] || null;
                                  const canSubmitUtr = reg.status === 'PENDING_PAYMENT' || reg.status === 'REJECTED';
                                  const members = Array.isArray(reg.members) ? reg.members : [];
                                  const isVerified = reg.status === 'VERIFIED';
                                  const verifiedMembers = members.filter((m) => String(m?.payment_status || '').toUpperCase() === 'VERIFIED');
                                  const unverifiedMembers = members.filter((m) => String(m?.payment_status || '').toUpperCase() !== 'VERIFIED');
                                  const confirmedSlots = (isVerified ? 1 : 0) + verifiedMembers.length;
                                  const primaryTitle = reg.primary_competition?.title || reg.primary_arena_id;
                                  const extraArenas = Array.isArray(reg.arenas)
                                    ? reg.arenas.filter((a) => !a.is_primary)
                                    : [];
                                  const ownDetailsKey = `own:${reg.id}`;
                                  const showFilledDetails = isVerified || Boolean(expandedDetailsIds[ownDetailsKey]);
                                  const passDetails = buildPassDisplayData({
                                    reg,
                                    isJoined: false,
                                    currentProfile: serverProfile || profile,
                                    userEmail: session?.user?.email || '',
                                    latestPay,
                                  });

                                  return (
                                    <div key={reg.id} className="p-3 p-sm-4 dashboard-reg-card">
                                      {/* Top Meta Strip: Pass Code, Role & Status */}
                                      <div className="dash-card-topbar mb-2">
                                        <div className="dash-card-topbar-left">
                                          <span className="badge bg-purple-glow font-monospace">{reg.pass_code}</span>
                                          <span className="dash-role-pill">
                                            {reg.team_size > 1 ? 'Team Leader' : 'Solo Entry'}
                                          </span>
                                        </div>
                                        <Badge
                                          bg={STATUS_BADGE[reg.status] || 'secondary'}
                                          className={`dash-status-badge ${reg.status === 'PENDING_PAYMENT' || reg.status === 'PENDING_VERIFICATION' ? 'text-dark fw-semibold' : ''}`}
                                        >
                                          {(reg.status || 'UNKNOWN').replace(/_/g, ' ')}
                                        </Badge>
                                      </div>

                                      {/* Primary Focus: Team Name */}
                                      <div className="mb-3">
                                        <h5 className="dash-team-heading mb-1">
                                          {reg.team_name
                                            ? `Team: ${reg.team_name}`
                                            : reg.full_name || 'Participant Pass'}
                                        </h5>
                                        <div className="d-flex align-items-center flex-wrap gap-2 mt-2">
                                          <span className="dash-comp-pill is-primary">
                                            <Trophy size={12} aria-hidden="true" />
                                            <span>{primaryTitle}</span>
                                          </span>
                                          {extraArenas.map((a) => (
                                            <span
                                              key={a.competition_id}
                                              className="dash-comp-pill"
                                            >
                                              <span>
                                                + {a.competition?.title || a.competition_id}
                                                {a.team_size ? ` · ${a.team_size === 1 ? 'Solo' : `${a.team_size}M`}` : ''}
                                                {a.team_name && a.team_name !== reg.team_name ? ` · ${a.team_name}` : ''}
                                              </span>
                                            </span>
                                          ))}
                                        </div>
                                      </div>

                                      {/* Team Metrics Grid */}
                                      <div className="dash-meta-grid mb-2">
                                        <div className="dash-meta-cell">
                                          <span className="dash-meta-label">Team Members</span>
                                          <span className="dash-meta-value">
                                            {reg.team_size > 1
                                              ? `${confirmedSlots} / ${reg.team_size} verified`
                                              : isVerified
                                                ? `1 (${reg.full_name || 'Solo'})`
                                                : 'Pending Verification'}
                                          </span>
                                        </div>
                                        <div className="dash-meta-cell is-wide-mobile">
                                          <span className="dash-meta-label">Your Stay Plan</span>
                                          <span className="dash-meta-value">
                                            {formatStayWithDays(reg.accommodation_id, reg.accommodation_days)}
                                          </span>
                                        </div>
                                        <div className="dash-meta-cell">
                                          <span className="dash-meta-label">Total Fee</span>
                                          <span className="dash-meta-value text-purple">₹{reg.computed_total_inr}</span>
                                        </div>
                                      </div>

                                      {(verifiedMembers.length > 0 || (isVerified && reg.team_size > 1)) && (
                                        <div className="d-flex align-items-center flex-wrap gap-2 mt-2 mb-1">
                                          <span className="dash-meta-label mb-0">Confirmed Roster:</span>
                                          {reg.full_name && isVerified && (
                                            <span className="dash-member-chip is-leader">
                                              {reg.full_name} (Leader)
                                            </span>
                                          )}
                                          {verifiedMembers.map((m, idx) => {
                                            const hasDaysStay = Boolean(m.accommodation_id && m.accommodation_id !== 'none');
                                            const mChoice = hasDaysStay
                                              ? formatStayWithDays(m.accommodation_id, m.accommodation_days || 1)
                                              : formatAccommodationChoiceLabel(m.wants_mess, m.wants_stay, 'none');
                                            const mFee = Number(m.accommodation_fee_snapshot_inr ?? m.accommodation_fee_inr ?? 0);
                                            const mAccomStatus = String(m.accommodation_payment_status || 'not_required').toLowerCase();
                                            const mAccomMeta = getAccommodationStatusMeta(mAccomStatus);
                                            return (
                                              <span key={m.id || idx} className="dash-member-chip">
                                                <span>
                                                  {m.full_name || m.roll_number || 'Member'}
                                                  {hasDaysStay || m.wants_mess || m.wants_stay ? ` · ${mChoice}` : ''}
                                                  {mFee > 0
                                                    ? (mAccomStatus !== 'not_required' ? ` ₹${mFee} (${mAccomMeta.label})` : ` · ₹${mFee}`)
                                                    : ''}
                                                </span>
                                              </span>
                                            );
                                          })}
                                        </div>
                                      )}

                                      {unverifiedMembers.length > 0 && (
                                        <div className="d-flex align-items-center flex-wrap gap-2 mt-2 mb-1">
                                          <span className="dash-meta-label mb-0">Unverified Requests:</span>
                                          {unverifiedMembers.map((m, idx) => {
                                            const mPayStatus = String(m.payment_status || 'PENDING_PAYMENT').replace(/_/g, ' ');
                                            return (
                                              <span key={m.id || idx} className="dash-member-chip">
                                                <span>
                                                  {m.full_name || m.roll_number || 'Member'} ({mPayStatus})
                                                </span>
                                                {registrationOpen &&
                                                  !showFilledDetails &&
                                                  m.id &&
                                                  !['VERIFIED', 'PENDING_VERIFICATION', 'REFUND_REVIEW', 'REFUNDED'].includes(
                                                    String(m.payment_status || '').toUpperCase(),
                                                  ) &&
                                                  !['submitted', 'verified'].includes(String(m.accommodation_payment_status || '')) && (
                                                    <button
                                                      type="button"
                                                      className="dash-chip-remove-btn"
                                                      aria-label={`Remove ${m.full_name || 'member'}`}
                                                      title="Remove unverified request from team"
                                                      disabled={removingMemberId === m.id}
                                                      onClick={() => {
                                                        setRemoveMemberError('');
                                                        setRemoveMemberTarget({ reg, member: m });
                                                      }}
                                                    >
                                                      <X size={11} aria-hidden="true" />
                                                    </button>
                                                  )}
                                              </span>
                                            );
                                          })}
                                        </div>
                                      )}

                                      {latestPay && (
                                        <div className="small text-white-50 border-top border-secondary pt-2 mt-3">
                                          Latest UTR: <code className="text-white">{latestPay.utr_number}</code> • {latestPay.status}
                                          {latestPay.screenshot_url && (
                                            <>
                                              {' • '}
                                              <a
                                                href={latestPay.screenshot_url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-info text-decoration-underline"
                                              >
                                                View Screenshot
                                              </a>
                                            </>
                                          )}
                                          {latestPay.rejection_reason && (
                                            <div className="text-danger mt-1">
                                              Rejection Reason: {latestPay.rejection_reason}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                      {!latestPay && reg.pending_screenshot_url && (
                                        <div className="small text-success border-top border-secondary pt-2 mt-3">
                                          Payment proof attached ✓{' '}
                                          <a
                                            href={reg.pending_screenshot_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-info text-decoration-underline ms-2"
                                          >
                                            View Screenshot
                                          </a>
                                        </div>
                                      )}
                                      {reg.accommodation_payment_mode === 'individual' &&
                                        reg.leader_accommodation_utr_number && (
                                          <div className="small text-white-50 border-top border-secondary pt-2 mt-2">
                                            Stay/Mess UTR: <code className="text-white">{reg.leader_accommodation_utr_number}</code>{' '}
                                            • {getAccommodationStatusMeta(reg.leader_accommodation_payment_status).label}
                                            {reg.leader_accommodation_screenshot_url && (
                                              <>
                                                {' • '}
                                                <a
                                                  href={reg.leader_accommodation_screenshot_url}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="text-info text-decoration-underline"
                                                >
                                                  View Screenshot
                                                </a>
                                              </>
                                            )}
                                            {reg.leader_accommodation_rejection_reason && (
                                              <div className="text-danger mt-1">
                                                Rejection Reason: {reg.leader_accommodation_rejection_reason}
                                              </div>
                                            )}
                                          </div>
                                        )}

                                      {showFilledDetails && (
                                        <RegistrationDetailsPanel
                                          details={passDetails}
                                          removingMemberId={removingMemberId}
                                          registrationOpen={registrationOpen}
                                          onRemoveMember={(member) => {
                                            setRemoveMemberError('');
                                            setRemoveMemberTarget({ reg, member });
                                          }}
                                        />
                                      )}

                                      {reg.status === 'VERIFIED' && (
                                        <div className="alert alert-success py-2 px-3 small mt-3 mb-0 d-flex justify-content-between align-items-center flex-wrap gap-2">
                                          <span>Official Entry Pass Confirmed — Present Pass Code <strong>{reg.pass_code}</strong> &amp; College ID at Main Gate.</span>
                                          <Button
                                            size="sm"
                                            variant="outline-success"
                                            className="d-inline-flex align-items-center gap-1 fw-semibold"
                                            onClick={() => setPrintingPassData(passDetails)}
                                          >
                                            <Printer size={14} aria-hidden="true" />
                                            <span>Print Pass</span>
                                          </Button>
                                        </div>
                                      )}

                                      <div className="mt-3 pt-2 border-top border-secondary dash-card-actions">
                                        {!isVerified && (
                                          <Button
                                            size="sm"
                                            variant="outline-light"
                                            className="rounded-pill px-3"
                                            onClick={() => toggleDetailsFor(ownDetailsKey)}
                                          >
                                            {showFilledDetails ? 'Hide Details' : 'View Filled Details'}
                                          </Button>
                                        )}
                                        {canSubmitUtr && (
                                          <Button
                                            size="sm"
                                            variant="purple"
                                            className="rounded-pill px-3 dash-action-primary"
                                            disabled={!registrationOpen}
                                            onClick={() => {
                                              setUtrError('');
                                              setUtrInput('');
                                              setUtrScreenshot(null);
                                              setActiveReg(reg);
                                            }}
                                          >
                                            {reg.status === 'REJECTED' ? 'Retry with New UTR' : 'Pay / Submit UTR'}
                                          </Button>
                                        )}
                                        {reg.accommodation_payment_mode === 'individual' &&
                                          Number(reg.leader_accommodation_fee_inr ?? 0) > 0 &&
                                          (reg.leader_accommodation_payment_status === 'pending' || reg.leader_accommodation_payment_status === 'rejected') && (
                                            <Button
                                              size="sm"
                                              variant="outline-info"
                                              className="rounded-pill px-3 dash-action-wide-mobile"
                                              disabled={!registrationOpen}
                                              onClick={() => {
                                                setUtrError('');
                                                setUtrInput('');
                                                setUtrScreenshot(null);
                                                setActiveReg({
                                                  ...reg,
                                                  accommodation_id:
                                                    reg.accommodation_id && reg.accommodation_id !== 'none'
                                                      ? reg.accommodation_id
                                                      : deriveAccommodationId(reg.leader_wants_mess, reg.leader_wants_stay),
                                                  accommodation_fee_snapshot_inr: Number(reg.leader_accommodation_fee_inr),
                                                  accommodation_screenshot_url: reg.leader_accommodation_screenshot_url || null,
                                                  computed_total_inr: Number(reg.leader_accommodation_fee_inr),
                                                  is_accommodation_payment: true,
                                                  target_type: 'leader',
                                                  target_id: reg.id,
                                                });
                                              }}
                                            >
                                              {reg.leader_accommodation_payment_status === 'rejected'
                                                ? `Retry Leader Stay/Mess UTR (₹${reg.leader_accommodation_fee_inr})`
                                                : `Pay Leader Stay/Mess (₹${reg.leader_accommodation_fee_inr})`}
                                            </Button>
                                          )}
                                        {canSubmitUtr && (
                                          <Button
                                            size="sm"
                                            variant="outline-light"
                                            className="rounded-pill px-3 d-inline-flex align-items-center justify-content-center gap-1"
                                            disabled={!registrationOpen}
                                            onClick={() => openEditPage(reg)}
                                          >
                                            <Pencil size={13} aria-hidden="true" />
                                            <span>Edit Registration</span>
                                          </Button>
                                        )}
                                        {reg.status !== 'VERIFIED' &&
                                          !(reg.status === 'PENDING_VERIFICATION' && (latestPay?.screenshot_url || reg.pending_screenshot_url)) && (
                                            <Button
                                              size="sm"
                                              variant="outline-light"
                                              className={`rounded-pill px-3${canSubmitUtr ? ' dash-action-wide-mobile' : ''}`}
                                              disabled={!registrationOpen}
                                              onClick={() => {
                                                setStandaloneScreenshot(null);
                                                setScreenshotErrMsg('');
                                                setScreenshotStatusMsg('');
                                                setProofModalTarget({
                                                  targetType: 'registration',
                                                  targetId: reg.id,
                                                  passCode: reg.pass_code,
                                                  amountInr: reg.computed_total_inr,
                                                  existingUrl: latestPay?.screenshot_url || reg.pending_screenshot_url || null,
                                                });
                                              }}
                                            >
                                              {latestPay?.screenshot_url || reg.pending_screenshot_url
                                                ? 'Update Screenshot'
                                                : 'Upload Screenshot'}
                                            </Button>
                                          )}
                                        <Button
                                          size="sm"
                                          variant="outline-light"
                                          className="rounded-pill px-3 d-inline-flex align-items-center justify-content-center gap-1"
                                          onClick={() => handleCopyText(reg.pass_code, `code:${reg.pass_code}`)}
                                        >
                                          {copiedTarget === `code:${reg.pass_code}` ? (
                                            <Check size={13} aria-hidden="true" />
                                          ) : (
                                            <Copy size={13} aria-hidden="true" />
                                          )}
                                          <span>{copiedTarget === `code:${reg.pass_code}` ? 'Code Copied' : 'Copy Code'}</span>
                                        </Button>
                                        <Button
                                          size="sm"
                                          variant="outline-light"
                                          className="rounded-pill px-3 d-inline-flex align-items-center justify-content-center gap-1"
                                          onClick={() => handleShareInvite(reg)}
                                        >
                                          {copiedTarget === `link:${reg.pass_code}` ? (
                                            <Check size={13} aria-hidden="true" />
                                          ) : (
                                            <Share2 size={13} aria-hidden="true" />
                                          )}
                                          <span>{copiedTarget === `link:${reg.pass_code}` ? 'Link Copied' : 'Share Link'}</span>
                                        </Button>
                                      </div>
                                    </div>
                                  );
                                })}

                                {showJoinedRegistrations && joinedRegistrations.map((reg) => {
                                  const members = Array.isArray(reg.members) ? reg.members : [];
                                  const joinFee = Number(reg.member_fee_inr ?? 0);
                                  const joinPayStatus = reg.member_payment_status || (joinFee === 0 ? 'VERIFIED' : 'PENDING_PAYMENT');
                                  const canPayJoinFee =
                                    joinFee > 0 &&
                                    reg.member_id &&
                                    (joinPayStatus === 'PENDING_PAYMENT' || joinPayStatus === 'REJECTED');
                                  const primaryTitle = reg.primary_competition?.title || reg.primary_arena_id;
                                  const extraArenas = Array.isArray(reg.arenas)
                                    ? reg.arenas.filter((a) => !a.is_primary)
                                    : [];
                                  const isJoinedVerified = joinPayStatus === 'VERIFIED';
                                  const verifiedJoinedMembers = members.filter((m) => String(m?.payment_status || '').toUpperCase() === 'VERIFIED');
                                  const confirmedJoinedSlots = (reg.status === 'VERIFIED' ? 1 : 0) + verifiedJoinedMembers.length;
                                  const joinedDetailsKey = `joined:${reg.id}`;
                                  const showJoinedDetails = isJoinedVerified || Boolean(expandedDetailsIds[joinedDetailsKey]);
                                  const joinedPassDetails = buildPassDisplayData({
                                    reg,
                                    isJoined: true,
                                    currentProfile: serverProfile || profile,
                                    userEmail: session?.user?.email || '',
                                  });

                                  return (
                                    <div key={`joined-${reg.id}`} className="p-3 p-sm-4 dashboard-reg-card">
                                      <div className="dash-card-topbar mb-2">
                                        <div className="dash-card-topbar-left">
                                          <span className="badge bg-purple-glow font-monospace">{reg.pass_code}</span>
                                          <span className="dash-role-pill">
                                            {isJoinedVerified ? 'Team Member' : 'Unverified Request'}
                                          </span>
                                        </div>
                                        <Badge
                                          bg={STATUS_BADGE[joinPayStatus] || 'secondary'}
                                          className={`dash-status-badge ${joinPayStatus === 'PENDING_PAYMENT' || joinPayStatus === 'PENDING_VERIFICATION' ? 'text-dark fw-semibold' : ''}`}
                                        >
                                          {joinPayStatus.replace(/_/g, ' ')}
                                        </Badge>
                                      </div>

                                      <div className="mb-3">
                                        <h5 className="dash-team-heading mb-1">
                                          {reg.team_name
                                            ? `Team: ${reg.team_name}`
                                            : reg.full_name ? `${reg.full_name}'s Team` : 'Joined Team'}
                                        </h5>
                                        <div className="d-flex align-items-center flex-wrap gap-2 mt-2">
                                          <span className="dash-comp-pill is-primary">
                                            <Trophy size={12} aria-hidden="true" />
                                            <span>{primaryTitle}</span>
                                          </span>
                                          {extraArenas.map((a) => (
                                            <span key={a.competition_id} className="dash-comp-pill">
                                              <span>
                                                + {a.competition?.title || a.competition_id}
                                                {a.team_size ? ` · ${a.team_size === 1 ? 'Solo' : `${a.team_size}M`}` : ''}
                                                {a.team_name && a.team_name !== reg.team_name ? ` · ${a.team_name}` : ''}
                                              </span>
                                            </span>
                                          ))}
                                        </div>
                                      </div>

                                      {(() => {
                                        const memberStayId = reg.member_accommodation_id || 'none';
                                        const memberStayDays = memberStayId === 'none' ? 1 : clampStayDays(reg.member_accommodation_days);
                                        const memberStayFee = Number(reg.member_accommodation_fee_inr ?? 0);
                                        const memberEventFee = Number(
                                          reg.member_event_fee_inr ?? Math.max(0, joinFee - memberStayFee),
                                        );
                                        const canEditMemberStay =
                                          registrationOpen &&
                                          Boolean(reg.member_id) &&
                                          !isJoinedVerified &&
                                          joinPayStatus !== 'PENDING_VERIFICATION' &&
                                          joinPayStatus !== 'REFUND_REVIEW' &&
                                          joinPayStatus !== 'REFUNDED';
                                        const isEditingThisStay = editingMemberStayId === reg.member_id;

                                        return (
                                          <>
                                            <div className="dash-meta-grid">
                                              <div className="dash-meta-cell">
                                                <span className="dash-meta-label">Team Leader</span>
                                                <span className="dash-meta-value">{reg.full_name}</span>
                                              </div>
                                              <div className="dash-meta-cell">
                                                <span className="dash-meta-label">Team Slots</span>
                                                <span className="dash-meta-value">{confirmedJoinedSlots} / {reg.team_size} verified</span>
                                              </div>
                                              <div className="dash-meta-cell is-wide-mobile">
                                                <span className="dash-meta-label">Your Campus Stay</span>
                                                <span className="dash-meta-value">
                                                  {formatStayWithDays(memberStayId, memberStayDays, reg.member_accommodation_plan?.name)}
                                                  {memberStayFee > 0 ? ` (₹${memberStayFee})` : ''}
                                                </span>
                                              </div>
                                              <div className="dash-meta-cell">
                                                <span className="dash-meta-label">Your Total Bill</span>
                                                <span className="dash-meta-value text-purple">
                                                  ₹{joinFee}
                                                  {memberStayFee > 0 ? ` (Event ₹${memberEventFee} + Stay ₹${memberStayFee})` : ''}
                                                </span>
                                              </div>
                                            </div>

                                            {isEditingThisStay && canEditMemberStay && (
                                              <div className="mt-2">
                                                <StayPlanSelector
                                                  title="Update Your Campus Stay & Duration"
                                                  subtitle="Update your stay plan & days before paying."
                                                  accommodationId={memberStayDraft.accommodation_id}
                                                  accommodationDays={memberStayDraft.accommodation_days}
                                                  accomRates={accomRates}
                                                  eventFeeInr={memberEventFee}
                                                  eventFeeLabel="Event Join Fee"
                                                  totalLabel="Updated Total Bill"
                                                  disabled={savingMemberStay}
                                                  onChange={(nextCfg) => setMemberStayDraft(nextCfg)}
                                                />
                                                {memberStayError && (
                                                  <div role="alert" className="text-danger small mt-2">{memberStayError}</div>
                                                )}
                                                <div className="d-flex flex-wrap gap-2 mt-2">
                                                  <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="purple"
                                                    className="rounded-pill px-3"
                                                    disabled={savingMemberStay}
                                                    onClick={() => handleSaveMemberStay(reg)}
                                                  >
                                                    {savingMemberStay ? 'Saving...' : 'Save Stay Plan'}
                                                  </Button>
                                                  <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline-light"
                                                    className="rounded-pill px-3"
                                                    disabled={savingMemberStay}
                                                    onClick={() => {
                                                      setMemberStayError('');
                                                      setEditingMemberStayId('');
                                                    }}
                                                  >
                                                    Cancel
                                                  </Button>
                                                </div>
                                              </div>
                                            )}
                                          </>
                                        );
                                      })()}

                                      {/* Legacy separate Mess / Stay UTR panel (only if row has pending/rejected/submitted separate accom UTR) */}
                                      {['pending', 'rejected', 'submitted', 'verified'].includes(
                                        String(reg.member_accommodation_payment_status || reg.accommodation_payment_status || 'not_required').toLowerCase(),
                                      ) && (() => {
                                        const memberAccomStatus = String(reg.member_accommodation_payment_status || reg.accommodation_payment_status || 'not_required').toLowerCase();
                                        const memberAccomFee = Number(reg.member_accom_fee_inr ?? reg.accommodation_fee_inr ?? 0);
                                        const memberWantsMess = Boolean(reg.member_wants_mess ?? reg.wants_mess);
                                        const memberWantsStay = Boolean(reg.member_wants_stay ?? reg.wants_stay);
                                        const memberAccomUtr = reg.member_accommodation_utr_number ?? reg.accommodation_utr_number ?? '';
                                        const memberAccomRejection = reg.member_accommodation_rejection_reason ?? reg.accommodation_rejection_reason ?? '';
                                        const memberAccomMeta = getAccommodationStatusMeta(memberAccomStatus);
                                        const hasExistingTeamChoice = memberWantsMess || memberWantsStay;
                                        const parentTeamLocked =
                                          (reg.accommodation_payment_mode || 'team') === 'team' &&
                                          (reg.status === 'PENDING_VERIFICATION' || reg.status === 'VERIFIED');
                                        const canEditOwnAccom =
                                          Boolean(reg.member_id) &&
                                          memberAccomStatus !== 'submitted' &&
                                          memberAccomStatus !== 'verified' &&
                                          (!parentTeamLocked || !hasExistingTeamChoice);
                                        const showPayAccomBtn =
                                          Boolean(reg.member_id) &&
                                          memberAccomFee > 0 &&
                                          (memberAccomStatus === 'pending' || memberAccomStatus === 'rejected');
                                        const isBusyAccom = updatingAccomKey === `member:${reg.member_id}`;

                                        return (
                                          <div className="p-2 p-sm-3 rounded-3 border border-secondary border-opacity-50 mt-3">
                                            <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                                              <span className="small fw-semibold text-white">Separate Stay / Mess Payment</span>
                                              <Badge bg={memberAccomStatus === 'verified' ? 'success' : memberAccomStatus === 'rejected' ? 'danger' : memberAccomStatus === 'submitted' ? 'info' : memberAccomStatus === 'pending' ? 'warning' : 'secondary'}>
                                                {memberAccomMeta.label}
                                              </Badge>
                                            </div>
                                            <div className="d-flex flex-wrap align-items-center gap-3 small text-white-75">
                                              <Form.Check
                                                type="checkbox"
                                                id={`member-stay-${reg.member_id || reg.id}`}
                                                label={`Stay ₹${accomRates.lodging}`}
                                                disabled={!canEditOwnAccom || isBusyAccom || !registrationOpen}
                                                checked={memberWantsStay}
                                                onChange={(e) => handleUpdateAccommodationChoice({
                                                  registrationId: reg.id,
                                                  memberId: reg.member_id,
                                                  wantsMess: memberWantsMess,
                                                  wantsStay: e.target.checked,
                                                })}
                                              />
                                              <Form.Check
                                                type="checkbox"
                                                id={`member-mess-${reg.member_id || reg.id}`}
                                                label={`Mess ₹${accomRates.mess}`}
                                                disabled={!canEditOwnAccom || isBusyAccom || !registrationOpen}
                                                checked={memberWantsMess}
                                                onChange={(e) => handleUpdateAccommodationChoice({
                                                  registrationId: reg.id,
                                                  memberId: reg.member_id,
                                                  wantsMess: e.target.checked,
                                                  wantsStay: memberWantsStay,
                                                })}
                                              />
                                              {memberAccomFee > 0 && (
                                                <span className="text-purple fw-semibold">Due: ₹{memberAccomFee}</span>
                                              )}
                                            </div>
                                            {memberAccomUtr && (
                                              <div className="small text-white-50 mt-2">
                                                Mess/Stay UTR: <code className="text-white">{memberAccomUtr}</code> • {memberAccomMeta.label}
                                                {reg.member_accommodation_screenshot_url && (
                                                  <>
                                                    {' • '}
                                                    <a
                                                      href={reg.member_accommodation_screenshot_url}
                                                      target="_blank"
                                                      rel="noopener noreferrer"
                                                      className="text-info text-decoration-underline"
                                                    >
                                                      View Screenshot
                                                    </a>
                                                  </>
                                                )}
                                                {memberAccomRejection && (
                                                  <div className="text-danger mt-1">Rejection Reason: {memberAccomRejection}</div>
                                                )}
                                              </div>
                                            )}
                                            {showPayAccomBtn && (
                                              <div className="mt-2">
                                                <Button
                                                  size="sm"
                                                  variant="outline-info"
                                                  className="rounded-pill px-3"
                                                  disabled={!registrationOpen}
                                                  onClick={() => {
                                                    setUtrError('');
                                                    setUtrInput('');
                                                    setUtrScreenshot(null);
                                                    setActiveReg({
                                                      id: reg.id,
                                                      member_id: reg.member_id,
                                                      pass_code: reg.pass_code,
                                                      team_name: reg.team_name,
                                                      primary_competition: reg.primary_competition,
                                                      primary_arena_id: reg.primary_arena_id,
                                                      accommodation_id: deriveAccommodationId(memberWantsMess, memberWantsStay),
                                                      accommodation_days: clampStayDays(reg.member_accommodation_days),
                                                      accommodation_fee_snapshot_inr: memberAccomFee,
                                                      accommodation_screenshot_url: reg.member_accommodation_screenshot_url || null,
                                                      computed_total_inr: memberAccomFee,
                                                      is_accommodation_payment: true,
                                                      target_type: 'member',
                                                      target_id: reg.member_id,
                                                    });
                                                  }}
                                                >
                                                  {memberAccomStatus === 'rejected'
                                                    ? `Retry Mess/Stay UTR (₹${memberAccomFee})`
                                                    : `Pay Mess/Stay UTR (₹${memberAccomFee})`}
                                                </Button>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })()}

                                      {reg.member_utr_number && (
                                        <div className="small text-white-50 border-top border-secondary pt-2 mt-3">
                                          Your UTR: <code className="text-white">{reg.member_utr_number}</code> • {joinPayStatus.replace(/_/g, ' ')}
                                          {reg.member_screenshot_url && (
                                            <>
                                              {' • '}
                                              <a
                                                href={reg.member_screenshot_url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-info text-decoration-underline"
                                              >
                                                View Screenshot
                                              </a>
                                            </>
                                          )}
                                          {(joinPayStatus === 'REFUND_REVIEW' || joinPayStatus === 'REFUNDED') && (
                                            <div className="alert alert-warning py-2 px-3 small mt-2 mb-0">
                                              {joinPayStatus === 'REFUNDED'
                                                ? reg.member_rejection_reason ||
                                                'Refund review closed — no team seat was assigned and this refunded UTR cannot be reused.'
                                                : reg.member_rejection_reason ||
                                                'This team filled before your retry was verified. Your UTR is recorded for admin refund review; no team seat was assigned.'}
                                            </div>
                                          )}
                                          {joinPayStatus !== 'REFUND_REVIEW' && joinPayStatus !== 'REFUNDED' && reg.member_rejection_reason && (
                                            <div className="text-danger mt-1">
                                              Rejection Reason: {reg.member_rejection_reason}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                      {showJoinedDetails && <RegistrationDetailsPanel details={joinedPassDetails} />}

                                      {isJoinedVerified && (
                                        <div className="alert alert-success py-2 px-3 small mt-3 mb-0 d-flex justify-content-between align-items-center flex-wrap gap-2">
                                          <span>{`Official Entry Pass Confirmed — Present Pass Code ${reg.pass_code} & College ID at Main Gate.`}</span>
                                          <Button
                                            size="sm"
                                            variant="outline-success"
                                            className="d-inline-flex align-items-center gap-1 fw-semibold"
                                            onClick={() => setPrintingPassData(joinedPassDetails)}
                                          >
                                            <Printer size={14} aria-hidden="true" />
                                            <span>Print Pass</span>
                                          </Button>
                                        </div>
                                      )}

                                      {(canPayJoinFee || !isJoinedVerified) && (() => {
                                        const showMemberStayEditBtn =
                                          registrationOpen &&
                                          Boolean(reg.member_id) &&
                                          !isJoinedVerified &&
                                          joinPayStatus !== 'PENDING_VERIFICATION' &&
                                          joinPayStatus !== 'REFUND_REVIEW' &&
                                          joinPayStatus !== 'REFUNDED' &&
                                          editingMemberStayId !== reg.member_id;
                                        return (
                                          <div className="mt-3 pt-2 border-top border-secondary dash-card-actions">
                                            {!isJoinedVerified && (
                                              <Button
                                                size="sm"
                                                variant="outline-light"
                                                className="rounded-pill px-3"
                                                onClick={() => toggleDetailsFor(joinedDetailsKey)}
                                              >
                                                {showJoinedDetails ? 'Hide Details' : 'View Filled Details'}
                                              </Button>
                                            )}
                                            {canPayJoinFee && (
                                              <Button
                                                size="sm"
                                                variant="purple"
                                                className="rounded-pill px-3 dash-action-primary"
                                                disabled={!registrationOpen}
                                                onClick={() => {
                                                  const memberStayFee = Number(reg.member_accommodation_fee_inr ?? 0);
                                                  const memberEventFee = Number(
                                                    reg.member_event_fee_inr ?? Math.max(0, joinFee - memberStayFee),
                                                  );
                                                  setUtrError('');
                                                  setUtrInput('');
                                                  setUtrScreenshot(null);
                                                  setActiveReg({
                                                    id: reg.id,
                                                    member_id: reg.member_id,
                                                    pass_code: reg.pass_code,
                                                    team_name: reg.team_name,
                                                    primary_competition: reg.primary_competition,
                                                    primary_arena_id: reg.primary_arena_id,
                                                    accommodation_id: reg.member_accommodation_id || 'none',
                                                    accommodation_days: clampStayDays(reg.member_accommodation_days),
                                                    accommodation_fee_snapshot_inr: memberStayFee,
                                                    event_fee_inr: memberEventFee,
                                                    computed_total_inr: joinFee,
                                                    is_member_payment: true,
                                                  });
                                                }}
                                              >
                                                {joinPayStatus === 'REJECTED' ? 'Retry Join UTR Submission' : 'Pay Join Fee / Submit UTR'}
                                              </Button>
                                            )}
                                            {showMemberStayEditBtn && (
                                              <Button
                                                size="sm"
                                                variant="outline-light"
                                                className="rounded-pill px-3"
                                                onClick={() => {
                                                  setMemberStayError('');
                                                  const stayId = reg.member_accommodation_id || 'none';
                                                  setMemberStayDraft({
                                                    accommodation_id: stayId,
                                                    accommodation_days: stayId === 'none' ? 1 : clampStayDays(reg.member_accommodation_days),
                                                  });
                                                  setEditingMemberStayId(reg.member_id);
                                                }}
                                              >
                                                Update Stay / Days
                                              </Button>
                                            )}
                                            {joinFee > 0 &&
                                              reg.member_id &&
                                              !['VERIFIED', 'REFUND_REVIEW', 'REFUNDED'].includes(joinPayStatus) &&
                                              !(joinPayStatus === 'PENDING_VERIFICATION' && reg.member_screenshot_url) && (
                                                <Button
                                                  size="sm"
                                                  variant="outline-light"
                                                  className={`rounded-pill px-3${showMemberStayEditBtn ? ' dash-action-wide-mobile' : ''}`}
                                                  disabled={!registrationOpen}
                                                  onClick={() => {
                                                    setStandaloneScreenshot(null);
                                                    setScreenshotErrMsg('');
                                                    setScreenshotStatusMsg('');
                                                    setProofModalTarget({
                                                      targetType: 'member',
                                                      targetId: reg.member_id,
                                                      passCode: reg.pass_code,
                                                      amountInr: joinFee,
                                                      existingUrl: reg.member_screenshot_url || null,
                                                    });
                                                  }}
                                                >
                                                  {reg.member_screenshot_url ? 'Update Screenshot' : 'Upload Screenshot'}
                                                </Button>
                                              )}
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </>
                        )}
                      </Card>
                    )}
                  </Col>
                </Row>
              </AnimatedSidebarInset>
            </AnimatedSidebarProvider>
          )}
        </Container>
      </ThemedGravityStars>

      {/* Inline UTR Payment / Retry Modal */}
      <Modal
        show={Boolean(session) && !authLoading && isProfileActive && !profileLoadError && Boolean(activeReg)}
        onHide={() => {
          if (submittingUtr || utrCompressing) return;
          setActiveReg(null);
          setUtrScreenshot(null);
        }}
        backdrop={submittingUtr || utrCompressing ? 'static' : true}
        keyboard={!submittingUtr && !utrCompressing}
        centered
        scrollable
        className="technoriti-payment-modal"
      >
        <Modal.Header closeButton={!submittingUtr && !utrCompressing} closeVariant={isLight ? undefined : 'white'}>
          <Modal.Title className="text-white fs-5 fw-bold">
            Submit Payment UTR • {activeReg?.pass_code}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-3 p-sm-4 text-white">
          {activeReg?.justJoined && (
            <div role="status" className="alert alert-success small mb-3">
              Joined team <strong>{activeReg?.team_name || activeReg?.pass_code}</strong>! Complete the ₹{activeReg?.computed_total_inr ?? 0} transfer using the bank details below and submit your 12-digit UTR to confirm your pass.
            </div>
          )}
          {utrError && <div role="alert" className="alert alert-danger small mb-3">{utrError}</div>}
          {!paymentDetails.configured && (
            <div role="alert" className="alert alert-warning text-dark small mb-3">
              Official institutional bank account details are not configured by the admin yet. Please wait before transferring funds.
            </div>
          )}

          {/* Prominent Payable Amount Highlight */}
          <div className="payment-amount-banner mb-3">
            <div className="min-w-0">
              <div className="text-white-75 small fw-semibold">
                {activeReg?.is_accommodation_payment
                  ? 'Stay / Mess Fee'
                  : activeReg?.is_member_payment
                    ? 'Join Pass Fee'
                    : 'Payable Amount'}
              </div>
              <div className="small text-white-50 text-truncate">
                {activeReg?.team_name
                  ? `Team ${activeReg.team_name}`
                  : activeReg?.primary_competition?.title || activeReg?.primary_arena_id || activeReg?.pass_code}
              </div>
            </div>
            <div className="text-end flex-shrink-0">
              <div className="amount-figure">₹{activeReg?.computed_total_inr ?? 0}</div>
            </div>
          </div>

          {/* Order & Official Bank Account Details */}
          <div className="order-summary-box p-3 rounded-3 mb-3">
            <div className="summary-row d-flex justify-content-between small py-1">
              <span className="text-white-75">Pass Code</span>
              <code className="text-purple fw-bold">{activeReg?.pass_code}</code>
            </div>
            {(activeReg?.accommodation_id || activeReg?.is_member_payment) && (
              <div className="summary-row d-flex justify-content-between small py-1">
                <span className="text-white-75">Your Stay Plan</span>
                <span className="text-white text-end">
                  {formatStayWithDays(activeReg.accommodation_id || 'none', activeReg.accommodation_days || 1)}
                  {Number(activeReg.accommodation_fee_snapshot_inr ?? 0) > 0
                    ? ` (₹${activeReg.accommodation_fee_snapshot_inr})`
                    : ''}
                </span>
              </div>
            )}
            {activeReg?.is_accommodation_payment ? null : activeReg?.is_member_payment ? (
              <div className="summary-row d-flex justify-content-between small py-1">
                <span className="text-white-75">Event Join Fee</span>
                <span className="text-white">
                  ₹{Number(
                    activeReg.event_fee_inr ??
                    Math.max(0, Number(activeReg.computed_total_inr ?? 0) - Number(activeReg.accommodation_fee_snapshot_inr ?? 0)),
                  )}
                </span>
              </div>
            ) : (activeReg?.computed_total_inr != null || activeReg?.team_entry_fee_snapshot_inr != null || activeReg?.primary_fee_snapshot_inr != null || activeReg?.additional_fee_snapshot_inr != null) && (
              <div className="summary-row d-flex justify-content-between small py-1">
                <span className="text-white-75">Pass / Entry Fee</span>
                <span className="text-white">
                  ₹{(() => {
                    const teamEntry = Number(activeReg.team_entry_fee_snapshot_inr ?? 0);
                    const primaryPlusExtra =
                      Number(activeReg.primary_fee_snapshot_inr ?? 0) +
                      Number(activeReg.additional_fee_snapshot_inr ?? 0);
                    const snapshotFee =
                      teamEntry > 0
                        ? teamEntry + Number(activeReg.additional_fee_snapshot_inr ?? 0)
                        : primaryPlusExtra;
                    const derivedFee = Math.max(
                      0,
                      Number(activeReg.computed_total_inr ?? 0) -
                      Number(activeReg.accommodation_fee_snapshot_inr ?? 0),
                    );
                    return snapshotFee > 0 ? snapshotFee : derivedFee;
                  })()}
                </span>
              </div>
            )}

            {paymentDetails.configured ? (
              <div className="pt-2 mt-2 border-top border-secondary">
                <div className="small fw-semibold text-purple mb-1">
                  Official Bank Account Details
                </div>
                <div className="bank-detail-row">
                  <div className="bank-detail-info">
                    <div className="bank-detail-label text-white-75">Bank Name</div>
                    <div className="bank-detail-value text-white fw-semibold">{paymentDetails.bank_name}</div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline-light"
                    onClick={() => handleCopyBankField(paymentDetails.bank_name, 'bank_name')}
                    className="bank-copy-btn"
                  >
                    {copiedBankField === 'bank_name' ? '✓ Copied' : 'Copy'}
                  </Button>
                </div>
                <div className="bank-detail-row">
                  <div className="bank-detail-info">
                    <div className="bank-detail-label text-white-75">Account Number</div>
                    <code className="bank-detail-value text-purple fw-bold d-block">{paymentDetails.account_number}</code>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline-light"
                    onClick={() => handleCopyBankField(paymentDetails.account_number, 'account_number')}
                    className="bank-copy-btn"
                  >
                    {copiedBankField === 'account_number' ? '✓ Copied' : 'Copy'}
                  </Button>
                </div>
                <div className="bank-detail-row">
                  <div className="bank-detail-info">
                    <div className="bank-detail-label text-white-75">IFSC Code</div>
                    <code className="bank-detail-value text-purple fw-bold d-block">{paymentDetails.ifsc_code}</code>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline-light"
                    onClick={() => handleCopyBankField(paymentDetails.ifsc_code, 'ifsc_code')}
                    className="bank-copy-btn"
                  >
                    {copiedBankField === 'ifsc_code' ? '✓ Copied' : 'Copy'}
                  </Button>
                </div>
                <div className="text-white-50 mt-2" style={{ fontSize: '0.74rem' }}>
                  Pay via NEFT / IMPS / RTGS / UPI-to-Account, then enter your 12-digit UTR below.
                </div>
              </div>
            ) : (
              <div className="summary-row d-flex justify-content-between align-items-center small pt-2 border-top border-secondary mt-1 gap-2 flex-wrap">
                <span className="text-white-75">Bank Details</span>
                <strong className="text-warning">Pending Admin Configuration</strong>
              </div>
            )}
          </div>

          <Form onSubmit={handleSubmitUtr}>
            <Form.Group controlId="dash-utr-number" className="mb-3">
              <div className="d-flex justify-content-between align-items-center gap-2 mb-1">
                <Form.Label className="small text-white fw-semibold mb-0">
                  12-Digit UTR *
                </Form.Label>
                <span className={`utr-digit-badge ${utrInput.length === 12 ? 'is-complete' : ''}`}>
                  {utrInput.length} / 12
                </span>
              </div>
              <Form.Control
                type="text"
                className="dark-input"
                inputMode="numeric"
                enterKeyHint="done"
                value={utrInput}
                onChange={(e) => setUtrInput(e.target.value.replace(/\D/g, '').slice(0, 12))}
                maxLength={12}
                pattern="\d{12}"
                required
                placeholder="e.g. 432109876543 (12 digits)"
              />
            </Form.Group>

            <div className="mb-3">
              <PaymentScreenshotField
                id="dash-payment-screenshot"
                compact
                value={utrScreenshot}
                onChange={setUtrScreenshot}
                onCompressingChange={setUtrCompressing}
                existingUrl={
                  activeReg?.is_accommodation_payment
                    ? (activeReg?.accommodation_screenshot_url || null)
                    : activeReg?.is_member_payment
                      ? activeReg?.member_screenshot_url
                      : sortPaymentsNewestFirst(activeReg?.payments)[0]?.screenshot_url || activeReg?.pending_screenshot_url || null
                }
                disabled={submittingUtr}
              />
            </div>

            <Button
              type="submit"
              variant="purple"
              className="w-100 rounded-pill"
              aria-label={
                utrCompressing
                  ? 'Compressing Screenshot'
                  : submittingUtr
                    ? 'Submitting UTR'
                    : 'Submit UTR for Verification'
              }
              disabled={submittingUtr || utrCompressing || !paymentDetails.configured}
            >
              {utrCompressing ? 'Compressing Screenshot...' : submittingUtr ? 'Submitting...' : 'Submit UTR'}
            </Button>
          </Form>
        </Modal.Body>
      </Modal>

      {/* Late / Standalone Payment Screenshot Upload Modal */}
      <Modal
        show={Boolean(proofModalTarget)}
        onHide={() => {
          if (!uploadingScreenshot && !standaloneCompressing) {
            setProofModalTarget(null);
            setStandaloneScreenshot(null);
            setScreenshotErrMsg('');
          }
        }}
        backdrop={uploadingScreenshot || standaloneCompressing ? 'static' : true}
        keyboard={!uploadingScreenshot && !standaloneCompressing}
        centered
        className="technoriti-payment-modal"
      >
        <Modal.Header closeButton={!uploadingScreenshot && !standaloneCompressing} closeVariant={isLight ? undefined : 'white'}>
          <Modal.Title className="text-white fs-5 fw-bold">
            Payment Screenshot • {proofModalTarget?.passCode}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-3 p-sm-4 text-white">
          <div className="payment-amount-banner mb-3">
            <div>
              <div className="text-white-75 small fw-semibold">Upload / Replace Proof</div>
              <div className="small text-white-50">Pass <code className="text-purple">{proofModalTarget?.passCode}</code></div>
            </div>
            <div className="text-end">
              <div className="amount-figure">₹{proofModalTarget?.amountInr ?? 0}</div>
            </div>
          </div>

          {screenshotErrMsg && (
            <div role="alert" className="alert alert-danger small mb-3">{screenshotErrMsg}</div>
          )}

          <PaymentScreenshotField
            id="modal-standalone-screenshot"
            value={standaloneScreenshot}
            onChange={setStandaloneScreenshot}
            onCompressingChange={setStandaloneCompressing}
            existingUrl={proofModalTarget?.existingUrl || null}
            savingStandalone={uploadingScreenshot}
            onSaveStandalone={(compressed) =>
              handleSaveStandaloneScreenshot({
                targetType: proofModalTarget?.targetType,
                targetId: proofModalTarget?.targetId,
                compressed,
              })
            }
          />
        </Modal.Body>
      </Modal>

      <EntryPassPrintModal
        passData={printingPassData}
        onClose={() => setPrintingPassData(null)}
      />

      {/* Confirm Remove Unverified Team Member Modal */}
      <Modal
        show={Boolean(removeMemberTarget)}
        onHide={() => {
          if (!removingMemberId) {
            setRemoveMemberTarget(null);
            setRemoveMemberError('');
          }
        }}
        backdrop={removingMemberId ? 'static' : true}
        keyboard={!removingMemberId}
        centered
        className="technoriti-payment-modal"
      >
        <Modal.Header closeButton={!removingMemberId} closeVariant={isLight ? undefined : 'white'}>
          <Modal.Title className="text-white fs-5 fw-bold">
            Remove Unverified Member
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-3 p-sm-4 text-white">
          {removeMemberError && (
            <div role="alert" className="alert alert-danger small mb-3">
              {removeMemberError}
            </div>
          )}
          <p className="small text-white-75 mb-3">
            Remove <strong>{removeMemberTarget?.member?.full_name || 'this teammate'}</strong>
            {removeMemberTarget?.member?.roll_number
              ? ` (${removeMemberTarget.member.roll_number})`
              : ''}{' '}
            from{' '}
            <strong>
              {removeMemberTarget?.reg?.team_name
                ? `Team ${removeMemberTarget.reg.team_name}`
                : removeMemberTarget?.reg?.pass_code}
            </strong>
            ?
          </p>
          <div className="order-summary-box p-3 rounded-3 mb-3 small">
            <div className="summary-row d-flex justify-content-between py-1">
              <span className="text-white-75">Current Status</span>
              <strong className="text-warning">
                {(removeMemberTarget?.member?.payment_status || 'PENDING_PAYMENT').replace(/_/g, ' ')}
              </strong>
            </div>
            <div className="text-white-50 mt-2" style={{ fontSize: '0.76rem' }}>
              Removing an unverified teammate frees up 1 slot so someone else can join with your pass code. Once a member&apos;s payment is VERIFIED, the team leader can no longer remove them.
            </div>
          </div>
          <div className="d-flex justify-content-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline-light"
              className="rounded-pill px-3"
              disabled={Boolean(removingMemberId)}
              onClick={() => {
                setRemoveMemberTarget(null);
                setRemoveMemberError('');
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="danger"
              className="rounded-pill px-3"
              disabled={Boolean(removingMemberId)}
              onClick={handleConfirmRemoveMember}
            >
              {removingMemberId ? 'Removing...' : 'Confirm Remove'}
            </Button>
          </div>
        </Modal.Body>
      </Modal>
    </div>
  );
};

export default Dashboard;
