import { list, del as deleteBlobs } from "@vercel/blob";
import { rpc } from "./_tenant.js";

export const config = { maxDuration: 60 };
const SHORT_RETENTION = [
  { prefix: "trial/", maxAgeMs: 30 * 60 * 1000 },
  { prefix: "repair/", maxAgeMs: 30 * 60 * 1000 },
];

function isAuthorized(req) {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret && req.headers.authorization === "Bearer " + secret);
}

async function listPrefix(prefix) {
  let cursor;
  const files = [];
  do {
    const page = await list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
    files.push(...page.blobs);
    cursor = page.cursor;
    if (!page.hasMore) break;
  } while (true);
  return files;
}

async function deleteInBatches(files, onDeleted) {
  let deleted = 0;
  for (let i = 0; i < files.length; i += 1000) {
    const batch = files.slice(i, i + 1000);
    if (!batch.length) continue;
    await deleteBlobs(batch.map(file => file.url));
    await onDeleted(batch);
    deleted += batch.length;
  }
  return deleted;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  if (!isAuthorized(req)) return res.status(401).json({ error: "Unauthorized" });

  const cleanupToken = process.env.DANCHU_CLEANUP_TOKEN;
  if (!cleanupToken) return res.status(503).json({ error: "Quote retention cleanup is not configured" });

  try {
    const now = Date.now();
    let deletedCount = 0;
    let deletedBytes = 0;
    const perPrefix = {};

    for (const policy of SHORT_RETENTION) {
      const files = await listPrefix(policy.prefix);
      const cutoff = now - policy.maxAgeMs;
      const expired = files.filter(file =>
        /\.stl$/i.test(file.pathname) &&
        !file.pathname.includes("..") &&
        new Date(file.uploadedAt).getTime() <= cutoff
      );
      const count = await deleteInBatches(expired, async () => {});
      perPrefix[policy.prefix] = {
        scanned: files.length,
        deleted: count,
        retentionMinutes: Math.round(policy.maxAgeMs / 60000),
      };
      deletedCount += count;
      deletedBytes += expired.reduce((sum, file) => sum + (file.size || 0), 0);
    }

    // Confirmed orders are retained for seven days from confirmation.
    // Submitted / unconfirmed quotes and orphaned uploads are deleted 30 minutes after upload.
    // Each runtime sees only its own tenant IDs. This prevents the preview cron
    // from ever listing or deleting production quote files in the shared Blob store.
    const tenantIdsResult = await rpc("blob_cleanup_tenant_ids", { p_token: cleanupToken });
    const tenantIds = Array.isArray(tenantIdsResult) ? tenantIdsResult.filter(id => /^[0-9a-f-]{36}$/i.test(id)) : [];
    const activePathsResult = await rpc("blob_cleanup_active_paths", { p_token: cleanupToken });
    const activePaths = new Set(Array.isArray(activePathsResult) ? activePathsResult : []);
    const quoteFiles = [];
    for (let i = 0; i < tenantIds.length; i += 5) {
      const batchIds = tenantIds.slice(i, i + 5);
      const pages = await Promise.all(batchIds.map(id => listPrefix("quotes/" + id + "/")));
      for (const files of pages) quoteFiles.push(...files);
    }
    const allowedTenantPrefix = new RegExp("^quotes/(" + tenantIds.join("|") + ")/[a-zA-Z0-9._/-]+\\.stl$", "i");
    const quoteCutoff = now - 30 * 60 * 1000;
    const expiredQuotes = quoteFiles.filter(file =>
      /\\.stl$/i.test(file.pathname) &&
      allowedTenantPrefix.test(file.pathname) &&
      !file.pathname.includes("..") &&
      !activePaths.has(file.pathname) &&
      new Date(file.uploadedAt).getTime() <= quoteCutoff
    );
    const quoteDeleteCount = await deleteInBatches(expiredQuotes, async batch => {
      const paths = batch.map(file => file.pathname);
      await rpc("blob_cleanup_mark_deleted", { p_token: cleanupToken, p_paths: paths });
    });
    perPrefix["quotes/"] = {
      tenantsScanned: tenantIds.length,
      scanned: quoteFiles.length,
      retainedConfirmed: activePaths.size,
      deleted: quoteDeleteCount,
      unconfirmedRetentionMinutes: 30,
      confirmedRetentionDays: 7,
    };
    deletedCount += quoteDeleteCount;
    deletedBytes += expiredQuotes.reduce((sum, file) => sum + (file.size || 0), 0);

    return res.status(200).json({
      ok: true,
      checkedAt: new Date(now).toISOString(),
      deletedCount,
      deletedBytes,
      perPrefix,
    });
  } catch (error) {
    console.error("[Blob cleanup]", error);
    return res.status(500).json({ error: error?.message || "STL 파일 정리에 실패했습니다." });
  }
}
