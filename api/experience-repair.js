import { get as getBlob, del as deleteBlob } from '@vercel/blob';
import { Sandbox } from '@vercel/sandbox';
import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';

const TEAM_ID = 'team_JhwHO0hq9hBosF0c6mDphhlv';
const PROJECT_ID = 'prj_CgIPThllK03HbPlARsdsQnXpB2fE';
const ALLOWED_ORIGIN = 'https://3d.danchu.me';
const MAX_BYTES = 100 * 1024 * 1024;
// Keep headroom for Blob transfer, Sandbox startup, and response streaming.
const REPAIR_TIMEOUT_MS = 600000;
const SANDBOX_TIMEOUT_MS = 720000;

export const config = { maxDuration: 800 };

function verifyRepairToken(req) {
  const secret = process.env.ORCA_REPAIR_TOKEN_SECRET;
  if (!secret) throw Object.assign(new Error('수리 인증 설정이 없습니다.'), { statusCode: 503 });
  const authorization = req.headers.authorization || '';
  if (!authorization.startsWith('Bearer ')) {
    throw Object.assign(new Error('수리 인증이 필요합니다.'), { statusCode: 401 });
  }
  const parts = authorization.slice(7).split('.');
  if (parts.length !== 2) throw Object.assign(new Error('수리 인증 형식이 올바르지 않습니다.'), { statusCode: 401 });
  const [payload, signature] = parts;
  const expected = createHmac('sha256', secret).update(payload).digest();
  let supplied;
  try { supplied = Buffer.from(signature, 'base64url'); } catch {
    throw Object.assign(new Error('수리 인증이 올바르지 않습니다.'), { statusCode: 401 });
  }
  if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) {
    throw Object.assign(new Error('수리 인증이 올바르지 않습니다.'), { statusCode: 401 });
  }
  let claims;
  try { claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch {
    throw Object.assign(new Error('수리 인증 정보가 손상되었습니다.'), { statusCode: 401 });
  }
  const now = Math.floor(Date.now() / 1000);
  if (!claims || claims.exp <= now || claims.iat > now + 30 || claims.origin !== ALLOWED_ORIGIN) {
    throw Object.assign(new Error('수리 인증이 만료되었거나 유효하지 않습니다.'), { statusCode: 401 });
  }
}

async function readRepairBlob(pathname, onBlobFound) {
  if (typeof pathname !== 'string' || !/^repair\/[a-zA-Z0-9._/-]+\.stl$/i.test(pathname) || pathname.includes('..')) {
    throw Object.assign(new Error('업로드된 STL 파일 경로가 올바르지 않습니다.'), { statusCode: 400 });
  }
  const file = await getBlob(pathname, { access: 'private' });
  if (!file?.stream) throw Object.assign(new Error('업로드된 STL 파일을 찾을 수 없습니다.'), { statusCode: 404 });
  onBlobFound?.(file.url || pathname);
  const chunks = [];
  let size = 0;
  for await (const chunk of file.stream) {
    const part = Buffer.from(chunk);
    size += part.length;
    if (size > MAX_BYTES) throw Object.assign(new Error('STL 파일은 100MB 이하만 수리할 수 있습니다.'), { statusCode: 413 });
    chunks.push(part);
  }
  const data = Buffer.concat(chunks, size);
  if (data.length < 84) throw Object.assign(new Error('STL 파일이 비어 있거나 손상되었습니다.'), { statusCode: 400 });
  // Validate binary STL structure before starting an expensive VM. ASCII STL
  // is left to OrcaSlicer, while binary files must contain their declared facets.
  const header = data.subarray(0, 80).toString('ascii').trimStart();
  const declaredTriangles = data.readUInt32LE(80);
  const looksAscii = /^solid(?:\s|$)/i.test(header);
  if (!looksAscii && (!declaredTriangles || 84 + declaredTriangles * 50 > data.length)) {
    throw Object.assign(new Error('STL 삼각형 데이터가 손상되었거나 잘렸습니다.'), { statusCode: 400 });
  }
  return data;
}

async function readCommandText(command, method) {
  try {
    const value = await command[method]();
    return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
  } catch { return ''; }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (req.headers.origin && req.headers.origin !== ALLOWED_ORIGIN) {
    return res.status(403).json({ error: '허용되지 않은 사이트입니다.' });
  }

  let sandbox;
  let jobDir;
  let blobUrl;
  try {
    verifyRepairToken(req);
    let body = req.body;
    if (typeof body === 'string') body = JSON.parse(body);
    const pathname = body?.pathname;
    const data = await readRepairBlob(pathname, url => { blobUrl = url; });
    const snapshotId = process.env.ORCA_REPAIR_SNAPSHOT_ID;
    if (!snapshotId) throw Object.assign(new Error('Vercel 수리 실행 환경이 준비되지 않았습니다.'), { statusCode: 503 });

    const oidcToken = req.headers['x-vercel-oidc-token'];
    if (typeof oidcToken !== 'string' || !oidcToken) {
      throw Object.assign(new Error('Vercel 실행 인증 토큰을 확인할 수 없습니다.'), { statusCode: 503 });
    }

    // Each repair gets its own 4GB Sandbox VM. This keeps large meshes isolated
    // and allows up to four independent repairs without sharing process memory.
    sandbox = await Sandbox.create({
      teamId: TEAM_ID,
      projectId: PROJECT_ID,
      token: oidcToken,
      source: { type: 'snapshot', snapshotId },
      resources: { vcpus: 2 },
      region: 'icn1',
      timeout: SANDBOX_TIMEOUT_MS,
      persistent: false,
      networkPolicy: 'deny-all',
    });

    const id = randomUUID();
    jobDir = '/tmp/danchu-repair-' + id;
    await sandbox.mkDir(jobDir);
    const inputPath = jobDir + '/input.stl';
    const outputPath = jobDir + '/output.stl';
    await sandbox.writeFiles([{ path: inputPath, content: data }]);

    const command = await sandbox.runCommand({
      cmd: '/usr/bin/flock',
      args: ['-x', '/tmp/danchu-orca-repair.lock', '/opt/venv/bin/python', '/app/repair_cli.py', inputPath, outputPath],
      cwd: '/app',
      env: {
        ORCA_BIN: '/opt/orca/squashfs-root/AppRun',
        QT_QPA_PLATFORM: 'offscreen',
        APPIMAGE_EXTRACT_AND_RUN: '1',
      },
      timeoutMs: REPAIR_TIMEOUT_MS,
    });

    const stdout = await readCommandText(command, 'stdout');
    const stderr = await readCommandText(command, 'stderr');
    if (command.exitCode !== 0) {
      let detail = 'OrcaSlicer가 STL 수리에 실패했습니다.';
      try { detail = JSON.parse(stdout.trim().split(/\r?\n/).at(-1)).error || detail; } catch {}
      if (stderr) console.error('[Vercel Orca repair stderr]', stderr.slice(-1800));
      throw Object.assign(new Error(detail), { statusCode: 422 });
    }

    const output = await sandbox.readFileToBuffer({ path: outputPath });
    if (!output?.length) throw Object.assign(new Error('OrcaSlicer 수리 결과 파일이 비어 있습니다.'), { statusCode: 502 });
    let info = {};
    try { info = JSON.parse(stdout.trim().split(/\r?\n/).at(-1)); } catch {}

    res.setHeader('Content-Type', 'model/stl');
    res.setHeader('Content-Length', String(output.length));
    res.setHeader('X-Orca-Engine', 'OrcaSlicer-2.5.4');
    res.setHeader('X-Repair-Changed', info.changed ? 'true' : 'false');
    res.setHeader('X-Repair-Triangles', String(info.triangles || 0));
    res.setHeader('X-Repair-Verified', 'true');
    return res.status(200).end(output);
  } catch (error) {
    console.error('[Vercel Orca repair]', error);
    const timedOut = /timed?\s*out|timeout|deadline exceeded/i.test(error?.message || '');
    const status = Number(error?.statusCode) || (timedOut ? 504 : 500);
    if (timedOut) error.message = '모델 수리 제한시간(10분)을 초과했습니다. 원본 파일은 유지했습니다.';
    if (!res.headersSent) return res.status(status).json({ error: error?.message || 'Vercel 수리 실행에 실패했습니다.' });
    return res.end();
  } finally {
    if (blobUrl) {
      try { await deleteBlob(blobUrl); }
      catch (error) { console.error('[Vercel repair Blob cleanup]', error); }
    }
    if (sandbox) {
      try { if (jobDir) await sandbox.runCommand('rm', ['-rf', jobDir], { timeoutMs: 15000 }); } catch {}
      try { await sandbox.stop(); } catch (error) { console.error('[Vercel Sandbox stop]', error); }
    }
  }
}
