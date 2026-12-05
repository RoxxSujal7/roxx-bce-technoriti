import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Container, Row, Col, Card, Form, Button, Badge, Modal } from 'react-bootstrap';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Check, Copy, Pencil, Plus, Share2, Users, X } from 'lucide-react';
import QRCode from 'qrcode';
import TitleJumbotron from '../components/Title_Jumbotron';
import { ThemedGravityStars } from '../components/ui/themed-gravity-stars';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { competitionsList, groupCompetitionsByCategory, mergeCompetitionsWithDb } from '../content/events';
import { biharEngineeringColleges, OTHER_COLLEGE } from '../content/colleges';
import {
  callEdgeFunction,
  checkTeamNameAvailability,
  fetchPublicCompetitionsCatalog,
  isRegistrationOpen,
  isSupabaseConfigured,
  supabase,
  UPI_CONFIG,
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

const STATUS_BADGE = {
  PENDING_PAYMENT: 'warning',
  PENDING_VERIFICATION: 'info',
  VERIFIED: 'success',
  REJECTED: 'danger',
};

function sortPaymentsNewestFirst(payments) {
  if (!Array.isArray(payments)) return [];
  return [...payments].sort(
    (a, b) => new Date(b?.submitted_at || 0).getTime() - new Date(a?.submitted_at || 0).getTime(),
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
    refreshProfile,
    signOut,
  } = useAuth();

  const initialJoinCode = useMemo(() => {
    const raw = new URLSearchParams(location.search).get('join') || '';
    return raw.trim().toUpperCase();
  }, [location.search]);

  const [registrations, setRegistrations] = useState([]);
  const [joinedRegistrations, setJoinedRegistrations] = useState([]);
  const [pricingSettings, setPricingSettings] = useState({ first_team_fee_inr: 250, repeat_team_fee_inr: 100 });
  const [userTeamCount, setUserTeamCount] = useState(0);
  const [upiConfig, setUpiConfig] = useState({
    configured: false,
    vpa: '',
    payeeName: UPI_CONFIG.payeeName,
  });
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState('');

  // Editable Profile State (non-privileged fields only)
  const [profileForm, setProfileForm] = useState({
    full_name: '',
    roll_number: '',
    phone: '',
    college: '',
    branch: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [isOtherCollege, setIsOtherCollege] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileError, setProfileError] = useState('');

  // UTR Submission Modal State
  const [activeReg, setActiveReg] = useState(null);
  const [utrInput, setUtrInput] = useState('');
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [utrError, setUtrError] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');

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
    team_name: '',
    primary_arena_id: competitionsList[0]?.id || 'hackathon',
    team_size: 1,
    additional_arena_ids: [],
    accommodation_id: 'none',
  });
  const [isEditOtherCollege, setIsEditOtherCollege] = useState(false);
  const [editAdditionalSelection, setEditAdditionalSelection] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');
  const [editTeamNameCheck, setEditTeamNameCheck] = useState({ status: 'idle', conflicts: [] });
  const [dashboardNotice, setDashboardNotice] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState(initialJoinCode);
  const [joiningTeam, setJoiningTeam] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [copiedTarget, setCopiedTarget] = useState('');

  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  const copyTimerRef = useRef(null);
  const userId = session?.user?.id || '';

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCodeInput(initialJoinCode);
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
    if (!editingReg?.id) {
      setEditTeamNameCheck({ status: 'idle', conflicts: [] });
      return;
    }
    const cleaned = editForm.team_name.trim().replace(/\s+/g, ' ');
    if (cleaned.length < 2) {
      setEditTeamNameCheck({ status: 'idle', conflicts: [] });
      return;
    }

    const compIds = Array.from(
      new Set([editForm.primary_arena_id, ...(editForm.additional_arena_ids || [])].filter(Boolean))
    );
    let cancelled = false;
    setEditTeamNameCheck({ status: 'checking', conflicts: [] });
    const timer = window.setTimeout(() => {
      checkTeamNameAvailability(cleaned, compIds, editingReg.id)
        .then((res) => {
          if (cancelled) return;
          if (res?.available === false) {
            setEditTeamNameCheck({
              status: 'taken',
              conflicts: Array.isArray(res.conflicting_competition_ids) ? res.conflicting_competition_ids : [],
            });
          } else {
            setEditTeamNameCheck({ status: 'available', conflicts: [] });
          }
        })
        .catch(() => {
          if (!cancelled) {
            setEditTeamNameCheck({ status: 'idle', conflicts: [] });
          }
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [editingReg?.id, editForm.team_name, editForm.primary_arena_id, editForm.additional_arena_ids]);

  useEffect(() => {
    if (!authLoading && configured && !userId) {
      const target = `/dashboard${location.search || ''}`;
      navigate(`/signin?redirect=${encodeURIComponent(target)}`, { replace: true });
    }
  }, [authLoading, configured, userId, navigate, location.search]);

  useEffect(() => {
    if (profile) {
      const collegeVal = profile.college || '';
      setProfileForm({
        full_name: profile.full_name || '',
        roll_number: profile.roll_number || '',
        phone: profile.phone || '',
        college: collegeVal,
        branch: profile.branch || '',
      });
      setIsOtherCollege(Boolean(collegeVal) && !biharEngineeringColleges.includes(collegeVal));
    }
  }, [profile]);

  const isProfileActive = Boolean(profile && profile.is_active !== false);

  const loadDashboard = useCallback(async () => {
    if (!configured || !userId || authLoading || profileLoadError || !isProfileActive) return;
    const seq = ++loadSeqRef.current;
    setLoadingData(true);
    setDataError('');
    try {
      const res = await callEdgeFunction('get-my-registrations', { method: 'GET' });
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      setRegistrations(Array.isArray(res.registrations) ? res.registrations : []);
      setJoinedRegistrations(Array.isArray(res.joined_registrations) ? res.joined_registrations : []);
      if (res.pricing_settings) {
        setPricingSettings({
          first_team_fee_inr: Number(res.pricing_settings.first_team_fee_inr ?? 250),
          repeat_team_fee_inr: Number(res.pricing_settings.repeat_team_fee_inr ?? 100),
        });
      }
      setUserTeamCount(
        typeof res.user_team_count === 'number'
          ? res.user_team_count
          : (Array.isArray(res.registrations) ? res.registrations.length : 0) +
            (Array.isArray(res.joined_registrations) ? res.joined_registrations.length : 0),
      );
      setUpiConfig({
        configured: Boolean(res.upi_config?.configured && res.upi_config?.vpa),
        vpa: res.upi_config?.vpa || '',
        payeeName: res.upi_config?.payee_name || UPI_CONFIG.payeeName,
      });
    } catch (err) {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      setDataError(err.message || 'Unable to load dashboard.');
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) {
        setLoadingData(false);
      }
    }
  }, [configured, userId, authLoading, profileLoadError, isProfileActive]);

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
    }).catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Generate local offline QR when active registration modal opens and VPA is configured
  useEffect(() => {
    if (!activeReg || !upiConfig.configured || !upiConfig.vpa) {
      setQrDataUrl('');
      return;
    }
    let mounted = true;
    const txnNote = activeReg.is_member_payment ? `${activeReg.pass_code} JOIN` : activeReg.pass_code;
    const upiStr = `upi://pay?pa=${encodeURIComponent(upiConfig.vpa)}&pn=${encodeURIComponent(upiConfig.payeeName)}&am=${Number(activeReg.computed_total_inr)}&cu=INR&tn=${encodeURIComponent(txnNote)}`;
    QRCode.toDataURL(upiStr, { width: 200, margin: 2 })
      .then((url) => {
        if (mounted) setQrDataUrl(url);
      })
      .catch(() => {
        if (mounted) setQrDataUrl('');
      });
    return () => {
      mounted = false;
    };
  }, [activeReg, upiConfig]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!supabase || !userId) return;
    const cleanPhone = profileForm.phone.replace(/\D/g, '').slice(0, 10);
    if (cleanPhone && cleanPhone.length !== 10) {
      setProfileError('Phone number must be exactly 10 digits.');
      setProfileMsg('');
      return;
    }
    setSavingProfile(true);
    setProfileMsg('');
    setProfileError('');
    try {
      const { data: updatedRow, error } = await supabase
        .from('profiles')
        .update({
          full_name: profileForm.full_name.trim(),
          roll_number: profileForm.roll_number.trim(),
          phone: cleanPhone,
          college: profileForm.college.trim(),
          branch: profileForm.branch.trim(),
        })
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
      const updated = await refreshProfile();
      if (mountedRef.current) {
        if (updated) {
          setProfileMsg('Profile saved.');
        } else {
          setProfileError('Profile saved, but could not refresh the latest server view. Reload to verify.');
        }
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

  const handleSubmitUtr = async (e) => {
    e.preventDefault();
    setUtrError('');
    if (!isRegistrationOpen()) {
      setUtrError('Registrations open soon.');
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
      const payload = activeReg.is_member_payment && activeReg.member_id
        ? { member_id: activeReg.member_id, utr_number: clean }
        : { registration_id: activeReg.id, utr_number: clean };
      await callEdgeFunction('submit-utr', {
        method: 'POST',
        body: payload,
      });
      if (!mountedRef.current) return;
      setActiveReg(null);
      setUtrInput('');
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

  const handleSignOut = async () => {
    await signOut();
    navigate('/signin');
  };

  const getTeamInviteUrl = (passCode) => {
    if (typeof window === 'undefined' || !passCode) return '';
    return `${window.location.origin}/#/dashboard?join=${encodeURIComponent(passCode)}`;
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

  const handleJoinByCode = async (e) => {
    e.preventDefault();
    if (!isRegistrationOpen()) {
      setJoinError('Registrations open soon.');
      return;
    }
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) return;
    setJoinError('');
    setDashboardNotice('');
    setJoiningTeam(true);
    try {
      const res = await callEdgeFunction('join-registration', {
        method: 'POST',
        body: { pass_code: code },
      });
      if (!mountedRef.current) return;
      const membership = res?.membership;
      setJoinCodeInput('');
      setDashboardNotice(
        membership?.already_joined
          ? `You are already part of team ${membership.pass_code}.`
          : membership?.fee_inr > 0 && membership?.payment_status !== 'VERIFIED'
            ? `Joined team ${membership?.pass_code || code}! Please complete the ₹${membership.fee_inr} pass fee via UPI below.`
            : `Joined team ${membership?.pass_code || code} successfully.`,
      );
      if (
        membership &&
        membership.role === 'member' &&
        membership.member_id &&
        Number(membership.fee_inr) > 0 &&
        membership.payment_status !== 'VERIFIED'
      ) {
        setUtrError('');
        setUtrInput('');
        setActiveReg({
          id: membership.registration_id,
          member_id: membership.member_id,
          pass_code: membership.pass_code,
          computed_total_inr: Number(membership.fee_inr),
          is_member_payment: true,
        });
      }
      await loadDashboard();
    } catch (err) {
      if (mountedRef.current) {
        setJoinError(err.message || 'Unable to join with that team code.');
      }
    } finally {
      if (mountedRef.current) {
        setJoiningTeam(false);
      }
    }
  };

  const editPrimaryComp = useMemo(
    () => catalog.find((c) => c.id === editForm.primary_arena_id) || catalog[0],
    [catalog, editForm.primary_arena_id],
  );
  const editTeamRange = useMemo(() => parseTeamRange(editPrimaryComp), [editPrimaryComp]);
  const editTeamOptions = useMemo(() => {
    const opts = [];
    for (let i = editTeamRange.min; i <= editTeamRange.max; i += 1) {
      opts.push(i);
    }
    return opts;
  }, [editTeamRange.min, editTeamRange.max]);

  const editPreviewTotal = useMemo(() => {
    const members = Math.min(Math.max(Number(editForm.team_size) || 1, editTeamRange.min), editTeamRange.max);
    const passFee = userTeamCount === 0 ? pricingSettings.first_team_fee_inr : pricingSettings.repeat_team_fee_inr;
    const additionalCost = editForm.additional_arena_ids.length * pricingSettings.repeat_team_fee_inr;
    const accomCost = (accomRates[editForm.accommodation_id] ?? 0) * members;
    return passFee + additionalCost + accomCost;
  }, [userTeamCount, pricingSettings, editForm, editTeamRange, accomRates]);

  const openEditModal = (reg) => {
    const additionalIds = Array.isArray(reg.arenas)
      ? reg.arenas.filter((a) => !a.is_primary && a.competition_id).map((a) => a.competition_id)
      : [];
    const collegeVal = reg.college || '';
    const comp = catalog.find((c) => c.id === reg.primary_arena_id) || catalog[0];
    const range = parseTeamRange(comp);
    const clampedTeam = Math.min(Math.max(Number(reg.team_size) || range.min, range.min), range.max);
    setEditForm({
      full_name: reg.full_name || profileForm.full_name || '',
      roll_number: reg.roll_number || profileForm.roll_number || '',
      phone: reg.phone || profileForm.phone || '',
      college: collegeVal,
      branch: reg.branch || profileForm.branch || '',
      team_name: reg.team_name || '',
      primary_arena_id: reg.primary_arena_id || catalog[0]?.id || 'hackathon',
      team_size: clampedTeam,
      additional_arena_ids: additionalIds.filter((id) => id !== reg.primary_arena_id),
      accommodation_id: reg.accommodation_id || 'none',
    });
    setIsEditOtherCollege(Boolean(collegeVal) && !biharEngineeringColleges.includes(collegeVal));
    setEditAdditionalSelection('');
    setEditError('');
    setEditTeamNameCheck({ status: 'idle', conflicts: [] });
    setDashboardNotice('');
    setEditingReg(reg);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingReg?.id) return;
    if (!isRegistrationOpen()) {
      setEditError('Registrations open soon.');
      return;
    }
    setEditError('');
    const cleanPhone = editForm.phone.replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      setEditError('Mobile number must be exactly 10 digits.');
      return;
    }
    if (!editForm.full_name.trim() || !editForm.roll_number.trim() || !editForm.college.trim() || !editForm.branch.trim()) {
      setEditError('Please complete all participant details.');
      return;
    }
    if (editForm.team_name.trim().length < 2) {
      setEditError('Please enter a Team Name (at least 2 characters).');
      return;
    }
    if (editTeamNameCheck.status === 'taken') {
      setEditError('This Team Name is Not Available for one or more of your selected competitions.');
      return;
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
          team_name: editForm.team_name.trim(),
          primary_arena_id: editForm.primary_arena_id,
          team_size: Number(editForm.team_size),
          additional_arena_ids: editForm.additional_arena_ids,
          accommodation_id: editForm.accommodation_id,
        },
      });
      if (!mountedRef.current) return;
      const savedPass = editingReg.pass_code;
      setEditingReg(null);
      setDashboardNotice(`Registration ${savedPass} updated successfully.`);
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
  const registrationOpen = isRegistrationOpen();

  return (
    <div className="register-page-wrapper">
      <TitleJumbotron
        bigHeader="Delegate"
        bigHeaderCaps="Dashboard"
        subtitle="Event passes, payment verification & profile"
      />

      <ThemedGravityStars count={180}>
      <Container className="py-5">
        {!configured ? (
          <Card className="registration-card p-4 rounded-4 text-center">
            <h4 className="text-white">Service Temporarily Unavailable</h4>
            <p className="text-white-50 small mb-0">
              Account services are currently offline. Please try again shortly.
            </p>
          </Card>
        ) : authLoading || !session ? (
          <Card className="registration-card p-4 rounded-4 text-center">
            <p className="text-white-50 small mb-0">Loading your delegate dashboard...</p>
          </Card>
        ) : (
          <Row className="gy-4">
            {/* Profile Column */}
            <Col lg={4}>
              <Card className="registration-card p-4 rounded-4">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h5 className="text-white fw-bold mb-0">Account Profile</h5>
                  <Badge bg="secondary" className="text-uppercase">
                    {profile?.role || 'participant'}
                  </Badge>
                </div>
                <p className="text-white-50 small mb-3">{profile?.email || session?.user?.email}</p>

                {profileLoadError && (
                  <div role="alert" className="alert alert-danger py-2 px-3 small">
                    Unable to load your profile record from the server. Some fields may be out of sync.
                  </div>
                )}
                {isAccountDisabled && (
                  <div role="alert" className="alert alert-danger py-2 px-3 small">
                    Your account has been deactivated. Please contact the event organizers.
                  </div>
                )}
                {mfaLoadError && (
                  <div role="alert" className="alert alert-warning text-dark py-2 px-3 small">
                    Multi-factor status could not be verified. Sign out and back in if staff actions are restricted.
                  </div>
                )}
                {profileError && <div role="alert" className="alert alert-danger py-2 px-3 small">{profileError}</div>}
                {profileMsg && <div role="status" className="alert alert-info text-dark py-2 px-3 small">{profileMsg}</div>}

                {isProfileLocked ? (
                  <div className="d-grid gap-2 mt-3">
                    <Button type="button" variant="outline-light" size="sm" onClick={handleSignOut}>
                      Sign Out
                    </Button>
                  </div>
                ) : authLoading || !session ? (
          <Card className="registration-card p-4 rounded-4 text-center">
            <p className="text-white-50 small mb-0">Loading your delegate dashboard...</p>
          </Card>
        ) : (
                <Form onSubmit={handleSaveProfile}>
                  <Form.Group controlId="dash-full-name" className="mb-2">
                    <Form.Label className="text-white-50 small">Full Name</Form.Label>
                    <Form.Control
                      className="dark-input"
                      value={profileForm.full_name}
                      onChange={(e) => setProfileForm((p) => ({ ...p, full_name: e.target.value }))}
                    />
                  </Form.Group>
                  <Form.Group controlId="dash-roll-number" className="mb-2">
                    <Form.Label className="text-white-50 small">Registration Number</Form.Label>
                    <Form.Control
                      className="dark-input"
                      value={profileForm.roll_number}
                      onChange={(e) => setProfileForm((p) => ({ ...p, roll_number: e.target.value }))}
                    />
                  </Form.Group>
                  <Form.Group controlId="dash-phone" className="mb-2">
                    <Form.Label className="text-white-50 small">Phone (10 digits)</Form.Label>
                    <Form.Control
                      className="dark-input"
                      value={profileForm.phone}
                      onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value.replace(/\D/g, '').slice(0, 10) }))}
                    />
                  </Form.Group>
                  <Form.Group controlId="dash-college" className="mb-2">
                    <Form.Label className="text-white-50 small">College</Form.Label>
                    <Form.Select
                      aria-label="College"
                      className="dark-input"
                      value={isOtherCollege ? OTHER_COLLEGE : profileForm.college}
                      onChange={(e) => {
                        const other = e.target.value === OTHER_COLLEGE;
                        setIsOtherCollege(other);
                        setProfileForm((p) => ({ ...p, college: other ? '' : e.target.value }));
                      }}
                    >
                      <option value="">Select college</option>
                      {biharEngineeringColleges.map((name) => (
                        <option key={name} value={name}>{name}</option>
                      ))}
                      <option value={OTHER_COLLEGE}>Other (enter manually)</option>
                    </Form.Select>
                    {isOtherCollege && (
                      <div className="mt-2">
                        <Form.Control
                          id="dash-college-other"
                          aria-label="Enter college name"
                          placeholder="Enter college name"
                          className="dark-input"
                          value={profileForm.college}
                          onChange={(e) => setProfileForm((p) => ({ ...p, college: e.target.value }))}
                        />
                      </div>
                    )}
                  </Form.Group>
                  <Form.Group controlId="dash-branch" className="mb-3">
                    <Form.Label className="text-white-50 small">Branch</Form.Label>
                    <Form.Control
                      className="dark-input"
                      value={profileForm.branch}
                      onChange={(e) => setProfileForm((p) => ({ ...p, branch: e.target.value }))}
                    />
                  </Form.Group>
                  <div className="d-grid gap-2">
                    <Button type="submit" variant="purple" disabled={savingProfile}>
                      {savingProfile ? 'Saving...' : 'Update Profile'}
                    </Button>
                    {isStaff && (
                      <Link to="/admin" className="btn btn-outline-light btn-sm">
                        Open Staff / Admin Desk →
                      </Link>
                    )}
                    <Button type="button" variant="outline-light" size="sm" onClick={handleSignOut}>
                      Sign Out
                    </Button>
                  </div>
                </Form>
                )}
              </Card>
            </Col>

            {/* Registrations Column */}
            <Col lg={8}>
              <Card className="registration-card p-4 rounded-4">
                <div className="d-flex justify-content-between align-items-center mb-4 flex-wrap gap-2">
                  <div>
                    <h4 className="text-white fw-bold mb-1">My Registrations &amp; Passes</h4>
                    <p className="text-white-50 small mb-0">
                      Track your event passes and payment status
                    </p>
                  </div>
                  {!isProfileLocked && registrationOpen && (
                    <Link to="/register" className="btn btn-purple btn-sm px-3">
                      ＋ New Registration
                    </Link>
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
                ) : authLoading || !session ? (
          <Card className="registration-card p-4 rounded-4 text-center">
            <p className="text-white-50 small mb-0">Loading your delegate dashboard...</p>
          </Card>
        ) : (
                <>
                {dataError && <div className="alert alert-danger small">{dataError}</div>}
                {dashboardNotice && <div role="status" className="alert alert-info text-dark small">{dashboardNotice}</div>}

                {/* Join Team by Code / Invite Link */}
                <div className="p-3 p-sm-4 mb-4 dashboard-reg-card">
                  <Form onSubmit={handleJoinByCode} className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <div className="small text-white-75">
                      <div className="d-flex align-items-center gap-2">
                        <Users size={15} className="text-purple flex-shrink-0" aria-hidden="true" />
                        <span>Have a teammate&apos;s code?</span>
                      </div>
                      <div className="text-white-50 mt-1" style={{ fontSize: '0.78rem' }}>
                        {isRegistrationOpen() ? (
                          <>
                            Join pass fee: ₹{userTeamCount === 0 ? pricingSettings.first_team_fee_inr : pricingSettings.repeat_team_fee_inr}
                            {' '}(1st pass ₹{pricingSettings.first_team_fee_inr} · after paying ₹{pricingSettings.first_team_fee_inr}: ₹{pricingSettings.repeat_team_fee_inr})
                          </>
                        ) : authLoading || !session ? (
          <Card className="registration-card p-4 rounded-4 text-center">
            <p className="text-white-50 small mb-0">Loading your delegate dashboard...</p>
          </Card>
        ) : (
                          'Registrations open soon. Team join and payment are currently paused.'
                        )}
                      </div>
                    </div>
                    <div className="d-flex align-items-center gap-2 flex-grow-1 justify-content-end" style={{ maxWidth: '400px' }}>
                      <Form.Control
                        size="sm"
                        aria-label="Team invite code"
                        placeholder="Enter team code (e.g. TR27-...)"
                        className="dark-input"
                        style={{ minHeight: '38px', padding: '6px 14px' }}
                        value={joinCodeInput}
                        disabled={!isRegistrationOpen()}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                      />
                      <Button
                        type="submit"
                        size="sm"
                        variant="purple"
                        className="rounded-pill px-3 flex-shrink-0"
                        disabled={!isRegistrationOpen() || joiningTeam || !joinCodeInput.trim()}
                      >
                        {joiningTeam ? 'Joining...' : 'Join Team'}
                      </Button>
                    </div>
                  </Form>
                  {joinError && (
                    <div role="alert" className="text-danger small mt-2">{joinError}</div>
                  )}
                </div>

                {loadingData ? (
                  <p className="text-white-50 small">Loading your registrations...</p>
                ) : registrations.length === 0 && joinedRegistrations.length === 0 ? (
                  <div className="text-center py-5 dashboard-reg-card">
                    <p className="text-white-50 mb-3">You have not registered for any arenas yet.</p>
                    {registrationOpen ? (
                      <Link to="/register" className="btn btn-purple btn-sm px-4">
                        Register Now
                      </Link>
                    ) : authLoading || !session ? (
          <Card className="registration-card p-4 rounded-4 text-center">
            <p className="text-white-50 small mb-0">Loading your delegate dashboard...</p>
          </Card>
        ) : (
                      <p className="text-white-50 small mb-0">Registrations open soon.</p>
                    )}
                  </div>
                ) : authLoading || !session ? (
          <Card className="registration-card p-4 rounded-4 text-center">
            <p className="text-white-50 small mb-0">Loading your delegate dashboard...</p>
          </Card>
        ) : (
                  <div className="d-flex flex-column gap-3">
                    {registrations.map((reg) => {
                      const payments = sortPaymentsNewestFirst(reg.payments);
                      const latestPay = payments[0] || null;
                      const canSubmitUtr = reg.status === 'PENDING_PAYMENT' || reg.status === 'REJECTED';
                      const members = Array.isArray(reg.members) ? reg.members : [];
                      const occupiedSlots = 1 + members.length;

                      return (
                        <div key={reg.id} className="p-3 p-sm-4 dashboard-reg-card">
                          <div className="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-2">
                            <div className="d-flex align-items-center flex-wrap gap-2">
                              <span className="badge bg-purple-glow">{reg.pass_code}</span>
                              <span className="text-white fw-bold">
                                {reg.primary_competition?.title || reg.primary_arena_id}
                              </span>
                              {reg.team_name && (
                                <Badge bg="dark" className="border border-secondary text-white-75">
                                  Team: {reg.team_name}
                                </Badge>
                              )}
                            </div>
                            <Badge
                              bg={STATUS_BADGE[reg.status] || 'secondary'}
                              className={reg.status === 'PENDING_PAYMENT' || reg.status === 'PENDING_VERIFICATION' ? 'text-dark fw-semibold' : ''}
                            >
                              {(reg.status || 'UNKNOWN').replace(/_/g, ' ')}
                            </Badge>
                          </div>

                          <div className="row g-2 small text-white-50 mb-2">
                            <div className="col-sm-4">
                              Team Size: <strong className="text-white">{reg.team_size}</strong>
                              {reg.team_size > 1 && (
                                <span className="ms-1 text-white-50">({occupiedSlots}/{reg.team_size} joined)</span>
                              )}
                            </div>
                            <div className="col-sm-4">Stay: <strong className="text-white text-capitalize">{reg.accommodation_id}</strong></div>
                            <div className="col-sm-4">Total: <strong className="text-purple">₹{reg.computed_total_inr}</strong></div>
                          </div>

                          {members.length > 0 && (
                            <div className="small text-white-50 mb-2">
                              Teammates:{' '}
                              <span className="text-white">
                                {members.map((m) => m.full_name || m.roll_number || 'Member').join(', ')}
                              </span>
                            </div>
                          )}

                          {Array.isArray(reg.arenas) && reg.arenas.some((a) => !a.is_primary) && (
                            <div className="small text-white-50 mb-2">
                              Additional:{' '}
                              <span className="text-white">
                                {reg.arenas
                                  .filter((a) => !a.is_primary)
                                  .map((a) => a.competition?.title || a.competition_id)
                                  .join(', ')}
                              </span>
                            </div>
                          )}

                          {latestPay && (
                            <div className="small text-white-50 border-top border-secondary pt-2 mt-2">
                              Latest UTR: <code className="text-white">{latestPay.utr_number}</code> • {latestPay.status}
                              {latestPay.rejection_reason && (
                                <div className="text-danger mt-1">
                                  Rejection Reason: {latestPay.rejection_reason}
                                </div>
                              )}
                            </div>
                          )}

                          {reg.status === 'VERIFIED' && (
                            <div className="alert alert-success py-2 px-3 small mt-3 mb-0 d-flex justify-content-between align-items-center">
                              <span>Official Entry Pass Confirmed — Present Pass Code <strong>{reg.pass_code}</strong> & College ID at Main Gate.</span>
                              <Button size="sm" variant="outline-success" onClick={() => window.print()}>
                                Print Pass
                              </Button>
                            </div>
                          )}

                          <div className="mt-3 d-flex align-items-center flex-wrap gap-2">
                            {canSubmitUtr && (
                              <Button
                                size="sm"
                                variant="purple"
                                className="rounded-pill px-3"
                                disabled={!isRegistrationOpen()}
                                onClick={() => {
                                  setUtrError('');
                                  setUtrInput('');
                                  setActiveReg(reg);
                                }}
                              >
                                {reg.status === 'REJECTED' ? 'Retry with New UTR' : 'Pay via UPI / Submit UTR'}
                              </Button>
                            )}
                            {canSubmitUtr && (
                              <Button
                                size="sm"
                                variant="outline-light"
                                className="rounded-pill px-3 d-inline-flex align-items-center gap-1"
                                disabled={!registrationOpen}
                                onClick={() => openEditModal(reg)}
                              >
                                <Pencil size={13} aria-hidden="true" />
                                <span>Edit Registration</span>
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline-light"
                              className="rounded-pill px-3 d-inline-flex align-items-center gap-1"
                              onClick={() => handleCopyText(reg.pass_code, `code:${reg.pass_code}`)}
                            >
                              {copiedTarget === `code:${reg.pass_code}` ? (
                                <Check size={13} aria-hidden="true" />
                              ) : authLoading || !session ? (
          <Card className="registration-card p-4 rounded-4 text-center">
            <p className="text-white-50 small mb-0">Loading your delegate dashboard...</p>
          </Card>
        ) : (
                                <Copy size={13} aria-hidden="true" />
                              )}
                              <span>{copiedTarget === `code:${reg.pass_code}` ? 'Code Copied' : 'Copy Code'}</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline-light"
                              className="rounded-pill px-3 d-inline-flex align-items-center gap-1"
                              onClick={() => handleShareInvite(reg)}
                            >
                              {copiedTarget === `link:${reg.pass_code}` ? (
                                <Check size={13} aria-hidden="true" />
                              ) : authLoading || !session ? (
          <Card className="registration-card p-4 rounded-4 text-center">
            <p className="text-white-50 small mb-0">Loading your delegate dashboard...</p>
          </Card>
        ) : (
                                <Share2 size={13} aria-hidden="true" />
                              )}
                              <span>{copiedTarget === `link:${reg.pass_code}` ? 'Link Copied' : 'Share Link'}</span>
                            </Button>
                          </div>
                        </div>
                      );
                    })}

                    {joinedRegistrations.map((reg) => {
                      const members = Array.isArray(reg.members) ? reg.members : [];
                      const joinFee = Number(reg.member_fee_inr ?? 0);
                      const joinPayStatus = reg.member_payment_status || (joinFee === 0 ? 'VERIFIED' : 'PENDING_PAYMENT');
                      const canPayJoinFee =
                        joinFee > 0 &&
                        reg.member_id &&
                        (joinPayStatus === 'PENDING_PAYMENT' || joinPayStatus === 'REJECTED');
                      return (
                        <div key={`joined-${reg.id}`} className="p-3 p-sm-4 dashboard-reg-card">
                          <div className="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-2">
                            <div className="d-flex align-items-center flex-wrap gap-2">
                              <span className="badge bg-purple-glow">{reg.pass_code}</span>
                              <span className="text-white fw-bold">
                                {reg.primary_competition?.title || reg.primary_arena_id}
                              </span>
                              {reg.team_name && (
                                <Badge bg="dark" className="border border-secondary text-white-75">
                                  Team: {reg.team_name}
                                </Badge>
                              )}
                              <Badge bg="secondary">TEAM MEMBER</Badge>
                            </div>
                            <Badge
                              bg={STATUS_BADGE[joinPayStatus] || 'secondary'}
                              className={joinPayStatus === 'PENDING_PAYMENT' || joinPayStatus === 'PENDING_VERIFICATION' ? 'text-dark fw-semibold' : ''}
                            >
                              {joinPayStatus.replace(/_/g, ' ')}
                            </Badge>
                          </div>
                          <div className="row g-2 small text-white-50">
                            <div className="col-sm-3">Leader: <strong className="text-white">{reg.full_name}</strong></div>
                            <div className="col-sm-3">Team Slots: <strong className="text-white">{1 + members.length}/{reg.team_size}</strong></div>
                            <div className="col-sm-3">Stay: <strong className="text-white text-capitalize">{reg.accommodation_id}</strong></div>
                            <div className="col-sm-3">Join Fee: <strong className="text-purple">₹{joinFee}</strong></div>
                          </div>
                          {reg.member_utr_number && (
                            <div className="small text-white-50 border-top border-secondary pt-2 mt-2">
                              Your UTR: <code className="text-white">{reg.member_utr_number}</code> • {joinPayStatus.replace(/_/g, ' ')}
                              {reg.member_rejection_reason && (
                                <div className="text-danger mt-1">
                                  Rejection Reason: {reg.member_rejection_reason}
                                </div>
                              )}
                            </div>
                          )}
                          {canPayJoinFee && (
                            <div className="mt-3">
                              <Button
                                size="sm"
                                variant="purple"
                                disabled={!isRegistrationOpen()}
                                onClick={() => {
                                  setUtrError('');
                                  setUtrInput('');
                                  setActiveReg({
                                    id: reg.id,
                                    member_id: reg.member_id,
                                    pass_code: reg.pass_code,
                                    computed_total_inr: joinFee,
                                    is_member_payment: true,
                                  });
                                }}
                              >
                                {joinPayStatus === 'REJECTED' ? 'Retry Join UTR Submission' : 'Pay Join Fee / Submit UTR'}
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                </>
                )}
              </Card>
            </Col>
          </Row>
        )}
      </Container>
      </ThemedGravityStars>

      {/* Inline UTR Payment / Retry Modal */}
      <Modal show={!isProfileLocked && Boolean(activeReg)} onHide={() => setActiveReg(null)} centered className="technoriti-payment-modal">
        <Modal.Header closeButton closeVariant={isLight ? undefined : 'white'}>
          <Modal.Title className="text-white fs-5 fw-bold">
            Submit UPI UTR • {activeReg?.pass_code}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-4 text-white">
          {utrError && <div role="alert" className="alert alert-danger small">{utrError}</div>}
          {!upiConfig.configured && (
            <div role="alert" className="alert alert-warning text-dark small mb-3">
              Official institutional UPI VPA is not yet configured on the server. Do not transfer funds until the verified treasury VPA is published.
            </div>
          )}
          <div className="text-center mb-3">
            {qrDataUrl && (
              <div className="p-2 bg-white rounded-3 d-inline-block mb-2">
                <img src={qrDataUrl} alt="UPI Payment QR Code" width="170" height="170" />
              </div>
            )}
            <div className="small text-white-75">
              VPA:{' '}
              {upiConfig.configured ? (
                <code className="text-purple">{upiConfig.vpa}</code>
              ) : authLoading || !session ? (
          <Card className="registration-card p-4 rounded-4 text-center">
            <p className="text-white-50 small mb-0">Loading your delegate dashboard...</p>
          </Card>
        ) : (
                <strong className="text-warning">Pending Institutional Configuration</strong>
              )}{' '}
              • Payable: <strong>₹{activeReg?.computed_total_inr}</strong>
            </div>
          </div>
          <Form onSubmit={handleSubmitUtr}>
            <Form.Group controlId="dash-utr-number" className="mb-3">
              <Form.Label className="small text-white">12-Digit Numeric UTR *</Form.Label>
              <Form.Control
                className="dark-input"
                disabled={!upiConfig.configured}
                value={utrInput}
                onChange={(e) => setUtrInput(e.target.value.replace(/\D/g, '').slice(0, 12))}
                maxLength={12}
                pattern="\d{12}"
                required
                placeholder="e.g. 432109876543"
              />
            </Form.Group>
            <Button type="submit" variant="purple" className="w-100" disabled={submittingUtr || !upiConfig.configured}>
              {submittingUtr ? 'Submitting...' : 'Submit UTR for Verification'}
            </Button>
          </Form>
        </Modal.Body>
      </Modal>

      {/* Edit Registration Modal */}
      <Modal
        show={!isProfileLocked && Boolean(editingReg)}
        onHide={() => !savingEdit && setEditingReg(null)}
        centered
        size="lg"
        className="technoriti-payment-modal"
      >
        <Modal.Header closeButton closeVariant={isLight ? undefined : 'white'}>
          <Modal.Title className="text-white fs-5 fw-bold">
            Edit Registration · {editingReg?.pass_code}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-4 text-white">
          {editingReg && (
            <div className="order-summary-box p-3 rounded-3 mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
              <div className="small text-white-75">
                Invite teammates with code <code className="text-purple fw-bold">{editingReg.pass_code}</code>
              </div>
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <Button
                  type="button"
                  size="sm"
                  variant="outline-light"
                  className="rounded-pill px-3 d-inline-flex align-items-center gap-1"
                  onClick={() => handleCopyText(editingReg.pass_code, `modal-code:${editingReg.pass_code}`)}
                >
                  {copiedTarget === `modal-code:${editingReg.pass_code}` ? (
                    <Check size={13} aria-hidden="true" />
                  ) : authLoading || !session ? (
          <Card className="registration-card p-4 rounded-4 text-center">
            <p className="text-white-50 small mb-0">Loading your delegate dashboard...</p>
          </Card>
        ) : (
                    <Copy size={13} aria-hidden="true" />
                  )}
                  <span>{copiedTarget === `modal-code:${editingReg.pass_code}` ? 'Copied' : 'Copy Code'}</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline-light"
                  className="rounded-pill px-3 d-inline-flex align-items-center gap-1"
                  onClick={() => handleShareInvite(editingReg)}
                >
                  {copiedTarget === `link:${editingReg.pass_code}` ? (
                    <Check size={13} aria-hidden="true" />
                  ) : authLoading || !session ? (
          <Card className="registration-card p-4 rounded-4 text-center">
            <p className="text-white-50 small mb-0">Loading your delegate dashboard...</p>
          </Card>
        ) : (
                    <Share2 size={13} aria-hidden="true" />
                  )}
                  <span>{copiedTarget === `link:${editingReg.pass_code}` ? 'Link Copied' : 'Share Link'}</span>
                </Button>
              </div>
            </div>
          )}
          {editError && <div role="alert" className="alert alert-danger small mb-3">{editError}</div>}
          <Form onSubmit={handleSaveEdit}>
            <Row className="gy-3">
              <Col md={6}>
                <Form.Group controlId="edit-reg-name">
                  <Form.Label className="small text-white-75">Full Name *</Form.Label>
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
              <Col md={6}>
                <Form.Group controlId="edit-reg-roll">
                  <Form.Label className="small text-white-75">Registration Number *</Form.Label>
                  <Form.Control
                    required
                    minLength={2}
                    maxLength={40}
                    className="dark-input"
                    value={editForm.roll_number}
                    onChange={(e) => setEditForm((p) => ({ ...p, roll_number: e.target.value }))}
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group controlId="edit-reg-phone">
                  <Form.Label className="small text-white-75">Mobile Number (10 digits) *</Form.Label>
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
              <Col md={6}>
                <Form.Group controlId="edit-reg-branch">
                  <Form.Label className="small text-white-75">Branch &amp; Department *</Form.Label>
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
              <Col md={12}>
                <Form.Group controlId="edit-reg-college">
                  <Form.Label className="small text-white-75">College / University Name *</Form.Label>
                  <Form.Select
                    aria-label="College / University Name *"
                    className="dark-input"
                    required
                    value={isEditOtherCollege ? OTHER_COLLEGE : editForm.college}
                    onChange={(e) => {
                      const other = e.target.value === OTHER_COLLEGE;
                      setIsEditOtherCollege(other);
                      setEditForm((p) => ({ ...p, college: other ? '' : e.target.value }));
                    }}
                  >
                    <option value="" disabled>Select college</option>
                    {biharEngineeringColleges.map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                    <option value={OTHER_COLLEGE}>Other (enter manually)</option>
                  </Form.Select>
                  {isEditOtherCollege && (
                    <Form.Control
                      className="dark-input mt-2"
                      required
                      minLength={2}
                      maxLength={160}
                      placeholder="Enter college name"
                      value={editForm.college}
                      onChange={(e) => setEditForm((p) => ({ ...p, college: e.target.value }))}
                    />
                  )}
                </Form.Group>
              </Col>
              <Col md={12}>
                <Form.Group controlId="edit-reg-team-name">
                  <Form.Label className="small text-white-75">Team Name *</Form.Label>
                  <Form.Control
                    className="dark-input"
                    required
                    minLength={2}
                    maxLength={80}
                    placeholder="Enter a unique team name for your selected event(s)"
                    value={editForm.team_name}
                    onChange={(e) => setEditForm((p) => ({ ...p, team_name: e.target.value }))}
                  />
                  <div className="mt-1 small" aria-live="polite">
                    {editTeamNameCheck.status === 'checking' && (
                      <span className="text-white-50">Checking team name availability...</span>
                    )}
                    {editTeamNameCheck.status === 'available' && editForm.team_name.trim().length >= 2 && (
                      <span className="text-success fw-semibold">✓ Team name available for selected event(s).</span>
                    )}
                    {editTeamNameCheck.status === 'taken' && (
                      <span className="text-danger fw-semibold" role="alert">
                        ✕ Not Available — already taken in{' '}
                        {editTeamNameCheck.conflicts
                          .map((cid) => catalog.find((c) => c.id === cid)?.title || cid)
                          .join(', ') || 'your selected event'}.
                      </span>
                    )}
                  </div>
                </Form.Group>
              </Col>
              <Col md={8}>
                <Form.Group controlId="edit-reg-primary">
                  <Form.Label className="small text-white-75">Primary Competition *</Form.Label>
                  <Form.Select
                    className="dark-input"
                    value={editForm.primary_arena_id}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const nextComp = catalog.find((c) => c.id === nextId);
                      const range = parseTeamRange(nextComp);
                      setEditForm((p) => ({
                        ...p,
                        primary_arena_id: nextId,
                        team_size: Math.min(Math.max(Number(p.team_size) || range.min, range.min), range.max),
                        additional_arena_ids: p.additional_arena_ids.filter((id) => id !== nextId),
                      }));
                    }}
                  >
                    {groupCompetitionsByCategory(catalog).map((group) => (
                      <optgroup key={group.id} label={`${group.code} — ${group.label.toUpperCase()}`}>
                        {group.items.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title} ({c.team_size})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </Form.Select>
                </Form.Group>
              </Col>
              <Col md={4}>
                <Form.Group controlId="edit-reg-team-size">
                  <Form.Label className="small text-white-75">Team Size *</Form.Label>
                  <Form.Select
                    className="dark-input"
                    value={String(editForm.team_size)}
                    onChange={(e) => setEditForm((p) => ({ ...p, team_size: Number(e.target.value) }))}
                  >
                    {editTeamOptions.map((n) => (
                      <option key={n} value={String(n)}>
                        {n === 1 ? '1 (Solo)' : `${n} Members`}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>
              </Col>
              <Col md={12}>
                <Form.Label htmlFor="edit-reg-additional" className="small text-white-75">
                  Additional Competitions (Optional)
                </Form.Label>
                <div className="d-flex gap-2">
                  <Form.Select
                    id="edit-reg-additional"
                    className="dark-input"
                    value={editAdditionalSelection}
                    onChange={(e) => setEditAdditionalSelection(e.target.value)}
                  >
                    <option value="">Add another competition...</option>
                    {groupCompetitionsByCategory(
                      catalog.filter((c) => c.id !== editForm.primary_arena_id && !editForm.additional_arena_ids.includes(c.id))
                    ).map((group) => (
                      <optgroup key={group.id} label={`${group.code} — ${group.label.toUpperCase()}`}>
                        {group.items.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title} (+₹{pricingSettings.repeat_team_fee_inr})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </Form.Select>
                  <Button
                    type="button"
                    variant="purple"
                    disabled={!editAdditionalSelection}
                    className="d-inline-flex align-items-center gap-1 px-3 flex-shrink-0"
                    onClick={() => {
                      if (!editAdditionalSelection) return;
                      setEditForm((p) => ({
                        ...p,
                        additional_arena_ids: [...p.additional_arena_ids, editAdditionalSelection],
                      }));
                      setEditAdditionalSelection('');
                    }}
                  >
                    <Plus size={15} aria-hidden="true" />
                    <span>Add</span>
                  </Button>
                </div>
                {editForm.additional_arena_ids.length > 0 && (
                  <div className="mt-2 d-flex gap-2 flex-wrap">
                    {editForm.additional_arena_ids.map((aId) => {
                      const comp = catalog.find((c) => c.id === aId);
                      return (
                        <Badge key={aId} bg="secondary" className="px-3 py-2 d-inline-flex align-items-center gap-2 rounded-pill">
                          <span>{comp?.title || aId} (+₹{pricingSettings.repeat_team_fee_inr})</span>
                          <button
                            type="button"
                            aria-label={`Remove ${comp?.title || aId}`}
                            className="bg-transparent border-0 text-white p-0 lh-1 d-inline-flex align-items-center"
                            onClick={() =>
                              setEditForm((p) => ({
                                ...p,
                                additional_arena_ids: p.additional_arena_ids.filter((id) => id !== aId),
                              }))
                            }
                          >
                            <X size={13} aria-hidden="true" />
                          </button>
                        </Badge>
                      );
                    })}
                  </div>
                )}
              </Col>
              <Col md={12}>
                <Form.Group controlId="edit-reg-accom">
                  <Form.Label className="small text-white-75">Campus Stay &amp; Dining *</Form.Label>
                  <Form.Select
                    className="dark-input"
                    value={editForm.accommodation_id}
                    onChange={(e) => setEditForm((p) => ({ ...p, accommodation_id: e.target.value }))}
                  >
                    <option value="none">No Stay (₹{accomRates.none})</option>
                    <option value="lodging">Lodging Only (₹{accomRates.lodging} / member)</option>
                    <option value="mess">Mess Only (₹{accomRates.mess} / member)</option>
                    <option value="both">Stay + Mess Combo (₹{accomRates.both} / member)</option>
                  </Form.Select>
                </Form.Group>
              </Col>
            </Row>

            <div className="order-summary-box p-3 rounded-3 mt-4 mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
              <div className="small text-white-75">
                Updated Payable Total (recomputed server-side)
              </div>
              <div className="fs-5 fw-bold text-purple">₹{editPreviewTotal}</div>
            </div>

            <div className="d-flex justify-content-end gap-2">
              <Button
                type="button"
                variant="outline-light"
                className="rounded-pill px-3"
                disabled={savingEdit}
                onClick={() => setEditingReg(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="purple"
                className="rounded-pill px-4"
                disabled={savingEdit || editTeamNameCheck.status === 'taken' || editTeamNameCheck.status === 'checking'}
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </Form>
        </Modal.Body>
      </Modal>
    </div>
  );
};

export default Dashboard;
