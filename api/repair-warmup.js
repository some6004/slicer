import { Sandbox } from '@vercel/sandbox';
import { createHmac, timingSafeEqual } from 'node:crypto';

const TEAM_ID = 'team_JhwHO0hq9hBosF0c6mDphhlv';
const PROJECT_ID = 'prj_CgIPThllK03HbPlARsdsQnXpB2fE';
const ALLOWED_ORIGIN = 'https://3d.danchu.me';
export const config = { maxDuration: 60 };

function verifyToken(req) {
  const secret = process.env.ORCA_REPAIR_TOKEN_SECRET;
  const authorization = req.headers.authorization || '';
  if (!secret || !authorization.startsWith('Bearer ')) throw Object.assign(new Error('수리 인증이 필요합니다.'), { statusCode: 401 });
  const parts = authorization.slice(7).split('.');
  if (parts.length !== 2) throw Object.assign(new Error('수리 인증 형식이 올바르지 않습니다.'), { statusCode: 401 });
  const [payload, signature] = parts;
  const expected = createHmac('sha256', secret).update(payload).digest();
  const supplied = Buffer.from(signature, 'base64url');
  if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) throw Object.assign(new Error('수리 인증이 올바르지 않습니다.'), { statusCode: 401 });
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  const now = Math.floor(Date.now() / 1000);
  if (!claims || claims.exp <= now || claims.iat > now + 30 || claims.origin !== ALLOWED_ORIGIN) throw Object.assign(new Error('수리 인증이 만료되었거나 유효하지 않습니다.'), { statusCode: 401 });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (req.headers.origin && req.headers.origin !== ALLOWED_ORIGIN) return res.status(403).json({ error: '허용되지 않은 사이트입니다.' });
  let sandbox;
  try {
    verifyToken(req);
    const snapshotId = process.env.ORCA_REPAIR_SNAPSHOT_ID;
    const oidcToken = req.headers['x-vercel-oidc-token'];
    if (!snapshotId || typeof oidcToken !== 'string' || !oidcToken) throw Object.assign(new Error('수리 실행 환경을 확인할 수 없습니다.'), { statusCode: 503 });
    sandbox = await Sandbox.create({
      teamId: TEAM_ID, projectId: PROJECT_ID, token: oidcToken,
      source: { type: 'snapshot', snapshotId }, resources: { vcpus: 2 },
      region: 'icn1', timeout: 60000, persistent: false, networkPolicy: 'deny-all',
    });
    const result = await sandbox.runCommand('true', [], { timeoutMs: 30000 });
    if (result.exitCode !== 0) throw new Error('수리 Sandbox 사전 실행에 실패했습니다.');
    return res.status(200).json({ ok: true, ready: true, engine: 'OrcaSlicer 2.5.4' });
  } catch (error) {
    console.error('[repair warmup]', error);
    return res.status(Number(error?.statusCode) || 503).json({ error: error?.message || '수리 서버 사전 준비 실패' });
  } finally {
    if (sandbox) try { await sandbox.stop(); } catch (error) { console.error('[repair warmup stop]', error); }
  }
}
