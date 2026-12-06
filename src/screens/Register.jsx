import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { getMissingProfileFields } from '../lib/profileRequirements';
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
import './Register.scss';

function parseTeamRange(comp) {
  if (!comp) return { min: 1, max: 4 };
  if (typeof comp.min_team_size === 'number' && typeof comp.max_team_size === 'number') {
    return { min: comp.min_team_size, max: comp.max_team_size };
  }
  const nums = String(comp.team_size || '1-4').match(/\d+/g)?.map(Number) || [1, 4];
  return { min: nums[0], max: nums.length > 1 ? nums[1] : nums[0] };
}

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
  const { configured, session, profile, refreshProfile } = useAuth();

  const [catalog, setCatalog] = useState(competitionsList);
  const [accomRates, setAccomRates] = useState({ none: 0, lodging: 50, mess: 125, both: 175 });
  const [pricingSettings, setPricingSettings] = useState({ first_team_fee_inr: 250, repeat_team_fee_inr: 100 });
  const [hasPaidFirstPass, setHasPaidFirstPass] = useState(Boolean(profile?.has_paid_first_pass));
  const [catalogWarning, setCatalogWarning] = useState('');

  // Form State (supports ?arena=...&plan=... deep links)
  const initialQuery = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const requestedArena = initialQuery.get('arena') || '';
  const requestedPlan = initialQuery.get('plan') || '';

  const hasRequestedArena = competitionsList.some((c) => c.id === requestedArena);
  const initialPrimaryComp = hasRequestedArena
    ? competitionsList.find((c) => c.id === requestedArena)
    : null;
  const initialTeamRange = initialPrimaryComp ? parseTeamRange(initialPrimaryComp) : null;

  const [formData, setFormData] = useState({
    fullName: '',
    rollNumber: '',
    phone: '',
    college: '',
    branch: '',
    teamName: '',
    primaryArena: hasRequestedArena ? requestedArena : '',
    teamSize: initialTeamRange ? String(initialTeamRange.min) : '',
    additionalArenas: [],
    accommodation: VALID_ACCOM_PLANS.has(requestedPlan) ? requestedPlan : 'none',
  });
  const [teamNameCheck, setTeamNameCheck] = useState({
    status: 'idle', // 'idle' | 'checking' | 'available' | 'taken' | 'error'
    conflicts: [],
  });

  const [currentStep, setCurrentStep] = useState(0);
  const [additionalSelection, setAdditionalSelection] = useState('');
  const [isOtherCollege, setIsOtherCollege] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [utrNumber, setUtrNumber] = useState('');
  const [utrScreenshot, setUtrScreenshot] = useState(null);
  const [copiedField, setCopiedField] = useState('');
  const [clipboardError, setClipboardError] = useState('');

  // Server integration state
  const [creatingReg, setCreatingReg] = useState(false);
  const [submittingUtr, setSubmittingUtr] = useState(false);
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
  });
  const [isProfileOtherCollege, setIsProfileOtherCollege] = useState(false);
  const [savingProfileSetup, setSavingProfileSetup] = useState(false);
  const [profileSetupError, setProfileSetupError] = useState('');
  const [profileMissingKeys, setProfileMissingKeys] = useState([]);
  const copyTimeoutRef = useRef(null);
  const idempotencyKeyRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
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
    });
    setFormData((prev) => ({
      ...prev,
      fullName: prev.fullName || profile.full_name || '',
      rollNumber: prev.rollNumber || profile.roll_number || '',
      phone: prev.phone || profile.phone || '',
      college: prev.college || profile.college || '',
      branch: prev.branch || profile.branch || '',
    }));
  }, [profile]);

  const isStaffUser = Boolean(profile?.role && ['super_admin', 'admin', 'coordinator'].includes(profile.role));
  const missingSavedProfileFields = useMemo(
    () => (configured && session && profile && !isStaffUser ? getMissingProfileFields(profile) : []),
    [configured, session, profile, isStaffUser],
  );
  const requiresProfileSetup = Boolean(
    isRegistrationOpen() && configured && session && profile && !isStaffUser && missingSavedProfileFields.length > 0,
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
    if (!supabase || !session?.user?.id) return;
    const cleanPhone = profileSetupForm.phone.replace(/\D/g, '').slice(0, 10);
    const normalized = {
      full_name: profileSetupForm.full_name.trim(),
      roll_number: profileSetupForm.roll_number.trim(),
      phone: cleanPhone,
      college: profileSetupForm.college.trim(),
      branch: profileSetupForm.branch.trim(),
    };
    const missing = getMissingProfileFields(normalized);
    if (missing.length > 0) {
      setProfileMissingKeys(missing.map((f) => f.key));
      setProfileSetupError(`Please complete ${missing.map((f) => f.label).join(', ')} to continue.`);
      return;
    }

    setSavingProfileSetup(true);
    setProfileSetupError('');
    try {
      const { error } = await supabase
        .from('profiles')
        .update(normalized)
        .eq('id', session.user.id);
      if (error) {
        setProfileSetupError(error.message || 'Could not save your profile.');
        return;
      }
      await refreshProfile();
      setFormData((prev) => ({
        ...prev,
        fullName: normalized.full_name,
        rollNumber: normalized.roll_number,
        phone: normalized.phone,
        college: normalized.college,
        branch: normalized.branch,
      }));
      setIsOtherCollege(Boolean(normalized.college) && !biharEngineeringColleges.includes(normalized.college));
    } catch (err) {
      setProfileSetupError(err?.message || 'Unable to save Account Profile right now.');
    } finally {
      setSavingProfileSetup(false);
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
  const passFee = hasPaidFirstPass ? pricingSettings.repeat_team_fee_inr : pricingSettings.first_team_fee_inr;
  const additionalCost = formData.additionalArenas.length * pricingSettings.repeat_team_fee_inr;
  const accomCost = (accomRates[formData.accommodation] ?? 0) * parsedTeamSize;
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
      return { ...prev, [name]: value };
    });
  };

  const handleFieldChange = (name, value) => {
    handleChange({ target: { name, value } });
  };

  const isStepValid = () => {
    switch (currentStep) {
      case 0:
        return (
          formData.fullName.trim().length >= 2 &&
          formData.rollNumber.trim().length >= 2 &&
          /^\d{10}$/.test(formData.phone) &&
          formData.college.trim().length >= 2 &&
          formData.branch.trim().length >= 2
        );
      case 1:
        return (
          Boolean(formData.primaryArena) &&
          parsedTeamSize >= teamRange.min &&
          formData.teamName.trim().length >= 2 &&
          teamNameCheck.status !== 'taken' &&
          teamNameCheck.status !== 'checking'
        );
      case 2:
        return VALID_ACCOM_PLANS.has(formData.accommodation);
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

  const handleAddArena = () => {
    if (
      additionalSelection &&
      additionalSelection !== formData.primaryArena &&
      !formData.additionalArenas.includes(additionalSelection)
    ) {
      setFormData((prev) => ({
        ...prev,
        additionalArenas: [...prev.additionalArenas, additionalSelection],
      }));
      setAdditionalSelection('');
    }
  };

  const handleRemoveArena = (id) => {
    setFormData((prev) => ({
      ...prev,
      additionalArenas: prev.additionalArenas.filter((a) => a !== id),
    }));
  };

  // Live team name uniqueness check across selected primary + additional events
  const selectedCompetitionIdsKey = useMemo(
    () => JSON.stringify([formData.primaryArena, ...(formData.additionalArenas || [])].filter(Boolean)),
    [formData.primaryArena, formData.additionalArenas],
  );

  useEffect(() => {
    const cleaned = formData.teamName.trim().replace(/\s+/g, ' ');
    if (cleaned.length < 2) {
      setTeamNameCheck({ status: 'idle', conflicts: [] });
      return;
    }
    if (!isSupabaseConfigured) {
      setTeamNameCheck({ status: 'available', conflicts: [] });
      return;
    }

    let cancelled = false;
    setTeamNameCheck((prev) => ({ ...prev, status: 'checking' }));
    const compIds = JSON.parse(selectedCompetitionIdsKey);
    const timer = setTimeout(() => {
      checkTeamNameAvailability(cleaned, compIds)
        .then((res) => {
          if (cancelled) return;
          if (res?.available === false) {
            setTeamNameCheck({
              status: 'taken',
              conflicts: Array.isArray(res.conflicting_competition_ids) ? res.conflicting_competition_ids : [],
            });
          } else {
            setTeamNameCheck({ status: 'available', conflicts: [] });
          }
        })
        .catch(() => {
          if (!cancelled) {
            setTeamNameCheck({ status: 'error', conflicts: [] });
          }
        });
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [formData.teamName, selectedCompetitionIdsKey]);

  // Invalidate idempotency key whenever form registration details change
  const regPayloadKey = JSON.stringify([
    formData.fullName.trim(),
    formData.rollNumber.trim(),
    formData.phone.replace(/\D/g, ''),
    formData.college.trim(),
    formData.branch.trim(),
    formData.teamName.trim(),
    formData.primaryArena,
    parsedTeamSize,
    formData.additionalArenas,
    formData.accommodation,
  ]);
  const lastPayloadKeyRef = useRef(regPayloadKey);
  if (lastPayloadKeyRef.current !== regPayloadKey) {
    lastPayloadKeyRef.current = regPayloadKey;
    idempotencyKeyRef.current = null;
  }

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
      setFormError('This team name is not available for one or more selected competitions. Please choose another name.');
      return;
    }

    if (!isRegistrationOpen()) {
      setFormError('Registrations open soon.');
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

    setCreatingReg(true);
    try {
      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `reg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }

      const result = await callEdgeFunction('create-registration', {
        method: 'POST',
        body: {
          full_name: formData.fullName.trim(),
          team_name: formData.teamName.trim(),
          roll_number: formData.rollNumber.trim(),
          phone: cleanPhone,
          college: formData.college.trim(),
          branch: formData.branch.trim(),
          primary_arena_id: formData.primaryArena,
          team_size: parsedTeamSize,
          additional_arena_ids: formData.additionalArenas,
          accommodation_id: formData.accommodation,
          idempotency_key: idempotencyKeyRef.current,
        },
      });

      setServerRegistration(result.registration);
      setPaymentDetails(result.payment_details || result.upi_payment || null);
      setSubmittedPayment(null);
      setUtrNumber('');
      setUtrScreenshot(null);
      setShowCheckoutModal(true);
      refreshProfile().catch(() => {});
    } catch (err) {
      setFormError(err.message || 'Unable to create registration. Please check your entries.');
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
    setModalError('');
    if (!isRegistrationOpen()) {
      setModalError('Registrations open soon.');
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
      setSubmittedPayment(res.payment);
      setUtrScreenshot(null);
    } catch (err) {
      setModalError(err.message || 'UTR submission failed. Please verify the number and try again.');
    } finally {
      setSubmittingUtr(false);
    }
  };

  const teamOptions = useMemo(() => {
    if (!formData.primaryArena || !primaryComp) return [];
    const opts = [];
    for (let i = teamRange.min; i <= teamRange.max; i += 1) {
      opts.push(i);
    }
    return opts;
  }, [formData.primaryArena, primaryComp, teamRange.min, teamRange.max]);

  const primaryCompGroups = useMemo(
    () =>
      groupCompetitionsByCategory(catalog).map((group) => ({
        label: `${group.code} — ${group.label.toUpperCase()}`,
        options: group.items.map((comp) => ({
          value: comp.id,
          label: `${comp.title} (${comp.team_size})`,
        })),
      })),
    [catalog],
  );

  const teamSizeSelectOptions = useMemo(
    () =>
      teamOptions.map((n) => ({
        value: String(n),
        label: n === 1 ? '1 (Solo)' : `${n} Members`,
      })),
    [teamOptions],
  );

  const additionalCompGroups = useMemo(
    () =>
      groupCompetitionsByCategory(
        catalog.filter((c) => c.id !== formData.primaryArena && !formData.additionalArenas.includes(c.id)),
      ).map((group) => ({
        label: `${group.code} — ${group.label.toUpperCase()}`,
        options: group.items.map((c) => ({
          value: c.id,
          label: `${c.title} (+₹${pricingSettings.repeat_team_fee_inr})`,
        })),
      })),
    [catalog, formData.primaryArena, formData.additionalArenas, pricingSettings.repeat_team_fee_inr],
  );

  return (
    <div className="register-page-wrapper">
      <TitleJumbotron
        bigHeader="Event"
        bigHeaderCaps="Registration"
        subtitle="26 competitions & campus stay · January 2027"
      />

      <ThemedGravityStars count={180}>
      <Container className="py-4 py-sm-5 px-3 px-sm-4">
        <Row className="justify-content-center">
          <Col lg={10}>
            <Card className="registration-card p-3 p-sm-4 p-md-5 rounded-4">
              <div className="card-header-badge mb-4">
                <span className="register-status-pill">
                  <span className="register-status-dot" aria-hidden="true" />
                  <span>{isRegistrationOpen() ? 'Registrations Open · Jan 2027' : 'Registrations open soon'}</span>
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

              {!isRegistrationOpen() && (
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
                    {isRegistrationOpen() && (
                      <Link to="/signup?redirect=/register" className="btn btn-outline-light btn-sm rounded-pill px-3 py-2 flex-shrink-0">
                        Create Account
                      </Link>
                    )}
                    <Link to="/signin?redirect=/register" className="btn btn-purple btn-sm rounded-pill px-3 py-2 flex-shrink-0">
                      Sign In
                    </Link>
                  </div>
                </div>
              )}

              {formError && (
                <div role="alert" className="alert alert-danger mb-4 small">
                  {formError}
                </div>
              )}

              {requiresProfileSetup ? (
                <div className="edit-section-card p-3 p-sm-4">
                  <div role="status" className="alert alert-warning text-dark small mb-3">
                    <strong>Complete Your Account Profile First:</strong> Before creating a new team or event registration, please save your student details (Full Name, College Registration Number, 10-digit Phone, Branch, and College).
                  </div>
                  {profileSetupError && (
                    <div role="alert" className="alert alert-danger small mb-3">
                      {profileSetupError}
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
                        <h5 className="section-divider-title text-purple mb-3">Participant Details</h5>
                        <Row className="gy-3 mb-4">
                          <Col md={6}>
                            <QuestionnaireItem name="fullName" required hidden={false} inert={false}>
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
                            <QuestionnaireItem name="rollNumber" required hidden={false} inert={false}>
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
                            <QuestionnaireItem name="phone" required hidden={false} inert={false}>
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
                            <QuestionnaireItem name="college" hidden={false} inert={false}>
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
                          <Col md={12}>
                            <QuestionnaireItem name="branch" required hidden={false} inert={false}>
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
                        </Row>
                      </div>
                    )}

                    {/* Step 2: Competition Arena Selection */}
                    {currentStep === 1 && (
                      <div>
                        <h5 className="section-divider-title text-purple mb-3">
                          Competition Selection
                          <span className="visually-hidden"> 02 // Arena Selection</span>
                        </h5>
                        <Row className="gy-3 mb-4">
                          <Col md={12}>
                            <Form.Group controlId="reg-team-name">
                              <Form.Label className="register-field-label text-white">Team Name *</Form.Label>
                              <Form.Control
                                type="text"
                                name="teamName"
                                required
                                minLength={2}
                                maxLength={80}
                                placeholder="Enter a unique team name for your selected event(s)"
                                value={formData.teamName}
                                onChange={handleChange}
                                className="dark-input"
                              />
                              <div className="mt-1 small" aria-live="polite">
                                {teamNameCheck.status === 'checking' && (
                                  <span className="text-white-50">Checking team name availability...</span>
                                )}
                                {teamNameCheck.status === 'available' && formData.teamName.trim().length >= 2 && (
                                  <span className="text-success fw-semibold">✓ Team name available for selected event(s).</span>
                                )}
                                {teamNameCheck.status === 'taken' && (
                                  <span className="text-danger fw-semibold" role="alert">
                                    ✕ Not Available — this team name is already registered in{' '}
                                    {teamNameCheck.conflicts
                                      .map((cid) => catalog.find((c) => c.id === cid)?.title || cid)
                                      .join(', ') || 'your selected event'}.
                                  </span>
                                )}
                                {teamNameCheck.status === 'idle' && (
                                  <span className="text-white-50">
                                    Each team name must be unique within every selected competition.
                                  </span>
                                )}
                              </div>
                            </Form.Group>
                          </Col>
                          <Col md={8}>
                            <Form.Group controlId="reg-primary-arena">
                              <Form.Label className="register-field-label text-white">Primary Competition *</Form.Label>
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
                              <Form.Text className="text-white-50 small d-block mt-1">
                                {primaryComp ? (
                                  <>
                                    Prize: {primaryComp.prize_pool} · Venue: {primaryComp.venue} ·{' '}
                                    {!hasPaidFirstPass
                                      ? `First pass: ₹${pricingSettings.first_team_fee_inr} (₹${pricingSettings.repeat_team_fee_inr} once 1st payment is verified)`
                                      : `First pass verified ✓ · Repeat pass applied: ₹${pricingSettings.repeat_team_fee_inr}`}
                                  </>
                                ) : (
                                  'Choose your primary competition to see prize pool, venue, and team size options.'
                                )}
                              </Form.Text>
                            </Form.Group>
                          </Col>

                          <Col md={4}>
                            <Form.Group controlId="reg-team-size">
                              <Form.Label className="register-field-label text-white">Team Size *</Form.Label>
                              <ThemedSelect
                                id="reg-team-size"
                                name="teamSize"
                                ariaLabel="Team Size *"
                                required
                                disabled={!formData.primaryArena}
                                placeholder={!formData.primaryArena ? 'Select competition first...' : 'Select team size...'}
                                value={formData.primaryArena ? String(parsedTeamSize) : ''}
                                options={teamSizeSelectOptions}
                                onChange={(nextVal) => handleFieldChange('teamSize', nextVal)}
                              />
                            </Form.Group>
                          </Col>

                          {/* Additional Arenas */}
                          <Col md={12}>
                            <Form.Label htmlFor="reg-additional-arena" className="register-field-label text-white">
                              Additional Competitions <span className="register-label-hint">(Optional)</span>
                            </Form.Label>
                            <div className="d-flex flex-column flex-sm-row gap-2 align-items-stretch align-items-sm-center">
                              <ThemedSelect
                                id="reg-additional-arena"
                                ariaLabel="Additional Competitions (Optional)"
                                searchable
                                className="flex-grow-1 min-w-0"
                                placeholder="Add another competition..."
                                searchPlaceholder="Search extra competition..."
                                value={additionalSelection}
                                groups={additionalCompGroups}
                                onChange={(nextVal) => setAdditionalSelection(nextVal)}
                              />
                              <Button
                                variant="purple"
                                type="button"
                                onClick={handleAddArena}
                                disabled={!additionalSelection}
                                className="btn-mobile-full d-inline-flex align-items-center justify-content-center gap-1 px-4 flex-shrink-0"
                              >
                                <Plus size={16} aria-hidden="true" />
                                <span>Add</span>
                              </Button>
                            </div>

                            {formData.additionalArenas.length > 0 && (
                              <div className="mt-3 d-flex gap-2 flex-wrap">
                                {formData.additionalArenas.map((aId) => {
                                  const c = catalog.find((x) => x.id === aId);
                                  return (
                                    <Badge
                                      key={aId}
                                      bg="secondary"
                                      className="register-arena-chip px-3 py-2 d-inline-flex align-items-center gap-2"
                                    >
                                      <span>{c?.title} (+₹{pricingSettings.repeat_team_fee_inr})</span>
                                      <button
                                        type="button"
                                        aria-label={`Remove ${c?.title || aId}`}
                                        className="bg-transparent border-0 text-white fw-bold p-0 lh-1 d-inline-flex align-items-center"
                                        style={{ cursor: 'pointer' }}
                                        onClick={() => handleRemoveArena(aId)}
                                      >
                                        <X size={14} aria-hidden="true" />
                                      </button>
                                    </Badge>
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
                      <QuestionnaireItem name="accommodation" hidden={false} inert={false} className="mb-4">
                        <QuestionnaireTitle className="section-divider-title text-purple mb-2 float-none w-100 px-0">
                          Stay &amp; Dining
                          <span className="visually-hidden"> 03 // Campus Accommodation</span>
                        </QuestionnaireTitle>
                        <QuestionnaireDescription className="text-white-75 small mb-3">
                          Optional add-on per team member.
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
                                <div className="option-price">₹{accomRates.lodging} / member</div>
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
                                <div className="option-price">₹{accomRates.mess} / member</div>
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
                                <div className="option-price text-purple">₹{accomRates.both} / member</div>
                                <QuestionnaireChoiceDescription className="option-desc">
                                  Hostel + 3 Meals Combo
                                </QuestionnaireChoiceDescription>
                              </QuestionnaireChoice>
                            </QuestionnaireChoices>
                          </Col>
                        </Row>
                        <QuestionnaireError />
                      </QuestionnaireItem>
                    )}

                    {/* Step 4: Review & Checkout */}
                    {currentStep === 3 && (
                      <div>
                        <h5 className="section-divider-title text-purple mb-3">Review Summary</h5>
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
                              <span className="text-white-75">Team Name:</span>{' '}
                              <span className="text-white fw-semibold">{formData.teamName.trim()}</span>
                            </div>
                            <div className="col-sm-6">
                              <span className="text-white-75">Competition:</span>{' '}
                              <span className="text-white fw-semibold">{primaryComp?.title} ({parsedTeamSize} Member{parsedTeamSize !== 1 ? 's' : ''})</span>
                            </div>
                            <div className="col-sm-6">
                              <span className="text-white-75">Stay Plan:</span>{' '}
                              <span className="text-white fw-semibold text-uppercase">{formData.accommodation}</span>
                            </div>
                          </div>
                        </div>

                        {catalogWarning && (
                          <div role="status" className="alert alert-warning text-dark small mb-3">
                            {catalogWarning}
                          </div>
                        )}

                        <div className="fee-summary-strip p-3 p-sm-4 rounded-3 mb-3 d-flex justify-content-between align-items-center flex-wrap gap-3">
                          <div>
                            <div className="register-fee-eyebrow text-white-50 small">
                              Total Payable
                            </div>
                            <div className="total-display text-white fw-bold fs-3 mt-1">
                              ₹{previewTotal}
                              <span className="fs-6 text-white-50 fw-normal ms-2">
                                ({parsedTeamSize} Member{parsedTeamSize !== 1 ? 's' : ''})
                              </span>
                            </div>
                            <div className="small text-white-75 mt-1">
                              {!hasPaidFirstPass ? 'First Pass Fee' : 'Repeat Pass Fee'}: ₹{passFee}
                              {additionalCost > 0 ? ` · Extra Arenas (${formData.additionalArenas.length}): ₹${additionalCost}` : ''}
                              {' · '}Stay: ₹{accomCost}
                            </div>
                          </div>
                          <div className="w-100 mt-1">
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
                      disabled={!isRegistrationOpen() || !isStepValid()}
                      className="d-inline-flex align-items-center gap-1 rounded-pill px-4"
                    >
                      <span>Next</span>
                      <ChevronRight size={16} aria-hidden="true" />
                    </Button>
                  ) : (
                    <Button
                      type="submit"
                      variant="purple"
                      disabled={!isRegistrationOpen() || !isStepValid() || creatingReg}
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
                          <span>Continue to Payment</span>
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
        onHide={() => setShowCheckoutModal(false)}
        centered
        className="technoriti-payment-modal"
      >
        <Modal.Header closeButton closeVariant={isLight ? undefined : 'white'}>
          <Modal.Title className="text-white fs-5 fw-bold">
            Bank Transfer Payment · Technoriti &apos;27
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-3 p-sm-4 text-white">
          {!submittedPayment ? (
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
                <div>
                  <div className="text-white-75 small fw-semibold">Payable via Bank Transfer</div>
                  <div className="small text-white-50">
                    {catalog.find((c) => c.id === serverRegistration?.primary_arena_id)?.title || primaryComp?.title || 'Selected Arena'}
                    {' • '}
                    {serverRegistration?.team_size ?? parsedTeamSize}{' '}
                    {(serverRegistration?.team_size ?? parsedTeamSize) > 1 ? 'Members' : 'Delegate'}
                  </div>
                </div>
                <div className="text-end">
                  <div className="amount-figure">₹{authoritativeTotal}</div>
                </div>
              </div>

              {/* Order Summary */}
              <div className="order-summary-box p-3 rounded-3 mb-3">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="text-white-75 small">Pass Code</span>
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
                {formData.additionalArenas.length > 0 && (
                  <div className="summary-row d-flex justify-content-between small py-1">
                    <span className="text-white-75">Additional Arenas:</span>
                    <span className="text-white">{formData.additionalArenas.length} Extra</span>
                  </div>
                )}
                <div className="summary-row d-flex justify-content-between small py-1">
                  <span className="text-white-75">Team Size:</span>
                  <span className="text-white">{serverRegistration?.team_size ?? parsedTeamSize}</span>
                </div>
                <div className="summary-row d-flex justify-content-between small py-1">
                  <span className="text-white-75">Campus Stay:</span>
                  <span className="text-white text-capitalize">{serverRegistration?.accommodation_id || formData.accommodation}</span>
                </div>
                <div className="summary-row d-flex justify-content-between fw-bold pt-2 border-top border-secondary mt-2">
                  <span>Payable Total (Verified)</span>
                  <span className="text-purple fs-5">₹{authoritativeTotal}</span>
                </div>
              </div>

              {/* Official Institutional Bank Account Details */}
              {isBankConfigured && (
                <div className="order-summary-box p-3 rounded-3 mb-4">
                  <div className="small fw-semibold text-purple mb-2">
                    Official Bank Account Details
                  </div>
                  <div className="summary-row d-flex justify-content-between align-items-center small py-1 gap-2 flex-wrap">
                    <span className="text-white-75">Bank Name</span>
                    <div className="d-flex align-items-center gap-2">
                      <span className="text-white fw-semibold">{bankName}</span>
                      <Button
                        variant="outline-light"
                        size="sm"
                        type="button"
                        onClick={() => handleCopyBankField(bankName, 'bank_name')}
                        className="py-0 px-2"
                        style={{ minHeight: '24px', fontSize: '0.72rem' }}
                      >
                        {copiedField === 'bank_name' ? '✓ Copied' : 'Copy'}
                      </Button>
                    </div>
                  </div>
                  <div className="summary-row d-flex justify-content-between align-items-center small py-1 gap-2 flex-wrap">
                    <span className="text-white-75">Account Number</span>
                    <div className="d-flex align-items-center gap-2">
                      <code className="text-purple fw-bold">{accountNumber}</code>
                      <Button
                        variant="outline-light"
                        size="sm"
                        type="button"
                        onClick={() => handleCopyBankField(accountNumber, 'account_number')}
                        className="py-0 px-2"
                        style={{ minHeight: '24px', fontSize: '0.72rem' }}
                      >
                        {copiedField === 'account_number' ? '✓ Copied' : 'Copy'}
                      </Button>
                    </div>
                  </div>
                  <div className="summary-row d-flex justify-content-between align-items-center small py-1 gap-2 flex-wrap">
                    <span className="text-white-75">IFSC Code</span>
                    <div className="d-flex align-items-center gap-2">
                      <code className="text-purple fw-bold">{ifscCode}</code>
                      <Button
                        variant="outline-light"
                        size="sm"
                        type="button"
                        onClick={() => handleCopyBankField(ifscCode, 'ifsc_code')}
                        className="py-0 px-2"
                        style={{ minHeight: '24px', fontSize: '0.72rem' }}
                      >
                        {copiedField === 'ifsc_code' ? '✓ Copied' : 'Copy'}
                      </Button>
                    </div>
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
                    pattern="\d{12}"
                    maxLength={12}
                    placeholder="Enter 12-digit UTR (e.g. 432109876543)"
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
                    disabled={submittingUtr}
                  />
                </div>

                <div className="d-flex flex-column flex-sm-row justify-content-between gap-2">
                  <Button
                    variant="outline-light"
                    type="button"
                    onClick={() => setShowCheckoutModal(false)}
                    className="flex-fill rounded-pill"
                  >
                    Pay Later
                  </Button>
                  <Button
                    variant="purple"
                    type="submit"
                    disabled={submittingUtr || !isBankConfigured || !isRegistrationOpen()}
                    aria-label={submittingUtr ? 'Submitting UTR' : 'Submit UTR for Verification'}
                    className="flex-fill rounded-pill"
                  >
                    {submittingUtr ? 'Submitting...' : 'Submit UTR'}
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
