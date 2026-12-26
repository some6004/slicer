import { createHmac, timingSafeEqual } from 'node:crypto';

const PREVIEW_ORIGINS = process.env.VERCEL_ENV === 'preview'
  ? ['https://slicer-git-danchu-dev-some6004.vercel.app', ...(process.env.VERCEL_URL ? ['https://' + process.env.VERCEL_URL] : [])]
  : [];
const ALLOWED_ORIGINS = new Set(['https://3d.danchu.me', ...PREVIEW_ORIGINS]);

function verifyToken(req) {
  const secret = process.env.ORCA_REPAIR_TOKEN_SECRET;
  const authorization = req.headers.authorization || '';
  if (!secret || !authorization.startsWith('Bearer ')) {
    throw Object.assign(new Error('수리 인증이 필요합니다.'), { statusCode: 401 });
  }
  const parts = authorization.slice(7).split('.');
  if (parts.length !== 2) throw Object.assign(new Error('수리 인증 형식이 올바르지 않습니다.'), { statusCode: 401 });
  const [payload, signature] = parts;
  const expected = createHmac('sha256', secret).update(payload).digest();
  const supplied = Buffer.from(signature, 'base64url');
  if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) {
    throw Object.assign(new Error('수리 인증이 올바르지 않습니다.'), { statusCode: 401 });
  }
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  const now = Math.floor(Date.now() / 1000);
  if (!claims || claims.exp <= now || claims.iat > now + 30 || !ALLOWED_ORIGINS.has(claims.origin)) {
    throw Object.assign(new Error('수리 인증이 만료되었거나 유효하지 않습니다.'), { statusCode: 401 });
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (req.headers.origin && !ALLOWED_ORIGINS.has(req.headers.origin)) {
    return res.status(403).json({ error: '허용되지 않은 사이트입니다.' });
  }
  try {
    verifyToken(req);
    // Compatibility endpoint only. There is no disposable warmup VM because
    // that instance was stopped immediately and could not accelerate the next repair.
    return res.status(200).json({
      ok: true,
      ready: true,
      warmed: false,
      mode: 'on-demand',
      engine: 'OrcaSlicer 2.5.4',
    });
  } catch (error) {
    return res.status(Number(error?.statusCode) || 401).json({
      error: error?.message || '수리 서버 준비 상태를 확인하지 못했습니다.',
    });
  }
}
