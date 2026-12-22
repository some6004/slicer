import { createHmac, randomBytes } from 'node:crypto';

const REPAIR_URL = process.env.ORCA_REPAIR_URL;
const SECRET = process.env.ORCA_REPAIR_TOKEN_SECRET;

export default function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!REPAIR_URL || !SECRET) {
    return res.status(503).json({ error: 'OrcaSlicer 수리 서비스가 아직 연결되지 않았습니다.' });
  }
  const origin = req.headers.origin || req.body?.origin;
  if (origin !== 'https://3d.danchu.me') {
    return res.status(403).json({ error: '허용되지 않은 사이트입니다.' });
  }
  const now = Math.floor(Date.now() / 1000);
  const claims = Buffer.from(JSON.stringify({
    iat: now,
    exp: now + 120,
    origin,
    nonce: randomBytes(12).toString('hex')
  })).toString('base64url');
  const signature = createHmac('sha256', SECRET).update(claims).digest('base64url');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  return res.status(200).json({ token: claims + '.' + signature, repairUrl: REPAIR_URL });
}
