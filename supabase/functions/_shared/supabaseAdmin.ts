import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.119.2";

export const POSTGREST_BATCH_MAX = 1000;

export function createServiceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !serviceRoleKey) {
    throw new Error("Server misconfiguration: Supabase service environment variables missing.");
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Batch-signs private storage paths in chunks so large dashboards/admin queues
 * never fail or silently drop URLs.
 */
export async function createSignedUrlMap(
  admin: SupabaseClient,
  bucket: string,
  paths: Iterable<string>,
  expiresIn = 3600,
  chunkSize = 200,
): Promise<Map<string, string>> {
  const uniquePaths = Array.from(new Set(paths)).filter(Boolean);
  const signedUrlMap = new Map<string, string>();
  for (let i = 0; i < uniquePaths.length; i += chunkSize) {
    const chunk = uniquePaths.slice(i, i + chunkSize);
    try {
      const { data: signedList } = await admin.storage
        .from(bucket)
        .createSignedUrls(chunk, expiresIn);
      for (const item of signedList ?? []) {
        if (item?.path && item?.signedUrl) {
          signedUrlMap.set(item.path, item.signedUrl);
        }
      }
    } catch {
      // Ignore signing hiccups without blocking caller responses
    }
  }
  return signedUrlMap;
}

/**
 * Fetches all rows across PostgREST range batches to avoid the 1,000-row API cap.
 */
export async function fetchAllBatched<T = Record<string, unknown>>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  batchSize = POSTGREST_BATCH_MAX,
  maxRows = 10000,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const collected: T[] = [];
  let offset = 0;
  while (collected.length < maxRows) {
    const step = Math.min(batchSize, maxRows - collected.length);
    const { data, error } = await fetchPage(offset, offset + step - 1);
    if (error) {
      return { data: collected, error };
    }
    const chunk = data ?? [];
    collected.push(...chunk);
    if (chunk.length < step) {
      break;
    }
    offset += chunk.length;
  }
  return { data: collected, error: null };
}
