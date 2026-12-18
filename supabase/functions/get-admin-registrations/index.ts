import { createSupabaseAuthLookup } from "../_shared/auth.ts";
import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import {
  createServiceClient,
  createSignedUrlMap,
  fetchAllBatched,
  POSTGREST_BATCH_MAX,
} from "../_shared/supabaseAdmin.ts";
import { makeGetAdminRegistrationsHandler, sanitizeAuditLogRow } from "./handler.ts";

const SCREENSHOT_BUCKET = "payment-screenshots";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeGetAdminRegistrationsHandler({
    authLookup: createSupabaseAuthLookup(admin),
    rateLimiter: createDbRateLimiter(admin),
    async queryRegistrations(q) {
      const buildFilteredQuery = () => {
        let query = admin
          .from("registrations")
          .select(
            `
          *,
          profile:profiles!registrations_user_id_fkey(email, year_of_study, tshirt_size, has_paid_first_pass),
          primary_competition:competitions!registrations_primary_arena_id_fkey(id, title, category),
          arenas:registration_arenas(competition_id, is_primary, fee_snapshot_inr, team_name, team_size, competition:competitions(id, title)),
          payments(id, utr_number, amount_inr, status, rejection_reason, submitted_at, verified_at, verified_by, screenshot_path),
          members:registration_members(id, user_id, full_name, roll_number, fee_inr, event_fee_snapshot_inr, accommodation_id, accommodation_days, accommodation_fee_snapshot_inr, payment_status, wants_mess, wants_stay, accommodation_fee_inr, accommodation_payment_status, accommodation_utr_number, accommodation_rejection_reason, accommodation_submitted_at, accommodation_verified_at)
        `,
            { count: "exact" },
          )
          .order("created_at", { ascending: false })
          .order("submitted_at", { referencedTable: "payments", ascending: false });

        if (q.status) {
          query = query.eq("status", q.status);
        }
        if (q.competitionId) {
          query = query.eq("primary_arena_id", q.competitionId);
        }
        if (q.search) {
          query = query.or(
            `full_name.ilike.%${q.search}%,pass_code.ilike.%${q.search}%,team_name.ilike.%${q.search}%,phone.ilike.%${q.search}%,college.ilike.%${q.search}%,roll_number.ilike.%${q.search}%`,
          );
        }
        return query;
      };

      if (q.exportCsv) {
        const collected: Record<string, unknown>[] = [];
        let totalCount = 0;
        let cursor = q.offset;
        while (collected.length < q.limit) {
          const batchSize = Math.min(POSTGREST_BATCH_MAX, q.limit - collected.length);
          const batchRes = await buildFilteredQuery().range(cursor, cursor + batchSize - 1);
          if (batchRes.error) {
            return { rows: [], total: 0, summary: {}, analytics: null, auditLogs: [], auditTotal: 0, error: batchRes.error.message };
          }
          totalCount = batchRes.count ?? totalCount;
          const chunk = batchRes.data ?? [];
          collected.push(...chunk);
          if (chunk.length < batchSize || cursor + chunk.length >= totalCount) {
            break;
          }
          cursor += chunk.length;
        }
        return {
          rows: collected,
          total: totalCount || collected.length,
          summary: {},
          analytics: null,
          auditLogs: [],
          auditTotal: 0,
          error: null,
        };
      }

      const query = buildFilteredQuery().range(q.offset, q.offset + q.limit - 1);

      let auditQuery = admin
        .from("audit_logs")
        .select(
          "id, actor_id, actor_role, action, target_table, target_id, details, created_at, actor:profiles!audit_logs_actor_id_fkey(full_name)",
          { count: "exact" },
        )
        .order("created_at", { ascending: false });

      if (q.auditAction) {
        auditQuery = auditQuery.eq("action", q.auditAction);
      }
      auditQuery = auditQuery.range(q.auditOffset, q.auditOffset + q.auditLimit - 1);

      const buildMemberPaymentsQuery = () => {
        let mp = admin
          .from("registration_members")
          .select(
            `
            id, registration_id, user_id, full_name, roll_number, fee_inr, event_fee_snapshot_inr, accommodation_id, accommodation_days, accommodation_fee_snapshot_inr, payment_status, utr_number, rejection_reason, submitted_at, verified_at, joined_at, screenshot_path,
            wants_mess, wants_stay, accommodation_fee_inr, accommodation_payment_status, accommodation_utr_number, accommodation_rejection_reason, accommodation_submitted_at, accommodation_verified_at, accommodation_screenshot_path,
            profile:profiles!registration_members_user_id_fkey(email, phone, college, branch, year_of_study, tshirt_size, has_paid_first_pass),
            registration:registrations(id, pass_code, team_name, primary_arena_id, full_name, accommodation_payment_mode)
          `,
          )
          .order("submitted_at", { ascending: false, nullsFirst: false })
          .order("joined_at", { ascending: false });

        if (q.status === "PENDING_VERIFICATION") {
          mp = mp.or("payment_status.eq.PENDING_VERIFICATION,payment_status.eq.REFUND_REVIEW,accommodation_payment_status.eq.submitted");
        } else if (q.status) {
          mp = mp.or(`payment_status.eq.${q.status},accommodation_payment_status.neq.not_required`);
        }
        return mp;
      };

      // Independent of main registration status filter/pagination so VERIFIED leaders submitting separate stay UTRs stay in queue.
      const buildLeaderAccomQuery = () => {
        let la = admin
          .from("registrations")
          .select(
            `
            id, pass_code, full_name, roll_number, accommodation_id, accommodation_days,
            accommodation_payment_mode, leader_wants_mess, leader_wants_stay,
            leader_accommodation_fee_inr, leader_accommodation_payment_status,
            leader_accommodation_utr_number, leader_accommodation_rejection_reason,
            leader_accommodation_submitted_at, leader_accommodation_verified_at,
            leader_accommodation_screenshot_path,
            profile:profiles!registrations_user_id_fkey(email)
          `,
          )
          .eq("accommodation_payment_mode", "individual");
        if (q.status === "PENDING_VERIFICATION") {
          la = la.eq("leader_accommodation_payment_status", "submitted");
        } else {
          la = la.neq("leader_accommodation_payment_status", "not_required");
        }
        return la.order("leader_accommodation_submitted_at", { ascending: false, nullsFirst: false });
      };

      const [rowsRes, summaryRes, analyticsRes, memberPayRes, leaderAccomRes, auditRes] = await Promise.all([
        query,
        admin.rpc("get_registration_summary"),
        admin.rpc("get_admin_dashboard_analytics"),
        fetchAllBatched<Record<string, unknown>>((from, to) => buildMemberPaymentsQuery().range(from, to)),
        fetchAllBatched<Record<string, unknown>>((from, to) => buildLeaderAccomQuery().range(from, to)),
        auditQuery,
      ]);

      if (rowsRes.error) {
        return { rows: [], total: 0, summary: {}, analytics: null, memberPayments: [], auditLogs: [], auditTotal: 0, error: rowsRes.error.message };
      }
      if (summaryRes.error) {
        return { rows: [], total: 0, summary: {}, analytics: null, memberPayments: [], auditLogs: [], auditTotal: 0, error: summaryRes.error.message };
      }
      if (auditRes.error) {
        return { rows: [], total: 0, summary: {}, analytics: null, memberPayments: [], auditLogs: [], auditTotal: 0, error: auditRes.error.message };
      }

      const rawRows = (rowsRes.data ?? []) as Record<string, unknown>[];
      const rawMembers = memberPayRes.error ? [] : ((memberPayRes.data ?? []) as Record<string, unknown>[]);
      const rawLeaderAccoms = leaderAccomRes.error ? [] : ((leaderAccomRes.data ?? []) as Record<string, unknown>[]);

      const shotPaths = new Set<string>();
      for (const r of rawRows) {
        if (typeof r.pending_screenshot_path === "string" && r.pending_screenshot_path) {
          shotPaths.add(r.pending_screenshot_path);
        }
        if (typeof r.leader_accommodation_screenshot_path === "string" && r.leader_accommodation_screenshot_path) {
          shotPaths.add(r.leader_accommodation_screenshot_path);
        }
        const pays = Array.isArray(r.payments) ? (r.payments as Record<string, unknown>[]) : [];
        for (const p of pays) {
          if (typeof p.screenshot_path === "string" && p.screenshot_path) {
            shotPaths.add(p.screenshot_path);
          }
        }
      }
      for (const m of rawMembers) {
        if (typeof m.screenshot_path === "string" && m.screenshot_path) {
          shotPaths.add(m.screenshot_path);
        }
        if (typeof m.accommodation_screenshot_path === "string" && m.accommodation_screenshot_path) {
          shotPaths.add(m.accommodation_screenshot_path);
        }
      }
      for (const lr of rawLeaderAccoms) {
        if (typeof lr.leader_accommodation_screenshot_path === "string" && lr.leader_accommodation_screenshot_path) {
          shotPaths.add(lr.leader_accommodation_screenshot_path);
        }
      }

      const signedUrlMap = await createSignedUrlMap(admin, SCREENSHOT_BUCKET, shotPaths);

      const rows = rawRows.map((r) => {
        const pendingPath = typeof r.pending_screenshot_path === "string" ? r.pending_screenshot_path : null;
        const leaderAccomPath = typeof r.leader_accommodation_screenshot_path === "string"
          ? r.leader_accommodation_screenshot_path
          : null;
        const pays = Array.isArray(r.payments)
          ? (r.payments as Record<string, unknown>[]).map((p) => {
              const sPath = typeof p.screenshot_path === "string" ? p.screenshot_path : null;
              return {
                ...p,
                screenshot_url: sPath ? (signedUrlMap.get(sPath) ?? null) : null,
              };
            })
          : [];
        return {
          ...r,
          pending_screenshot_url: pendingPath ? (signedUrlMap.get(pendingPath) ?? null) : null,
          leader_accommodation_screenshot_url: leaderAccomPath ? (signedUrlMap.get(leaderAccomPath) ?? null) : null,
          payments: pays,
        };
      });

      const memberPayments = rawMembers.map((m) => {
        const sPath = typeof m.screenshot_path === "string" ? m.screenshot_path : null;
        const accomPath = typeof m.accommodation_screenshot_path === "string" ? m.accommodation_screenshot_path : null;
        return {
          ...m,
          screenshot_url: sPath ? (signedUrlMap.get(sPath) ?? null) : null,
          accommodation_screenshot_url: accomPath ? (signedUrlMap.get(accomPath) ?? null) : null,
        };
      });

      const leaderAccommodationPayments = rawLeaderAccoms.map((lr) => {
        const accomPath = typeof lr.leader_accommodation_screenshot_path === "string"
          ? lr.leader_accommodation_screenshot_path
          : null;
        return {
          ...lr,
          leader_accommodation_screenshot_url: accomPath ? (signedUrlMap.get(accomPath) ?? null) : null,
        };
      });

      // deno-lint-ignore no-explicit-any
      const summaryRow = Array.isArray(summaryRes.data) ? summaryRes.data[0] : (summaryRes.data as any);
      const summary = {
        total_registrations: Number(summaryRow?.total_registrations ?? 0),
        pending_payment: Number(summaryRow?.pending_payment ?? 0),
        pending_verification: Number(summaryRow?.pending_verification ?? 0),
        verified: Number(summaryRow?.verified ?? 0),
        rejected: Number(summaryRow?.rejected ?? 0),
        verified_revenue_inr: Number(summaryRow?.verified_revenue_inr ?? 0),
      };

      const sanitizedAuditLogs = (auditRes.data ?? []).map(sanitizeAuditLogRow);

      return {
        rows,
        total: rowsRes.count ?? 0,
        summary,
        analytics: analyticsRes?.error ? null : (analyticsRes?.data ?? null),
        memberPayments,
        leaderAccommodationPayments,
        auditLogs: sanitizedAuditLogs,
        auditTotal: auditRes.count ?? sanitizedAuditLogs.length,
        error: null,
      };
    },
    async queryUsers(q) {
      let profilesQuery = admin
        .from("profiles")
        .select(
          "id, email, full_name, roll_number, phone, college, branch, year_of_study, tshirt_size, role, is_active, has_paid_first_pass, first_pass_verified_at, created_at",
          { count: "exact" },
        )
        .order("created_at", { ascending: false });

      if (q.role) {
        profilesQuery = profilesQuery.eq("role", q.role);
      }
      if (q.search) {
        profilesQuery = profilesQuery.or(
          `full_name.ilike.%${q.search}%,email.ilike.%${q.search}%,roll_number.ilike.%${q.search}%,phone.ilike.%${q.search}%,college.ilike.%${q.search}%,branch.ilike.%${q.search}%`,
        );
      }

      const [
        pageRes,
        totalCountRes,
        participantCountRes,
        coordinatorCountRes,
        gateStaffCountRes,
        adminCountRes,
        verifiedFirstPassCountRes,
      ] = await Promise.all([
        profilesQuery.range(q.offset, q.offset + q.limit - 1),
        admin.from("profiles").select("id", { count: "exact", head: true }),
        admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "participant"),
        admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "coordinator"),
        admin.from("profiles").select("id", { count: "exact", head: true }).eq("role", "gate_staff"),
        admin.from("profiles").select("id", { count: "exact", head: true }).in("role", ["admin", "super_admin"]),
        admin.from("profiles").select("id", { count: "exact", head: true }).eq("has_paid_first_pass", true),
      ]);

      if (pageRes.error) {
        return { users: [], total: 0, error: pageRes.error.message };
      }

      const profiles = (pageRes.data ?? []) as Record<string, unknown>[];
      const userIds = profiles.map((p) => String(p.id)).filter(Boolean);

      const summary = {
        total_users: totalCountRes.error ? 0 : (totalCountRes.count ?? 0),
        participants: participantCountRes.error ? 0 : (participantCountRes.count ?? 0),
        coordinators: coordinatorCountRes.error ? 0 : (coordinatorCountRes.count ?? 0),
        gate_staff: gateStaffCountRes.error ? 0 : (gateStaffCountRes.count ?? 0),
        admins: adminCountRes.error ? 0 : (adminCountRes.count ?? 0),
        verified_first_pass: verifiedFirstPassCountRes.error ? 0 : (verifiedFirstPassCountRes.count ?? 0),
      };

      if (userIds.length === 0) {
        return { users: [], total: pageRes.count ?? 0, summary, error: null };
      }

      const [ownedRes, joinedRes, coordRes] = await Promise.all([
        fetchAllBatched<Record<string, unknown>>((from, to) =>
          admin
            .from("registrations")
            .select(`
              id, user_id, pass_code, team_name, primary_arena_id, team_size, accommodation_id, computed_total_inr, status, created_at,
              primary_competition:competitions!registrations_primary_arena_id_fkey(id, title),
              arenas:registration_arenas(competition_id, is_primary, team_name, team_size, competition:competitions(id, title)),
              members:registration_members(id, user_id, full_name, roll_number, payment_status)
            `)
            .in("user_id", userIds)
            .order("created_at", { ascending: false })
            .range(from, to),
        ),
        fetchAllBatched<Record<string, unknown>>((from, to) =>
          admin
            .from("registration_members")
            .select(`
              id, user_id, registration_id, fee_inr, payment_status, utr_number, joined_at, verified_at,
              registration:registrations(
                id, pass_code, team_name, full_name, primary_arena_id, team_size, status,
                primary_competition:competitions!registrations_primary_arena_id_fkey(id, title),
                arenas:registration_arenas(competition_id, is_primary, team_name, team_size, competition:competitions(id, title))
              )
            `)
            .in("user_id", userIds)
            .order("joined_at", { ascending: false })
            .range(from, to),
        ),
        fetchAllBatched<Record<string, unknown>>((from, to) =>
          admin
            .from("coordinator_assignments")
            .select("id, coordinator_id, competition_id, competition:competitions(id, title)")
            .in("coordinator_id", userIds)
            .range(from, to),
        ),
      ]);

      const authById = new Map<string, { last_sign_in_at: string | null; auth_provider: string | null }>();
      try {
        const pendingUserIds = new Set(userIds);
        let authPage = 1;
        while (pendingUserIds.size > 0 && authPage <= 50) {
          const authRes = await admin.auth.admin.listUsers({ page: authPage, perPage: 1000 });
          const authUsers = authRes?.data?.users ?? [];
          for (const u of authUsers) {
            const uid = String(u.id);
            authById.set(uid, {
              last_sign_in_at: u.last_sign_in_at ?? null,
              auth_provider: typeof u.app_metadata?.provider === "string" ? u.app_metadata.provider : null,
            });
            pendingUserIds.delete(uid);
          }
          // deno-lint-ignore no-explicit-any
          const nextPage = (authRes?.data as any)?.nextPage ?? null;
          if (!nextPage && authUsers.length < 1000) {
            break;
          }
          authPage = typeof nextPage === "number" && nextPage > authPage ? nextPage : authPage + 1;
        }
        if (pendingUserIds.size > 0) {
          await Promise.all(
            Array.from(pendingUserIds).map(async (uid) => {
              const singleRes = await admin.auth.admin.getUserById(uid).catch(() => null);
              const u = singleRes?.data?.user;
              if (u) {
                authById.set(uid, {
                  last_sign_in_at: u.last_sign_in_at ?? null,
                  auth_provider: typeof u.app_metadata?.provider === "string" ? u.app_metadata.provider : null,
                });
              }
            }),
          );
        }
      } catch {
        // Non-fatal if auth admin listing is unavailable
      }

      const ownedByUser = new Map<string, Record<string, unknown>[]>();
      for (const reg of (ownedRes.data ?? []) as Record<string, unknown>[]) {
        const uid = String(reg.user_id ?? "");
        if (!ownedByUser.has(uid)) ownedByUser.set(uid, []);
        ownedByUser.get(uid)!.push(reg);
      }

      const joinedByUser = new Map<string, Record<string, unknown>[]>();
      for (const mem of (joinedRes.data ?? []) as Record<string, unknown>[]) {
        const uid = String(mem.user_id ?? "");
        if (!joinedByUser.has(uid)) joinedByUser.set(uid, []);
        joinedByUser.get(uid)!.push(mem);
      }

      const coordByUser = new Map<string, Record<string, unknown>[]>();
      for (const ca of (coordRes.data ?? []) as Record<string, unknown>[]) {
        const uid = String(ca.coordinator_id ?? "");
        if (!coordByUser.has(uid)) coordByUser.set(uid, []);
        coordByUser.get(uid)!.push(ca);
      }

      const users = profiles.map((p) => {
        const uid = String(p.id);
        const owned = ownedByUser.get(uid) ?? [];
        const joined = joinedByUser.get(uid) ?? [];
        const assignments = coordByUser.get(uid) ?? [];
        const authMeta = authById.get(uid) ?? { last_sign_in_at: null, auth_provider: null };

        // Build unified event participation summary (strictly VERIFIED registrations/memberships)
        const eventsMap = new Map<string, Record<string, unknown>>();
        for (const reg of owned) {
          if (String(reg.status ?? "").toUpperCase() !== "VERIFIED") continue;
          const teamSize = Number(reg.team_size ?? 1);
          const roleInEvent = teamSize > 1 ? "Team Leader" : "Solo Entry";
          const passCode = reg.pass_code;
          const status = reg.status;
          const primaryId = String(reg.primary_arena_id ?? "");
          // deno-lint-ignore no-explicit-any
          const primaryTitle = String((reg.primary_competition as any)?.title || primaryId);
          if (primaryId && !eventsMap.has(primaryId)) {
            eventsMap.set(primaryId, {
              competition_id: primaryId,
              title: primaryTitle,
              participation_role: roleInEvent,
              pass_code: passCode,
              team_name: reg.team_name ?? "",
              status,
            });
          }
          const arenas = Array.isArray(reg.arenas) ? (reg.arenas as Record<string, unknown>[]) : [];
          for (const a of arenas) {
            const cid = String(a.competition_id ?? "");
            // deno-lint-ignore no-explicit-any
            const cTitle = String((a.competition as any)?.title || cid);
            if (cid && !eventsMap.has(cid)) {
              eventsMap.set(cid, {
                competition_id: cid,
                title: cTitle,
                participation_role: Number(a.team_size ?? teamSize) > 1 ? "Team Leader" : "Solo Entry",
                pass_code: passCode,
                team_name: a.team_name ?? reg.team_name ?? "",
                status,
              });
            }
          }
        }
        for (const mem of joined) {
          if (String(mem.payment_status ?? "").toUpperCase() !== "VERIFIED") continue;
          const reg = (mem.registration as Record<string, unknown> | null) ?? null;
          if (!reg) continue;
          const passCode = reg.pass_code;
          const status = mem.payment_status;
          const primaryId = String(reg.primary_arena_id ?? "");
          // deno-lint-ignore no-explicit-any
          const primaryTitle = String((reg.primary_competition as any)?.title || primaryId);
          if (primaryId && !eventsMap.has(primaryId)) {
            eventsMap.set(primaryId, {
              competition_id: primaryId,
              title: primaryTitle,
              participation_role: "Team Member",
              pass_code: passCode,
              team_name: reg.team_name ?? "",
              status,
            });
          }
          const arenas = Array.isArray(reg.arenas) ? (reg.arenas as Record<string, unknown>[]) : [];
          for (const a of arenas) {
            const cid = String(a.competition_id ?? "");
            // deno-lint-ignore no-explicit-any
            const cTitle = String((a.competition as any)?.title || cid);
            if (cid && !eventsMap.has(cid)) {
              eventsMap.set(cid, {
                competition_id: cid,
                title: cTitle,
                participation_role: "Team Member",
                pass_code: passCode,
                team_name: a.team_name ?? reg.team_name ?? "",
                status,
              });
            }
          }
        }

        return {
          ...p,
          last_sign_in_at: authMeta.last_sign_in_at,
          auth_provider: authMeta.auth_provider,
          owned_registrations: owned,
          joined_teams: joined,
          coordinator_assignments: assignments,
          participating_events: Array.from(eventsMap.values()),
        };
      });

      return {
        users,
        total: pageRes.count ?? users.length,
        summary,
        error: null,
      };
    },
  });
  return handler(req);
});
