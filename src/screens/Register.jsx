import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Container, Row, Col, Card, Form, Button, Modal, Badge } from 'react-bootstrap';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, Check, Loader2, LogIn, Plus, X, Printer } from 'lucide-react';
import TitleJumbotron from '../components/Title_Jumbotron';
import { ThemedGravityStars } from '../components/ui/themed-gravity-stars';
import { competitionsList, groupCompetitionsByCategory, mergeCompetitionsWithDb } from '../content/events';
import { biharEngineeringColleges } from '../content/colleges';
import CollegeSelect from '../components/ui/CollegeSelect';
import ThemedSelect from '../components/ui/ThemedSelect';
import PaymentScreenshotField, { uploadPaymentScreenshot } from '../components/ui/PaymentScreenshotField';
import {
  getMissingProfileFields,
  TSHIRT_SIZE_OPTIONS,
  YEAR_OF_STUDY_OPTIONS,
} from '../lib/profileRequirements';
import {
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
  STAY_DAYS_OPTIONS,
  STAY_PLAN_META,
} from '../lib/competitionSelection';
import { cn } from '../lib/utils';
import {
  Questionnaire,
  QuestionnaireChoice,
  QuestionnaireChoiceDescription,
  QuestionnaireChoices,
  QuestionnaireDescription,
  QuestionnaireError,
  QuestionnaireInput,
  QuestionnaireItem,
  QuestionnaireTitle,
} from '../components/ui/questionnaire';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  callEdgeFunction,
  checkTeamNameAvailability,
  fetchPublicCompetitionsCatalog,
  isRegistrationOpen,
  isSupabaseConfigured,
  supabase,
} from '../lib/supabaseClient';
import { deriveFlagsFromAccommodationId } from '../lib/accommodation';
import './Register.scss';

const VALID_ACCOM_PLANS = new Set(['none', 'lodging', 'mess', 'both']);

const STEPS = [
  { id: 'delegate', title: 'Delegate Info' },
  { id: 'arenas', title: 'Arenas' },
  { id: 'accommodation', title: 'Stay & Mess' },
  { id: 'review', title: 'Review & Pay' },
];

const contentVariants = {
  hidden: { opacity: 0, x: 32 },
  visible: { opacity: 1, x: 0, transition: { duration: 0.25 } },
  exit: { opacity: 0, x: -32, transition: { duration: 0.18 } },
};

const Register = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { isLight } = useTheme();
  const {
    configured,
    session,
    profile,
    refreshProfile,
    registrationOpen: ctxRegOpen,
    signupOpen: ctxSignupOpen,
    signinOpen: ctxSigninOpen,
    registrationStatusLoading: ctxRegLoading,
    registrationStatusError,
    refreshRegistrationStatus,
  } = useAuth();
  const registrationOpen = typeof ctxRegOpen === 'boolean' ? ctxRegOpen : isRegistrationOpen();
  const signupOpen = typeof ctxSignupOpen === 'boolean' ? ctxSignupOpen : isRegistrationOpen();
  const signinOpen = typeof ctxSigninOpen === 'boolean' ? ctxSigninOpen : true;
  const showClosedNotice = !ctxRegLoading && !registrationStatusError && !registrationOpen;
  const registrationLocked = Boolean(ctxRegLoading || registrationStatusError) || !registrationOpen;

  const [catalog, setCatalog] = useState(competitionsList);
  const [accomRates, setAccomRates] = useState({ none: 0, lodging: 50, mess: 125, both: 175 });
  const [pricingSettings, setPricingSettings] = useState({ first_team_fee_inr: 250, repeat_team_fee_inr: 100 });
  const [hasPaidFirstPass, setHasPaidFirstPass] = useState(Boolean(profile?.has_paid_first_pass));
  const [existingRegs, setExistingRegs] = useState({ registrations: [], joinedRegistrations: [] });
  const [existingPaymentDetails, setExistingPaymentDetails] = useState(null);
  const [catalogWarning, setCatalogWarning] = useState('');

  // Form State (supports ?arena=...&plan=... deep links)
  const initialQuery = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const requestedArena = initialQuery.get('arena') || '';
  const requestedPlan = initialQuery.get('plan') || '';
  const requestedDays = initialQuery.get('days');

  const hasRequestedArena = competitionsList.some((c) => c.id === requestedArena);
  const initialPrimaryComp = hasRequestedArena
    ? competitionsList.find((c) => c.id === requestedArena)
    : null;
  const initialTeamRange = initialPrimaryComp ? parseTeamRange(initialPrimaryComp) : null;

  const initialAccomId = VALID_ACCOM_PLANS.has(requestedPlan) ? requestedPlan : 'none';

  const [formData, setFormData] = useState({
    fullName: '',
    rollNumber: '',
    phone: '',
    college: '',
    branch: '',
    yearOfStudy: '',
    teamName: '',
    primaryArena: hasRequestedArena ? requestedArena : '',
    teamSize: initialTeamRange ? String(initialTeamRange.min) : '',
    additionalArenas: [],
    accommodation: initialAccomId,
    accommodationDays: requestedDays ? clampStayDays(requestedDays) : null,
  });
  const [teamNameCheck, setTeamNameCheck] = useState({
    status: 'idle', // 'idle' | 'checking' | 'available' | 'taken' | 'error'
    conflicts: [],
  });

  const [currentStep, setCurrentStep] = useState(0);
  const [additionalSelection, setAdditionalSelection] = useState('');
  const [additionalArenaConfigs, setAdditionalArenaConfigs] = useState({});
  const [additionalNameChecks, setAdditionalNameChecks] = useState({});
  const [isOtherCollege, setIsOtherCollege] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [utrNumber, setUtrNumber] = useState('');
  const [utrScreenshot, setUtrScreenshot] = useState(null);
  const [copiedField, setCopiedField] = useState('');
  const [clipboardError, setClipboardError] = useState('');

  // Server integration state
  const [creatingReg, setCreatingReg] = useState(false);
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [utrCompressing, setUtrCompressing] = useState(false);
  const [formError, setFormError] = useState('');
  const [modalError, setModalError] = useState('');
  const [serverRegistration, setServerRegistration] = useState(null);
  const [paymentDetails, setPaymentDetails] = useState(null);
  const [submittedPayment, setSubmittedPayment] = useState(null);
  const [profileSetupForm, setProfileSetupForm] = useState({
    full_name: '',
    roll_number: '',
    phone: '',
    college: '',
    branch: '',
    year_of_study: '',
    tshirt_size: '',
  });
  const [isProfileOtherCollege, setIsProfileOtherCollege] = useState(false);
  const [savingProfileSetup, setSavingProfileSetup] = useState(false);
  const [profileSetupError, setProfileSetupError] = useState('');
  const [profileRefreshFailed, setProfileRefreshFailed] = useState(false);
  const [profileMissingKeys, setProfileMissingKeys] = useState([]);
  const [existingRegsLoading, setExistingRegsLoading] = useState(false);
  const [existingRegsError, setExistingRegsError] = useState('');
  const [primaryNameRetryNonce, setPrimaryNameRetryNonce] = useState(0);
  const [additionalNameRetryNonce, setAdditionalNameRetryNonce] = useState(0);
  const existingRegsSeqRef = useRef(0);
  const copyTimeoutRef = useRef(null);
  const idempotencyKeyRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const copyTimeout = copyTimeoutRef;
    return () => {
      mountedRef.current = false;
      if (copyTimeout.current) clearTimeout(copyTimeout.current);
    };
  }, []);

  // Pre-fill profile fields if authenticated
  useEffect(() => {
    if (!profile) return;
    if (profile.college && !biharEngineeringColleges.includes(profile.college)) {
      setIsOtherCollege(true);
      setIsProfileOtherCollege(true);
    }
    setProfileSetupForm({
      full_name: profile.full_name || '',
      roll_number: profile.roll_number || '',
      phone: profile.phone || '',
      college: profile.college || '',
      branch: profile.branch || '',
      year_of_study: profile.year_of_study || '',
      tshirt_size: profile.tshirt_size || '',
    });
    setFormData((prev) => ({
      ...prev,
      fullName: prev.fullName || profile.full_name || '',
      rollNumber: prev.rollNumber || profile.roll_number || '',
      phone: prev.phone || profile.phone || '',
      college: prev.college || profile.college || '',
      branch: prev.branch || profile.branch || '',
      yearOfStudy: prev.yearOfStudy || profile.year_of_study || '',
    }));
  }, [profile]);

  const isStaffUser = Boolean(profile?.role && ['super_admin', 'admin', 'coordinator'].includes(profile.role));
  const missingSavedProfileFields = useMemo(
    () => (configured && session && profile && !isStaffUser ? getMissingProfileFields(profile) : []),
    [configured, session, profile, isStaffUser],
  );
  const requiresProfileSetup = Boolean(
    registrationOpen && configured && session && profile && !isStaffUser && missingSavedProfileFields.length > 0,
  );

  useEffect(() => {
    if (requiresProfileSetup) {
      setProfileMissingKeys(missingSavedProfileFields.map((f) => f.key));
    } else {
      setProfileMissingKeys([]);
    }
  }, [requiresProfileSetup, missingSavedProfileFields]);

  const handleSaveProfileSetup = async (e) => {
    e.preventDefault();
    if (savingProfileSetup || !supabase || !session?.user?.id) return;
    const cleanPhone = profileSetupForm.phone.replace(/\D/g, '').slice(0, 10);
    const normalized = {
      full_name: profileSetupForm.full_name.trim(),
      roll_number: profileSetupForm.roll_number.trim(),
      phone: cleanPhone,
      college: profileSetupForm.college.trim(),
      branch: profileSetupForm.branch.trim(),
      year_of_study: profileSetupForm.year_of_study.trim(),
      tshirt_size: profileSetupForm.tshirt_size.trim().toUpperCase(),
    };
    const missing = getMissingProfileFields(normalized);
    if (missing.length > 0) {
      setProfileMissingKeys(missing.map((f) => f.key));
      setProfileSetupError(`Please complete ${missing.map((f) => f.label).join(', ')} to continue.`);
      return;
    }

    setSavingProfileSetup(true);
    setProfileSetupError('');
    setProfileRefreshFailed(false);
    try {
      const { error } = await supabase
        .from('profiles')
        .update(normalized)
        .eq('id', session.user.id);
      if (error) {
        if (mountedRef.current) setProfileSetupError(error.message || 'Could not save your profile.');
        return;
      }
      const refreshed = await refreshProfile();
      if (!mountedRef.current) return;
      if (!refreshed) {
        setProfileRefreshFailed(true);
        setProfileSetupError('Profile saved, but could not reload your latest details. Please click Retry.');
        return;
      }
      setFormData((prev) => ({
        ...prev,
        fullName: normalized.full_name,
        rollNumber: normalized.roll_number,
        phone: normalized.phone,
        college: normalized.college,
        branch: normalized.branch,
        yearOfStudy: normalized.year_of_study,
      }));
      setIsOtherCollege(Boolean(normalized.college) && !biharEngineeringColleges.includes(normalized.college));
    } catch (err) {
      if (mountedRef.current) setProfileSetupError(err?.message || 'Unable to save Account Profile right now.');
    } finally {
      if (mountedRef.current) setSavingProfileSetup(false);
    }
  };

  const handleRetryProfileRefresh = async () => {
    if (savingProfileSetup) return;
    setSavingProfileSetup(true);
    setProfileSetupError('');
    try {
      const refreshed = await refreshProfile();
      if (!mountedRef.current) return;
      if (!refreshed) {
        setProfileRefreshFailed(true);
        setProfileSetupError('Unable to reload your profile right now. Please try again.');
        return;
      }
      setProfileRefreshFailed(false);
      setFormData((prev) => ({
        ...prev,
        fullName: refreshed.full_name || prev.fullName,
        rollNumber: refreshed.roll_number || prev.rollNumber,
        phone: refreshed.phone || prev.phone,
        college: refreshed.college || prev.college,
        branch: refreshed.branch || prev.branch,
        yearOfStudy: refreshed.year_of_study || prev.yearOfStudy,
      }));
      if (refreshed.college) {
        setIsOtherCollege(!biharEngineeringColleges.includes(refreshed.college));
      }
    } catch (err) {
      if (mountedRef.current) {
        setProfileRefreshFailed(true);
        setProfileSetupError(err?.message || 'Unable to reload your profile right now.');
      }
    } finally {
      if (mountedRef.current) setSavingProfileSetup(false);
    }
  };

  // Sync authoritative active tariffs & limits from Supabase if configured
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let mounted = true;
    Promise.all([
      fetchPublicCompetitionsCatalog(),
      supabase.from('accommodation_plans').select('id, price_per_person_inr, is_active').eq('is_active', true),
      supabase.from('pricing_settings').select('first_team_fee_inr, repeat_team_fee_inr').eq('id', 'default').maybeSingle(),
    ]).then(([cRes, aRes, pRes]) => {
      if (!mounted) return;
      if (cRes.error || aRes.error || pRes?.error) {
        console.error('[Register] Catalog sync error:', cRes.error || aRes.error || pRes?.error);
        setCatalogWarning('Live catalog sync unavailable; showing bundled rates. Server-side checkout totals remain authoritative.');
      }
      if (pRes?.data) {
        setPricingSettings({
          first_team_fee_inr: Number(pRes.data.first_team_fee_inr ?? 250),
          repeat_team_fee_inr: Number(pRes.data.repeat_team_fee_inr ?? 100),
        });
      }
      if (Array.isArray(cRes.data) && cRes.data.length > 0) {
        const nextCatalog = mergeCompetitionsWithDb(cRes.data);
        setCatalog(nextCatalog);
        const activeIds = new Set(nextCatalog.map((c) => c.id));
        setFormData((prev) => {
          const nextPrimary = prev.primaryArena
            ? (activeIds.has(prev.primaryArena) ? prev.primaryArena : '')
            : '';
          return {
            ...prev,
            primaryArena: nextPrimary,
            additionalArenas: prev.additionalArenas.filter((id) => id !== nextPrimary && activeIds.has(id)),
          };
        });
        setAdditionalSelection((prev) => (prev && activeIds.has(prev) ? prev : ''));
      }
      if (Array.isArray(aRes.data) && aRes.data.length > 0) {
        const nextRates = { none: 0, lodging: 50, mess: 125, both: 175 };
        for (const row of aRes.data) {
          nextRates[row.id] = Number(row.price_per_person_inr);
        }
        setAccomRates(nextRates);
      }
    }).catch(() => {
      if (mounted) {
        setCatalogWarning('Live catalog sync unavailable; showing bundled rates. Server-side checkout totals remain authoritative.');
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    setHasPaidFirstPass(Boolean(profile?.has_paid_first_pass));
    if (!isSupabaseConfigured || !supabase || !session?.user?.id) {
      return;
    }
    let active = true;
    supabase
      .from('profiles')
      .select('has_paid_first_pass')
      .eq('id', session.user.id)
      .maybeSingle()
      .then((res) => {
        if (!active || !res?.data) return;
        if (typeof res.data.has_paid_first_pass === 'boolean') {
          setHasPaidFirstPass(res.data.has_paid_first_pass);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [session?.user?.id, profile?.has_paid_first_pass]);

  const loadExistingRegistrations = useCallback(async () => {
    if (!configured || !session?.user?.id) {
      setExistingRegs({ registrations: [], joinedRegistrations: [] });
      setExistingPaymentDetails(null);
      setExistingRegsError('');
      setExistingRegsLoading(false);
      return;
    }
    const seq = ++existingRegsSeqRef.current;
    setExistingRegsLoading(true);
    setExistingRegsError('');
    try {
      const res = await callEdgeFunction('get-my-registrations', { method: 'GET' });
      if (existingRegsSeqRef.current !== seq || !res) return;
      setExistingRegs({
        registrations: Array.isArray(res.registrations) ? res.registrations : [],
        joinedRegistrations: Array.isArray(res.joined_registrations) ? res.joined_registrations : [],
      });
      setExistingPaymentDetails(res.payment_details || null);
    } catch (err) {
      if (existingRegsSeqRef.current !== seq) return;
      setExistingRegsError(err?.message || 'Unable to load your existing passes and registrations.');
    } finally {
      if (existingRegsSeqRef.current === seq) {
        setExistingRegsLoading(false);
      }
    }
  }, [configured, session?.user?.id]);

  useEffect(() => {
    void loadExistingRegistrations();
    return () => {
      existingRegsSeqRef.current += 1;
    };
  }, [loadExistingRegistrations]);

  const isEditableDraft = Boolean(
    serverRegistration?.id &&
      ['PENDING_PAYMENT', 'REJECTED'].includes(String(serverRegistration.status || '').toUpperCase()) &&
      !submittedPayment,
  );
  const activeDraftId = isEditableDraft ? String(serverRegistration.id) : '';

  const unpaidDraftRegistrations = useMemo(() => {
    const list = Array.isArray(existingRegs.registrations) ? existingRegs.registrations : [];
    return list.filter((reg) => {
      if (!reg?.id) return false;
      const st = String(reg.status || '').toUpperCase();
      if (st !== 'PENDING_PAYMENT' && st !== 'REJECTED') return false;
      const hasActivePay =
        Array.isArray(reg.payments) &&
        reg.payments.some((p) => {
          const ps = String(p?.status || '').toUpperCase();
          return ps === 'PENDING_VERIFICATION' || ps === 'VERIFIED';
        });
      if (hasActivePay) return false;
      const hasVerifiedMembers =
        Array.isArray(reg.members) &&
        reg.members.some((m) => String(m?.payment_status || '').toUpperCase() === 'VERIFIED');
      return !hasVerifiedMembers;
    });
  }, [existingRegs.registrations]);

  const latestResumeDraft = useMemo(
    () =>
      unpaidDraftRegistrations.find(
        (reg) => Boolean(reg.team_name) || reg.computed_total_inr != null,
      ) || null,
    [unpaidDraftRegistrations],
  );

  const findOwnDraftByTeamName = (competitionId, rawTeamName) => {
    const targetName = normalizeTeamName(rawTeamName).toLowerCase();
    if (!competitionId || targetName.length < 2) return null;
    return (
      unpaidDraftRegistrations.find((reg) => {
        if (activeDraftId && String(reg.id) === activeDraftId) return false;
        if (
          reg.primary_arena_id === competitionId &&
          normalizeTeamName(reg.team_name).toLowerCase() === targetName
        ) {
          return true;
        }
        return (
          Array.isArray(reg.arenas) &&
          reg.arenas.some(
            (a) =>
              a?.competition_id === competitionId &&
              normalizeTeamName(a.team_name || reg.team_name).toLowerCase() === targetName,
          )
        );
      }) || null
    );
  };

  const hydrateFromDraft = (reg, targetStep = 1) => {
    if (!reg?.id) return;
    const rawExtras = Array.isArray(reg.arenas)
      ? reg.arenas.filter((a) => !a.is_primary && a.competition_id && a.competition_id !== reg.primary_arena_id)
      : [];
    const nextAdditionalConfigs = {};
    for (const arena of rawExtras) {
      const comp = catalog.find((c) => c.id === arena.competition_id) || arena.competition || null;
      nextAdditionalConfigs[arena.competition_id] = {
        teamSize: String(clampTeamSize(comp, arena.team_size ?? reg.team_size)),
        teamName: normalizeTeamName(arena.team_name || reg.team_name || ''),
      };
    }
    const primaryInfo = catalog.find((c) => c.id === reg.primary_arena_id) || null;
    const range = parseTeamRange(primaryInfo);
    const clampedSize = Math.min(range.max, Math.max(range.min, Number(reg.team_size) || range.min));
    const draftAccomId = VALID_ACCOM_PLANS.has(reg.accommodation_id) ? reg.accommodation_id : 'none';
    const collegeVal = reg.college || '';

    setFormData((prev) => ({
      ...prev,
      fullName: reg.full_name || prev.fullName,
      rollNumber: reg.roll_number || prev.rollNumber,
      phone: reg.phone || prev.phone,
      college: collegeVal || prev.college,
      branch: reg.branch || prev.branch,
      yearOfStudy: reg.year_of_study || prev.yearOfStudy,
      teamName: reg.team_name || prev.teamName,
      primaryArena: reg.primary_arena_id || prev.primaryArena,
      teamSize: String(clampedSize),
      additionalArenas: rawExtras.map((a) => a.competition_id),
      accommodation: draftAccomId,
      accommodationDays: draftAccomId === 'none' ? null : clampStayDays(reg.accommodation_days),
    }));
    if (collegeVal) {
      setIsOtherCollege(!biharEngineeringColleges.includes(collegeVal));
    }
    setAdditionalArenaConfigs(nextAdditionalConfigs);
    setAdditionalSelection('');
    setServerRegistration(reg);
    if (existingPaymentDetails) {
      setPaymentDetails(existingPaymentDetails);
    }
    setSubmittedPayment(null);
    setUtrNumber('');
    setUtrScreenshot(null);
    setClipboardError('');
    setFormError('');
    setModalError('');
    setCurrentStep(targetStep);
  };

  const alreadyParticipatingMap = useMemo(
    () => collectUserParticipatingArenas(existingRegs),
    [existingRegs],
  );

  useEffect(() => {
    if (!alreadyParticipatingMap.size) return;
    if (formData.primaryArena && alreadyParticipatingMap.has(formData.primaryArena)) {
      const info = alreadyParticipatingMap.get(formData.primaryArena);
      setFormError(
        `You are already registered or part of a team for ${info?.title || formData.primaryArena} (${info?.passCode || 'Existing Pass'}). Please choose a different event.`,
      );
      setFormData((prev) => ({
        ...prev,
        primaryArena: '',
        teamSize: '',
        additionalArenas: prev.additionalArenas.filter((id) => !alreadyParticipatingMap.has(id)),
      }));
    } else if (formData.additionalArenas.some((id) => alreadyParticipatingMap.has(id))) {
      setFormData((prev) => ({
        ...prev,
        additionalArenas: prev.additionalArenas.filter((id) => !alreadyParticipatingMap.has(id)),
      }));
    }
  }, [alreadyParticipatingMap, formData.primaryArena, formData.additionalArenas]);

  const primaryComp = useMemo(
    () => (formData.primaryArena ? catalog.find((c) => c.id === formData.primaryArena) || null : null),
    [catalog, formData.primaryArena],
  );

  const teamRange = useMemo(() => parseTeamRange(primaryComp), [primaryComp]);

  // Keep teamSize inside allowed bounds when switching competitions
  useEffect(() => {
    if (!formData.primaryArena || !primaryComp) return;
    const numeric = parseInt(formData.teamSize, 10) || teamRange.min;
    if (numeric < teamRange.min || numeric > teamRange.max) {
      setFormData((prev) => ({ ...prev, teamSize: String(teamRange.min) }));
    }
  }, [formData.primaryArena, primaryComp, teamRange.min, teamRange.max, formData.teamSize]);

  const parsedTeamSize = Math.min(teamRange.max, Math.max(teamRange.min, parseInt(formData.teamSize, 10) || teamRange.min));
  const rawStayDaysNum =
    formData.accommodationDays == null || formData.accommodationDays === ''
      ? NaN
      : Number(formData.accommodationDays);
  const hasSelectedStayDays =
    formData.accommodation === 'none' ||
    (Number.isInteger(rawStayDaysNum) && rawStayDaysNum >= 1 && rawStayDaysNum <= 7);
  const stayDays =
    formData.accommodation === 'none' ? 1 : (hasSelectedStayDays ? rawStayDaysNum : null);
  const passFee = hasPaidFirstPass ? pricingSettings.repeat_team_fee_inr : pricingSettings.first_team_fee_inr;
  const additionalCost = formData.additionalArenas.length * pricingSettings.repeat_team_fee_inr;
  const accomCost =
    formData.accommodation === 'none' || !hasSelectedStayDays
      ? 0
      : computeIndividualStayFee(formData.accommodation, stayDays, accomRates);
  const previewTotal = passFee + additionalCost + accomCost;

  const authoritativeTotal = serverRegistration ? Number(serverRegistration.computed_total_inr) : previewTotal;
  const bankName = String(paymentDetails?.bank_name || '').trim();
  const accountNumber = String(paymentDetails?.account_number || '').trim();
  const ifscCode = String(paymentDetails?.ifsc_code || '').trim();
  const isBankConfigured = Boolean(paymentDetails?.configured && bankName && accountNumber && ifscCode);
  const passRef = serverRegistration?.pass_code || 'TR27-PREVIEW';

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      if (name === 'phone') {
        return { ...prev, phone: value.replace(/\D/g, '').slice(0, 10) };
      }
      if (name === 'primaryArena') {
        if (!value) {
          return { ...prev, primaryArena: '', teamSize: '' };
        }
        const nextComp = catalog.find((c) => c.id === value) || catalog[0];
        const nextRange = parseTeamRange(nextComp);
        const curTeam = parseInt(prev.teamSize, 10) || nextRange.min;
        const clamped = Math.min(nextRange.max, Math.max(nextRange.min, curTeam));
        return {
          ...prev,
          primaryArena: value,
          teamSize: String(clamped),
          additionalArenas: prev.additionalArenas.filter((id) => id !== value),
        };
      }
      if (name === 'teamSize') {
        const numeric = parseInt(value, 10) || teamRange.min;
        const clamped = Math.min(teamRange.max, Math.max(teamRange.min, numeric));
        return { ...prev, teamSize: String(clamped) };
      }
      if (name === 'accommodation') {
        return {
          ...prev,
          accommodation: value,
          accommodationDays: value === 'none' ? null : prev.accommodationDays,
        };
      }
      return { ...prev, [name]: value };
    });
    if (name === 'primaryArena' && value) {
      setAdditionalArenaConfigs((prev) => {
        if (!prev[value]) return prev;
        const next = { ...prev };
        delete next[value];
        return next;
      });
    }
  };

  const handleFieldChange = (name, value) => {
    handleChange({ target: { name, value } });
  };

  const getAdditionalConfig = (compId) => {
    const comp = catalog.find((c) => c.id === compId) || null;
    const raw = additionalArenaConfigs[compId];
    const teamSize = String(clampTeamSize(comp, raw?.teamSize));
    const teamName = typeof raw?.teamName === 'string' ? raw.teamName : '';
    return { comp, teamSize, teamName };
  };

  const isStepValid = () => {
    switch (currentStep) {
      case 0:
        return (
          formData.fullName.trim().length >= 2 &&
          formData.rollNumber.trim().length >= 2 &&
          /^\d{10}$/.test(formData.phone) &&
          formData.college.trim().length >= 2 &&
          formData.branch.trim().length >= 2 &&
          YEAR_OF_STUDY_OPTIONS.includes(formData.yearOfStudy.trim())
        );
      case 1: {
        const primaryValid =
          Boolean(formData.primaryArena) &&
          !alreadyParticipatingMap.has(formData.primaryArena) &&
          parsedTeamSize >= teamRange.min &&
          formData.teamName.trim().length >= 2 &&
          teamNameCheck.status !== 'taken' &&
          teamNameCheck.status !== 'checking' &&
          teamNameCheck.status !== 'error';
        if (!primaryValid) return false;
        return formData.additionalArenas.every((aId) => {
          if (alreadyParticipatingMap.has(aId)) return false;
          const { teamName } = getAdditionalConfig(aId);
          const checkStatus = additionalNameChecks[aId]?.status;
          return (
            normalizeTeamName(teamName).length >= 2 &&
            checkStatus !== 'taken' &&
            checkStatus !== 'checking' &&
            checkStatus !== 'error'
          );
        });
      }
      case 2:
        return VALID_ACCOM_PLANS.has(formData.accommodation) && hasSelectedStayDays;
      default:
        return true;
    }
  };

  const nextStep = () => {
    if (currentStep < STEPS.length - 1 && isStepValid()) {
      setCurrentStep((prev) => prev + 1);
    }
  };

  const prevStep = () => {
    if (currentStep > 0) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  const handleAddArena = (overrideId) => {
    const targetId = typeof overrideId === 'string' ? overrideId : additionalSelection;
    if (targetId && alreadyParticipatingMap.has(targetId)) {
      const info = alreadyParticipatingMap.get(targetId);
      setFormError(
        `You are already registered or part of a team for ${info?.title || targetId}. You cannot register again for the same event.`,
      );
      setAdditionalSelection('');
      return;
    }
    if (
      targetId &&
      targetId !== formData.primaryArena &&
      !formData.additionalArenas.includes(targetId)
    ) {
      const comp = catalog.find((c) => c.id === targetId) || null;
      setFormData((prev) => ({
        ...prev,
        additionalArenas: [...prev.additionalArenas, targetId],
      }));
      setAdditionalArenaConfigs((prev) => ({
        ...prev,
        [targetId]: buildDefaultAdditionalEntry(comp, formData.teamName),
      }));
      setAdditionalSelection('');
    }
  };

  const handleRemoveArena = (id) => {
    setFormData((prev) => ({
      ...prev,
      additionalArenas: prev.additionalArenas.filter((a) => a !== id),
    }));
    setAdditionalArenaConfigs((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setAdditionalNameChecks((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const updateAdditionalArenaConfig = (id, patch) => {
    setAdditionalArenaConfigs((prev) => {
      const comp = catalog.find((c) => c.id === id) || null;
      const current = prev[id] || buildDefaultAdditionalEntry(comp, '');
      return {
        ...prev,
        [id]: {
          ...current,
          ...patch,
        },
      };
    });
  };

  // Live team name uniqueness check for the Primary Competition (only once Primary Competition is selected)
  useEffect(() => {
    const cleaned = normalizeTeamName(formData.teamName);
    if (!formData.primaryArena || cleaned.length < 2) {
      setTeamNameCheck({ status: 'idle', conflicts: [] });
      return;
    }
    if (!isSupabaseConfigured) {
      setTeamNameCheck({ status: 'available', conflicts: [] });
      return;
    }

    let cancelled = false;
    setTeamNameCheck((prev) => ({ ...prev, status: 'checking' }));
    const compId = formData.primaryArena;
    const timer = setTimeout(() => {
      const checkPromise = activeDraftId
        ? checkTeamNameAvailability(cleaned, [compId], activeDraftId)
        : checkTeamNameAvailability(cleaned, [compId]);
      checkPromise
        .then((res) => {
          if (cancelled) return;
          if (res?.available === false) {
            setTeamNameCheck({
              status: 'taken',
              conflicts: Array.isArray(res.conflicting_competition_ids) ? res.conflicting_competition_ids : [compId],
            });
          } else {
            setTeamNameCheck({ status: 'available', conflicts: [] });
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setTeamNameCheck({
              status: 'error',
              conflicts: [],
              error: err?.message || 'Unable to verify team name right now.',
            });
          }
        });
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [formData.teamName, formData.primaryArena, activeDraftId, primaryNameRetryNonce]);

  // Live per-competition team name check for each added Additional Competition
  const additionalCheckInputsKey = useMemo(
    () =>
      JSON.stringify(
        formData.additionalArenas.map((id) => ({
          id,
          teamName: normalizeTeamName(additionalArenaConfigs[id]?.teamName),
        })),
      ),
    [formData.additionalArenas, additionalArenaConfigs],
  );

  useEffect(() => {
    const entries = JSON.parse(additionalCheckInputsKey);
    if (!entries.length) {
      setAdditionalNameChecks({});
      return;
    }

    const immediate = {};
    const pending = [];
    for (const entry of entries) {
      if (entry.teamName.length < 2) {
        immediate[entry.id] = { status: 'idle' };
      } else if (!isSupabaseConfigured) {
        immediate[entry.id] = { status: 'available' };
      } else {
        immediate[entry.id] = { status: 'checking' };
        pending.push(entry);
      }
    }
    setAdditionalNameChecks(immediate);
    if (pending.length === 0) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      Promise.all(
        pending.map(async (entry) => {
          try {
            const res = activeDraftId
              ? await checkTeamNameAvailability(entry.teamName, [entry.id], activeDraftId)
              : await checkTeamNameAvailability(entry.teamName, [entry.id]);
            return [entry.id, { status: res?.available === false ? 'taken' : 'available' }];
          } catch (err) {
            return [entry.id, { status: 'error', error: err?.message || 'Unable to verify team name right now.' }];
          }
        }),
      ).then((results) => {
        if (cancelled) return;
        setAdditionalNameChecks((prev) => {
          const next = { ...prev };
          for (const [id, state] of results) {
            next[id] = state;
          }
          return next;
        });
      });
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [additionalCheckInputsKey, activeDraftId, additionalNameRetryNonce]);

  const structuredAdditionalArenas = useMemo(
    () =>
      formData.additionalArenas.map((aId) => {
        const comp = catalog.find((c) => c.id === aId) || null;
        const raw = additionalArenaConfigs[aId];
        return {
          competition_id: aId,
          team_size: clampTeamSize(comp, raw?.teamSize),
          team_name: normalizeTeamName(raw?.teamName) || normalizeTeamName(formData.teamName),
        };
      }),
    [formData.additionalArenas, formData.teamName, additionalArenaConfigs, catalog],
  );

  // Invalidate idempotency key whenever form registration details change
  const regPayloadKey = JSON.stringify([
    formData.fullName.trim(),
    formData.rollNumber.trim(),
    formData.phone.replace(/\D/g, ''),
    formData.college.trim(),
    formData.branch.trim(),
    formData.yearOfStudy.trim(),
    formData.teamName.trim(),
    formData.primaryArena,
    parsedTeamSize,
    structuredAdditionalArenas,
    formData.accommodation,
    formData.accommodationDays,
  ]);
  const lastPayloadKeyRef = useRef(regPayloadKey);
  if (lastPayloadKeyRef.current !== regPayloadKey) {
    lastPayloadKeyRef.current = regPayloadKey;
    idempotencyKeyRef.current = null;
  }

  const buildFeeItems = useCallback(
    ({
      primaryArenaId,
      primaryTeamSize,
      extraEntries,
      accomId,
      accomDays,
      primaryPassAmount,
      extraTotalAmount = null,
      stayAmount,
    }) => {
      const pComp = primaryArenaId ? catalog.find((c) => c.id === primaryArenaId) || null : null;
      const items = [
        {
          key: 'primary-pass',
          title: !hasPaidFirstPass ? 'First Pass Fee' : 'Repeat Pass Fee',
          subtitle: `${pComp?.title || primaryArenaId || 'Primary Competition'} · ${
            primaryTeamSize === 1 ? 'Solo Entry' : `Leader · Team of ${primaryTeamSize}`
          }`,
          note: !hasPaidFirstPass
            ? `Covers your 1st verified event pass (future events cost ₹${pricingSettings.repeat_team_fee_inr})`
            : '1st pass already verified on your account',
          amount: primaryPassAmount,
        },
      ];

      if (extraEntries.length > 0) {
        const perExtraFallback =
          extraTotalAmount != null && extraEntries.length > 0
            ? Math.round(extraTotalAmount / extraEntries.length)
            : pricingSettings.repeat_team_fee_inr;
        for (const addItem of extraEntries) {
          const addComp = catalog.find((c) => c.id === addItem.competition_id);
          const itemFee =
            addItem.fee_snapshot_inr != null
              ? Number(addItem.fee_snapshot_inr)
              : perExtraFallback;
          items.push({
            key: `add-${addItem.competition_id}`,
            title: `Extra Arena · ${addComp?.title || addItem.title || addItem.competition_id}`,
            subtitle: addItem.team_size === 1 ? 'Solo Entry' : `Team of ${addItem.team_size}`,
            note: 'Additional competition pass fee',
            amount: itemFee,
          });
        }
      } else if (extraTotalAmount != null && extraTotalAmount > 0) {
        items.push({
          key: 'add-extra-summary',
          title: 'Extra Arenas',
          subtitle: 'Additional competition passes',
          note: 'Additional competition pass fee',
          amount: extraTotalAmount,
        });
      }

      const stayMeta = STAY_PLAN_META[accomId] || STAY_PLAN_META.none;
      const stayRate = accomRates[accomId] ?? 0;
      items.push({
        key: 'stay',
        title: `Your Campus Stay · ${stayMeta.title}`,
        subtitle:
          accomId === 'none'
            ? 'Day scholar / no campus stay'
            : `₹${stayRate}/day × ${accomDays} ${accomDays === 1 ? 'day' : 'days'}`,
        note:
          accomId === 'none'
            ? 'No lodging or mess charges'
            : primaryTeamSize > 1
              ? 'Applies to you only — teammates pay their own stay when joining'
              : 'Individual campus stay & dining',
        amount: stayAmount,
      });

      return items;
    },
    [catalog, hasPaidFirstPass, pricingSettings.repeat_team_fee_inr, accomRates],
  );

  const feeLineItems = useMemo(
    () =>
      buildFeeItems({
        primaryArenaId: formData.primaryArena,
        primaryTeamSize: parsedTeamSize,
        extraEntries: structuredAdditionalArenas,
        accomId: formData.accommodation,
        accomDays: stayDays,
        primaryPassAmount: passFee,
        stayAmount: accomCost,
      }),
    [buildFeeItems, formData.primaryArena, parsedTeamSize, structuredAdditionalArenas, formData.accommodation, stayDays, passFee, accomCost],
  );

  const modalExtraEntries = useMemo(() => {
    if (!serverRegistration?.id) return structuredAdditionalArenas;
    const rawArenas = Array.isArray(serverRegistration.arenas) ? serverRegistration.arenas : [];
    const srvExtras = rawArenas
      .filter((a) => !a.is_primary && a.competition_id && a.competition_id !== serverRegistration.primary_arena_id)
      .map((a) => ({
        competition_id: a.competition_id,
        title: a.competition?.title || '',
        team_size: Number(a.team_size || serverRegistration.team_size || 1),
        fee_snapshot_inr: a.fee_snapshot_inr,
      }));
    if (srvExtras.length > 0) return srvExtras;
    const rawIds = Array.isArray(serverRegistration.additional_arena_ids) ? serverRegistration.additional_arena_ids : [];
    return rawIds
      .filter((id) => id && id !== serverRegistration.primary_arena_id)
      .map((id) => ({
        competition_id: id,
        team_size: Number(serverRegistration.team_size || 1),
      }));
  }, [serverRegistration, structuredAdditionalArenas]);

  const modalFeeLineItems = useMemo(() => {
    if (!serverRegistration?.id) return feeLineItems;
    const srvAccomId = VALID_ACCOM_PLANS.has(serverRegistration.accommodation_id)
      ? serverRegistration.accommodation_id
      : 'none';
    const srvDays = srvAccomId === 'none' ? 1 : clampStayDays(serverRegistration.accommodation_days);
    const srvStayAmount =
      serverRegistration.accommodation_fee_snapshot_inr != null
        ? Number(serverRegistration.accommodation_fee_snapshot_inr)
        : computeIndividualStayFee(srvAccomId, srvDays, accomRates);
    const srvPassAmount =
      serverRegistration.team_entry_fee_snapshot_inr != null
        ? Number(serverRegistration.team_entry_fee_snapshot_inr)
        : serverRegistration.primary_fee_snapshot_inr != null
          ? Number(serverRegistration.primary_fee_snapshot_inr)
          : passFee;
    const srvExtraTotal =
      serverRegistration.additional_fee_snapshot_inr != null
        ? Number(serverRegistration.additional_fee_snapshot_inr)
        : null;
    return buildFeeItems({
      primaryArenaId: serverRegistration.primary_arena_id,
      primaryTeamSize: Number(serverRegistration.team_size || 1),
      extraEntries: modalExtraEntries,
      accomId: srvAccomId,
      accomDays: srvDays,
      primaryPassAmount: srvPassAmount,
      extraTotalAmount: srvExtraTotal,
      stayAmount: srvStayAmount,
    });
  }, [serverRegistration, feeLineItems, buildFeeItems, accomRates, passFee, modalExtraEntries]);

  const handleOpenGateway = async (e) => {
    e.preventDefault();
    if (creatingReg) return;
    setFormError('');
    setModalError('');
    setClipboardError('');

    const cleanPhone = formData.phone.replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      setFormError('Please enter a valid 10-digit WhatsApp / contact phone number.');
      return;
    }

    if (formData.teamName.trim().length < 2) {
      setFormError('Please enter a Team Name (at least 2 characters).');
      return;
    }
    if (teamNameCheck.status === 'taken') {
      setFormError('This team name is not available for your primary competition. Please choose another name.');
      return;
    }
    if (teamNameCheck.status === 'checking' || teamNameCheck.status === 'error') {
      setFormError('Unable to verify your primary team name availability right now. Please retry the check before submitting.');
      return;
    }
    for (const addEntry of structuredAdditionalArenas) {
      if (addEntry.team_name.length < 2) {
        const compTitle = catalog.find((c) => c.id === addEntry.competition_id)?.title || addEntry.competition_id;
        setFormError(`Please enter a Team / Entry Name (at least 2 characters) for ${compTitle}.`);
        return;
      }
      const addCheckStatus = additionalNameChecks[addEntry.competition_id]?.status;
      if (addCheckStatus === 'taken') {
        const compTitle = catalog.find((c) => c.id === addEntry.competition_id)?.title || addEntry.competition_id;
        setFormError(`The chosen team name is already taken in ${compTitle}. Please pick another name.`);
        return;
      }
      if (addCheckStatus === 'checking' || addCheckStatus === 'error') {
        const compTitle = catalog.find((c) => c.id === addEntry.competition_id)?.title || addEntry.competition_id;
        setFormError(`Could not verify the team name for ${compTitle}. Please retry the availability check.`);
        return;
      }
    }

    if (registrationLocked) {
      setFormError(
        ctxRegLoading
          ? 'Checking registration status...'
          : registrationStatusError || 'Registrations open soon.',
      );
      return;
    }

    if (!configured) {
      setFormError('Backend service is not configured. Registration cannot be completed right now.');
      return;
    }

    if (!session) {
      navigate('/signin?redirect=/register');
      return;
    }

    if (requiresProfileSetup) {
      setFormError('Complete and save your Account Profile before creating a new registration.');
      return;
    }

    const selectedArenas = [formData.primaryArena, ...formData.additionalArenas].filter(Boolean);
    const conflictId = selectedArenas.find((id) => alreadyParticipatingMap.has(id));
    if (conflictId) {
      const info = alreadyParticipatingMap.get(conflictId);
      setFormError(
        `You are already registered or part of a team for ${info?.title || conflictId}. You cannot register again for the same event.`,
      );
      return;
    }

    if (!hasSelectedStayDays) {
      setFormError('Please select the number of days (1 to 7) for your campus stay plan.');
      return;
    }

    setCreatingReg(true);
    try {
      const leaderFlags = deriveFlagsFromAccommodationId(formData.accommodation);
      const sharedBody = {
        full_name: formData.fullName.trim(),
        team_name: formData.teamName.trim(),
        roll_number: formData.rollNumber.trim(),
        phone: cleanPhone,
        college: formData.college.trim(),
        branch: formData.branch.trim(),
        year_of_study: formData.yearOfStudy.trim(),
        primary_arena_id: formData.primaryArena,
        team_size: parsedTeamSize,
        additional_arena_ids: formData.additionalArenas,
        ...(structuredAdditionalArenas.length > 0 ? { additional_arenas: structuredAdditionalArenas } : {}),
        accommodation_id: formData.accommodation,
        accommodation_days: formData.accommodation === 'none' ? 1 : stayDays,
        accommodation_payment_mode: 'individual',
        leader_wants_mess: leaderFlags.wantsMess,
        leader_wants_stay: leaderFlags.wantsStay,
      };

      let result;
      if (activeDraftId) {
        result = await callEdgeFunction('update-registration', {
          method: 'PATCH',
          body: {
            registration_id: activeDraftId,
            ...sharedBody,
          },
        });
      } else {
        if (!idempotencyKeyRef.current) {
          idempotencyKeyRef.current =
            typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
              ? crypto.randomUUID()
              : `reg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        }
        result = await callEdgeFunction('create-registration', {
          method: 'POST',
          body: {
            ...sharedBody,
            idempotency_key: idempotencyKeyRef.current,
          },
        });
      }

      const savedReg = result.registration;
      const isAutoVerified = String(savedReg?.status || '').toUpperCase() === 'VERIFIED';
      if (isAutoVerified) {
        // Clear idempotency & arena selection before updating existingRegs so the duplicate-arena effect does not fire a false error
        idempotencyKeyRef.current = null;
        setFormData((prev) => ({
          ...prev,
          teamName: '',
          primaryArena: '',
          teamSize: '',
          additionalArenas: [],
        }));
        setAdditionalArenaConfigs({});
        setAdditionalSelection('');
      }
      setServerRegistration(savedReg);
      setPaymentDetails(result.payment_details || result.upi_payment || paymentDetails || existingPaymentDetails || null);
      if (savedReg?.id) {
        setExistingRegs((prev) => {
          const list = Array.isArray(prev.registrations) ? prev.registrations : [];
          const exists = list.some((r) => String(r.id) === String(savedReg.id));
          return {
            ...prev,
            registrations: exists
              ? list.map((r) => (String(r.id) === String(savedReg.id) ? { ...r, ...savedReg } : r))
              : [savedReg, ...list],
          };
        });
      }
      setSubmittedPayment(null);
      setUtrNumber('');
      setUtrScreenshot(null);
      setFormError('');
      setShowCheckoutModal(true);
      refreshProfile().catch(() => {});
    } catch (err) {
      setFormError(err.message || 'Unable to save registration. Please check your entries.');
    } finally {
      setCreatingReg(false);
    }
  };

  const handleCopyBankField = async (value, fieldKey) => {
    if (!value) return;
    setClipboardError('');
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(value);
      setCopiedField(fieldKey);
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = setTimeout(() => setCopiedField(''), 2000);
    } catch {
      setClipboardError(`Copy failed — please enter manually: ${value}`);
    }
  };

  const handleFinalVerify = async (e) => {
    e.preventDefault();
    if (submittingUtr || utrCompressing) return;
    setModalError('');
    if (registrationLocked) {
      setModalError(
        ctxRegLoading
          ? 'Checking registration status...'
          : registrationStatusError || 'Registrations open soon.',
      );
      return;
    }
    const cleanUtr = utrNumber.trim();
    if (!cleanUtr || !/^\d{12}$/.test(cleanUtr)) {
      setModalError('Please enter a valid 12-digit numeric UPI UTR / Transaction Reference Number (digits only).');
      return;
    }
    if (!serverRegistration?.id) {
      setModalError('Registration reference missing. Please create registration first.');
      return;
    }

    setSubmittingUtr(true);
    try {
      let screenshotPath = null;
      if (utrScreenshot) {
        screenshotPath = await uploadPaymentScreenshot({
          targetType: 'registration',
          targetId: serverRegistration.id,
          compressed: utrScreenshot,
        });
      }
      const res = await callEdgeFunction('submit-utr', {
        method: 'POST',
        body: {
          registration_id: serverRegistration.id,
          utr_number: cleanUtr,
          ...(screenshotPath ? { screenshot_path: screenshotPath } : {}),
        },
      });
      idempotencyKeyRef.current = null;
      const nextStatus = String(res?.registration?.status || 'PENDING_VERIFICATION').toUpperCase();
      setSubmittedPayment(res.payment);
      setUtrScreenshot(null);
      setServerRegistration((prev) =>
        prev
          ? {
              ...prev,
              status: nextStatus,
              payments: [res.payment, ...(Array.isArray(prev.payments) ? prev.payments : [])],
            }
          : prev,
      );
      setExistingRegs((prev) => {
        const list = Array.isArray(prev.registrations) ? prev.registrations : [];
        return {
          ...prev,
          registrations: list.map((r) =>
            String(r.id) === String(serverRegistration.id)
              ? {
                  ...r,
                  status: nextStatus,
                  payments: [res.payment, ...(Array.isArray(r.payments) ? r.payments : [])],
                }
              : r,
          ),
        };
      });
    } catch (err) {
      setModalError(err.message || 'UTR submission failed. Please verify the number and try again.');
    } finally {
      setSubmittingUtr(false);
    }
  };

  const primaryCompGroups = useMemo(
    () =>
      groupCompetitionsByCategory(catalog).map((group) => ({
        label: `${group.code} — ${group.label.toUpperCase()}`,
        options: group.items.map((comp) => {
          const joinedInfo = alreadyParticipatingMap.get(comp.id);
          return {
            value: comp.id,
            label: joinedInfo
              ? `${comp.title} — Already Joined`
              : `${comp.title} (${comp.team_size})`,
            disabled: Boolean(joinedInfo),
          };
        }),
      })),
    [catalog, alreadyParticipatingMap],
  );

  const teamSizeSelectOptions = useMemo(
    () => getTeamSizeOptions(primaryComp),
    [primaryComp],
  );

  const additionalCompGroups = useMemo(
    () =>
      groupCompetitionsByCategory(
        catalog.filter((c) => c.id !== formData.primaryArena && !formData.additionalArenas.includes(c.id)),
      ).map((group) => ({
        label: `${group.code} — ${group.label.toUpperCase()}`,
        options: group.items.map((c) => {
          const joinedInfo = alreadyParticipatingMap.get(c.id);
          return {
            value: c.id,
            label: joinedInfo
              ? `${c.title} — Already Joined`
              : `${c.title} (+₹${pricingSettings.repeat_team_fee_inr})`,
            disabled: Boolean(joinedInfo),
          };
        }),
      })),
    [catalog, formData.primaryArena, formData.additionalArenas, pricingSettings.repeat_team_fee_inr, alreadyParticipatingMap],
  );

  return (
    <div className="register-page-wrapper">
      <TitleJumbotron
        bigHeader="Event"
        bigHeaderCaps="Registration"
        subtitle="26 competitions & campus stay · February 2027"
      />

      <ThemedGravityStars count={180}>
      <Container className="py-4 py-sm-5 px-3 px-sm-4">
        <Row className="justify-content-center">
          <Col lg={10}>
            <Card className="registration-card p-3 p-sm-4 p-md-5 rounded-4">
              <div className="card-header-badge mb-4">
                <span className="register-status-pill">
                  <span className="register-status-dot" aria-hidden="true" />
                  <span>
                    {ctxRegLoading
                      ? 'Checking registration status...'
                      : registrationStatusError
                        ? 'Registration status unavailable'
                        : registrationOpen
                          ? 'Registrations Open · Feb 2027'
                          : 'Registrations open soon'}
                  </span>
                </span>
                <h2 className="register-form-title text-white fw-bold mt-3 mb-1">
                  Participant Registration
                </h2>
                <p className="register-form-subtitle text-white-50 mb-0">
                  Enter your details and choose your events to generate your festival pass.{' '}
                  <Link
                    to={session ? '/dashboard' : '/signin?redirect=/dashboard'}
                    className="text-purple text-decoration-none fw-semibold"
                  >
                    {session ? 'Joining an existing team?' : 'Sign in to join an existing team'}
                  </Link>
                </p>
              </div>

              {registrationStatusError && (
                <div role="alert" className="alert alert-danger mb-4 small d-flex flex-wrap align-items-center justify-content-between gap-2">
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

              {showClosedNotice && (
                <div role="status" className="alert alert-warning mb-4 small">
                  Registrations open soon. Registration and payment submissions are currently paused.
                </div>
              )}

              {configured && !session && (
                <div className="register-signin-banner d-flex justify-content-between align-items-center flex-wrap gap-3 mb-4">
                  <div className="d-flex align-items-center gap-2 register-signin-copy">
                    <span className="register-signin-icon" aria-hidden="true">
                      <LogIn size={16} />
                    </span>
                    <span>
                      Sign in to save your registration and track payment status.
                    </span>
                  </div>
                  <div className="d-flex align-items-center gap-2 flex-shrink-0">
                    {signupOpen && (
                      <Link to="/signup?redirect=/register" className="btn btn-outline-light btn-sm rounded-pill px-3 py-2 flex-shrink-0">
                        Create Account
                      </Link>
                    )}
                    {signinOpen && (
                      <Link to="/signin?redirect=/register" className="btn btn-purple btn-sm rounded-pill px-3 py-2 flex-shrink-0">
                        Sign In
                      </Link>
                    )}
                  </div>
                </div>
              )}

              {formError && (
                <div role="alert" className="alert alert-danger mb-4 small">
                  {formError}
                </div>
              )}

              {existingRegsError && (
                <div role="alert" className="alert alert-danger mb-4 small d-flex flex-wrap align-items-center justify-content-between gap-2">
                  <span>{existingRegsError}</span>
                  <button
                    type="button"
                    className="btn btn-outline-light btn-sm"
                    onClick={() => void loadExistingRegistrations()}
                    disabled={existingRegsLoading}
                  >
                    {existingRegsLoading ? 'Retrying...' : 'Retry'}
                  </button>
                </div>
              )}

              {isEditableDraft && !requiresProfileSetup && (
                <div
                  role="status"
                  className="register-draft-banner p-3 rounded-3 mb-4 d-flex flex-wrap align-items-center justify-content-between gap-2"
                >
                  <div className="small">
                    <span className="fw-semibold text-white">
                      Editing Saved Registration ({serverRegistration.pass_code || 'Draft'})
                    </span>
                    <div className="text-white-75 mt-1">
                      Edit any detail freely — clicking <strong>Update &amp; Pay</strong> updates this same registration instead of creating a duplicate.
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline-purple"
                    size="sm"
                    className="rounded-pill px-3"
                    onClick={() => setShowCheckoutModal(true)}
                  >
                    Resume Payment
                  </Button>
                </div>
              )}

              {!isEditableDraft && latestResumeDraft && !submittedPayment && !requiresProfileSetup && (
                <div
                  role="status"
                  className="register-draft-banner p-3 rounded-3 mb-4 d-flex flex-wrap align-items-center justify-content-between gap-2"
                >
                  <div className="small">
                    <span className="fw-semibold text-white">
                      Unpaid Registration Saved ({latestResumeDraft.pass_code || 'Draft'})
                      {latestResumeDraft.team_name ? ` · Team "${latestResumeDraft.team_name}"` : ''}
                    </span>
                    <div className="text-white-75 mt-1">
                      Payment is pending for{' '}
                      {catalog.find((c) => c.id === latestResumeDraft.primary_arena_id)?.title ||
                        latestResumeDraft.primary_arena_id}
                      . Edit that same team or resume payment anytime.
                    </div>
                  </div>
                  <div className="d-flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline-purple"
                      size="sm"
                      className="rounded-pill px-3"
                      onClick={() => hydrateFromDraft(latestResumeDraft, 1)}
                    >
                      Edit This Team
                    </Button>
                    <Button
                      type="button"
                      variant="purple"
                      size="sm"
                      className="rounded-pill px-3"
                      onClick={() => {
                        hydrateFromDraft(latestResumeDraft, 3);
                        setShowCheckoutModal(true);
                      }}
                    >
                      Pay ₹{Number(latestResumeDraft.computed_total_inr ?? 0)}
                    </Button>
                  </div>
                </div>
              )}

              {requiresProfileSetup ? (
                <div className="edit-section-card p-3 p-sm-4">
                  <div role="status" className="alert alert-warning text-dark small mb-3">
                    <strong>Complete Your Account Profile First:</strong> Before creating a new team or event registration, please save your student details (Full Name, College Registration Number, 10-digit Phone, Branch, Year of Study, Your T-Shirt Size, and College).
                  </div>
                  {profileSetupError && (
                    <div role="alert" className="alert alert-danger small mb-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
                      <span>{profileSetupError}</span>
                      {profileRefreshFailed && (
                        <button
                          type="button"
                          className="btn btn-outline-light btn-sm"
                          onClick={() => void handleRetryProfileRefresh()}
                          disabled={savingProfileSetup}
                        >
                          {savingProfileSetup ? 'Retrying...' : 'Retry'}
                        </button>
                      )}
                    </div>
                  )}
                  <Form onSubmit={handleSaveProfileSetup}>
                    <Row className="gy-3">
                      <Col md={6}>
                        <Form.Group controlId="reg-profile-full-name">
                          <Form.Label className="register-field-label text-white">Full Name *</Form.Label>
                          <Form.Control
                            required
                            minLength={2}
                            maxLength={120}
                            placeholder="e.g. Sujal Kumar"
                            className={`dark-input${profileMissingKeys.includes('full_name') ? ' border-warning' : ''}`}
                            value={profileSetupForm.full_name}
                            onChange={(e) => {
                              setProfileMissingKeys((prev) => prev.filter((k) => k !== 'full_name'));
                              setProfileSetupForm((p) => ({ ...p, full_name: e.target.value }));
                            }}
                          />
                        </Form.Group>
                      </Col>
                      <Col md={6}>
                        <Form.Group controlId="reg-profile-roll-number">
                          <Form.Label className="register-field-label text-white">College Registration Number *</Form.Label>
                          <Form.Control
                            required
                            minLength={2}
                            maxLength={40}
                            placeholder="Enter your college registration number (e.g. 24103123001)"
                            className={`dark-input${profileMissingKeys.includes('roll_number') ? ' border-warning' : ''}`}
                            value={profileSetupForm.roll_number}
                            onChange={(e) => {
                              setProfileMissingKeys((prev) => prev.filter((k) => k !== 'roll_number'));
                              setProfileSetupForm((p) => ({ ...p, roll_number: e.target.value }));
                            }}
                          />
                        </Form.Group>
                      </Col>
                      <Col md={6}>
                        <Form.Group controlId="reg-profile-phone">
                          <Form.Label className="register-field-label text-white">Phone (10 digits) *</Form.Label>
                          <Form.Control
                            required
                            type="tel"
                            inputMode="numeric"
                            pattern="\d{10}"
                            maxLength={10}
                            placeholder="e.g. 9876543210"
                            className={`dark-input${profileMissingKeys.includes('phone') ? ' border-warning' : ''}`}
                            value={profileSetupForm.phone}
                            onChange={(e) => {
                              setProfileMissingKeys((prev) => prev.filter((k) => k !== 'phone'));
                              setProfileSetupForm((p) => ({ ...p, phone: e.target.value.replace(/\D/g, '').slice(0, 10) }));
                            }}
                          />
                        </Form.Group>
                      </Col>
                      <Col md={6}>
                        <Form.Group controlId="reg-profile-branch">
                          <Form.Label className="register-field-label text-white">Branch *</Form.Label>
                          <Form.Control
                            required
                            minLength={2}
                            maxLength={120}
                            placeholder="e.g. Electronics & Communication Engineering (ECE)"
                            className={`dark-input${profileMissingKeys.includes('branch') ? ' border-warning' : ''}`}
                            value={profileSetupForm.branch}
                            onChange={(e) => {
                              setProfileMissingKeys((prev) => prev.filter((k) => k !== 'branch'));
                              setProfileSetupForm((p) => ({ ...p, branch: e.target.value }));
                            }}
                          />
                        </Form.Group>
                      </Col>
                      <Col md={6}>
                        <Form.Group controlId="reg-profile-year">
                          <Form.Label className="register-field-label text-white">Year of Study *</Form.Label>
                          <ThemedSelect
                            id="reg-profile-year"
                            ariaLabel="Year of Study *"
                            required
                            inputClassName={profileMissingKeys.includes('year_of_study') ? 'is-missing-field' : ''}
                            value={profileSetupForm.year_of_study}
                            placeholder="Select your year"
                            options={YEAR_OF_STUDY_OPTIONS.map((yr) => ({ value: yr, label: yr }))}
                            onChange={(nextYear) => {
                              setProfileMissingKeys((prev) => prev.filter((k) => k !== 'year_of_study'));
                              setProfileSetupForm((p) => ({ ...p, year_of_study: nextYear }));
                            }}
                          />
                        </Form.Group>
                      </Col>
                      <Col md={6}>
                        <Form.Group controlId="reg-profile-tshirt">
                          <Form.Label className="register-field-label text-white">Your T-Shirt Size *</Form.Label>
                          <ThemedSelect
                            id="reg-profile-tshirt"
                            ariaLabel="Your T-Shirt Size *"
                            required
                            inputClassName={profileMissingKeys.includes('tshirt_size') ? 'is-missing-field' : ''}
                            value={profileSetupForm.tshirt_size}
                            placeholder="Select your T-shirt size"
                            options={TSHIRT_SIZE_OPTIONS}
                            onChange={(nextSize) => {
                              setProfileMissingKeys((prev) => prev.filter((k) => k !== 'tshirt_size'));
                              setProfileSetupForm((p) => ({ ...p, tshirt_size: nextSize }));
                            }}
                          />
                        </Form.Group>
                      </Col>
                      <Col xs={12}>
                        <Form.Group controlId="reg-profile-college">
                          <Form.Label className="register-field-label text-white">College *</Form.Label>
                          <CollegeSelect
                            id="reg-profile-college"
                            otherInputId="reg-profile-college-other"
                            ariaLabel="College *"
                            value={profileSetupForm.college}
                            isOther={isProfileOtherCollege}
                            required
                            inputClassName={profileMissingKeys.includes('college') ? 'is-missing-field' : ''}
                            placeholder="Search or select college..."
                            otherPlaceholder="Enter your college / university name"
                            onSelectCollege={(collegeName) => {
                              setIsProfileOtherCollege(false);
                              setProfileMissingKeys((prev) => prev.filter((k) => k !== 'college'));
                              setProfileSetupForm((p) => ({ ...p, college: collegeName }));
                            }}
                            onSelectOther={(prefill) => {
                              setIsProfileOtherCollege(true);
                              setProfileMissingKeys((prev) => prev.filter((k) => k !== 'college'));
                              setProfileSetupForm((p) => ({ ...p, college: prefill || '' }));
                            }}
                            onCustomChange={(nextVal) => {
                              setProfileMissingKeys((prev) => prev.filter((k) => k !== 'college'));
                              setProfileSetupForm((p) => ({ ...p, college: nextVal }));
                            }}
                          />
                        </Form.Group>
                      </Col>
                    </Row>
                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mt-4">
                      <Link to="/dashboard" className="btn btn-outline-light btn-sm rounded-pill px-3">
                        Open Dashboard Profile
                      </Link>
                      <Button
                        type="submit"
                        variant="purple"
                        className="rounded-pill px-4"
                        disabled={savingProfileSetup}
                      >
                        {savingProfileSetup ? 'Saving Profile...' : 'Save Profile & Continue'}
                      </Button>
                    </div>
                  </Form>
                </div>
              ) : (
                <>
                  {/* Multistep Progress Indicator */}
                  <div className="multistep-progress mb-4" aria-label="Registration steps">
                <div className="multistep-track" aria-hidden="true">
                  <motion.div
                    className="multistep-fill"
                    initial={false}
                    animate={{ width: `${(currentStep / (STEPS.length - 1)) * 100}%` }}
                    transition={{ duration: 0.3 }}
                  />
                </div>
                <div className="multistep-steps-row d-flex justify-content-between align-items-start gap-2">
                  {STEPS.map((step, index) => {
                    const reachable = index <= currentStep;
                    const completed = index < currentStep;
                    const active = index === currentStep;
                    return (
                      <button
                        key={step.id}
                        type="button"
                        disabled={!reachable}
                        aria-label={`Step ${index + 1}: ${step.title}`}
                        aria-current={index === currentStep ? 'step' : undefined}
                        onClick={() => reachable && setCurrentStep(index)}
                        className={cn(
                          'multistep-step-btn bg-transparent border-0 p-0 d-flex flex-column align-items-center',
                          reachable ? 'is-reachable' : 'is-locked',
                          active && 'is-current',
                        )}
                      >
                        <span
                          className={cn(
                            'multistep-dot',
                            completed && 'is-complete',
                            active && 'is-active',
                          )}
                        >
                          {completed ? <Check size={14} strokeWidth={2.75} aria-hidden="true" /> : index + 1}
                        </span>
                        <span
                          className={cn(
                            'multistep-label d-none d-sm-block mt-2',
                            active ? 'text-purple fw-semibold' : 'text-white-75',
                          )}
                        >
                          {step.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <Questionnaire noValidate={false} onSubmit={handleOpenGateway}>
                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentStep}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    variants={contentVariants}
                  >
                    {/* Step 1: Delegate Personal Details */}
                    {currentStep === 0 && (
                      <div>
                        <h3 className="section-divider-title text-purple mb-3">Participant Details</h3>
                        <Row className="gy-3 mb-4">
                          <Col md={6}>
                            <QuestionnaireItem name="fullName" required hidden={false}>
                              <QuestionnaireTitle className="register-field-label text-white">Full Name *</QuestionnaireTitle>
                              <QuestionnaireInput
                                id="reg-full-name"
                                type="text"
                                value={formData.fullName}
                                onChange={(e) => handleFieldChange('fullName', e.target.value)}
                                required
                                minLength={2}
                                maxLength={120}
                                placeholder="e.g. Sujal Kumar"
                                className="dark-input"
                              />
                              <QuestionnaireError>Enter your full name.</QuestionnaireError>
                            </QuestionnaireItem>
                          </Col>
                          <Col md={6}>
                            <QuestionnaireItem name="rollNumber" required hidden={false}>
                              <QuestionnaireTitle className="register-field-label text-white">College Registration Number *</QuestionnaireTitle>
                              <QuestionnaireInput
                                id="reg-roll-number"
                                type="text"
                                value={formData.rollNumber}
                                onChange={(e) => handleFieldChange('rollNumber', e.target.value)}
                                required
                                minLength={2}
                                maxLength={40}
                                placeholder="Enter your college registration number (e.g. 24103123001)"
                                className="dark-input"
                              />
                              <QuestionnaireError>Enter your college registration number.</QuestionnaireError>
                            </QuestionnaireItem>
                          </Col>
                          <Col md={6}>
                            <QuestionnaireItem name="phone" required hidden={false}>
                              <QuestionnaireTitle className="register-field-label text-white">
                                Mobile Number * <span className="register-label-hint">(WhatsApp)</span>
                              </QuestionnaireTitle>
                              <QuestionnaireInput
                                id="reg-phone"
                                type="tel"
                                inputMode="numeric"
                                pattern="\d{10}"
                                maxLength={10}
                                value={formData.phone}
                                onChange={(e) => handleFieldChange('phone', e.target.value)}
                                required
                                placeholder="9876543210"
                                className="dark-input"
                              />
                              <QuestionnaireError>Enter a valid 10-digit number.</QuestionnaireError>
                            </QuestionnaireItem>
                          </Col>
                          <Col md={6}>
                            <QuestionnaireItem name="college" hidden={false}>
                              <QuestionnaireTitle className="register-field-label text-white">College / University Name *</QuestionnaireTitle>
                              <CollegeSelect
                                id="reg-college"
                                otherInputId="reg-college-other"
                                ariaLabel="College / University Name *"
                                value={formData.college}
                                isOther={isOtherCollege}
                                required
                                placeholder="Search or select college..."
                                otherPlaceholder="Enter your college / university name"
                                onSelectCollege={(collegeName) => {
                                  setIsOtherCollege(false);
                                  setFormData((prev) => ({ ...prev, college: collegeName }));
                                  idempotencyKeyRef.current = null;
                                }}
                                onSelectOther={(prefill) => {
                                  setIsOtherCollege(true);
                                  setFormData((prev) => ({ ...prev, college: prefill || '' }));
                                  idempotencyKeyRef.current = null;
                                }}
                                onCustomChange={(nextVal) => handleFieldChange('college', nextVal)}
                              />
                              <QuestionnaireError>Select or enter your college.</QuestionnaireError>
                            </QuestionnaireItem>
                          </Col>
                          <Col md={6}>
                            <QuestionnaireItem name="branch" required hidden={false}>
                              <QuestionnaireTitle className="register-field-label text-white">Branch &amp; Department *</QuestionnaireTitle>
                              <QuestionnaireInput
                                id="reg-branch"
                                type="text"
                                value={formData.branch}
                                onChange={(e) => handleFieldChange('branch', e.target.value)}
                                required
                                minLength={2}
                                maxLength={120}
                                placeholder="Electronics & Communication Engineering (ECE)"
                                className="dark-input"
                              />
                              <QuestionnaireError>Enter your branch or department.</QuestionnaireError>
                            </QuestionnaireItem>
                          </Col>
                          <Col md={6}>
                            <QuestionnaireItem name="yearOfStudy" required hidden={false}>
                              <QuestionnaireTitle className="register-field-label text-white">Year of Study *</QuestionnaireTitle>
                              <ThemedSelect
                                id="reg-year-of-study"
                                name="yearOfStudy"
                                ariaLabel="Year of Study *"
                                required
                                value={formData.yearOfStudy}
                                placeholder="Select your year"
                                options={YEAR_OF_STUDY_OPTIONS.map((yr) => ({ value: yr, label: yr }))}
                                onChange={(nextYear) => handleFieldChange('yearOfStudy', nextYear)}
                              />
                              <QuestionnaireError>Select your year of study.</QuestionnaireError>
                            </QuestionnaireItem>
                          </Col>
                        </Row>
                      </div>
                    )}

                    {/* Step 2: Competition Arena Selection */}
                    {currentStep === 1 && (
                      <div>
                        <h3 className="section-divider-title text-purple mb-3">
                          Competition Selection
                          <span className="visually-hidden"> 02 // Arena Selection</span>
                        </h3>
                        {alreadyParticipatingMap.size > 0 && (
                          <div className="alert alert-info py-2 px-3 small mb-3" role="status">
                            Events you already registered or joined ({alreadyParticipatingMap.size}) are locked so you cannot register twice for the same competition.
                          </div>
                        )}
                        <Row className="gy-3 mb-4">
                          {/* 1. Primary Competition FIRST */}
                          <Col md={8}>
                            <Form.Group controlId="reg-primary-arena">
                              <div className="register-field-header">
                                <Form.Label className="register-field-label text-white mb-0">Primary Competition *</Form.Label>
                              </div>
                              <ThemedSelect
                                id="reg-primary-arena"
                                name="primaryArena"
                                ariaLabel="Primary Competition *"
                                searchable
                                required
                                placeholder="Select primary competition..."
                                searchPlaceholder="Search competition, robotics, coding..."
                                value={formData.primaryArena}
                                groups={primaryCompGroups}
                                onChange={(nextVal) => handleFieldChange('primaryArena', nextVal)}
                              />
                            </Form.Group>
                          </Col>

                          {/* 2. Participation Mode (Solo vs Team) & Team Size SECOND */}
                          <Col md={4}>
                            <Form.Group controlId="reg-team-size">
                              <div className="register-field-header">
                                <Form.Label className="register-field-label text-white mb-0">Team Size *</Form.Label>
                                {primaryComp && teamRange.min === 1 && teamRange.max > 1 && (
                                  <div className="register-mode-toggle" role="group" aria-label="Participation mode">
                                    <button
                                      type="button"
                                      aria-pressed={parsedTeamSize === 1}
                                      className={`register-mode-pill ${parsedTeamSize === 1 ? 'is-active' : ''}`}
                                      onClick={() => handleFieldChange('teamSize', '1')}
                                    >
                                      Solo
                                    </button>
                                    <button
                                      type="button"
                                      aria-pressed={parsedTeamSize > 1}
                                      className={`register-mode-pill ${parsedTeamSize > 1 ? 'is-active' : ''}`}
                                      onClick={() => handleFieldChange('teamSize', String(Math.max(2, parsedTeamSize)))}
                                    >
                                      Team
                                    </button>
                                  </div>
                                )}
                              </div>
                              <ThemedSelect
                                id="reg-team-size"
                                name="teamSize"
                                ariaLabel="Team Size *"
                                required
                                disabled={!formData.primaryArena}
                                placeholder={!formData.primaryArena ? 'Select competition first...' : 'Select Solo or Team size...'}
                                value={formData.primaryArena ? String(parsedTeamSize) : ''}
                                options={teamSizeSelectOptions}
                                onChange={(nextVal) => handleFieldChange('teamSize', nextVal)}
                              />
                            </Form.Group>
                          </Col>

                          <Col xs={12}>
                            {primaryComp ? (
                              <div className="register-meta-strip">
                                <span className="register-meta-pill">
                                  {formatTeamModeSummary(primaryComp, parsedTeamSize)}
                                </span>
                                {primaryComp.venue && (
                                  <span className="register-meta-pill">
                                    Venue: {primaryComp.venue}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <Form.Text className="text-white-50 small d-block mt-0">
                                1) Choose your primary competition first to unlock Solo / Team mode and live team name check.
                              </Form.Text>
                            )}
                          </Col>

                          {/* 3. Team / Entry Name THIRD (verified against selected competition) */}
                          <Col md={12}>
                            <Form.Group controlId="reg-team-name">
                              <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-1">
                                <Form.Label className="register-field-label text-white mb-0">Team Name *</Form.Label>
                                {formData.primaryArena && (
                                  <span className="register-label-hint small">
                                    {parsedTeamSize === 1 ? 'Solo Entry / Participant Handle' : `Team of ${parsedTeamSize} Members`}
                                  </span>
                                )}
                              </div>
                              <Form.Control
                                type="text"
                                name="teamName"
                                required
                                minLength={2}
                                maxLength={80}
                                placeholder={
                                  !formData.primaryArena
                                    ? 'Select a primary competition above first...'
                                    : parsedTeamSize === 1
                                      ? `Enter your unique solo entry name for ${primaryComp?.title || 'this event'}`
                                      : `Enter a unique team name for ${primaryComp?.title || 'this event'}`
                                }
                                value={formData.teamName}
                                onChange={handleChange}
                                className="dark-input"
                              />
                              <div className="mt-1 small" aria-live="polite">
                                {!formData.primaryArena ? (
                                  <span className="text-white-50">
                                    Select a primary competition above to verify name availability.
                                  </span>
                                ) : teamNameCheck.status === 'checking' ? (
                                  <span className="text-white-50">
                                    Checking availability in {primaryComp?.title || 'selected competition'}...
                                  </span>
                                ) : teamNameCheck.status === 'available' && formData.teamName.trim().length >= 2 ? (
                                  <span className="text-success fw-semibold">
                                    ✓ Available in {primaryComp?.title || 'selected competition'}.
                                  </span>
                                ) : teamNameCheck.status === 'taken' ? (
                                  (() => {
                                    const ownPrimaryDraft = findOwnDraftByTeamName(
                                      formData.primaryArena,
                                      formData.teamName,
                                    );
                                    if (ownPrimaryDraft) {
                                      return (
                                        <div role="status" className="register-own-draft-notice mt-1 small">
                                          <span className="fw-semibold text-warning d-block">
                                            You already started an unpaid registration for this team ({ownPrimaryDraft.pass_code || 'Draft'}).
                                          </span>
                                          <div className="d-flex flex-wrap gap-2 mt-1">
                                            <button
                                              type="button"
                                              className="register-inline-action-pill"
                                              onClick={() => hydrateFromDraft(ownPrimaryDraft, 1)}
                                            >
                                              Edit This Unpaid Team
                                            </button>
                                            <button
                                              type="button"
                                              className="register-inline-action-pill"
                                              onClick={() => {
                                                hydrateFromDraft(ownPrimaryDraft, 3);
                                                setShowCheckoutModal(true);
                                              }}
                                            >
                                              Pay ₹{Number(ownPrimaryDraft.computed_total_inr ?? 0)} Now
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    }
                                    return (
                                      <span className="text-danger fw-semibold" role="alert">
                                        ✕ Not Available — already registered in{' '}
                                        {teamNameCheck.conflicts
                                          .map((cid) => catalog.find((c) => c.id === cid)?.title || cid)
                                          .join(', ') || primaryComp?.title || 'selected competition'}.
                                      </span>
                                    );
                                  })()
                                ) : teamNameCheck.status === 'error' ? (
                                  <span role="alert" className="text-danger fw-semibold d-inline-flex align-items-center flex-wrap gap-2">
                                    <span>✕ {teamNameCheck.error || 'Unable to verify team name right now.'}</span>
                                    <button
                                      type="button"
                                      className="register-inline-action-pill"
                                      onClick={() => setPrimaryNameRetryNonce((n) => n + 1)}
                                    >
                                      Retry
                                    </button>
                                  </span>
                                ) : (
                                  <span className="text-white-50">
                                    {parsedTeamSize === 1
                                      ? 'Must be unique among entries in this competition.'
                                      : 'Each team name must be unique within this competition.'}
                                  </span>
                                )}
                              </div>
                            </Form.Group>
                          </Col>

                          {/* 4. Additional Competitions (Optional) — Selecting opens per-competition Solo/Team & Name card */}
                          <Col md={12}>
                            <Form.Label htmlFor="reg-additional-arena" className="register-field-label text-white">
                              Additional Competitions <span className="register-label-hint">(Optional · ₹{pricingSettings.repeat_team_fee_inr} each)</span>
                            </Form.Label>
                            <div className="d-flex flex-column flex-sm-row gap-2 align-items-stretch align-items-sm-center">
                              <ThemedSelect
                                id="reg-additional-arena"
                                ariaLabel="Additional Competitions (Optional)"
                                searchable
                                className="flex-grow-1 min-w-0"
                                placeholder="Select another competition to add..."
                                searchPlaceholder="Search extra competition..."
                                value={additionalSelection}
                                groups={additionalCompGroups}
                                onChange={(nextVal) => {
                                  if (nextVal) {
                                    handleAddArena(nextVal);
                                  } else {
                                    setAdditionalSelection('');
                                  }
                                }}
                              />
                              <Button
                                variant="purple"
                                type="button"
                                onClick={() => handleAddArena()}
                                disabled={!additionalSelection}
                                className="btn-mobile-full d-inline-flex align-items-center justify-content-center gap-1 px-4 flex-shrink-0"
                              >
                                <Plus size={16} aria-hidden="true" />
                                <span>Add</span>
                              </Button>
                            </div>
                            <Form.Text className="text-white-50 small d-block mt-1">
                              Each added competition gets its own Solo / Team Size selector and live Team Name availability check.
                            </Form.Text>

                            {formData.additionalArenas.length > 0 && (
                              <div className="mt-3 d-flex flex-column gap-3">
                                {formData.additionalArenas.map((aId) => {
                                  const comp = catalog.find((x) => x.id === aId) || null;
                                  const compRange = parseTeamRange(comp);
                                  const cfg = getAdditionalConfig(aId);
                                  const sizeOpts = getTeamSizeOptions(comp);
                                  const checkState = additionalNameChecks[aId] || { status: 'idle' };
                                  const addSizeNum = clampTeamSize(comp, cfg.teamSize);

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
                                            {formatTeamModeSummary(comp, addSizeNum)}
                                            {comp?.venue ? ` · Venue: ${comp.venue}` : ''}
                                          </div>
                                        </div>
                                        <button
                                          type="button"
                                          aria-label={`Remove ${comp?.title || aId}`}
                                          className="btn btn-outline-light btn-sm rounded-pill px-2 py-1 d-inline-flex align-items-center gap-1"
                                          onClick={() => handleRemoveArena(aId)}
                                        >
                                          <X size={13} aria-hidden="true" />
                                          <span className="small">Remove</span>
                                        </button>
                                      </div>

                                      <Row className="gy-3">
                                        <Col md={5}>
                                          <Form.Group controlId={`reg-add-size-${aId}`}>
                                            <div className="register-field-header">
                                              <Form.Label className="register-field-label text-white mb-0">
                                                Team Size *
                                              </Form.Label>
                                              {compRange.min === 1 && compRange.max > 1 && (
                                                <div className="register-mode-toggle" role="group" aria-label={`Participation mode for ${comp?.title || aId}`}>
                                                  <button
                                                    type="button"
                                                    aria-pressed={addSizeNum === 1}
                                                    className={`register-mode-pill ${addSizeNum === 1 ? 'is-active' : ''}`}
                                                    onClick={() => updateAdditionalArenaConfig(aId, { teamSize: '1' })}
                                                  >
                                                    Solo
                                                  </button>
                                                  <button
                                                    type="button"
                                                    aria-pressed={addSizeNum > 1}
                                                    className={`register-mode-pill ${addSizeNum > 1 ? 'is-active' : ''}`}
                                                    onClick={() => updateAdditionalArenaConfig(aId, { teamSize: String(Math.max(2, addSizeNum)) })}
                                                  >
                                                    Team
                                                  </button>
                                                </div>
                                              )}
                                            </div>
                                            <ThemedSelect
                                              id={`reg-add-size-${aId}`}
                                              ariaLabel={`Team Size for ${comp?.title || aId}`}
                                              value={String(addSizeNum)}
                                              options={sizeOpts}
                                              onChange={(nextVal) => updateAdditionalArenaConfig(aId, { teamSize: nextVal })}
                                            />
                                          </Form.Group>
                                        </Col>

                                        <Col md={7}>
                                          <Form.Group controlId={`reg-add-name-${aId}`}>
                                            <div className="register-field-header flex-wrap">
                                              <Form.Label className="register-field-label text-white mb-0">
                                                {addSizeNum === 1 ? 'Entry / Solo Name *' : 'Team Name for this Competition *'}
                                              </Form.Label>
                                              {formData.teamName.trim().length >= 2 &&
                                                normalizeTeamName(cfg.teamName) !== normalizeTeamName(formData.teamName) && (
                                                <button
                                                  type="button"
                                                  className="register-inline-action-pill"
                                                  onClick={() =>
                                                    updateAdditionalArenaConfig(aId, {
                                                      teamName: normalizeTeamName(formData.teamName),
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
                                              aria-label={`Team or entry name for ${comp?.title || aId}`}
                                              placeholder={
                                                addSizeNum === 1
                                                  ? `Enter solo entry name for ${comp?.title || 'this event'}`
                                                  : `Enter unique team name for ${comp?.title || 'this event'}`
                                              }
                                              value={cfg.teamName}
                                              onChange={(e) => updateAdditionalArenaConfig(aId, { teamName: e.target.value })}
                                              className="dark-input"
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
                                              {checkState.status === 'taken' &&
                                                (() => {
                                                  const ownAddDraft = findOwnDraftByTeamName(aId, cfg.teamName);
                                                  if (ownAddDraft) {
                                                    return (
                                                      <div role="status" className="register-own-draft-notice mt-1 small">
                                                        <span className="fw-semibold text-warning d-block">
                                                          Part of your unpaid registration ({ownAddDraft.pass_code || 'Draft'}).
                                                        </span>
                                                        <button
                                                          type="button"
                                                          className="register-inline-action-pill mt-1"
                                                          onClick={() => hydrateFromDraft(ownAddDraft, 1)}
                                                        >
                                                          Edit This Unpaid Registration
                                                        </button>
                                                      </div>
                                                    );
                                                  }
                                                  return (
                                                    <span className="text-danger fw-semibold" role="alert">
                                                      ✕ Not Available — already registered in {comp?.title || aId}.
                                                    </span>
                                                  );
                                                })()}
                                              {checkState.status === 'error' && (
                                                <span role="alert" className="text-danger fw-semibold d-inline-flex align-items-center flex-wrap gap-2">
                                                  <span>✕ {checkState.error || `Unable to verify team name for ${comp?.title || aId}.`}</span>
                                                  <button
                                                    type="button"
                                                    className="register-inline-action-pill"
                                                    onClick={() => setAdditionalNameRetryNonce((n) => n + 1)}
                                                  >
                                                    Retry
                                                  </button>
                                                </span>
                                              )}
                                              {checkState.status === 'idle' && (
                                                <span className="text-white-50">
                                                  Enter at least 2 characters to verify name in {comp?.title || aId}.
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
                        </Row>
                      </div>
                    )}

                    {/* Step 3: Campus Accommodation */}
                    {currentStep === 2 && (
                      <QuestionnaireItem name="accommodation" hidden={false} className="mb-4">
                        <QuestionnaireTitle className="section-divider-title text-purple mb-2 float-none w-100 px-0">
                          Stay &amp; Dining
                          <span className="visually-hidden"> 03 // Campus Accommodation</span>
                        </QuestionnaireTitle>
                        <QuestionnaireDescription className="text-white-75 small mb-3">
                          Optional stay &amp; dining for <strong>you only</strong> (individual billing per day). Invited teammates choose &amp; pay for their own stay when joining.
                        </QuestionnaireDescription>
                        <Row className="gy-3">
                          <Col md={12}>
                            <QuestionnaireChoices className="accommodation-options-grid">
                              <QuestionnaireChoice
                                value="none"
                                checked={formData.accommodation === 'none'}
                                onChange={(e) => handleFieldChange('accommodation', e.target.value)}
                                className="option-card"
                              >
                                <div className="option-title">No Stay Needed</div>
                                <div className="option-price">₹{accomRates.none}</div>
                                <QuestionnaireChoiceDescription className="option-desc">
                                  Day scholar / local commute
                                </QuestionnaireChoiceDescription>
                              </QuestionnaireChoice>

                              <QuestionnaireChoice
                                value="lodging"
                                checked={formData.accommodation === 'lodging'}
                                onChange={(e) => handleFieldChange('accommodation', e.target.value)}
                                className="option-card"
                              >
                                <div className="option-title">Lodging Only</div>
                                <div className="option-price">₹{accomRates.lodging} / day</div>
                                <QuestionnaireChoiceDescription className="option-desc">
                                  Bedding &amp; 24/7 security
                                </QuestionnaireChoiceDescription>
                              </QuestionnaireChoice>

                              <QuestionnaireChoice
                                value="mess"
                                checked={formData.accommodation === 'mess'}
                                onChange={(e) => handleFieldChange('accommodation', e.target.value)}
                                className="option-card"
                              >
                                <div className="option-title">Mess Dining Only</div>
                                <div className="option-price">₹{accomRates.mess} / day</div>
                                <QuestionnaireChoiceDescription className="option-desc">
                                  Breakfast, Lunch &amp; Dinner
                                </QuestionnaireChoiceDescription>
                              </QuestionnaireChoice>

                              <QuestionnaireChoice
                                value="both"
                                checked={formData.accommodation === 'both'}
                                onChange={(e) => handleFieldChange('accommodation', e.target.value)}
                                className="option-card"
                              >
                                <div className="option-title">Full All-Inclusive</div>
                                <div className="option-price text-purple">₹{accomRates.both} / day</div>
                                <QuestionnaireChoiceDescription className="option-desc">
                                  Hostel + 3 Meals Combo
                                </QuestionnaireChoiceDescription>
                              </QuestionnaireChoice>
                            </QuestionnaireChoices>
                          </Col>

                          {formData.accommodation !== 'none' && (
                            <Col md={12}>
                              <div
                                className={`p-3 rounded-3 border ${
                                  hasSelectedStayDays
                                    ? 'border-secondary border-opacity-50'
                                    : 'border-warning border-opacity-75'
                                } bg-dark bg-opacity-50`}
                              >
                                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                                  <div>
                                    <div className="text-white fw-semibold small">
                                      How many days do you need stay? *
                                    </div>
                                    <div className="text-white-50" style={{ fontSize: '0.78rem' }}>
                                      {hasSelectedStayDays ? (
                                        <>
                                          ₹{accomRates[formData.accommodation] ?? 0}/day × {stayDays}{' '}
                                          {stayDays === 1 ? 'day' : 'days'} ={' '}
                                          <strong className="text-purple">₹{accomCost}</strong> (for you only)
                                        </>
                                      ) : (
                                        <span className="text-warning">
                                          Select your stay duration (1–7 days) — ₹{accomRates[formData.accommodation] ?? 0}/day (for you only)
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="d-flex flex-wrap gap-1" role="group" aria-label="Stay duration in days">
                                    {STAY_DAYS_OPTIONS.map((opt) => {
                                      const active = hasSelectedStayDays && String(stayDays) === opt.value;
                                      return (
                                        <button
                                          key={opt.value}
                                          type="button"
                                          className={`btn btn-sm rounded-pill px-2.5 py-1 ${active ? 'btn-purple' : 'btn-outline-light'}`}
                                          aria-pressed={active}
                                          onClick={() => handleFieldChange('accommodationDays', Number(opt.value))}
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

                          {parsedTeamSize > 1 && (
                            <Col md={12}>
                              <div className="small text-white-50 px-1">
                                Note: You are registering a team of {parsedTeamSize}. Stay charges apply only to you — each teammate picks their own stay plan &amp; days when joining with your TR27 team code.
                              </div>
                            </Col>
                          )}
                        </Row>
                        <QuestionnaireError />
                      </QuestionnaireItem>
                    )}

                    {/* Step 4: Review & Checkout */}
                    {currentStep === 3 && (
                      <div>
                        <h3 className="section-divider-title text-purple mb-3">Review Summary</h3>
                        <div className="review-summary-grid p-3 rounded-3 mb-4">
                          <div className="row gy-2 small">
                            <div className="col-sm-6">
                              <span className="text-white-75">Name:</span>{' '}
                              <span className="text-white fw-semibold">{formData.fullName}</span>
                            </div>
                            <div className="col-sm-6">
                              <span className="text-white-75">Registration No:</span>{' '}
                              <span className="text-white fw-semibold">{formData.rollNumber}</span>
                            </div>
                            <div className="col-sm-6">
                              <span className="text-white-75">Mobile:</span>{' '}
                              <span className="text-white fw-semibold">{formData.phone}</span>
                            </div>
                            <div className="col-sm-6">
                              <span className="text-white-75">Branch:</span>{' '}
                              <span className="text-white fw-semibold">{formData.branch}</span>
                            </div>
                            <div className="col-12">
                              <span className="text-white-75">College:</span>{' '}
                              <span className="text-white fw-semibold">{formData.college}</span>
                            </div>
                            <div className="col-sm-6">
                              <span className="text-white-75">Team / Entry Name:</span>{' '}
                              <span className="text-white fw-semibold">{formData.teamName.trim()}</span>
                            </div>
                            <div className="col-sm-6">
                              <span className="text-white-75">Primary Competition:</span>{' '}
                              <span className="text-white fw-semibold">
                                {primaryComp?.title} ({parsedTeamSize === 1 ? 'Solo' : `${parsedTeamSize} Members`})
                              </span>
                            </div>
                            {structuredAdditionalArenas.length > 0 && (
                              <div className="col-12">
                                <span className="text-white-75 d-block mb-1">Additional Competitions:</span>
                                <div className="d-flex flex-column gap-1 ps-2">
                                  {structuredAdditionalArenas.map((addItem) => {
                                    const comp = catalog.find((c) => c.id === addItem.competition_id);
                                    return (
                                      <div key={addItem.competition_id} className="text-white">
                                        • <span className="fw-semibold">{comp?.title || addItem.competition_id}</span>
                                        {' · '}
                                        {addItem.team_size === 1 ? 'Solo' : `${addItem.team_size} Members`}
                                        {' · '}
                                        Name: <span className="text-purple fw-semibold">{addItem.team_name}</span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                            <div className="col-sm-6">
                              <span className="text-white-75">Your Stay Plan:</span>{' '}
                              <span className="text-white fw-semibold">
                                {formatStayWithDays(formData.accommodation, stayDays)}
                                {accomCost > 0 ? ` (₹${accomCost})` : ''}
                              </span>
                            </div>
                          </div>
                        </div>

                        {catalogWarning && (
                          <div role="status" className="alert alert-warning text-dark small mb-3">
                            {catalogWarning}
                          </div>
                        )}

                        <div className="fee-summary-strip p-3 p-sm-4 rounded-3 mb-3">
                          <div className="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-3">
                            <div>
                              <div className="register-fee-eyebrow text-white-50 small">
                                Itemized Fee Breakdown (Your Pass + Your Stay)
                              </div>
                              <div className="total-display text-white fw-bold fs-3 mt-1">
                                ₹{previewTotal}
                                <span className="fs-6 text-white-50 fw-normal ms-2">
                                  ({parsedTeamSize === 1 ? 'Solo Entry' : `Leader · Team of ${parsedTeamSize}`})
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="register-fee-breakdown" aria-label="Fee breakdown details">
                            {feeLineItems.map((item) => (
                              <div key={item.key} className="register-fee-row">
                                <div className="register-fee-row-info">
                                  <div className="register-fee-row-title text-white fw-semibold small">
                                    {item.title}
                                  </div>
                                  <div className="register-fee-row-sub text-white-75 small">
                                    {item.subtitle}
                                  </div>
                                  {item.note && (
                                    <div className="register-fee-row-note text-white-50">
                                      {item.note}
                                    </div>
                                  )}
                                </div>
                                <div className="register-fee-row-amount text-white fw-bold">
                                  ₹{item.amount}
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="w-100 mt-3">
                            <p className="small text-white-50 mb-1">
                              Nothing is saved until you click{' '}
                              <strong className="text-white-75">
                                {isEditableDraft ? 'Update & Pay' : 'Save & Pay'}
                              </strong>
                              . Going back later lets you update this same entry cleanly.
                            </p>
                            <p className="small text-white-75 mb-0">
                              By continuing, you agree to our{' '}
                              <Link to="/policies" className="text-purple">Event Policies &amp; Privacy Notice</Link>.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>

                {/* Multistep Footer Navigation */}
                <div className="register-footer-nav d-flex justify-content-between align-items-center pt-3 mt-2 border-top border-secondary border-opacity-25 gap-2">
                  <Button
                    type="button"
                    variant="outline-light"
                    onClick={prevStep}
                    disabled={currentStep === 0}
                    className="d-inline-flex align-items-center gap-1 rounded-pill px-3"
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                    <span>Back</span>
                  </Button>

                  <div className="d-none d-sm-block text-white-75 small fw-medium">
                    Step {currentStep + 1} of {STEPS.length} · {STEPS[currentStep].title}
                  </div>

                  {currentStep < STEPS.length - 1 ? (
                    <Button
                      type="button"
                      variant="purple"
                      onClick={nextStep}
                      disabled={registrationLocked || !isStepValid()}
                      className="d-inline-flex align-items-center gap-1 rounded-pill px-4"
                    >
                      <span>Next</span>
                      <ChevronRight size={16} aria-hidden="true" />
                    </Button>
                  ) : (
                    <Button
                      type="submit"
                      variant="purple"
                      disabled={registrationLocked || !isStepValid() || creatingReg}
                      data-slot="questionnaire-submit"
                      aria-label={creatingReg ? 'Creating Registration' : 'Proceed to Payment Gateway'}
                      className="d-inline-flex align-items-center gap-2 rounded-pill px-4"
                    >
                      {creatingReg ? (
                        <>
                          <Loader2 size={16} className="spin-icon" aria-hidden="true" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <>
                          <span>{isEditableDraft ? `Update & Pay ₹${previewTotal}` : `Save & Pay ₹${previewTotal}`}</span>
                          <Check size={16} aria-hidden="true" />
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </Questionnaire>

              <div className="d-sm-none mt-3 text-center text-white-75 small">
                Step {currentStep + 1} of {STEPS.length}: {STEPS[currentStep].title}
              </div>
                </>
              )}
            </Card>
          </Col>
        </Row>
      </Container>
      </ThemedGravityStars>

      {/* UPI Payment Gateway Modal */}
      <Modal
        show={showCheckoutModal}
        onHide={() => {
          if (submittingUtr || utrCompressing) return;
          setShowCheckoutModal(false);
          if (submittedPayment || String(serverRegistration?.status || '').toUpperCase() === 'VERIFIED') {
            idempotencyKeyRef.current = null;
            setSubmittedPayment(null);
            setServerRegistration(null);
            setUtrNumber('');
            setUtrScreenshot(null);
            setClipboardError('');
            setModalError('');
          }
        }}
        backdrop={submittingUtr || utrCompressing ? 'static' : true}
        keyboard={!submittingUtr && !utrCompressing}
        centered
        scrollable
        className="technoriti-payment-modal"
      >
        <Modal.Header closeButton={!submittingUtr && !utrCompressing} closeVariant={isLight ? undefined : 'white'}>
          <Modal.Title className="text-white fs-5 fw-bold">
            {String(serverRegistration?.status || '').toUpperCase() === 'VERIFIED'
              ? "Pass Confirmed · Technoriti '27"
              : "Bank Transfer Payment · Technoriti '27"}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-3 p-sm-4 text-white">
          {String(serverRegistration?.status || '').toUpperCase() === 'VERIFIED' ? (
            <div className="text-center py-3">
              <div className="success-icon mb-3">✅</div>
              <h4 className="text-white fw-bold mb-2">Registration Confirmed — Verified Pass</h4>
              <p className="text-white-50 small mb-4">
                No payment required (₹0) for <strong>{serverRegistration?.full_name || formData.fullName}</strong>. Your official pass is active.
              </p>
              <div className="p-3 bg-dark rounded-3 border border-purple mb-4">
                <div className="small text-white-50">OFFICIAL PASS CODE:</div>
                <div className="fs-4 text-purple fw-bold">{passRef}</div>
                <div className="small text-white-50 mt-1">Status: VERIFIED</div>
              </div>
              <div className="d-flex gap-2 justify-content-center flex-wrap">
                <Link
                  to="/dashboard"
                  className="btn btn-purple px-4"
                  onClick={() => {
                    setShowCheckoutModal(false);
                    setServerRegistration(null);
                  }}
                >
                  Open My Dashboard
                </Link>
              </div>
            </div>
          ) : !submittedPayment ? (
            <div>
              {modalError && (
                <div role="alert" className="alert alert-danger small mb-3">
                  {modalError}
                </div>
              )}

              {!isBankConfigured && (
                <div role="alert" className="alert alert-warning small mb-3">
                  Official institutional bank account details are not configured by the admin yet. Please wait before transferring funds.
                </div>
              )}

              {/* Prominent Payable Amount Highlight */}
              <div className="payment-amount-banner mb-3">
                <div className="min-w-0">
                  <div className="text-white-75 small fw-semibold">Payable via Bank Transfer</div>
                  <div className="small text-white-50 text-truncate">
                    {catalog.find((c) => c.id === serverRegistration?.primary_arena_id)?.title || primaryComp?.title || 'Selected Arena'}
                    {' • '}
                    {serverRegistration?.team_size ?? parsedTeamSize}{' '}
                    {(serverRegistration?.team_size ?? parsedTeamSize) > 1 ? 'Members' : 'Delegate'}
                  </div>
                </div>
                <div className="text-end flex-shrink-0">
                  <div className="amount-figure">₹{authoritativeTotal}</div>
                </div>
              </div>

              {/* Order Summary */}
              <div className="order-summary-box p-3 rounded-3 mb-3">
                <div className="d-flex justify-content-between align-items-center mb-2 gap-2">
                  <span className="text-white-75 small flex-shrink-0">Pass Code</span>
                  <span className="badge bg-purple-glow">{passRef}</span>
                </div>
                <div className="summary-row d-flex justify-content-between small py-1">
                  <span className="text-white-75">Participant:</span>
                  <span className="text-white fw-bold">{serverRegistration?.full_name || formData.fullName}</span>
                </div>
                <div className="summary-row d-flex justify-content-between small py-1">
                  <span className="text-white-75">Primary Arena:</span>
                  <span className="text-white">
                    {catalog.find((c) => c.id === serverRegistration?.primary_arena_id)?.title || primaryComp?.title || 'Selected Arena'}
                  </span>
                </div>
                {modalExtraEntries.length > 0 && (
                  <div className="summary-row d-flex justify-content-between small py-1">
                    <span className="text-white-75">Additional Arenas:</span>
                    <span className="text-white">{modalExtraEntries.length} Extra</span>
                  </div>
                )}
                <div className="summary-row d-flex justify-content-between small py-1">
                  <span className="text-white-75">Team Size:</span>
                  <span className="text-white">{serverRegistration?.team_size ?? parsedTeamSize}</span>
                </div>
                <div className="summary-row d-flex justify-content-between small py-1">
                  <span className="text-white-75">Your Campus Stay:</span>
                  <span className="text-white">
                    {formatStayWithDays(
                      serverRegistration?.accommodation_id || formData.accommodation,
                      serverRegistration?.accommodation_days || stayDays,
                    )}
                  </span>
                </div>
                <div className="register-modal-fee-split border-top border-secondary mt-2 pt-2">
                  <div className="small text-white-50 fw-semibold mb-1">Fee Breakdown</div>
                  {modalFeeLineItems.map((item) => (
                    <div key={`modal-${item.key}`} className="summary-row d-flex justify-content-between small py-1">
                      <span className="text-white-75">
                        {item.title} ({item.subtitle}):
                      </span>
                      <span className="text-white fw-semibold">₹{item.amount}</span>
                    </div>
                  ))}
                </div>
                <div className="summary-row d-flex justify-content-between fw-bold pt-2 border-top border-secondary mt-2">
                  <span>Payable Total (Verified)</span>
                  <span className="text-purple fs-5">₹{authoritativeTotal}</span>
                </div>
              </div>

              {/* Official Institutional Bank Account Details */}
              {isBankConfigured && (
                <div className="order-summary-box p-3 rounded-3 mb-4">
                  <div className="small fw-semibold text-purple mb-1">
                    Official Bank Account Details
                  </div>
                  <div className="bank-detail-row">
                    <div className="bank-detail-info">
                      <div className="bank-detail-label text-white-75">Bank Name</div>
                      <div className="bank-detail-value text-white fw-semibold">{bankName}</div>
                    </div>
                    <Button
                      variant="outline-light"
                      size="sm"
                      type="button"
                      onClick={() => handleCopyBankField(bankName, 'bank_name')}
                      className="bank-copy-btn"
                    >
                      {copiedField === 'bank_name' ? '✓ Copied' : 'Copy'}
                    </Button>
                  </div>
                  <div className="bank-detail-row">
                    <div className="bank-detail-info">
                      <div className="bank-detail-label text-white-75">Account Number</div>
                      <code className="bank-detail-value text-purple fw-bold d-block">{accountNumber}</code>
                    </div>
                    <Button
                      variant="outline-light"
                      size="sm"
                      type="button"
                      onClick={() => handleCopyBankField(accountNumber, 'account_number')}
                      className="bank-copy-btn"
                    >
                      {copiedField === 'account_number' ? '✓ Copied' : 'Copy'}
                    </Button>
                  </div>
                  <div className="bank-detail-row">
                    <div className="bank-detail-info">
                      <div className="bank-detail-label text-white-75">IFSC Code</div>
                      <code className="bank-detail-value text-purple fw-bold d-block">{ifscCode}</code>
                    </div>
                    <Button
                      variant="outline-light"
                      size="sm"
                      type="button"
                      onClick={() => handleCopyBankField(ifscCode, 'ifsc_code')}
                      className="bank-copy-btn"
                    >
                      {copiedField === 'ifsc_code' ? '✓ Copied' : 'Copy'}
                    </Button>
                  </div>
                  {clipboardError && (
                    <div role="alert" className="alert alert-warning text-dark small py-1 px-2 mt-2 mb-0">
                      {clipboardError}
                    </div>
                  )}
                  <div className="text-white-50 mt-2 pt-2 border-top border-secondary" style={{ fontSize: '0.75rem' }}>
                    Transfer exact ₹{authoritativeTotal} via NEFT / IMPS / RTGS / UPI-to-Account, then submit your 12-digit UTR / reference number below.
                  </div>
                </div>
              )}

              {/* UTR Input Form */}
              <Form onSubmit={handleFinalVerify}>
                <Form.Group controlId="reg-utr-number" className="mb-3">
                  <div className="d-flex justify-content-between align-items-center gap-2 mb-1">
                    <Form.Label className="small text-white fw-semibold mb-0">
                      12-Digit UTR *
                    </Form.Label>
                    <span className={`utr-digit-badge ${utrNumber.length === 12 ? 'is-complete' : ''}`}>
                      {utrNumber.length} / 12
                    </span>
                  </div>
                  <Form.Control
                    type="text"
                    required
                    inputMode="numeric"
                    enterKeyHint="done"
                    pattern="\d{12}"
                    maxLength={12}
                    placeholder="e.g. 432109876543 (12 digits)"
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    className="dark-input"
                  />
                </Form.Group>

                <div className="mb-3">
                  <PaymentScreenshotField
                    id="reg-payment-screenshot"
                    value={utrScreenshot}
                    onChange={setUtrScreenshot}
                    onCompressingChange={setUtrCompressing}
                    disabled={submittingUtr}
                  />
                </div>

                <div className="d-flex flex-column flex-sm-row justify-content-between gap-2">
                  <Button
                    variant="outline-light"
                    type="button"
                    disabled={submittingUtr || utrCompressing}
                    onClick={() => setShowCheckoutModal(false)}
                    className="flex-fill rounded-pill"
                  >
                    Pay Later
                  </Button>
                  <Button
                    variant="purple"
                    type="submit"
                    disabled={submittingUtr || utrCompressing || !isBankConfigured || registrationLocked}
                    aria-label={
                      utrCompressing
                        ? 'Compressing Screenshot'
                        : submittingUtr
                          ? 'Submitting UTR'
                          : 'Submit UTR for Verification'
                    }
                    className="flex-fill rounded-pill"
                  >
                    {utrCompressing ? 'Compressing Screenshot...' : submittingUtr ? 'Submitting...' : 'Submit UTR'}
                  </Button>
                </div>
              </Form>
            </div>
          ) : (
            /* Pending Verification Receipt Screen */
            <div className="text-center py-3">
              <div className="success-icon mb-3">⏳</div>
              <h4 className="text-white fw-bold mb-2">UTR Submitted — Pending Verification</h4>
              <p className="text-white-50 small mb-4">
                UTR recorded for <strong>{serverRegistration?.full_name}</strong> ({primaryComp?.title || 'competition'}).
              </p>
              <div className="p-3 bg-dark rounded-3 border border-purple mb-4">
                <div className="small text-white-50">REGISTRATION REFERENCE ID:</div>
                <div className="fs-4 text-purple fw-bold">{passRef}</div>
                <div className="small text-white-50 mt-1">
                  UTR: {submittedPayment.utr_number} • Status: PENDING VERIFICATION
                </div>
              </div>
              <div className="d-flex gap-2 justify-content-center flex-wrap">
                <Link
                  to="/dashboard"
                  className="btn btn-purple px-4"
                  onClick={() => setShowCheckoutModal(false)}
                >
                  Open My Dashboard
                </Link>
                <Button
                  variant="outline-light"
                  onClick={() => window.print()}
                  className="px-4 d-inline-flex align-items-center gap-2 rounded-pill"
                >
                  <Printer size={15} aria-hidden="true" />
                  <span>Print Slip</span>
                </Button>
              </div>
            </div>
          )}
        </Modal.Body>
      </Modal>
    </div>
  );
};

export default Register;
