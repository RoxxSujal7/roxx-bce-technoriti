import { assertEquals, assertMatch, assertThrows } from "jsr:@std/assert@1";
import { errorResponse } from "../functions/_shared/http.ts";
import { createSupabaseAuthLookup, type AuthenticatedActor, type AuthLookup } from "../functions/_shared/auth.ts";
import { mintDeviceToken, resolveDeviceTokenSecret, verifyDeviceRequest } from "../functions/_shared/device.ts";
import { requirePrivilegedMfa } from "../functions/_shared/auth.ts";
import { verifyTurnstileToken } from "../functions/_shared/turnstile.ts";
import { cleanUtr12 } from "../functions/_shared/validation.ts";
import type { RateLimiter } from "../functions/_shared/rateLimit.ts";
import { makeCreateRegistrationHandler } from "../functions/create-registration/handler.ts";
import { makeJoinRegistrationHandler } from "../functions/join-registration/handler.ts";
import { makeSubmitUtrHandler } from "../functions/submit-utr/handler.ts";
import { makeUpdateRegistrationHandler } from "../functions/update-registration/handler.ts";
import { makeVerifyPaymentHandler } from "../functions/verify-payment/handler.ts";
import { makeGetAdminRegistrationsHandler, sanitizeAuditLogRow } from "../functions/get-admin-registrations/handler.ts";
import { makeManageAdminsHandler } from "../functions/manage-admins/handler.ts";
import { createManageAdminsDeps } from "../functions/manage-admins/deps.ts";
import { makeManageCompetitionsHandler } from "../functions/manage-competitions/handler.ts";
import { makeManageDocumentsHandler } from "../functions/manage-documents/handler.ts";
import { makeGetCoordinatorRegistrationsHandler } from "../functions/get-coordinator-registrations/handler.ts";
import { makeGetMyRegistrationsHandler } from "../functions/get-my-registrations/handler.ts";
import { makeVerifyPassHandler } from "../functions/verify-pass/handler.ts";
import { getAllowedOrigins } from "../functions/_shared/cors.ts";
import { fetchDbRegistrationOpen, isPricingRowRegistrationOpen } from "../functions/_shared/edge.ts";
import { makeDeviceInitHandler } from "../functions/device-init/handler.ts";
import { makeAuthEmailGateHandler } from "../functions/auth-email-gate/handler.ts";
import {
  makeSendClosingRemindersHandler,
  resolveActiveMilestone,
  toIstDayNumber,
  formatClosingIst,
  type ClosingReminderTeam,
} from "../functions/send-closing-reminders/handler.ts";

const ACTORS: Record<string, AuthenticatedActor> = {
  "tok-participant": { id: "11111111-1111-4111-8111-111111111111", email: "p1@example.com", full_name: "Participant One", role: "participant", is_active: true },
  "tok-other": { id: "22222222-2222-4222-8222-222222222222", email: "p2@example.com", full_name: "Participant Two", role: "participant", is_active: true },
  "tok-coord": { id: "33333333-3333-4333-8333-333333333333", email: "coord@example.com", full_name: "Coord", role: "coordinator", is_active: true },
  "tok-admin": { id: "44444444-4444-4444-8444-444444444444", email: "admin@example.com", full_name: "Admin", role: "admin", is_active: true },
  "tok-super": { id: "55555555-5555-4555-8555-555555555555", email: "super@example.com", full_name: "Super", role: "super_admin", is_active: true },
  "tok-disabled": { id: "66666666-6666-4666-8666-666666666666", email: "disabled@example.com", full_name: "Disabled", role: "admin", is_active: false },
  "tok-gate": { id: "77777777-7777-4777-8777-777777777777", email: "gate1@technoritibce.in", full_name: "Gate Staff", role: "gate_staff", is_active: true },
  "tok-gate-aal1": {
    id: "88888888-8888-4888-8888-888888888888",
    email: "gatemfa@technoritibce.in",
    full_name: "Gate MFA",
    role: "gate_staff",
    is_active: true,
    aal: "aal1",
    hasVerifiedMfaFactor: true,
  },
};

const authLookup: AuthLookup = {
  async getUserByToken(token: string) {
    const a = ACTORS[token];
    return a ? { id: a.id, email: a.email } : null;
  },
  async getProfileById(id: string) {
    return Object.values(ACTORS).find((a) => a.id === id) ?? null;
  },
};

const allowLimiter: RateLimiter = {
  async check() {
    return { allowed: true, retryAfterSeconds: 60 };
  },
};

function makeJsonReq(url: string, method: string, token?: string, body?: unknown, origin = "http://localhost:3000"): Request {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (origin) headers["Origin"] = origin;
  return new Request(url, {
    method,
    headers,
    body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
  });
}

Deno.test("CORS rejects untrusted origin and auth rejects missing/invalid/disabled accounts", async () => {
  const handler = makeGetMyRegistrationsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async fetchUserDashboard() {
        return { profile: {}, registrations: [], coordinatorAssignments: [], error: null };
      },
    },
    ["http://localhost:3000"],
  );

  const evilOriginRes = await handler(makeJsonReq("http://localhost/fn", "GET", "tok-participant", undefined, "https://evil.example"));
  assertEquals(evilOriginRes.status, 403);

  const unauthRes = await handler(makeJsonReq("http://localhost/fn", "GET"));
  assertEquals(unauthRes.status, 401);

  const badTokRes = await handler(makeJsonReq("http://localhost/fn", "GET", "bad-token"));
  assertEquals(badTokRes.status, 401);

  const disabledRes = await handler(makeJsonReq("http://localhost/fn", "GET", "tok-disabled"));
  assertEquals(disabledRes.status, 403);
});

Deno.test("Rate limiting returns 429 with Retry-After", async () => {
  const blockLimiter: RateLimiter = {
    async check() {
      return { allowed: false, retryAfterSeconds: 42 };
    },
  };
  const handler = makeGetMyRegistrationsHandler(
    {
      authLookup,
      rateLimiter: blockLimiter,
      async fetchUserDashboard() {
        return { profile: {}, registrations: [], coordinatorAssignments: [], error: null };
      },
    },
    ["http://localhost:3000"],
  );
  const res = await handler(makeJsonReq("http://localhost/fn", "GET", "tok-participant"));
  assertEquals(res.status, 429);
  assertEquals(res.headers.get("Retry-After"), "42");
});

Deno.test("create-registration rejects malformed JSON, price tampering, mass assignment, and tolerates email failure", async () => {
  const handler = makeCreateRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      isRegistrationOpen: () => true,
      async createRegistrationRpc(p) {
        if (p.p_primary_arena_id === "nukkad" && Number(p.p_team_size) < 6) {
          return { data: null, error: { code: "22023", message: "Team size 1 outside 6..15" } };
        }
        return {
          data: {
            id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            pass_code: "TR26-A1B2C3D4E5",
            computed_total_inr: 225,
            status: "PENDING_PAYMENT",
          },
          error: null,
        };
      },
      async sendEmail() {
        return { sent: false, status: "FAILED" };
      },
      upiConfig: { vpa: "bcebhagalpur@upi", payeeName: "Technoriti 2026 BCE" },
    },
    ["http://localhost:3000"],
  );

  // Malformed JSON
  const badJson = await handler(makeJsonReq("http://localhost/fn", "POST", "tok-participant", "{broken"));
  assertEquals(badJson.status, 400);

  // Client price tampering
  const tamperRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      full_name: "Sujal",
      roll_number: "24103",
      phone: "9876543210",
      college: "BCE",
      branch: "CSE",
      team_name: "Team Phoenix",
      primary_arena_id: "robowar",
      team_size: 1,
      accommodation_id: "both",
      totalPayable: 1,
    }),
  );
  assertEquals(tamperRes.status, 400);

  // Mass assignment (role injection)
  const roleRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      full_name: "Sujal",
      roll_number: "24103",
      phone: "9876543210",
      college: "BCE",
      branch: "CSE",
      team_name: "Team Phoenix",
      primary_arena_id: "robowar",
      team_size: 1,
      accommodation_id: "both",
      role: "super_admin",
    }),
  );
  assertEquals(roleRes.status, 400);

  // Invalid team size rejected by server rule
  const teamErrRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      full_name: "Sujal",
      roll_number: "24103",
      phone: "9876543210",
      college: "BCE",
      branch: "CSE",
      team_name: "Team Nukkad",
      primary_arena_id: "nukkad",
      team_size: 1,
      accommodation_id: "none",
    }),
  );
  assertEquals(teamErrRes.status, 400);

  // Type coercion attack (empty string / null fee or team_size -> must NOT coerce to 0)
  const coerceTeamRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      full_name: "Sujal",
      roll_number: "24103",
      phone: "9876543210",
      college: "BCE",
      branch: "CSE",
      team_name: "Team Coerce",
      primary_arena_id: "robowar",
      team_size: "",
      accommodation_id: "none",
    }),
  );
  assertEquals(coerceTeamRes.status, 400);

  // Missing or single-char team_name rejected with 400
  const missingTeamRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      full_name: "Sujal",
      roll_number: "24103",
      phone: "9876543210",
      college: "BCE",
      branch: "CSE",
      team_name: "A",
      primary_arena_id: "robowar",
      team_size: 1,
      accommodation_id: "none",
    }),
  );
  assertEquals(missingTeamRes.status, 400);

  // Valid creation succeeds even if email fails
  const okRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      full_name: "Sujal",
      roll_number: "24103",
      phone: "9876543210",
      college: "BCE",
      branch: "CSE",
      team_name: "Team Alpha",
      primary_arena_id: "robowar",
      team_size: 1,
      accommodation_id: "both",
    }),
  );
  assertEquals(okRes.status, 201);
  const body = await okRes.json();
  assertEquals(body.registration.computed_total_inr, 225);
  assertEquals(body.notification.status, "FAILED");
});

Deno.test("submit-utr enforces 12-digit numeric UTR, ownership, and blocks duplicate/rejected UTR reuse", async () => {
  const seenUtrs = new Set(["432109876543"]);
  const handler = makeSubmitUtrHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      isRegistrationOpen: () => true,
      async submitUtrRpc(p) {
        if (p.p_user_id !== ACTORS["tok-participant"].id) {
          return { data: null, error: { code: "42501", message: "Forbidden" } };
        }
        if (seenUtrs.has(String(p.p_utr_number))) {
          return { data: null, error: { code: "23505", message: "duplicate key violates uq_payments_utr_number" } };
        }
        seenUtrs.add(String(p.p_utr_number));
        return {
          data: {
            id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            registration_id: p.p_registration_id,
            utr_number: p.p_utr_number,
            amount_inr: 225,
            status: "PENDING_VERIFICATION",
          },
          error: null,
        };
      },
      async sendEmail() {
        return { sent: false, status: "SKIPPED_UNCONFIGURED" };
      },
    },
    ["http://localhost:3000"],
  );

  // Fake malformed UTR
  const badUtr = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      utr_number: "1234ABCD",
    }),
  );
  assertEquals(badUtr.status, 400);

  // Other user's registration (IDOR)
  const idorRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-other", {
      registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      utr_number: "999988887777",
    }),
  );
  assertEquals(idorRes.status, 403);

  // Duplicate / reused UTR
  const dupRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      utr_number: "432109876543",
    }),
  );
  assertEquals(dupRes.status, 409);

  // Fresh unique UTR succeeds with PENDING_VERIFICATION
  const okRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      utr_number: "555566667777",
    }),
  );
  assertEquals(okRes.status, 201);
  const okBody = await okRes.json();
  assertEquals(okBody.payment.status, "PENDING_VERIFICATION");
});

Deno.test("verify-payment restricts to admin/super_admin, checks amount & rejection reason, handles concurrent processing", async () => {
  let processed = false;
  const handler = makeVerifyPaymentHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async verifyPaymentRpc(p) {
        if (processed) return { data: null, error: { code: "22023", message: "Payment has already been processed" } };
        if (p.p_decision === "VERIFIED" && p.p_confirmed_amount_inr !== 225) {
          return { data: null, error: { code: "22023", message: "Confirmed bank amount does not match" } };
        }
        processed = true;
        return {
          data: {
            id: p.p_payment_id,
            registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            amount_inr: 225,
            status: p.p_decision,
          },
          error: null,
        };
      },
      async fetchPaymentOwnerContext() {
        return { email: "p1@example.com", full_name: "Participant One", pass_code: "TR26-A1B2C3D4E5" };
      },
      async sendEmail() {
        return { sent: true, status: "SENT" };
      },
    },
    ["http://localhost:3000"],
  );

  // Participant & Coordinator forbidden
  assertEquals((await handler(makeJsonReq("http://localhost/fn", "POST", "tok-participant", { payment_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", decision: "VERIFIED", confirmed_amount_inr: 225 }))).status, 403);
  assertEquals((await handler(makeJsonReq("http://localhost/fn", "POST", "tok-coord", { payment_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", decision: "VERIFIED", confirmed_amount_inr: 225 }))).status, 403);

  // Reject without reason blocked
  assertEquals((await handler(makeJsonReq("http://localhost/fn", "POST", "tok-admin", { payment_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", decision: "REJECTED", rejection_reason: "no" }))).status, 400);

  // Wrong confirmed amount blocked
  assertEquals((await handler(makeJsonReq("http://localhost/fn", "POST", "tok-admin", { payment_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", decision: "VERIFIED", confirmed_amount_inr: 1 }))).status, 400);

  // Exact match succeeds
  assertEquals((await handler(makeJsonReq("http://localhost/fn", "POST", "tok-admin", { payment_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", decision: "VERIFIED", confirmed_amount_inr: 225 }))).status, 200);

  // Concurrent / repeated attempt blocked with 409
  assertEquals((await handler(makeJsonReq("http://localhost/fn", "POST", "tok-admin", { payment_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", decision: "VERIFIED", confirmed_amount_inr: 225 }))).status, 409);
});

Deno.test("get-admin-registrations RBAC + CSV formula injection protection", async () => {
  const handler = makeGetAdminRegistrationsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async queryRegistrations() {
        return {
          rows: [
            {
              pass_code: "TR26-111",
              full_name: "=CMD()|calc",
              roll_number: "24103",
              phone: "9876543210",
              college: "BCE",
              branch: "CSE",
              primary_arena_id: "robowar",
              team_size: 1,
              accommodation_id: "none",
              computed_total_inr: 50,
              status: "VERIFIED",
              payments: [{ utr_number: "123456789012" }],
              created_at: "2026-11-25T00:00:00Z",
            },
          ],
          total: 1,
          summary: { total_registrations: 1 },
          analytics: {
            timezone: "Asia/Kolkata",
            kpis: {
              total_registrations: 1,
              verified_payments_count: 1,
              pending_verifications_count: 0,
              rejected_payments_count: 0,
            },
            trends: [{ week_start: "2026-11-23", week: "23 Nov", registrations: 1, payments_verified: 1 }],
            competitions_overview: [],
          },
          auditLogs: [],
          error: null,
        };
      },
    },
    ["http://localhost:3000"],
  );

  assertEquals((await handler(makeJsonReq("http://localhost/fn", "GET", "tok-participant"))).status, 403);
  assertEquals((await handler(makeJsonReq("http://localhost/fn", "GET", "tok-coord"))).status, 403);

  const csvRes = await handler(makeJsonReq("http://localhost/fn?format=csv", "GET", "tok-admin"));
  assertEquals(csvRes.status, 200);
  const csvText = await csvRes.text();
  assertMatch(csvText, /"'=CMD\(\)\|calc"/);

  const jsonRes = await handler(makeJsonReq("http://localhost/fn", "GET", "tok-admin"));
  assertEquals(jsonRes.status, 200);
  const jsonBody = await jsonRes.json();
  assertEquals(jsonBody.analytics.kpis.verified_payments_count, 1);
  assertEquals(jsonBody.analytics.trends.length, 1);
});

Deno.test("manage-admins requires super_admin and blocks self-modification and manage-competitions restricts fees to super_admin", async () => {
  const adminHandler = makeManageAdminsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async listStaffAndAssignments() {
        return { staff: [], assignments: [], error: null };
      },
      async findProfileByEmailOrId({ id, email }) {
        const found = Object.values(ACTORS).find((a) => (id && a.id === id) || (email && a.email === email));
        return found ? { id: found.id, email: found.email, role: found.role, is_active: found.is_active } : null;
      },
      async updateProfileRoleStatus() {
        return null;
      },
      async assignCoordinator(coordinatorId, competitionId) {
        return { data: { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", coordinator_id: coordinatorId, competition_id: competitionId }, error: null };
      },
      async removeCoordinatorAssignment() {
        return null;
      },
      async writeAuditLog() { },
    },
    ["http://localhost:3000"],
  );

  // Admin cannot call manage-admins
  assertEquals((await adminHandler(makeJsonReq("http://localhost/fn", "GET", "tok-admin"))).status, 403);

  // Super admin cannot demote self
  assertEquals((await adminHandler(makeJsonReq("http://localhost/fn", "POST", "tok-super", { action: "set_role", target_user_id: ACTORS["tok-super"].id, role: "participant" }))).status, 400);

  // Super admin can promote participant -> admin
  assertEquals((await adminHandler(makeJsonReq("http://localhost/fn", "POST", "tok-super", { action: "set_role", target_email: "p1@example.com", role: "admin" }))).status, 200);

  const compHandler = makeManageCompetitionsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async listCatalog() {
        return { competitions: [], accommodationPlans: [], error: null };
      },
      async updateCompetition(id, updates) {
        return { data: { id, ...updates }, error: null };
      },
      async updateAccommodationPlan(id, updates) {
        return { data: { id, ...updates }, error: null };
      },
      async writeAuditLog() { },
    },
    ["http://localhost:3000"],
  );

  // Ordinary admin cannot alter fees or accommodation tariffs
  assertEquals((await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-admin", { id: "robowar", fee_inr: 1 }))).status, 403);
  assertEquals((await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-admin", { target: "accommodation", id: "both", price_per_person_inr: 1 }))).status, 403);
  // Ordinary admin CAN edit all non-fee event details (title, prizes, team size, coordinators, FAQs)
  assertEquals(
    (await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-admin", {
      id: "hurdlemania",
      title: "Hurdle-Mania Pro",
      category_id: "robotics",
      category: "Robotics & Hardware",
      description: "Updated rover challenge rules and arena specs.",
      min_team_size: 1,
      max_team_size: 5,
      prize_pool: "₹10,000",
      first_prize: "₹6,000",
      second_prize: "₹3,000",
      third_prize: "₹1,000",
      coordinator: "Ravi Kumar",
      coordinator_phone: "9876501234",
      cover_img: "https://example.com/hurdle.jpg",
      faq_questions: ["Weight limit?"],
      faq_answers: ["Up to 4 kg."],
    }))).status,
    200,
  );
  // Reject invalid team bounds or mismatched FAQ lengths
  assertEquals((await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-admin", { id: "hurdlemania", min_team_size: 5, max_team_size: 2 }))).status, 400);
  assertEquals((await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-admin", { id: "hurdlemania", faq_questions: ["Q1"], faq_answers: [] }))).status, 400);
  // Strict int rejects empty string coercion to 0
  assertEquals((await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-super", { id: "robowar", fee_inr: "" }))).status, 400);
  // Super admin can update tariff
  assertEquals((await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-super", { target: "accommodation", id: "both", price_per_person_inr: 175 }))).status, 200);
});

Deno.test("get-coordinator-registrations restricts access strictly to assigned competitions and derives maskPhone from verified actor role", async () => {
  const seenMaskPhone: boolean[] = [];
  const handler = makeGetCoordinatorRegistrationsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async getAssignedCompetitionIds() {
        return ["robowar"];
      },
      async fetchCoordinatorRegistrations({ competitionIds, maskPhone }) {
        seenMaskPhone.push(maskPhone);
        return {
          rows: [{ pass_code: "TR26-1", competitions: competitionIds }],
          total: 1,
          analytics: {
            timezone: "Asia/Kolkata",
            kpis: { total_registrations: 1, verified_registrations: 1, confirmed_participants: 2, pending_registrations: 0, assigned_competitions_count: 1 },
            trends: [{ week_start: "2026-11-23", week: "23 Nov", registrations: 1, verified_passes: 1 }],
            competitions_overview: [],
          },
          error: null,
        };
      },
    },
    ["http://localhost:3000"],
  );

  assertEquals((await handler(makeJsonReq("http://localhost/fn", "GET", "tok-participant"))).status, 403);
  // Unassigned event denied
  assertEquals((await handler(makeJsonReq("http://localhost/fn?competition_id=hackathon", "GET", "tok-coord"))).status, 403);
  // Assigned event allowed for coordinator -> maskPhone strictly true even if request tries p_mask_phone=false
  const ok = await handler(makeJsonReq("http://localhost/fn?competition_id=robowar&p_mask_phone=false&mask_phone=false", "GET", "tok-coord"));
  assertEquals(ok.status, 200);
  const okBody = await ok.json();
  assertEquals(okBody.analytics.kpis.verified_registrations, 1);
  assertEquals(okBody.analytics.kpis.verified_collections_inr, undefined);

  // Admin and super_admin receive unmasked roster (maskPhone = false)
  assertEquals((await handler(makeJsonReq("http://localhost/fn?competition_id=robowar", "GET", "tok-admin"))).status, 200);
  assertEquals((await handler(makeJsonReq("http://localhost/fn?competition_id=robowar", "GET", "tok-super"))).status, 200);
  assertEquals(seenMaskPhone, [true, false, false]);
});

Deno.test("Privileged Edge Functions block enrolled MFA accounts at AAL1 and enforce ENFORCE_PRIVILEGED_MFA when enabled", async () => {
  const mfaActors: Record<string, AuthenticatedActor> = {
    "tok-sa-enrolled-aal1": {
      id: "77777777-7777-4777-8777-777777777777",
      email: "sa-mfa@example.com",
      full_name: "SA MFA",
      role: "super_admin",
      is_active: true,
      aal: "aal1",
      hasVerifiedMfaFactor: true,
    },
    "tok-sa-enrolled-aal2": {
      id: "77777777-7777-4777-8777-777777777777",
      email: "sa-mfa@example.com",
      full_name: "SA MFA",
      role: "super_admin",
      is_active: true,
      aal: "aal2",
      hasVerifiedMfaFactor: true,
    },
    "tok-admin-no-mfa-aal1": {
      id: "88888888-8888-4888-8888-888888888888",
      email: "admin-nomfa@example.com",
      full_name: "Admin No MFA",
      role: "admin",
      is_active: true,
      aal: "aal1",
      hasVerifiedMfaFactor: false,
    },
    "tok-coord-enrolled-aal1": {
      id: "99999999-9999-4999-8999-999999999999",
      email: "coord-mfa@example.com",
      full_name: "Coord MFA",
      role: "coordinator",
      is_active: true,
      aal: "aal1",
      hasVerifiedMfaFactor: true,
    },
    "tok-coord-enrolled-aal2": {
      id: "99999999-9999-4999-8999-999999999999",
      email: "coord-mfa@example.com",
      full_name: "Coord MFA",
      role: "coordinator",
      is_active: true,
      aal: "aal2",
      hasVerifiedMfaFactor: true,
    },
    "tok-sa-deleted-factor-aal2": {
      id: "88888888-8888-4888-8888-888888888888",
      email: "admin-nomfa@example.com",
      full_name: "SA Deleted Factor",
      role: "super_admin",
      is_active: true,
      aal: "aal2",
      hasVerifiedMfaFactor: false,
    },
  };

  const mfaLookup: AuthLookup = {
    async getUserByToken(token: string) {
      const a = mfaActors[token];
      return a ? { id: a.id, email: a.email, aal: a.aal, hasVerifiedMfaFactor: a.hasVerifiedMfaFactor } : null;
    },
    async getProfileById(id: string) {
      return Object.values(mfaActors).find((a) => a.id === id) ?? null;
    },
  };

  const adminListHandler = makeGetAdminRegistrationsHandler(
    {
      authLookup: mfaLookup,
      rateLimiter: allowLimiter,
      async queryRegistrations() {
        return { rows: [], total: 0, summary: {}, analytics: null, auditLogs: [], error: null };
      },
    },
    ["http://localhost:3000"],
  );

  const coordListHandler = makeGetCoordinatorRegistrationsHandler(
    {
      authLookup: mfaLookup,
      rateLimiter: allowLimiter,
      async getAssignedCompetitionIds() {
        return ["robowar"];
      },
      async fetchCoordinatorRegistrations() {
        return { rows: [], total: 0, analytics: null, error: null };
      },
    },
    ["http://localhost:3000"],
  );

  // Account with verified TOTP factor must never use AAL1 token across admin OR coordinator endpoints
  const downgradeRes = await adminListHandler(makeJsonReq("http://localhost/fn", "GET", "tok-sa-enrolled-aal1"));
  assertEquals(downgradeRes.status, 403);
  assertEquals((await downgradeRes.json()).error.code, "MFA_REQUIRED");

  const coordDowngradeRes = await coordListHandler(makeJsonReq("http://localhost/fn", "GET", "tok-sa-enrolled-aal1"));
  assertEquals(coordDowngradeRes.status, 403);
  assertEquals((await coordDowngradeRes.json()).error.code, "MFA_REQUIRED");

  const coordRoleDowngradeRes = await coordListHandler(makeJsonReq("http://localhost/fn", "GET", "tok-coord-enrolled-aal1"));
  assertEquals(coordRoleDowngradeRes.status, 403);
  assertEquals((await coordRoleDowngradeRes.json()).error.code, "MFA_REQUIRED");

  // Same accounts with AAL2 pass
  assertEquals((await adminListHandler(makeJsonReq("http://localhost/fn", "GET", "tok-sa-enrolled-aal2"))).status, 200);
  assertEquals((await coordListHandler(makeJsonReq("http://localhost/fn", "GET", "tok-sa-enrolled-aal2"))).status, 200);
  assertEquals((await coordListHandler(makeJsonReq("http://localhost/fn", "GET", "tok-coord-enrolled-aal2"))).status, 200);

  // createSupabaseAuthLookup treats only verified interactive factors (totp/webauthn/phone) as MFA enrolled, ignoring recovery_code
  const headerB64 = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const payloadAal1B64 = btoa(JSON.stringify({ sub: "u1", aal: "aal1" })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const fakeAal1Jwt = `${headerB64}.${payloadAal1B64}.sig`;

  const recoveryOnlyLookup = createSupabaseAuthLookup({
    auth: {
      async getUser() {
        return {
          data: {
            user: {
              id: "u1",
              email: "u1@example.com",
              factors: [{ factor_type: "recovery_code", status: "verified" }],
            },
          },
          error: null,
        };
      },
    },
  });
  const recoveryActor = await recoveryOnlyLookup.getUserByToken(fakeAal1Jwt);
  assertEquals(recoveryActor?.aal, "aal1");
  assertEquals(recoveryActor?.hasVerifiedMfaFactor, false);

  const totpEnrolledLookup = createSupabaseAuthLookup({
    auth: {
      async getUser() {
        return {
          data: {
            user: {
              id: "u1",
              email: "u1@example.com",
              factors: [{ factor_type: "totp", status: "verified" }],
            },
          },
          error: null,
        };
      },
    },
  });
  const totpActor = await totpEnrolledLookup.getUserByToken(fakeAal1Jwt);
  assertEquals(totpActor?.hasVerifiedMfaFactor, true);

  // Staged rollout allows admin without enrolled MFA while ENFORCE_PRIVILEGED_MFA is unset
  assertEquals((await adminListHandler(makeJsonReq("http://localhost/fn", "GET", "tok-admin-no-mfa-aal1"))).status, 200);

  // Strict owner policy rejects AAL1 even without enrolled factor
  Deno.env.set("ENFORCE_PRIVILEGED_MFA", "true");
  try {
    const strictRes = await adminListHandler(makeJsonReq("http://localhost/fn", "GET", "tok-admin-no-mfa-aal1"));
    assertEquals(strictRes.status, 403);
    assertEquals((await strictRes.json()).error.code, "MFA_REQUIRED");
  } finally {
    Deno.env.delete("ENFORCE_PRIVILEGED_MFA");
  }

  // Hosted Supabase CORS fails closed when ALLOWED_ORIGINS is omitted
  assertEquals(getAllowedOrigins("", "https://example.supabase.co").length, 0);
  assertEquals(getAllowedOrigins("", "http://127.0.0.1:54321").length, 2);

  // DB-backed strict MFA policy (Migration 006 get_privileged_mfa_policy RPC) enforces AAL2 without env override
  const dbStrictLookup = createSupabaseAuthLookup({
    auth: {
      async getUser() {
        return {
          data: {
            user: {
              id: "88888888-8888-4888-8888-888888888888",
              email: "admin-nomfa@example.com",
              factors: [],
            },
          },
          error: null,
        };
      },
    },
    async rpc(fnName: string) {
      if (fnName === "get_privileged_mfa_policy") return { data: true, error: null };
      return { data: null, error: null };
    },
  });
  assertEquals((await dbStrictLookup.getUserByToken(fakeAal1Jwt))?.enforcePrivilegedMfa, true);

  // Unexpected RPC error on configured DB fails closed to strict MFA
  const rpcErrorLookup = createSupabaseAuthLookup({
    auth: {
      async getUser() {
        return {
          data: { user: { id: "u1", factors: [] } },
          error: null,
        };
      },
    },
    async rpc() {
      return { data: null, error: { code: "XX000", message: "db blip" } };
    },
  });
  assertEquals((await rpcErrorLookup.getUserByToken(fakeAal1Jwt))?.enforcePrivilegedMfa, true);

  // Strict DB policy blocks AAL1 unenrolled admin across privileged Edge Functions
  const strictActorHandler = makeManageAdminsHandler(
    {
      authLookup: {
        async getUserByToken(token: string) {
          const base = await mfaLookup.getUserByToken(token);
          return base ? { ...base, enforcePrivilegedMfa: true } : null;
        },
        async getProfileById() {
          return {
            id: "88888888-8888-4888-8888-888888888888",
            email: "admin-nomfa@example.com",
            full_name: "SA No MFA",
            role: "super_admin",
            is_active: true,
          };
        },
      },
      rateLimiter: allowLimiter,
      async listStaffAndAssignments() {
        return { staff: [], assignments: [], error: null };
      },
      async findProfileByEmailOrId() {
        return null;
      },
      async updateProfileRoleStatus() {
        return null;
      },
      async assignCoordinator() {
        return { data: null, error: null };
      },
      async removeCoordinatorAssignment() {
        return null;
      },
      async writeAuditLog() { },
    },
    ["http://localhost:3000"],
  );
  const strictManageRes = await strictActorHandler(makeJsonReq("http://localhost/fn", "GET", "tok-admin-no-mfa-aal1"));
  assertEquals(strictManageRes.status, 403);
  assertEquals((await strictManageRes.json()).error.code, "MFA_REQUIRED");

  // Mid-session AAL2 JWT with a deleted sole factor is also rejected immediately under strict mode
  const strictMidSessionRes = await strictActorHandler(makeJsonReq("http://localhost/fn", "GET", "tok-sa-deleted-factor-aal2"));
  assertEquals(strictMidSessionRes.status, 403);
  assertEquals((await strictMidSessionRes.json()).error.code, "MFA_REQUIRED");
});

Deno.test("get-admin-registrations validates audit_action, returns audit_pagination, and sets CSV truncation headers", async () => {
  const handler = makeGetAdminRegistrationsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async queryRegistrations(q) {
        return {
          rows: [
            {
              pass_code: "TR26-900",
              full_name: "Audit Delegate",
              roll_number: "24109",
              phone: "9876543210",
              college: "BCE",
              branch: "CSE",
              primary_arena_id: "robowar",
              team_size: 1,
              accommodation_id: "none",
              computed_total_inr: 50,
              status: "VERIFIED",
              payments: [],
              created_at: "2026-11-25T00:00:00Z",
            },
          ],
          total: 2500,
          summary: { total_registrations: 2500 },
          analytics: null,
          auditLogs: [{ id: 1, action: q.auditAction ?? "COMPETITION_UPDATED" }],
          auditTotal: 45,
          error: null,
        };
      },
    },
    ["http://localhost:3000"],
  );

  const badAuditRes = await handler(makeJsonReq("http://localhost/fn?audit_action=drop+table", "GET", "tok-admin"));
  assertEquals(badAuditRes.status, 400);

  const pagedAuditRes = await handler(makeJsonReq("http://localhost/fn?audit_page=2&audit_limit=30&audit_action=COMPETITION_UPDATED", "GET", "tok-admin"));
  assertEquals(pagedAuditRes.status, 200);
  const pagedBody = await pagedAuditRes.json();
  assertEquals(pagedBody.audit_pagination.page, 2);
  assertEquals(pagedBody.audit_pagination.total, 45);
  assertEquals(pagedBody.audit_pagination.total_pages, 2);

  const csvRes = await handler(makeJsonReq("http://localhost/fn?format=csv", "GET", "tok-admin"));
  assertEquals(csvRes.status, 200);
  assertEquals(csvRes.headers.get("X-Total-Count"), "2500");
  assertEquals(csvRes.headers.get("X-Export-Truncated"), "true");

  const sanitized = sanitizeAuditLogRow({
    id: 99,
    actor_id: "55555555-5555-4555-8555-555555555555",
    actor_role: "super_admin",
    actor: { full_name: "Super Admin" },
    action: "COMPETITION_UPDATED",
    target_table: "competitions",
    target_id: "robowar",
    details: {
      venue: "Arena A",
      fee_inr: 100,
      email: "secret@example.com",
      phone: "9999999999",
      utr_number: "123456789012",
      token: "leak",
    },
    created_at: "2026-11-25T00:00:00Z",
  });
  assertEquals(sanitized.details, { venue: "Arena A", fee_inr: 100 });
});

Deno.test("get-admin-registrations?view=users enforces RBAC, validates role filter, and returns paginated users", async () => {
  let lastUsersQuery = null as { page: number; limit: number; role: string | null; search?: string | null } | null;
  const handler = makeGetAdminRegistrationsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async queryRegistrations() {
        return {
          rows: [],
          total: 0,
          summary: {},
          analytics: null,
          auditLogs: [],
          auditTotal: 0,
          error: null,
        };
      },
      async queryUsers(q) {
        lastUsersQuery = q;
        return {
          users: [
            {
              id: "11111111-1111-4111-8111-111111111111",
              email: "p1@example.com",
              full_name: "Participant One",
              role: "participant",
              is_active: true,
              has_paid_first_pass: true,
              owned_registrations: [],
              joined_teams: [],
              coordinator_assignments: [],
              participating_events: [
                {
                  competition_id: "robowar",
                  title: "RoboWar",
                  participation_role: "Team Leader",
                  pass_code: "TR27-PASS1",
                  team_name: "AlphaBots",
                  status: "verified",
                },
              ],
            },
          ],
          total: 1,
          summary: { total_users: 1, participants: 1, coordinators: 0, admins: 0, verified_first_pass: 1 },
          error: null,
        };
      },
    },
    ["http://localhost:3000"],
  );

  // Non-admin roles cannot access view=users
  const participantRes = await handler(makeJsonReq("http://localhost/fn?view=users", "GET", "tok-participant"));
  assertEquals(participantRes.status, 403);

  const coordRes = await handler(makeJsonReq("http://localhost/fn?view=users", "GET", "tok-coord"));
  assertEquals(coordRes.status, 403);

  // Invalid role query returns 400
  const badRoleRes = await handler(makeJsonReq("http://localhost/fn?view=users&role=hacker", "GET", "tok-admin"));
  assertEquals(badRoleRes.status, 400);

  // Valid admin request returns users, pagination, and summary
  const okRes = await handler(
    makeJsonReq("http://localhost/fn?view=users&page=2&limit=500&role=participant&q=Ravi%2C%20Kumar", "GET", "tok-admin"),
  );
  assertEquals(okRes.status, 200);
  const body = await okRes.json();
  assertEquals(body.users.length, 1);
  assertEquals(body.users[0].participating_events[0].title, "RoboWar");
  assertEquals(body.pagination.page, 2);
  assertEquals(body.pagination.limit, 100);
  assertEquals(body.summary.verified_first_pass, 1);
  assertEquals(lastUsersQuery?.role, "participant");
  assertEquals(lastUsersQuery?.search, "Ravi Kumar");
});

Deno.test("authenticateRequest returns 503 on auth backend failure and atomic manage-competitions avoids duplicate audit writes", async () => {
  const { authenticateRequest, AuthBackendError } = await import("../functions/_shared/auth.ts");
  const { buildCorsHeaders } = await import("../functions/_shared/cors.ts");
  const { headers } = buildCorsHeaders(null, ["http://localhost:3000"]);

  const outRes = await authenticateRequest(
    makeJsonReq("http://localhost/fn", "GET", "any-token"),
    {
      async getUserByToken() {
        throw new AuthBackendError("GoTrue 503");
      },
      async getProfileById() {
        return null;
      },
    },
    headers,
  );
  assertEquals(outRes.ok, false);
  if (!outRes.ok) {
    assertEquals(outRes.response.status, 503);
    assertEquals((await outRes.response.json()).error.code, "AUTH_UNAVAILABLE");
  }

  let duplicateAuditCalls = 0;
  const atomicCompHandler = makeManageCompetitionsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async listCatalog() {
        return { competitions: [], accommodationPlans: [], error: null };
      },
      async updateCompetition(id, updates) {
        return { data: { id, ...updates }, error: null, audited: true };
      },
      async updateAccommodationPlan(id, updates) {
        return { data: { id, ...updates }, error: null, audited: true };
      },
      async writeAuditLog() {
        duplicateAuditCalls += 1;
      },
    },
    ["http://localhost:3000"],
  );
  const compPatchRes = await atomicCompHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-super", { id: "robowar", fee_inr: 150 }));
  assertEquals(compPatchRes.status, 200);
  assertEquals(duplicateAuditCalls, 0);

  const failingCoordHandler = makeGetCoordinatorRegistrationsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async getAssignedCompetitionIds() {
        throw new Error("DB connection lost");
      },
      async fetchCoordinatorRegistrations() {
        return { rows: [], total: 0, analytics: null, error: null };
      },
    },
    ["http://localhost:3000"],
  );
  const coordErrRes = await failingCoordHandler(makeJsonReq("http://localhost/fn", "GET", "tok-coord"));
  assertEquals(coordErrRes.status, 500);
});

Deno.test("manage-competitions enforces super_admin on pricing_settings and get-my-registrations counts only paid/submitted passes", async () => {
  const { makeGetMyRegistrationsHandler } = await import("../functions/get-my-registrations/handler.ts");

  const compHandler = makeManageCompetitionsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async listCatalog() {
        return {
          competitions: [],
          accommodationPlans: [],
          pricingSettings: { id: "default", first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
          error: null,
        };
      },
      async updateCompetition(id, updates) {
        return { data: { id, ...updates }, error: null, audited: true };
      },
      async updateAccommodationPlan(id, updates) {
        return { data: { id, ...updates }, error: null, audited: true };
      },
      async updatePricingSettings(firstTeamFeeInr, repeatTeamFeeInr) {
        return {
          data: { id: "default", first_team_fee_inr: firstTeamFeeInr, repeat_team_fee_inr: repeatTeamFeeInr },
          error: null,
          audited: true,
        };
      },
      async writeAuditLog() { },
    },
    ["http://localhost:3000"],
  );

  // Ordinary admin cannot alter global pass pricing
  assertEquals(
    (await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-admin", {
      target: "pricing_settings",
      first_team_fee_inr: 250,
      repeat_team_fee_inr: 100,
    }))).status,
    403,
  );
  // Strict int validation rejects non-integer fees
  assertEquals(
    (await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-super", {
      target: "pricing_settings",
      first_team_fee_inr: "250",
      repeat_team_fee_inr: 100,
    }))).status,
    400,
  );
  // Super admin can update global pass pricing
  const okPricing = await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-super", {
    target: "pricing_settings",
    first_team_fee_inr: 300,
    repeat_team_fee_inr: 120,
  }));
  assertEquals(okPricing.status, 200);
  const pricingBody = await okPricing.json();
  assertEquals(pricingBody.pricing_settings.first_team_fee_inr, 300);
  assertEquals(pricingBody.pricing_settings.repeat_team_fee_inr, 120);

  // get-my-registrations unlocks has_paid_first_pass strictly on VERIFIED or profile.has_paid_first_pass
  let mockPaid = false;
  const myHandler = makeGetMyRegistrationsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async fetchUserDashboard() {
        return {
          profile: { id: ACTORS["tok-participant"].id, role: "participant", has_paid_first_pass: mockPaid },
          registrations: [
            { id: "r1", status: "PENDING_PAYMENT" },
            { id: "r2", status: "REJECTED" },
            { id: "r3", status: "PENDING_VERIFICATION" },
          ],
          joinedRegistrations: mockPaid
            ? [{ id: "r4", member_payment_status: "PENDING_PAYMENT" }, { id: "r5", member_payment_status: "VERIFIED" }]
            : [{ id: "r4", member_payment_status: "PENDING_PAYMENT" }],
          coordinatorAssignments: [],
          pricingSettings: { id: "default", first_team_fee_inr: 250, repeat_team_fee_inr: 100 },
          error: null,
        };
      },
    },
    ["http://localhost:3000"],
  );
  const myPendingRes = await myHandler(makeJsonReq("http://localhost/fn", "GET", "tok-participant"));
  assertEquals(myPendingRes.status, 200);
  const myPendingJson = await myPendingRes.json();
  assertEquals(myPendingJson.has_paid_first_pass, false);
  assertEquals(myPendingJson.user_team_count, 0);

  mockPaid = true;
  const myVerifiedRes = await myHandler(makeJsonReq("http://localhost/fn", "GET", "tok-participant"));
  assertEquals(myVerifiedRes.status, 200);
  const myVerifiedJson = await myVerifiedRes.json();
  assertEquals(myVerifiedJson.has_paid_first_pass, true);
  assertEquals(myVerifiedJson.user_team_count, 1);
});

function makeFakeManageAdminsSupabase(opts: {
  targetIsActive?: boolean;
  prevRowOverride?: { data: Record<string, unknown> | null; error: { message: string } | null };
  rpcResult: (fnName: string, params: Record<string, unknown>) => Promise<{ data?: unknown; error: { message: string } | null }>;
  banImpl: (id: string, attrs: { ban_duration: string }) => Promise<{ error: { message: string } | null }>;
}) {
  const target = {
    id: ACTORS["tok-admin"].id,
    email: ACTORS["tok-admin"].email,
    role: "admin",
    is_active: opts.targetIsActive ?? true,
  };
  return {
    auth: {
      async getUser(token: string) {
        const actor = ACTORS[token];
        if (!actor) return { data: { user: null }, error: null };
        return { data: { user: { id: actor.id, email: actor.email, factors: [] } }, error: null };
      },
      admin: {
        updateUserById: opts.banImpl,
      },
    },
    from(table: string) {
      if (table !== "profiles") {
        return {
          select() {
            return this;
          },
          eq() {
            return this;
          },
          async maybeSingle() {
            return { data: null, error: null };
          },
        };
      }
      let selectCols = "";
      let filterCol = "";
      let filterVal: unknown;
      return {
        select(cols?: string) {
          selectCols = String(cols ?? "");
          return this;
        },
        eq(col: string, val: unknown) {
          filterCol = col;
          filterVal = val;
          return this;
        },
        async maybeSingle() {
          if (selectCols.trim() === "is_active" && opts.prevRowOverride) {
            return opts.prevRowOverride;
          }
          if (filterCol === "id") {
            const match = Object.values(ACTORS).find((a) => a.id === filterVal);
            if (match && match.id === target.id) return { data: { ...target }, error: null };
            return { data: match ? { ...match } : null, error: null };
          }
          if (filterCol === "email" && filterVal === target.email) {
            return { data: { ...target }, error: null };
          }
          return { data: null, error: null };
        },
      };
    },
    async rpc(fnName: string, params: Record<string, unknown>) {
      if (fnName === "get_mfa_policies") {
        return { data: { enforce_privileged_mfa: false, enforce_coordinator_mfa: false }, error: null };
      }
      if (fnName === "get_privileged_mfa_policy") return { data: false, error: null };
      if (fnName === "check_and_increment_rate_limit") {
        return { data: [{ allowed: true, retry_after_seconds: 60 }], error: null };
      }
      return await opts.rpcResult(fnName, params);
    },
  };
}

Deno.test("manage-admins set_active, GoTrue restore, previous_is_active, STATE_DIVERGED, empty errors, and handler.ts contracts", async () => {
  const EXPECTED_DIVERGED_MSG =
    "Account status update failed and could not be fully rolled back; manual reconciliation required.";
  const deactivatePayload = { action: "set_active", target_user_id: ACTORS["tok-admin"].id, is_active: false };
  const reactivatePayload = { action: "set_active", target_user_id: ACTORS["tok-admin"].id, is_active: true };

  // 0. errorResponse extras cannot overwrite code/message
  const guardedRes = errorResponse(
    500,
    "ORIG_CODE",
    "Orig msg",
    {},
    { code: "HIJACK", message: "FAKE", state_diverged: true },
  );
  const guardedBody = await guardedRes.json();
  assertEquals(guardedBody.error.code, "ORIG_CODE");
  assertEquals(guardedBody.error.message, "Orig msg");
  assertEquals(guardedBody.error.state_diverged, true);

  // Direct handler.ts test for state_diverged=true and state_diverged=false
  const makeDirectHandler = (resVal: { error: string | null; audited?: boolean; state_diverged?: boolean }) =>
    makeManageAdminsHandler(
      {
        authLookup,
        rateLimiter: allowLimiter,
        async listStaffAndAssignments() {
          return { staff: [], assignments: [], error: null };
        },
        async findProfileByEmailOrId() {
          return { id: ACTORS["tok-admin"].id, email: ACTORS["tok-admin"].email, role: "admin", is_active: true };
        },
        async updateProfileRoleStatus() {
          return resVal;
        },
        async assignCoordinator() {
          return { data: null, error: null };
        },
        async removeCoordinatorAssignment() {
          return null;
        },
        async writeAuditLog() { },
      },
      ["http://localhost:3000"],
    );
  const directDiverged = await makeDirectHandler({ error: "boom", audited: false, state_diverged: true })(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", deactivatePayload),
  );
  assertEquals(directDiverged.status, 500);
  const directDivBody = await directDiverged.json();
  assertEquals(directDivBody.error.code, "STATE_DIVERGED");
  assertEquals(directDivBody.error.message, EXPECTED_DIVERGED_MSG);
  assertEquals(directDivBody.error.state_diverged, true);

  const directClean = await makeDirectHandler({ error: "boom", audited: false, state_diverged: false })(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", deactivatePayload),
  );
  assertEquals(directClean.status, 500);
  const directCleanBody = await directClean.json();
  assertEquals(directCleanBody.error.code, "UPDATE_FAILED");
  assertEquals(directCleanBody.error.state_diverged, undefined);

  // Happy-path deactivation -> 200 OK
  const callsHappyDeact: string[] = [];
  const depsHappyDeact = createManageAdminsDeps(makeFakeManageAdminsSupabase({
    targetIsActive: true,
    async rpcResult(fnName, params) {
      callsHappyDeact.push(`rpc:${fnName}:${String(params.p_is_active)}`);
      return { data: { previous_is_active: true }, error: null };
    },
    async banImpl(_id, { ban_duration }) {
      callsHappyDeact.push(`ban:${ban_duration}`);
      return { error: null };
    },
  }));
  const resHappyDeact = await makeManageAdminsHandler(depsHappyDeact, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", deactivatePayload),
  );
  assertEquals(resHappyDeact.status, 200);
  const bodyHappyDeact = await resHappyDeact.json();
  assertEquals(bodyHappyDeact.updated, true);
  assertEquals(bodyHappyDeact.is_active, false);
  assertEquals(callsHappyDeact, ["rpc:manage_admins_set_active_tx:false", "ban:876000h"]);

  // prevRow lookup error & missing row -> 500 UPDATE_FAILED, RPC & GoTrue never called
  for (const prevRowOverride of [
    { data: null, error: { message: "prev lookup failed" } },
    { data: null, error: null },
  ]) {
    const callsPrev: string[] = [];
    const depsPrev = createManageAdminsDeps(makeFakeManageAdminsSupabase({
      prevRowOverride,
      async rpcResult(fnName) {
        callsPrev.push(`rpc:${fnName}`);
        return { error: null };
      },
      async banImpl(_id, { ban_duration }) {
        callsPrev.push(`ban:${ban_duration}`);
        return { error: null };
      },
    }));
    const resPrev = await makeManageAdminsHandler(depsPrev, ["http://localhost:3000"])(
      makeJsonReq("http://localhost/fn", "POST", "tok-super", deactivatePayload),
    );
    assertEquals(resPrev.status, 500);
    assertEquals((await resPrev.json()).error.code, "UPDATE_FAILED");
    assertEquals(callsPrev, []);
  }

  // 1. GoTrue ban returns error -> DB revert AND GoTrue restore both succeed -> UPDATE_FAILED
  const calls1: string[] = [];
  const deps1 = createManageAdminsDeps(makeFakeManageAdminsSupabase({
    targetIsActive: true,
    async rpcResult(fnName, params) {
      calls1.push(`rpc:${fnName}:${String(params.p_is_active)}`);
      return { data: { previous_is_active: true }, error: null };
    },
    async banImpl(_id, { ban_duration }) {
      calls1.push(`ban:${ban_duration}`);
      if (calls1.filter((c) => c.startsWith("ban:")).length === 1) {
        return { error: { message: "gotrue unavailable" } };
      }
      return { error: null };
    },
  }));
  const res1 = await makeManageAdminsHandler(deps1, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", deactivatePayload),
  );
  assertEquals(res1.status, 500);
  const body1 = await res1.json();
  assertEquals(body1.error.code, "UPDATE_FAILED");
  assertEquals(body1.error.state_diverged, undefined);
  assertEquals(calls1, [
    "rpc:manage_admins_set_active_tx:false",
    "ban:876000h",
    "rpc:manage_admins_set_active_tx:true",
    "ban:none",
  ]);

  // GoTrue throws (e.g. timeout) and both restores succeed, honoring RPC previous_is_active (false overrides stale prevRow true)
  const callsTimeoutRestore: string[] = [];
  const depsTimeoutRestore = createManageAdminsDeps(makeFakeManageAdminsSupabase({
    targetIsActive: true,
    async rpcResult(_fnName, params) {
      callsTimeoutRestore.push(`rpc:${String(params.p_is_active)}`);
      return { data: { previous_is_active: false }, error: null };
    },
    async banImpl(_id, { ban_duration }) {
      callsTimeoutRestore.push(`ban:${ban_duration}`);
      if (callsTimeoutRestore.filter((c) => c.startsWith("ban:")).length === 1) {
        throw new Error("timeout after persist");
      }
      return { error: null };
    },
  }));
  const resTimeoutRestore = await makeManageAdminsHandler(depsTimeoutRestore, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", deactivatePayload),
  );
  assertEquals(resTimeoutRestore.status, 500);
  const bodyTimeoutRestore = await resTimeoutRestore.json();
  assertEquals(bodyTimeoutRestore.error.code, "UPDATE_FAILED");
  assertEquals(bodyTimeoutRestore.error.state_diverged, undefined);
  assertEquals(callsTimeoutRestore, ["rpc:false", "ban:876000h", "rpc:false", "ban:876000h"]);

  // Empty-message failures from GoTrue ("" error and throw new Error("")) trigger rollback and fail (never 200 OK)
  for (const mode of ["emptyError", "emptyThrow"] as const) {
    const callsEmptyBan: string[] = [];
    const depsEmptyBan = createManageAdminsDeps(makeFakeManageAdminsSupabase({
      targetIsActive: true,
      async rpcResult(_fnName, params) {
        callsEmptyBan.push(`rpc:${String(params.p_is_active)}`);
        return { data: { previous_is_active: true }, error: null };
      },
      async banImpl(_id, { ban_duration }) {
        callsEmptyBan.push(`ban:${ban_duration}`);
        if (callsEmptyBan.filter((c) => c.startsWith("ban:")).length === 1) {
          if (mode === "emptyThrow") throw new Error("");
          return { error: { message: "" } };
        }
        return { error: null };
      },
    }));
    const resEmptyBan = await makeManageAdminsHandler(depsEmptyBan, ["http://localhost:3000"])(
      makeJsonReq("http://localhost/fn", "POST", "tok-super", deactivatePayload),
    );
    assertEquals(resEmptyBan.status, 500);
    assertEquals((await resEmptyBan.json()).error.code, "UPDATE_FAILED");
    assertEquals(callsEmptyBan, ["rpc:false", "ban:876000h", "rpc:true", "ban:none"]);
  }

  // Empty-message DB errors on set_role, set_active, assign_coordinator, remove_coordinator all fail cleanly
  const depsEmptyDb = createManageAdminsDeps(makeFakeManageAdminsSupabase({
    targetIsActive: true,
    async rpcResult() {
      return { error: { message: "" } };
    },
    async banImpl() {
      return { error: null };
    },
  }));
  const emptyRoleRes = await makeManageAdminsHandler(depsEmptyDb, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", {
      action: "set_role",
      target_user_id: ACTORS["tok-admin"].id,
      role: "coordinator",
    }),
  );
  assertEquals(emptyRoleRes.status, 500);
  assertEquals((await emptyRoleRes.json()).error.code, "UPDATE_FAILED");
  const emptyActiveRes = await makeManageAdminsHandler(depsEmptyDb, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", deactivatePayload),
  );
  assertEquals(emptyActiveRes.status, 500);
  assertEquals((await emptyActiveRes.json()).error.code, "UPDATE_FAILED");
  const emptyAssignRes = await makeManageAdminsHandler(depsEmptyDb, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", {
      action: "assign_coordinator",
      coordinator_id: ACTORS["tok-coord"].id,
      competition_id: "hackathon",
    }),
  );
  assertEquals(emptyAssignRes.status, 400);
  assertEquals((await emptyAssignRes.json()).error.code, "ASSIGN_FAILED");
  const emptyRemoveRes = await makeManageAdminsHandler(depsEmptyDb, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", {
      action: "remove_coordinator",
      assignment_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    }),
  );
  assertEquals(emptyRemoveRes.status, 400);
  assertEquals((await emptyRemoveRes.json()).error.code, "REMOVE_FAILED");

  // 2a. GoTrue fails (2nd GoTrue restore succeeds) and DB revert returns { error } -> STATE_DIVERGED
  const calls2a: string[] = [];
  const deps2a = createManageAdminsDeps(makeFakeManageAdminsSupabase({
    targetIsActive: true,
    async rpcResult(_fnName, params) {
      calls2a.push(`rpc:${String(params.p_is_active)}`);
      if (calls2a.length === 1) return { data: { previous_is_active: true }, error: null };
      return { error: { message: "revert error" } };
    },
    async banImpl(_id, { ban_duration }) {
      calls2a.push(`ban:${ban_duration}`);
      if (calls2a.filter((c) => c.startsWith("ban:")).length === 1) {
        return { error: { message: "gotrue unavailable" } };
      }
      return { error: null };
    },
  }));
  const res2a = await makeManageAdminsHandler(deps2a, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", deactivatePayload),
  );
  assertEquals(res2a.status, 500);
  const body2a = await res2a.json();
  assertEquals(body2a.error.code, "STATE_DIVERGED");
  assertEquals(body2a.error.message, EXPECTED_DIVERGED_MSG);
  assertEquals(body2a.error.state_diverged, true);
  assertEquals(calls2a, ["rpc:false", "ban:876000h", "rpc:true", "ban:none"]);

  // 2b. GoTrue throws (2nd GoTrue restore succeeds) and DB revert throws -> STATE_DIVERGED
  const calls2b: string[] = [];
  const deps2b = createManageAdminsDeps(makeFakeManageAdminsSupabase({
    targetIsActive: true,
    async rpcResult(_fnName, params) {
      calls2b.push(`rpc:${String(params.p_is_active)}`);
      if (calls2b.length === 1) return { data: { previous_is_active: true }, error: null };
      throw new Error("db revert connection lost");
    },
    async banImpl(_id, { ban_duration }) {
      calls2b.push(`ban:${ban_duration}`);
      if (calls2b.filter((c) => c.startsWith("ban:")).length === 1) {
        throw new Error("gotrue network drop");
      }
      return { error: null };
    },
  }));
  const res2b = await makeManageAdminsHandler(deps2b, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", deactivatePayload),
  );
  assertEquals(res2b.status, 500);
  const body2b = await res2b.json();
  assertEquals(body2b.error.code, "STATE_DIVERGED");
  assertEquals(body2b.error.state_diverged, true);
  assertEquals(calls2b, ["rpc:false", "ban:876000h", "rpc:true", "ban:none"]);

  // 2c. GoTrue fails (2nd GoTrue restore succeeds) and DB revert throws -> STATE_DIVERGED
  const calls2c: string[] = [];
  const deps2c = createManageAdminsDeps(makeFakeManageAdminsSupabase({
    targetIsActive: true,
    async rpcResult(_fnName, params) {
      calls2c.push(`rpc:${String(params.p_is_active)}`);
      if (calls2c.length === 1) return { data: { previous_is_active: true }, error: null };
      throw new Error("revert threw");
    },
    async banImpl(_id, { ban_duration }) {
      calls2c.push(`ban:${ban_duration}`);
      if (calls2c.filter((c) => c.startsWith("ban:")).length === 1) {
        return { error: { message: "gotrue failed" } };
      }
      return { error: null };
    },
  }));
  const res2c = await makeManageAdminsHandler(deps2c, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", deactivatePayload),
  );
  assertEquals(res2c.status, 500);
  const body2c = await res2c.json();
  assertEquals(body2c.error.code, "STATE_DIVERGED");
  assertEquals(body2c.error.state_diverged, true);
  assertEquals(calls2c, ["rpc:false", "ban:876000h", "rpc:true", "ban:none"]);

  // 2d. GoTrue fails, DB revert succeeds, GoTrue restore returns { error } -> STATE_DIVERGED
  const calls2d: string[] = [];
  const deps2d = createManageAdminsDeps(makeFakeManageAdminsSupabase({
    targetIsActive: true,
    async rpcResult(_fnName, params) {
      calls2d.push(`rpc:${String(params.p_is_active)}`);
      return { data: { previous_is_active: true }, error: null };
    },
    async banImpl(_id, { ban_duration }) {
      calls2d.push(`ban:${ban_duration}`);
      if (calls2d.filter((c) => c.startsWith("ban:")).length === 1) {
        return { error: { message: "gotrue failed" } };
      }
      return { error: { message: "gotrue restore also failed" } };
    },
  }));
  const res2d = await makeManageAdminsHandler(deps2d, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", deactivatePayload),
  );
  assertEquals(res2d.status, 500);
  const body2d = await res2d.json();
  assertEquals(body2d.error.code, "STATE_DIVERGED");
  assertEquals(body2d.error.state_diverged, true);
  assertEquals(calls2d, ["rpc:false", "ban:876000h", "rpc:true", "ban:none"]);

  // 2e. GoTrue fails, DB revert succeeds, GoTrue restore throws -> STATE_DIVERGED
  const calls2e: string[] = [];
  const deps2e = createManageAdminsDeps(makeFakeManageAdminsSupabase({
    targetIsActive: true,
    async rpcResult(_fnName, params) {
      calls2e.push(`rpc:${String(params.p_is_active)}`);
      return { data: { previous_is_active: true }, error: null };
    },
    async banImpl(_id, { ban_duration }) {
      calls2e.push(`ban:${ban_duration}`);
      if (calls2e.filter((c) => c.startsWith("ban:")).length === 1) {
        return { error: { message: "gotrue failed" } };
      }
      throw new Error("gotrue restore timed out");
    },
  }));
  const res2e = await makeManageAdminsHandler(deps2e, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", deactivatePayload),
  );
  assertEquals(res2e.status, 500);
  const body2e = await res2e.json();
  assertEquals(body2e.error.code, "STATE_DIVERGED");
  assertEquals(body2e.error.state_diverged, true);
  assertEquals(calls2e, ["rpc:false", "ban:876000h", "rpc:true", "ban:none"]);

  // 3. DB mutation fails first (both deactivation and reactivation) -> GoTrue never called -> UPDATE_FAILED
  for (const p of [deactivatePayload, reactivatePayload]) {
    const calls3: string[] = [];
    const deps3 = createManageAdminsDeps(makeFakeManageAdminsSupabase({
      targetIsActive: !p.is_active,
      async rpcResult(_fnName, params) {
        calls3.push(`rpc:${String(params.p_is_active)}`);
        return { error: { message: "db lock error" } };
      },
      async banImpl(_id, { ban_duration }) {
        calls3.push(`ban:${ban_duration}`);
        return { error: null };
      },
    }));
    const res3 = await makeManageAdminsHandler(deps3, ["http://localhost:3000"])(
      makeJsonReq("http://localhost/fn", "POST", "tok-super", p),
    );
    assertEquals(res3.status, 500);
    const body3 = await res3.json();
    assertEquals(body3.error.code, "UPDATE_FAILED");
    assertEquals(body3.error.state_diverged, undefined);
    assertEquals(calls3, [`rpc:${String(p.is_active)}`]);
  }

  // 4. Reactivation: success, clean GoTrue rollback, and reactivation STATE_DIVERGED
  const calls4a: string[] = [];
  const deps4a = createManageAdminsDeps(makeFakeManageAdminsSupabase({
    targetIsActive: false,
    async rpcResult(_fnName, params) {
      calls4a.push(`rpc:${String(params.p_is_active)}`);
      return { data: { previous_is_active: false }, error: null };
    },
    async banImpl(_id, { ban_duration }) {
      calls4a.push(`ban:${ban_duration}`);
      return { error: null };
    },
  }));
  const res4a = await makeManageAdminsHandler(deps4a, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", reactivatePayload),
  );
  assertEquals(res4a.status, 200);
  const body4a = await res4a.json();
  assertEquals(body4a.updated, true);
  assertEquals(body4a.is_active, true);
  assertEquals(calls4a, ["rpc:true", "ban:none"]);

  const calls4b: string[] = [];
  const deps4b = createManageAdminsDeps(makeFakeManageAdminsSupabase({
    targetIsActive: false,
    async rpcResult(_fnName, params) {
      calls4b.push(`rpc:${String(params.p_is_active)}`);
      return { data: { previous_is_active: false }, error: null };
    },
    async banImpl(_id, { ban_duration }) {
      calls4b.push(`ban:${ban_duration}`);
      if (calls4b.filter((c) => c.startsWith("ban:")).length === 1) {
        return { error: { message: "unban failed" } };
      }
      return { error: null };
    },
  }));
  const res4b = await makeManageAdminsHandler(deps4b, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", reactivatePayload),
  );
  assertEquals(res4b.status, 500);
  const body4b = await res4b.json();
  assertEquals(body4b.error.code, "UPDATE_FAILED");
  assertEquals(body4b.error.state_diverged, undefined);
  assertEquals(calls4b, ["rpc:true", "ban:none", "rpc:false", "ban:876000h"]);

  const calls4c: string[] = [];
  const deps4c = createManageAdminsDeps(makeFakeManageAdminsSupabase({
    targetIsActive: false,
    async rpcResult(_fnName, params) {
      calls4c.push(`rpc:${String(params.p_is_active)}`);
      if (calls4c.length === 1) return { data: { previous_is_active: false }, error: null };
      return { error: { message: "revert failed" } };
    },
    async banImpl(_id, { ban_duration }) {
      calls4c.push(`ban:${ban_duration}`);
      if (calls4c.filter((c) => c.startsWith("ban:")).length === 1) {
        return { error: { message: "unban failed" } };
      }
      return { error: null };
    },
  }));
  const res4c = await makeManageAdminsHandler(deps4c, ["http://localhost:3000"])(
    makeJsonReq("http://localhost/fn", "POST", "tok-super", reactivatePayload),
  );
  assertEquals(res4c.status, 500);
  const body4c = await res4c.json();
  assertEquals(body4c.error.code, "STATE_DIVERGED");
  assertEquals(body4c.error.state_diverged, true);
  assertEquals(calls4c, ["rpc:true", "ban:none", "rpc:false", "ban:876000h"]);
});

Deno.test("create-registration, join-registration, submit-utr, and update-registration return 403 unless REGISTRATION_OPEN is exactly 'true'", async () => {
  const prevEnv = Deno.env.get("REGISTRATION_OPEN");
  const restoreEnv = () => {
    if (prevEnv === undefined) {
      Deno.env.delete("REGISTRATION_OPEN");
    } else {
      Deno.env.set("REGISTRATION_OPEN", prevEnv);
    }
  };

  const createHandler = makeCreateRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async createRegistrationRpc() {
        return { data: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }, error: null };
      },
      async sendEmail() {
        return { sent: false, status: "SKIPPED_UNCONFIGURED" };
      },
    },
    ["http://localhost:3000"],
  );
  const joinHandler = makeJoinRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async joinByCodeRpc() {
        return { data: { registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }, error: null };
      },
    },
    ["http://localhost:3000"],
  );
  let screenshotPrepCalls = 0;
  let screenshotAttachCalls = 0;
  const submitUtrHandler = makeSubmitUtrHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async submitUtrRpc() {
        return { data: { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }, error: null };
      },
      async prepareScreenshotUpload() {
        screenshotPrepCalls++;
        return { ok: true, path: "11111111-1111-4111-8111-111111111111/reg/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/p.webp", token: "t", signedUrl: "https://example.invalid/u" };
      },
      async attachScreenshotRpc() {
        screenshotAttachCalls++;
        return { data: { target_type: "registration" }, error: null };
      },
      async sendEmail() {
        return { sent: false, status: "SKIPPED_UNCONFIGURED" };
      },
    },
    ["http://localhost:3000"],
  );
  const updateHandler = makeUpdateRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async updateRegistrationRpc() {
        return { data: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }, error: null };
      },
    },
    ["http://localhost:3000"],
  );

  try {
    for (const mode of [undefined, "false", "TRUE"]) {
      if (mode === undefined) {
        Deno.env.delete("REGISTRATION_OPEN");
      } else {
        Deno.env.set("REGISTRATION_OPEN", mode);
      }

      for (const [name, fn, method, body] of [
        ["create-registration", createHandler, "POST", {}],
        ["join-registration", joinHandler, "POST", { pass_code: "TR27-ABCDE" }],
        ["submit-utr", submitUtrHandler, "POST", { registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", utr_number: "123456789012" }],
        ["submit-utr:prepare_upload", submitUtrHandler, "POST", { action: "prepare_upload", target_type: "registration", target_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", mime_type: "image/webp", size_bytes: 1024 }],
        ["submit-utr:attach_screenshot", submitUtrHandler, "POST", { action: "attach_screenshot", target_type: "registration", target_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", screenshot_path: "11111111-1111-4111-8111-111111111111/reg/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/p.webp" }],
        ["update-registration", updateHandler, "PATCH", { registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }],
      ] as const) {
        const res = await fn(makeJsonReq("http://localhost/fn", method, "tok-participant", body));
        assertEquals(res.status, 403, `${name} must return 403 when REGISTRATION_OPEN=${String(mode)}`);
        const json = await res.json();
        assertEquals(json.error.code, "REGISTRATION_CLOSED");
      }
      assertEquals(screenshotPrepCalls, 0);
      assertEquals(screenshotAttachCalls, 0);
    }

    Deno.env.set("REGISTRATION_OPEN", "true");

    // When REGISTRATION_OPEN === "true", requests pass the gate and reach handler validation (400 on minimal/empty body)
    const createOpen = await createHandler(makeJsonReq("http://localhost/fn", "POST", "tok-participant", {}));
    assertEquals(createOpen.status, 400);

    const joinOpen = await joinHandler(makeJsonReq("http://localhost/fn", "POST", "tok-participant", { pass_code: "" }));
    assertEquals(joinOpen.status, 400);

    const utrOpen = await submitUtrHandler(makeJsonReq("http://localhost/fn", "POST", "tok-participant", { registration_id: "bad", utr_number: "bad" }));
    assertEquals(utrOpen.status, 400);

    const updateOpen = await updateHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-participant", {}));
    assertEquals(updateOpen.status, 400);
  } finally {
    restoreEnv();
  }
});

Deno.test("submit-utr attach_screenshot forwards RPC params and maps SQLSTATE 22023/42501/P0002 to 400/403/404", async () => {
  const prevEnv = Deno.env.get("REGISTRATION_OPEN");
  try {
    Deno.env.set("REGISTRATION_OPEN", "true");
    let capturedParams: Record<string, unknown> | null = null;
    let nextError: { code?: string; message: string } = {
      code: "22023",
      message: "Verified payment screenshots cannot be modified",
    };

    const handler = makeSubmitUtrHandler(
      {
        authLookup,
        rateLimiter: allowLimiter,
        submitUtrRpc: async () => ({ data: null, error: null }),
        attachScreenshotRpc: async (params) => {
          capturedParams = params;
          return { data: null, error: nextError };
        },
        sendEmail: async () => ({ sent: false, status: "SKIPPED_UNCONFIGURED" }),
      },
      ["http://localhost:3000"],
    );

    const payload = {
      action: "attach_screenshot",
      target_type: "registration",
      target_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      screenshot_path:
        "11111111-1111-4111-8111-111111111111/reg/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/proof.webp",
    };

    const res400 = await handler(makeJsonReq("http://localhost/fn", "POST", "tok-participant", payload));
    assertEquals(res400.status, 400);
    const json400 = await res400.json();
    assertEquals(json400.error.code, "VALIDATION_ERROR");
    assertEquals(json400.error.message, "Verified payment screenshots cannot be modified");
    assertEquals(capturedParams, {
      p_user_id: "11111111-1111-4111-8111-111111111111",
      p_target_type: "registration",
      p_target_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      p_screenshot_path: payload.screenshot_path,
    });

    nextError = { code: "42501", message: "Forbidden" };
    const res403 = await handler(makeJsonReq("http://localhost/fn", "POST", "tok-participant", payload));
    assertEquals(res403.status, 403);

    nextError = { code: "P0002", message: "Not found" };
    const res404 = await handler(makeJsonReq("http://localhost/fn", "POST", "tok-participant", payload));
    assertEquals(res404.status, 404);
  } finally {
    if (prevEnv === undefined) {
      Deno.env.delete("REGISTRATION_OPEN");
    } else {
      Deno.env.set("REGISTRATION_OPEN", prevEnv);
    }
  }
});

Deno.test("manage-competitions lets admin/super_admin toggle registration_status and DB gate overrides env", async () => {
  let dbRegOpen = false;
  let auditCalls = 0;

  const compHandler = makeManageCompetitionsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async listCatalog() {
        return {
          competitions: [],
          accommodationPlans: [],
          pricingSettings: { id: "default", first_team_fee_inr: 250, repeat_team_fee_inr: 100, registration_open: dbRegOpen },
          error: null,
        };
      },
      async updateCompetition(id, updates) {
        return { data: { id, ...updates }, error: null };
      },
      async updateAccommodationPlan(id, updates) {
        return { data: { id, ...updates }, error: null };
      },
      async updateRegistrationOpen(nextOpen) {
        dbRegOpen = nextOpen;
        return { data: { id: "default", registration_open: dbRegOpen }, error: null, audited: false };
      },
      async writeAuditLog() {
        auditCalls += 1;
      },
    },
    ["http://localhost:3000"],
  );

  // Participant rejected
  assertEquals(
    (await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-participant", { target: "registration_status", registration_open: true }))).status,
    403,
  );
  // Non-boolean rejected
  assertEquals(
    (await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-admin", { target: "registration_status", registration_open: "true" }))).status,
    400,
  );

  const createHandler = makeCreateRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      checkRegistrationOpen: async () => dbRegOpen,
      createRegistrationRpc: async () => ({ data: { id: "reg-1" }, error: null }),
      sendEmail: async () => ({ sent: false, status: "SKIPPED_UNCONFIGURED" }),
    },
    ["http://localhost:3000"],
  );

  // Closed in DB -> blocked even if env is unset
  const closedRes = await createHandler(makeJsonReq("http://localhost/fn", "POST", "tok-participant", {}));
  assertEquals(closedRes.status, 403);

  // Admin opens registration -> create-registration advances past gate to validation (400)
  const openToggle = await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-admin", { target: "registration_status", registration_open: true }));
  assertEquals(openToggle.status, 200);
  const openJson = await openToggle.json();
  assertEquals(openJson.pricing_settings.registration_open, true);
  assertEquals(dbRegOpen, true);
  assertEquals(auditCalls, 1);

  const openRes = await createHandler(makeJsonReq("http://localhost/fn", "POST", "tok-participant", {}));
  assertEquals(openRes.status, 400);

  // portal_gates supports independent signup_open / signin_open / prizes_visible updates
  let signupOpenState = true;
  let signinOpenState = true;
  let prizesVisibleState = false;
  const portalGatesHandler = makeManageCompetitionsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async listCatalog() {
        return { competitions: [], accommodationPlans: [], error: null };
      },
      async updateCompetition(id, updates) {
        return { data: { id, ...updates }, error: null };
      },
      async updateAccommodationPlan(id, updates) {
        return { data: { id, ...updates }, error: null };
      },
      async updatePortalGates(gates) {
        if (typeof gates.signup_open === "boolean") signupOpenState = gates.signup_open;
        if (typeof gates.signin_open === "boolean") signinOpenState = gates.signin_open;
        if (typeof gates.prizes_visible === "boolean") prizesVisibleState = gates.prizes_visible;
        return {
          data: {
            id: "default",
            registration_open: dbRegOpen,
            signup_open: signupOpenState,
            signin_open: signinOpenState,
            prizes_visible: prizesVisibleState,
          },
          error: null,
          audited: false,
        };
      },
      async writeAuditLog() { },
    },
    ["http://localhost:3000"],
  );

  const authToggleRes = await portalGatesHandler(
    makeJsonReq("http://localhost/fn", "PATCH", "tok-admin", {
      target: "portal_gates",
      signup_open: false,
      signin_open: false,
      prizes_visible: true,
    }),
  );
  assertEquals(authToggleRes.status, 200);
  const authToggleJson = await authToggleRes.json();
  assertEquals(authToggleJson.pricing_settings.signup_open, false);
  assertEquals(authToggleJson.pricing_settings.signin_open, false);
  assertEquals(authToggleJson.pricing_settings.prizes_visible, true);

  const badPrizesToggle = await portalGatesHandler(
    makeJsonReq("http://localhost/fn", "PATCH", "tok-admin", { target: "portal_gates", prizes_visible: "yes" }),
  );
  assertEquals(badPrizesToggle.status, 400);
});

Deno.test("join-registration DELETE allows team leader to remove unverified members only and blocks verified removal", async () => {
  const deletedScreenshots: string[] = [];
  const regId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const verifiedMemberId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const pendingMemberId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const leaderId = ACTORS["tok-participant"].id;

  const handler = makeJoinRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      isRegistrationOpen: () => true,
      async joinByCodeRpc() {
        return { data: { registration_id: regId }, error: null };
      },
      async removeTeamMemberRpc({ p_actor_id, p_registration_id, p_member_id }) {
        if (p_actor_id !== leaderId) {
          return {
            data: null,
            error: { code: "42501", message: "Forbidden: only the team leader can remove members from this team" },
          };
        }
        if (p_registration_id === regId && p_member_id === verifiedMemberId) {
          return {
            data: null,
            error: { code: "22023", message: "Verified team members cannot be removed by the team leader." },
          };
        }
        if (p_registration_id === regId && p_member_id === pendingMemberId) {
          return {
            data: {
              registration_id: regId,
              removed_member_id: pendingMemberId,
              previous_payment_status: "REJECTED",
              screenshot_path: `${leaderId}/member/${pendingMemberId}/proof.webp`,
              occupied_slots: 2,
              team_size: 3,
            },
            error: null,
          };
        }
        return { data: null, error: { code: "P0002", message: "Team member not found" } };
      },
      async removeScreenshot(path) {
        deletedScreenshots.push(path);
      },
    },
    ["http://localhost:3000"],
  );

  // Invalid UUIDs fail validation
  const badRes = await handler(
    makeJsonReq("http://localhost/fn", "DELETE", "tok-participant", { registration_id: "bad", member_id: pendingMemberId }),
  );
  assertEquals(badRes.status, 400);

  // Non-leader cannot remove members
  const otherRes = await handler(
    makeJsonReq("http://localhost/fn", "DELETE", "tok-other", { registration_id: regId, member_id: pendingMemberId }),
  );
  assertEquals(otherRes.status, 403);

  // Leader cannot remove a VERIFIED member
  const verifiedRes = await handler(
    makeJsonReq("http://localhost/fn", "DELETE", "tok-participant", { registration_id: regId, member_id: verifiedMemberId }),
  );
  assertEquals(verifiedRes.status, 400);

  // Leader CAN remove an unverified member and cleans up storage path
  const okRes = await handler(
    makeJsonReq("http://localhost/fn", "DELETE", "tok-participant", { registration_id: regId, member_id: pendingMemberId }),
  );
  assertEquals(okRes.status, 200);
  const okJson = await okRes.json();
  assertEquals(okJson.removed.removed_member_id, pendingMemberId);
  assertEquals(okJson.removed.screenshot_path, undefined);
  assertEquals(deletedScreenshots.length, 1);
});

Deno.test("join-registration preview returns safe matching team suggestions and bank payment_details", async () => {
  const handler = makeJoinRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      isRegistrationOpen: () => true,
      async previewByCodeRpc({ p_pass_code }) {
        return {
          data: [
            {
              registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
              pass_code: p_pass_code,
              team_name: "Rocket Squad",
              leader_name: "Leader One",
              competition_title: "The Limited-AI Hackathon",
              team_size: 4,
              occupied_slots: 1,
              remaining_slots: 3,
              your_fee_inr: 250,
              already_joined: false,
              is_leader: false,
              can_join: true,
            },
          ],
          error: null,
        };
      },
      async joinByCodeRpc() {
        return {
          data: {
            role: "member",
            registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            member_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            pass_code: "TR27-D0FB33424F",
            fee_inr: 250,
            payment_status: "PENDING_PAYMENT",
          },
          error: null,
        };
      },
      async getPaymentSettings() {
        return { bank_name: "State Bank of India", account_number: "112233445566", ifsc_code: "SBIN0001234" };
      },
      async getRegistrationSummary() {
        return { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", team_name: "Rocket Squad", primary_arena_id: "hackathon" };
      },
    },
    ["http://localhost:3000"],
  );

  const prevRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", { action: "preview", pass_code: "TR27-D0FB33424F" }),
  );
  assertEquals(prevRes.status, 200);
  const prevJson = await prevRes.json();
  assertEquals(prevJson.matches.length, 1);
  assertEquals(prevJson.matches[0].team_name, "Rocket Squad");
  assertEquals(prevJson.payment_details.bank_name, "State Bank of India");

  const joinRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", { pass_code: "TR27-D0FB33424F" }),
  );
  assertEquals(joinRes.status, 200);
  const joinJson = await joinRes.json();
  assertEquals(joinJson.membership.team_name, "Rocket Squad");
  assertEquals(joinJson.payment_details.account_number, "112233445566");
});

Deno.test("join-registration and create-registration return 400 when user already joined or registered in the same event", async () => {
  const joinHandler = makeJoinRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      isRegistrationOpen: () => true,
      async joinByCodeRpc() {
        return {
          data: null,
          error: {
            code: "22023",
            message: "You are already registered or part of a team for The Limited-AI Hackathon. You cannot join another team for the same event.",
          },
        };
      },
    },
    ["http://localhost:3000"],
  );

  const joinDupRes = await joinHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", { pass_code: "TR27-OTHER99" }),
  );
  assertEquals(joinDupRes.status, 400);
  const joinDupJson = await joinDupRes.json();
  assertMatch(joinDupJson.error.message, /already registered or part of a team/i);

  const createHandler = makeCreateRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      isRegistrationOpen: () => true,
      async createRegistrationRpc() {
        return {
          data: null,
          error: {
            code: "22023",
            message: "You are already registered or part of a team for The Limited-AI Hackathon. You cannot register again for the same event.",
          },
        };
      },
      async sendEmail() {
        return { sent: false, status: "SKIPPED_UNCONFIGURED" };
      },
    },
    ["http://localhost:3000"],
  );

  const createDupRes = await createHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      full_name: "Participant One",
      roll_number: "24101",
      phone: "9876543210",
      college: "Bhagalpur College of Engineering, Bhagalpur",
      branch: "CSE",
      year_of_study: "3rd Year",
      team_name: "New Team",
      primary_arena_id: "hackathon",
      team_size: 2,
      additional_arena_ids: [],
      accommodation_id: "none",
    }),
  );
  assertEquals(createDupRes.status, 400);
  const createDupJson = await createDupRes.json();
  assertMatch(createDupJson.error.message, /already registered or part of a team/i);
});

Deno.test("create-registration, update-registration, and join-registration validate accommodation_days (1..7) and support preview/PATCH stay updates", async () => {
  let capturedCreateRpc: Record<string, unknown> | null = null;
  let capturedUpdateRpc: Record<string, unknown> | null = null;
  let capturedJoinRpc: Record<string, unknown> | null = null;
  let capturedUpdateMemberRpc: Record<string, unknown> | null = null;

  const createHandler = makeCreateRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      isRegistrationOpen: () => true,
      async createRegistrationRpc(params) {
        capturedCreateRpc = params;
        return {
          data: {
            id: "reg-days-1",
            pass_code: "TR27-DAYS01",
            team_size: params.p_team_size,
            accommodation_id: params.p_accommodation_id,
            accommodation_days: params.p_accommodation_days,
            computed_total_inr: 775,
          },
          error: null,
        };
      },
      async sendEmail() {
        return { sent: false, status: "SKIPPED_UNCONFIGURED" };
      },
    },
    ["http://localhost:3000"],
  );

  // Reject accommodation_days out of 1..7 bounds
  const badDaysRes = await createHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      full_name: "Leader",
      roll_number: "24101",
      phone: "9876543210",
      college: "BCE",
      branch: "CSE",
      year_of_study: "3rd Year",
      team_name: "Team Days",
      primary_arena_id: "hackathon",
      team_size: 4,
      accommodation_id: "both",
      accommodation_days: 9,
    }),
  );
  assertEquals(badDaysRes.status, 400);

  // Valid team registration forwards p_accommodation_days: 3
  const okCreateRes = await createHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      full_name: "Leader",
      roll_number: "24101",
      phone: "9876543210",
      college: "BCE",
      branch: "CSE",
      year_of_study: "3rd Year",
      team_name: "Team Days",
      primary_arena_id: "hackathon",
      team_size: 4,
      accommodation_id: "both",
      accommodation_days: 3,
    }),
  );
  assertEquals(okCreateRes.status, 201);
  assertEquals(capturedCreateRpc?.["p_accommodation_days"], 3);

  const updateHandler = makeUpdateRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      isRegistrationOpen: () => true,
      async updateRegistrationRpc(params) {
        capturedUpdateRpc = params;
        return {
          data: {
            id: params.p_registration_id,
            accommodation_id: params.p_accommodation_id,
            accommodation_days: params.p_accommodation_days,
          },
          error: null,
        };
      },
    },
    ["http://localhost:3000"],
  );

  const okUpdateRes = await updateHandler(
    makeJsonReq("http://localhost/fn", "PATCH", "tok-participant", {
      registration_id: "11111111-1111-4111-8111-111111111119",
      full_name: "Leader",
      roll_number: "24101",
      phone: "9876543210",
      college: "BCE",
      branch: "CSE",
      year_of_study: "3rd Year",
      team_name: "Team Days",
      primary_arena_id: "hackathon",
      team_size: 4,
      accommodation_id: "none",
      accommodation_days: 5,
    }),
  );
  assertEquals(okUpdateRes.status, 200);
  // Forced back to 1 when accommodation_id is none
  assertEquals(capturedUpdateRpc?.["p_accommodation_days"], 1);

  const joinHandler = makeJoinRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      isRegistrationOpen: () => true,
      async previewByCodeRpc() {
        return {
          data: [{ registration_id: "reg-1", pass_code: "TR27-TEAM99", your_event_fee_inr: 250, your_fee_inr: 250, can_join: true }],
          error: null,
        };
      },
      async getAccommodationPlans() {
        return [{ id: "lodging", name: "Campus Lodging Only", price_per_person_inr: 50, is_active: true }];
      },
      async joinByCodeRpc(params) {
        capturedJoinRpc = params;
        return {
          data: {
            member_id: "mem-1",
            registration_id: "reg-1",
            pass_code: "TR27-TEAM99",
            accommodation_id: params.p_accommodation_id,
            accommodation_days: params.p_accommodation_days,
            event_fee_snapshot_inr: 250,
            accommodation_fee_snapshot_inr: 200,
            fee_inr: 450,
          },
          error: null,
        };
      },
      async updateMemberStayRpc(params) {
        capturedUpdateMemberRpc = params;
        return {
          data: {
            member_id: params.p_member_id,
            accommodation_id: params.p_accommodation_id,
            accommodation_days: params.p_accommodation_days,
            event_fee_snapshot_inr: 250,
            accommodation_fee_snapshot_inr: 350,
            fee_inr: 600,
          },
          error: null,
        };
      },
    },
    ["http://localhost:3000"],
  );

  const previewRes = await joinHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-other", { action: "preview", pass_code: "TR27-TEAM99" }),
  );
  assertEquals(previewRes.status, 200);
  const previewJson = await previewRes.json();
  assertEquals(previewJson.accommodation_plans.length, 1);

  const badJoinDaysRes = await joinHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-other", {
      pass_code: "TR27-TEAM99",
      accommodation_id: "lodging",
      accommodation_days: 0,
    }),
  );
  assertEquals(badJoinDaysRes.status, 400);

  const okJoinRes = await joinHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-other", {
      pass_code: "TR27-TEAM99",
      accommodation_id: "lodging",
      accommodation_days: 4,
    }),
  );
  assertEquals(okJoinRes.status, 200);
  assertEquals(capturedJoinRpc?.["p_accommodation_id"], "lodging");
  assertEquals(capturedJoinRpc?.["p_accommodation_days"], 4);

  const okPatchStayRes = await joinHandler(
    makeJsonReq("http://localhost/fn", "PATCH", "tok-other", {
      member_id: "22222222-2222-4222-8222-222222222229",
      accommodation_id: "both",
      accommodation_days: 2,
    }),
  );
  assertEquals(okPatchStayRes.status, 200);
  assertEquals(capturedUpdateMemberRpc?.["p_accommodation_id"], "both");
  assertEquals(capturedUpdateMemberRpc?.["p_accommodation_days"], 2);
});

Deno.test("create-registration and update-registration enforce accommodation_payment_mode, leader flags, and block client fee tampering", async () => {
  let lastCreateParams: Record<string, unknown> | null = null;
  let lastUpdateParams: Record<string, unknown> | null = null;

  const createHandler = makeCreateRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      isRegistrationOpen: () => true,
      async createRegistrationRpc(params) {
        lastCreateParams = params;
        return {
          data: {
            id: "11111111-1111-4111-8111-111111111111",
            pass_code: "TR27-ACCOM1",
            accommodation_payment_mode: params.p_accommodation_payment_mode,
            leader_wants_mess: params.p_leader_wants_mess,
            leader_wants_stay: params.p_leader_wants_stay,
            computed_total_inr: 250,
          },
          error: null,
        };
      },
      async sendEmail() {
        return { sent: false, status: "SKIPPED_UNCONFIGURED" };
      },
    },
    ["http://localhost:3000"],
  );

  // Tampering with leader_accommodation_fee_inr is rejected
  const tamperRes = await createHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      full_name: "Participant One",
      roll_number: "24101",
      phone: "9876543210",
      college: "Bhagalpur College of Engineering",
      branch: "CSE",
      year_of_study: "3rd Year",
      team_name: "Alpha Bots",
      primary_arena_id: "hackathon",
      team_size: 3,
      additional_arena_ids: [],
      accommodation_payment_mode: "individual",
      leader_wants_mess: false,
      leader_wants_stay: false,
      leader_accommodation_fee_inr: 0,
    }),
  );
  assertEquals(tamperRes.status, 400);

  // Invalid mode is rejected
  const badModeRes = await createHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      full_name: "Participant One",
      roll_number: "24101",
      phone: "9876543210",
      college: "Bhagalpur College of Engineering",
      branch: "CSE",
      year_of_study: "3rd Year",
      team_name: "Alpha Bots",
      primary_arena_id: "hackathon",
      team_size: 3,
      additional_arena_ids: [],
      accommodation_payment_mode: "split",
      leader_wants_mess: true,
      leader_wants_stay: false,
    }),
  );
  assertEquals(badModeRes.status, 400);

  // Valid individual mode with both flags false forwards server params & derives accommodation_id = "none"
  const okCreateRes = await createHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      full_name: "Participant One",
      roll_number: "24101",
      phone: "9876543210",
      college: "Bhagalpur College of Engineering",
      branch: "CSE",
      year_of_study: "3rd Year",
      team_name: "Alpha Bots",
      primary_arena_id: "hackathon",
      team_size: 3,
      additional_arena_ids: [],
      accommodation_payment_mode: "individual",
      leader_wants_mess: false,
      leader_wants_stay: false,
    }),
  );
  assertEquals(okCreateRes.status, 201);
  assertEquals(lastCreateParams?.["p_accommodation_payment_mode"], "individual");
  assertEquals(lastCreateParams?.["p_leader_wants_mess"], false);
  assertEquals(lastCreateParams?.["p_leader_wants_stay"], false);
  assertEquals(lastCreateParams?.["p_accommodation_id"], "none");

  const updateHandler = makeUpdateRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      isRegistrationOpen: () => true,
      async updateRegistrationRpc(params) {
        lastUpdateParams = params;
        return {
          data: {
            id: params.p_registration_id,
            accommodation_payment_mode: params.p_accommodation_payment_mode,
            leader_wants_mess: params.p_leader_wants_mess,
            leader_wants_stay: params.p_leader_wants_stay,
          },
          error: null,
        };
      },
    },
    ["http://localhost:3000"],
  );

  const okUpdateRes = await updateHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      full_name: "Participant One",
      roll_number: "24101",
      phone: "9876543210",
      college: "Bhagalpur College of Engineering",
      branch: "CSE",
      year_of_study: "3rd Year",
      team_name: "Alpha Bots",
      primary_arena_id: "hackathon",
      team_size: 3,
      additional_arena_ids: [],
      accommodation_payment_mode: "team",
      leader_wants_mess: true,
      leader_wants_stay: true,
    }),
  );
  assertEquals(okUpdateRes.status, 200);
  assertEquals(lastUpdateParams?.["p_accommodation_payment_mode"], "team");
  assertEquals(lastUpdateParams?.["p_leader_wants_mess"], true);
  assertEquals(lastUpdateParams?.["p_leader_wants_stay"], true);
  assertEquals(lastUpdateParams?.["p_accommodation_id"], "both");
});

Deno.test("join-registration forwards per-member wants_mess/wants_stay and enforces own-row-only accommodation updates", async () => {
  let lastJoinParams: Record<string, unknown> | null = null;
  let lastAccomUpdateParams: Record<string, unknown> | null = null;

  const handler = makeJoinRegistrationHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      isRegistrationOpen: () => true,
      async joinByCodeRpc(params: Record<string, unknown>) {
        lastJoinParams = params;
        return {
          data: {
            id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            fee_inr: 250,
            wants_mess: params.p_wants_mess,
            wants_stay: params.p_wants_stay,
            accommodation_fee_inr: 50,
            accommodation_payment_status: "pending",
          },
          error: null,
        };
      },
      async updateMemberAccommodationRpc(params: Record<string, unknown>) {
        lastAccomUpdateParams = params;
        if (params.p_actor_id !== ACTORS["tok-participant"].id) {
          return {
            data: null,
            error: { code: "42501", message: "Forbidden: each member can only update their own stay/mess choice." },
          };
        }
        return {
          data: {
            target_type: "member",
            member_id: params.p_member_id,
            registration_id: params.p_registration_id,
            wants_mess: params.p_wants_mess,
            wants_stay: params.p_wants_stay,
            accommodation_fee_inr: 175,
            accommodation_payment_status: "pending",
          },
          error: null,
        };
      },
    } as unknown as Parameters<typeof makeJoinRegistrationHandler>[0],
    ["http://localhost:3000"],
  );

  const joinRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      pass_code: "TR27-ACCOM1",
      wants_mess: false,
      wants_stay: true,
    }),
  );
  assertEquals(joinRes.status, 200);
  assertEquals(lastJoinParams?.["p_wants_mess"], false);
  assertEquals(lastJoinParams?.["p_wants_stay"], true);

  // Other user trying to change member's stay/mess choice is forbidden (403)
  const otherRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-other", {
      action: "update_accommodation",
      registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      member_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      wants_mess: true,
      wants_stay: true,
    }),
  );
  assertEquals(otherRes.status, 403);

  // Member updating their own choice succeeds (200)
  const ownRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      action: "update_accommodation",
      registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      member_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      wants_mess: true,
      wants_stay: true,
    }),
  );
  assertEquals(ownRes.status, 200);
  assertEquals(lastAccomUpdateParams?.["p_wants_mess"], true);
  assertEquals(lastAccomUpdateParams?.["p_wants_stay"], true);
});

Deno.test("submit-utr and verify-payment handle separate individual accommodation UTRs, RBAC, amount checks, and rejections", async () => {
  const submitHandler = makeSubmitUtrHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      isRegistrationOpen: () => true,
      async submitUtrRpc() {
        return { data: null, error: null };
      },
      async submitAccommodationUtrRpc(params: Record<string, unknown>) {
        if (params.p_user_id !== ACTORS["tok-participant"].id) {
          return { data: null, error: { code: "42501", message: "Forbidden: you do not own this membership record" } };
        }
        if (params.p_target_id === "dddddddd-dddd-4ddd-8ddd-dddddddddddd") {
          return { data: null, error: { code: "22023", message: "No accommodation payment is required for this membership" } };
        }
        return {
          data: {
            target_type: params.p_target_type,
            member_id: params.p_target_id,
            registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            pass_code: "TR27-ACCOM1",
            fee_inr: 125,
            accommodation_payment_status: "submitted",
            utr_number: params.p_utr_number,
          },
          error: null,
        };
      },
      async sendEmail() {
        return { sent: true, status: "SENT" };
      },
    } as unknown as Parameters<typeof makeSubmitUtrHandler>[0],
    ["http://localhost:3000"],
  );

  // Client cannot supply accommodation_fee_inr
  const tamperAccomRes = await submitHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      action: "submit_accommodation_utr",
      target_type: "member",
      target_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      utr_number: "998877665544",
      accommodation_fee_inr: 1,
    }),
  );
  assertEquals(tamperAccomRes.status, 400);

  // Non-owner cannot submit accommodation UTR for another member
  const forbiddenRes = await submitHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-other", {
      action: "submit_accommodation_utr",
      target_type: "member",
      target_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      utr_number: "998877665544",
    }),
  );
  assertEquals(forbiddenRes.status, 403);

  // Zero-fee (not_required) returns 400
  const zeroFeeRes = await submitHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      action: "submit_accommodation_utr",
      target_type: "member",
      target_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      utr_number: "998877665544",
    }),
  );
  assertEquals(zeroFeeRes.status, 400);

  // Valid member accommodation UTR returns 201
  const okSubmitRes = await submitHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      action: "submit_accommodation_utr",
      target_type: "member",
      target_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      utr_number: "998877665544",
    }),
  );
  assertEquals(okSubmitRes.status, 201);

  const verifyHandler = makeVerifyPaymentHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async verifyPaymentRpc() {
        return { data: null, error: null };
      },
      async verifyAccommodationPaymentRpc(params: Record<string, unknown>) {
        if (params.p_decision === "VERIFIED" && params.p_confirmed_amount_inr !== 125) {
          return { data: null, error: { code: "22023", message: "Confirmed bank amount does not match expected amount (125)" } };
        }
        return {
          data: {
            target_type: params.p_target_type,
            member_id: params.p_target_id,
            registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            pass_code: "TR27-ACCOM1",
            fee_inr: 125,
            accommodation_payment_status: params.p_decision === "VERIFIED" ? "verified" : "rejected",
            rejection_reason: params.p_rejection_reason,
            verified_at: "2026-12-07T18:00:00Z",
          },
          error: null,
        };
      },
      async fetchPaymentOwnerContext() {
        return null;
      },
      async sendEmail() {
        return { sent: true, status: "SENT" };
      },
    } as unknown as Parameters<typeof makeVerifyPaymentHandler>[0],
    ["http://localhost:3000"],
  );

  // Coordinator cannot verify accommodation payment
  const coordRes = await verifyHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-coord", {
      payment_kind: "accommodation",
      target_type: "member",
      target_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      decision: "VERIFIED",
      confirmed_amount_inr: 125,
    }),
  );
  assertEquals(coordRes.status, 403);

  // Mismatched confirmed amount returns 400
  const mismatchRes = await verifyHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-admin", {
      payment_kind: "accommodation",
      target_type: "member",
      target_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      decision: "VERIFIED",
      confirmed_amount_inr: 50,
    }),
  );
  assertEquals(mismatchRes.status, 400);

  // Admin verify with matching amount returns 200
  const verifiedRes = await verifyHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-admin", {
      payment_kind: "accommodation",
      target_type: "member",
      target_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      decision: "VERIFIED",
      confirmed_amount_inr: 125,
    }),
  );
  assertEquals(verifiedRes.status, 200);

  // Admin reject preserves rejected status
  const rejectedRes = await verifyHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-admin", {
      payment_kind: "accommodation",
      target_type: "member",
      target_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      decision: "REJECTED",
      rejection_reason: "UTR not found in bank statement",
    }),
  );
  assertEquals(rejectedRes.status, 200);
  const rejectedJson = await rejectedRes.json();
  assertEquals(rejectedJson.accommodation_payment.accommodation_payment_status, "rejected");

  // Accommodation VERIFIED/REJECTED triggers email notification and swallows email send failures safely
  const sentSubjects: string[] = [];
  let shouldThrowOnEmail = false;
  const emailVerifyHandler = makeVerifyPaymentHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async verifyPaymentRpc() {
        return { data: null, error: null };
      },
      async verifyAccommodationPaymentRpc(params: Record<string, unknown>) {
        return {
          data: {
            target_type: params.p_target_type,
            member_id: params.p_target_id,
            registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            pass_code: "TR27-ACCOM1",
            fee_inr: 125,
            accommodation_payment_status: params.p_decision === "VERIFIED" ? "verified" : "rejected",
            rejection_reason: params.p_rejection_reason,
            verified_at: "2026-12-07T18:05:00Z",
          },
          error: null,
        };
      },
      async fetchPaymentOwnerContext() {
        return { pass_code: "TR27-ACCOM1", full_name: "Leader One", email: "leader@example.com" };
      },
      async fetchMemberOwnerContext() {
        return {
          registration_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          pass_code: "TR27-ACCOM1",
          full_name: "Member One",
          email: "member@example.com",
        };
      },
      async sendEmail(opts) {
        if (shouldThrowOnEmail) throw new Error("resend_down");
        sentSubjects.push(`${opts.eventType}:${opts.recipientEmail}:${opts.subject}`);
        return { sent: true, status: "SENT" };
      },
    },
    ["http://localhost:3000"],
  );

  const accomEmailVerified = await emailVerifyHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-admin", {
      payment_kind: "accommodation",
      target_type: "member",
      target_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      decision: "VERIFIED",
      confirmed_amount_inr: 125,
    }),
  );
  assertEquals(accomEmailVerified.status, 200);
  const accomEmailVerifiedJson = await accomEmailVerified.json();
  assertEquals(accomEmailVerifiedJson.notification.status, "SENT");
  assertEquals(sentSubjects[0]?.startsWith("PAYMENT_VERIFIED:member@example.com:"), true);

  shouldThrowOnEmail = true;
  const accomEmailFailure = await emailVerifyHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-admin", {
      payment_kind: "accommodation",
      target_type: "leader",
      target_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      decision: "REJECTED",
      rejection_reason: "Invalid reference",
    }),
  );
  assertEquals(accomEmailFailure.status, 200);
  const accomEmailFailureJson = await accomEmailFailure.json();
  assertEquals(accomEmailFailureJson.accommodation_payment.accommodation_payment_status, "rejected");
  assertEquals(accomEmailFailureJson.notification.status, "FAILED");
});

Deno.test("gate_staff is allowed on verify-pass lookup/checkin across all passes & checkpoints, denied 403 on list and all other privileged Edge Functions", async () => {
  let insertedBy: string | null = null;
  let coordLookupCalls = 0;
  let listBatchCalls = 0;
  let conflictNextInsert = false;
  const storedCheckins: Record<string, unknown>[] = [];

  const verifiedRow = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    pass_code: "TR27-AABBCCDDEE",
    full_name: "Test Leader",
    roll_number: "24CSE01",
    college: "BCE Bhagalpur",
    team_name: "RoboSquad",
    team_size: 2,
    status: "VERIFIED",
    accommodation_id: "both",
    accommodation_days: 2,
    accommodation_payment_mode: "team",
    leader_accommodation_payment_status: "verified",
    primary_arena_id: "robowar",
    primary_competition: { id: "robowar", title: "RoboWar" },
    accommodation_plan: { id: "both", name: "Complete Stay" },
    arenas: [{ competition_id: "robowar", is_primary: true, competition: { id: "robowar", title: "RoboWar" } }],
  };

  const hackathonRow = {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    pass_code: "TR27-1122334455",
    full_name: "Hack Leader",
    roll_number: "24CSE02",
    college: "BCE Bhagalpur",
    team_name: "HackSquad",
    team_size: 1,
    status: "VERIFIED",
    accommodation_id: "none",
    accommodation_days: 0,
    accommodation_payment_mode: "team",
    leader_accommodation_payment_status: "not_required",
    primary_arena_id: "hackathon",
    primary_competition: { id: "hackathon", title: "The Limited-AI Hackathon" },
    accommodation_plan: null,
    arenas: [{ competition_id: "hackathon", is_primary: true, competition: { id: "hackathon", title: "The Limited-AI Hackathon" } }],
  };

  const unverifiedRow = {
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    pass_code: "TR27-0000000000",
    full_name: "Pending Leader",
    roll_number: "24CSE03",
    college: "BCE Bhagalpur",
    team_name: "",
    team_size: 1,
    status: "PENDING_PAYMENT",
    accommodation_id: "none",
    accommodation_days: 0,
    accommodation_payment_mode: "team",
    leader_accommodation_payment_status: "not_required",
    primary_arena_id: "hackathon",
    primary_competition: { id: "hackathon", title: "The Limited-AI Hackathon" },
    accommodation_plan: null,
    arenas: [{ competition_id: "hackathon", is_primary: true, competition: { id: "hackathon", title: "The Limited-AI Hackathon" } }],
  };

  const verifyPassHandler = makeVerifyPassHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async getCoordinatorCompetitions() {
        coordLookupCalls += 1;
        return ["hackathon"];
      },
      async fetchVerifiedRegistrationsBatch(offset) {
        listBatchCalls += 1;
        return { rows: offset === 0 ? [verifiedRow, hackathonRow] : [], error: false };
      },
      async fetchPassCheckinsBatch() {
        return { rows: [...storedCheckins], error: false };
      },
      async lookupRegistrationByPassCode(passCode) {
        if (passCode === "TR27-AABBCCDDEE") return { data: verifiedRow, error: false };
        if (passCode === "TR27-1122334455") return { data: hackathonRow, error: false };
        if (passCode === "TR27-0000000000") return { data: unverifiedRow, error: false };
        return { data: null, error: false };
      },
      async fetchRegistrationMembers() {
        return { rows: [], error: false };
      },
      async fetchRegistrationCheckins(registrationId) {
        return {
          rows: storedCheckins.filter((c) => c.registration_id === registrationId),
          error: false,
        };
      },
      async insertPassCheckin(row) {
        insertedBy = row.checked_in_by;
        if (conflictNextInsert) {
          conflictNextInsert = false;
          return { data: null, conflict: true, error: true };
        }
        const created = {
          id: `ci-${storedCheckins.length + 1}`,
          registration_id: row.registration_id,
          registration_member_id: row.registration_member_id,
          checkpoint: row.checkpoint,
          day_label: row.day_label,
          competition_id: row.competition_id,
          checked_in_at: "2026-12-10T01:00:00Z",
          staff: { full_name: "Gate Staff" },
        };
        storedCheckins.unshift(created);
        return { data: created, conflict: false, error: false };
      },
      async findExistingPassCheckin() {
        return { checked_in_at: "2026-12-10T01:00:00Z" };
      },
    },
    ["http://localhost:3000"],
  );

  // Non-privileged participant rejected 403
  const participantRes = await verifyPassHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-participant", { action: "lookup", pass_code: "TR27-AABBCCDDEE" }),
  );
  assertEquals(participantRes.status, 403);

  // Non-string object inputs reject cleanly with 400 VALIDATION_ERROR (never 500 TypeError)
  for (const badBody of [
    { action: "lookup", pass_code: { toString: null } },
    { action: "lookup", pass_code: "TR27-AABBCCDDEE", day_label: { toString: null } },
    { action: "lookup", pass_code: "TR27-AABBCCDDEE", competition_id: { toString: null } },
    { action: "lookup", pass_code: "TR27-AABBCCDDEE", member_id: { toString: null } },
    { action: "list", checkpoint: "mess", day_label: { toString: null } },
  ]) {
    const actorTok = badBody.action === "list" ? "tok-admin" : "tok-gate";
    const badRes = await verifyPassHandler(makeJsonReq("http://localhost/fn", "POST", actorTok, badBody));
    assertEquals(badRes.status, 400);
    assertEquals((await badRes.json()).error.code, "VALIDATION_ERROR");
  }

  // Gate staff lookup returns gate checkpoint ONLY (least privilege) with no coordinator_assignments read
  const lookupRes = await verifyPassHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-gate", { action: "lookup", pass_code: "TR27-AABBCCDDEE" }),
  );
  assertEquals(lookupRes.status, 200);
  const lookupBody = await lookupRes.json();
  assertEquals(coordLookupCalls, 0);
  assertEquals(lookupBody.arenas.length, 1);
  assertEquals(lookupBody.people[0].checkpoints.some((c: Record<string, unknown>) => c.checkpoint === "gate"), true);
  assertEquals(lookupBody.people[0].checkpoints.some((c: Record<string, unknown>) => c.checkpoint === "mess"), false);
  assertEquals(lookupBody.people[0].checkpoints.some((c: Record<string, unknown>) => c.checkpoint === "hostel"), false);
  assertEquals(lookupBody.people[0].checkpoints.some((c: Record<string, unknown>) => c.checkpoint === "competition"), false);

  // Gate staff checkin is allowed ONLY for checkpoint "gate"; mess, hostel, and competition return 403 FORBIDDEN
  const gateCiRes = await verifyPassHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-gate", {
      action: "checkin",
      pass_code: "TR27-AABBCCDDEE",
      checkpoint: "gate",
    }),
  );
  assertEquals(gateCiRes.status, 200);
  assertEquals((await gateCiRes.json()).checked_in, true);
  assertEquals(insertedBy, ACTORS["tok-gate"].id);

  for (const blockedCp of [
    { checkpoint: "mess", day_label: "day1" },
    { checkpoint: "hostel", day_label: "day1" },
    { checkpoint: "competition", competition_id: "robowar" },
  ]) {
    const deniedGateCp = await verifyPassHandler(
      makeJsonReq("http://localhost/fn", "POST", "tok-gate", {
        action: "checkin",
        pass_code: "TR27-AABBCCDDEE",
        ...blockedCp,
      }),
    );
    assertEquals(deniedGateCp.status, 403);
    assertEquals((await deniedGateCp.json()).error.code, "FORBIDDEN");

    const adminCpRes = await verifyPassHandler(
      makeJsonReq("http://localhost/fn", "POST", "tok-admin", {
        action: "checkin",
        pass_code: "TR27-AABBCCDDEE",
        ...blockedCp,
      }),
    );
    assertEquals(adminCpRes.status, 200);
    assertEquals((await adminCpRes.json()).checked_in, true);
    assertEquals(insertedBy, ACTORS["tok-admin"].id);
  }

  // Unverified pass & duplicate checkin / 23505 race responses return 200 ok:false without corrupting state
  const unverifiedCi = await verifyPassHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-gate", { action: "checkin", pass_code: "TR27-0000000000", checkpoint: "gate" }),
  );
  assertEquals(unverifiedCi.status, 200);
  const unverifiedCiBody = await unverifiedCi.json();
  assertEquals(unverifiedCiBody.ok, false);
  assertEquals(unverifiedCiBody.status, "not verified");

  const dupCi = await verifyPassHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-gate", { action: "checkin", pass_code: "TR27-AABBCCDDEE", checkpoint: "gate" }),
  );
  assertEquals(dupCi.status, 200);
  assertEquals((await dupCi.json()).ok, false);

  conflictNextInsert = true;
  const conflictCi = await verifyPassHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-admin", {
      action: "checkin",
      pass_code: "TR27-AABBCCDDEE",
      checkpoint: "mess",
      day_label: "day2",
    }),
  );
  assertEquals(conflictCi.status, 200);
  const conflictBody = await conflictCi.json();
  assertEquals(conflictBody.ok, false);
  assertEquals(String(conflictBody.status).startsWith("already checked in"), true);

  // Identical 404 on unknown pass
  const notFoundRes = await verifyPassHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-gate", { action: "lookup", pass_code: "TR27-9999999999" }),
  );
  assertEquals(notFoundRes.status, 404);

  // Enrolled MFA at AAL1 blocked just like coordinator
  const mfaBlockedRes = await verifyPassHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-gate-aal1", { action: "lookup", pass_code: "TR27-AABBCCDDEE" }),
  );
  assertEquals(mfaBlockedRes.status, 403);
  assertEquals((await mfaBlockedRes.json()).error.code, "MFA_REQUIRED");

  // Denied 403 on verify-pass action "list" without touching DB batch queries
  for (const cp of ["gate", "mess", "hostel", "competition"]) {
    const listRes = await verifyPassHandler(
      makeJsonReq("http://localhost/fn", "POST", "tok-gate", { action: "list", checkpoint: cp, day_label: "day1" }),
    );
    assertEquals(listRes.status, 403);
  }
  assertEquals(listBatchCalls, 0);

  // Coordinator still scoped strictly to coordinator_assignments and blocked on gate/mess/hostel; admin list works
  for (const cp of ["gate", "mess", "hostel"]) {
    const coordDeniedList = await verifyPassHandler(
      makeJsonReq("http://localhost/fn", "POST", "tok-coord", { action: "list", checkpoint: cp, day_label: "day1" }),
    );
    assertEquals(coordDeniedList.status, 403);
    const coordDeniedCi = await verifyPassHandler(
      makeJsonReq("http://localhost/fn", "POST", "tok-coord", {
        action: "checkin",
        pass_code: "TR27-1122334455",
        checkpoint: cp,
        ...(cp === "gate" ? {} : { day_label: "day1" }),
      }),
    );
    assertEquals(coordDeniedCi.status, 403);
  }
  const coordOutOfScopePass = await verifyPassHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-coord", { action: "lookup", pass_code: "TR27-AABBCCDDEE" }),
  );
  assertEquals(coordOutOfScopePass.status, 404);

  const coordInScopeLookup = await verifyPassHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-coord", { action: "lookup", pass_code: "TR27-1122334455" }),
  );
  assertEquals(coordInScopeLookup.status, 200);
  const coordLookupBody = await coordInScopeLookup.json();
  const coordCpKeys = (coordLookupBody.people?.[0]?.checkpoints ?? []).map((c: { key?: string }) => c.key);
  assertEquals(coordCpKeys.includes("competition:hackathon"), true);
  assertEquals(coordCpKeys.includes("gate"), false);
  const coordInScopeCi = await verifyPassHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-coord", {
      action: "checkin",
      pass_code: "TR27-1122334455",
      checkpoint: "competition",
      competition_id: "hackathon",
    }),
  );
  assertEquals(coordInScopeCi.status, 200);
  assertEquals((await coordInScopeCi.json()).checked_in, true);

  const coordListRes = await verifyPassHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-coord", { action: "list", checkpoint: "competition" }),
  );
  assertEquals(coordListRes.status, 200);
  const coordListBody = await coordListRes.json();
  assertEquals(coordListBody.rows.length, 1);
  assertEquals(coordListBody.rows[0].competition_id, "hackathon");

  const adminListRes = await verifyPassHandler(
    makeJsonReq("http://localhost/fn", "POST", "tok-admin", { action: "list", checkpoint: "gate" }),
  );
  assertEquals(adminListRes.status, 200);
  assertEquals((await adminListRes.json()).rows.length, 2);

  // Denied 403 on every other privileged Edge Function
  const coordHandler = makeGetCoordinatorRegistrationsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async getAssignedCompetitionIds() {
        return [];
      },
      async fetchCoordinatorRegistrations() {
        return { rows: [], total: 0, analytics: null, error: null };
      },
    },
    ["http://localhost:3000"],
  );
  assertEquals((await coordHandler(makeJsonReq("http://localhost/fn", "GET", "tok-gate"))).status, 403);

  const adminRegsHandler = makeGetAdminRegistrationsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async queryRegistrations() {
        return { rows: [], count: 0, error: null };
      },
      async createSignedScreenshotUrl() {
        return "";
      },
      async querySummaryStats() {
        return { pending: 0, rejected: 0, verified: 0, unsubmitted: 0, total: 0 };
      },
      async queryAdminAnalytics() {
        return null;
      },
      async queryAuditLogs() {
        return { rows: [], count: 0, error: null };
      },
      async queryUsers() {
        return { rows: [], count: 0, summary: {}, error: null };
      },
      async queryMemberPayments() {
        return { rows: [], error: null };
      },
    } as unknown as Parameters<typeof makeGetAdminRegistrationsHandler>[0],
    ["http://localhost:3000"],
  );
  assertEquals((await adminRegsHandler(makeJsonReq("http://localhost/fn", "GET", "tok-gate"))).status, 403);

  const verifyPayHandler = makeVerifyPaymentHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async verifyPaymentRpc() {
        return { data: null, error: null };
      },
    } as unknown as Parameters<typeof makeVerifyPaymentHandler>[0],
    ["http://localhost:3000"],
  );
  assertEquals(
    (await verifyPayHandler(makeJsonReq("http://localhost/fn", "POST", "tok-gate", { payment_id: "1", decision: "VERIFIED" }))).status,
    403,
  );

  const manageAdminsHandler = makeManageAdminsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async listStaffAndAssignments() {
        return { staff: [], assignments: [], error: null };
      },
    } as unknown as Parameters<typeof makeManageAdminsHandler>[0],
    ["http://localhost:3000"],
  );
  assertEquals(
    (await manageAdminsHandler(makeJsonReq("http://localhost/fn", "POST", "tok-gate", { action: "list_staff" }))).status,
    403,
  );

  const manageCompsHandler = makeManageCompetitionsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      listCompetitions: async () => ({ competitions: [], accommodationPlans: [], pricingSettings: null, paymentSettings: null, error: null }),
    } as unknown as Parameters<typeof makeManageCompetitionsHandler>[0],
    ["http://localhost:3000"],
  );
  assertEquals((await manageCompsHandler(makeJsonReq("http://localhost/fn", "GET", "tok-gate"))).status, 403);

  const manageDocsHandler = makeManageDocumentsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      listDocuments: async () => ({ documents: [], error: null }),
    } as unknown as Parameters<typeof makeManageDocumentsHandler>[0],
    ["http://localhost:3000"],
  );
  assertEquals((await manageDocsHandler(makeJsonReq("http://localhost/fn", "GET", "tok-gate"))).status, 403);
});

function makeInMemoryLimiter(): RateLimiter {
  const counts = new Map<string, number>();
  return {
    async check(bucketKey: string, limit: number, windowSeconds: number) {
      const next = (counts.get(bucketKey) ?? 0) + 1;
      counts.set(bucketKey, next);
      return {
        allowed: next <= limit,
        retryAfterSeconds: windowSeconds,
      };
    },
  };
}

Deno.test("device-init mints signed tokens and isolates shared campus Wi-Fi IP by User-Agent", async () => {
  const handler = makeDeviceInitHandler(
    {
      rateLimiter: makeInMemoryLimiter(),
      deviceSecret: "test-device-secret-value-12345",
    },
    ["http://localhost:3000"],
  );

  // 250 requests allowed per IP+UA for shared browser profiles behind campus NAT
  let lastToken = "";
  for (let i = 0; i < 250; i++) {
    const res = await handler(
      new Request("http://localhost/device-init", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
          "CF-Connecting-IP": "203.0.113.10",
          "User-Agent": "Mozilla/5.0 (Linux; Android 14) Chrome/125.0",
        },
        body: JSON.stringify({ device_id: "11111111-1111-4111-8111-111111111111" }),
      }),
    );
    assertEquals(res.status, 200);
    const data = await res.json();
    lastToken = data.device_token;
  }

  // 251st request from same IP + same User-Agent is rate-limited
  const blockedRes = await handler(
    new Request("http://localhost/device-init", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        "CF-Connecting-IP": "203.0.113.10",
        "User-Agent": "Mozilla/5.0 (Linux; Android 14) Chrome/125.0",
      },
      body: JSON.stringify({ device_id: "11111111-1111-4111-8111-111111111111" }),
    }),
  );
  assertEquals(blockedRes.status, 429);

  // Different student phone on the exact same campus Wi-Fi IP succeeds
  const otherPhoneRes = await handler(
    new Request("http://localhost/device-init", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        "CF-Connecting-IP": "203.0.113.10",
        "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/605.1",
      },
      body: JSON.stringify({ device_id: "22222222-2222-4222-8222-222222222222" }),
    }),
  );
  assertEquals(otherPhoneRes.status, 200);
  assertEquals(Boolean(lastToken && lastToken.startsWith("v1.")), true);
});

Deno.test("auth-email-gate enforces email/device limits, Turnstile, redirect allowlist, and X-Forwarded-For", async () => {
  const limiter = makeInMemoryLimiter();
  const deviceSecret = "test-device-secret-value-12345";
  const initHandler = makeDeviceInitHandler({ rateLimiter: limiter, deviceSecret }, ["http://localhost:3000"]);

  const ua1 = "Mozilla/5.0 (Linux; Android 14) Chrome/125.0";
  const ua2 = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1";
  const dev1Id = "11111111-1111-4111-8111-111111111111";
  const dev2Id = "22222222-2222-4222-8222-222222222222";

  const init1 = await (await initHandler(new Request("http://localhost/device-init", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "CF-Connecting-IP": "203.0.113.10", "User-Agent": ua1 },
    body: JSON.stringify({ device_id: dev1Id }),
  }))).json();

  const init2 = await (await initHandler(new Request("http://localhost/device-init", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "CF-Connecting-IP": "203.0.113.10", "User-Agent": ua2 },
    body: JSON.stringify({ device_id: dev2Id }),
  }))).json();

  const forwardedCalls: Array<{ url: string; headers: Headers; body: Record<string, unknown> }> = [];
  const gateHandler = makeAuthEmailGateHandler(
    {
      rateLimiter: limiter,
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      deviceSecret,
      turnstileSecret: "turnstile-secret-123",
      async verifyTurnstile({ token }) {
        return token === "valid-captcha" ? { ok: true } : { ok: false, reason: "verification_failed" };
      },
      async forwardAuthRequest(input, init) {
        forwardedCalls.push({
          url: String(input),
          headers: new Headers(init?.headers),
          body: JSON.parse(String(init?.body ?? "{}")),
        });
        return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
      },
    },
    ["http://localhost:3000"],
  );

  // 1. Rejects missing/bad Turnstile token
  const badCaptchaRes = await gateHandler(new Request("http://localhost/auth-email-gate?action=otp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
      "CF-Connecting-IP": "203.0.113.10",
      "User-Agent": ua1,
      "X-Device-Id": dev1Id,
      "X-Device-Token": init1.device_token,
    },
    body: JSON.stringify({ email: "student1@bce.ac.in", create_user: true }),
  }));
  assertEquals(badCaptchaRes.status, 403);
  assertEquals(forwardedCalls.length, 0);

  // 2. Rejects untrusted redirect_to (open redirect guard)
  const evilRedirectRes = await gateHandler(new Request("http://localhost/auth-email-gate?action=recover&redirect_to=https://evil.example/steal", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
      "CF-Connecting-IP": "203.0.113.10",
      "User-Agent": ua1,
      "X-Device-Id": dev1Id,
      "X-Device-Token": init1.device_token,
    },
    body: JSON.stringify({ email: "student1@bce.ac.in", gotrue_meta_security: { captcha_token: "valid-captcha" } }),
  }));
  assertEquals(evilRedirectRes.status, 400);

  // 3. Valid OTP request succeeds, strips single-use captcha_token, and forwards X-Forwarded-For
  const okOtpRes = await gateHandler(new Request("http://localhost/auth-email-gate?action=otp&redirect_to=http://localhost:3000/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
      "CF-Connecting-IP": "203.0.113.10",
      "User-Agent": ua1,
      "X-Device-Id": dev1Id,
      "X-Device-Token": init1.device_token,
    },
    body: JSON.stringify({
      email: "  Student1@BCE.AC.IN ",
      create_user: true,
      gotrue_meta_security: { captcha_token: "valid-captcha" },
    }),
  }));
  assertEquals(okOtpRes.status, 200);
  assertEquals(forwardedCalls.length, 1);
  assertEquals(forwardedCalls[0].headers.get("X-Forwarded-For"), "203.0.113.10");
  assertEquals(forwardedCalls[0].body.email, "student1@bce.ac.in");
  assertEquals((forwardedCalls[0].body.gotrue_meta_security as Record<string, unknown>)?.captcha_token, undefined);

  // 4. Immediate retry for same email hits 60s email cooldown (429 with Retry-After)
  const cooldownRes = await gateHandler(new Request("http://localhost/auth-email-gate?action=otp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
      "CF-Connecting-IP": "203.0.113.10",
      "User-Agent": ua1,
      "X-Device-Id": dev1Id,
      "X-Device-Token": init1.device_token,
    },
    body: JSON.stringify({
      email: "student1@bce.ac.in",
      gotrue_meta_security: { captcha_token: "valid-captcha" },
    }),
  }));
  assertEquals(cooldownRes.status, 429);
  assertEquals(cooldownRes.headers.get("Retry-After"), "60");

  // 5. Device 1 rotating 9 more distinct emails works up to 10 total, then 11th is blocked on device limit
  for (let i = 2; i <= 10; i++) {
    const res = await gateHandler(new Request("http://localhost/auth-email-gate?action=otp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        "CF-Connecting-IP": "203.0.113.10",
        "User-Agent": ua1,
        "X-Device-Id": dev1Id,
        "X-Device-Token": init1.device_token,
      },
      body: JSON.stringify({
        email: `victim${i}@bce.ac.in`,
        gotrue_meta_security: { captcha_token: "valid-captcha" },
      }),
    }));
    assertEquals(res.status, 200);
  }
  const devBlockedRes = await gateHandler(new Request("http://localhost/auth-email-gate?action=otp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
      "CF-Connecting-IP": "203.0.113.10",
      "User-Agent": ua1,
      "X-Device-Id": dev1Id,
      "X-Device-Token": init1.device_token,
    },
    body: JSON.stringify({
      email: "victim9@bce.ac.in",
      gotrue_meta_security: { captcha_token: "valid-captcha" },
    }),
  }));
  assertEquals(devBlockedRes.status, 429);

  // 6. Another student (Device 2) on the exact same campus Wi-Fi IP is NOT blocked by Device 1's abuse
  const dev2OkRes = await gateHandler(new Request("http://localhost/auth-email-gate?action=otp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
      "CF-Connecting-IP": "203.0.113.10",
      "User-Agent": ua2,
      "X-Device-Id": dev2Id,
      "X-Device-Token": init2.device_token,
    },
    body: JSON.stringify({
      email: "student2@bce.ac.in",
      gotrue_meta_security: { captcha_token: "valid-captcha" },
    }),
  }));
  assertEquals(dev2OkRes.status, 200);

  // 7. Forged token (or stolen token used from curl UA) falls back to strict unverified limit (3 per 15m)
  for (let i = 1; i <= 3; i++) {
    const unvOk = await gateHandler(new Request("http://localhost/auth-email-gate?action=otp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        "CF-Connecting-IP": "203.0.113.10",
        "User-Agent": "curl/8.5.0",
        "X-Device-Id": dev1Id,
        "X-Device-Token": init1.device_token, // UA mismatch -> unverified!
      },
      body: JSON.stringify({
        email: `curl${i}@bce.ac.in`,
        gotrue_meta_security: { captcha_token: "valid-captcha" },
      }),
    }));
    assertEquals(unvOk.status, 200);
  }
  const unvBlocked = await gateHandler(new Request("http://localhost/auth-email-gate?action=otp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
      "CF-Connecting-IP": "203.0.113.10",
      "User-Agent": "curl/8.5.0",
      "X-Device-Id": dev1Id,
      "X-Device-Token": init1.device_token,
    },
    body: JSON.stringify({
      email: "curl4@bce.ac.in",
      gotrue_meta_security: { captcha_token: "valid-captcha" },
    }),
  }));
  assertEquals(unvBlocked.status, 429);
});

Deno.test("auth-email-gate provider-check identifies google_only, otp_only, and password modes safely", async () => {
  const limiter = makeInMemoryLimiter();
  const deviceSecret = "test-device-secret-value-12345";
  const initHandler = makeDeviceInitHandler({ rateLimiter: limiter, deviceSecret }, ["http://localhost:3000"]);
  const ua = "Mozilla/5.0 (X11; Linux x86_64) Chrome/126.0";
  const devId = "33333333-3333-4333-8333-333333333333";

  const init = await (await initHandler(new Request("http://localhost/device-init", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "CF-Connecting-IP": "203.0.113.20", "User-Agent": ua },
    body: JSON.stringify({ device_id: devId }),
  }))).json();

  const directory: Record<string, { found: boolean; confirmed?: boolean; hasPassword: boolean; providers: string[] }> = {
    "googleuser@gmail.com": { found: true, confirmed: true, hasPassword: false, providers: ["google"] },
    "mixed@gmail.com": { found: true, confirmed: true, hasPassword: true, providers: ["email", "google"] },
    "otpuser@gmail.com": { found: true, confirmed: true, hasPassword: false, providers: ["email"] },
    "unconfirmed@gmail.com": { found: true, confirmed: false, hasPassword: true, providers: ["email"] },
  };

  const gateHandler = makeAuthEmailGateHandler(
    {
      rateLimiter: limiter,
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      deviceSecret,
      turnstileSecret: "turnstile-secret-123",
      async verifyTurnstile({ token }) {
        return token === "valid-captcha" ? { ok: true } : { ok: false, reason: "verification_failed" };
      },
      async lookupEmailProviders(email) {
        return directory[email] ?? { found: false, confirmed: false, hasPassword: false, providers: [] };
      },
    },
    ["http://localhost:3000"],
  );

  const checkEmail = async (email: string) => {
    const res = await gateHandler(new Request("http://localhost/auth-email-gate?action=provider-check", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        "CF-Connecting-IP": "203.0.113.20",
        "User-Agent": ua,
        "X-Device-Id": devId,
        "X-Device-Token": init.device_token,
      },
      body: JSON.stringify({ email, gotrue_meta_security: { captcha_token: "valid-captcha" } }),
    }));
    assertEquals(res.status, 200);
    return (await res.json()) as { exists: boolean; mode: string; hasGoogle: boolean; hasPassword: boolean };
  };

  const g = await checkEmail("googleuser@gmail.com");
  assertEquals(g.exists, true);
  assertEquals(g.mode, "google_only");
  assertEquals(g.hasGoogle, true);

  const m = await checkEmail("mixed@gmail.com");
  assertEquals(m.exists, true);
  assertEquals(m.mode, "password");
  assertEquals(m.hasGoogle, true);
  assertEquals(m.hasPassword, true);

  const o = await checkEmail("otpuser@gmail.com");
  assertEquals(o.exists, true);
  assertEquals(o.mode, "otp_only");

  const uc = await checkEmail("unconfirmed@gmail.com");
  assertEquals(uc.exists, false);
  assertEquals(uc.mode, "unconfirmed");

  const unk = await checkEmail("unknown@gmail.com");
  assertEquals(unk.exists, false);
  assertEquals(unk.mode, "new");
});

Deno.test("verify-pass allows mess/hostel lookup, list, and checkin for verified team members with bundled stay in individual mode", async () => {
  const regId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const bundledMemberId = "11111111-aaaa-4111-8111-111111111111";
  const pendingSeparateMemberId = "22222222-bbbb-4222-8222-222222222222";
  const storedCheckins: Record<string, unknown>[] = [];

  const members = [
    {
      id: bundledMemberId,
      full_name: "Bundled Stay Member",
      roll_number: "24CSE10",
      payment_status: "VERIFIED",
      accommodation_id: "both",
      accommodation_days: 2,
      accommodation_payment_status: "not_required",
    },
    {
      id: pendingSeparateMemberId,
      full_name: "Pending Separate Member",
      roll_number: "24CSE11",
      payment_status: "VERIFIED",
      accommodation_id: "both",
      accommodation_days: 2,
      accommodation_payment_status: "pending",
    },
  ];

  const regRow = {
    id: regId,
    pass_code: "TR27-AABB112233",
    full_name: "Individual Leader",
    roll_number: "24CSE01",
    college: "BCE Bhagalpur",
    team_name: "AlphaSquad",
    team_size: 3,
    status: "VERIFIED",
    accommodation_id: "none",
    accommodation_days: 0,
    accommodation_payment_mode: "individual",
    leader_accommodation_payment_status: "not_required",
    primary_arena_id: "hackathon",
    primary_competition: { id: "hackathon", title: "The Limited-AI Hackathon" },
    accommodation_plan: null,
    arenas: [{ competition_id: "hackathon", is_primary: true, competition: { id: "hackathon", title: "The Limited-AI Hackathon" } }],
    members,
  };

  const handler = makeVerifyPassHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async getCoordinatorCompetitions() {
        return [];
      },
      async fetchVerifiedRegistrationsBatch(offset) {
        return { rows: offset === 0 ? [regRow] : [], error: false };
      },
      async fetchPassCheckinsBatch() {
        return { rows: [...storedCheckins], error: false };
      },
      async lookupRegistrationByPassCode(passCode) {
        return { data: passCode === "TR27-AABB112233" ? regRow : null, error: false };
      },
      async fetchRegistrationMembers() {
        return { rows: members, error: false };
      },
      async fetchRegistrationCheckins() {
        return { rows: [...storedCheckins], error: false };
      },
      async insertPassCheckin(row) {
        const created = {
          id: `ci-${storedCheckins.length + 1}`,
          registration_id: row.registration_id,
          registration_member_id: row.registration_member_id,
          checkpoint: row.checkpoint,
          day_label: row.day_label,
          competition_id: row.competition_id,
          checked_in_at: "2026-12-10T01:00:00Z",
          staff: { full_name: "Gate Staff" },
        };
        storedCheckins.unshift(created);
        return { data: created, conflict: false, error: false };
      },
      async findExistingPassCheckin() {
        return { checked_in_at: null };
      },
    },
    ["http://localhost:3000"],
  );

  // 1) Lookup (via admin) marks bundled verified member stay_verified: true, pending separate stay member stay_verified: false
  const lookupRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-admin", { action: "lookup", pass_code: "TR27-AABB112233" }),
  );
  assertEquals(lookupRes.status, 200);
  const lookupBody = await lookupRes.json();
  const bundledPerson = lookupBody.people.find((p: Record<string, unknown>) => p.member_id === bundledMemberId);
  const pendingPerson = lookupBody.people.find((p: Record<string, unknown>) => p.member_id === pendingSeparateMemberId);
  assertEquals(bundledPerson.stay_verified, true);
  assertEquals(
    bundledPerson.checkpoints.some((c: Record<string, unknown>) => c.checkpoint === "mess" && c.day_label === "day1" && c.allowed === true),
    true,
  );
  assertEquals(pendingPerson.stay_verified, false);
  assertEquals(
    pendingPerson.checkpoints.some((c: Record<string, unknown>) => c.checkpoint === "mess" && c.day_label === "day1" && c.allowed === false),
    true,
  );

  // 2) List for mess/hostel includes bundled verified member and omits pending separate stay member
  for (const cp of ["mess", "hostel"]) {
    const listRes = await handler(
      makeJsonReq("http://localhost/fn", "POST", "tok-admin", { action: "list", checkpoint: cp, day_label: "day1" }),
    );
    assertEquals(listRes.status, 200);
    const listBody = await listRes.json();
    assertEquals(listBody.rows.length, 1);
    assertEquals(listBody.rows[0].holder_name, "Bundled Stay Member");
  }

  // 3) Checkin (via admin) succeeds for bundled verified member and returns not verified for pending separate stay member
  const messCiRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-admin", {
      action: "checkin",
      pass_code: "TR27-AABB112233",
      member_id: bundledMemberId,
      checkpoint: "mess",
      day_label: "day1",
    }),
  );
  assertEquals(messCiRes.status, 200);
  assertEquals((await messCiRes.json()).checked_in, true);

  const hostelCiRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-admin", {
      action: "checkin",
      pass_code: "TR27-AABB112233",
      member_id: bundledMemberId,
      checkpoint: "hostel",
      day_label: "day2",
    }),
  );
  assertEquals(hostelCiRes.status, 200);
  assertEquals((await hostelCiRes.json()).checked_in, true);

  const blockedCiRes = await handler(
    makeJsonReq("http://localhost/fn", "POST", "tok-admin", {
      action: "checkin",
      pass_code: "TR27-AABB112233",
      member_id: pendingSeparateMemberId,
      checkpoint: "mess",
      day_label: "day1",
    }),
  );
  assertEquals(blockedCiRes.status, 200);
  const blockedCiBody = await blockedCiRes.json();
  assertEquals(blockedCiBody.ok, false);
  assertEquals(blockedCiBody.status, "not verified");
});

Deno.test("Phase 0.5 UTR ledger blocks concurrent cross-column reuse, permits same-owner rejected retry, and supports admin release_utr", async () => {
  // Verify whitespace/case UTR normalization
  assertEquals(cleanUtr12(" 1234 5678\t9012 "), "123456789012");
  assertEquals(cleanUtr12("ab1234567890"), null);

  // Stateful atomic ledger simulation matching private.claim_utr_for_owner
  type LedgerEntry = { owner: string; kind: string; target: string; status: "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED" };
  const ledger = new Map<string, LedgerEntry>();
  let claimLock = Promise.resolve();

  const atomicClaim = (utr: string, owner: string, kind: string, target: string): Promise<string> => {
    const run = claimLock.then(() => {
      const existing = ledger.get(utr);
      if (!existing) {
        ledger.set(utr, { owner, kind, target, status: "PENDING_VERIFICATION" });
        return utr;
      }
      if (existing.status === "REJECTED" && existing.owner === owner && existing.kind === kind && existing.target === target) {
        existing.status = "PENDING_VERIFICATION";
        return utr;
      }
      const err = new Error(`UTR ${utr} already submitted`) as Error & { code?: string };
      err.code = "23505";
      throw err;
    });
    claimLock = run.then(() => undefined, () => undefined);
    return run;
  };

  Deno.env.set("REGISTRATION_OPEN", "true");
  try {
    const submitHandler = makeSubmitUtrHandler(
      {
        authLookup,
        rateLimiter: makeInMemoryLimiter(),
        isRegistrationOpen: () => true,
        async submitUtrRpc(params) {
          try {
            await atomicClaim(
              String(params.p_utr_number),
              String(params.p_user_id),
              "team_payment",
              String(params.p_registration_id),
            );
            return {
              data: {
                id: "pay-1",
                registration_id: params.p_registration_id,
                amount_inr: 250,
                utr_number: params.p_utr_number,
                status: "PENDING_VERIFICATION",
              },
              error: null,
            };
          } catch (e) {
            return { data: null, error: { code: (e as { code?: string }).code ?? "500", message: String(e) } };
          }
        },
        async submitMemberUtrRpc(params) {
          try {
            await atomicClaim(
              String(params.p_utr_number),
              String(params.p_user_id),
              "member_payment",
              String(params.p_member_id),
            );
            return {
              data: { id: params.p_member_id, registration_id: "reg-1", fee_inr: 250, utr_number: params.p_utr_number },
              error: null,
            };
          } catch (e) {
            return { data: null, error: { code: (e as { code?: string }).code ?? "500", message: String(e) } };
          }
        },
        async submitAccommodationUtrRpc(params) {
          try {
            await atomicClaim(
              String(params.p_utr_number),
              String(params.p_user_id),
              params.p_target_type === "leader" ? "leader_accom" : "member_accom",
              String(params.p_target_id),
            );
            return {
              data: { registration_id: params.p_target_id, fee_inr: 125, utr_number: params.p_utr_number },
              error: null,
            };
          } catch (e) {
            return { data: null, error: { code: (e as { code?: string }).code ?? "500", message: String(e) } };
          }
        },
        async sendEmail() {
          return { sent: true, status: "SENT" };
        },
      },
      ["http://localhost:3000"],
    );

    const regA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const regB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

    // Simultaneous cross-column race (team registration UTR vs leader accommodation UTR by same/different users):
    // exactly 1 succeeds (201), the other fails closed with 409 DUPLICATE_UTR
    const [race1, race2] = await Promise.all([
      submitHandler(
        makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
          registration_id: regA,
          utr_number: " 7777 8888 9999 ",
        }),
      ),
      submitHandler(
        makeJsonReq("http://localhost/fn", "POST", "tok-other", {
          action: "submit_accommodation_utr",
          target_type: "leader",
          target_id: regB,
          utr_number: "777788889999",
        }),
      ),
    ]);
    const statuses = [race1.status, race2.status].sort();
    assertEquals(statuses, [201, 409]);

    // If marked REJECTED, ONLY the SAME owner for the SAME target record can retry it;
    // a different owner or a different target record is still blocked 409.
    const ownerEntry = ledger.get("777788889999")!;
    ownerEntry.status = "REJECTED";
    const wrongOwner = await submitHandler(
      makeJsonReq("http://localhost/fn", "POST", "tok-other", {
        member_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        utr_number: "777788889999",
      }),
    );
    assertEquals(wrongOwner.status, 409);

    const wrongTarget = await submitHandler(
      makeJsonReq("http://localhost/fn", "POST", ownerEntry.owner === ACTORS["tok-participant"].id ? "tok-participant" : "tok-other", {
        registration_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        utr_number: "777788889999",
      }),
    );
    assertEquals(wrongTarget.status, 409);

    // Same owner + same target record retry succeeds (201)
    const sameRetryReq = ownerEntry.kind === "team_payment"
      ? { registration_id: ownerEntry.target, utr_number: "777788889999" }
      : { action: "submit_accommodation_utr", target_type: "leader", target_id: ownerEntry.target, utr_number: "777788889999" };
    const sameRetryRes = await submitHandler(
      makeJsonReq("http://localhost/fn", "POST", ownerEntry.owner === ACTORS["tok-participant"].id ? "tok-participant" : "tok-other", sameRetryReq),
    );
    assertEquals(sameRetryRes.status, 201);

    // Admin release_utr releases unverified/rejected claim, and rejects release on VERIFIED UTRs
    const verifyHandler = makeVerifyPaymentHandler(
      {
        authLookup,
        rateLimiter: makeInMemoryLimiter(),
        async verifyPaymentRpc() {
          return { data: null, error: null };
        },
        async releaseUtrRpc(params) {
          const utr = String(params.p_utr_number);
          const entry = ledger.get(utr);
          if (!entry) return { data: null, error: { code: "P0002", message: "UTR not found" } };
          if (entry.status === "VERIFIED") {
            return { data: null, error: { code: "22023", message: "Cannot release a VERIFIED UTR" } };
          }
          ledger.delete(utr);
          return { data: { released: true, utr_last4: utr.slice(-4), previous_status: entry.status }, error: null };
        },
        async fetchPaymentOwnerContext() {
          return null;
        },
        async sendEmail() {
          return { sent: true, status: "SENT" };
        },
      },
      ["http://localhost:3000"],
    );

    const participantRelease = await verifyHandler(
      makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
        action: "release_utr",
        utr_number: "777788889999",
        reason: "Participant cannot release UTR",
      }),
    );
    assertEquals(participantRelease.status, 403);

    ledger.get("777788889999")!.status = "VERIFIED";
    const verifiedRelease = await verifyHandler(
      makeJsonReq("http://localhost/fn", "POST", "tok-admin", {
        action: "release_utr",
        utr_number: "777788889999",
        reason: "Attempt release on verified UTR",
      }),
    );
    assertEquals(verifiedRelease.status, 400);

    ledger.get("777788889999")!.status = "REJECTED";
    const okRelease = await verifyHandler(
      makeJsonReq("http://localhost/fn", "POST", "tok-admin", {
        action: "release_utr",
        utr_number: "7777 8888 9999",
        reason: "Wrong participant submitted teammate UTR",
      }),
    );
    assertEquals(okRelease.status, 200);
    assertEquals(ledger.has("777788889999"), false);
  } finally {
    Deno.env.delete("REGISTRATION_OPEN");
  }
});

Deno.test("Phase 0.5 strict MFA enforces AAL2 on coordinator while keeping gate_staff exempt without strict enrollment", async () => {
  const customActors: Record<string, AuthenticatedActor> = {
    "tok-coord-nomfa": {
      id: "aaaa0000-0000-4000-8000-000000000001",
      email: "coord-nomfa@technoritibce.in",
      full_name: "Coord No MFA",
      role: "coordinator",
      is_active: true,
      aal: "aal1",
      hasVerifiedMfaFactor: false,
    },
    "tok-gate-nomfa": {
      id: "aaaa0000-0000-4000-8000-000000000002",
      email: "gate-nomfa@technoritibce.in",
      full_name: "Gate No MFA",
      role: "gate_staff",
      is_active: true,
      aal: "aal1",
      hasVerifiedMfaFactor: false,
    },
  };
  const coordAndGateAuthLookup: AuthLookup = {
    async getUserByToken(token) {
      const a = customActors[token];
      return a ? { id: a.id, email: a.email } : null;
    },
    async getProfileById(id) {
      return Object.values(customActors).find((a) => a.id === id) ?? null;
    },
  };

  const passHandler = makeVerifyPassHandler(
    {
      authLookup: coordAndGateAuthLookup,
      rateLimiter: makeInMemoryLimiter(),
      async getCoordinatorCompetitions() {
        return ["robowar"];
      },
      async fetchVerifiedRegistrationsBatch() {
        return { rows: [], error: false };
      },
      async fetchPassCheckinsBatch() {
        return { rows: [], error: false };
      },
      async lookupRegistrationByPassCode(passCode) {
        return {
          data: {
            id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
            pass_code: passCode,
            full_name: "Leader",
            status: "VERIFIED",
            primary_arena_id: "robowar",
            primary_comp: { title: "RoboWar" },
            team_size: 2,
            additional_arenas: [],
            accommodation_id: "none",
            accommodation_days: 1,
          },
          error: false,
        };
      },
      async fetchRegistrationMembers() {
        return { rows: [], error: false };
      },
      async fetchRegistrationCheckins() {
        return { rows: [], error: false };
      },
      async insertPassCheckin(row) {
        return { data: { id: "ci-1", ...row, checked_in_at: "2026-12-13T00:00:00Z", staff: { full_name: "Gate" } }, conflict: false, error: false };
      },
      async findExistingPassCheckin() {
        return { checked_in_at: null };
      },
    },
    ["http://localhost:3000"],
  );

  // Admin MFA flag (ENFORCE_PRIVILEGED_MFA) must NOT lock out unenrolled coordinators;
  // only ENFORCE_COORDINATOR_MFA (or DB enforce_coordinator_mfa) enforces unenrolled coordinators.
  Deno.env.set("ENFORCE_PRIVILEGED_MFA", "true");
  try {
    const coordAllowedWhenOnlyAdminFlagOn = await passHandler(
      makeJsonReq("http://localhost/fn", "POST", "tok-coord-nomfa", { action: "lookup", pass_code: "TR27-AABBCCDDEE" }),
    );
    assertEquals(coordAllowedWhenOnlyAdminFlagOn.status, 200);

    Deno.env.set("ENFORCE_COORDINATOR_MFA", "true");
    const coordBlocked = await passHandler(
      makeJsonReq("http://localhost/fn", "POST", "tok-coord-nomfa", { action: "lookup", pass_code: "TR27-AABBCCDDEE" }),
    );
    assertEquals(coordBlocked.status, 403);
    assertEquals((await coordBlocked.json()).error.code, "MFA_REQUIRED");

    const gateAllowed = await passHandler(
      makeJsonReq("http://localhost/fn", "POST", "tok-gate-nomfa", { action: "checkin", pass_code: "TR27-AABBCCDDEE", checkpoint: "gate" }),
    );
    assertEquals(gateAllowed.status, 200);
    assertEquals((await gateAllowed.json()).checked_in, true);
  } finally {
    Deno.env.delete("ENFORCE_COORDINATOR_MFA");
    Deno.env.delete("ENFORCE_PRIVILEGED_MFA");
  }
});

Deno.test("Phase 0.5 auth-email-gate & Turnstile/DEVICE_TOKEN_SECRET fail closed, enforce Turnstile on provider-check, block UA rotation, overwrite XFF, and enforce auth gates", async () => {
  // 1. DEVICE_TOKEN_SECRET fails closed in non-local production even when service role key is set
  const origDevSecret = Deno.env.get("DEVICE_TOKEN_SECRET");
  const origSvcKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const origSupaUrl = Deno.env.get("SUPABASE_URL");
  Deno.env.delete("DEVICE_TOKEN_SECRET");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-role-fallback-must-not-be-used");
  Deno.env.set("SUPABASE_URL", "https://lcrbreoqpperthyyxqvj.supabase.co");
  try {
    assertThrows(() => resolveDeviceTokenSecret(), Error, "DEVICE_TOKEN_SECRET missing");
  } finally {
    if (origDevSecret !== undefined) Deno.env.set("DEVICE_TOKEN_SECRET", origDevSecret);
    else Deno.env.delete("DEVICE_TOKEN_SECRET");
    if (origSvcKey !== undefined) Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", origSvcKey);
    else Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
    if (origSupaUrl !== undefined) Deno.env.set("SUPABASE_URL", origSupaUrl);
    else Deno.env.delete("SUPABASE_URL");
  }

  // 2. verifyTurnstileToken fails closed when secretKey is missing
  const unsetRes = await verifyTurnstileToken({ secretKey: "", token: "abc" });
  assertEquals(unsetRes.ok, false);
  assertEquals(unsetRes.reason, "turnstile_unconfigured");

  const limiter = makeInMemoryLimiter();
  const deviceSecret = "prod-device-secret-value-99999";

  // 3. auth-email-gate returns 503 when TURNSTILE_SECRET_KEY is unset
  const unconfiguredGate = makeAuthEmailGateHandler(
    {
      rateLimiter: limiter,
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      deviceSecret,
      turnstileSecret: "",
    },
    ["http://localhost:3000"],
  );
  const res503 = await unconfiguredGate(
    new Request("http://localhost/auth-email-gate?action=provider-check", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "CF-Connecting-IP": "198.51.100.5" },
      body: JSON.stringify({ email: "student@bce.ac.in" }),
    }),
  );
  assertEquals(res503.status, 503);

  // 4. Turnstile enforced BEFORE provider-check; spoofed X-Forwarded-For overwritten with clientIp; auth gates enforced staff-exempt
  let providerLookupCount = 0;
  let forwardedXff = "";
  let gatesState = { signup_open: false, signin_open: false };
  const rolesByEmail: Record<string, string | null> = {
    "student@bce.ac.in": "participant",
    "admin@bce.ac.in": "admin",
  };
  const gateHandler = makeAuthEmailGateHandler(
    {
      rateLimiter: limiter,
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      deviceSecret,
      turnstileSecret: "turnstile-secret-123",
      async verifyTurnstile({ token }) {
        return token === "valid-captcha" ? { ok: true } : { ok: false, reason: "verification_failed" };
      },
      async lookupEmailProviders() {
        providerLookupCount += 1;
        return { found: true, confirmed: true, hasPassword: true, providers: ["email"] };
      },
      async checkAuthGates() {
        return gatesState;
      },
      async lookupUserRoleByEmail(email) {
        if (email === "lookup-error@bce.ac.in") throw new Error("DB error");
        return rolesByEmail[email] ?? null;
      },
      async forwardAuthRequest(_input, init) {
        forwardedXff = new Headers(init?.headers).get("X-Forwarded-For") ?? "";
        return new Response(JSON.stringify({}), { status: 200 });
      },
    },
    ["http://localhost:3000"],
  );

  const missingTurnstileCheck = await gateHandler(
    new Request("http://localhost/auth-email-gate?action=provider-check", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "CF-Connecting-IP": "198.51.100.10" },
      body: JSON.stringify({ email: "student@bce.ac.in" }),
    }),
  );
  assertEquals(missingTurnstileCheck.status, 403);
  assertEquals(providerLookupCount, 0);

  // signup blocked when signup_open=false; participant otp blocked when signin_open=false; admin + lookup-error allowed & XFF overwritten
  const signupClosed = await gateHandler(
    new Request("http://localhost/auth-email-gate?action=signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "CF-Connecting-IP": "198.51.100.10" },
      body: JSON.stringify({ email: "newuser@bce.ac.in", gotrue_meta_security: { captcha_token: "valid-captcha" } }),
    }),
  );
  assertEquals(signupClosed.status, 403);
  assertEquals((await signupClosed.json()).error_code, "signup_closed");

  const partSigninPaused = await gateHandler(
    new Request("http://localhost/auth-email-gate?action=otp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "CF-Connecting-IP": "198.51.100.10" },
      body: JSON.stringify({ email: "student@bce.ac.in", create_user: false, gotrue_meta_security: { captcha_token: "valid-captcha" } }),
    }),
  );
  assertEquals(partSigninPaused.status, 403);
  assertEquals((await partSigninPaused.json()).error_code, "signin_paused");

  // Admin succeeds even with spoofed X-Forwarded-For, and upstream sees real client IP
  const adminOk = await gateHandler(
    new Request("http://localhost/auth-email-gate?action=otp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        "CF-Connecting-IP": "198.51.100.42",
        "X-Forwarded-For": "1.2.3.4",
      },
      body: JSON.stringify({ email: "admin@bce.ac.in", create_user: false, gotrue_meta_security: { captcha_token: "valid-captcha" } }),
    }),
  );
  assertEquals(adminOk.status, 200);
  assertEquals(forwardedXff, "198.51.100.42");

  // Profile lookup failure fails open so staff cannot be locked out
  const lookupFailOk = await gateHandler(
    new Request("http://localhost/auth-email-gate?action=recover", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "CF-Connecting-IP": "198.51.100.43" },
      body: JSON.stringify({ email: "lookup-error@bce.ac.in", gotrue_meta_security: { captcha_token: "valid-captcha" } }),
    }),
  );
  assertEquals(lookupFailOk.status, 200);

  // 5. UA-rotation on unverified IP hits ae_uv_ip15 ceiling (12/15m)
  gatesState = { signup_open: true, signin_open: true };
  for (let i = 1; i <= 12; i++) {
    const res = await gateHandler(
      new Request("http://localhost/auth-email-gate?action=recover", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
          "CF-Connecting-IP": "198.51.100.99",
          "User-Agent": `RotatedAgent/${i}.0`,
        },
        body: JSON.stringify({ email: `rot${i}@bce.ac.in`, gotrue_meta_security: { captcha_token: "valid-captcha" } }),
      }),
    );
    assertEquals(res.status, 200);
  }
  const uaRotBlocked = await gateHandler(
    new Request("http://localhost/auth-email-gate?action=recover", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        "CF-Connecting-IP": "198.51.100.99",
        "User-Agent": "RotatedAgent/13.0",
      },
      body: JSON.stringify({ email: "rot13@bce.ac.in", gotrue_meta_security: { captcha_token: "valid-captcha" } }),
    }),
  );
  assertEquals(uaRotBlocked.status, 429);
});

Deno.test("Phase 0.5 verify-pass dispatches Telegram asynchronously with timeout and zero PII", async () => {
  const tgCalls: Array<{ text: string; hasSignal: boolean }> = [];
  let pendingTimer: ReturnType<typeof setTimeout> | undefined;
  Deno.env.set("TELEGRAM_BOT_TOKEN", "bot-token-test");
  Deno.env.set("TELEGRAM_CHAT_ID", "-100123456");

  try {
    const handler = makeVerifyPassHandler(
      {
        authLookup,
        rateLimiter: makeInMemoryLimiter(),
        async getCoordinatorCompetitions() {
          return [];
        },
        async fetchVerifiedRegistrationsBatch() {
          return { rows: [], error: false };
        },
        async fetchPassCheckinsBatch() {
          return { rows: [], error: false };
        },
        async lookupRegistrationByPassCode(passCode) {
          return {
            data: {
              id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
              pass_code: passCode,
              full_name: "Sensitive Leader Name",
              roll_number: "24CSE999",
              college: "Private College Name",
              phone: "9999999999",
              email: "leader.pii@example.com",
              team_name: "Team Phoenix",
              status: "VERIFIED",
              primary_arena_id: "robowar",
              primary_competition: { title: "RoboWar" },
              team_size: 2,
              additional_arenas: [],
              accommodation_id: "none",
              accommodation_days: 1,
            },
            error: false,
          };
        },
        async fetchRegistrationMembers() {
          return {
            rows: [{ id: "11111111-2222-4333-8444-555555555555", full_name: "Checked Member Name", roll_number: "24CSE998", payment_status: "VERIFIED", accommodation_id: "none", accommodation_days: 1 }],
            error: false,
          };
        },
        async fetchRegistrationCheckins() {
          return { rows: [], error: false };
        },
        async insertPassCheckin(row) {
          return { data: { id: "ci-tg", ...row, checked_in_at: "2026-12-13T01:00:00Z", staff: { full_name: "Gate" } }, conflict: false, error: false };
        },
        async findExistingPassCheckin() {
          return { checked_in_at: null };
        },
        async sendTelegramRequest(_url, init) {
          const parsed = JSON.parse(String(init?.body ?? "{}"));
          tgCalls.push({ text: String(parsed.text ?? ""), hasSignal: Boolean(init?.signal) });
          await new Promise<void>((resolve) => {
            pendingTimer = setTimeout(resolve, 400);
          });
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        },
      },
      ["http://localhost:3000"],
    );

    const t0 = Date.now();
    const res = await handler(
      makeJsonReq("http://localhost/fn", "POST", "tok-gate", {
        action: "checkin",
        pass_code: "TR27-AABB112233",
        checkpoint: "gate",
      }),
    );
    const elapsedMs = Date.now() - t0;

    assertEquals(res.status, 200);
    assertEquals(elapsedMs < 250, true); // Non-blocking: returns before 400ms Telegram mock finishes
    assertEquals(tgCalls.length, 1);
    assertEquals(tgCalls[0].hasSignal, true);
    assertEquals(tgCalls[0].text.includes("TR27-AABB112233"), true);
    assertEquals(tgCalls[0].text.includes("Sensitive Leader Name"), true);
    assertEquals(tgCalls[0].text.includes("Team Phoenix"), true);
    assertEquals(tgCalls[0].text.includes("gate"), true);
    assertEquals(tgCalls[0].text.includes("Checked In"), true);
    assertEquals(tgCalls[0].text.includes("RoboWar"), true);
    assertEquals(tgCalls[0].text.includes("24CSE999"), false);
    assertEquals(tgCalls[0].text.includes("Private College Name"), false);
    assertEquals(tgCalls[0].text.includes("9999999999"), false);
    assertEquals(tgCalls[0].text.includes("leader.pii@example.com"), false);
    assertEquals(tgCalls[0].text.includes("Checked Member Name"), false);

    // Member check-in sends that member's full_name + team_name without roll/college/phone/email/other members
    const memRes = await handler(
      makeJsonReq("http://localhost/fn", "POST", "tok-gate", {
        action: "checkin",
        pass_code: "TR27-AABB112233",
        checkpoint: "gate",
        member_id: "11111111-2222-4333-8444-555555555555",
      }),
    );
    assertEquals(memRes.status, 200);
    assertEquals(tgCalls.length, 2);
    assertEquals(tgCalls[1].text.includes("Checked Member Name"), true);
    assertEquals(tgCalls[1].text.includes("Team Phoenix"), true);
    assertEquals(tgCalls[1].text.includes("24CSE998"), false);
    assertEquals(tgCalls[1].text.includes("Sensitive Leader Name"), false);
  } finally {
    if (pendingTimer !== undefined) clearTimeout(pendingTimer);
    Deno.env.delete("TELEGRAM_BOT_TOKEN");
    Deno.env.delete("TELEGRAM_CHAT_ID");
  }
});

Deno.test("Phase 0.5 migration contract enforces UTR ledger, 30m hold helper, and auth hooks safely", async () => {
  const migrationSql = await Deno.readTextFile("supabase/migrations/20261213000001_phase05_security_hardening.sql");
  for (const requiredMarker of [
    "GRANT USAGE ON SCHEMA private TO authenticated, service_role",
    "CREATE TABLE IF NOT EXISTS private.utr_ledger",
    "CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_utr_number_active",
    "private.normalize_utr",
    "private.claim_utr_for_owner",
    "public.admin_release_utr_tx",
    "private.is_member_slot_active",
    "p_joined_at",
    "m.joined_at",
    "INTERVAL '30 minutes'",
    "private.hook_before_user_created",
    "bypass_signup_gate",
    "private.hook_custom_access_token",
    "supabase_auth_admin",
    "Cannot release a % UTR",
    "IF v_ledger.status IN ('VERIFIED', 'REFUNDED')",
  ]) {
    assertEquals(migrationSql.includes(requiredMarker), true, `Missing migration marker: ${requiredMarker}`);
  }
  assertEquals(migrationSql.includes("created_at"), false, "registration_members uses joined_at, not created_at");
});

Deno.test("Phase 0.6 campus NAT simulation: 200 first-time students + retries on one IP succeed within 1 hour while unverified UA-rotation is blocked", async () => {
  const buckets = new Map<string, number>();
  const campusLimiter: RateLimiter = {
    async check(bucketKey: string, limit: number, windowSeconds: number) {
      const count = (buckets.get(bucketKey) ?? 0) + 1;
      buckets.set(bucketKey, count);
      return {
        allowed: count <= limit,
        retryAfterSeconds: count > limit ? windowSeconds : 0,
      };
    },
  };

  const deviceSecret = await resolveDeviceTokenSecret("campus-simulation-secret-123456");
  const initHandler = makeDeviceInitHandler({ rateLimiter: campusLimiter, deviceSecret }, ["http://localhost:3000"]);
  const gateHandler = makeAuthEmailGateHandler(
    {
      rateLimiter: campusLimiter,
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      deviceSecret,
      turnstileSecret: "turnstile-secret-123",
      async verifyTurnstile({ token }) {
        return typeof token === "string" && token.startsWith("valid-") ? { ok: true } : { ok: false, reason: "verification_failed" };
      },
      async forwardAuthRequest() {
        return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
      },
    },
    ["http://localhost:3000"],
  );

  // Realistic frozen Chromium UAs shared across hundreds of phones behind one BCE hostel/campus Wi-Fi NAT IP
  const sharedAndroidUa = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
  const sharedIosUa = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
  const campusIp = "198.51.100.42";

  for (let s = 1; s <= 200; s++) {
    const ua = s <= 120 ? sharedAndroidUa : sharedIosUa;
    const deviceId = `student-${String(s).padStart(4, "0")}-device-id`;
    const email = `student${s}@bcebhagalpur.ac.in`;

    const initRes = await initHandler(new Request("http://localhost/device-init", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        "CF-Connecting-IP": campusIp,
        "User-Agent": ua,
      },
      body: JSON.stringify({ device_id: deviceId }),
    }));
    assertEquals(initRes.status, 200, `device-init blocked at student ${s}`);
    const initBody = await initRes.json();

    // provider-check + signup + 1 OTP/email retry
    for (const [action, body] of [
      ["provider-check", { email, gotrue_meta_security: { captcha_token: `valid-pc-${s}` } }],
      ["signup", { email, password: "Password@2026!", gotrue_meta_security: { captcha_token: `valid-su-${s}` } }],
      ["resend", { email, type: "signup", gotrue_meta_security: { captcha_token: `valid-rs-${s}` } }],
    ] as const) {
      const res = await gateHandler(new Request(`http://localhost/auth-email-gate?action=${action}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
          "CF-Connecting-IP": campusIp,
          "User-Agent": ua,
          "X-Device-Id": deviceId,
          "X-Device-Token": initBody.device_token,
        },
        body: JSON.stringify(body),
      }));
      assertEquals(res.status, 200, `${action} blocked at student ${s}`);
    }
  }

  // Now verify an attacker rotating 21 distinct User-Agents WITHOUT valid device tokens is still blocked at #21
  for (let i = 1; i <= 20; i++) {
    const okUnverified = await gateHandler(new Request("http://localhost/auth-email-gate?action=provider-check", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        "CF-Connecting-IP": campusIp,
        "User-Agent": `BotUA-${i}`,
      },
      body: JSON.stringify({ email: `probe${i}@bce.ac.in`, gotrue_meta_security: { captcha_token: `valid-bot-${i}` } }),
    }));
    assertEquals(okUnverified.status, 200);
  }
  const blockedBot = await gateHandler(new Request("http://localhost/auth-email-gate?action=provider-check", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
      "CF-Connecting-IP": campusIp,
      "User-Agent": "BotUA-21",
    },
    body: JSON.stringify({ email: "probe21@bce.ac.in", gotrue_meta_security: { captcha_token: "valid-bot-21" } }),
  }));
  assertEquals(blockedBot.status, 429);
});

Deno.test("Phase 0.6 expired hold on full team records UTR for REFUND_REVIEW without assigning seat, and admin can resolve it without approving seat", async () => {
  const sentEmails: Array<{ subject: string; idempotencyKey: string }> = [];
  const allowAllLimiter: RateLimiter = {
    async check() {
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
  const submitHandler = makeSubmitUtrHandler(
    {
      authLookup,
      rateLimiter: allowAllLimiter,
      isRegistrationOpen: () => true,
      async submitUtrRpc() {
        return { data: null, error: null };
      },
      async submitMemberUtrRpc(params) {
        return {
          data: {
            id: params.p_member_id,
            registration_id: "reg-full-1",
            user_id: params.p_user_id,
            utr_number: params.p_utr_number,
            fee_inr: 250,
            payment_status: "REFUND_REVIEW",
          },
          error: null,
        };
      },
      async sendEmail(msg) {
        sentEmails.push({ subject: msg.subject, idempotencyKey: msg.idempotencyKey });
        return { sent: true, status: "SENT" };
      },
    },
    ["http://localhost:3000"],
  );

  const memberId = "99999999-9999-4999-8999-999999999999";
  const subRes = await submitHandler(makeJsonReq("http://localhost/submit-utr", "POST", "tok-participant", {
    member_id: memberId,
    utr_number: "777788889999",
  }));
  assertEquals(subRes.status, 201);
  const subBody = await subRes.json();
  assertEquals(subBody.refund_review, true);
  assertEquals(subBody.member_payment.payment_status, "REFUND_REVIEW");
  assertEquals(subBody.message.includes("This team is now full"), true);
  assertEquals(subBody.message.includes("refund review"), true);
  assertEquals(subBody.message.includes("no team seat was assigned"), true);
  assertEquals(sentEmails[0]?.subject.includes("Refund Review"), true);

  const verifySentEmails: Array<{ subject: string; html: string }> = [];
  const verifyHandler = makeVerifyPaymentHandler(
    {
      authLookup,
      rateLimiter: allowAllLimiter,
      async verifyPaymentRpc() {
        return { data: null, error: null };
      },
      async verifyMemberPaymentRpc(params) {
        if (params.p_decision === "VERIFIED") {
          return { data: null, error: { code: "22023", message: "REFUND_REVIEW payments cannot be verified; reject after refund resolution." } };
        }
        return {
          data: {
            id: params.p_member_id,
            registration_id: "reg-full-1",
            payment_status: "REFUNDED",
            fee_inr: 250,
            verified_at: "2026-12-13T12:00:00Z",
          },
          error: null,
        };
      },
      async fetchPaymentOwnerContext() {
        return null;
      },
      async fetchMemberOwnerContext() {
        return { email: "p1@example.com", full_name: "Participant One", pass_code: "TR27-FULL99", registration_id: "reg-full-1" };
      },
      async sendEmail(msg) {
        verifySentEmails.push({ subject: msg.subject, html: msg.html });
        return { sent: true, status: "SENT" };
      },
    },
    ["http://localhost:3000"],
  );

  const approveBlockedRes = await verifyHandler(makeJsonReq("http://localhost/verify-payment", "POST", "tok-admin", {
    member_id: memberId,
    decision: "VERIFIED",
  }));
  assertEquals(approveBlockedRes.status, 400);

  const rejectRes = await verifyHandler(makeJsonReq("http://localhost/verify-payment", "POST", "tok-admin", {
    member_id: memberId,
    decision: "REJECTED",
    rejection_reason: "Team filled after hold expiry; refund issued.",
  }));
  assertEquals(rejectRes.status, 200);
  const rejectBody = await rejectRes.json();
  assertEquals(rejectBody.member_payment.payment_status, "REFUNDED");
  assertEquals(verifySentEmails[0]?.subject.includes("Refund Closed"), true);
  assertEquals(verifySentEmails[0]?.html.includes("cannot be reused"), true);
});

Deno.test("Phase 0.6 MFA policy separation keeps ENFORCE_PRIVILEGED_MFA strict for admins without locking out unenrolled coordinators", async () => {
  const adminNoMfa: AuthenticatedActor = {
    id: "a1",
    email: "admin@example.com",
    full_name: "Admin",
    role: "admin",
    is_active: true,
    aal: "aal1",
    hasVerifiedMfaFactor: false,
    enforcePrivilegedMfa: true,
    enforceCoordinatorMfa: false,
  };
  const coordNoMfa: AuthenticatedActor = {
    id: "c1",
    email: "coord@example.com",
    full_name: "Coord",
    role: "coordinator",
    is_active: true,
    aal: "aal1",
    hasVerifiedMfaFactor: false,
    enforcePrivilegedMfa: true,
    enforceCoordinatorMfa: false,
  };
  const coordEnrolledAal1: AuthenticatedActor = {
    ...coordNoMfa,
    hasVerifiedMfaFactor: true,
  };

  // Unenrolled admin blocked when DB enforcePrivilegedMfa = true
  const adminBlocked = requirePrivilegedMfa(adminNoMfa, {});
  assertEquals(adminBlocked?.status, 403);

  // Unenrolled coordinator NOT locked out when only admin flag is true
  assertEquals(requirePrivilegedMfa(coordNoMfa, {}), null);

  // Enrolled coordinator MUST still present AAL2
  const enrolledCoordBlocked = requirePrivilegedMfa(coordEnrolledAal1, {});
  assertEquals(enrolledCoordBlocked?.status, 403);

  // Coordinator becomes strictly enforced once DB enforceCoordinatorMfa = true
  const coordStrictBlocked = requirePrivilegedMfa({ ...coordNoMfa, enforceCoordinatorMfa: true }, {});
  assertEquals(coordStrictBlocked?.status, 403);
});

Deno.test("Phase 0.6 DEVICE_TOKEN_SECRET rotation signals auto-recovery via X-Device-Token-Status and supports DEVICE_TOKEN_SECRET_PREVIOUS grace window", async () => {
  const oldSecret = await resolveDeviceTokenSecret("old-secret-before-rotation");
  const newSecret = await resolveDeviceTokenSecret("new-secret-after-rotation");
  const ua = "Mozilla/5.0 (Linux; Android 10; K) Chrome/131.0.0.0 Mobile Safari/537.36";
  const deviceId = "dev-rotate-1234567890";
  const minted = await mintDeviceToken({ deviceId, userAgent: ua, secret: oldSecret });

  const makeGateWithPrevious = (prev?: string) => {
    if (prev !== undefined) Deno.env.set("DEVICE_TOKEN_SECRET_PREVIOUS", prev);
    else Deno.env.delete("DEVICE_TOKEN_SECRET_PREVIOUS");
    return makeAuthEmailGateHandler(
      {
        rateLimiter: {
          async check(_bucketKey: string, _limit: number, _windowSeconds: number) {
            return { allowed: true, retryAfterSeconds: 0 };
          },
        },
        supabaseUrl: "https://example.supabase.co",
        supabaseAnonKey: "anon-key",
        deviceSecret: newSecret,
        turnstileSecret: "turnstile-secret-123",
        async verifyTurnstile() {
          return { ok: true };
        },
        async forwardAuthRequest() {
          return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
        },
      },
      ["http://localhost:3000"],
    );
  };

  try {
    // Hard rotation without grace secret -> tokenStatus = invalid, request still allowed within unverified bucket + header emitted
    const hardGate = makeGateWithPrevious(undefined);
    const hardCheck = await verifyDeviceRequest(
      new Request("http://localhost/test", { headers: { "User-Agent": ua, "X-Device-Id": deviceId, "X-Device-Token": minted.token } }),
      newSecret,
    );
    assertEquals(hardCheck.verified, false);
    assertEquals(hardCheck.tokenStatus, "invalid");

    const hardRes = await hardGate(new Request("http://localhost/auth-email-gate?action=provider-check", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        "CF-Connecting-IP": "203.0.113.55",
        "User-Agent": ua,
        "X-Device-Id": deviceId,
        "X-Device-Token": minted.token,
      },
      body: JSON.stringify({ email: "rot@bce.ac.in", gotrue_meta_security: { captcha_token: "ok" } }),
    }));
    assertEquals(hardRes.status, 200);
    assertEquals(hardRes.headers.get("X-Device-Token-Status"), "invalid");
    assertEquals((hardRes.headers.get("Access-Control-Expose-Headers") ?? "").includes("X-Device-Token-Status"), true);

    // Zero-downtime rotation with DEVICE_TOKEN_SECRET_PREVIOUS -> verified: true + refresh_recommended header
    const gracefulGate = makeGateWithPrevious("old-secret-before-rotation");
    const gracefulRes = await gracefulGate(new Request("http://localhost/auth-email-gate?action=provider-check", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
        "CF-Connecting-IP": "203.0.113.56",
        "User-Agent": ua,
        "X-Device-Id": deviceId,
        "X-Device-Token": minted.token,
      },
      body: JSON.stringify({ email: "rot2@bce.ac.in", gotrue_meta_security: { captcha_token: "ok" } }),
    }));
    assertEquals(gracefulRes.status, 200);
    assertEquals(gracefulRes.headers.get("X-Device-Token-Status"), "refresh_recommended");
  } finally {
    Deno.env.delete("DEVICE_TOKEN_SECRET_PREVIOUS");
  }
});

Deno.test("Phase 0.6 migration contract adds REFUND_REVIEW and separate coordinator MFA policy", async () => {
  const migrationSql = await Deno.readTextFile("supabase/migrations/20261213000001_phase05_security_hardening.sql");
  for (const requiredMarker of [
    "'REFUND_REVIEW'",
    "'REFUNDED'",
    "MEMBER_PAYMENT_REFUND_REVIEW",
    "MEMBER_PAYMENT_REFUNDED",
    "ALTER TABLE private.utr_ledger ENABLE ROW LEVEL SECURITY",
    "public.remove_team_member_tx",
    "public.attach_payment_screenshot_tx",
    "public.update_member_accommodation_tx",
    "LEAST(joined_at, NOW() - INTERVAL '31 minutes')",
    "enforce_coordinator_mfa",
    "public.get_mfa_policies()",
    "private.enable_coordinator_mfa_policy",
    "payment_status = 'REFUND_REVIEW'",
  ]) {
    assertEquals(migrationSql.includes(requiredMarker), true, `Missing Phase 0.6 migration marker: ${requiredMarker}`);
  }
});

Deno.test("No-expiry unpaid hold & closing-reminder migration removes time expiry cleanly", async () => {
  const sql = await Deno.readTextFile("supabase/migrations/20261214000002_no_hold_expiry_and_closing_reminders.sql");
  for (const requiredMarker of [
    "registration_closes_at TIMESTAMPTZ",
    "private.is_registration_open_now()",
    "p_payment_status IN ('VERIFIED', 'PENDING_PAYMENT')",
    "p_registration_closes_at TIMESTAMPTZ DEFAULT NULL",
    "p_clear_registration_closes_at BOOLEAN DEFAULT false",
    "public.submit_member_utr_tx",
    "public.join_registration_by_code_tx",
    "public.admin_release_utr_tx",
    "private.guard_registration_team_size_shrink",
    "REVOKE ALL ON FUNCTION private.guard_registration_team_size_shrink() FROM PUBLIC, anon, authenticated",
    "public.remove_team_member_tx",
    "idx_email_notifications_event_updated",
  ]) {
    assertEquals(sql.includes(requiredMarker), true, `Missing migration marker: ${requiredMarker}`);
  }
  assertEquals(sql.includes("INTERVAL '24 hours'"), false);
  assertEquals(sql.includes("INTERVAL '30 minutes'"), false);
  assertEquals(sql.includes("INTERVAL '31 minutes'"), false);
  assertEquals(sql.includes("INTERVAL '25 hours'"), false);
});

Deno.test("Auto-close enforces registration_closes_at server-side while null behaves as today", async () => {
  const pastIso = new Date(Date.now() - 60_000).toISOString();
  const futureIso = new Date(Date.now() + 86_400_000).toISOString();

  assertEquals(isPricingRowRegistrationOpen({ registration_open: true, registration_closes_at: null }), true);
  assertEquals(isPricingRowRegistrationOpen({ registration_open: false, registration_closes_at: futureIso }), false);
  assertEquals(isPricingRowRegistrationOpen({ registration_open: true, registration_closes_at: futureIso }), true);
  assertEquals(isPricingRowRegistrationOpen({ registration_open: true, registration_closes_at: pastIso }), false);
  assertEquals(isPricingRowRegistrationOpen({ registration_open: true, registration_closes_at: "not-a-date" }), false);

  const mockAdminForRow = (row: Record<string, unknown>) => ({
    from(_table: string) {
      return {
        select(_cols: string) {
          return {
            eq(_c: string, _v: string) {
              return {
                async maybeSingle() {
                  return { data: row, error: null };
                },
              };
            },
          };
        },
      };
    },
  });

  assertEquals(await fetchDbRegistrationOpen(mockAdminForRow({ registration_open: true, registration_closes_at: pastIso })), false);
  assertEquals(await fetchDbRegistrationOpen(mockAdminForRow({ registration_open: true, registration_closes_at: null })), true);

  // DB error in checkRegistrationOpen fails CLOSED even when REGISTRATION_OPEN env is "true"
  Deno.env.set("REGISTRATION_OPEN", "true");
  try {
    const createFailClosed = makeCreateRegistrationHandler(
      {
        authLookup,
        rateLimiter: allowLimiter,
        checkRegistrationOpen: async () => null,
        async createRegistrationRpc() {
          return { data: null, error: null };
        },
        async sendEmail() {
          return { sent: true, status: "SENT" };
        },
      },
      ["http://localhost:3000"],
    );
    const dbErrRes = await createFailClosed(makeJsonReq("http://localhost/fn", "POST", "tok-participant", {
      primary_arena_id: "codingquiz",
    }));
    assertEquals(dbErrRes.status, 403);
    assertEquals((await dbErrRes.json()).error.code, "REGISTRATION_CLOSED");
  } finally {
    Deno.env.delete("REGISTRATION_OPEN");
  }

  let updatedGates: Record<string, unknown> | null = null;
  const compHandler = makeManageCompetitionsHandler(
    {
      authLookup,
      rateLimiter: allowLimiter,
      async listCatalog() {
        return { competitions: [], accommodationPlans: [], error: null };
      },
      async updateCompetition() {
        return { data: null, error: null };
      },
      async updateAccommodationPlan() {
        return { data: null, error: null };
      },
      async updatePortalGates(gates) {
        updatedGates = gates;
        return { data: { id: "default", ...gates }, error: null, audited: true };
      },
      async writeAuditLog() {},
    },
    ["http://localhost:3000"],
  );

  const badDateRes = await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-admin", {
    target: "portal_gates",
    registration_closes_at: "invalid-date",
  }));
  assertEquals(badDateRes.status, 400);

  const setDateRes = await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-admin", {
    target: "portal_gates",
    registration_closes_at: futureIso,
  }));
  assertEquals(setDateRes.status, 200);
  assertEquals((updatedGates as unknown as { registration_closes_at?: string })?.registration_closes_at, futureIso);

  const clearDateRes = await compHandler(makeJsonReq("http://localhost/fn", "PATCH", "tok-admin", {
    target: "portal_gates",
    registration_closes_at: null,
  }));
  assertEquals(clearDateRes.status, 200);
  assertEquals((updatedGates as unknown as { registration_closes_at?: string | null })?.registration_closes_at, null);
});

Deno.test("send-closing-reminders handles auth, solo exclusion, milestones, catch-up, retry, idempotency, cap/queue, rate-limit stop, closed skip, and dryRun", async () => {
  const closeIso = "2026-12-21T18:29:00.000Z"; // 2026-12-21 23:59 IST
  const day7Now = Date.parse("2026-12-14T03:30:00.000Z"); // 2026-12-14 09:00 IST (7 days left)
  const day6Now = Date.parse("2026-12-15T03:30:00.000Z"); // 6 days left (missed 7d catch-up)
  const day3Now = Date.parse("2026-12-18T03:30:00.000Z"); // 3 days left
  const day1Now = Date.parse("2026-12-20T03:30:00.000Z"); // 1 day left
  const afterCloseNow = Date.parse("2026-12-21T18:30:00.000Z"); // closed

  assertEquals(toIstDayNumber(Date.parse(closeIso)) - toIstDayNumber(day7Now), 7);
  assertEquals(resolveActiveMilestone(7), 7);
  assertEquals(resolveActiveMilestone(6), 7);
  assertEquals(resolveActiveMilestone(3), 3);
  assertEquals(resolveActiveMilestone(2), 3);
  assertEquals(resolveActiveMilestone(1), 1);
  assertEquals(resolveActiveMilestone(0), 1);
  assertEquals(resolveActiveMilestone(8), null);
  assertEquals(formatClosingIst(closeIso).includes("IST"), true);

  const baseTeams: ClosingReminderTeam[] = [
    {
      id: "reg-solo",
      pass_code: "TR27-AA00000001",
      team_name: "Solo Runner",
      team_size: 1,
      status: "PENDING_PAYMENT",
      created_at: "2026-12-01T00:00:00Z",
      leader_email: "solo@staging.test",
      leader_name: "Solo Lead",
      members: [],
    },
    {
      id: "reg-complete",
      pass_code: "TR27-AA00000002",
      team_name: "Complete Duo",
      team_size: 2,
      status: "VERIFIED",
      created_at: "2026-12-02T00:00:00Z",
      leader_email: "complete@staging.test",
      leader_name: "Complete Lead",
      members: [{ full_name: "Paid Mate", payment_status: "VERIFIED", utr_number: "111122223333" }],
    },
    {
      id: "reg-empty",
      pass_code: "TR27-AA00000003",
      team_name: "Needs Member",
      team_size: 3,
      status: "VERIFIED",
      created_at: "2026-12-03T00:00:00Z",
      leader_email: "empty@staging.test",
      leader_name: "Empty Lead",
      members: [{ full_name: "Paid One", payment_status: "VERIFIED", utr_number: "111122223334" }],
    },
    {
      id: "reg-unpaid-mem",
      pass_code: "TR27-AA00000004",
      team_name: "Has Unpaid",
      team_size: 2,
      status: "VERIFIED",
      created_at: "2026-12-04T00:00:00Z",
      leader_email: "unpaid@staging.test",
      leader_name: "Unpaid Lead",
      members: [{ full_name: "Pending Mate", payment_status: "PENDING_PAYMENT", utr_number: null }],
    },
  ];

  let currentNow = day7Now;
  let currentSettings: { registration_open: boolean; registration_closes_at: string | null } = {
    registration_open: true,
    registration_closes_at: closeIso,
  };
  let teams = [...baseTeams];
  let dailyCap = 50;
  let sentTodayCount = 0;
  const sentLedger = new Set<string>();
  const delivered: Array<{ to: string; subject: string; html: string; idempotencyKey: string }> = [];
  let failMode: "none" | "transient_once" | "rate_limit" = "none";

  const handler = makeSendClosingRemindersHandler({
    getCronSecret: () => "cron-secret-xyz",
    now: () => currentNow,
    getDailyCap: () => dailyCap,
    getSendDelayMs: () => 0,
    async getPortalSettings() {
      return currentSettings;
    },
    async listTeamRegistrations() {
      return { teams, error: null };
    },
    async getSentTodayCount() {
      return { count: sentTodayCount, error: null };
    },
    async getSentIdempotencyKeys(keys) {
      return { sentKeys: new Set(keys.filter((k) => sentLedger.has(k))), error: null };
    },
    async sendEmail(opts) {
      if (sentLedger.has(opts.idempotencyKey)) {
        return { sent: true, status: "DUPLICATE_SKIPPED" };
      }
      if (failMode === "rate_limit") {
        return { sent: false, status: "FAILED", httpStatus: 429, rateLimited: true };
      }
      if (failMode === "transient_once") {
        failMode = "none";
        return { sent: false, status: "FAILED", httpStatus: 500, rateLimited: false };
      }
      sentLedger.add(opts.idempotencyKey);
      sentTodayCount += 1;
      delivered.push({
        to: opts.recipientEmail,
        subject: opts.subject,
        html: opts.html,
        idempotencyKey: opts.idempotencyKey,
      });
      return { sent: true, status: "SENT" };
    },
  });

  const makeCronReq = (secret = "cron-secret-xyz", payload: Record<string, unknown> = {}) =>
    new Request("http://localhost/send-closing-reminders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
      },
      body: JSON.stringify(payload),
    });

  // 1. Auth fail-closed
  assertEquals((await handler(makeCronReq("wrong"))).status, 401);
  assertEquals((await handler(makeCronReq(""))).status, 401);

  // 2. Dry run sends 0 emails & excludes solo/complete teams
  const dryRes = await handler(makeCronReq("cron-secret-xyz", { dryRun: true }));
  assertEquals(dryRes.status, 200);
  const dryJson = await dryRes.json();
  assertEquals(dryJson.totalIncompleteTeams, 2);
  assertEquals(dryJson.wouldSend, 2);
  assertEquals(dryJson.sent, 0);
  assertEquals(delivered.length, 0);

  // 3. Transient failure on first email -> 1 failed, 1 sent, 1 left; re-run retries failed & skips sent
  failMode = "transient_once";
  const r1 = await (await handler(makeCronReq())).json();
  assertEquals(r1.sent, 1);
  assertEquals(r1.failed, 1);
  assertEquals(r1.left, 1);

  // Next day catch-up (day 6 left): retries ONLY the failed team using actual "6 days" left, never resending day-7-sent team!
  currentNow = day6Now;
  sentTodayCount = 0;
  const r2 = await (await handler(makeCronReq())).json();
  assertEquals(r2.sent, 1);
  assertEquals(r2.left, 0);
  assertEquals(delivered.length, 2);
  assertEquals(delivered[0].to, "unpaid@staging.test");
  assertEquals(delivered[0].subject.includes("7 days"), true);
  assertEquals(delivered[0].html.includes("Unpaid members"), true);
  assertEquals(delivered[0].html.includes("IST"), true);
  assertEquals(delivered[1].to, "empty@staging.test");
  assertEquals(delivered[1].subject.includes("6 days"), true);
  assertEquals(delivered[1].html.includes("Empty seats"), true);

  // Same milestone re-run -> duplicate protection sends 0
  const r2Dup = await (await handler(makeCronReq())).json();
  assertEquals(r2Dup.sent, 0);
  assertEquals(r2Dup.dueCount, 0);

  // 4. Daily cap = 1 on day 3 queues the 2nd team to day 2, warning shortfall if exceeding remaining runs
  currentNow = day3Now;
  dailyCap = 1;
  sentTodayCount = 0;
  delivered.length = 0;
  const r3 = await (await handler(makeCronReq())).json();
  assertEquals(r3.sent, 1);
  assertEquals(r3.left, 1);
  assertEquals(r3.queuedForNextRun, 1);
  assertEquals(delivered[0].subject.includes("3 days"), true);

  // Next day (2 days left): queued team gets "2 days", 3-day-already-sent team skipped!
  currentNow = Date.parse("2026-12-19T03:30:00.000Z");
  sentTodayCount = 0;
  const r3Next = await (await handler(makeCronReq())).json();
  assertEquals(r3Next.sent, 1);
  assertEquals(r3Next.left, 0);
  assertEquals(delivered[1].subject.includes("2 days"), true);

  // 5. Resend 429 rate limit stops immediately on day 1 and preserves left count
  currentNow = day1Now;
  dailyCap = 50;
  sentTodayCount = 0;
  delivered.length = 0;
  failMode = "rate_limit";
  const rRate = await (await handler(makeCronReq())).json();
  assertEquals(rRate.sent, 0);
  assertEquals(rRate.failed, 1);
  assertEquals(rRate.left, 2);
  assertEquals(rRate.stoppedReason, "resend_rate_or_daily_limit");

  // 6. Shortfall warning when incomplete teams > cap * remaining days
  dailyCap = 1;
  failMode = "none";
  teams = [
    ...baseTeams,
    {
      id: "reg-extra-1",
      pass_code: "TR27-AA00000005",
      team_name: "Extra 1",
      team_size: 3,
      status: "VERIFIED",
      created_at: "2026-12-05T00:00:00Z",
      leader_email: "ex1@staging.test",
      leader_name: "Ex 1",
      members: [],
    },
    {
      id: "reg-extra-2",
      pass_code: "TR27-AA00000006",
      team_name: "Extra 2",
      team_size: 3,
      status: "VERIFIED",
      created_at: "2026-12-06T00:00:00Z",
      leader_email: "ex2@staging.test",
      leader_name: "Ex 2",
      members: [],
    },
  ];
  const rShortfall = await (await handler(makeCronReq("cron-secret-xyz", { dryRun: true }))).json();
  assertEquals(rShortfall.dueCount, 4);
  assertEquals(rShortfall.unreachedBeforeCloseCount > 0, true);

  // 7. After registration closes, remaining queued reminders are dropped cleanly
  currentNow = afterCloseNow;
  const rClosed = await (await handler(makeCronReq())).json();
  assertEquals(rClosed.skippedReason, "registration_closed");
  assertEquals(rClosed.sent, 0);

  // 8. Manual registration_open = false skips even before deadline
  currentNow = day1Now;
  currentSettings = { registration_open: false, registration_closes_at: closeIso };
  const rManualClosed = await (await handler(makeCronReq())).json();
  assertEquals(rManualClosed.skippedReason, "registration_closed");

  // 9. Concurrent run lock blocks overlapping invocation with 409 RUN_IN_PROGRESS
  currentSettings = { registration_open: true, registration_closes_at: closeIso };
  const lockedHandler = makeSendClosingRemindersHandler({
    getCronSecret: () => "cron-secret-xyz",
    now: () => day1Now,
    getDailyCap: () => 50,
    getSendDelayMs: () => 0,
    acquireRunLock: async () => false,
    async getPortalSettings() {
      return currentSettings;
    },
    async listTeamRegistrations() {
      return { teams: baseTeams, error: null };
    },
    async getSentTodayCount() {
      return { count: 0, error: null };
    },
    async getSentIdempotencyKeys() {
      return { sentKeys: new Set(), error: null };
    },
    async sendEmail() {
      return { sent: true, status: "SENT" };
    },
  });
  const lockedRes = await lockedHandler(makeCronReq());
  assertEquals(lockedRes.status, 409);

  // 10. Acquired lock is released in finally even on run completion
  let lockReleased = false;
  const lockReleaseHandler = makeSendClosingRemindersHandler({
    getCronSecret: () => "cron-secret-xyz",
    now: () => day1Now,
    getDailyCap: () => 50,
    getSendDelayMs: () => 0,
    acquireRunLock: async () => true,
    releaseRunLock: async () => {
      lockReleased = true;
    },
    async getPortalSettings() {
      return currentSettings;
    },
    async listTeamRegistrations() {
      return { teams: baseTeams, error: null };
    },
    async getSentTodayCount() {
      return { count: 0, error: null };
    },
    async getSentIdempotencyKeys() {
      return { sentKeys: new Set(), error: null };
    },
    async sendEmail() {
      return { sent: true, status: "SENT" };
    },
  });
  const releaseRes = await lockReleaseHandler(makeCronReq());
  assertEquals(releaseRes.status, 200);
  assertEquals(lockReleased, true);
});

Deno.test("auth-email-gate fails closed with 503 auth_gate_unavailable when checkAuthGates returns null or throws", async () => {
  const deviceSecret = "device-hmac-secret-at-least-32-chars-ok";
  let gateMode: "null" | "throw" | "open" = "null";
  let forwardCalls = 0;

  const handler = makeAuthEmailGateHandler(
    {
      rateLimiter: makeInMemoryLimiter(),
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      deviceSecret,
      turnstileSecret: "turnstile-secret-123",
      async verifyTurnstile({ token }) {
        return token === "valid-captcha" ? { ok: true } : { ok: false, reason: "verification_failed" };
      },
      async checkAuthGates() {
        if (gateMode === "null") return null;
        if (gateMode === "throw") throw new Error("pricing_settings unavailable");
        return { signup_open: true, signin_open: true };
      },
      async forwardAuthRequest() {
        forwardCalls += 1;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    },
    ["http://localhost:3000"],
  );

  // Turnstile still rejects missing/invalid captcha before gate lookup
  const badCaptcha = await handler(
    new Request("http://localhost/auth-email-gate?action=signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "CF-Connecting-IP": "198.51.100.77" },
      body: JSON.stringify({ email: "fail@bce.ac.in" }),
    }),
  );
  assertEquals(badCaptcha.status, 403);
  assertEquals(forwardCalls, 0);

  for (const mode of ["null", "throw"] as const) {
    gateMode = mode;
    for (const action of ["signup", "otp", "recover", "resend"] as const) {
      const res = await handler(
        new Request(`http://localhost/auth-email-gate?action=${action}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3000",
            "CF-Connecting-IP": mode === "null" ? "198.51.100.78" : "198.51.100.79",
          },
          body: JSON.stringify({
            email: `${mode}-${action}@bce.ac.in`,
            gotrue_meta_security: { captcha_token: "valid-captcha" },
          }),
        }),
      );
      assertEquals(res.status, 503);
      const body = await res.json();
      assertEquals(body.error_code, "auth_gate_unavailable");
    }
  }
  assertEquals(forwardCalls, 0);

  gateMode = "open";
  const recoveredRes = await handler(
    new Request("http://localhost/auth-email-gate?action=otp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000", "CF-Connecting-IP": "198.51.100.80" },
      body: JSON.stringify({ email: "ok-after@bce.ac.in", gotrue_meta_security: { captcha_token: "valid-captcha" } }),
    }),
  );
  assertEquals(recoveredRes.status, 200);
  assertEquals(forwardCalls, 1);
});
