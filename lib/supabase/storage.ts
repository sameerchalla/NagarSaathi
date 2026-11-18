import { createClient } from "@/lib/supabase/server";

export type StorageBucket = "grievance-photos" | "fix-photos";

/**
 * Creates a short-lived signed URL for a single private storage object.
 * Default expiration: 3600 seconds (60 minutes), as specified in architecture.md §2.4.
 */
export async function getSignedPhotoUrl(
  bucket: StorageBucket,
  path: string,
  expiresInSeconds = 3600
): Promise<string | null> {
  if (!path || path.trim() === "") return null;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, expiresInSeconds);

    if (error || !data?.signedUrl) {
      console.warn(`[Storage] Failed to generate signed URL for ${bucket}/${path}:`, error?.message);
      return null;
    }

    return data.signedUrl;
  } catch (err) {
    console.warn(`[Storage] Exception generating signed URL for ${bucket}/${path}:`, err);
    return null;
  }
}

/**
 * Creates signed URLs for an array of paths in parallel.
 */
export async function getSignedPhotoUrls(
  bucket: StorageBucket,
  paths: string[],
  expiresInSeconds = 3600
): Promise<string[]> {
  if (!paths || paths.length === 0) return [];

  const promises = paths.map((p) => getSignedPhotoUrl(bucket, p, expiresInSeconds));
  const results = await Promise.all(promises);

  return results.filter((url): url is string => Boolean(url));
}

/**
 * Helper to generate canonical storage paths as specified in architecture.md:
 * Intake: grievances/{grievanceId}/{uuid}.{ext}
 * Fix: fixes/{grievanceId}/{before|after}/{uuid}.{ext}
 */
export function buildStoragePath(params: {
  type: "intake" | "fix_before" | "fix_after";
  grievanceId: string;
  filename: string;
}): { bucket: StorageBucket; path: string } {
  const extension = params.filename.split(".").pop()?.toLowerCase() || "jpg";
  const fileUuid = crypto.randomUUID();

  if (params.type === "intake") {
    return {
      bucket: "grievance-photos",
      path: `grievances/${params.grievanceId}/${fileUuid}.${extension}`,
    };
  }

  const phase = params.type === "fix_before" ? "before" : "after";
  return {
    bucket: "fix-photos",
    path: `fixes/${params.grievanceId}/${phase}/${fileUuid}.${extension}`,
  };
}
