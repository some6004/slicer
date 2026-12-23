import { createHmac, randomBytes } from 'node:crypto';

const REPAIR_URL = (process.env.ORCA_REPAIR_URL || '').replace(/\/+$/, '');
const REPAIR_SECRET = process.env.ORCA_REPAIR_TOKEN_SECRET;
const ALLOWED_ORIGIN = 'https://3d.danchu.me';

export const config = { maxDuration: 30 };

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

  try {
    const healthResponse = await fetch(REPAIR_URL + '/health', {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    });
    if (!healthResponse.ok) {
      throw new Error('수리 서버 상태 확인 실패 (' + healthResponse.status + ')');
    }
    const health = await healthResponse.json();
    if (!health.ok || health.engine !== 'OrcaSlicer' || health.version !== '2.5.4') {
      throw new Error('OrcaSlicer 2.5.4 수리 서버가 준비되지 않았습니다.');
    }
    if (req.body?.warmup === true) {
      return res.status(200).json({ ok: true, ready: true, engine: health.engine, version: health.version });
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
      engine: health.engine,
      version: health.version,
    });
  } catch (error) {
    console.error('[Orca repair server health]', error);
    return res.status(503).json({ error: error?.message || '수리 서버에 연결하지 못했습니다.' });
  }
}
