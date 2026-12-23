import { createHmac, randomBytes } from 'node:crypto';

const REPAIR_URL = (process.env.ORCA_REPAIR_URL || '').replace(/\/+$/, '');
const REPAIR_SECRET = process.env.ORCA_REPAIR_TOKEN_SECRET;
const ALLOWED_ORIGIN = 'https://3d.danchu.me';

export const config = { maxDuration: 10 };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!REPAIR_URL || !REPAIR_SECRET) {
    return res.status(503).json({ error: '수리 서버 연결 설정이 없습니다.' });
  }
  const origin = req.headers.origin || req.body?.origin;
  if (origin !== ALLOWED_ORIGIN) {
    return res.status(403).json({ error: '허용되지 않은 사이트입니다.' });
  }

  // Render health checks are deliberately not polled here. The previous
  // warm-up path repeatedly launched OrcaSlicer --help and triggered 429s.
  if (req.body?.warmup === true) {
    return res.status(200).json({ ok: true, ready: true, engine: 'OrcaSlicer', version: '2.5.4' });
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
    token: claims + '.' + signature,
    repairUrl: REPAIR_URL,
    engine: 'OrcaSlicer',
    version: '2.5.4',
  });
}
