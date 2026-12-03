import { authenticateRequest, requirePrivilegedMfa, requireRole, type AuthLookup } from "../_shared/auth.ts";
import { createEdgeHandler } from "../_shared/edge.ts";
import { errorResponse, jsonResponse, parseJsonBody } from "../_shared/http.ts";
import { enforceRateLimit, type RateLimiter } from "../_shared/rateLimit.ts";
import { cleanText, isValidUuid, parseStrictInt } from "../_shared/validation.ts";

export interface ManageDocumentsDeps {
  authLookup: AuthLookup;
  rateLimiter: RateLimiter;
  listDocuments(): Promise<{ documents: Record<string, unknown>[]; error: string | null }>;
  createSignedUpload(path: string): Promise<{ signedUrl: string; token: string; publicUrl: string; error: string | null }>;
  getPublicUrl(path: string): string;
  insertDocument(row: Record<string, unknown>): Promise<{ data: Record<string, unknown> | null; error: string | null }>;
  updateDocument(id: string, updates: Record<string, unknown>): Promise<{ data: Record<string, unknown> | null; error: string | null }>;
  deleteDocument(id: string): Promise<{ storagePath: string | null; error: string | null }>;
  removeStorageObject(path: string): Promise<void>;
  writeAuditLog(entry: {
    actor_id: string;
    actor_role: string;
    action: string;
    target_table: string;
    target_id: string;
    details: Record<string, unknown>;
  }): Promise<void>;
}

const VALID_CATEGORIES = new Set(["Notice", "Circular", "Brochure", "Rulebook", "Schedule", "Result", "Other"]);
const VALID_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
]);
const MAX_FILE_BYTES = 26_214_400; // 25 MB

function sanitizeFilename(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? "document";
  const cleaned = base
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return (cleaned || "document").slice(0, 80);
}

function inferFormatLabel(filename: string | null, mimeType: string | null): string | null {
  if (filename && filename.includes(".")) {
    const ext = filename.split(".").pop()?.trim().toUpperCase();
    if (ext && ext.length <= 8) return ext;
  }
  switch (mimeType) {
    case "application/pdf":
      return "PDF";
    case "image/png":
      return "PNG";
    case "image/jpeg":
      return "JPG";
    case "image/webp":
      return "WEBP";
    case "text/plain":
      return "TXT";
    case "text/csv":
      return "CSV";
    default:
      return null;
  }
}

function isValidStoragePath(path: unknown): path is string {
  if (typeof path !== "string") return false;
  const trimmed = path.trim();
  return /^notices\/[0-9]{4}\/[a-zA-Z0-9._-]+$/.test(trimmed) && !trimmed.includes("..");
}

export function makeManageDocumentsHandler(deps: ManageDocumentsDeps, allowedOrigins?: string[]) {
  return createEdgeHandler(["GET", "POST", "PATCH"], async (req, corsHeaders) => {
    const authResult = await authenticateRequest(req, deps.authLookup, corsHeaders);
    if (!authResult.ok) return authResult.response;
    const actor = authResult.actor;

    const forbidden = requireRole(actor, ["admin", "super_admin"], corsHeaders);
    if (forbidden) return forbidden;
    const mfaDenied = requirePrivilegedMfa(actor, corsHeaders);
    if (mfaDenied) return mfaDenied;

    const rateLimited = await enforceRateLimit(
      deps.rateLimiter,
      `manage_docs:${actor.id}`,
      40,
      60,
      corsHeaders,
    );
    if (rateLimited) return rateLimited;

    if (req.method === "GET") {
      const res = await deps.listDocuments();
      if (res.error) return errorResponse(500, "FETCH_FAILED", "Could not load official documents.", corsHeaders);
      return jsonResponse({ documents: res.documents }, 200, corsHeaders);
    }

    const parsed = await parseJsonBody<Record<string, unknown>>(req);
    if (!parsed.ok) return errorResponse(parsed.status, "INVALID_JSON", parsed.message, corsHeaders);
    const body = parsed.data;

    if (req.method === "POST") {
      const action = body.action;

      if (action === "prepare_upload") {
        const rawName = cleanText(body.file_name, 1, 140);
        const mimeType = typeof body.mime_type === "string" ? body.mime_type.trim().toLowerCase() : "";
        const sizeBytes = parseStrictInt(body.size_bytes, 1, MAX_FILE_BYTES);

        if (!rawName) return errorResponse(400, "VALIDATION_ERROR", "Valid file_name is required.", corsHeaders);
        if (!VALID_MIME_TYPES.has(mimeType)) {
          return errorResponse(400, "VALIDATION_ERROR", "Unsupported file type. Upload PDF, Office docs, images, CSV, or TXT.", corsHeaders);
        }
        if (sizeBytes === null) {
          return errorResponse(400, "VALIDATION_ERROR", "File size must be between 1 byte and 25 MB.", corsHeaders);
        }

        const safeName = sanitizeFilename(rawName);
        const year = new Date().getUTCFullYear();
        const storagePath = `notices/${year}/${crypto.randomUUID()}-${safeName}`;
        const signed = await deps.createSignedUpload(storagePath);
        if (signed.error) {
          return errorResponse(500, "UPLOAD_PREP_FAILED", "Could not initialize storage upload.", corsHeaders);
        }

        return jsonResponse(
          {
            path: storagePath,
            token: signed.token,
            signed_url: signed.signedUrl,
            public_url: signed.publicUrl,
          },
          200,
          corsHeaders,
        );
      }

      if (action === "create_document") {
        const title = cleanText(body.title, 2, 160);
        if (!title) return errorResponse(400, "VALIDATION_ERROR", "Title must be 2 to 160 characters.", corsHeaders);

        const rawDesc = typeof body.description === "string" ? body.description.trim() : "";
        if (rawDesc.length > 1200) {
          return errorResponse(400, "VALIDATION_ERROR", "Description must be under 1200 characters.", corsHeaders);
        }

        const category = typeof body.category === "string" && VALID_CATEGORIES.has(body.category)
          ? body.category
          : null;
        if (!category) {
          return errorResponse(400, "VALIDATION_ERROR", "Invalid document category.", corsHeaders);
        }

        let storagePath: string | null = null;
        let fileUrl: string | null = null;
        let fileName: string | null = null;
        let mimeType: string | null = null;
        let sizeBytes: number | null = null;
        let formatLabel: string | null = null;

        if (body.storage_path !== undefined && body.storage_path !== null && body.storage_path !== "") {
          if (!isValidStoragePath(body.storage_path)) {
            return errorResponse(400, "VALIDATION_ERROR", "Invalid storage_path.", corsHeaders);
          }
          storagePath = body.storage_path.trim();
          fileUrl = deps.getPublicUrl(storagePath);
          fileName = cleanText(body.file_name, 1, 140) ?? sanitizeFilename(storagePath);
          const rawMime = typeof body.mime_type === "string" ? body.mime_type.trim().toLowerCase() : "";
          mimeType = VALID_MIME_TYPES.has(rawMime) ? rawMime : null;
          if (body.size_bytes !== undefined && body.size_bytes !== null) {
            const sb = parseStrictInt(body.size_bytes, 1, MAX_FILE_BYTES);
            if (sb === null) {
              return errorResponse(400, "VALIDATION_ERROR", "size_bytes must be between 1 byte and 25 MB.", corsHeaders);
            }
            sizeBytes = sb;
          }
          formatLabel = inferFormatLabel(fileName, mimeType);
        }

        const isPinned = body.is_pinned === true;
        const isActive = body.is_active !== false;

        const inserted = await deps.insertDocument({
          title,
          description: rawDesc,
          category,
          storage_path: storagePath,
          file_url: fileUrl,
          file_name: fileName,
          format_label: formatLabel,
          mime_type: mimeType,
          size_bytes: sizeBytes,
          is_pinned: isPinned,
          is_active: isActive,
          uploaded_by: actor.id,
          uploader_name: actor.full_name || actor.email || actor.role,
        });

        if (inserted.error || !inserted.data) {
          return errorResponse(500, "CREATE_FAILED", "Could not publish document record.", corsHeaders);
        }

        await deps.writeAuditLog({
          actor_id: actor.id,
          actor_role: actor.role,
          action: "DOCUMENT_PUBLISHED",
          target_table: "official_documents",
          target_id: String(inserted.data.id),
          details: { title, category, has_file: Boolean(storagePath) },
        });

        return jsonResponse({ document: inserted.data }, 201, corsHeaders);
      }

      if (action === "delete_document") {
        if (!isValidUuid(body.id)) {
          return errorResponse(400, "VALIDATION_ERROR", "Valid document id UUID is required.", corsHeaders);
        }
        const docId = body.id.trim();
        const del = await deps.deleteDocument(docId);
        if (del.error) {
          return errorResponse(400, "DELETE_FAILED", del.error, corsHeaders);
        }
        if (del.storagePath) {
          await deps.removeStorageObject(del.storagePath);
        }
        await deps.writeAuditLog({
          actor_id: actor.id,
          actor_role: actor.role,
          action: "DOCUMENT_DELETED",
          target_table: "official_documents",
          target_id: docId,
          details: { removed_storage_path: Boolean(del.storagePath) },
        });
        return jsonResponse({ deleted_id: docId }, 200, corsHeaders);
      }

      return errorResponse(400, "VALIDATION_ERROR", "Unknown action.", corsHeaders);
    }

    // PATCH update
    if (!isValidUuid(body.id)) {
      return errorResponse(400, "VALIDATION_ERROR", "Valid document id UUID is required.", corsHeaders);
    }
    const docId = body.id.trim();
    const updates: Record<string, unknown> = {};

    if (body.title !== undefined) {
      const title = cleanText(body.title, 2, 160);
      if (!title) return errorResponse(400, "VALIDATION_ERROR", "Title must be 2 to 160 characters.", corsHeaders);
      updates.title = title;
    }
    if (body.description !== undefined) {
      const desc = typeof body.description === "string" ? body.description.trim() : "";
      if (desc.length > 1200) return errorResponse(400, "VALIDATION_ERROR", "Description too long.", corsHeaders);
      updates.description = desc;
    }
    if (body.category !== undefined) {
      if (typeof body.category !== "string" || !VALID_CATEGORIES.has(body.category)) {
        return errorResponse(400, "VALIDATION_ERROR", "Invalid category.", corsHeaders);
      }
      updates.category = body.category;
    }
    if (typeof body.is_active === "boolean") updates.is_active = body.is_active;
    if (typeof body.is_pinned === "boolean") updates.is_pinned = body.is_pinned;

    if (Object.keys(updates).length === 0) {
      return errorResponse(400, "VALIDATION_ERROR", "No valid document updates provided.", corsHeaders);
    }

    const updated = await deps.updateDocument(docId, {
      ...updates,
      updated_at: new Date().toISOString(),
    });
    if (updated.error || !updated.data) {
      return errorResponse(400, "UPDATE_FAILED", updated.error ?? "Could not update document.", corsHeaders);
    }

    await deps.writeAuditLog({
      actor_id: actor.id,
      actor_role: actor.role,
      action: "DOCUMENT_UPDATED",
      target_table: "official_documents",
      target_id: docId,
      details: updates,
    });

    return jsonResponse({ document: updated.data }, 200, corsHeaders);
  }, allowedOrigins);
}
