import React from 'react';
import { Badge } from 'react-bootstrap';
import { Calendar, CheckCircle2, CreditCard, MapPin, ShieldCheck, Trash2, User, Users } from 'lucide-react';
import { clampStayDays, formatStayWithDays } from '../lib/competitionSelection';
import { formatAccommodationChoiceLabel, getAccommodationStatusMeta } from '../lib/accommodation';

const STAY_LABELS = {
  none: 'No Stay',
  lodging: 'Lodging Only',
  mess: 'Mess Only',
  both: 'Stay + Mess',
};

export function formatStayLabel(accommodationId) {
  if (!accommodationId) return 'No Stay';
  return STAY_LABELS[String(accommodationId).toLowerCase()] || String(accommodationId);
}

export function formatDateTime(value) {
  if (!value) return '';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Normalizes owned or joined registration data into a unified structure for
 * both the inline details panel and the printable Official Entry Pass.
 */
export function buildPassDisplayData({
  reg,
  isJoined = false,
  currentProfile = null,
  userEmail = '',
  latestPay = null,
}) {
  if (!reg) return null;

  const members = Array.isArray(reg.members) ? reg.members : [];
  const rawArenas = Array.isArray(reg.arenas) ? reg.arenas : [];
  const primaryArenaRow = rawArenas.find((a) => a.is_primary) || null;
  const extraArenas = rawArenas.filter((a) => !a.is_primary);

  const primaryTitle =
    reg.primary_competition?.title ||
    primaryArenaRow?.competition?.title ||
    reg.primary_arena_id ||
    'Competition Arena';

  const primaryEntry = {
    id: reg.primary_arena_id || primaryArenaRow?.competition_id || 'primary',
    title: primaryTitle,
    isPrimary: true,
    teamName: reg.team_name || '',
    teamSize: Number(reg.team_size || primaryArenaRow?.team_size || 1),
    feeInr:
      reg.primary_fee_snapshot_inr ??
      primaryArenaRow?.fee_snapshot_inr ??
      reg.primary_competition?.fee_inr ??
      null,
    venue: reg.primary_competition?.venue || '',
    eventDate: reg.primary_competition?.event_date || '',
    eventTime: reg.primary_competition?.event_time || '',
  };

  const additionalEntries = extraArenas.map((a) => ({
    id: a.competition_id,
    title: a.competition?.title || a.competition_id,
    isPrimary: false,
    teamName: a.team_name || reg.team_name || '',
    teamSize: Number(a.team_size || 1),
    feeInr: a.fee_snapshot_inr ?? a.competition?.fee_inr ?? null,
    venue: a.competition?.venue || '',
    eventDate: a.competition?.event_date || '',
    eventTime: a.competition?.event_time || '',
  }));

  const arenas = [primaryEntry, ...additionalEntries];

  const delegate = isJoined
    ? {
        fullName: currentProfile?.full_name || '',
        rollNumber: currentProfile?.roll_number || '',
        phone: currentProfile?.phone || '',
        college: currentProfile?.college || '',
        branch: currentProfile?.branch || '',
        yearOfStudy: currentProfile?.year_of_study || '',
        email: currentProfile?.email || userEmail || '',
      }
    : {
        fullName: reg.full_name || currentProfile?.full_name || '',
        rollNumber: reg.roll_number || currentProfile?.roll_number || '',
        phone: reg.phone || currentProfile?.phone || '',
        college: reg.college || currentProfile?.college || '',
        branch: reg.branch || currentProfile?.branch || '',
        yearOfStudy: reg.year_of_study || currentProfile?.year_of_study || '',
        email: currentProfile?.email || userEmail || '',
      };

  const status = isJoined
    ? reg.member_payment_status || (Number(reg.member_fee_inr ?? 0) === 0 ? 'VERIFIED' : 'PENDING_PAYMENT')
    : reg.status || 'UNKNOWN';

  const utrNumber = isJoined ? reg.member_utr_number || '' : latestPay?.utr_number || '';
  const verifiedAt = isJoined ? reg.member_verified_at || '' : latestPay?.verified_at || '';
  const submittedAt = isJoined
    ? reg.member_submitted_at || reg.joined_at || ''
    : latestPay?.submitted_at || reg.created_at || '';

  const joinFee = Number(reg.member_fee_inr ?? 0);
  const totalFeeInr = isJoined ? joinFee : Number(reg.computed_total_inr ?? 0);
  const primaryFeeInr = reg.primary_fee_snapshot_inr != null ? Number(reg.primary_fee_snapshot_inr) : null;
  const additionalFeeInr = reg.additional_fee_snapshot_inr != null ? Number(reg.additional_fee_snapshot_inr) : null;
  const teamEntryFeeInr = reg.team_entry_fee_snapshot_inr != null ? Number(reg.team_entry_fee_snapshot_inr) : null;
  const memberEventFeeInr =
    reg.member_event_fee_inr != null
      ? Number(reg.member_event_fee_inr)
      : reg.member_event_fee_snapshot_inr != null
        ? Number(reg.member_event_fee_snapshot_inr)
        : null;
  const memberStayFeeRaw =
    reg.member_accommodation_fee_inr != null
      ? Number(reg.member_accommodation_fee_inr)
      : reg.member_accommodation_fee_snapshot_inr != null
        ? Number(reg.member_accommodation_fee_snapshot_inr)
        : null;
  const stayId = isJoined
    ? (reg.member_accommodation_id || 'none')
    : (reg.accommodation_id || 'none');
  const stayDays = stayId === 'none'
    ? 1
    : clampStayDays(isJoined ? reg.member_accommodation_days : reg.accommodation_days);
  const stayPlanName = isJoined
    ? (reg.member_accommodation_plan?.name || (stayId === reg.accommodation_id ? reg.accommodation_plan?.name : null))
    : reg.accommodation_plan?.name;
  const stayFeeInr = isJoined
    ? (memberStayFeeRaw !== null ? memberStayFeeRaw : (stayId === 'none' ? 0 : null))
    : (reg.accommodation_fee_snapshot_inr != null ? Number(reg.accommodation_fee_snapshot_inr) : null);
  const passEntryFeeInr = isJoined
    ? (memberEventFeeInr !== null
        ? memberEventFeeInr
        : (stayFeeInr !== null ? Math.max(0, totalFeeInr - stayFeeInr) : null))
    : (teamEntryFeeInr !== null && teamEntryFeeInr > 0
        ? teamEntryFeeInr + (additionalFeeInr ?? 0)
        : primaryFeeInr !== null || additionalFeeInr !== null
          ? (primaryFeeInr ?? 0) + (additionalFeeInr ?? 0)
          : null);

  const roleLabel = isJoined
    ? 'Team Member'
    : Number(reg.team_size || 1) > 1
      ? 'Team Leader'
      : 'Solo Entry';

  const hasLeaderFlags = typeof reg.leader_wants_mess === 'boolean' || typeof reg.leader_wants_stay === 'boolean';
  const accommodationPaymentMode = reg.accommodation_payment_mode || 'team';
  const leaderStayDays = clampStayDays(reg.accommodation_days);
  const leaderBaseAccomLabel = hasLeaderFlags
    ? formatAccommodationChoiceLabel(reg.leader_wants_mess, reg.leader_wants_stay, reg.accommodation_id)
    : reg.accommodation_plan?.name || formatStayLabel(reg.accommodation_id);
  const leaderHasStay = hasLeaderFlags
    ? Boolean(reg.leader_wants_mess || reg.leader_wants_stay)
    : Boolean(reg.accommodation_id && reg.accommodation_id !== 'none');
  const leaderAccomLabel = leaderHasStay
    ? `${leaderBaseAccomLabel} · ${leaderStayDays} ${leaderStayDays === 1 ? 'Day' : 'Days'}`
    : leaderBaseAccomLabel;
  const leaderAccomFeeInr = reg.leader_accommodation_fee_inr != null ? Number(reg.leader_accommodation_fee_inr) : null;
  const leaderAccomStatus = reg.leader_accommodation_payment_status || 'not_required';
  const leaderStatus = reg.status || 'UNKNOWN';

  return {
    id: reg.id,
    passCode: reg.pass_code || '',
    isJoined,
    roleLabel,
    status,
    teamName: reg.team_name || '',
    teamLeaderName: reg.full_name || '',
    teamSize: Number(reg.team_size || 1),
    stayId,
    stayDays,
    stayLabel: formatStayWithDays(stayId, stayDays, stayPlanName || formatStayLabel(stayId)),
    accommodationPaymentMode,
    leaderAccomLabel,
    leaderAccomFeeInr,
    leaderAccomStatus,
    leaderStatus,
    delegate,
    arenas,
    members,
    utrNumber,
    verifiedAt,
    submittedAt,
    createdAt: reg.created_at || '',
    joinedAt: reg.joined_at || '',
    totalFeeInr,
    primaryFeeInr,
    additionalFeeInr,
    teamEntryFeeInr,
    passEntryFeeInr,
    stayFeeInr,
  };
}

/**
 * Renders the filled registration, arena, stay, fee, payment verification,
 * and roster details directly inside the Dashboard pass card.
 */
const RegistrationDetailsPanel = ({ details, onRemoveMember = null, removingMemberId = '', registrationOpen = true }) => {
  if (!details) return null;

  const {
    isJoined,
    status,
    delegate,
    arenas,
    members,
    teamLeaderName,
    teamSize,
    stayLabel,
    totalFeeInr,
    primaryFeeInr,
    additionalFeeInr,
    passEntryFeeInr,
    teamEntryFeeInr,
    stayFeeInr,
    utrNumber,
    verifiedAt,
    submittedAt,
    createdAt,
    joinedAt,
  } = details;

  const delegateFields = [
    { label: isJoined ? 'Participant Name' : 'Leader / Delegate', value: delegate.fullName },
    { label: 'Roll No. / College ID', value: delegate.rollNumber },
    { label: 'College / Institute', value: delegate.college },
    { label: 'Branch / Dept', value: delegate.branch },
    { label: 'Year of Study', value: delegate.yearOfStudy },
    { label: 'Phone', value: delegate.phone },
    { label: 'Email', value: delegate.email },
  ].filter((f) => Boolean(f.value));

  const registeredDateStr = formatDateTime(isJoined ? joinedAt || createdAt : createdAt);
  const verifiedDateStr = formatDateTime(verifiedAt);
  const submittedDateStr = formatDateTime(submittedAt);

  const hasFeeBreakdown = passEntryFeeInr !== null || stayFeeInr !== null;

  return (
    <div className="dash-filled-details mt-3">
      <div className="dash-details-header">
        <span className="dash-details-title">
          <ShieldCheck size={14} className="text-purple flex-shrink-0" aria-hidden="true" />
          <span>{status === 'VERIFIED' ? 'Verified Pass & Filled Details' : 'Submitted Registration Details'}</span>
        </span>
        {registeredDateStr && (
          <span className="dash-details-timestamp">
            <Calendar size={12} aria-hidden="true" />
            <span>{isJoined ? `Joined ${registeredDateStr}` : `Submitted ${registeredDateStr}`}</span>
          </span>
        )}
      </div>

      {/* Delegate / Participant Profile Info */}
      {delegateFields.length > 0 && (
        <div className="dash-details-section">
          <div className="dash-details-section-label">
            <User size={12} aria-hidden="true" />
            <span>{isJoined ? 'Your Delegate Profile' : 'Filled Participant Details'}</span>
          </div>
          <div className="dash-details-grid">
            {delegateFields.map((field) => (
              <div key={field.label} className="dash-detail-item">
                <span className="dash-detail-label">{field.label}</span>
                <span className="dash-detail-value">{field.value}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Competitions & Schedule Breakdown */}
      {arenas.length > 0 && (
        <div className="dash-details-section">
          <div className="dash-details-section-label">
            <MapPin size={12} aria-hidden="true" />
            <span>Registered Competitions ({arenas.length})</span>
          </div>
          <div className="dash-arena-detail-list">
            {arenas.map((arena) => {
              const scheduleParts = [arena.venue, arena.eventDate, arena.eventTime].filter(Boolean);
              return (
                <div key={arena.id} className="dash-arena-detail-row">
                  <div className="min-w-0">
                    <div className="d-flex align-items-center flex-wrap gap-2">
                      <span className="dash-arena-name">{arena.title}</span>
                      <span className="dash-arena-tag">
                        {arena.isPrimary ? 'Primary' : 'Additional'}
                      </span>
                      <span className="dash-arena-tag">
                        {arena.teamSize > 1 ? `Team (${arena.teamSize})` : 'Solo'}
                      </span>
                      {arena.teamName && (
                        <span className="dash-arena-tag font-monospace">
                          {arena.teamName}
                        </span>
                      )}
                    </div>
                    {scheduleParts.length > 0 && (
                      <div className="dash-arena-schedule mt-1">
                        {scheduleParts.join(' • ')}
                      </div>
                    )}
                  </div>
                  {arena.feeInr != null && (
                    <span className="dash-arena-fee flex-shrink-0">
                      {Number(arena.feeInr) > 0 ? `₹${arena.feeInr}` : 'Included'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Fee, Stay & Verification Summary */}
      <div className="dash-details-section">
        <div className="dash-details-section-label">
          <CreditCard size={12} aria-hidden="true" />
          <span>{status === 'VERIFIED' ? 'Verification & Fee Summary' : 'Fee & Stay Summary'}</span>
        </div>
        <div className="dash-details-grid">
          <div className="dash-detail-item">
            <span className="dash-detail-label">{isJoined ? 'Your Campus Stay' : 'Your Stay Plan'}</span>
            <span className="dash-detail-value">
              {stayLabel}
              {stayFeeInr != null && stayFeeInr > 0 ? ` (₹${stayFeeInr})` : ''}
            </span>
          </div>

          {hasFeeBreakdown && passEntryFeeInr !== null && (
            <div className="dash-detail-item">
              <span className="dash-detail-label">{isJoined ? 'Event Join Fee' : 'Pass / Entry Fee'}</span>
              <span className="dash-detail-value">
                ₹{passEntryFeeInr}
                {!isJoined && additionalFeeInr
                  ? ` (${teamEntryFeeInr > 0 ? 'Pass' : 'Primary'} ₹${teamEntryFeeInr > 0 ? teamEntryFeeInr : (primaryFeeInr ?? 0)} + Extra ₹${additionalFeeInr})`
                  : ''}
              </span>
            </div>
          )}

          <div className="dash-detail-item">
            <span className="dash-detail-label">{isJoined ? 'Your Total Bill' : 'Your Total Fee'}</span>
            <span className="dash-detail-value text-purple">₹{totalFeeInr}</span>
          </div>

          {utrNumber && (
            <div className="dash-detail-item">
              <span className="dash-detail-label">UTR Reference</span>
              <span className="dash-detail-value font-monospace">{utrNumber}</span>
            </div>
          )}

          {verifiedDateStr && (
            <div className="dash-detail-item">
              <span className="dash-detail-label">Verified On</span>
              <span className="dash-detail-value text-success d-inline-flex align-items-center gap-1">
                <CheckCircle2 size={13} aria-hidden="true" />
                <span>{verifiedDateStr}</span>
              </span>
            </div>
          )}

          {!verifiedDateStr && submittedDateStr && utrNumber && (
            <div className="dash-detail-item">
              <span className="dash-detail-label">UTR Submitted On</span>
              <span className="dash-detail-value">{submittedDateStr}</span>
            </div>
          )}
        </div>
      </div>

      {/* Team Roster (for team registrations) */}
      {(teamSize > 1 || members.length > 0) && (() => {
        const verifiedMembers = members.filter((m) => String(m?.payment_status || '').toUpperCase() === 'VERIFIED');
        const unverifiedMembers = members.filter((m) => String(m?.payment_status || '').toUpperCase() !== 'VERIFIED');
        const leaderConfirmed = String(details.leaderStatus || '').toUpperCase() === 'VERIFIED';
        const confirmedCount = (leaderConfirmed ? 1 : 0) + verifiedMembers.length;

        const renderMemberRow = (m, idx, isVerifiedMember) => {
          const memberPayStatus = String(m.payment_status || '').toUpperCase();
          const isMemberLocked = ['VERIFIED', 'PENDING_VERIFICATION', 'REFUND_REVIEW', 'REFUNDED'].includes(memberPayStatus);
          const isAccomVerified = m.accommodation_payment_status === 'verified';
          const isAccomLocked = ['submitted', 'verified'].includes(String(m.accommodation_payment_status || ''));
          const canRemove = Boolean(registrationOpen && !isJoined && onRemoveMember && m.id && !isMemberLocked && !isAccomLocked);
          const isRemoving = Boolean(removingMemberId && removingMemberId === m.id);
          const memberAccomLabel = formatAccommodationChoiceLabel(m.wants_mess, m.wants_stay, m.accommodation_id || 'none');
          const memberAccomFee = Number(m.accommodation_fee_inr ?? 0);
          const memberAccomMeta = getAccommodationStatusMeta(m.accommodation_payment_status);
          return (
            <div key={m.id || idx} className="dash-roster-row flex-column flex-sm-row align-items-start align-items-sm-center gap-2">
              <div className="d-flex align-items-center flex-wrap gap-2 min-w-0">
                <span className="dash-roster-name">{m.full_name || 'Member'}</span>
                {m.roll_number && (
                  <span className="dash-roster-meta font-monospace">{m.roll_number}</span>
                )}
                {(m.accommodation_id && m.accommodation_id !== 'none') ? (
                  <span className="dash-roster-meta">
                    • {formatStayWithDays(m.accommodation_id, m.accommodation_days)}
                    {memberAccomFee > 0 ? ` (₹${memberAccomFee})` : ''}
                  </span>
                ) : (
                  <span className="dash-roster-meta">
                    {memberAccomLabel}
                    {memberAccomFee > 0 ? ` (₹${memberAccomFee})` : ''}
                  </span>
                )}
              </div>
              <div className="d-flex align-items-center flex-wrap gap-2 flex-shrink-0">
                {memberAccomFee > 0 && m.accommodation_payment_status && m.accommodation_payment_status !== 'not_required' && (
                  <Badge bg={isAccomVerified ? 'success' : m.accommodation_payment_status === 'rejected' ? 'danger' : 'secondary'} className="dash-roster-badge">
                    Stay: {memberAccomMeta.label}
                  </Badge>
                )}
                <Badge
                  bg={isVerifiedMember ? 'success' : m.payment_status === 'REJECTED' ? 'danger' : 'secondary'}
                  className="dash-roster-badge"
                >
                  {(m.payment_status || 'PENDING_PAYMENT').replace(/_/g, ' ')}
                </Badge>
                {canRemove && (
                  <button
                    type="button"
                    className="dash-remove-member-btn"
                    aria-label={`Remove ${m.full_name || 'member'}`}
                    title="Remove unverified request from team"
                    disabled={isRemoving}
                    onClick={() => onRemoveMember(m)}
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    <span>{isRemoving ? 'Removing...' : 'Remove'}</span>
                  </button>
                )}
              </div>
            </div>
          );
        };

        return (
          <div className="dash-details-section">
            <div className="dash-details-section-label">
              <Users size={12} aria-hidden="true" />
              <span>Confirmed Team Roster ({confirmedCount} / {teamSize})</span>
            </div>
            <div className="dash-roster-list">
              <div className="dash-roster-row is-leader flex-column flex-sm-row align-items-start align-items-sm-center gap-2">
                <div className="d-flex align-items-center flex-wrap gap-2 min-w-0">
                  <span className="dash-roster-name">{teamLeaderName || delegate.fullName || 'Team Leader'}</span>
                  {!isJoined && delegate.rollNumber && (
                    <span className="dash-roster-meta font-monospace">{delegate.rollNumber}</span>
                  )}
                  <span className="dash-roster-meta">
                    {details.leaderAccomLabel || stayLabel}
                    {details.leaderAccomFeeInr > 0 ? ` (₹${details.leaderAccomFeeInr})` : ''}
                  </span>
                </div>
                <div className="d-flex align-items-center gap-2 flex-shrink-0">
                  {details.accommodationPaymentMode === 'individual' && details.leaderAccomFeeInr > 0 && (
                    <Badge bg={details.leaderAccomStatus === 'verified' ? 'success' : details.leaderAccomStatus === 'rejected' ? 'danger' : 'secondary'} className="dash-roster-badge">
                      Stay: {getAccommodationStatusMeta(details.leaderAccomStatus).label}
                    </Badge>
                  )}
                  <Badge bg={leaderConfirmed ? 'secondary' : 'warning'} text={leaderConfirmed ? undefined : 'dark'} className="dash-roster-badge">
                    {leaderConfirmed ? 'Leader' : 'Leader (Unverified)'}
                  </Badge>
                </div>
              </div>
              {verifiedMembers.map((m, idx) => renderMemberRow(m, idx, true))}
            </div>

            {!isJoined && unverifiedMembers.length > 0 && (
              <div className="mt-3">
                <div className="dash-details-section-label">
                  <Users size={12} aria-hidden="true" />
                  <span>Unverified Join Requests — Not Part of Team Until Verified ({unverifiedMembers.length})</span>
                </div>
                <div className="dash-roster-list">
                  {unverifiedMembers.map((m, idx) => renderMemberRow(m, idx, false))}
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
};

export default RegistrationDetailsPanel;
