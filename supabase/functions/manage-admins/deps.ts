import { createSupabaseAuthLookup } from "../_shared/auth.ts";
import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import type { ManageAdminsDeps } from "./handler.ts";

// deno-lint-ignore no-explicit-any
export function createManageAdminsDeps(admin: any): ManageAdminsDeps {
  return {
    authLookup: createSupabaseAuthLookup(admin),
    rateLimiter: createDbRateLimiter(admin),
    async listStaffAndAssignments() {
      const [staffRes, assignRes] = await Promise.all([
        admin
          .from("profiles")
          .select("id, email, full_name, role, is_active, created_at")
          .in("role", ["super_admin", "admin", "coordinator", "gate_staff"])
          .order("created_at", { ascending: true }),
        admin
          .from("coordinator_assignments")
          .select(
            "id, coordinator_id, competition_id, created_at, coordinator:profiles!coordinator_assignments_coordinator_id_fkey(email, full_name), competition:competitions(id, title)",
          )
          .order("created_at", { ascending: false }),
      ]);
      if (staffRes.error || assignRes.error) {
        return {
          staff: [],
          assignments: [],
          error: staffRes.error?.message || assignRes.error?.message || "Failed",
        };
      }
      return { staff: staffRes.data ?? [], assignments: assignRes.data ?? [], error: null };
    },
    async findProfileByEmailOrId({ id, email }) {
      const query = admin.from("profiles").select("id, email, role, is_active");
      const { data, error } = id
        ? await query.eq("id", id).maybeSingle()
        : await query.eq("email", email ?? "").maybeSingle();
      if (error) {
        throw new Error(`Profile lookup failed: ${error.message}`);
      }
      return data ?? null;
    },
    async updateProfileRoleStatus(targetId, updates, actorId) {
      if (updates.role) {
        const { error } = await admin.rpc("manage_admins_set_role_tx", {
          p_actor_id: actorId,
          p_target_id: targetId,
          p_next_role: updates.role,
        });
        return error
          ? { error: error.message || "Failed to update role.", audited: false }
          : { error: null, audited: true };
      }

      if (typeof updates.is_active === "boolean") {
        const { data: prevRow, error: prevErr } = await admin
          .from("profiles")
          .select("is_active")
          .eq("id", targetId)
          .maybeSingle();
        if (prevErr || !prevRow) {
          return { error: prevErr?.message || "Profile not found", audited: false };
        }

        // Update DB first so authorization/role guards run before mutating GoTrue auth state
        const { data: txData, error: txErr } = await admin.rpc("manage_admins_set_active_tx", {
          p_actor_id: actorId,
          p_target_id: targetId,
          p_is_active: updates.is_active,
        });
        if (txErr) {
          return { error: txErr.message || "Failed to update account status.", audited: false };
        }

        if (typeof admin.auth?.admin?.updateUserById === "function") {
          const rollbackIsActive =
            typeof txData?.previous_is_active === "boolean"
              ? txData.previous_is_active
              : Boolean(prevRow.is_active);
          let banFailureMsg: string | null = null;
          try {
            const { error: banErr } = await admin.auth.admin.updateUserById(targetId, {
              ban_duration: updates.is_active ? "none" : "876000h",
            });
            if (banErr) {
              banFailureMsg = banErr.message || "Failed to update auth session ban state.";
            }
          } catch (err) {
            banFailureMsg =
              (err instanceof Error && err.message) || "Failed to update auth session ban state.";
          }

          if (banFailureMsg) {
            let stateDiverged = false;
            try {
              const { error: revertErr } = await admin.rpc("manage_admins_set_active_tx", {
                p_actor_id: actorId,
                p_target_id: targetId,
                p_is_active: rollbackIsActive,
              });
              if (revertErr) {
                stateDiverged = true;
                console.error(JSON.stringify({ event: "db_active_rollback_failed", targetId }));
              }
            } catch {
              stateDiverged = true;
              console.error(JSON.stringify({ event: "db_active_rollback_threw", targetId }));
            }
            try {
              const { error: authRevertErr } = await admin.auth.admin.updateUserById(targetId, {
                ban_duration: rollbackIsActive ? "none" : "876000h",
              });
              if (authRevertErr) {
                stateDiverged = true;
                console.error(JSON.stringify({ event: "auth_ban_rollback_failed", targetId }));
              }
            } catch {
              stateDiverged = true;
              console.error(JSON.stringify({ event: "auth_ban_rollback_threw", targetId }));
            }
            return { error: banFailureMsg, audited: false, state_diverged: stateDiverged };
          }
        }
        return { error: null, audited: true };
      }

      return { error: "No supported profile fields specified", audited: false };
    },
    async assignCoordinator(coordinatorId, competitionId, actorId) {
      const { data, error } = await admin.rpc("manage_admins_assign_coordinator_tx", {
        p_actor_id: actorId,
        p_coordinator_id: coordinatorId,
        p_competition_id: competitionId,
      });
      if (error) {
        return { data: null, error: error.message || "Failed to assign coordinator.", audited: false };
      }
      return { data, error: null, audited: true };
    },
    async removeCoordinatorAssignment(assignmentId, actorId) {
      const { error } = await admin.rpc("manage_admins_remove_coordinator_tx", {
        p_actor_id: actorId,
        p_assignment_id: assignmentId,
      });
      return error
        ? { error: error.message || "Failed to remove coordinator assignment.", audited: false }
        : { error: null, audited: true };
    },
    async writeAuditLog(entry) {
      const { error } = await admin.from("audit_logs").insert(entry);
      if (error) {
        throw new Error(`Audit log append failed: ${error.message}`);
      }
    },
  };
}
