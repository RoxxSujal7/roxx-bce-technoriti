import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  Pin,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import App1 from '../components/ui/app-1';
import { formatAccommodationChoiceLabel, getAccommodationStatusMeta } from '../lib/accommodation';
import UserInfo from '../components/UserInfo';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '../components/ui/sheet';
import { Skeleton } from '../components/ui/skeleton';
import {
  buildAdminUserProfile,
  getCompetitionOverview,
  getDashboardStats,
  getFinancialMetrics,
  getRecentAdminActivity,
  getRegistrationTrends,
} from '../components/ui/app-1-utils/app-1-data';
import { useAuth } from '../context/AuthContext';
import { callEdgeFunction, getWebsiteDocumentUrl, supabase } from '../lib/supabaseClient';
import { competitionsList, EVENT_CATEGORIES } from '../content/events';
import { clampStayDays, formatStayWithDays } from '../lib/competitionSelection';

const ALLOWED_STAFF_ROLES = new Set(['super_admin', 'admin', 'coordinator']);
const TABLE_WRAPPER_CLASS = 'overflow-x-auto rounded-lg border border-border bg-card';
const TABLE_CLASS = 'w-full caption-bottom text-left text-sm text-foreground border-collapse';
const THEAD_CLASS = 'border-b border-border bg-muted/60 text-xs font-semibold uppercase tracking-wider text-muted-foreground';
const TBODY_CLASS = 'divide-y divide-border';
const ROW_HOVER_CLASS = 'transition-colors hover:bg-accent/50';
const TH_CLASS = 'px-4 py-3 font-medium whitespace-nowrap';
const TD_CLASS = 'px-4 py-3 align-middle';

function sortPaymentsNewestFirst(payments) {
  if (!Array.isArray(payments)) return [];
  return [...payments].sort(
    (a, b) => new Date(b?.submitted_at || 0).getTime() - new Date(a?.submitted_at || 0).getTime(),
  );
}

function getStatusBadgeVariant(status) {
  switch (status) {
    case 'VERIFIED':
      return 'success';
    case 'PENDING_VERIFICATION':
      return 'info';
    case 'REJECTED':
    case 'REFUND_REVIEW':
      return 'danger';
    case 'REFUNDED':
      return 'secondary';
    case 'PENDING_PAYMENT':
      return 'warning';
    default:
      return 'secondary';
  }
}

function useTransientMessage(autoHideMs = 4500) {
  const [msg, setMsg] = useState('');
  const [nonce, setNonce] = useState(0);

  const showMsg = useCallback((nextValue) => {
    const val = typeof nextValue === 'function' ? nextValue('') : nextValue;
    setMsg(val);
    if (val) {
      setNonce((n) => n + 1);
    }
  }, []);

  useEffect(() => {
    if (!msg || !autoHideMs) return undefined;
    const timer = window.setTimeout(() => {
      setMsg('');
    }, autoHideMs);
    return () => window.clearTimeout(timer);
  }, [msg, nonce, autoHideMs]);

  return [msg, showMsg, nonce];
}

function AdminNotice({ variant = 'info', children, roleAttr, onDismiss, autoFadeMs = 0, nonce = 0 }) {
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    setFadingOut(false);
    if (!autoFadeMs || autoFadeMs <= 300) return undefined;
    const fadeTimer = window.setTimeout(() => setFadingOut(true), autoFadeMs - 280);
    return () => window.clearTimeout(fadeTimer);
  }, [children, autoFadeMs, nonce]);

  const styles =
    variant === 'error'
      ? 'border-[hsl(var(--status-danger-border))] bg-[hsl(var(--status-danger-bg))] text-[hsl(var(--status-danger-fg))]'
      : variant === 'success'
        ? 'border-[hsl(var(--status-success-border))] bg-[hsl(var(--status-success-bg))] text-[hsl(var(--status-success-fg))]'
        : variant === 'warning'
          ? 'border-[hsl(var(--status-warning-border))] bg-[hsl(var(--status-warning-bg))] text-[hsl(var(--status-warning-fg))]'
          : 'border-[hsl(var(--status-info-border))] bg-[hsl(var(--status-info-bg))] text-[hsl(var(--status-info-fg))]';
  const Icon = variant === 'error' ? AlertCircle : variant === 'success' ? CheckCircle2 : ShieldAlert;

  return (
    <div
      role={roleAttr || (variant === 'error' ? 'alert' : 'status')}
      className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm transition-all duration-300 ${
        fadingOut ? 'opacity-0 -translate-y-1 pointer-events-none' : 'opacity-100 translate-y-0'
      } ${styles}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="ml-1 rounded p-0.5 opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-current"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function TableLoadingSkeleton({ rows = 4 }) {
  return (
    <div className="space-y-3" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, idx) => (
        <Skeleton key={idx} className="h-11 w-full rounded-md" />
      ))}
    </div>
  );
}

function SettingToggleRow({
  id,
  label,
  description,
  checked,
  onToggle,
  busy = false,
  disabled = false,
  onLabel = 'ON',
  offLabel = 'OFF',
  badgeText,
  badgeVariant,
  lockedNote,
  extraControl = null,
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor={id} className="cursor-pointer text-sm font-medium text-foreground">
            {label}
          </Label>
          {badgeText && (
            <Badge variant={badgeVariant || (checked ? 'success' : 'secondary')} className="text-[10px]">
              {badgeText}
            </Badge>
          )}
          {lockedNote && (
            <Badge variant="outline" className="text-[10px] text-muted-foreground">
              {lockedNote}
            </Badge>
          )}
        </div>
        {description && (
          <p className="m-0 text-xs text-muted-foreground leading-relaxed">{description}</p>
        )}
      </div>

      <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-center">
        {extraControl}
        <span
          className={`text-xs font-semibold tabular-nums ${
            checked ? 'text-[hsl(var(--status-success-fg))]' : 'text-muted-foreground'
          }`}
        >
          {busy ? 'Saving...' : checked ? onLabel : offLabel}
        </span>
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={Boolean(checked)}
          aria-label={label}
          disabled={disabled || busy}
          onClick={onToggle}
          className="admin-switch"
        >
          <span aria-hidden="true" className="admin-switch-thumb" />
        </button>
      </div>
    </div>
  );
}

function AdminPortalGateCard({ title, subtitle, badgeText = 'Staff Desk', children }) {
  return (
    <div className="technoriti-admin-shell flex min-h-screen items-center justify-center bg-background p-4 sm:p-6 text-foreground">
      <Card className="w-full max-w-lg border-border bg-card shadow-lg">
        <CardHeader className="space-y-2 text-center">
          <div className="mx-auto">
            <Badge variant="outline" className="uppercase tracking-wider text-[11px]">
              {badgeText}
            </Badge>
          </div>
          <h1 className="m-0 text-xl sm:text-2xl font-bold tracking-tight text-foreground">{title}</h1>
          <CardDescription>{subtitle}</CardDescription>
        </CardHeader>
        <CardContent className="text-center text-sm text-muted-foreground">
          {children}
        </CardContent>
      </Card>
    </div>
  );
}

const Admin = () => {
  const navigate = useNavigate();
  const {
    configured,
    loading: authLoading,
    session,
    profile,
    profileLoadError = false,
    mfaLoadError = false,
    aal,
    mfaFactors = [],
    needsMfaChallenge = false,
    registrationOpen: ctxRegistrationOpen,
    signupOpen: ctxSignupOpen,
    signinOpen: ctxSigninOpen,
    prizesVisible: ctxPrizesVisible,
    refreshRegistrationStatus,
    refreshMfaStatus,
    signOut,
  } = useAuth();
  const role = profile?.role;
  const isActiveStaff = Boolean(profile?.is_active && ALLOWED_STAFF_ROLES.has(role));
  const userId = session?.user?.id || '';

  const [activeSection, setActiveSection] = useState('overview');
  const [settingsCategory, setSettingsCategory] = useState('all');
  const [adminLightTheme, setAdminLightTheme] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('technoriti_admin_theme') === 'light';
    } catch {
      return false;
    }
  });

  // Coordinator view state
  const [coordData, setCoordData] = useState({
    assigned_competitions: [],
    registrations: [],
    pagination: { page: 1, total_pages: 1, total: 0 },
  });
  const [coordAnalytics, setCoordAnalytics] = useState(null);
  const [coordCompFilter, setCoordCompFilter] = useState('');
  const [coordPage, setCoordPage] = useState(1);

  // Admin registrations state
  const [adminRegs, setAdminRegs] = useState([]);
  const [memberPayments, setMemberPayments] = useState([]);
  const [leaderAccomPayments, setLeaderAccomPayments] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, total_pages: 1 });
  const [summary, setSummary] = useState({});
  const [adminAnalytics, setAdminAnalytics] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [recentAuditLogs, setRecentAuditLogs] = useState([]);
  const [auditPage, setAuditPage] = useState(1);
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [auditPagination, setAuditPagination] = useState({ page: 1, limit: 30, total: 0, total_pages: 1 });
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({ status: '', competition_id: '', q: '', page: 1 });
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Dedicated Pending Verification queue state (status=PENDING_VERIFICATION with pagination)
  const [pendingRegs, setPendingRegs] = useState([]);
  const [pendingMemberPayments, setPendingMemberPayments] = useState([]);
  const [pendingLeaderAccomPayments, setPendingLeaderAccomPayments] = useState([]);
  const [pendingPagination, setPendingPagination] = useState({ page: 1, limit: 20, total: 0, total_pages: 1 });
  const [pendingFilters, setPendingFilters] = useState({ competition_id: '', q: '', page: 1 });
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingError, setPendingError] = useState('');
  const pendingSeqRef = useRef(0);

  // Admin Users Directory state
  const [adminUsers, setAdminUsers] = useState([]);
  const [usersPagination, setUsersPagination] = useState({ page: 1, limit: 25, total: 0, total_pages: 1 });
  const [usersSummary, setUsersSummary] = useState({});
  const [usersFilters, setUsersFilters] = useState({ q: '', role: '', page: 1 });
  const [debouncedUserSearch, setDebouncedUserSearch] = useState('');
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState('');

  // Detail & Payment verification drawer
  const [selectedReg, setSelectedReg] = useState(null);
  const [selectedMemberPay, setSelectedMemberPay] = useState(null);
  const [selectedAccomPay, setSelectedAccomPay] = useState(null);
  const [confirmedAmount, setConfirmedAmount] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState('');

  // Super Admin management state
  const [staffData, setStaffData] = useState({ staff: [], assignments: [] });
  const [roleForm, setRoleForm] = useState({ email: '', role: 'admin' });
  const [assignForm, setAssignForm] = useState({
    coordinator_id: '',
    competition_id: competitionsList[0]?.id || 'hackathon',
  });
  const [staffMsg, setStaffMsg, staffMsgNonce] = useTransientMessage();
  const [staffError, setStaffError] = useState('');

  // Catalog tariffs & bank settings state
  const [catalog, setCatalog] = useState({
    competitions: [],
    accommodation_plans: [],
    pricing_settings: {
      first_team_fee_inr: 250,
      repeat_team_fee_inr: 100,
      registration_open: true,
      signup_open: true,
      signin_open: true,
      prizes_visible: false,
      registration_closes_at: null,
    },
    payment_settings: null,
  });
  const [pricingForm, setPricingForm] = useState({
    first_team_fee_inr: '250',
    repeat_team_fee_inr: '100',
  });
  const [bankForm, setBankForm] = useState({
    bank_name: '',
    account_number: '',
    ifsc_code: '',
  });
  const [bankMsg, setBankMsg, bankMsgNonce] = useTransientMessage();
  const [bankError, setBankError] = useState('');
  const [regGateMsg, setRegGateMsg, regGateMsgNonce] = useTransientMessage();
  const [regGateError, setRegGateError] = useState('');
  const [closingAtInput, setClosingAtInput] = useState('');
  const closingAtDirtyRef = useRef(false);
  const catalogReqSeqRef = useRef(0);
  const [tariffMsg, setTariffMsg, tariffMsgNonce] = useTransientMessage();
  const [tariffError, setTariffError] = useState('');
  const [editingComp, setEditingComp] = useState(null);
  const [compSearch, setCompSearch] = useState('');
  const [editingAccom, setEditingAccom] = useState(null);
  const [catalogSaveError, setCatalogSaveError] = useState('');

  // Official Notices & Downloads Manager state
  const [documents, setDocuments] = useState([]);
  const [docForm, setDocForm] = useState({
    title: '',
    category: 'Notice',
    description: '',
    is_pinned: false,
  });
  const [docFile, setDocFile] = useState(null);
  const [uploadedDocMeta, setUploadedDocMeta] = useState(null);
  const [docFileKey, setDocFileKey] = useState(0);
  const [docMsg, setDocMsg, docMsgNonce] = useTransientMessage();
  const [docError, setDocError] = useState('');

  // MFA Enrollment & Challenge state
  const [selectedMfaFactorId, setSelectedMfaFactorId] = useState('');
  const [mfaGateCode, setMfaGateCode] = useState('');
  const [mfaGateError, setMfaGateError] = useState('');
  const [mfaGateBusy, setMfaGateBusy] = useState(false);

  const [mfaEnrollData, setMfaEnrollData] = useState(null);
  const [mfaEnrollQr, setMfaEnrollQr] = useState('');
  const [mfaEnrollCode, setMfaEnrollCode] = useState('');
  const [mfaMsg, setMfaMsg, mfaMsgNonce] = useTransientMessage();
  const [mfaErr, setMfaErr] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  // Shared concurrency & lifecycle guards
  const [busyKeys, setBusyKeys] = useState(() => new Set());
  const isBusy = useCallback((key) => busyKeys.has(key), [busyKeys]);
  const startBusy = useCallback((key) => {
    setBusyKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);
  const stopBusy = useCallback((key) => {
    setBusyKeys((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }, []);
  const mountedRef = useRef(true);
  const adminSeqRef = useRef(0);
  const coordSeqRef = useRef(0);
  const usersSeqRef = useRef(0);
  const csvTimersRef = useRef(new Set());

  useEffect(() => {
    mountedRef.current = true;
    const timers = csvTimersRef.current;
    return () => {
      mountedRef.current = false;
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (!authLoading && configured && !userId) {
      navigate('/admin-login', { replace: true });
    }
  }, [authLoading, configured, userId, navigate]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    const timer = setTimeout(() => {
      setFilters((f) => (f.q === trimmed ? f : { ...f, q: trimmed, page: 1 }));
      setPendingFilters((f) => (f.q === trimmed ? f : { ...f, q: trimmed, page: 1 }));
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const trimmed = usersFilters.q.trim();
    const timer = setTimeout(() => {
      setDebouncedUserSearch((prev) => (prev === trimmed ? prev : trimmed));
    }, 300);
    return () => clearTimeout(timer);
  }, [usersFilters.q]);

  useEffect(() => {
    if (Array.isArray(mfaFactors) && mfaFactors.length > 0) {
      setSelectedMfaFactorId((prev) =>
        mfaFactors.some((f) => f.id === prev) ? prev : mfaFactors[0].id,
      );
    } else {
      setSelectedMfaFactorId('');
    }
  }, [mfaFactors]);

  const resolveLeaderAccomFallback = useCallback(async (res, statusFilter, isCurrentSeq) => {
    if (Array.isArray(res?.leader_accommodation_payments)) {
      return res.leader_accommodation_payments;
    }
    if (!statusFilter) {
      return [];
    }
    const collected = [];
    let pageNum = 1;
    let totalPages = 1;
    do {
      const fallbackRes = await callEdgeFunction('get-admin-registrations', {
        method: 'GET',
        query: { page: pageNum, limit: 50, status: '' },
      });
      if (!mountedRef.current || !isCurrentSeq()) return null;
      const pageRows = Array.isArray(fallbackRes?.registrations) ? fallbackRes.registrations : [];
      collected.push(...pageRows);
      const rawTotal = Number(fallbackRes?.pagination?.total_pages);
      totalPages = Number.isFinite(rawTotal) && rawTotal >= 1 ? Math.min(100, Math.floor(rawTotal)) : 1;
      pageNum += 1;
    } while (pageNum <= totalPages);
    return collected;
  }, []);

  const loadAdminRegs = useCallback(async () => {
    if (!configured || !userId || !isActiveStaff || needsMfaChallenge || !['admin', 'super_admin'].includes(role)) {
      return;
    }
    const seq = ++adminSeqRef.current;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await callEdgeFunction('get-admin-registrations', {
        method: 'GET',
        query: {
          page: filters.page,
          limit: 20,
          status: filters.status,
          competition_id: filters.competition_id,
          q: filters.q,
          audit_page: auditPage,
          audit_action: auditActionFilter,
        },
      });
      if (!mountedRef.current || seq !== adminSeqRef.current) return;
      const leaderAccom = await resolveLeaderAccomFallback(res, filters.status, () => seq === adminSeqRef.current);
      if (leaderAccom === null || !mountedRef.current || seq !== adminSeqRef.current) return;
      setAdminRegs(res.registrations || []);
      setMemberPayments(Array.isArray(res.member_payments) ? res.member_payments : []);
      setLeaderAccomPayments(leaderAccom);
      setPagination(res.pagination || { page: 1, limit: 20, total: 0, total_pages: 1 });
      setSummary(res.summary || {});
      setAdminAnalytics(res.analytics || null);
      const nextAuditLogs = res.audit_logs || [];
      setAuditLogs(nextAuditLogs);
      if (auditPage === 1 && !auditActionFilter) {
        setRecentAuditLogs(nextAuditLogs);
      }
      setAuditPagination(
        res.audit_pagination || {
          page: auditPage,
          limit: 30,
          total: nextAuditLogs.length,
          total_pages: 1,
        },
      );
    } catch (err) {
      if (!mountedRef.current || seq !== adminSeqRef.current) return;
      setErrorMsg(err.message || 'Unable to fetch registrations.');
    } finally {
      if (mountedRef.current && seq === adminSeqRef.current) {
        setLoading(false);
      }
    }
  }, [configured, userId, isActiveStaff, needsMfaChallenge, role, filters, auditPage, auditActionFilter, resolveLeaderAccomFallback]);

  const loadPendingRegs = useCallback(async () => {
    if (!configured || !userId || !isActiveStaff || needsMfaChallenge || !['admin', 'super_admin'].includes(role)) {
      return;
    }
    const seq = ++pendingSeqRef.current;
    setPendingLoading(true);
    setPendingError('');
    try {
      const res = await callEdgeFunction('get-admin-registrations', {
        method: 'GET',
        query: {
          page: pendingFilters.page,
          limit: 20,
          status: 'PENDING_VERIFICATION',
          competition_id: pendingFilters.competition_id,
          q: pendingFilters.q,
        },
      });
      if (!mountedRef.current || seq !== pendingSeqRef.current) return;
      const leaderAccom = await resolveLeaderAccomFallback(res, 'PENDING_VERIFICATION', () => seq === pendingSeqRef.current);
      if (leaderAccom === null || !mountedRef.current || seq !== pendingSeqRef.current) return;
      setPendingRegs(res.registrations || []);
      setPendingMemberPayments(Array.isArray(res.member_payments) ? res.member_payments : []);
      setPendingLeaderAccomPayments(leaderAccom);
      const rawPag = res.pagination || {};
      const parsedPage = Number(rawPag.page);
      const parsedLimit = Number(rawPag.limit);
      const parsedTotal = Number(rawPag.total);
      const parsedTotalPages = Number(rawPag.total_pages);
      setPendingPagination({
        page: Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : pendingFilters.page,
        limit: Number.isFinite(parsedLimit) && parsedLimit >= 1 ? parsedLimit : 20,
        total: Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : 0,
        total_pages: Number.isFinite(parsedTotalPages) && parsedTotalPages >= 1 ? parsedTotalPages : 1,
      });
      if (res.summary) setSummary(res.summary);
    } catch (err) {
      if (!mountedRef.current || seq !== pendingSeqRef.current) return;
      setPendingError(err.message || 'Unable to load pending payment verifications.');
    } finally {
      if (mountedRef.current && seq === pendingSeqRef.current) {
        setPendingLoading(false);
      }
    }
  }, [configured, userId, isActiveStaff, needsMfaChallenge, role, pendingFilters, resolveLeaderAccomFallback]);

  const loadCoordinatorRegs = useCallback(async () => {
    if (!configured || !userId || !isActiveStaff || needsMfaChallenge || role !== 'coordinator') return;
    const seq = ++coordSeqRef.current;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await callEdgeFunction('get-coordinator-registrations', {
        method: 'GET',
        query: { page: coordPage, limit: 20, competition_id: coordCompFilter },
      });
      if (!mountedRef.current || seq !== coordSeqRef.current) return;
      setCoordData(res);
      setCoordAnalytics(res.analytics || null);
    } catch (err) {
      if (!mountedRef.current || seq !== coordSeqRef.current) return;
      setErrorMsg(err.message || 'Unable to fetch assigned coordinator registrations.');
    } finally {
      if (mountedRef.current && seq === coordSeqRef.current) {
        setLoading(false);
      }
    }
  }, [configured, userId, isActiveStaff, needsMfaChallenge, role, coordPage, coordCompFilter]);

  const loadStaff = useCallback(async () => {
    if (!configured || !userId || !isActiveStaff || needsMfaChallenge || role !== 'super_admin') return;
    setStaffError('');
    try {
      const res = await callEdgeFunction('manage-admins', { method: 'GET' });
      if (!mountedRef.current) return;
      setStaffData({ staff: res.staff || [], assignments: res.assignments || [] });
    } catch (err) {
      if (mountedRef.current) {
        setStaffError(err.message || 'Unable to load staff directory.');
      }
    }
  }, [configured, userId, isActiveStaff, needsMfaChallenge, role]);

  const loadAdminUsers = useCallback(async () => {
    if (!configured || !userId || !isActiveStaff || needsMfaChallenge || !['admin', 'super_admin'].includes(role)) {
      return;
    }
    const seq = ++usersSeqRef.current;
    setUsersLoading(true);
    setUsersError('');
    try {
      const res = await callEdgeFunction('get-admin-registrations', {
        method: 'GET',
        query: {
          view: 'users',
          page: usersFilters.page,
          limit: 25,
          role: usersFilters.role,
          q: debouncedUserSearch,
        },
      });
      if (!mountedRef.current || seq !== usersSeqRef.current) return;
      if (!Array.isArray(res?.users)) {
        setAdminUsers([]);
        setUsersPagination({ page: 1, limit: 25, total: 0, total_pages: 1 });
        setUsersSummary({});
        setUsersError('Users directory endpoint did not return a user list. Please ensure get-admin-registrations is deployed.');
        return;
      }
      setAdminUsers(res.users);
      setUsersPagination(res.pagination || { page: 1, limit: 25, total: 0, total_pages: 1 });
      setUsersSummary(res.summary || {});
    } catch (err) {
      if (!mountedRef.current || seq !== usersSeqRef.current) return;
      setUsersError(err.message || 'Unable to load users directory.');
    } finally {
      if (mountedRef.current && seq === usersSeqRef.current) {
        setUsersLoading(false);
      }
    }
  }, [configured, userId, isActiveStaff, needsMfaChallenge, role, usersFilters.page, usersFilters.role, debouncedUserSearch]);

  const loadCatalog = useCallback(async () => {
    if (!configured || !userId || !isActiveStaff || needsMfaChallenge || !['admin', 'super_admin'].includes(role)) {
      return;
    }
    const reqId = ++catalogReqSeqRef.current;
    setTariffError('');
    try {
      const res = await callEdgeFunction('manage-competitions', { method: 'GET' });
      if (!mountedRef.current || catalogReqSeqRef.current !== reqId) return;
      const nextPricing = res.pricing_settings || {
        first_team_fee_inr: 250,
        repeat_team_fee_inr: 100,
        registration_open: true,
        signup_open: true,
        signin_open: true,
        prizes_visible: false,
        registration_closes_at: null,
      };
      const nextPayment = res.payment_settings || { id: 'default', bank_name: '', account_number: '', ifsc_code: '' };
      setCatalog({
        competitions: res.competitions || [],
        accommodation_plans: res.accommodation_plans || [],
        pricing_settings: nextPricing,
        payment_settings: nextPayment,
      });
      setPricingForm({
        first_team_fee_inr: String(nextPricing.first_team_fee_inr ?? 250),
        repeat_team_fee_inr: String(nextPricing.repeat_team_fee_inr ?? 100),
      });
      setBankForm({
        bank_name: String(nextPayment.bank_name || ''),
        account_number: String(nextPayment.account_number || ''),
        ifsc_code: String(nextPayment.ifsc_code || ''),
      });
      if (!closingAtDirtyRef.current) {
        const rawClosesAt = nextPricing.registration_closes_at;
        const closesMs = rawClosesAt ? Date.parse(String(rawClosesAt)) : NaN;
        setClosingAtInput(
          !Number.isNaN(closesMs)
            ? new Date(closesMs + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 16)
            : '',
        );
      }
    } catch (err) {
      if (mountedRef.current && catalogReqSeqRef.current === reqId) {
        setTariffError(err.message || 'Unable to load competition tariffs.');
      }
    }
  }, [configured, userId, isActiveStaff, needsMfaChallenge, role]);

  const loadDocuments = useCallback(async () => {
    if (!configured || !userId || !isActiveStaff || needsMfaChallenge || !['admin', 'super_admin'].includes(role)) {
      return;
    }
    setDocError('');
    try {
      const res = await callEdgeFunction('manage-documents', { method: 'GET' });
      if (!mountedRef.current) return;
      setDocuments(Array.isArray(res?.documents) ? res.documents : []);
    } catch (err) {
      if (mountedRef.current) {
        setDocError(err.message || 'Unable to load official notices and documents.');
      }
    }
  }, [configured, userId, isActiveStaff, needsMfaChallenge, role]);

  const currentAal = aal?.currentLevel || '';

  useEffect(() => {
    if (!isActiveStaff || needsMfaChallenge || mfaLoadError || profileLoadError) return;
    if (role === 'coordinator') {
      loadCoordinatorRegs();
    } else if (role === 'admin' || role === 'super_admin') {
      if (activeSection === 'pending-verification') {
        loadPendingRegs();
      } else {
        loadAdminRegs();
      }
    }
  }, [isActiveStaff, needsMfaChallenge, mfaLoadError, profileLoadError, currentAal, role, activeSection, loadAdminRegs, loadPendingRegs, loadCoordinatorRegs]);

  useEffect(() => {
    if (!isActiveStaff || needsMfaChallenge || mfaLoadError || profileLoadError) return;
    if (role === 'admin' || role === 'super_admin') {
      loadCatalog();
      if (activeSection === 'documents' || activeSection === 'settings') {
        loadDocuments();
      }
      if (activeSection === 'users') {
        loadAdminUsers();
      }
      if (role === 'super_admin') {
        loadStaff();
      }
    }
  }, [isActiveStaff, needsMfaChallenge, mfaLoadError, profileLoadError, currentAal, role, activeSection, loadCatalog, loadDocuments, loadAdminUsers, loadStaff]);

  const handleExportCsv = async () => {
    if (isBusy('export_csv')) return;
    startBusy('export_csv');
    let csvTruncatedInfo = null;
    try {
      const csvText = await callEdgeFunction('get-admin-registrations', {
        method: 'GET',
        query: {
          format: 'csv',
          status: filters.status,
          competition_id: filters.competition_id,
          q: searchInput.trim(),
        },
        isCsv: true,
        onCsvMeta: (meta) => {
          csvTruncatedInfo = meta;
        },
      });
      if (!mountedRef.current) return;
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `technoriti27-registrations-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      const tid = setTimeout(() => {
        URL.revokeObjectURL(url);
        csvTimersRef.current.delete(tid);
      }, 1000);
      csvTimersRef.current.add(tid);
      if (csvTruncatedInfo?.truncated) {
        setErrorMsg(`CSV export capped at 2,000 rows out of ${csvTruncatedInfo.totalCount} total matches. Narrow your filters to export the remaining rows.`);
      }
    } catch (err) {
      if (mountedRef.current) setErrorMsg(err.message || 'CSV export failed.');
    } finally {
      if (mountedRef.current) stopBusy('export_csv');
    }
  };

  const openVerifySheet = useCallback(({ reg = null, memberPay = null, accomPay = null, amount = '' } = {}) => {
    setVerifyError('');
    setSelectedReg(reg);
    setSelectedMemberPay(memberPay);
    setSelectedAccomPay(accomPay);
    setConfirmedAmount(String(amount ?? ''));
    setRejectionReason('');
  }, []);

  const handleVerifyDecision = async (decision) => {
    setVerifyError('');
    let body = { decision };

    if (selectedAccomPay) {
      if (selectedAccomPay.status !== 'submitted') {
        setVerifyError('This stay/mess payment is not awaiting verification.');
        return;
      }
      body = {
        payment_kind: 'accommodation',
        target_type: selectedAccomPay.target_type,
        target_id: selectedAccomPay.target_id,
        decision,
      };
    } else if (selectedMemberPay) {
      if (!['PENDING_VERIFICATION', 'REFUND_REVIEW'].includes(selectedMemberPay.payment_status)) {
        setVerifyError('This team join payment is not awaiting verification.');
        return;
      }
      if (decision === 'VERIFIED' && selectedMemberPay.payment_status === 'REFUND_REVIEW') {
        setVerifyError('Full-team refund-review submissions cannot be verified into a full team.');
        return;
      }
      body = { member_id: selectedMemberPay.id, decision };
    } else {
      const payments = sortPaymentsNewestFirst(selectedReg?.payments);
      const pendingPayment = payments.find((p) => p.status === 'PENDING_VERIFICATION');
      if (!pendingPayment) {
        setVerifyError('No pending payment submission found on this registration.');
        return;
      }
      body = { payment_id: pendingPayment.id, decision };
    }

    if (decision === 'VERIFIED') {
      const rawAmt = String(confirmedAmount).trim();
      const amt = /^\d+$/.test(rawAmt) ? Number(rawAmt) : NaN;
      if (!Number.isInteger(amt) || amt <= 0) {
        setVerifyError('Enter the exact whole INR amount verified on your institutional bank/UPI statement.');
        return;
      }
      body.confirmed_amount_inr = amt;
    } else {
      if (rejectionReason.trim().length < 5) {
        setVerifyError('Please enter a clear rejection reason (minimum 5 characters).');
        return;
      }
      body.rejection_reason = rejectionReason.trim();
    }

    setVerifying(true);
    try {
      await callEdgeFunction('verify-payment', { method: 'POST', body });
      if (!mountedRef.current) return;
      openVerifySheet();
      if (activeSection === 'pending-verification') {
        await loadPendingRegs();
      } else {
        await loadAdminRegs();
      }
    } catch (err) {
      if (mountedRef.current) {
        setVerifyError(err.message || 'Verification action failed.');
      }
    } finally {
      if (mountedRef.current) {
        setVerifying(false);
      }
    }
  };

  const handleRoleUpdate = async (e) => {
    e.preventDefault();
    setStaffMsg('');
    setStaffError('');
    startBusy('role_update');
    try {
      await callEdgeFunction('manage-admins', {
        method: 'POST',
        body: { action: 'set_role', target_email: roleForm.email.trim().toLowerCase(), role: roleForm.role },
      });
      if (!mountedRef.current) return;
      setRoleForm({ email: '', role: 'admin' });
      setStaffMsg('Staff role updated successfully.');
      await loadStaff();
      await loadAdminRegs();
    } catch (err) {
      if (mountedRef.current) setStaffError(err.message || 'Role update failed.');
    } finally {
      if (mountedRef.current) stopBusy('role_update');
    }
  };

  const handleToggleActive = async (targetUser) => {
    setStaffMsg('');
    setStaffError('');
    const key = `toggle_user_${targetUser.id}`;
    startBusy(key);
    try {
      await callEdgeFunction('manage-admins', {
        method: 'POST',
        body: { action: 'set_active', target_user_id: targetUser.id, is_active: !targetUser.is_active },
      });
      if (!mountedRef.current) return;
      await loadStaff();
    } catch (err) {
      if (mountedRef.current) setStaffError(err.message || 'Unable to update staff account status.');
    } finally {
      if (mountedRef.current) stopBusy(key);
    }
  };

  const handleAssignCoordinator = async (e) => {
    e.preventDefault();
    setStaffMsg('');
    setStaffError('');
    startBusy('assign_coord');
    try {
      await callEdgeFunction('manage-admins', {
        method: 'POST',
        body: { action: 'assign_coordinator', coordinator_id: assignForm.coordinator_id, competition_id: assignForm.competition_id },
      });
      if (!mountedRef.current) return;
      setStaffMsg('Coordinator assigned.');
      await loadStaff();
    } catch (err) {
      if (mountedRef.current) setStaffError(err.message || 'Coordinator assignment failed.');
    } finally {
      if (mountedRef.current) stopBusy('assign_coord');
    }
  };

  const handleRemoveAssignment = async (assignmentId) => {
    setStaffMsg('');
    setStaffError('');
    const key = `remove_assign_${assignmentId}`;
    startBusy(key);
    try {
      await callEdgeFunction('manage-admins', {
        method: 'POST',
        body: { action: 'remove_coordinator', assignment_id: assignmentId },
      });
      if (!mountedRef.current) return;
      await loadStaff();
    } catch (err) {
      if (mountedRef.current) setStaffError(err.message || 'Unable to remove assignment.');
    } finally {
      if (mountedRef.current) stopBusy(key);
    }
  };

  const handleToggleCompetitionField = async (comp, field = 'is_active') => {
    setTariffMsg('');
    setTariffError('');
    const currentValue = field === 'is_visible' ? comp.is_visible !== false : Boolean(comp.is_active);
    const key = field === 'is_visible' ? `toggle_comp_visible_${comp.id}` : `toggle_comp_${comp.id}`;
    startBusy(key);
    try {
      await callEdgeFunction('manage-competitions', {
        method: 'PATCH',
        body: { id: comp.id, [field]: !currentValue },
      });
      if (!mountedRef.current) return;
      setTariffMsg(`Updated ${comp.title}.`);
      await Promise.all([loadCatalog(), loadAdminRegs()]);
    } catch (err) {
      if (mountedRef.current) setTariffError(err.message || 'Unable to update competition status.');
    } finally {
      if (mountedRef.current) stopBusy(key);
    }
  };

  const handleToggleCategoryCompetitions = async (catId, catLabel, items, targetActive) => {
    const toUpdate = (items || []).filter((c) => Boolean(c.is_active) !== Boolean(targetActive));
    if (toUpdate.length === 0) return;
    setTariffMsg('');
    setTariffError('');
    const key = `toggle_cat_${catId}`;
    startBusy(key);
    try {
      const results = await Promise.allSettled(
        toUpdate.map((c) =>
          callEdgeFunction('manage-competitions', {
            method: 'PATCH',
            body: { id: c.id, is_active: Boolean(targetActive) },
          }),
        ),
      );
      if (!mountedRef.current) return;
      const failed = [];
      let succeededCount = 0;
      results.forEach((r, idx) => {
        if (r.status === 'fulfilled') {
          succeededCount += 1;
        } else {
          failed.push({
            title: toUpdate[idx]?.title || toUpdate[idx]?.id || 'Event',
            reason: r.reason?.message || 'Update failed',
          });
        }
      });
      await Promise.allSettled([loadCatalog(), loadAdminRegs()]);
      if (!mountedRef.current) return;
      const actionVerb = targetActive ? 'Enabled' : 'Paused';
      if (failed.length === 0) {
        setTariffMsg(
          `${actionVerb} ${succeededCount} event${succeededCount === 1 ? '' : 's'} in ${catLabel}.`,
        );
      } else {
        const failedNames = failed.map((f) => f.title).join(', ');
        if (succeededCount > 0) {
          setTariffMsg(`${actionVerb} ${succeededCount}/${toUpdate.length} events in ${catLabel}.`);
          setTariffError(`Partially updated ${catLabel} (${succeededCount}/${toUpdate.length} succeeded). Failed for: ${failedNames}.`);
        } else {
          setTariffError(`Unable to update events in ${catLabel}. Failed for: ${failedNames}: ${failed[0].reason}`);
        }
      }
    } catch (err) {
      if (mountedRef.current) setTariffError(err.message || `Unable to update events in ${catLabel}.`);
    } finally {
      if (mountedRef.current) stopBusy(key);
    }
  };

  const rawClosesAtSetting = catalog.pricing_settings?.registration_closes_at;
  const closesAtSettingMs = rawClosesAtSetting ? Date.parse(String(rawClosesAtSetting)) : NaN;
  const isClosedByDeadline = Boolean(rawClosesAtSetting) && (Number.isNaN(closesAtSettingMs) || closesAtSettingMs <= Date.now());
  const currentRegistrationOpen =
    (typeof catalog.pricing_settings?.registration_open === 'boolean'
      ? catalog.pricing_settings.registration_open
      : typeof ctxRegistrationOpen === 'boolean'
        ? ctxRegistrationOpen
        : true) && !isClosedByDeadline;
  const currentSignupOpen =
    typeof catalog.pricing_settings?.signup_open === 'boolean'
      ? catalog.pricing_settings.signup_open
      : typeof ctxSignupOpen === 'boolean'
        ? ctxSignupOpen
        : true;
  const currentSigninOpen =
    typeof catalog.pricing_settings?.signin_open === 'boolean'
      ? catalog.pricing_settings.signin_open
      : typeof ctxSigninOpen === 'boolean'
        ? ctxSigninOpen
        : true;
  const currentPrizesVisible =
    typeof catalog.pricing_settings?.prizes_visible === 'boolean'
      ? catalog.pricing_settings.prizes_visible
      : Boolean(ctxPrizesVisible);

  const handleTogglePortalGate = async (gateKey, currentVal, label) => {
    setRegGateError('');
    setRegGateMsg('');
    const nextVal = !currentVal;
    const key = `toggle_gate_${gateKey}`;
    startBusy(key);
    try {
      const res = await callEdgeFunction('manage-competitions', {
        method: 'PATCH',
        body: {
          target: 'portal_gates',
          [gateKey]: nextVal,
        },
      });
      if (!mountedRef.current) return;
      const updatedPricing = res?.pricing_settings || {
        ...(catalog.pricing_settings || {}),
        [gateKey]: nextVal,
      };
      setCatalog((prev) => ({
        ...prev,
        pricing_settings: updatedPricing,
      }));
      if (gateKey === 'prizes_visible') {
        setRegGateMsg(
          nextVal
            ? `${label} are now SHOWN across the website.`
            : `${label} are now HIDDEN across the website.`,
        );
      } else {
        setRegGateMsg(
          nextVal
            ? `${label} is now OPEN across the website.`
            : `${label} is now PAUSED.`,
        );
      }
      await Promise.all([
        loadCatalog(),
        typeof refreshRegistrationStatus === 'function' ? refreshRegistrationStatus() : Promise.resolve(null),
      ]);
    } catch (err) {
      if (mountedRef.current) {
        setRegGateError(err.message || `Unable to update ${label}.`);
      }
    } finally {
      if (mountedRef.current) stopBusy(key);
    }
  };

  const handleSaveClosingDate = async (clear = false) => {
    setRegGateError('');
    setRegGateMsg('');
    let nextIso = null;
    if (!clear) {
      if (!closingAtInput) {
        setRegGateError('Choose a closing date and time (IST) or click Clear.');
        return;
      }
      const cleanLocal = String(closingAtInput).trim().slice(0, 16);
      const ms = Date.parse(`${cleanLocal}:00+05:30`);
      if (Number.isNaN(ms)) {
        setRegGateError('Invalid closing date/time.');
        return;
      }
      nextIso = new Date(ms).toISOString();
    }
    const key = 'save_closing_date';
    startBusy(key);
    try {
      const res = await callEdgeFunction('manage-competitions', {
        method: 'PATCH',
        body: {
          target: 'portal_gates',
          registration_closes_at: nextIso,
        },
      });
      if (!mountedRef.current) return;
      const updatedPricing = res?.pricing_settings || {
        ...(catalog.pricing_settings || {}),
        registration_closes_at: nextIso,
      };
      setCatalog((prev) => ({
        ...prev,
        pricing_settings: updatedPricing,
      }));
      closingAtDirtyRef.current = false;
      if (clear) setClosingAtInput('');
      setRegGateMsg(
        nextIso
          ? `Registration closing time set to ${new Intl.DateTimeFormat('en-IN', {
              timeZone: 'Asia/Kolkata',
              dateStyle: 'medium',
              timeStyle: 'short',
            }).format(new Date(nextIso))} IST.`
          : 'Scheduled registration closing time cleared.',
      );
      await Promise.all([
        loadCatalog(),
        typeof refreshRegistrationStatus === 'function' ? refreshRegistrationStatus() : Promise.resolve(null),
      ]);
    } catch (err) {
      if (mountedRef.current) {
        setRegGateError(err.message || 'Unable to update registration closing time.');
      }
    } finally {
      if (mountedRef.current) stopBusy(key);
    }
  };

  const handleToggleAccommodation = async (plan) => {
    setTariffMsg('');
    setTariffError('');
    const key = `toggle_accom_${plan.id}`;
    startBusy(key);
    try {
      await callEdgeFunction('manage-competitions', {
        method: 'PATCH',
        body: { target: 'accommodation', id: plan.id, is_active: !plan.is_active },
      });
      if (!mountedRef.current) return;
      setTariffMsg(`Updated ${plan.name}.`);
      await loadCatalog();
    } catch (err) {
      if (mountedRef.current) setTariffError(err.message || 'Unable to update accommodation plan.');
    } finally {
      if (mountedRef.current) stopBusy(key);
    }
  };

  const openCompetitionEditor = (c) => {
    const base = competitionsList.find((item) => item.id === c.id) || {};
    const resolvedCategoryId = String(c.category_id ?? base.category_id ?? 'coding').trim();
    const matchedCategoryLabel = EVENT_CATEGORIES.find((cat) => cat.id === resolvedCategoryId)?.label || '';
    const questions = Array.isArray(c.faq_questions)
      ? c.faq_questions
      : Array.isArray(base.faqques)
      ? base.faqques
      : [];
    const answers = Array.isArray(c.faq_answers)
      ? c.faq_answers
      : Array.isArray(base.faqans)
      ? base.faqans
      : [];
    const faqPairs = questions.map((q, idx) => ({
      q: String(q || ''),
      a: String(answers[idx] || ''),
    }));

    const initial = {
      id: c.id,
      title: String(c.title ?? base.title ?? '').trim(),
      category_id: resolvedCategoryId,
      category: String(c.category ?? base.category ?? matchedCategoryLabel).trim(),
      description: String(c.description ?? base.desc ?? '').trim(),
      min_team_size: Number(c.min_team_size ?? base.min_team_size ?? 1),
      max_team_size: Number(c.max_team_size ?? base.max_team_size ?? 4),
      prize_pool: String(c.prize_pool ?? base.prize_pool ?? '').trim(),
      first_prize: String(c.first_prize ?? base.first_prize ?? '').trim(),
      second_prize: String(c.second_prize ?? base.second_prize ?? '').trim(),
      third_prize: String(c.third_prize ?? base.third_prize ?? '').trim(),
      venue: String(c.venue ?? base.venue ?? '').trim(),
      event_date: String(c.event_date ?? base.event_date ?? '').trim(),
      event_time: String(c.event_time ?? base.event_time ?? '').trim(),
      coordinator: String(c.coordinator ?? base.coordinator ?? '').trim(),
      coordinator_phone: String(c.coordinator_phone ?? base.coordinator_phone ?? '').trim(),
      cover_img: String(c.cover_img ?? base.cover_img ?? '').trim(),
      is_active: c.is_active !== false,
      is_visible: c.is_visible !== false,
      faqPairs,
    };

    setCatalogSaveError('');
    setEditingAccom(null);
    setEditingComp({
      ...initial,
      min_team_size: String(initial.min_team_size),
      max_team_size: String(initial.max_team_size),
      _initial: initial,
    });
  };

  const handleSaveCompetition = async (e) => {
    e.preventDefault();
    if (!editingComp) return;
    setCatalogSaveError('');
    setTariffMsg('');

    const init = editingComp._initial || {};
    const title = String(editingComp.title || '').trim();
    const categoryId = String(editingComp.category_id || '').trim();
    const category = String(editingComp.category || '').trim();
    const description = String(editingComp.description || '').replace(/\r\n/g, '\n').trim();
    const minTeamSize = /^\d+$/.test(String(editingComp.min_team_size ?? '').trim())
      ? Number(String(editingComp.min_team_size).trim())
      : NaN;
    const maxTeamSize = /^\d+$/.test(String(editingComp.max_team_size ?? '').trim())
      ? Number(String(editingComp.max_team_size).trim())
      : NaN;
    const prizePool = String(editingComp.prize_pool || '').trim();
    const firstPrize = String(editingComp.first_prize || '').trim();
    const secondPrize = String(editingComp.second_prize || '').trim();
    const thirdPrize = String(editingComp.third_prize || '').trim();
    const venue = String(editingComp.venue || '').trim();
    const eventDate = String(editingComp.event_date || '').trim();
    const eventTime = String(editingComp.event_time || '').trim();
    const coordinator = String(editingComp.coordinator || '').trim();
    const coordinatorPhone = String(editingComp.coordinator_phone || '').trim();
    const coverImg = String(editingComp.cover_img || '').trim();
    const isActive = Boolean(editingComp.is_active);
    const isVisible = editingComp.is_visible !== false;
    const faqPairs = Array.isArray(editingComp.faqPairs) ? editingComp.faqPairs : [];

    if (title.length < 2 || title.length > 160) {
      setCatalogSaveError('Title must be between 2 and 160 characters.');
      return;
    }
    if (!EVENT_CATEGORIES.some((cat) => cat.id === categoryId) || category.length < 2 || category.length > 80) {
      setCatalogSaveError('Please select a valid category and label (2–80 characters).');
      return;
    }
    if ((description !== init.description || init.description) && (description.length < 5 || description.length > 3000)) {
      setCatalogSaveError('Description must be between 5 and 3000 characters.');
      return;
    }
    if (
      !Number.isInteger(minTeamSize) ||
      !Number.isInteger(maxTeamSize) ||
      minTeamSize < 1 ||
      maxTeamSize > 25 ||
      maxTeamSize < minTeamSize
    ) {
      setCatalogSaveError('Team limits must satisfy 1 <= Min Team Size <= Max Team Size <= 25.');
      return;
    }
    if ((prizePool !== init.prize_pool || init.prize_pool) && (prizePool.length < 1 || prizePool.length > 120)) {
      setCatalogSaveError('Total prize pool is required (1–120 characters).');
      return;
    }
    if (venue.length < 2 || eventDate.length < 2 || eventTime.length < 2) {
      setCatalogSaveError('Venue, date, and time must each be at least 2 characters.');
      return;
    }
    if (coverImg.length > 0 && !/^(https?:\/\/|\/)/.test(coverImg)) {
      setCatalogSaveError('Cover image URL must start with https://, http://, or /.');
      return;
    }
    if (faqPairs.length > 15) {
      setCatalogSaveError('At most 15 FAQ / rule entries are allowed.');
      return;
    }

    const faqQuestions = [];
    const faqAnswers = [];
    for (let i = 0; i < faqPairs.length; i += 1) {
      const q = String(faqPairs[i]?.q || '').trim();
      const a = String(faqPairs[i]?.a || '').replace(/\r\n/g, '\n').trim();
      if (q.length < 2 || q.length > 300 || a.length < 2 || a.length > 1500) {
        setCatalogSaveError(`Rule / FAQ #${i + 1} needs both a question (2–300 chars) and answer (2–1500 chars).`);
        return;
      }
      faqQuestions.push(q);
      faqAnswers.push(a);
    }

    const body = { id: editingComp.id };
    if (title !== init.title) body.title = title;
    if (categoryId !== init.category_id) body.category_id = categoryId;
    if (category !== init.category) body.category = category;
    if (description !== init.description) body.description = description;
    if (minTeamSize !== init.min_team_size) body.min_team_size = minTeamSize;
    if (maxTeamSize !== init.max_team_size) body.max_team_size = maxTeamSize;
    if (prizePool !== init.prize_pool) body.prize_pool = prizePool;
    if (firstPrize !== init.first_prize) body.first_prize = firstPrize;
    if (secondPrize !== init.second_prize) body.second_prize = secondPrize;
    if (thirdPrize !== init.third_prize) body.third_prize = thirdPrize;
    if (venue !== init.venue) body.venue = venue;
    if (eventDate !== init.event_date) body.event_date = eventDate;
    if (eventTime !== init.event_time) body.event_time = eventTime;
    if (coordinator !== init.coordinator) body.coordinator = coordinator;
    if (coordinatorPhone !== init.coordinator_phone) body.coordinator_phone = coordinatorPhone;
    if (coverImg !== init.cover_img) body.cover_img = coverImg;
    if (isActive !== init.is_active) body.is_active = isActive;
    if (isVisible !== init.is_visible) body.is_visible = isVisible;

    const initQuestions = (init.faqPairs || []).map((p) => String(p?.q || '').trim());
    const initAnswers = (init.faqPairs || []).map((p) => String(p?.a || '').replace(/\r\n/g, '\n').trim());
    if (
      JSON.stringify(faqQuestions) !== JSON.stringify(initQuestions) ||
      JSON.stringify(faqAnswers) !== JSON.stringify(initAnswers)
    ) {
      body.faq_questions = faqQuestions;
      body.faq_answers = faqAnswers;
    }

    const targetId = editingComp.id;
    const targetTitle = title;

    if (Object.keys(body).length === 1) {
      setEditingComp(null);
      setTariffMsg(`No changes made to ${targetTitle}.`);
      return;
    }

    const key = `save_comp_${targetId}`;
    startBusy(key);
    try {
      await callEdgeFunction('manage-competitions', { method: 'PATCH', body });
      await Promise.all([loadCatalog(), loadAdminRegs()]);
      if (!mountedRef.current) return;
      setTariffMsg(`Saved details for ${targetTitle}.`);
      setEditingComp((cur) => (cur?.id === targetId ? null : cur));
    } catch (err) {
      if (mountedRef.current) setCatalogSaveError(err.message || 'Unable to save competition changes.');
    } finally {
      if (mountedRef.current) stopBusy(key);
    }
  };

  const handleSaveAccommodation = async (e) => {
    e.preventDefault();
    if (!editingAccom) return;
    setCatalogSaveError('');
    setTariffMsg('');

    const rawPrice = String(editingAccom.price_per_person_inr ?? '').trim();
    const price = /^\d+$/.test(rawPrice) ? Number(rawPrice) : NaN;
    if (!Number.isInteger(price) || price < 0 || price > 10000) {
      setCatalogSaveError('Tariff must be a whole integer between 0 and 10000 INR.');
      return;
    }

    const targetId = editingAccom.id;
    const targetName = editingAccom.name;
    const key = `save_accom_${targetId}`;
    startBusy(key);
    try {
      await callEdgeFunction('manage-competitions', {
        method: 'PATCH',
        body: {
          target: 'accommodation',
          id: targetId,
          price_per_person_inr: price,
        },
      });
      await loadCatalog();
      if (!mountedRef.current) return;
      setTariffMsg(`Updated tariff for ${targetName}.`);
      setEditingAccom((cur) => (cur?.id === targetId ? null : cur));
    } catch (err) {
      if (mountedRef.current) setCatalogSaveError(err.message || 'Unable to update accommodation tariff.');
    } finally {
      if (mountedRef.current) stopBusy(key);
    }
  };

  const handleSavePricingSettings = async (e) => {
    e.preventDefault();
    setTariffError('');
    setTariffMsg('');

    const rawFirst = String(pricingForm.first_team_fee_inr ?? '').trim();
    const rawRepeat = String(pricingForm.repeat_team_fee_inr ?? '').trim();
    const firstFee = /^\d+$/.test(rawFirst) ? Number(rawFirst) : NaN;
    const repeatFee = /^\d+$/.test(rawRepeat) ? Number(rawRepeat) : NaN;

    if (!Number.isInteger(firstFee) || firstFee < 0 || firstFee > 50000) {
      setTariffError('First registration / join fee must be a whole integer between 0 and 50000 INR.');
      return;
    }
    if (!Number.isInteger(repeatFee) || repeatFee < 0 || repeatFee > 50000) {
      setTariffError('Repeat registration / join fee must be a whole integer between 0 and 50000 INR.');
      return;
    }

    const key = 'save_team_pricing';
    startBusy(key);
    try {
      await callEdgeFunction('manage-competitions', {
        method: 'PATCH',
        body: {
          target: 'pricing_settings',
          first_team_fee_inr: firstFee,
          repeat_team_fee_inr: repeatFee,
        },
      });
      await loadCatalog();
      if (!mountedRef.current) return;
      setTariffMsg(`Updated global pass pricing (1st Pass: ₹${firstFee}, Repeat Pass: ₹${repeatFee}).`);
    } catch (err) {
      if (mountedRef.current) setTariffError(err.message || 'Unable to update global pass pricing.');
    } finally {
      if (mountedRef.current) stopBusy(key);
    }
  };

  const handleSaveBankSettings = async (e) => {
    e.preventDefault();
    setBankError('');
    setBankMsg('');

    const bankName = String(bankForm.bank_name || '').trim().replace(/\s+/g, ' ');
    const accountNumber = String(bankForm.account_number || '').trim().replace(/\s+/g, '');
    const ifscCode = String(bankForm.ifsc_code || '').trim().replace(/\s+/g, '').toUpperCase();

    if (bankName.length < 2 || bankName.length > 120) {
      setBankError('Bank Name must be between 2 and 120 characters.');
      return;
    }
    if (!/^\d{6,24}$/.test(accountNumber)) {
      setBankError('Account Number must be 6 to 24 numeric digits.');
      return;
    }
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifscCode)) {
      setBankError('IFSC Code must be valid 11 characters (e.g. SBIN0001234).');
      return;
    }

    const key = 'save_bank_settings';
    startBusy(key);
    try {
      await callEdgeFunction('manage-competitions', {
        method: 'PATCH',
        body: {
          target: 'payment_settings',
          bank_name: bankName,
          account_number: accountNumber,
          ifsc_code: ifscCode,
        },
      });
      await loadCatalog();
      if (!mountedRef.current) return;
      setBankMsg(`Saved institutional bank details (${bankName} • ${ifscCode}). Participants can now pay and submit UTRs.`);
    } catch (err) {
      if (mountedRef.current) setBankError(err.message || 'Unable to save bank account details.');
    } finally {
      if (mountedRef.current) stopBusy(key);
    }
  };

  const handlePublishDocument = async (e) => {
    e?.preventDefault?.();
    if (isBusy('publish_doc')) return;
    setDocError('');
    setDocMsg('');

    const cleanTitle = docForm.title.trim();
    if (cleanTitle.length < 2) {
      setDocError('Please enter a notice or document title (at least 2 characters).');
      return;
    }

    if (docFile && docFile.size > 26_214_400) {
      setDocError('Selected file exceeds the 25 MB upload limit.');
      return;
    }

    startBusy('publish_doc');
    let justUploadedMeta = null;
    try {
      let storageMeta = {};
      if (docFile) {
        const mime = docFile.type || 'application/pdf';
        const fileSignature = `${docFile.name}:${docFile.size}:${docFile.lastModified ?? 0}:${mime}`;
        if (uploadedDocMeta?.signature === fileSignature && uploadedDocMeta.storageMeta) {
          storageMeta = uploadedDocMeta.storageMeta;
        } else {
          if (!supabase?.storage) {
            throw new Error('Supabase Storage client is unavailable.');
          }
          const prep = await callEdgeFunction('manage-documents', {
            method: 'POST',
            body: {
              action: 'prepare_upload',
              file_name: docFile.name,
              mime_type: mime,
              size_bytes: docFile.size,
            },
          });
          if (!prep?.path || !prep?.token) {
            throw new Error('Could not initialize storage upload URL.');
          }

          const { error: uploadErr } = await supabase.storage
            .from('official-documents')
            .uploadToSignedUrl(prep.path, prep.token, docFile, {
              contentType: mime,
              upsert: false,
            });
          if (uploadErr) {
            throw new Error(uploadErr.message || 'Failed to upload file to Supabase Storage.');
          }

          storageMeta = {
            storage_path: prep.path,
            file_name: docFile.name,
            mime_type: mime,
            size_bytes: docFile.size,
          };
          justUploadedMeta = { signature: fileSignature, storageMeta };
          if (mountedRef.current) {
            setUploadedDocMeta(justUploadedMeta);
          }
        }
      }

      await callEdgeFunction('manage-documents', {
        method: 'POST',
        body: {
          action: 'create_document',
          title: cleanTitle,
          category: docForm.category,
          description: docForm.description.trim(),
          is_pinned: Boolean(docForm.is_pinned),
          is_active: true,
          ...storageMeta,
        },
      });

      await loadDocuments();
      if (!mountedRef.current) return;
      setDocForm({ title: '', category: 'Notice', description: '', is_pinned: false });
      setDocFile(null);
      setUploadedDocMeta(null);
      setDocFileKey((k) => k + 1);
      setDocMsg(`Published "${cleanTitle}" cleanly to the Downloads & Notices Center.`);
    } catch (err) {
      if (mountedRef.current) {
        const uploadedReady = Boolean(justUploadedMeta || uploadedDocMeta);
        const suffix = uploadedReady ? ' Uploaded file was kept — click Retry Publish without re-uploading.' : '';
        setDocError(`${err.message || 'Failed to publish notice/document.'}${suffix}`);
      }
    } finally {
      if (mountedRef.current) stopBusy('publish_doc');
    }
  };

  const handleToggleDocumentField = async (doc, field) => {
    const key = `doc_${field}_${doc.id}`;
    if (isBusy(key)) return;
    setDocError('');
    setDocMsg('');
    startBusy(key);
    try {
      await callEdgeFunction('manage-documents', {
        method: 'PATCH',
        body: { id: doc.id, [field]: !doc[field] },
      });
      await loadDocuments();
      if (mountedRef.current) {
        setDocMsg(
          field === 'is_pinned'
            ? `${!doc.is_pinned ? 'Pinned' : 'Unpinned'} "${doc.title}".`
            : `${!doc.is_active ? 'Published' : 'Hidden'} "${doc.title}".`,
        );
      }
    } catch (err) {
      if (mountedRef.current) setDocError(err.message || 'Could not update document.');
    } finally {
      if (mountedRef.current) stopBusy(key);
    }
  };

  const handleDeleteDocument = async (doc) => {
    const key = `doc_del_${doc.id}`;
    if (isBusy(key)) return;
    setDocError('');
    setDocMsg('');
    startBusy(key);
    try {
      await callEdgeFunction('manage-documents', {
        method: 'POST',
        body: { action: 'delete_document', id: doc.id },
      });
      await loadDocuments();
      if (mountedRef.current) setDocMsg(`Deleted "${doc.title}" and cleaned up stored file.`);
    } catch (err) {
      if (mountedRef.current) setDocError(err.message || 'Could not delete document.');
    } finally {
      if (mountedRef.current) stopBusy(key);
    }
  };

  const handleMfaGateVerify = async (e) => {
    e.preventDefault();
    if (mfaGateBusy) return;
    setMfaGateError('');
    const cleaned = mfaGateCode.replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleaned)) {
      setMfaGateError('Enter a valid 6-digit TOTP verification code.');
      return;
    }
    const factor = mfaFactors?.find((f) => f.id === selectedMfaFactorId) || mfaFactors?.[0];
    if (!supabase?.auth?.mfa || !factor?.id) {
      setMfaGateError('No verified TOTP authenticator factor found.');
      return;
    }
    setMfaGateBusy(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: factor.id,
        code: cleaned,
      });
      if (error) {
        if (mountedRef.current) setMfaGateError('Invalid or expired authenticator code. Try again.');
        return;
      }
      if (!mountedRef.current) return;
      setMfaGateCode('');
      await refreshMfaStatus?.();
    } catch {
      if (mountedRef.current) setMfaGateError('Unable to verify authenticator code right now.');
    } finally {
      if (mountedRef.current) setMfaGateBusy(false);
    }
  };

  const handleStartMfaEnroll = async () => {
    setMfaMsg('');
    setMfaErr('');
    if (!supabase?.auth?.mfa?.enroll) {
      setMfaErr('Two-factor authentication setup is currently unavailable.');
      return;
    }
    setMfaBusy(true);
    try {
      const suffix = Date.now().toString(36).slice(-4);
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `TECHNORITI Admin (${profile?.email || 'staff'})-${suffix}`,
      });
      if (error || !data?.totp?.uri) {
        if (mountedRef.current) setMfaErr(error?.message || 'Could not initiate TOTP enrollment.');
        return;
      }
      const qrDataUrl = await QRCode.toDataURL(data.totp.uri, { width: 196, margin: 2 });
      if (!mountedRef.current) return;
      setMfaEnrollData(data);
      setMfaEnrollQr(qrDataUrl);
      setMfaEnrollCode('');
    } catch {
      if (mountedRef.current) setMfaErr('Unable to generate TOTP enrollment QR code.');
    } finally {
      if (mountedRef.current) setMfaBusy(false);
    }
  };

  const handleConfirmMfaEnroll = async (e) => {
    e.preventDefault();
    setMfaMsg('');
    setMfaErr('');
    const cleaned = mfaEnrollCode.replace(/\D/g, '');
    if (!/^\d{6}$/.test(cleaned) || !mfaEnrollData?.id || !supabase?.auth?.mfa) {
      setMfaErr('Enter the 6-digit code shown in your authenticator app.');
      return;
    }
    setMfaBusy(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: mfaEnrollData.id,
        code: cleaned,
      });
      if (error) {
        if (mountedRef.current) setMfaErr('Verification code rejected. Check your device clock and try again.');
        return;
      }
      if (!mountedRef.current) return;
      setMfaEnrollData(null);
      setMfaEnrollQr('');
      setMfaEnrollCode('');
      setMfaMsg('Authenticator app enrolled and verified.');
      await refreshMfaStatus?.();
    } catch {
      if (mountedRef.current) setMfaErr('Unable to verify TOTP enrollment.');
    } finally {
      if (mountedRef.current) setMfaBusy(false);
    }
  };

  const handleRemoveMfaFactor = async (factorId) => {
    setMfaMsg('');
    setMfaErr('');
    if ((role === 'super_admin' || role === 'admin') && mfaFactors.length <= 1) {
      setMfaErr('Enroll a backup authenticator before removing your sole TOTP factor so your privileged account cannot downgrade to AAL1.');
      return;
    }
    if (!supabase?.auth?.mfa?.unenroll) return;
    setMfaBusy(true);
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) {
        if (mountedRef.current) setMfaErr(error.message || 'Unable to remove TOTP factor.');
        return;
      }
      if (typeof supabase.auth.refreshSession === 'function') {
        await supabase.auth.refreshSession().catch(() => { });
      }
      if (!mountedRef.current) return;
      setMfaMsg('Authenticator factor removed and session claims refreshed.');
      await refreshMfaStatus?.();
    } catch {
      if (mountedRef.current) setMfaErr('Failed to remove authenticator factor.');
    } finally {
      if (mountedRef.current) setMfaBusy(false);
    }
  };

  const handleSelectSection = useCallback(
    (nextSection) => {
      if (role === 'coordinator' && !['overview', 'registrations', 'security'].includes(nextSection)) {
        return;
      }
      if (role !== 'super_admin' && nextSection === 'staff') {
        return;
      }
      setActiveSection(nextSection);
    },
    [role],
  );

  const handleHeaderSearchSubmit = useCallback((nextQuery) => {
    setSearchInput(nextQuery);
    setFilters((f) => ({ ...f, q: nextQuery, page: 1 }));
    setPendingFilters((f) => ({ ...f, q: nextQuery, page: 1 }));
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOut();
    navigate('/admin-login', { replace: true });
  }, [signOut, navigate]);

  const userDisplay = useMemo(
    () => buildAdminUserProfile(profile, session),
    [profile, session],
  );

  const activeAnalytics = role === 'coordinator' ? coordAnalytics : adminAnalytics;

  const dashboardStats = useMemo(
    () =>
      isActiveStaff
        ? getDashboardStats({
          role,
          analytics: activeAnalytics,
          summary,
          coordData,
        })
        : [],
    [isActiveStaff, role, activeAnalytics, summary, coordData],
  );

  const financialMetrics = useMemo(
    () =>
      isActiveStaff
        ? getFinancialMetrics({
          role,
          analytics: adminAnalytics,
          summary,
        })
        : null,
    [isActiveStaff, role, adminAnalytics, summary],
  );

  const trendData = useMemo(
    () =>
      isActiveStaff
        ? getRegistrationTrends({
          role,
          analytics: activeAnalytics,
        })
        : { timezone: 'Asia/Kolkata', series: [], hasRecords: false },
    [isActiveStaff, role, activeAnalytics],
  );

  const coordAssignedCompetitions = useMemo(
    () => (Array.isArray(coordData.assigned_competitions) ? coordData.assigned_competitions : []),
    [coordData.assigned_competitions],
  );

  const competitionsOverview = useMemo(
    () =>
      isActiveStaff
        ? getCompetitionOverview({
          role,
          analytics: activeAnalytics,
          catalogCompetitions: catalog.competitions,
          assignedCompetitions: coordAssignedCompetitions,
        })
        : [],
    [isActiveStaff, role, activeAnalytics, catalog.competitions, coordAssignedCompetitions],
  );

  const recentActivity = useMemo(
    () =>
      isActiveStaff
        ? getRecentAdminActivity({
          role,
          auditLogs: recentAuditLogs,
        })
        : [],
    [isActiveStaff, role, recentAuditLogs],
  );

  const pendingVerificationsCount = Number(
    adminAnalytics?.kpis?.pending_verifications_count ?? summary?.pending_verification ?? 0,
  );

  if (!configured) {
    return (
      <AdminPortalGateCard
        badgeText="Staff & Accounts Desk Portal"
        title="Service Temporarily Unavailable"
        subtitle="Administrative services are currently offline. Please try again shortly."
      >
        Unable to establish a secure connection right now. Please contact the technical team if this persists.
      </AdminPortalGateCard>
    );
  }

  if ((mfaLoadError && session) || (profileLoadError && session && !profile)) {
    return (
      <AdminPortalGateCard
        badgeText="Profile Verification Error"
        title="Unable to Verify Account Role"
        subtitle="Failed closed while loading your staff profile or MFA verification state."
      >
        <div className="space-y-4">
          <AdminNotice variant="error">
            Could not verify your profile privileges or MFA assurance level from the server. Sign out and try again.
          </AdminNotice>
          <Button type="button" variant="outline" onClick={handleSignOut}>
            Sign Out
          </Button>
        </div>
      </AdminPortalGateCard>
    );
  }

  if (authLoading || !session || (session && !profile)) {
    return (
      <AdminPortalGateCard
        badgeText="Staff Portal"
        title="Verifying Access..."
        subtitle="Checking authenticated session and administrative privileges."
      >
        <div className="space-y-3 pt-2">
          <Skeleton className="h-4 w-3/4 mx-auto" />
          <Skeleton className="h-4 w-1/2 mx-auto" />
        </div>
      </AdminPortalGateCard>
    );
  }

  if (!isActiveStaff) {
    if (session && profile?.is_active && role === 'gate_staff') {
      return <Navigate to="/staff" replace />;
    }
    return (
      <AdminPortalGateCard
        badgeText="Restricted Access"
        title="Administrator Access Required"
        subtitle="Staff Desk authorization check failed closed."
      >
        <div className="space-y-4">
          <p className="m-0">
            {profile?.is_active === false
              ? 'Your staff account has been deactivated. Contact the Super Admin.'
              : 'You do not have permission to access the Admin Portal.'}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
            {profile?.is_active !== false && (
              <Button type="button" onClick={() => navigate('/dashboard')}>
                Participant Dashboard
              </Button>
            )}
            <Button type="button" variant="outline" onClick={handleSignOut}>
              Sign Out
            </Button>
          </div>
        </div>
      </AdminPortalGateCard>
    );
  }

  if (needsMfaChallenge) {
    return (
      <AdminPortalGateCard
        badgeText="Security Verification Required"
        title="Two-Factor Verification"
        subtitle="Your privileged account has TOTP MFA enabled. Enter your 6-digit authenticator code to unlock admin operations."
      >
        <form onSubmit={handleMfaGateVerify} className="space-y-4 text-left">
          {mfaGateError && <AdminNotice variant="error">{mfaGateError}</AdminNotice>}
          {Array.isArray(mfaFactors) && mfaFactors.length > 1 && (
            <div className="space-y-2">
              <Label htmlFor="admin-mfa-factor-select">Authenticator Device</Label>
              <select
                id="admin-mfa-factor-select"
                className="admin-select"
                value={selectedMfaFactorId || mfaFactors[0]?.id || ''}
                onChange={(e) => setSelectedMfaFactorId(e.target.value)}
              >
                {mfaFactors.map((f, idx) => (
                  <option key={f.id} value={f.id}>
                    {f.friendly_name || `Authenticator ${idx + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="admin-mfa-gate-code">Authenticator 6-Digit Code</Label>
            <Input
              id="admin-mfa-gate-code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              autoComplete="one-time-code"
              required
              placeholder="123456"
              value={mfaGateCode}
              onChange={(e) => setMfaGateCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" disabled={mfaGateBusy} className="flex-1">
              {mfaGateBusy ? 'Verifying...' : 'Verify & Unlock Portal'}
            </Button>
            <Button type="button" variant="outline" onClick={handleSignOut}>
              Sign Out
            </Button>
          </div>
        </form>
      </AdminPortalGateCard>
    );
  }

  const mfaEnrolled = Array.isArray(mfaFactors) && mfaFactors.length > 0;
  const requireRecommendedMfa = role === 'super_admin' || role === 'admin' || role === 'coordinator';

  return (
    <div className="technoriti-admin-shell bg-background text-foreground">
      <App1
        role={role}
        userDisplay={userDisplay}
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        stats={dashboardStats}
        financialMetrics={financialMetrics}
        trends={trendData}
        competitionsOverview={competitionsOverview}
        recentActivity={recentActivity}
        pendingVerificationsCount={pendingVerificationsCount}
        loading={loading}
        errorMsg={errorMsg}
        searchQuery={role === 'coordinator' ? '' : searchInput}
        onSearchSubmit={role === 'coordinator' ? undefined : handleHeaderSearchSubmit}
        lightTheme={adminLightTheme}
        onToggleLightTheme={() => setAdminLightTheme((prev) => !prev)}
        onSignOut={handleSignOut}
      >
        <h2 className="sr-only">Admin Operations Workspace</h2>
        {catalog.payment_settings &&
          (!catalog.payment_settings.bank_name ||
            !catalog.payment_settings.account_number ||
            !catalog.payment_settings.ifsc_code) &&
          activeSection === 'overview' &&
          (role === 'super_admin' || role === 'admin') && (
            <AdminNotice variant="warning">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  <strong>Bank Account Details Pending:</strong> Set the official Bank Name, Account Number &amp; IFSC Code so participants can transfer fees and submit UTRs.
                </span>
                {role === 'super_admin' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="self-start sm:self-auto shrink-0"
                    onClick={() => handleSelectSection('competitions')}
                  >
                    Configure Bank Account →
                  </Button>
                )}
              </div>
            </AdminNotice>
          )}
        {requireRecommendedMfa && !mfaEnrolled && activeSection === 'overview' && (
          <AdminNotice variant="warning">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span>
                <strong>Recommended Security Action:</strong> Enroll a TOTP authenticator app for your privileged{' '}
                <code className="rounded bg-background/60 px-1 py-0.5 text-xs">{role}</code> account.
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="self-start sm:self-auto shrink-0"
                onClick={() => handleSelectSection('security')}
              >
                <Lock className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Configure MFA
              </Button>
            </div>
          </AdminNotice>
        )}

        {role === 'coordinator' && activeSection !== 'security' ? (
          <Card className="min-w-0">
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-lg">Coordinator Arena Roster</CardTitle>
                <CardDescription>
                  Restricted strictly to competitions assigned by Super Admin.
                </CardDescription>
              </div>
              <div className="w-full sm:w-64">
                <select
                  aria-label="Filter by assigned competition"
                  className="admin-select"
                  value={coordCompFilter}
                  onChange={(e) => {
                    setCoordCompFilter(e.target.value);
                    setCoordPage(1);
                  }}
                >
                  <option value="">All Assigned Competitions</option>
                  {coordAssignedCompetitions.map((cid) => {
                    const comp = competitionsList.find((c) => c.id === cid);
                    return <option key={cid} value={cid}>{comp?.title || cid}</option>;
                  })}
                </select>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {loading ? (
                <TableLoadingSkeleton />
              ) : (
                <div className={TABLE_WRAPPER_CLASS}>
                  <table className={TABLE_CLASS} aria-label="Coordinator assigned arena registrations">
                    <thead className={THEAD_CLASS}>
                      <tr>
                        <th scope="col" className={TH_CLASS}>Pass Code</th>
                        <th scope="col" className={TH_CLASS}>Delegate</th>
                        <th scope="col" className={TH_CLASS}>College</th>
                        <th scope="col" className={TH_CLASS}>Phone</th>
                        <th scope="col" className={TH_CLASS}>Primary Arena</th>
                        <th scope="col" className={TH_CLASS}>Team</th>
                        <th scope="col" className={TH_CLASS}>Status</th>
                      </tr>
                    </thead>
                    <tbody className={TBODY_CLASS}>
                      {(coordData.registrations || []).map((r) => (
                        <tr key={r.id} className={ROW_HOVER_CLASS}>
                          <td className={`${TD_CLASS} font-mono text-xs font-medium`}>{r.pass_code}</td>
                          <td className={`${TD_CLASS} font-medium`}>{r.full_name}</td>
                          <td className={`${TD_CLASS} text-muted-foreground`}>
                            {r.college}
                            {r.year_of_study ? ` • ${r.year_of_study}` : ''}
                          </td>
                          <td className={`${TD_CLASS} tabular-nums`}>{r.phone}</td>
                          <td className={TD_CLASS}>{r.primary_competition?.title || r.primary_arena_id}</td>
                          <td className={`${TD_CLASS} tabular-nums`}>{r.team_size}</td>
                          <td className={TD_CLASS}>
                            <Badge variant={getStatusBadgeVariant(r.status)}>{r.status}</Badge>
                          </td>
                        </tr>
                      ))}
                      {coordData.registrations?.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-sm text-muted-foreground">
                            No registrations found for your assigned competitions.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  Page {coordData.pagination?.page || coordPage} of {coordData.pagination?.total_pages || 1} ({coordData.pagination?.total ?? 0} total)
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={loading || (coordData.pagination?.page || coordPage) <= 1}
                    onClick={() => setCoordPage((p) => Math.max(1, p - 1))}
                  >
                    Prev
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={loading || (coordData.pagination?.page || coordPage) >= (coordData.pagination?.total_pages || 1)}
                    onClick={() => setCoordPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ) : (
          <>
            {!currentRegistrationOpen &&
              activeSection === 'overview' &&
              (role === 'admin' || role === 'super_admin') && (
                <AdminNotice variant="warning">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <span>
                      <strong>Registrations Paused:</strong> Public account sign-up and new team registrations are currently showing &ldquo;Registrations open soon&rdquo;.
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="self-start sm:self-auto shrink-0"
                      onClick={() => handleSelectSection('settings')}
                    >
                      Open Settings →
                    </Button>
                  </div>
                </AdminNotice>
              )}

            {(activeSection === 'overview' || activeSection === 'registrations') && (
                <Card className="min-w-0">
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-lg">Registrations &amp; UTR Verification</CardTitle>
                        <CardDescription>
                          Filter delegates, export sanitized CSV rosters, and reconcile 12-digit UTR submissions against bank statements.
                        </CardDescription>
                      </div>
                      {Number(summary?.pending_verification || 0) > 0 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleSelectSection('pending-verification')}
                        >
                          Pending Verification Queue ({summary.pending_verification}) →
                        </Button>
                      )}
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    <div className="grid gap-3 md:grid-cols-12">
                      <div className="md:col-span-3">
                        <select
                          aria-label="Filter by registration status"
                          className="admin-select"
                          value={filters.status}
                          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value, page: 1 }))}
                        >
                          <option value="">All Statuses</option>
                          <option value="PENDING_VERIFICATION">Pending Verification</option>
                          <option value="PENDING_PAYMENT">Pending Payment</option>
                          <option value="VERIFIED">Verified</option>
                          <option value="REJECTED">Rejected</option>
                          <option value="REFUND_REVIEW">Refund Review</option>
                          <option value="REFUNDED">Refunded</option>
                        </select>
                      </div>
                      <div className="md:col-span-3">
                        <select
                          aria-label="Filter by competition"
                          className="admin-select"
                          value={filters.competition_id}
                          onChange={(e) => setFilters((f) => ({ ...f, competition_id: e.target.value, page: 1 }))}
                        >
                          <option value="">All Competitions</option>
                          {competitionsList.map((c) => (
                            <option key={c.id} value={c.id}>{c.title}</option>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-4">
                        <Input
                          aria-label="Search registrations"
                          placeholder="Search name, team name, pass code, phone, college..."
                          value={searchInput}
                          onChange={(e) => setSearchInput(e.target.value)}
                        />
                      </div>
                      <div className="md:col-span-2 flex">
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full gap-1.5"
                          disabled={isBusy('export_csv')}
                          onClick={handleExportCsv}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isBusy('export_csv') ? 'Exporting...' : 'Export CSV'}</span>
                        </Button>
                      </div>
                    </div>

                    {loading ? (
                      <TableLoadingSkeleton />
                    ) : (
                      <div className={TABLE_WRAPPER_CLASS}>
                        <table className={TABLE_CLASS} aria-label="Delegate registrations and UTR verification queue">
                          <thead className={THEAD_CLASS}>
                            <tr>
                              <th scope="col" className={TH_CLASS}>Pass Code</th>
                              <th scope="col" className={TH_CLASS}>Delegate</th>
                              <th scope="col" className={TH_CLASS}>Arena</th>
                              <th scope="col" className={TH_CLASS}>Total</th>
                              <th scope="col" className={TH_CLASS}>UTR</th>
                              <th scope="col" className={TH_CLASS}>Status</th>
                              <th scope="col" className={TH_CLASS}>Action</th>
                            </tr>
                          </thead>
                          <tbody className={TBODY_CLASS}>
                            {adminRegs.map((reg) => {
                              const payments = sortPaymentsNewestFirst(reg.payments);
                              const latestPay = payments[0] || null;
                              return (
                                <tr key={reg.id} className={ROW_HOVER_CLASS}>
                                  <td className={`${TD_CLASS} font-mono text-xs font-medium`}>{reg.pass_code}</td>
                                  <td className={TD_CLASS}>
                                    <div className="font-semibold text-foreground">{reg.full_name}</div>
                                    {reg.team_name && (
                                      <div className="text-xs font-medium text-primary">Team: {reg.team_name}</div>
                                    )}
                                    <div className="text-xs text-muted-foreground">
                                      {reg.phone} • {reg.college}
                                      {reg.year_of_study || reg.profile?.year_of_study
                                        ? ` • ${reg.year_of_study || reg.profile?.year_of_study}`
                                        : ''}
                                    </div>
                                  </td>
                                  <td className={TD_CLASS}>{reg.primary_competition?.title || reg.primary_arena_id}</td>
                                  <td className={`${TD_CLASS} font-semibold tabular-nums text-foreground`}>
                                    ₹{reg.computed_total_inr}
                                  </td>
                                  <td className={`${TD_CLASS} font-mono text-xs`}>
                                    {latestPay?.utr_number || '—'}
                                  </td>
                                  <td className={TD_CLASS}>
                                    <Badge variant={getStatusBadgeVariant(reg.status)}>{reg.status}</Badge>
                                  </td>
                                  <td className={TD_CLASS}>
                                      <Button
                                        type="button"
                                        size="sm"
                                        aria-label={`Inspect ${reg.pass_code}`}
                                        onClick={() =>
                                          openVerifySheet({
                                            reg: { ...reg, payments },
                                            amount: reg.computed_total_inr ?? '',
                                          })
                                        }
                                      >
                                        Inspect
                                      </Button>
                                  </td>
                                </tr>
                              );
                            })}
                            {adminRegs.length === 0 && (
                              <tr>
                                <td colSpan={7} className="px-4 py-8 text-center text-sm text-muted-foreground">
                                  No matching registrations.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="tabular-nums">
                        Page {pagination.page} of {pagination.total_pages} ({pagination.total} total)
                      </span>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={loading || pagination.page <= 1}
                          onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
                        >
                          Prev
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={loading || pagination.page >= pagination.total_pages}
                          onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

            {activeSection === 'pending-verification' && (
              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle className="text-lg">Payment UTR Verification Queue</CardTitle>
                  <CardDescription>
                    Dedicated pending queue filtered server-side by PENDING_VERIFICATION with independent pagination so pending payments are never hidden behind newer records.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 md:grid-cols-12">
                    <div className="md:col-span-4">
                      <select
                        aria-label="Filter pending by competition"
                        className="admin-select"
                        value={pendingFilters.competition_id}
                        onChange={(e) => setPendingFilters((f) => ({ ...f, competition_id: e.target.value, page: 1 }))}
                      >
                        <option value="">All Competitions</option>
                        {competitionsList.map((c) => (
                          <option key={c.id} value={c.id}>{c.title}</option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-6">
                      <Input
                        aria-label="Search pending payments"
                        placeholder="Search name, team name, pass code, phone, college..."
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                      />
                    </div>
                    <div className="md:col-span-2 flex">
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full gap-1.5"
                        disabled={pendingLoading}
                        onClick={() => void loadPendingRegs()}
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${pendingLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                        <span>{pendingLoading ? 'Loading...' : 'Refresh'}</span>
                      </Button>
                    </div>
                  </div>

                  {pendingError && (
                    <AdminNotice variant="error" onDismiss={() => setPendingError('')}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>{pendingError}</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={pendingLoading}
                          onClick={() => void loadPendingRegs()}
                        >
                          Retry
                        </Button>
                      </div>
                    </AdminNotice>
                  )}

                  {pendingLoading ? (
                    <TableLoadingSkeleton />
                  ) : (
                    <div className={TABLE_WRAPPER_CLASS}>
                      <table className={TABLE_CLASS} aria-label="Pending payment UTR verification queue">
                        <thead className={THEAD_CLASS}>
                          <tr>
                            <th scope="col" className={TH_CLASS}>Pass Code</th>
                            <th scope="col" className={TH_CLASS}>Delegate</th>
                            <th scope="col" className={TH_CLASS}>Arena</th>
                            <th scope="col" className={TH_CLASS}>Total</th>
                            <th scope="col" className={TH_CLASS}>UTR</th>
                            <th scope="col" className={TH_CLASS}>Status</th>
                            <th scope="col" className={TH_CLASS}>Action</th>
                          </tr>
                        </thead>
                        <tbody className={TBODY_CLASS}>
                          {pendingRegs.map((reg) => {
                            const payments = sortPaymentsNewestFirst(reg.payments);
                            const latestPay = payments[0] || null;
                            return (
                              <tr key={reg.id} className={ROW_HOVER_CLASS}>
                                <td className={`${TD_CLASS} font-mono text-xs font-medium`}>{reg.pass_code}</td>
                                <td className={TD_CLASS}>
                                  <div className="font-semibold text-foreground">{reg.full_name}</div>
                                  {reg.team_name && (
                                    <div className="text-xs font-medium text-primary">Team: {reg.team_name}</div>
                                  )}
                                  <div className="text-xs text-muted-foreground">
                                    {reg.phone} • {reg.college}
                                    {reg.year_of_study || reg.profile?.year_of_study
                                      ? ` • ${reg.year_of_study || reg.profile?.year_of_study}`
                                      : ''}
                                  </div>
                                </td>
                                <td className={TD_CLASS}>{reg.primary_competition?.title || reg.primary_arena_id}</td>
                                <td className={`${TD_CLASS} font-semibold tabular-nums text-foreground`}>
                                  ₹{reg.computed_total_inr}
                                </td>
                                <td className={`${TD_CLASS} font-mono text-xs`}>
                                  {latestPay?.utr_number || '—'}
                                </td>
                                <td className={TD_CLASS}>
                                  <Badge variant={getStatusBadgeVariant(reg.status)}>{reg.status}</Badge>
                                </td>
                                <td className={TD_CLASS}>
                                  <Button
                                    type="button"
                                    size="sm"
                                    aria-label={`Inspect pending ${reg.pass_code}`}
                                    onClick={() =>
                                      openVerifySheet({
                                        reg: { ...reg, payments },
                                        amount: reg.computed_total_inr ?? '',
                                      })
                                    }
                                  >
                                    Inspect
                                  </Button>
                                </td>
                              </tr>
                            );
                          })}
                          {pendingRegs.length === 0 && (
                            <tr>
                              <td colSpan={7} className="px-4 py-8 text-center text-sm text-muted-foreground">
                                No pending payment verifications in this queue.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      Page {pendingPagination.page} of {pendingPagination.total_pages} ({pendingPagination.total} total)
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pendingLoading || pendingPagination.page <= 1}
                        onClick={() => setPendingFilters((f) => ({ ...f, page: Math.max(1, f.page - 1) }))}
                      >
                        Prev
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pendingLoading || pendingPagination.page >= pendingPagination.total_pages}
                        onClick={() => setPendingFilters((f) => ({ ...f, page: f.page + 1 }))}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {(activeSection === 'registrations' || activeSection === 'pending-verification') && (() => {
              const activeLeaderAccomList =
                activeSection === 'pending-verification' ? pendingLeaderAccomPayments : leaderAccomPayments;
              const activeMemberPayList =
                activeSection === 'pending-verification' ? pendingMemberPayments : memberPayments;
              const leaderAccomById = new Map();
              for (const r of [
                ...activeLeaderAccomList,
                ...(activeSection === 'pending-verification' ? pendingRegs : adminRegs),
              ]) {
                if (r?.id && !leaderAccomById.has(r.id)) {
                  leaderAccomById.set(r.id, r);
                }
              }
              const accomRows = [
                ...Array.from(leaderAccomById.values())
                  .filter(
                    (r) =>
                      r.accommodation_payment_mode === 'individual' &&
                      r.leader_accommodation_payment_status &&
                      r.leader_accommodation_payment_status !== 'not_required',
                  )
                  .map((r) => ({
                    key: `leader:${r.id}`,
                    target_type: 'leader',
                    target_id: r.id,
                    pass_code: r.pass_code,
                    full_name: `${r.full_name} (Leader)`,
                    roll_number: r.roll_number || '—',
                    email: r.profile?.email || '',
                    choice_label: formatAccommodationChoiceLabel(r.leader_wants_mess, r.leader_wants_stay, r.accommodation_id),
                    fee_inr: Number(r.leader_accommodation_fee_inr ?? 0),
                    utr_number: r.leader_accommodation_utr_number || '',
                    status: r.leader_accommodation_payment_status || 'not_required',
                    rejection_reason: r.leader_accommodation_rejection_reason || '',
                    screenshot_url: r.leader_accommodation_screenshot_url || '',
                  })),
                ...activeMemberPayList
                  .filter((m) => m.accommodation_payment_status && m.accommodation_payment_status !== 'not_required')
                  .map((m) => ({
                    key: `member:${m.id}`,
                    target_type: 'member',
                    target_id: m.id,
                    pass_code: m.registration?.pass_code || '—',
                    full_name: m.full_name,
                    roll_number: m.roll_number || '—',
                    email: m.profile?.email || '',
                    choice_label: formatAccommodationChoiceLabel(m.wants_mess, m.wants_stay, m.accommodation_id || 'none'),
                    fee_inr: Number(m.accommodation_fee_inr ?? 0),
                    utr_number: m.accommodation_utr_number || '',
                    status: m.accommodation_payment_status || 'not_required',
                    rejection_reason: m.accommodation_rejection_reason || '',
                    screenshot_url: m.accommodation_screenshot_url || '',
                  })),
              ].filter((row) =>
                activeSection === 'pending-verification' ? row.status === 'submitted' : true,
              );

              if (accomRows.length === 0) return null;

              return (
                <Card className="min-w-0">
                  <CardHeader>
                    <CardTitle className="text-lg">Stay &amp; Mess Payments (Individual)</CardTitle>
                    <CardDescription>
                      Per-person stay and mess payments submitted separately by leaders or team members.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className={TABLE_WRAPPER_CLASS}>
                      <table className={TABLE_CLASS} aria-label="Individual stay and mess payments">
                        <thead className={THEAD_CLASS}>
                          <tr>
                            <th scope="col" className={TH_CLASS}>Team Code</th>
                            <th scope="col" className={TH_CLASS}>Delegate</th>
                            <th scope="col" className={TH_CLASS}>Choice</th>
                            <th scope="col" className={TH_CLASS}>Fee</th>
                            <th scope="col" className={TH_CLASS}>UTR</th>
                            <th scope="col" className={TH_CLASS}>Status</th>
                            <th scope="col" className={TH_CLASS}>Action</th>
                          </tr>
                        </thead>
                        <tbody className={TBODY_CLASS}>
                          {accomRows.map((row) => (
                            <tr key={row.key} className={ROW_HOVER_CLASS}>
                              <td className={`${TD_CLASS} font-mono text-xs font-medium`}>{row.pass_code}</td>
                              <td className={TD_CLASS}>
                                <div className="font-semibold text-foreground">{row.full_name}</div>
                                <div className="text-xs text-muted-foreground">{row.roll_number} • {row.email}</div>
                              </td>
                              <td className={TD_CLASS}>{row.choice_label}</td>
                              <td className={`${TD_CLASS} font-semibold tabular-nums`}>₹{row.fee_inr}</td>
                              <td className={`${TD_CLASS} font-mono text-xs`}>{row.utr_number || '—'}</td>
                              <td className={TD_CLASS}>
                                <Badge variant={row.status === 'verified' ? 'default' : row.status === 'rejected' ? 'destructive' : 'secondary'}>
                                  {getAccommodationStatusMeta(row.status).label}
                                </Badge>
                              </td>
                              <td className={TD_CLASS}>
                                <Button
                                  type="button"
                                  size="sm"
                                  aria-label={`Inspect stay/mess payment ${row.pass_code}`}
                                  onClick={() =>
                                    openVerifySheet({
                                      accomPay: row,
                                      amount: row.fee_inr ?? '',
                                    })
                                  }
                                >
                                  Inspect
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              );
            })()}

            {(activeSection === 'registrations' || activeSection === 'pending-verification') &&
              (activeSection === 'pending-verification' ? pendingMemberPayments : memberPayments).length > 0 && (
                <Card className="min-w-0">
                  <CardHeader>
                    <CardTitle className="text-lg">Team Join Pass Payments</CardTitle>
                    <CardDescription>
                      Reconcile pass fees paid by teammates joining existing team codes (first-team vs repeat-team tier).
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className={TABLE_WRAPPER_CLASS}>
                      <table className={TABLE_CLASS} aria-label="Team join member payments">
                        <thead className={THEAD_CLASS}>
                          <tr>
                            <th scope="col" className={TH_CLASS}>Team Code</th>
                            <th scope="col" className={TH_CLASS}>Member</th>
                            <th scope="col" className={TH_CLASS}>Stay Plan</th>
                            <th scope="col" className={TH_CLASS}>Fee</th>
                            <th scope="col" className={TH_CLASS}>UTR</th>
                            <th scope="col" className={TH_CLASS}>Status</th>
                            <th scope="col" className={TH_CLASS}>Action</th>
                          </tr>
                        </thead>
                        <tbody className={TBODY_CLASS}>
                          {(activeSection === 'pending-verification' ? pendingMemberPayments : memberPayments)
                            .filter((m) =>
                              activeSection === 'pending-verification'
                                ? m.payment_status === 'PENDING_VERIFICATION' || m.payment_status === 'REFUND_REVIEW'
                                : !filters.status || m.payment_status === filters.status,
                            )
                            .map((m) => (
                              <tr key={m.id} className={ROW_HOVER_CLASS}>
                                <td className={`${TD_CLASS} font-mono text-xs font-medium`}>
                                  {m.registration?.pass_code || '—'}
                                </td>
                                <td className={TD_CLASS}>
                                  <div className="font-semibold text-foreground">{m.full_name}</div>
                                  <div className="text-xs text-muted-foreground">
                                    {m.roll_number || '—'}
                                    {m.profile?.year_of_study ? ` • ${m.profile.year_of_study}` : ''} • {m.profile?.email || ''}
                                  </div>
                                </td>
                                <td className={`${TD_CLASS} text-xs`}>
                                  {formatStayWithDays(m.accommodation_id, m.accommodation_days)}
                                </td>
                                <td className={`${TD_CLASS} font-semibold tabular-nums text-foreground`}>
                                  <div>₹{m.fee_inr}</div>
                                  {Number(m.accommodation_fee_snapshot_inr ?? 0) > 0 && (
                                    <div className="text-[11px] font-normal text-muted-foreground">
                                      Event ₹{m.event_fee_snapshot_inr ?? Math.max(0, Number(m.fee_inr || 0) - Number(m.accommodation_fee_snapshot_inr || 0))} + Stay ₹{m.accommodation_fee_snapshot_inr}
                                    </div>
                                  )}
                                </td>
                                <td className={`${TD_CLASS} font-mono text-xs`}>
                                  {m.utr_number || '—'}
                                </td>
                                <td className={TD_CLASS}>
                                  <Badge variant={getStatusBadgeVariant(m.payment_status)}>{m.payment_status}</Badge>
                                </td>
                                <td className={TD_CLASS}>
                                  <Button
                                    type="button"
                                    size="sm"
                                    aria-label={`Inspect join payment ${m.registration?.pass_code || m.id}`}
                                    onClick={() =>
                                      openVerifySheet({
                                        memberPay: m,
                                        amount: m.fee_inr ?? '',
                                      })
                                    }
                                  >
                                    Inspect
                                  </Button>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              )}

            {activeSection === 'competitions' && (
              <div className="space-y-6">
                <Card className="min-w-0">
                  <CardHeader>
                    <CardTitle className="text-lg">Institutional Bank Account Details</CardTitle>
                    <CardDescription>
                      Official bank account displayed to participants at checkout &amp; dashboard for NEFT / IMPS / RTGS / UPI-to-Bank transfers. UTR submissions unlock as soon as all three fields are configured.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {bankError && <AdminNotice variant="error" onDismiss={() => setBankError('')}>{bankError}</AdminNotice>}
                    {bankMsg && (
                      <AdminNotice variant="success" autoFadeMs={4500} nonce={bankMsgNonce} onDismiss={() => setBankMsg('')}>
                        {bankMsg}
                      </AdminNotice>
                    )}

                    {role === 'super_admin' ? (
                      <form onSubmit={handleSaveBankSettings} className="grid gap-4 rounded-lg border border-border bg-muted/30 p-4 md:grid-cols-12 items-end">
                        <div className="space-y-1.5 md:col-span-4">
                          <Label htmlFor="admin-bank-name">Bank Name *</Label>
                          <Input
                            id="admin-bank-name"
                            type="text"
                            required
                            minLength={2}
                            maxLength={120}
                            placeholder="e.g. State Bank of India"
                            value={bankForm.bank_name}
                            onChange={(e) => setBankForm((b) => ({ ...b, bank_name: e.target.value }))}
                          />
                        </div>
                        <div className="space-y-1.5 md:col-span-4">
                          <Label htmlFor="admin-account-number">Account Number *</Label>
                          <Input
                            id="admin-account-number"
                            type="text"
                            inputMode="numeric"
                            required
                            minLength={6}
                            maxLength={24}
                            placeholder="Digits only (6–24 digits)"
                            value={bankForm.account_number}
                            onChange={(e) =>
                              setBankForm((b) => ({
                                ...b,
                                account_number: e.target.value.replace(/\D/g, '').slice(0, 24),
                              }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5 md:col-span-2">
                          <Label htmlFor="admin-ifsc-code">IFSC Code *</Label>
                          <Input
                            id="admin-ifsc-code"
                            type="text"
                            required
                            maxLength={11}
                            placeholder="e.g. SBIN0001234"
                            className="font-mono uppercase"
                            value={bankForm.ifsc_code}
                            onChange={(e) =>
                              setBankForm((b) => ({
                                ...b,
                                ifsc_code: e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 11),
                              }))
                            }
                          />
                        </div>
                        <div className="md:col-span-2 flex flex-wrap gap-2">
                          <Button type="submit" disabled={isBusy('save_bank_settings')} className="w-full">
                            {isBusy('save_bank_settings') ? 'Saving...' : 'Save Bank Details'}
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <AdminNotice variant="info">
                        {catalog.payment_settings?.bank_name && catalog.payment_settings?.account_number && catalog.payment_settings?.ifsc_code
                          ? `Active Bank: ${catalog.payment_settings.bank_name} · A/C ${catalog.payment_settings.account_number} · IFSC ${catalog.payment_settings.ifsc_code}. Only Super Admin can update bank details.`
                          : 'Institutional bank details are not yet configured. Only Super Admin can set bank details.'}
                      </AdminNotice>
                    )}

                    {catalog.payment_settings?.bank_name &&
                      catalog.payment_settings?.account_number &&
                      catalog.payment_settings?.ifsc_code && (
                        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-card px-4 py-3 text-xs">
                          <Badge variant="success">Live for Participants</Badge>
                          <span>
                            <span className="text-muted-foreground">Bank:</span>{' '}
                            <strong className="text-foreground">{catalog.payment_settings.bank_name}</strong>
                          </span>
                          <span>
                            <span className="text-muted-foreground">A/C No:</span>{' '}
                            <code className="font-mono font-semibold text-foreground">{catalog.payment_settings.account_number}</code>
                          </span>
                          <span>
                            <span className="text-muted-foreground">IFSC:</span>{' '}
                            <code className="font-mono font-semibold text-foreground">{catalog.payment_settings.ifsc_code}</code>
                          </span>
                        </div>
                      )}
                  </CardContent>
                </Card>

                <Card className="min-w-0">
                  <CardHeader>
                    <CardTitle className="text-lg">Global Registration &amp; Team Pass Pricing</CardTitle>
                    <CardDescription>
                      Unified entry pricing across all competitions (no individual competition fees). First Pass Fee applies until the user&apos;s first payment is VERIFIED on their profile; once verified, Repeat Pass Fee applies to every subsequent registration or team join.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {tariffError && <AdminNotice variant="error" onDismiss={() => setTariffError('')}>{tariffError}</AdminNotice>}
                    {tariffMsg && (
                      <AdminNotice variant="success" autoFadeMs={4500} nonce={tariffMsgNonce} onDismiss={() => setTariffMsg('')}>
                        {tariffMsg}
                      </AdminNotice>
                    )}

                    {role === 'super_admin' ? (
                      <form onSubmit={handleSavePricingSettings} className="grid gap-4 rounded-lg border border-border bg-muted/30 p-4 md:grid-cols-12 items-end">
                        <div className="space-y-1.5 md:col-span-4">
                          <Label htmlFor="admin-first-team-fee">First Pass Fee (INR) — New Reg / Team Join</Label>
                          <Input
                            id="admin-first-team-fee"
                            type="number"
                            min={0}
                            max={50000}
                            step={1}
                            required
                            value={pricingForm.first_team_fee_inr}
                            onChange={(e) =>
                              setPricingForm((p) => ({ ...p, first_team_fee_inr: e.target.value }))
                            }
                          />
                        </div>
                        <div className="space-y-1.5 md:col-span-4">
                          <Label htmlFor="admin-repeat-team-fee">Repeat Pass Fee (INR) — After 1st Payment</Label>
                          <Input
                            id="admin-repeat-team-fee"
                            type="number"
                            min={0}
                            max={50000}
                            step={1}
                            required
                            value={pricingForm.repeat_team_fee_inr}
                            onChange={(e) =>
                              setPricingForm((p) => ({ ...p, repeat_team_fee_inr: e.target.value }))
                            }
                          />
                        </div>
                        <div className="md:col-span-4 flex flex-wrap gap-2">
                          <Button type="submit" disabled={isBusy('save_team_pricing')} className="flex-1">
                            {isBusy('save_team_pricing') ? 'Saving...' : 'Save Pass Pricing'}
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <AdminNotice variant="info">
                        Current Pass Rates: First Pass ₹{catalog.pricing_settings?.first_team_fee_inr ?? 250} · Repeat Pass ₹{catalog.pricing_settings?.repeat_team_fee_inr ?? 100}. Only Super Admin can modify pricing.
                      </AdminNotice>
                    )}

                    <div className={TABLE_WRAPPER_CLASS}>
                      <table className={TABLE_CLASS} aria-label="Team pass pricing tiers">
                        <thead className={THEAD_CLASS}>
                          <tr>
                            <th scope="col" className={TH_CLASS}>Tier</th>
                            <th scope="col" className={TH_CLASS}>Applies To</th>
                            <th scope="col" className={TH_CLASS}>Pass Fee (INR)</th>
                          </tr>
                        </thead>
                        <tbody className={TBODY_CLASS}>
                          <tr className={ROW_HOVER_CLASS}>
                            <td className={`${TD_CLASS} font-medium`}>First Pass (Default ₹250)</td>
                            <td className={TD_CLASS}>New registrations &amp; team joins while user&apos;s profile has not verified its first pass</td>
                            <td className={`${TD_CLASS} font-semibold tabular-nums text-foreground`}>
                              ₹{catalog.pricing_settings?.first_team_fee_inr ?? 250}
                            </td>
                          </tr>
                          <tr className={ROW_HOVER_CLASS}>
                            <td className={`${TD_CLASS} font-medium`}>Repeat Pass (Default ₹100)</td>
                            <td className={TD_CLASS}>Every subsequent registration or team join once the user&apos;s first pass payment is VERIFIED</td>
                            <td className={`${TD_CLASS} font-semibold tabular-nums text-foreground`}>
                              ₹{catalog.pricing_settings?.repeat_team_fee_inr ?? 100}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>

                <Card className="min-w-0">
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-lg">Competitions &amp; Arenas</CardTitle>
                        <CardDescription>
                          Edit title, category, description, prizes, team size limits, venue, schedule, coordinators, FAQs, and availability for every TECHNORITI &apos;27 arena.
                        </CardDescription>
                      </div>
                      <Badge variant={currentPrizesVisible ? 'success' : 'secondary'}>
                        Public Prizes: {currentPrizesVisible ? 'Shown' : 'Hidden'}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {!currentPrizesVisible && (
                      <AdminNotice variant="info">
                        Public prize pools and 1st/2nd/3rd award breakdowns are currently <strong>HIDDEN</strong> across all public pages. Draft prize values edited below stay private until you enable <strong>Public Prize Pool &amp; Awards Visibility</strong> in Settings.
                      </AdminNotice>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <Input
                        type="search"
                        aria-label="Filter competitions"
                        placeholder="Search events by title, category, or venue..."
                        className="max-w-sm"
                        value={compSearch}
                        onChange={(e) => setCompSearch(e.target.value)}
                      />
                    </div>
                    <div className={TABLE_WRAPPER_CLASS}>
                      <table className={TABLE_CLASS} aria-label="Competitions catalog and schedule">
                        <thead className={THEAD_CLASS}>
                          <tr>
                            <th scope="col" className={TH_CLASS}>#</th>
                            <th scope="col" className={TH_CLASS}>Title &amp; Category</th>
                            <th scope="col" className={TH_CLASS}>Prize Pool</th>
                            <th scope="col" className={TH_CLASS}>Venue &amp; Timing</th>
                            <th scope="col" className={TH_CLASS}>Team Limits</th>
                            <th scope="col" className={TH_CLASS}>Status</th>
                            <th scope="col" className={TH_CLASS}>Action</th>
                          </tr>
                        </thead>
                        <tbody className={TBODY_CLASS}>
                          {catalog.competitions
                            .filter((c) => {
                              const q = compSearch.trim().toLowerCase();
                              if (!q) return true;
                              return (
                                String(c.title || '').toLowerCase().includes(q) ||
                                String(c.category || '').toLowerCase().includes(q) ||
                                String(c.venue || '').toLowerCase().includes(q)
                              );
                            })
                            .map((c) => (
                            <tr key={c.id} className={ROW_HOVER_CLASS}>
                              <td className={`${TD_CLASS} tabular-nums text-muted-foreground`}>{c.num_id}</td>
                              <td className={TD_CLASS}>
                                <div className="font-medium">{c.title}</div>
                                <div className="text-xs text-muted-foreground">{c.category || c.category_id || '—'}</div>
                              </td>
                              <td className={`${TD_CLASS} whitespace-nowrap font-medium`}>
                                {c.prize_pool || 'TBA'}
                              </td>
                              <td className={`${TD_CLASS} text-muted-foreground`}>
                                <div>{c.venue || '—'}</div>
                                <div className="text-xs">{[c.event_date, c.event_time].filter(Boolean).join(' • ') || 'TBA'}</div>
                              </td>
                              <td className={`${TD_CLASS} tabular-nums`}>{c.min_team_size}–{c.max_team_size}</td>
                              <td className={TD_CLASS}>
                                <div className="flex flex-wrap gap-1.5">
                                  <Badge variant={c.is_active ? 'success' : 'secondary'}>
                                    {c.is_active ? 'Reg Active' : 'Reg Paused'}
                                  </Badge>
                                  <Badge variant={c.is_visible !== false ? 'outline' : 'secondary'}>
                                    {c.is_visible !== false ? 'Visible' : 'Hidden'}
                                  </Badge>
                                </div>
                              </td>
                              <td className={TD_CLASS}>
                                <div className="flex flex-wrap gap-2">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    aria-label={`Edit ${c.title}`}
                                    onClick={() => openCompetitionEditor(c)}
                                  >
                                    Edit
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    aria-label={`${c.is_active ? 'Disable' : 'Enable'} ${c.title}`}
                                    disabled={isBusy(`toggle_comp_${c.id}`)}
                                    onClick={() => handleToggleCompetitionField(c, 'is_active')}
                                  >
                                    {isBusy(`toggle_comp_${c.id}`) ? 'Updating...' : c.is_active ? 'Pause Reg' : 'Open Reg'}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    aria-label={`${c.is_visible !== false ? 'Hide' : 'Show'} ${c.title} publicly`}
                                    disabled={isBusy(`toggle_comp_visible_${c.id}`)}
                                    onClick={() => handleToggleCompetitionField(c, 'is_visible')}
                                  >
                                    {isBusy(`toggle_comp_visible_${c.id}`) ? 'Updating...' : c.is_visible !== false ? 'Hide' : 'Show'}
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                          {catalog.competitions.length === 0 && (
                            <tr>
                              <td colSpan={7} className="px-4 py-8 text-center text-sm text-muted-foreground">
                                No competition records loaded yet.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>

                {catalog.accommodation_plans?.length > 0 && (
                  <Card className="min-w-0">
                    <CardHeader>
                      <CardTitle className="text-lg">Accommodation Plans</CardTitle>
                      <CardDescription>
                        Server-enforced institutional lodging and mess pricing plans.
                        {role === 'super_admin' ? ' Super Admin may edit tariffs or enable/pause plan availability.' : ''}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className={TABLE_WRAPPER_CLASS}>
                        <table className={TABLE_CLASS} aria-label="Accommodation pricing plans">
                          <thead className={THEAD_CLASS}>
                            <tr>
                              <th scope="col" className={TH_CLASS}>Plan ID</th>
                              <th scope="col" className={TH_CLASS}>Name</th>
                              <th scope="col" className={TH_CLASS}>Tariff / Person / Day</th>
                              <th scope="col" className={TH_CLASS}>Status</th>
                              {role === 'super_admin' && <th scope="col" className={TH_CLASS}>Action</th>}
                            </tr>
                          </thead>
                          <tbody className={TBODY_CLASS}>
                            {catalog.accommodation_plans.map((plan) => (
                              <tr key={plan.id} className={ROW_HOVER_CLASS}>
                                <td className={`${TD_CLASS} font-mono text-xs`}>{plan.id}</td>
                                <td className={`${TD_CLASS} font-medium`}>{plan.name}</td>
                                <td className={`${TD_CLASS} font-semibold tabular-nums text-foreground`}>
                                  ₹{plan.price_per_person_inr} / day
                                </td>
                                <td className={TD_CLASS}>
                                  <Badge variant={plan.is_active ? 'success' : 'secondary'}>
                                    {plan.is_active ? 'Active' : 'Paused'}
                                  </Badge>
                                </td>
                                {role === 'super_admin' && (
                                  <td className={TD_CLASS}>
                                    <div className="flex flex-wrap gap-2">
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        aria-label={`Edit ${plan.name}`}
                                        onClick={() => {
                                          setCatalogSaveError('');
                                          setEditingComp(null);
                                          setEditingAccom({
                                            id: plan.id,
                                            name: plan.name,
                                            price_per_person_inr: plan.price_per_person_inr ?? 0,
                                          });
                                        }}
                                      >
                                        Edit
                                      </Button>
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        aria-label={`${plan.is_active ? 'Disable' : 'Enable'} ${plan.name}`}
                                        disabled={isBusy(`toggle_accom_${plan.id}`)}
                                        onClick={() => handleToggleAccommodation(plan)}
                                      >
                                        {isBusy(`toggle_accom_${plan.id}`)
                                          ? 'Updating...'
                                          : plan.is_active
                                            ? 'Disable'
                                            : 'Enable'}
                                      </Button>
                                    </div>
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}

            {activeSection === 'documents' && (
              <div className="space-y-6">
                <Card className="min-w-0">
                  <CardHeader>
                    <CardTitle className="text-lg">Publish Notice or Official File</CardTitle>
                    <CardDescription>
                      Upload brochures, competition rulebooks, circulars, or text notices directly to Supabase Storage so they appear live on the Downloads Center page. Both Admins and Super Admins can publish or manage notices.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {docError && (
                      <AdminNotice variant="error" onDismiss={() => setDocError('')}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>{docError}</span>
                          {uploadedDocMeta && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isBusy('publish_doc')}
                              onClick={() => void handlePublishDocument()}
                            >
                              Retry Publish
                            </Button>
                          )}
                        </div>
                      </AdminNotice>
                    )}
                    {docMsg && (
                      <AdminNotice variant="success" autoFadeMs={4500} nonce={docMsgNonce} onDismiss={() => setDocMsg('')}>
                        {docMsg}
                      </AdminNotice>
                    )}

                    <form onSubmit={handlePublishDocument} className="space-y-4 rounded-lg border border-border bg-muted/30 p-4">
                      <div className="grid gap-4 md:grid-cols-12">
                        <div className="space-y-1.5 md:col-span-7">
                          <Label htmlFor="doc-title">Title / Headline *</Label>
                          <Input
                            id="doc-title"
                            required
                            minLength={2}
                            maxLength={160}
                            placeholder="e.g. Official Technoriti '27 Schedule Circular or Robo Sumo Rulebook"
                            value={docForm.title}
                            onChange={(e) => setDocForm((f) => ({ ...f, title: e.target.value }))}
                          />
                        </div>
                        <div className="space-y-1.5 md:col-span-5">
                          <Label htmlFor="doc-category">Category</Label>
                          <select
                            id="doc-category"
                            className="admin-select"
                            value={docForm.category}
                            onChange={(e) => setDocForm((f) => ({ ...f, category: e.target.value }))}
                          >
                            <option value="Notice">Notice</option>
                            <option value="Circular">Circular</option>
                            <option value="Brochure">Brochure</option>
                            <option value="Rulebook">Rulebook</option>
                            <option value="Schedule">Schedule</option>
                            <option value="Result">Result</option>
                            <option value="Other">Other</option>
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="doc-description">Notice Details / Description</Label>
                        <textarea
                          id="doc-description"
                          rows={3}
                          maxLength={1200}
                          placeholder="Add clear instructions, dates, venue updates, or summary details visible to participants..."
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          value={docForm.description}
                          onChange={(e) => setDocForm((f) => ({ ...f, description: e.target.value }))}
                        />
                      </div>

                      <div className="grid gap-4 md:grid-cols-12 items-end">
                        <div className="space-y-1.5 md:col-span-8">
                          <Label htmlFor="doc-file-input">Attachment File (Optional · PDF, Image, Word, Excel, PPT, CSV · max 25 MB)</Label>
                          <Input
                            key={docFileKey}
                            id="doc-file-input"
                            type="file"
                            accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv"
                            onChange={(e) => {
                              setDocFile(e.target.files?.[0] || null);
                              setUploadedDocMeta(null);
                            }}
                          />
                          {docFile && (
                            <div className="text-xs text-muted-foreground">
                              Selected: <strong className="text-foreground">{docFile.name}</strong> ({(docFile.size / 1024).toFixed(1)} KB)
                            </div>
                          )}
                        </div>
                        <div className="md:col-span-4 flex flex-wrap items-center justify-between gap-3">
                          <label className="inline-flex items-center gap-2 text-sm font-medium text-foreground cursor-pointer">
                            <input
                              type="checkbox"
                              checked={docForm.is_pinned}
                              onChange={(e) => setDocForm((f) => ({ ...f, is_pinned: e.target.checked }))}
                            />
                            <span>Pin to top</span>
                          </label>
                          <Button type="submit" disabled={isBusy('publish_doc')} className="gap-1.5">
                            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{isBusy('publish_doc') ? 'Publishing...' : 'Publish Notice / File'}</span>
                          </Button>
                        </div>
                      </div>
                    </form>
                  </CardContent>
                </Card>

                <Card className="min-w-0">
                  <CardHeader>
                    <CardTitle className="text-lg">Published Notices &amp; Files ({documents.length})</CardTitle>
                    <CardDescription>
                      Manage active visibility, pinned announcements, or delete outdated files from Supabase Storage.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className={TABLE_WRAPPER_CLASS}>
                      <table className={TABLE_CLASS} aria-label="Published notices and files">
                        <thead className={THEAD_CLASS}>
                          <tr>
                            <th scope="col" className={TH_CLASS}>Title &amp; Details</th>
                            <th scope="col" className={TH_CLASS}>Category</th>
                            <th scope="col" className={TH_CLASS}>Attachment</th>
                            <th scope="col" className={TH_CLASS}>Status</th>
                            <th scope="col" className={TH_CLASS}>Actions</th>
                          </tr>
                        </thead>
                        <tbody className={TBODY_CLASS}>
                          {documents.map((doc) => {
                            const docSiteUrl = getWebsiteDocumentUrl(doc);
                            return (
                            <tr key={doc.id} className={ROW_HOVER_CLASS}>
                              <td className={TD_CLASS}>
                                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                                  {doc.is_pinned && <Pin className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />}
                                  <span>{doc.title}</span>
                                </div>
                                {doc.description && (
                                  <div className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
                                    {doc.description}
                                  </div>
                                )}
                                <div className="text-xs text-muted-foreground mt-1">
                                  By {doc.uploader_name || 'Admin Desk'} • {new Date(doc.created_at).toLocaleDateString('en-IN')}
                                </div>
                              </td>
                              <td className={TD_CLASS}>
                                <Badge variant="secondary">{doc.category}</Badge>
                              </td>
                              <td className={TD_CLASS}>
                                {docSiteUrl ? (
                                  <div className="flex items-center gap-2">
                                    <a
                                      href={docSiteUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                                    >
                                      <span>{doc.format_label || 'FILE'}</span>
                                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                    </a>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 px-1.5 text-xs gap-1"
                                      onClick={() => {
                                        navigator.clipboard?.writeText(docSiteUrl).then(() => {
                                          setDocMsg(`Copied website link for "${doc.title}".`);
                                        }).catch(() => {});
                                      }}
                                    >
                                      <Copy className="h-3 w-3" aria-hidden="true" />
                                      <span>Copy Link</span>
                                    </Button>
                                  </div>
                                ) : (
                                  <span className="text-xs text-muted-foreground">Notice only</span>
                                )}
                              </td>
                              <td className={TD_CLASS}>
                                <Badge variant={doc.is_active ? 'success' : 'secondary'}>
                                  {doc.is_active ? 'Live' : 'Hidden'}
                                </Badge>
                              </td>
                              <td className={TD_CLASS}>
                                <div className="flex flex-wrap gap-2">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={isBusy(`doc_is_pinned_${doc.id}`)}
                                    onClick={() => handleToggleDocumentField(doc, 'is_pinned')}
                                  >
                                    {doc.is_pinned ? 'Unpin' : 'Pin'}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={isBusy(`doc_is_active_${doc.id}`)}
                                    onClick={() => handleToggleDocumentField(doc, 'is_active')}
                                  >
                                    {doc.is_active ? 'Hide' : 'Publish'}
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="destructive"
                                    aria-label={`Delete ${doc.title}`}
                                    disabled={isBusy(`doc_del_${doc.id}`)}
                                    onClick={() => handleDeleteDocument(doc)}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                            );
                          })}
                          {documents.length === 0 && (
                            <tr>
                              <td colSpan={5} className="px-4 py-8 text-center text-sm text-muted-foreground">
                                No notices or files published yet. Use the form above to publish one.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {role === 'super_admin' && activeSection === 'staff' && (
              <div className="space-y-6">
                <Card className="min-w-0">
                  <CardHeader>
                    <CardTitle className="text-lg">Admins &amp; Coordinators</CardTitle>
                    <CardDescription>
                      Grant or revoke administrative roles and assign coordinators to specific TECHNORITI &apos;27 arenas.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    {staffError && <AdminNotice variant="error" onDismiss={() => setStaffError('')}>{staffError}</AdminNotice>}
                    {staffMsg && (
                      <AdminNotice variant="success" autoFadeMs={4500} nonce={staffMsgNonce} onDismiss={() => setStaffMsg('')}>
                        {staffMsg}
                      </AdminNotice>
                    )}

                    <div className="grid gap-4 md:grid-cols-2">
                      <form onSubmit={handleRoleUpdate} className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
                        <h4 className="m-0 text-sm font-semibold text-foreground">Grant / Change Staff Role</h4>
                        <div className="space-y-1.5">
                          <Label htmlFor="staff-role-email">Verified User Email</Label>
                          <Input
                            id="staff-role-email"
                            aria-label="Verified user email"
                            type="email"
                            required
                            placeholder="Verified user email"
                            value={roleForm.email}
                            onChange={(e) => setRoleForm((f) => ({ ...f, email: e.target.value }))}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="staff-role-select">Target Staff Role</Label>
                          <select
                            id="staff-role-select"
                            aria-label="Target staff role"
                            className="admin-select"
                            value={roleForm.role}
                            onChange={(e) => setRoleForm((f) => ({ ...f, role: e.target.value }))}
                          >
                            <option value="admin">admin (UTR verification + events)</option>
                            <option value="coordinator">coordinator (assigned competition only)</option>
                            <option value="gate_staff">gate_staff (gate &amp; checkpoint pass verification only)</option>
                            <option value="participant">participant (revoke staff privileges)</option>
                          </select>
                        </div>
                        <Button type="submit" size="sm" disabled={isBusy('role_update')}>
                          {isBusy('role_update') ? 'Updating...' : 'Update Role'}
                        </Button>
                      </form>

                      <form onSubmit={handleAssignCoordinator} className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
                        <h4 className="m-0 text-sm font-semibold text-foreground">Assign Coordinator to Competition</h4>
                        <div className="space-y-1.5">
                          <Label htmlFor="assign-coord-select">Active Coordinator</Label>
                          <select
                            id="assign-coord-select"
                            aria-label="Select active coordinator"
                            className="admin-select"
                            required
                            value={assignForm.coordinator_id}
                            onChange={(e) => setAssignForm((f) => ({ ...f, coordinator_id: e.target.value }))}
                          >
                            <option value="">Select active coordinator...</option>
                            {staffData.staff.filter((s) => s.role === 'coordinator' && s.is_active).map((s) => (
                              <option key={s.id} value={s.id}>{s.email} ({s.full_name})</option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="assign-comp-select">Competition Arena</Label>
                          <select
                            id="assign-comp-select"
                            aria-label="Select competition to assign"
                            className="admin-select"
                            value={assignForm.competition_id}
                            onChange={(e) => setAssignForm((f) => ({ ...f, competition_id: e.target.value }))}
                          >
                            {competitionsList.map((c) => (
                              <option key={c.id} value={c.id}>{c.title}</option>
                            ))}
                          </select>
                        </div>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={!assignForm.coordinator_id || isBusy('assign_coord')}
                        >
                          {isBusy('assign_coord') ? 'Assigning...' : 'Assign Event'}
                        </Button>
                      </form>
                    </div>

                    <div className="space-y-2">
                      <h4 className="m-0 text-sm font-semibold text-foreground">Staff Directory</h4>
                      <div className={TABLE_WRAPPER_CLASS}>
                        <table className={TABLE_CLASS} aria-label="Staff accounts directory">
                          <thead className={THEAD_CLASS}>
                            <tr>
                              <th scope="col" className={TH_CLASS}>Email</th>
                              <th scope="col" className={TH_CLASS}>Name</th>
                              <th scope="col" className={TH_CLASS}>Role</th>
                              <th scope="col" className={TH_CLASS}>Status</th>
                              <th scope="col" className={TH_CLASS}>Action</th>
                            </tr>
                          </thead>
                          <tbody className={TBODY_CLASS}>
                            {staffData.staff.map((s) => (
                              <tr key={s.id} className={ROW_HOVER_CLASS}>
                                <td className={TD_CLASS}>{s.email}</td>
                                <td className={`${TD_CLASS} font-medium`}>{s.full_name}</td>
                                <td className={TD_CLASS}><Badge variant="secondary">{s.role}</Badge></td>
                                <td className={TD_CLASS}>
                                  <Badge variant={s.is_active ? 'success' : 'danger'}>
                                    {s.is_active ? 'Active' : 'Disabled'}
                                  </Badge>
                                </td>
                                <td className={TD_CLASS}>
                                  {s.role !== 'super_admin' && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      aria-label={`${s.is_active ? 'Deactivate' : 'Reactivate'} ${s.email}`}
                                      disabled={isBusy(`toggle_user_${s.id}`)}
                                      onClick={() => handleToggleActive(s)}
                                    >
                                      {s.is_active ? 'Deactivate' : 'Reactivate'}
                                    </Button>
                                  )}
                                </td>
                              </tr>
                            ))}
                            {staffData.staff.length === 0 && (
                              <tr>
                                <td colSpan={5} className="px-4 py-6 text-center text-sm text-muted-foreground">
                                  No staff accounts returned.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h4 className="m-0 text-sm font-semibold text-foreground">Coordinator Assignments</h4>
                      <div className={TABLE_WRAPPER_CLASS}>
                        <table className={TABLE_CLASS} aria-label="Coordinator arena assignments">
                          <thead className={THEAD_CLASS}>
                            <tr>
                              <th scope="col" className={TH_CLASS}>Coordinator</th>
                              <th scope="col" className={TH_CLASS}>Competition</th>
                              <th scope="col" className={TH_CLASS}>Action</th>
                            </tr>
                          </thead>
                          <tbody className={TBODY_CLASS}>
                            {staffData.assignments.map((a) => (
                              <tr key={a.id} className={ROW_HOVER_CLASS}>
                                <td className={TD_CLASS}>{a.coordinator?.email || a.coordinator_id}</td>
                                <td className={`${TD_CLASS} font-medium`}>{a.competition?.title || a.competition_id}</td>
                                <td className={TD_CLASS}>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="destructive"
                                    aria-label={`Remove ${a.coordinator?.email || a.coordinator_id} from ${a.competition?.title || a.competition_id}`}
                                    disabled={isBusy(`remove_assign_${a.id}`)}
                                    onClick={() => handleRemoveAssignment(a.id)}
                                  >
                                    Remove
                                  </Button>
                                </td>
                              </tr>
                            ))}
                            {staffData.assignments.length === 0 && (
                              <tr>
                                <td colSpan={3} className="px-4 py-6 text-center text-sm text-muted-foreground">
                                  No coordinator competition assignments yet.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {activeSection === 'users' && role !== 'coordinator' && (
              <UserInfo
                users={adminUsers}
                pagination={usersPagination}
                summary={usersSummary}
                filters={usersFilters}
                onFiltersChange={setUsersFilters}
                loading={usersLoading}
                error={usersError}
                onRefresh={loadAdminUsers}
              />
            )}

            {activeSection === 'audit' && (
              <Card className="min-w-0">
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="text-lg">Audit History</CardTitle>
                    <CardDescription>
                      Immutable administrative, verification, and staff action records.
                    </CardDescription>
                  </div>
                  <div className="w-full sm:w-64">
                    <select
                      aria-label="Filter audit logs by action"
                      className="admin-select"
                      value={auditActionFilter}
                      onChange={(e) => {
                        setAuditActionFilter(e.target.value);
                        setAuditPage(1);
                      }}
                    >
                      <option value="">All Actions</option>
                      <option value="PAYMENT_VERIFIED">Payment Verified</option>
                      <option value="PAYMENT_REJECTED">Payment Rejected</option>
                      <option value="PAYMENT_UTR_SUBMITTED">Payment UTR Submitted</option>
                      <option value="REGISTRATION_CREATED">Registration Created</option>
                      <option value="COMPETITION_UPDATED">Competition Updated</option>
                      <option value="TARIFF_UPDATED">Tariff Updated</option>
                      <option value="ROLE_UPDATED">Role Updated</option>
                      <option value="STAFF_DEACTIVATED">Staff Deactivated</option>
                      <option value="STAFF_REACTIVATED">Staff Reactivated</option>
                      <option value="COORDINATOR_ASSIGNED">Coordinator Assigned</option>
                      <option value="COORDINATOR_UNASSIGNED">Coordinator Unassigned</option>
                    </select>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className={TABLE_WRAPPER_CLASS}>
                    <table className={TABLE_CLASS} aria-label="Administrative audit history">
                      <thead className={THEAD_CLASS}>
                        <tr>
                          <th scope="col" className={TH_CLASS}>Timestamp</th>
                          <th scope="col" className={TH_CLASS}>Role</th>
                          <th scope="col" className={TH_CLASS}>Action</th>
                          <th scope="col" className={TH_CLASS}>Target</th>
                          <th scope="col" className={TH_CLASS}>Details</th>
                        </tr>
                      </thead>
                      <tbody className={TBODY_CLASS}>
                        {auditLogs.map((log) => (
                          <tr key={log.id} className={ROW_HOVER_CLASS}>
                            <td className={`${TD_CLASS} whitespace-nowrap text-xs text-muted-foreground`}>
                              {new Date(log.created_at).toLocaleString()}
                            </td>
                            <td className={TD_CLASS}><Badge variant="secondary">{log.actor_role}</Badge></td>
                            <td className={`${TD_CLASS} font-mono text-xs`}>{log.action}</td>
                            <td className={TD_CLASS}>{log.target_table}</td>
                            <td className={`${TD_CLASS} font-mono text-xs text-muted-foreground break-all`}>
                              {JSON.stringify(log.details)}
                            </td>
                          </tr>
                        ))}
                        {auditLogs.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-4 py-8 text-center text-sm text-muted-foreground">
                              No audit entries recorded yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="tabular-nums">
                      Page {auditPagination.page} of {auditPagination.total_pages} ({auditPagination.total} total)
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={loading || auditPagination.page <= 1}
                        onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                      >
                        Prev
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={loading || auditPagination.page >= auditPagination.total_pages}
                        onClick={() => setAuditPage((p) => p + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {activeSection === 'security' && (
              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle className="text-lg">Security &amp; Multi-Factor Authentication</CardTitle>
                  <CardDescription>
                    Manage TOTP two-factor authentication for your privileged account.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {mfaErr && <AdminNotice variant="error" onDismiss={() => setMfaErr('')}>{mfaErr}</AdminNotice>}
                  {mfaMsg && (
                    <AdminNotice variant="success" autoFadeMs={4500} nonce={mfaMsgNonce} onDismiss={() => setMfaMsg('')}>
                      {mfaMsg}
                    </AdminNotice>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-lg border border-border bg-muted/40 p-4 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Session Assurance Level
                        </span>
                        <Badge variant={aal?.currentLevel === 'aal2' ? 'success' : 'warning'}>
                          {(aal?.currentLevel || 'aal1').toUpperCase()}
                        </Badge>
                      </div>
                      <p className="m-0 text-sm font-medium text-foreground">
                        {aal?.currentLevel === 'aal2'
                          ? 'Verified with Password/OAuth + TOTP Authenticator'
                          : 'Single-factor session (Password or Google OAuth)'}
                      </p>
                      <p className="m-0 text-xs text-muted-foreground">
                        When TOTP is enrolled, admin operations require verified two-factor authentication.
                      </p>
                    </div>

                    <div className="rounded-lg border border-border bg-muted/40 p-4 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Enrolled TOTP Factors
                        </span>
                        <Badge variant={mfaEnrolled ? 'success' : 'secondary'}>
                          {mfaFactors.length} active
                        </Badge>
                      </div>
                      <p className="m-0 text-sm font-medium text-foreground">
                        {mfaEnrolled
                          ? 'TOTP hardware/app authenticator active'
                          : 'No TOTP authenticator enrolled yet'}
                      </p>
                      <p className="m-0 text-xs text-muted-foreground">
                        Required for super_admin, admin, and coordinator accounts to protect privileged operations.
                      </p>
                    </div>
                  </div>

                  {!mfaEnrollData ? (
                    <div className="flex flex-wrap items-center gap-3">
                      <Button type="button" onClick={handleStartMfaEnroll} disabled={mfaBusy} className="gap-2">
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                        <span>{mfaBusy ? 'Preparing QR...' : 'Enroll TOTP Authenticator'}</span>
                      </Button>
                    </div>
                  ) : (
                    <form
                      onSubmit={handleConfirmMfaEnroll}
                      className="rounded-lg border border-border bg-muted/30 p-4 space-y-4 max-w-md"
                    >
                      <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                        <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
                        <span>Scan QR in Authenticator App</span>
                      </div>
                      {mfaEnrollQr && (
                        <div className="inline-block rounded-lg border border-border bg-white p-2">
                          <img src={mfaEnrollQr} alt="TOTP MFA Enrollment QR Code" className="h-44 w-44 block" />
                        </div>
                      )}
                      {mfaEnrollData.totp?.secret && (
                        <div className="text-xs text-muted-foreground">
                          Manual secret:{' '}
                          <code className="rounded bg-muted px-1.5 py-0.5 text-foreground select-all">
                            {mfaEnrollData.totp.secret}
                          </code>
                        </div>
                      )}
                      <div className="space-y-1.5">
                        <Label htmlFor="enroll-totp-code">Enter 6-Digit Verification Code</Label>
                        <Input
                          id="enroll-totp-code"
                          inputMode="numeric"
                          pattern="[0-9]{6}"
                          autoComplete="one-time-code"
                          required
                          placeholder="123456"
                          value={mfaEnrollCode}
                          onChange={(e) => setMfaEnrollCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button type="submit" size="sm" disabled={mfaBusy}>
                          {mfaBusy ? 'Verifying...' : 'Confirm & Activate TOTP'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setMfaEnrollData(null);
                            setMfaEnrollQr('');
                            setMfaEnrollCode('');
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}

                  {mfaEnrolled && (
                    <div className={TABLE_WRAPPER_CLASS}>
                      <table className={TABLE_CLASS} aria-label="Enrolled TOTP MFA factors">
                        <thead className={THEAD_CLASS}>
                          <tr>
                            <th scope="col" className={TH_CLASS}>Factor</th>
                            <th scope="col" className={TH_CLASS}>Type</th>
                            <th scope="col" className={TH_CLASS}>Status</th>
                            <th scope="col" className={TH_CLASS}>Action</th>
                          </tr>
                        </thead>
                        <tbody className={TBODY_CLASS}>
                          {mfaFactors.map((factor) => (
                            <tr key={factor.id} className={ROW_HOVER_CLASS}>
                              <td className={`${TD_CLASS} font-medium`}>{factor.friendly_name || 'Authenticator App'}</td>
                              <td className={`${TD_CLASS} uppercase text-xs`}>{factor.factor_type}</td>
                              <td className={TD_CLASS}><Badge variant="success">{factor.status}</Badge></td>
                              <td className={TD_CLASS}>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  aria-label={`Remove ${factor.friendly_name || 'Authenticator App'}`}
                                  disabled={mfaBusy}
                                  onClick={() => handleRemoveMfaFactor(factor.id)}
                                >
                                  Remove
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {(role === 'admin' || role === 'super_admin') && activeSection === 'settings' && (
              <div className="space-y-6">
                <Card className="min-w-0">
                  <CardHeader className="space-y-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Settings className="h-5 w-5 text-primary" aria-hidden="true" />
                          <CardTitle className="text-lg">Portal &amp; System Settings</CardTitle>
                        </div>
                        <CardDescription>
                          Manage every live website switch and toggle organized category-wise — portal registration gates, all 26 competitions, campus accommodation, published notices, and workspace preferences.
                        </CardDescription>
                      </div>
                      <Badge variant={currentRegistrationOpen && currentSignupOpen && currentSigninOpen ? 'success' : 'warning'} className="self-start sm:self-center">
                        Events: {currentRegistrationOpen ? 'OPEN' : 'PAUSED'} • Auth: {currentSignupOpen || currentSigninOpen ? 'ACTIVE' : 'PAUSED'}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1" role="tablist" aria-label="Settings categories">
                      {[
                        { id: 'all', label: 'All Categories' },
                        { id: 'portal', label: 'Portal & Registration' },
                        { id: 'competitions', label: 'Competitions (26)' },
                        { id: 'accommodation', label: 'Accommodation' },
                        { id: 'notices', label: 'Notices & Downloads' },
                        { id: 'workspace', label: 'Finance & Preferences' },
                      ].map((tab) => (
                        <Button
                          key={tab.id}
                          type="button"
                          size="sm"
                          variant={settingsCategory === tab.id ? 'default' : 'outline'}
                          onClick={() => setSettingsCategory(tab.id)}
                          className="h-8 text-xs"
                        >
                          {tab.label}
                        </Button>
                      ))}
                    </div>
                  </CardHeader>
                  {(regGateError || regGateMsg || tariffError || tariffMsg || docError || docMsg) && (
                    <CardContent className="pt-0 space-y-2">
                      {regGateError && <AdminNotice variant="error" onDismiss={() => setRegGateError('')}>{regGateError}</AdminNotice>}
                      {regGateMsg && (
                        <AdminNotice variant="success" autoFadeMs={4500} nonce={regGateMsgNonce} onDismiss={() => setRegGateMsg('')}>
                          {regGateMsg}
                        </AdminNotice>
                      )}
                      {tariffError && <AdminNotice variant="error" onDismiss={() => setTariffError('')}>{tariffError}</AdminNotice>}
                      {tariffMsg && (
                        <AdminNotice variant="success" autoFadeMs={4500} nonce={tariffMsgNonce} onDismiss={() => setTariffMsg('')}>
                          {tariffMsg}
                        </AdminNotice>
                      )}
                      {docError && <AdminNotice variant="error" onDismiss={() => setDocError('')}>{docError}</AdminNotice>}
                      {docMsg && (
                        <AdminNotice variant="success" autoFadeMs={4500} nonce={docMsgNonce} onDismiss={() => setDocMsg('')}>
                          {docMsg}
                        </AdminNotice>
                      )}
                    </CardContent>
                  )}
                </Card>

                {/* Category 1: Portal Access & Registration Gates */}
                {(settingsCategory === 'all' || settingsCategory === 'portal') && (
                  <Card className="min-w-0">
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <CardTitle className="text-base">01 · Portal Access &amp; Registration Gates</CardTitle>
                          <CardDescription>
                            Separate live controls for Account Sign-Up, Participant Sign-In, and Event Registration / Participation.
                          </CardDescription>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge variant={currentSignupOpen ? 'success' : 'warning'}>
                            Sign-Up: {currentSignupOpen ? 'Open' : 'Paused'}
                          </Badge>
                          <Badge variant={currentSigninOpen ? 'success' : 'warning'}>
                            Sign-In: {currentSigninOpen ? 'Open' : 'Paused'}
                          </Badge>
                          <Badge variant={currentRegistrationOpen ? 'success' : 'warning'}>
                            Events: {currentRegistrationOpen ? 'Open' : 'Paused'}
                          </Badge>
                          <Badge variant={currentPrizesVisible ? 'success' : 'secondary'}>
                            Prizes: {currentPrizesVisible ? 'Shown' : 'Hidden'}
                          </Badge>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <SettingToggleRow
                        id="setting-signup-open"
                        label="Account Sign-Up (/signup)"
                        description="Allow new visitors to create an account using email or Google OAuth on /signup. Turn OFF to pause new user sign-ups independently of event registration."
                        checked={currentSignupOpen}
                        busy={isBusy('toggle_gate_signup_open')}
                        onToggle={() => handleTogglePortalGate('signup_open', currentSignupOpen, 'Account Sign-Up')}
                        onLabel="OPEN"
                        offLabel="PAUSED"
                        badgeText={currentSignupOpen ? 'Live' : 'Paused'}
                        badgeVariant={currentSignupOpen ? 'success' : 'warning'}
                      />
                      <SettingToggleRow
                        id="setting-signin-open"
                        label="Participant Sign-In (/signin)"
                        description="Allow existing participants to sign in on /signin. Staff & Admins can always log in via /admin-login even when participant sign-in is paused."
                        checked={currentSigninOpen}
                        busy={isBusy('toggle_gate_signin_open')}
                        onToggle={() => handleTogglePortalGate('signin_open', currentSigninOpen, 'Participant Sign-In')}
                        onLabel="OPEN"
                        offLabel="PAUSED"
                        badgeText={currentSigninOpen ? 'Live' : 'Paused'}
                        badgeVariant={currentSigninOpen ? 'success' : 'warning'}
                      />
                      <SettingToggleRow
                        id="setting-registration-open"
                        label="Event Registration & Participation (/register & Teams)"
                        description={
                          isClosedByDeadline
                            ? 'Registration is currently paused by the scheduled closing deadline below — extend or clear the closing date to reopen.'
                            : 'Allow signed-in participants to register for competitions (/register), edit team details, join teams with a pass code, and submit UTR / payment proof.'
                        }
                        checked={currentRegistrationOpen}
                        busy={isBusy('toggle_gate_registration_open')}
                        onToggle={() =>
                          handleTogglePortalGate('registration_open', currentRegistrationOpen, 'Event Registration & Participation')
                        }
                        onLabel="OPEN"
                        offLabel="PAUSED"
                        badgeText={currentRegistrationOpen ? 'Live for Events' : 'Coming Soon'}
                        badgeVariant={currentRegistrationOpen ? 'success' : 'warning'}
                      />
                      <SettingToggleRow
                        id="setting-prizes-visible"
                        label="Public Prize Pool & Awards Visibility"
                        description="Show prize pools (e.g. ₹1,00,000+ festival total, ₹5,000 event pools, 1st/2nd/3rd breakdowns, and prize FAQs) across Home, About, Events, and FAQ pages. Keep HIDDEN while prizes are undecided."
                        checked={currentPrizesVisible}
                        busy={isBusy('toggle_gate_prizes_visible')}
                        onToggle={() =>
                          handleTogglePortalGate('prizes_visible', currentPrizesVisible, 'Public Prize Pool & Awards')
                        }
                        onLabel="SHOWN"
                        offLabel="HIDDEN"
                        badgeText={currentPrizesVisible ? 'Shown Publicly' : 'Hidden'}
                        badgeVariant={currentPrizesVisible ? 'success' : 'secondary'}
                      />
                      <div className="rounded-lg border border-border bg-background/60 p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-medium text-foreground">
                              Scheduled Registration Closing (IST)
                            </div>
                            <p className="m-0 text-xs text-muted-foreground">
                              Registration, team joining, and UTR submissions stop automatically at this IST timestamp. Incomplete-team reminder emails run at 7, 3, and 1 days remaining.
                            </p>
                          </div>
                          <Badge
                            variant={
                              catalog.pricing_settings?.registration_closes_at
                                ? Date.parse(catalog.pricing_settings.registration_closes_at) <= Date.now()
                                  ? 'warning'
                                  : 'success'
                                : 'secondary'
                            }
                          >
                            {catalog.pricing_settings?.registration_closes_at
                              ? Date.parse(catalog.pricing_settings.registration_closes_at) <= Date.now()
                                ? 'Closed by Deadline'
                                : `${new Intl.DateTimeFormat('en-IN', {
                                    timeZone: 'Asia/Kolkata',
                                    dateStyle: 'medium',
                                    timeStyle: 'short',
                                  }).format(new Date(catalog.pricing_settings.registration_closes_at))} IST`
                              : 'Not Scheduled'}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            id="setting-registration-closes-at"
                            type="datetime-local"
                            aria-label="Registration closing date and time in IST"
                            className="h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground"
                            value={closingAtInput}
                            onChange={(e) => {
                              closingAtDirtyRef.current = true;
                              setClosingAtInput(e.target.value);
                            }}
                          />
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy('save_closing_date')}
                            onClick={() => handleSaveClosingDate(false)}
                          >
                            {isBusy('save_closing_date') ? 'Saving...' : 'Save Closing Date'}
                          </Button>
                          {catalog.pricing_settings?.registration_closes_at && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isBusy('save_closing_date')}
                              onClick={() => handleSaveClosingDate(true)}
                            >
                              Clear Date
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Category 2: Competition Categories & Event Toggles */}
                {(settingsCategory === 'all' || settingsCategory === 'competitions') && (
                  <Card className="min-w-0">
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <CardTitle className="text-base">02 · Competition Categories &amp; Event Toggles</CardTitle>
                          <CardDescription>
                            Enable or pause individual events or entire event categories across the public catalog and registration form.
                          </CardDescription>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="tabular-nums">
                            {catalog.competitions.filter((c) => Number(c.num_id) < 10000 && c.is_active).length} /{' '}
                            {catalog.competitions.filter((c) => Number(c.num_id) < 10000).length} Active
                          </Badge>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleSelectSection('competitions')}
                          >
                            Edit Event Details →
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      {EVENT_CATEGORIES.map((cat) => {
                        const catEvents = catalog.competitions.filter(
                          (c) => Number(c.num_id) < 10000 && c.category_id === cat.id,
                        );
                        const activeCount = catEvents.filter((c) => c.is_active).length;
                        const visibleCount = catEvents.filter((c) => c.is_visible !== false).length;
                        const allEnabled = catEvents.length > 0 && activeCount === catEvents.length;
                        const catBusy = isBusy(`toggle_cat_${cat.id}`);

                        return (
                          <div key={cat.id} className="rounded-lg border border-border bg-card/50 p-4 space-y-3">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-border pb-3">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-bold text-primary">{cat.code}</span>
                                <h4 className="m-0 text-sm font-semibold uppercase tracking-wide text-foreground">
                                  {cat.label}
                                </h4>
                                <Badge variant={activeCount > 0 ? 'success' : 'secondary'} className="text-[10px] tabular-nums">
                                  {activeCount}/{catEvents.length} Reg · {visibleCount}/{catEvents.length} Visible
                                </Badge>
                              </div>
                              {catEvents.length > 0 && (
                                <div className="flex items-center gap-2">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={allEnabled ? 'outline' : 'default'}
                                    disabled={catBusy}
                                    onClick={() =>
                                      handleToggleCategoryCompetitions(cat.id, cat.label, catEvents, !allEnabled)
                                    }
                                    className="h-7 text-xs"
                                  >
                                    {catBusy
                                      ? 'Updating Category...'
                                      : allEnabled
                                        ? 'Pause Category'
                                        : 'Enable All'}
                                  </Button>
                                </div>
                              )}
                            </div>

                            {catEvents.length > 0 ? (
                              <div className="grid gap-2.5 md:grid-cols-2">
                                {catEvents.map((comp) => (
                                  <SettingToggleRow
                                    key={comp.id}
                                    id={`setting-comp-${comp.id}`}
                                    label={`${comp.num_id}. ${comp.title}`}
                                    description={`${comp.venue || 'Venue TBA'} • Team ${comp.min_team_size}–${comp.max_team_size}`}
                                    checked={Boolean(comp.is_active)}
                                    busy={isBusy(`toggle_comp_${comp.id}`) || catBusy}
                                    onToggle={() => handleToggleCompetitionField(comp, 'is_active')}
                                    onLabel="Reg Active"
                                    offLabel="Reg Paused"
                                    extraControl={(
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant={comp.is_visible !== false ? 'outline' : 'secondary'}
                                        aria-label={`Toggle public visibility for ${comp.title}`}
                                        disabled={isBusy(`toggle_comp_visible_${comp.id}`) || catBusy}
                                        onClick={() => handleToggleCompetitionField(comp, 'is_visible')}
                                        className="h-7 px-2.5 text-[11px]"
                                      >
                                        {isBusy(`toggle_comp_visible_${comp.id}`)
                                          ? 'Saving...'
                                          : comp.is_visible !== false
                                            ? 'Visible'
                                            : 'Hidden'}
                                      </Button>
                                    )}
                                  />
                                ))}
                              </div>
                            ) : (
                              <p className="m-0 text-xs text-muted-foreground">No competitions loaded in this category.</p>
                            )}
                          </div>
                        );
                      })}

                      {catalog.competitions.some((c) => Number(c.num_id) >= 10000) && (
                        <div className="rounded-lg border border-dashed border-border p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="m-0 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Legacy / Archived Arenas
                            </h4>
                          </div>
                          <div className="grid gap-2.5 md:grid-cols-2">
                            {catalog.competitions
                              .filter((c) => Number(c.num_id) >= 10000)
                              .map((comp) => (
                                <SettingToggleRow
                                  key={comp.id}
                                  id={`setting-comp-${comp.id}`}
                                  label={comp.title}
                                  description={`Legacy ID: ${comp.id} • Team ${comp.min_team_size}–${comp.max_team_size}`}
                                  checked={Boolean(comp.is_active)}
                                  busy={isBusy(`toggle_comp_${comp.id}`)}
                                  onToggle={() => handleToggleCompetitionField(comp, 'is_active')}
                                  onLabel="Reg Active"
                                  offLabel="Archived"
                                  extraControl={(
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant={comp.is_visible !== false ? 'outline' : 'secondary'}
                                      aria-label={`Toggle public visibility for ${comp.title}`}
                                      disabled={isBusy(`toggle_comp_visible_${comp.id}`)}
                                      onClick={() => handleToggleCompetitionField(comp, 'is_visible')}
                                      className="h-7 px-2.5 text-[11px]"
                                    >
                                      {isBusy(`toggle_comp_visible_${comp.id}`)
                                        ? 'Saving...'
                                        : comp.is_visible !== false
                                          ? 'Visible'
                                          : 'Hidden'}
                                    </Button>
                                  )}
                                />
                              ))}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Category 3: Campus Accommodation Plans */}
                {(settingsCategory === 'all' || settingsCategory === 'accommodation') && (
                  <Card className="min-w-0">
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <CardTitle className="text-base">03 · Campus Accommodation &amp; Mess Plans</CardTitle>
                          <CardDescription>
                            Toggle which lodging and mess options participants can pick during registration.
                            {role !== 'super_admin' ? ' Modifying accommodation status requires Super Admin.' : ''}
                          </CardDescription>
                        </div>
                        <Badge variant="outline" className="tabular-nums">
                          {catalog.accommodation_plans.filter((p) => p.is_active).length} / {catalog.accommodation_plans.length} Active
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="grid gap-3 md:grid-cols-2">
                      {catalog.accommodation_plans.map((plan) => (
                        <SettingToggleRow
                          key={plan.id}
                          id={`setting-accom-${plan.id}`}
                          label={plan.name}
                          description={`Plan ID: ${plan.id} • Server Tariff: ₹${plan.price_per_person_inr ?? 0} per person`}
                          checked={Boolean(plan.is_active)}
                          busy={isBusy(`toggle_accom_${plan.id}`)}
                          disabled={role !== 'super_admin'}
                          lockedNote={role !== 'super_admin' ? 'Super Admin Only' : undefined}
                          onToggle={() => handleToggleAccommodation(plan)}
                          onLabel="Active"
                          offLabel="Paused"
                        />
                      ))}
                      {catalog.accommodation_plans.length === 0 && (
                        <p className="m-0 text-xs text-muted-foreground">No accommodation plans loaded.</p>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Category 4: Notices & Official Downloads */}
                {(settingsCategory === 'all' || settingsCategory === 'notices') && (
                  <Card className="min-w-0">
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <CardTitle className="text-base">04 · Notices &amp; Official Downloads Visibility</CardTitle>
                          <CardDescription>
                            Quickly publish/hide notices or pin important circulars to the top of the Downloads Center.
                          </CardDescription>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleSelectSection('documents')}
                        >
                          Upload / Manage Files →
                        </Button>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {documents.map((doc) => (
                        <div
                          key={doc.id}
                          className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-foreground">{doc.title}</div>
                              <div className="text-xs text-muted-foreground">
                                {doc.category || 'Notice'}
                                {doc.format_label ? ` • ${doc.format_label}` : ''}
                              </div>
                            </div>
                            <Badge variant={doc.is_active ? 'success' : 'secondary'}>
                              {doc.is_active ? 'Visible' : 'Hidden'}
                            </Badge>
                          </div>
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            <SettingToggleRow
                              id={`setting-doc-active-${doc.id}`}
                              label="Show on Public Downloads"
                              description="Toggle public visibility on /downloads."
                              checked={Boolean(doc.is_active)}
                              busy={isBusy(`doc_is_active_${doc.id}`)}
                              onToggle={() => handleToggleDocumentField(doc, 'is_active')}
                              onLabel="Live"
                              offLabel="Hidden"
                            />
                            <SettingToggleRow
                              id={`setting-doc-pin-${doc.id}`}
                              label="Pin to Top"
                              description="Highlight above regular circulars and rulebooks."
                              checked={Boolean(doc.is_pinned)}
                              busy={isBusy(`doc_is_pinned_${doc.id}`)}
                              onToggle={() => handleToggleDocumentField(doc, 'is_pinned')}
                              onLabel="Pinned"
                              offLabel="Normal"
                            />
                          </div>
                        </div>
                      ))}
                      {documents.length === 0 && (
                        <p className="m-0 text-xs text-muted-foreground">
                          No official notices or downloadable files published yet.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Category 5: Finance, Security & Workspace Preferences */}
                {(settingsCategory === 'all' || settingsCategory === 'workspace') && (
                  <Card className="min-w-0">
                    <CardHeader>
                      <CardTitle className="text-base">05 · Finance, Security &amp; Workspace Preferences</CardTitle>
                      <CardDescription>
                        Admin console appearance plus live verification of institutional banking, pass tariffs, and MFA status.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <SettingToggleRow
                        id="setting-admin-light-theme"
                        label="Admin Console Light Mode"
                        description="Switch the admin workspace between high-contrast Dark Mode and Daylight Light Mode (saved in this browser)."
                        checked={adminLightTheme}
                        onToggle={() => setAdminLightTheme((prev) => !prev)}
                        onLabel="Light"
                        offLabel="Dark"
                        badgeText={adminLightTheme ? 'Light Theme' : 'Dark Theme'}
                        badgeVariant="outline"
                      />

                      <div className="grid gap-3 md:grid-cols-2 pt-1">
                        <div className="rounded-lg border border-border bg-muted/20 p-3.5 flex flex-col justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-medium text-foreground">Bank Account &amp; Pass Pricing</span>
                              <Badge
                                variant={
                                  catalog.payment_settings?.bank_name &&
                                  catalog.payment_settings?.account_number &&
                                  catalog.payment_settings?.ifsc_code
                                    ? 'success'
                                    : 'warning'
                                }
                              >
                                {catalog.payment_settings?.bank_name &&
                                catalog.payment_settings?.account_number &&
                                catalog.payment_settings?.ifsc_code
                                  ? 'Configured'
                                  : 'Action Needed'}
                              </Badge>
                            </div>
                            <p className="m-0 text-xs text-muted-foreground">
                              1st Pass: ₹{catalog.pricing_settings?.first_team_fee_inr ?? 250} • Repeat Pass: ₹
                              {catalog.pricing_settings?.repeat_team_fee_inr ?? 100}
                              {catalog.payment_settings?.ifsc_code ? ` • IFSC ${catalog.payment_settings.ifsc_code}` : ''}
                            </p>
                          </div>
                          <div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleSelectSection('competitions')}
                            >
                              Open Tariffs &amp; Bank Setup →
                            </Button>
                          </div>
                        </div>

                        <div className="rounded-lg border border-border bg-muted/20 p-3.5 flex flex-col justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-medium text-foreground">Two-Factor Security (MFA)</span>
                              <Badge variant={aal?.currentLevel === 'aal2' ? 'success' : 'secondary'}>
                                {(aal?.currentLevel || 'aal1').toUpperCase()} • {mfaFactors.length} Factor{mfaFactors.length === 1 ? '' : 's'}
                              </Badge>
                            </div>
                            <p className="m-0 text-xs text-muted-foreground">
                              {mfaEnrolled
                                ? 'Authenticator app TOTP protection is active on your account.'
                                : 'No TOTP authenticator enrolled yet for this staff session.'}
                            </p>
                          </div>
                          <div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleSelectSection('security')}
                            >
                              Manage Security &amp; MFA →
                            </Button>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </>
        )}
      </App1>

      {/* Theme-Aware Registration & Payment Reconciliation Drawer */}
      <Sheet
        open={Boolean(selectedReg || selectedMemberPay || selectedAccomPay)}
        onOpenChange={(open) => {
          if (!open && !verifying) {
            openVerifySheet();
          }
        }}
      >
        <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle>
              {selectedAccomPay
                ? `Reconcile Stay/Mess Fee • ${selectedAccomPay.pass_code || ''}`
                : selectedMemberPay
                  ? `Reconcile Team Join Fee • ${selectedMemberPay.registration?.pass_code || ''}`
                  : `Reconcile Registration • ${selectedReg?.pass_code}`}
            </SheetTitle>
            <SheetDescription>
              Verify delegate details and reconcile submitted 12-digit UTR against bank/UPI credits.
            </SheetDescription>
          </SheetHeader>

          <div className="mt-5 space-y-5 text-sm">
            {verifyError && <AdminNotice variant="error">{verifyError}</AdminNotice>}

            {selectedAccomPay && (
              <>
                <div className="rounded-lg border border-border bg-muted/40 p-4 space-y-1.5">
                  <div>
                    <span className="text-muted-foreground">Delegate:</span>{' '}
                    <strong className="text-foreground">{selectedAccomPay.full_name}</strong> ({selectedAccomPay.roll_number || '—'})
                  </div>
                  <div>
                    <span className="text-muted-foreground">Email:</span> {selectedAccomPay.email || '—'}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Selection:</span>{' '}
                    <strong className="text-foreground">{selectedAccomPay.choice_label}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Stay/Mess Fee:</span>{' '}
                    <strong className="tabular-nums text-foreground">₹{selectedAccomPay.fee_inr}</strong>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Submitted UTR:</span>{' '}
                    <code className="font-mono text-xs font-semibold">{selectedAccomPay.utr_number || '—'}</code>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Status:</span>{' '}
                    <Badge variant={selectedAccomPay.status === 'verified' ? 'default' : selectedAccomPay.status === 'rejected' ? 'destructive' : 'secondary'}>
                      {getAccommodationStatusMeta(selectedAccomPay.status).label}
                    </Badge>
                  </div>
                  {selectedAccomPay.rejection_reason && (
                    <div className="text-xs text-destructive">
                      Rejection Reason: {selectedAccomPay.rejection_reason}
                    </div>
                  )}
                </div>

                {selectedAccomPay.screenshot_url && (
                  <div className="rounded-lg border border-border bg-card p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Stay/Mess Payment Proof
                      </span>
                      <a
                        href={selectedAccomPay.screenshot_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-primary underline"
                      >
                        Open Full Screenshot ↗
                      </a>
                    </div>
                    <a
                      href={selectedAccomPay.screenshot_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block overflow-hidden rounded-md border border-border bg-muted/30"
                    >
                      <img
                        src={selectedAccomPay.screenshot_url}
                        alt={`Stay/mess payment proof for ${selectedAccomPay.pass_code}`}
                        className="max-h-72 w-full object-contain"
                      />
                    </a>
                  </div>
                )}

                {selectedAccomPay.status === 'submitted' && (
                  <div className="border-t border-border pt-4 space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="admin-confirmed-amount">Confirmed Bank / UPI Statement Amount (₹)</Label>
                      <Input
                        id="admin-confirmed-amount"
                        type="number"
                        min={1}
                        step={1}
                        value={confirmedAmount}
                        onChange={(e) => setConfirmedAmount(e.target.value)}
                      />
                    </div>
                    <Button
                      type="button"
                      className="w-full"
                      disabled={verifying}
                      onClick={() => handleVerifyDecision('VERIFIED')}
                    >
                      {verifying ? 'Processing...' : 'Verify Stay/Mess Payment'}
                    </Button>
                    <div className="space-y-2">
                      <Label htmlFor="admin-rejection-reason">Rejection Reason (if rejecting)</Label>
                      <Input
                        id="admin-rejection-reason"
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        placeholder="e.g. UTR not found in bank statement"
                      />
                      <Button
                        type="button"
                        variant="destructive"
                        className="w-full"
                        disabled={verifying}
                        onClick={() => handleVerifyDecision('REJECTED')}
                      >
                        Reject Stay/Mess Payment
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}

            {selectedMemberPay && (
              <>
                <div className="rounded-lg border border-border bg-muted/40 p-4 space-y-1.5">
                  <div>
                    <span className="text-muted-foreground">Member:</span>{' '}
                    <strong className="text-foreground">{selectedMemberPay.full_name}</strong> ({selectedMemberPay.roll_number || '—'})
                  </div>
                  {(selectedMemberPay.profile?.college || selectedMemberPay.profile?.branch || selectedMemberPay.profile?.year_of_study) && (
                    <div>
                      <span className="text-muted-foreground">Academic:</span>{' '}
                      {[
                        selectedMemberPay.profile?.college,
                        selectedMemberPay.profile?.branch,
                        selectedMemberPay.profile?.year_of_study,
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </div>
                  )}
                  <div>
                    <span className="text-muted-foreground">Email:</span> {selectedMemberPay.profile?.email || '—'}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Team Code:</span>{' '}
                    <code className="font-mono text-xs">{selectedMemberPay.registration?.pass_code || '—'}</code>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Campus Stay:</span>{' '}
                    <span className="text-foreground">
                      {formatStayWithDays(selectedMemberPay.accommodation_id, selectedMemberPay.accommodation_days)}
                      {Number(selectedMemberPay.accommodation_fee_snapshot_inr ?? 0) > 0
                        ? ` (₹${selectedMemberPay.accommodation_fee_snapshot_inr})`
                        : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Total Join Bill:</span>{' '}
                    <strong className="tabular-nums text-foreground">₹{selectedMemberPay.fee_inr}</strong>
                    {Number(selectedMemberPay.accommodation_fee_snapshot_inr ?? 0) > 0 && (
                      <span className="text-xs text-muted-foreground">
                        {' '}
                        (Event ₹
                        {selectedMemberPay.event_fee_snapshot_inr ??
                          Math.max(
                            0,
                            Number(selectedMemberPay.fee_inr || 0) - Number(selectedMemberPay.accommodation_fee_snapshot_inr || 0),
                          )}{' '}
                        + Stay ₹{selectedMemberPay.accommodation_fee_snapshot_inr})
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Submitted UTR:</span>{' '}
                    <code className="font-mono text-xs font-semibold">{selectedMemberPay.utr_number || '—'}</code>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Status:</span>{' '}
                    <Badge variant={getStatusBadgeVariant(selectedMemberPay.payment_status)}>
                      {selectedMemberPay.payment_status}
                    </Badge>
                  </div>
                </div>

                {selectedMemberPay.screenshot_url && (
                  <div className="rounded-lg border border-border bg-card p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Payment Screenshot
                      </span>
                      <a
                        href={selectedMemberPay.screenshot_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-primary underline"
                      >
                        Open Full Screenshot ↗
                      </a>
                    </div>
                    <a
                      href={selectedMemberPay.screenshot_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block overflow-hidden rounded-md border border-border bg-muted/30"
                    >
                      <img
                        src={selectedMemberPay.screenshot_url}
                        alt="Member payment proof"
                        className="max-h-72 w-full object-contain"
                      />
                    </a>
                  </div>
                )}

                {(selectedMemberPay.payment_status === 'PENDING_VERIFICATION' ||
                  selectedMemberPay.payment_status === 'REFUND_REVIEW') && (
                  <div className="border-t border-border pt-4 space-y-4">
                    {selectedMemberPay.payment_status === 'REFUND_REVIEW' && (
                      <AdminNotice variant="warning">
                        Team became full before submission. No team seat is allocated — close this record after processing a refund.
                      </AdminNotice>
                    )}
                    {selectedMemberPay.payment_status === 'PENDING_VERIFICATION' && (
                      <>
                        <div className="space-y-2">
                          <Label htmlFor="admin-confirmed-amount">Confirmed Bank / UPI Statement Amount (₹)</Label>
                          <Input
                            id="admin-confirmed-amount"
                            type="number"
                            min={1}
                            step={1}
                            value={confirmedAmount}
                            onChange={(e) => setConfirmedAmount(e.target.value)}
                          />
                        </div>
                        <Button
                          type="button"
                          className="w-full"
                          disabled={verifying}
                          onClick={() => handleVerifyDecision('VERIFIED')}
                        >
                          {verifying ? 'Processing...' : 'Approve & Verify Join Pass'}
                        </Button>
                      </>
                    )}

                    <div className="space-y-2 pt-2 border-t border-border">
                      <Label htmlFor="admin-rejection-reason">
                        {selectedMemberPay.payment_status === 'REFUND_REVIEW'
                          ? 'Refund Resolution Note (Required to Close)'
                          : 'Rejection Reason (Required to Reject)'}
                      </Label>
                      <Input
                        id="admin-rejection-reason"
                        placeholder={
                          selectedMemberPay.payment_status === 'REFUND_REVIEW'
                            ? 'e.g. Refunded to source UPI after team filled'
                            : 'e.g. UTR not found in bank statement / amount mismatch'
                        }
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="destructive"
                      className="w-full"
                      disabled={verifying}
                      onClick={() => handleVerifyDecision('REJECTED')}
                    >
                      {verifying
                        ? 'Processing...'
                        : selectedMemberPay.payment_status === 'REFUND_REVIEW'
                          ? 'Mark Refund Review Closed'
                          : 'Reject UTR Submission'}
                    </Button>
                  </div>
                )}
              </>
            )}

            {selectedReg && (
              <>
                <div className="rounded-lg border border-border bg-muted/40 p-4 space-y-1.5">
                  <div>
                    <span className="text-muted-foreground">Delegate:</span>{' '}
                    <strong className="text-foreground">{selectedReg.full_name}</strong> ({selectedReg.roll_number})
                  </div>
                  {selectedReg.team_name && (
                    <div>
                      <span className="text-muted-foreground">Team Name:</span>{' '}
                      <strong className="text-foreground">{selectedReg.team_name}</strong>
                    </div>
                  )}
                  <div>
                    <span className="text-muted-foreground">College:</span> {selectedReg.college} • {selectedReg.branch}
                    {selectedReg.year_of_study || selectedReg.profile?.year_of_study
                      ? ` • ${selectedReg.year_of_study || selectedReg.profile?.year_of_study}`
                      : ''}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Phone:</span>{' '}
                    <span className="tabular-nums">{selectedReg.phone}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Leader Stay (Individual):</span>{' '}
                    <span className="text-foreground">
                      {formatStayWithDays(
                        selectedReg.accommodation_id,
                        clampStayDays(selectedReg.accommodation_days),
                      )}
                      {Number(selectedReg.accommodation_fee_snapshot_inr ?? 0) > 0
                        ? ` (₹${selectedReg.accommodation_fee_snapshot_inr})`
                        : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Expected Server Total:</span>{' '}
                    <strong className="tabular-nums text-foreground">₹{selectedReg.computed_total_inr}</strong>
                  </div>
                </div>

                {selectedReg.pending_screenshot_url && (
                  <div className="rounded-lg border border-border bg-card p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Uploaded Payment Proof (Pre-UTR / Updated)
                      </span>
                      <a
                        href={selectedReg.pending_screenshot_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-medium text-primary underline"
                      >
                        Open Full Screenshot ↗
                      </a>
                    </div>
                    <a
                      href={selectedReg.pending_screenshot_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block overflow-hidden rounded-md border border-border bg-muted/30"
                    >
                      <img
                        src={selectedReg.pending_screenshot_url}
                        alt="Uploaded payment proof"
                        className="max-h-72 w-full object-contain"
                      />
                    </a>
                  </div>
                )}

                {sortPaymentsNewestFirst(selectedReg.payments).length > 0 && (
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Payment Attempts
                    </div>
                    {sortPaymentsNewestFirst(selectedReg.payments).map((p) => (
                      <div key={p.id} className="rounded-lg border border-border bg-card p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            UTR: <code className="font-mono text-xs font-semibold">{p.utr_number}</code> •{' '}
                            <span className="tabular-nums font-medium">₹{p.amount_inr}</span>
                          </span>
                          <Badge variant={getStatusBadgeVariant(p.status)}>{p.status}</Badge>
                        </div>
                        {p.rejection_reason && (
                          <div className="text-xs text-[hsl(var(--status-danger-fg))]">
                            Reason: {p.rejection_reason}
                          </div>
                        )}
                        {p.screenshot_url && (
                          <div className="pt-1 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-medium text-muted-foreground">Payment Proof</span>
                              <a
                                href={p.screenshot_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-medium text-primary underline"
                              >
                                Open Full Screenshot ↗
                              </a>
                            </div>
                            <a
                              href={p.screenshot_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block overflow-hidden rounded-md border border-border bg-muted/30"
                            >
                              <img
                                src={p.screenshot_url}
                                alt={`Payment proof for UTR ${p.utr_number}`}
                                className="max-h-72 w-full object-contain"
                              />
                            </a>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {sortPaymentsNewestFirst(selectedReg.payments).some((p) => p.status === 'PENDING_VERIFICATION') && (
                  <div className="border-t border-border pt-4 space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="admin-confirmed-amount">Confirmed Bank / UPI Statement Amount (₹)</Label>
                      <Input
                        id="admin-confirmed-amount"
                        type="number"
                        min={1}
                        step={1}
                        value={confirmedAmount}
                        onChange={(e) => setConfirmedAmount(e.target.value)}
                      />
                    </div>
                    <Button
                      type="button"
                      className="w-full"
                      disabled={verifying}
                      onClick={() => handleVerifyDecision('VERIFIED')}
                    >
                      {verifying ? 'Processing...' : 'Approve & Issue Verified Pass'}
                    </Button>

                    <div className="space-y-2 pt-2 border-t border-border">
                      <Label htmlFor="admin-rejection-reason">Rejection Reason (Required to Reject)</Label>
                      <Input
                        id="admin-rejection-reason"
                        placeholder="e.g. UTR not found in bank statement / amount mismatch"
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="destructive"
                      className="w-full"
                      disabled={verifying}
                      onClick={() => handleVerifyDecision('REJECTED')}
                    >
                      {verifying ? 'Processing...' : 'Reject UTR Submission'}
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Competition & Accommodation Tariff Editor Drawer */}
      <Sheet
        open={Boolean(editingComp || editingAccom)}
        onOpenChange={(open) => {
          const savingCatalog =
            (editingComp && isBusy(`save_comp_${editingComp.id}`)) ||
            (editingAccom && isBusy(`save_accom_${editingAccom.id}`));
          if (!open && !savingCatalog) {
            setEditingComp(null);
            setEditingAccom(null);
            setCatalogSaveError('');
          }
        }}
      >
        <SheetContent
          side="right"
          className={editingComp ? 'w-full sm:max-w-xl overflow-y-auto' : 'w-full sm:max-w-md overflow-y-auto'}
        >
          <SheetHeader>
            <SheetTitle>
              {editingComp
                ? `Edit Competition • ${editingComp.title}`
                : `Edit Plan • ${editingAccom?.name || ''}`}
            </SheetTitle>
            <SheetDescription>
              {editingComp
                ? 'Edit all competition details saved directly to the database (changes sync live across Events, Home & Register). Entry pricing is governed globally.'
                : 'Update server-enforced institutional accommodation tariff (Super Admin only).'}
            </SheetDescription>
          </SheetHeader>

          <div className="mt-5 space-y-4 text-sm">
            {catalogSaveError && <AdminNotice variant="error">{catalogSaveError}</AdminNotice>}

            {editingComp && (
              <form onSubmit={handleSaveCompetition} className="space-y-5 pb-4">
                <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Basic Details &amp; Category
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-comp-title">Title</Label>
                    <Input
                      id="edit-comp-title"
                      required
                      minLength={2}
                      maxLength={160}
                      value={editingComp.title}
                      onChange={(e) => setEditingComp((c) => ({ ...c, title: e.target.value }))}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-comp-category-id">Category Group</Label>
                      <select
                        id="edit-comp-category-id"
                        className="admin-select w-full"
                        value={editingComp.category_id}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          const matched = EVENT_CATEGORIES.find((cat) => cat.id === nextId);
                          setEditingComp((c) => ({
                            ...c,
                            category_id: nextId,
                            category: matched ? matched.label : c.category,
                          }));
                        }}
                      >
                        {EVENT_CATEGORIES.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-comp-category">Category Display Label</Label>
                      <Input
                        id="edit-comp-category"
                        required
                        minLength={2}
                        maxLength={80}
                        value={editingComp.category}
                        onChange={(e) => setEditingComp((c) => ({ ...c, category: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-comp-desc">Description</Label>
                    <textarea
                      id="edit-comp-desc"
                      rows={4}
                      required={Boolean(editingComp._initial?.description)}
                      minLength={5}
                      maxLength={3000}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      value={editingComp.description}
                      onChange={(e) => setEditingComp((c) => ({ ...c, description: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-comp-cover-img">Cover Image URL</Label>
                    <Input
                      id="edit-comp-cover-img"
                      maxLength={500}
                      placeholder="https://... or /rect55.png"
                      value={editingComp.cover_img}
                      onChange={(e) => setEditingComp((c) => ({ ...c, cover_img: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2 pt-1">
                    <label className="flex items-center gap-2 text-sm font-medium cursor-pointer select-none">
                      <input
                        id="edit-comp-active"
                        type="checkbox"
                        className="h-4 w-4 rounded border-input accent-primary"
                        checked={Boolean(editingComp.is_active)}
                        onChange={(e) => setEditingComp((c) => ({ ...c, is_active: e.target.checked }))}
                      />
                      <span>Active for registration</span>
                    </label>
                    <label className="flex items-center gap-2 text-sm font-medium cursor-pointer select-none">
                      <input
                        id="edit-comp-visible"
                        type="checkbox"
                        className="h-4 w-4 rounded border-input accent-primary"
                        checked={editingComp.is_visible !== false}
                        onChange={(e) => setEditingComp((c) => ({ ...c, is_visible: e.target.checked }))}
                      />
                      <span>Visible for everyone</span>
                    </label>
                  </div>
                </div>

                <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Prizes &amp; Rewards
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-comp-prize-pool">Total Prize Pool</Label>
                      <Input
                        id="edit-comp-prize-pool"
                        required={Boolean(editingComp._initial?.prize_pool)}
                        minLength={1}
                        maxLength={120}
                        placeholder="e.g. ₹5,000 or TBA"
                        value={editingComp.prize_pool}
                        onChange={(e) => setEditingComp((c) => ({ ...c, prize_pool: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-comp-first-prize">1st Prize</Label>
                      <Input
                        id="edit-comp-first-prize"
                        maxLength={160}
                        placeholder="e.g. ₹3,000"
                        value={editingComp.first_prize}
                        onChange={(e) => setEditingComp((c) => ({ ...c, first_prize: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-comp-second-prize">2nd Prize</Label>
                      <Input
                        id="edit-comp-second-prize"
                        maxLength={160}
                        placeholder="e.g. ₹2,000"
                        value={editingComp.second_prize}
                        onChange={(e) => setEditingComp((c) => ({ ...c, second_prize: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-comp-third-prize">3rd Prize / Recognition</Label>
                      <Input
                        id="edit-comp-third-prize"
                        maxLength={160}
                        placeholder="e.g. Certificate of Excellence"
                        value={editingComp.third_prize}
                        onChange={(e) => setEditingComp((c) => ({ ...c, third_prize: e.target.value }))}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Venue, Schedule &amp; Team Size
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-comp-venue">Venue</Label>
                    <Input
                      id="edit-comp-venue"
                      required
                      minLength={2}
                      maxLength={160}
                      value={editingComp.venue}
                      onChange={(e) => setEditingComp((c) => ({ ...c, venue: e.target.value }))}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-comp-date">Event Date</Label>
                      <Input
                        id="edit-comp-date"
                        required
                        minLength={2}
                        maxLength={80}
                        value={editingComp.event_date}
                        onChange={(e) => setEditingComp((c) => ({ ...c, event_date: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-comp-time">Event Time</Label>
                      <Input
                        id="edit-comp-time"
                        required
                        minLength={2}
                        maxLength={40}
                        value={editingComp.event_time}
                        onChange={(e) => setEditingComp((c) => ({ ...c, event_time: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-comp-min-team">Min Team Size</Label>
                      <Input
                        id="edit-comp-min-team"
                        type="number"
                        min={1}
                        max={25}
                        step={1}
                        required
                        value={editingComp.min_team_size}
                        onChange={(e) => setEditingComp((c) => ({ ...c, min_team_size: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-comp-max-team">Max Team Size</Label>
                      <Input
                        id="edit-comp-max-team"
                        type="number"
                        min={1}
                        max={25}
                        step={1}
                        required
                        value={editingComp.max_team_size}
                        onChange={(e) => setEditingComp((c) => ({ ...c, max_team_size: e.target.value }))}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Student Coordinators
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-comp-coordinator">Coordinator Name(s)</Label>
                      <Input
                        id="edit-comp-coordinator"
                        maxLength={160}
                        placeholder="e.g. Ashish Kumar / Suraj Kumar"
                        value={editingComp.coordinator}
                        onChange={(e) => setEditingComp((c) => ({ ...c, coordinator: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-comp-coordinator-phone">Coordinator Phone(s)</Label>
                      <Input
                        id="edit-comp-coordinator-phone"
                        maxLength={80}
                        placeholder="e.g. Coordinator phone numbers"
                        value={editingComp.coordinator_phone}
                        onChange={(e) => setEditingComp((c) => ({ ...c, coordinator_phone: e.target.value }))}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Rules &amp; FAQs ({editingComp.faqPairs?.length || 0}/15)
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={(editingComp.faqPairs?.length || 0) >= 15}
                      onClick={() =>
                        setEditingComp((c) => ({
                          ...c,
                          faqPairs: [...(c.faqPairs || []), { q: '', a: '' }],
                        }))
                      }
                    >
                      <Plus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                      Add Rule / FAQ
                    </Button>
                  </div>
                  {(editingComp.faqPairs || []).map((pair, idx) => (
                    <div key={idx} className="space-y-2 rounded-md border border-border bg-background/60 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-muted-foreground">Item #{idx + 1}</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-destructive hover:text-destructive"
                          aria-label={`Remove FAQ ${idx + 1}`}
                          onClick={() =>
                            setEditingComp((c) => ({
                              ...c,
                              faqPairs: (c.faqPairs || []).filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`edit-comp-faq-q-${idx}`}>Question</Label>
                        <Input
                          id={`edit-comp-faq-q-${idx}`}
                          required
                          minLength={2}
                          maxLength={300}
                          value={pair.q}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditingComp((c) => ({
                              ...c,
                              faqPairs: (c.faqPairs || []).map((item, i) => (i === idx ? { ...item, q: val } : item)),
                            }));
                          }}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`edit-comp-faq-a-${idx}`}>Answer / Rule Details</Label>
                        <textarea
                          id={`edit-comp-faq-a-${idx}`}
                          rows={2}
                          required
                          minLength={2}
                          maxLength={1500}
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          value={pair.a}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditingComp((c) => ({
                              ...c,
                              faqPairs: (c.faqPairs || []).map((item, i) => (i === idx ? { ...item, a: val } : item)),
                            }));
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  {(!editingComp.faqPairs || editingComp.faqPairs.length === 0) && (
                    <p className="text-xs text-muted-foreground mb-0">
                      No FAQ or rule entries configured for this event yet.
                    </p>
                  )}
                </div>

                <AdminNotice variant="info">
                  No individual competition pricing. Global pass rates (₹{catalog.pricing_settings?.first_team_fee_inr ?? 250} first / ₹{catalog.pricing_settings?.repeat_team_fee_inr ?? 100} repeat) apply automatically.
                </AdminNotice>

                <div className="flex gap-2 pt-2">
                  <Button type="submit" className="flex-1" disabled={isBusy(`save_comp_${editingComp.id}`)}>
                    {isBusy(`save_comp_${editingComp.id}`) ? 'Saving...' : 'Save Competition'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isBusy(`save_comp_${editingComp.id}`)}
                    onClick={() => setEditingComp(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}

            {editingAccom && (
              <form onSubmit={handleSaveAccommodation} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-accom-price">Tariff / Person (INR)</Label>
                  <Input
                    id="edit-accom-price"
                    type="number"
                    min={0}
                    max={10000}
                    step={1}
                    required
                    value={editingAccom.price_per_person_inr}
                    onChange={(e) =>
                      setEditingAccom((a) => ({ ...a, price_per_person_inr: e.target.value }))
                    }
                  />
                </div>
                <div className="flex gap-2 pt-2">
                  <Button type="submit" className="flex-1" disabled={isBusy(`save_accom_${editingAccom.id}`)}>
                    {isBusy(`save_accom_${editingAccom.id}`) ? 'Saving...' : 'Save Tariff'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isBusy(`save_accom_${editingAccom.id}`)}
                    onClick={() => setEditingAccom(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
};

export default Admin;
