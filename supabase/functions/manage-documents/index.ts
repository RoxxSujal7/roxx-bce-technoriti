import { createSupabaseAuthLookup } from "../_shared/auth.ts";
import { createDbRateLimiter } from "../_shared/rateLimit.ts";
import { createServiceClient } from "../_shared/supabaseAdmin.ts";
import { makeManageDocumentsHandler } from "./handler.ts";

const BUCKET = "official-documents";

Deno.serve((req) => {
  const admin = createServiceClient();
  const handler = makeManageDocumentsHandler({
    authLookup: createSupabaseAuthLookup(admin),
    rateLimiter: createDbRateLimiter(admin),
    async listDocuments() {
      const { data, error } = await admin
        .from("official_documents")
        .select("*")
        .order("is_pinned", { ascending: false })
        .order("created_at", { ascending: false });
      return error ? { documents: [], error: error.message } : { documents: data ?? [], error: null };
    },
    async createSignedUpload(path: string) {
      const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
      if (error || !data) {
        return { signedUrl: "", token: "", publicUrl: "", error: error?.message ?? "Signed upload failed" };
      }
      const { data: pubData } = admin.storage.from(BUCKET).getPublicUrl(path);
      return {
        signedUrl: data.signedUrl,
        token: data.token,
        publicUrl: pubData.publicUrl,
        error: null,
      };
    },
    getPublicUrl(path: string) {
      const { data } = admin.storage.from(BUCKET).getPublicUrl(path);
      return data.publicUrl;
    },
    async insertDocument(row) {
      const { data, error } = await admin
        .from("official_documents")
        .insert(row)
        .select("*")
        .single();
      return error ? { data: null, error: error.message } : { data, error: null };
    },
    async updateDocument(id, updates) {
      const { data, error } = await admin
        .from("official_documents")
        .update(updates)
        .eq("id", id)
        .select("*")
        .single();
      return error ? { data: null, error: error.message } : { data, error: null };
    },
    async deleteDocument(id) {
      const { data, error } = await admin
        .from("official_documents")
        .delete()
        .eq("id", id)
        .select("id, storage_path")
        .maybeSingle();
      if (error) return { storagePath: null, error: error.message };
      if (!data) return { storagePath: null, error: "Document not found." };
      return { storagePath: data.storage_path ?? null, error: null };
    },
    async removeStorageObject(path: string) {
      await admin.storage.from(BUCKET).remove([path]).catch(() => {});
    },
    async writeAuditLog(entry) {
      const { error } = await admin.from("audit_logs").insert(entry);
      if (error) {
        throw new Error(`Audit log append failed: ${error.message}`);
      }
    },
  });
  return handler(req);
});
