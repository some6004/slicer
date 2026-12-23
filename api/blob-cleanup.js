import { list, del as deleteBlobs } from '@vercel/blob';

export const config = { maxDuration: 60 };
const TEMP_PREFIXES = ['trial/', 'repair/'];
const MAX_AGE_MS = 10 * 60 * 1000;

function isAuthorized(req) {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret && req.headers.authorization === 'Bearer ' + secret);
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

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!isAuthorized(req)) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const cutoff = Date.now() - MAX_AGE_MS;
    let deletedCount = 0;
    let deletedBytes = 0;
    const perPrefix = {};
    for (const prefix of TEMP_PREFIXES) {
      const files = await listPrefix(prefix);
      const expired = files.filter(file =>
        /\.stl$/i.test(file.pathname) &&
        !file.pathname.includes('..') &&
        new Date(file.uploadedAt).getTime() <= cutoff
      );
      for (let i = 0; i < expired.length; i += 1000) {
        const batch = expired.slice(i, i + 1000);
        if (batch.length) await deleteBlobs(batch.map(file => file.url));
      }
      perPrefix[prefix] = { scanned: files.length, deleted: expired.length };
      deletedCount += expired.length;
      deletedBytes += expired.reduce((sum, file) => sum + (file.size || 0), 0);
    }
    return res.status(200).json({
      ok: true,
      cutoff: new Date(cutoff).toISOString(),
      deletedCount,
      deletedBytes,
      perPrefix,
      retainedPrefix: 'quotes/',
    });
  } catch (error) {
    console.error('[Blob cleanup]', error);
    return res.status(500).json({ error: error?.message || '임시 STL 정리에 실패했습니다.' });
  }
}
