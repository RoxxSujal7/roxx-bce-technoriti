import {
  sendTransactionalEmail,
  escapeHtml,
  type EmailOutcome,
} from "../_shared/email.ts";
import { createEdgeHandler } from "../_shared/edge.ts";
import {
  errorResponse,
  jsonResponse,
  logSecurityEvent,
} from "../_shared/http.ts";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DAILY_CAP = 50;
const MAX_DAILY_CAP = 100;
const DEFAULT_SEND_DELAY_MS = 550; // <= ~1.8 req/s to respect Resend 2 req/s limit

export interface ClosingReminderMember {
  full_name: string;
  payment_status: string;
  utr_number: string | null;
}

export interface ClosingReminderTeam {
  id: string;
  pass_code: string;
  team_name: string;
  team_size: number;
  status: string;
  created_at: string;
  leader_email: string;
  leader_name: string;
  members: ClosingReminderMember[];
}

export interface SendClosingRemindersDeps {
  getCronSecret(): string;
  now?(): number;
  getDailyCap?(): number;
  getSendDelayMs?(): number;
  sleep?(ms: number): Promise<void>;
  acquireRunLock?(): Promise<boolean>;
  releaseRunLock?(): Promise<void>;
  getPortalSettings(): Promise<{
    registration_open: boolean;
    registration_closes_at: string | null;
  } | null>;
  listTeamRegistrations(): Promise<{
    teams: ClosingReminderTeam[];
    error: string | null;
  }>;
  getSentTodayCount(sinceIso: string): Promise<{ count: number; error: string | null }>;
  getSentIdempotencyKeys(keys: string[]): Promise<{ sentKeys: Set<string>; error: string | null }>;
  sendEmail(opts: Parameters<typeof sendTransactionalEmail>[1]): Promise<EmailOutcome>;
}

async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const ba = new Uint8Array(ha);
  const bb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < ba.length; i++) {
    diff |= ba[i] ^ bb[i];
  }
  return diff === 0;
}

export function toIstDayNumber(utcMs: number): number {
  return Math.floor((utcMs + IST_OFFSET_MS) / DAY_MS);
}

export function resolveActiveMilestone(daysLeft: number): 7 | 3 | 1 | null {
  if (daysLeft < 0 || daysLeft > 7) return null;
  if (daysLeft >= 4) return 7;
  if (daysLeft >= 2) return 3;
  return 1;
}

export function formatClosingIst(isoOrMs: string | number): string {
  const date = typeof isoOrMs === "number" ? new Date(isoOrMs) : new Date(isoOrMs);
  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
  return `${formatted} IST`;
}

export function evaluateTeamCompleteness(team: ClosingReminderTeam): {
  incomplete: boolean;
  emptySeats: number;
  occupiedSlots: number;
  unpaidMembers: string[];
  leaderUnpaid: boolean;
} {
  const activeMembersCount = team.members.filter((m) => {
    const st = String(m.payment_status || "").toUpperCase();
    return (
      st === "VERIFIED" ||
      st === "PENDING_PAYMENT" ||
      (st === "PENDING_VERIFICATION" && String(m.utr_number ?? "").trim() !== "")
    );
  }).length;

  const occupiedSlots = 1 + activeMembersCount;
  const emptySeats = Math.max(0, team.team_size - occupiedSlots);
  const unpaidMembers = team.members
    .filter((m) => {
      const st = String(m.payment_status || "").toUpperCase();
      return st === "PENDING_PAYMENT" || st === "REJECTED";
    })
    .map((m) => String(m.full_name || "Member").trim() || "Member");
  const leaderStatus = String(team.status || "").toUpperCase();
  const leaderUnpaid = leaderStatus === "PENDING_PAYMENT" || leaderStatus === "REJECTED";

  return {
    incomplete: emptySeats > 0 || unpaidMembers.length > 0 || leaderUnpaid,
    emptySeats,
    occupiedSlots,
    unpaidMembers,
    leaderUnpaid,
  };
}

export function buildClosingReminderSubject(
  daysLeft: number,
  team: Pick<ClosingReminderTeam, "team_name" | "pass_code">,
): string {
  const label = team.team_name?.trim() || team.pass_code;
  if (daysLeft <= 0) {
    return `Registration closes in less than 1 day — ${label} (${team.pass_code})`;
  }
  const unit = daysLeft === 1 ? "day" : "days";
  return `Registration closes in ${daysLeft} ${unit} — ${label} (${team.pass_code})`;
}

export function buildClosingReminderHtml(params: {
  team: ClosingReminderTeam;
  daysLeft: number;
  closingIst: string;
  emptySeats: number;
  occupiedSlots: number;
  unpaidMembers: string[];
  leaderUnpaid: boolean;
}): string {
  const { team, daysLeft, closingIst, emptySeats, occupiedSlots, unpaidMembers, leaderUnpaid } = params;
  const reasons: string[] = [];

  if (emptySeats > 0) {
    reasons.push(
      `<li><strong>Empty seats:</strong> ${emptySeats} of ${team.team_size} team slots still open (${occupiedSlots}/${team.team_size} filled).</li>`,
    );
  }
  if (unpaidMembers.length > 0) {
    const names = unpaidMembers.slice(0, 6).map(escapeHtml).join(", ");
    reasons.push(
      `<li><strong>Unpaid members (${unpaidMembers.length}):</strong> ${names}${
        unpaidMembers.length > 6 ? ` and ${unpaidMembers.length - 6} more` : ""
      } still need to submit payment verification (or you can remove unpaid members from your Dashboard to free their seat).</li>`,
    );
  }
  if (leaderUnpaid) {
    reasons.push(
      `<li><strong>Leader payment pending:</strong> Your team leader registration fee is still unpaid (${escapeHtml(team.status.replace(/_/g, " "))}).</li>`,
    );
  }

  const timeLeftText =
    daysLeft <= 0
      ? "closes today (less than 1 day remaining)"
      : `closes in <strong>${daysLeft} ${daysLeft === 1 ? "day" : "days"}</strong>`;

  return [
    `<p>Hello ${escapeHtml(team.leader_name || "Team Leader")},</p>`,
    `<p>Your team <strong>${escapeHtml(team.team_name || team.pass_code)}</strong> (Pass Code: <strong>${escapeHtml(team.pass_code)}</strong>) is currently incomplete, and TECHNORITI '27 registration ${timeLeftText}.</p>`,
    `<ul>${reasons.join("")}</ul>`,
    `<p><strong>Important deadline:</strong> Team joining and payment submissions will stop automatically on <strong>${escapeHtml(closingIst)}</strong>. Please complete payment or remove unpaid seats from your Dashboard before registration closes.</p>`,
  ].join("");
}

function defaultSleep(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

export function makeSendClosingRemindersHandler(
  deps: SendClosingRemindersDeps,
  allowedOrigins?: string[],
) {
  return createEdgeHandler(["POST"], async (req, corsHeaders) => {
    const expectedSecret = (deps.getCronSecret() ?? "").trim();
    if (!expectedSecret) {
      logSecurityEvent("closing_reminders_unconfigured", { reason: "missing_cron_secret" });
      return errorResponse(503, "UNCONFIGURED", "Reminder cron secret is not configured.", corsHeaders);
    }

    const authHeader = (req.headers.get("authorization") ?? "").trim();
    const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const cronHeader = (req.headers.get("x-cron-secret") ?? "").trim();
    const suppliedSecret = bearerToken || cronHeader;

    if (!suppliedSecret || !(await constantTimeEqual(suppliedSecret, expectedSecret))) {
      logSecurityEvent("closing_reminders_auth_denied");
      return errorResponse(401, "UNAUTHORIZED", "Invalid reminder cron authorization.", corsHeaders);
    }

    let body: Record<string, unknown> = {};
    let rawText = "";
    try {
      rawText = await req.text();
    } catch {
      return errorResponse(400, "INVALID_BODY", "Could not read request body.", corsHeaders);
    }
    if (rawText.trim().length > 0) {
      if (rawText.length > 32_768) {
        return errorResponse(413, "PAYLOAD_TOO_LARGE", "Request payload too large.", corsHeaders);
      }
      try {
        const parsed = JSON.parse(rawText);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return errorResponse(400, "INVALID_JSON", "JSON object payload required.", corsHeaders);
        }
        body = parsed as Record<string, unknown>;
      } catch {
        return errorResponse(400, "INVALID_JSON", "Malformed JSON request body.", corsHeaders);
      }
    }

    const dryRun = body.dry_run === true || body.dryRun === true;
    const rawEnvCap = deps.getDailyCap ? deps.getDailyCap() : DEFAULT_DAILY_CAP;
    const requestedCap =
      typeof body.daily_cap === "number" && Number.isInteger(body.daily_cap)
        ? body.daily_cap
        : typeof body.dailyCap === "number" && Number.isInteger(body.dailyCap)
          ? body.dailyCap
          : rawEnvCap;
    const dailyCap = Math.min(MAX_DAILY_CAP, Math.max(1, Number(requestedCap) || DEFAULT_DAILY_CAP));

    const settings = await deps.getPortalSettings();
    if (!settings) {
      return errorResponse(500, "SETTINGS_FETCH_FAILED", "Unable to load registration settings.", corsHeaders);
    }

    const nowMs = deps.now ? deps.now() : Date.now();
    const closesAtRaw = settings.registration_closes_at;
    if (!settings.registration_open) {
      logSecurityEvent("closing_reminders_skipped", { reason: "registration_closed_toggle" });
      return jsonResponse({ ok: true, skippedReason: "registration_closed", dryRun, sent: 0, failed: 0, left: 0 }, 200, corsHeaders);
    }
    if (!closesAtRaw) {
      logSecurityEvent("closing_reminders_skipped", { reason: "closing_date_not_set" });
      return jsonResponse({ ok: true, skippedReason: "closing_date_not_set", dryRun, sent: 0, failed: 0, left: 0 }, 200, corsHeaders);
    }

    const closesAtMs = Date.parse(closesAtRaw);
    if (Number.isNaN(closesAtMs) || closesAtMs <= nowMs) {
      logSecurityEvent("closing_reminders_skipped", { reason: "closing_deadline_passed" });
      return jsonResponse({ ok: true, skippedReason: "registration_closed", dryRun, sent: 0, failed: 0, left: 0 }, 200, corsHeaders);
    }

    const daysLeft = Math.max(0, toIstDayNumber(closesAtMs) - toIstDayNumber(nowMs));
    const milestone = resolveActiveMilestone(daysLeft);
    const closingDateKey = new Date(closesAtMs + IST_OFFSET_MS).toISOString().slice(0, 10);
    const closingIst = formatClosingIst(closesAtMs);

    const teamsRes = await deps.listTeamRegistrations();
    if (teamsRes.error) {
      return errorResponse(500, "TEAMS_FETCH_FAILED", "Unable to inspect team registrations.", corsHeaders);
    }

    const activeIncompleteAll = teamsRes.teams
      .filter((t) => t.team_size > 1 && !["REFUND_REVIEW", "REFUNDED"].includes(String(t.status || "").toUpperCase()))
      .map((team) => ({
        team,
        completeness: evaluateTeamCompleteness(team),
      }))
      .filter((entry) => entry.completeness.incomplete);

    const incompleteCandidates = activeIncompleteAll.filter((entry) =>
      String(entry.team.leader_email || "").includes("@")
    );
    const skippedMissingEmailCount = activeIncompleteAll.length - incompleteCandidates.length;
    if (skippedMissingEmailCount > 0) {
      logSecurityEvent("closing_reminders_missing_leader_email", {
        skippedMissingEmailCount,
      });
    }

    const totalIncompleteTeams = incompleteCandidates.length;

    if (!milestone) {
      logSecurityEvent("closing_reminders_skipped", {
        reason: "outside_reminder_window",
        daysLeft,
        totalIncompleteTeams,
      });
      return jsonResponse(
        {
          ok: true,
          skippedReason: "outside_reminder_window",
          dryRun,
          daysLeft,
          closingIst,
          totalIncompleteTeams,
          skippedMissingEmailCount,
          sent: 0,
          failed: 0,
          left: 0,
        },
        200,
        corsHeaders,
      );
    }

    const startOfTodayUtc = new Date(nowMs);
    startOfTodayUtc.setUTCHours(0, 0, 0, 0);

    const [todayRes, candidateKeys] = [
      await deps.getSentTodayCount(startOfTodayUtc.toISOString()),
      incompleteCandidates.map((entry) => `closing_reminder:${entry.team.id}:${closingDateKey}:m${milestone}`),
    ];
    if (todayRes.error) {
      return errorResponse(500, "BUDGET_CHECK_FAILED", "Unable to check daily reminder count.", corsHeaders);
    }

    const sentKeysRes = await deps.getSentIdempotencyKeys(candidateKeys);
    if (sentKeysRes.error) {
      return errorResponse(500, "LEDGER_CHECK_FAILED", "Unable to check sent reminder ledger.", corsHeaders);
    }

    const dueItems = incompleteCandidates
      .map((entry, idx) => ({
        ...entry,
        idempotencyKey: candidateKeys[idx],
      }))
      .filter((entry) => !sentKeysRes.sentKeys.has(entry.idempotencyKey))
      .sort((a, b) => a.team.created_at.localeCompare(b.team.created_at) || a.team.id.localeCompare(b.team.id));

    const alreadySentForMilestone = totalIncompleteTeams - dueItems.length;
    const sentTodayCount = todayRes.count;
    const remainingDailyBudget = Math.max(0, dailyCap - sentTodayCount);
    const totalCapacityBeforeClose = remainingDailyBudget + Math.max(0, daysLeft) * dailyCap;
    const unreachedBeforeCloseCount = Math.max(0, dueItems.length - totalCapacityBeforeClose);

    logSecurityEvent("closing_reminders_preflight", {
      dryRun,
      milestone,
      daysLeft,
      totalIncompleteTeams,
      alreadySentForMilestone,
      dueCount: dueItems.length,
      dailyCap,
      sentTodayCount,
      remainingDailyBudget,
      unreachedBeforeCloseCount,
    });

    const batch = dueItems.slice(0, remainingDailyBudget);
    const queuedForNextRun = Math.max(0, dueItems.length - batch.length);

    if (dryRun) {
      return jsonResponse(
        {
          ok: true,
          dryRun: true,
          milestone,
          daysLeft,
          closingIst,
          dailyCap,
          sentTodayCount,
          remainingDailyBudget,
          totalIncompleteTeams,
          alreadySentForMilestone,
          dueCount: dueItems.length,
          wouldSend: batch.length,
          queuedForNextRun,
          unreachedBeforeCloseCount,
          skippedMissingEmailCount,
          sent: 0,
          failed: 0,
          left: dueItems.length,
          sample: batch.slice(0, 10).map((item) => ({
            pass_code: item.team.pass_code,
            subject: buildClosingReminderSubject(daysLeft, item.team),
            emptySeats: item.completeness.emptySeats,
            unpaidMembersCount: item.completeness.unpaidMembers.length,
            leaderUnpaid: item.completeness.leaderUnpaid,
            idempotencyKey: item.idempotencyKey,
          })),
        },
        200,
        corsHeaders,
      );
    }

    if (batch.length > 0 && deps.acquireRunLock) {
      const locked = await deps.acquireRunLock();
      if (!locked) {
        logSecurityEvent("closing_reminders_concurrent_run_blocked");
        return errorResponse(409, "RUN_IN_PROGRESS", "A closing reminder run is already in progress.", corsHeaders);
      }
    }

    const sendDelayMs = deps.getSendDelayMs ? deps.getSendDelayMs() : DEFAULT_SEND_DELAY_MS;
    const sleep = deps.sleep ?? defaultSleep;

    let sent = 0;
    let duplicateSkipped = 0;
    let failed = 0;
    let stoppedReason: string | null = null;

    try {
      for (let i = 0; i < batch.length; i++) {
        if (i > 0 && sendDelayMs > 0) {
          await sleep(sendDelayMs);
        }

        const item = batch[i];
        const subject = buildClosingReminderSubject(daysLeft, item.team);
        const html = buildClosingReminderHtml({
          team: item.team,
          daysLeft,
          closingIst,
          emptySeats: item.completeness.emptySeats,
          occupiedSlots: item.completeness.occupiedSlots,
          unpaidMembers: item.completeness.unpaidMembers,
          leaderUnpaid: item.completeness.leaderUnpaid,
        });

        const outcome = await deps.sendEmail({
          registrationId: item.team.id,
          eventType: "CLOSING_REMINDER",
          recipientEmail: item.team.leader_email,
          subject,
          html,
          idempotencyKey: item.idempotencyKey,
        });

        if (outcome.status === "SENT") {
          sent += 1;
        } else if (outcome.status === "DUPLICATE_SKIPPED") {
          duplicateSkipped += 1;
        } else if (outcome.status === "SKIPPED_UNCONFIGURED") {
          failed += 1;
          stoppedReason = "email_unconfigured";
          break;
        } else {
          failed += 1;
          if (outcome.rateLimited) {
            stoppedReason = "resend_rate_or_daily_limit";
            break;
          }
          if (outcome.fatalProviderError) {
            stoppedReason = "resend_auth_or_domain_error";
            break;
          }
        }
      }
    } finally {
      if (batch.length > 0 && deps.releaseRunLock) {
        await deps.releaseRunLock().catch(() => {});
      }
    }

    const left = Math.max(0, dueItems.length - sent - duplicateSkipped);

    logSecurityEvent("closing_reminders_summary", {
      milestone,
      daysLeft,
      totalIncompleteTeams,
      dueCount: dueItems.length,
      sent,
      duplicateSkipped,
      failed,
      left,
      queuedForNextRun,
      unreachedBeforeCloseCount,
      stoppedReason,
    });

    return jsonResponse(
      {
        ok: true,
        dryRun: false,
        milestone,
        daysLeft,
        closingIst,
        dailyCap,
        sentTodayCount,
        remainingDailyBudget,
        totalIncompleteTeams,
        alreadySentForMilestone,
        dueCount: dueItems.length,
        sent,
        duplicateSkipped,
        failed,
        left,
        queuedForNextRun,
        unreachedBeforeCloseCount,
        skippedMissingEmailCount,
        stoppedReason,
      },
      200,
      corsHeaders,
    );
  }, allowedOrigins);
}
