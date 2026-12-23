import { Sandbox } from '@vercel/sandbox';

export const config = { maxDuration: 60 };
const TEAM_ID = 'team_JhwHO0hq9hBosF0c6mDphhlv';
const PROJECT_ID = 'prj_CgIPThllK03HbPlARsdsQnXpB2fE';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== 'Bearer ' + secret) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  const snapshotId = process.env.ORCA_REPAIR_SNAPSHOT_ID;
  const token = req.headers['x-vercel-oidc-token'];
  if (!snapshotId || typeof token !== 'string' || !token) {
    return res.status(503).json({ error: 'Sandbox snapshot or Vercel OIDC token is missing.' });
  }

  let sandbox;
  try {
    sandbox = await Sandbox.create({
      teamId: TEAM_ID,
      projectId: PROJECT_ID,
      token,
      source: { type: 'snapshot', snapshotId },
      region: 'icn1',
      timeout: 60000,
      persistent: false,
      networkPolicy: 'deny-all',
    });
    await sandbox.stop();
    return res.status(200).json({ ok: true, snapshotTouched: true });
  } catch (error) {
    console.error('[repair snapshot touch]', error);
    if (sandbox) try { await sandbox.stop(); } catch {}
    return res.status(500).json({ error: error?.message || '수리 실행 환경 갱신에 실패했습니다.' });
  }
}
