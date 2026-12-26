import { createHmac, randomBytes } from 'node:crypto';

const REPAIR_SECRET = process.env.ORCA_REPAIR_TOKEN_SECRET;
const PREVIEW_ORIGINS = process.env.VERCEL_ENV === 'preview'
  ? ['https://slicer-git-danchu-dev-some6004.vercel.app', ...(process.env.VERCEL_URL ? ['https://' + process.env.VERCEL_URL] : [])]
  : [];
const ALLOWED_ORIGINS = new Set(['https://3d.danchu.me', ...PREVIEW_ORIGINS]);

export const config = { maxDuration: 10 };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!REPAIR_SECRET) {
    return res.status(503).json({ error: '수리 인증 설정이 없습니다.' });
  }
  const origin = req.headers.origin || req.body?.origin;
  if (!ALLOWED_ORIGINS.has(origin)) {
    return res.status(403).json({ error: '허용되지 않은 사이트입니다.' });
  }

  const now = Math.floor(Date.now() / 1000);
  const claims = Buffer.from(JSON.stringify({
    iat: now,
    exp: now + 300,
    origin,
    nonce: randomBytes(12).toString('hex'),
  })).toString('base64url');
  const signature = createHmac('sha256', REPAIR_SECRET).update(claims).digest('base64url');
  return res.status(200).json({
    ok: true,
    ready: true,
    token: claims + '.' + signature,
    engine: 'OrcaSlicer',
    version: '2.5.4',
  });
}
