import { createHmac, randomBytes } from 'node:crypto';
import { Sandbox } from '@vercel/sandbox';

const SANDBOX_NAME = 'danchu-orca-repair';
const PORT = 10000;
const REPAIR_SECRET = process.env.ORCA_REPAIR_TOKEN_SECRET;

async function startRepairServer(sandbox) {
  await sandbox.runCommand({
    cmd: '/opt/danchu-repair/venv/bin/uvicorn',
    args: ['main:app', '--host', '0.0.0.0', '--port', String(PORT)],
    cwd: '/opt/danchu-repair',
    env: {
      ORCA_BIN: '/opt/orca/squashfs-root/AppRun',
      REPAIR_TOKEN_SECRET: REPAIR_SECRET,
      ALLOWED_ORIGINS: 'https://3d.danchu.me',
      MAX_UPLOAD_BYTES: String(100 * 1024 * 1024),
      MAX_CONCURRENT_REPAIRS: '2',
    },
    detached: true,
  });
}

async function ensureRepairServer(sandbox) {
  const url = sandbox.domain(PORT);
  const deadline = Date.now() + 45000;
  let ready = false;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url + '/health', { signal: AbortSignal.timeout(2500), cache: 'no-store' });
      if (response.ok) {
        const health = await response.json();
        if (health.ok && health.engine === 'OrcaSlicer' && health.version === '2.5.4') {
          ready = true;
          break;
        }
      }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  if (!ready) {
    await startRepairServer(sandbox);
    const startupDeadline = Date.now() + 45000;
    while (Date.now() < startupDeadline) {
      try {
        const response = await fetch(url + '/health', { signal: AbortSignal.timeout(2500), cache: 'no-store' });
        if (response.ok) {
          const health = await response.json();
          if (health.ok && health.engine === 'OrcaSlicer' && health.version === '2.5.4') {
            ready = true;
            break;
          }
        }
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  if (!ready) throw new Error('Vercel OrcaSlicer 수리 엔진이 준비되지 않았습니다.');
  return url;
}

export const config = { maxDuration: 180 };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!REPAIR_SECRET) return res.status(503).json({ error: '수리 인증 설정이 없습니다.' });
  const origin = req.headers.origin || req.body?.origin;
  if (origin !== 'https://3d.danchu.me') {
    return res.status(403).json({ error: '허용되지 않은 사이트입니다.' });
  }

  try {
    const sandbox = await Sandbox.get({
      name: SANDBOX_NAME,
      resume: true,
      onResume: startRepairServer,
    });
    const repairUrl = await ensureRepairServer(sandbox);
    if (req.body?.warmup === true) {
      return res.status(200).json({ ok: true, ready: true });
    }
    const now = Math.floor(Date.now() / 1000);
    const claims = Buffer.from(JSON.stringify({
      iat: now,
      exp: now + 120,
      origin,
      nonce: randomBytes(12).toString('hex'),
    })).toString('base64url');
    const signature = createHmac('sha256', REPAIR_SECRET).update(claims).digest('base64url');
    return res.status(200).json({ token: claims + '.' + signature, repairUrl });
  } catch (error) {
    console.error('[Vercel Orca repair bootstrap]', error);
    return res.status(503).json({ error: error?.message || '수리 엔진을 시작하지 못했습니다.' });
  }
}
