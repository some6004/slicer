import { get as getBlob, put as putBlob, del as deleteBlob } from '@vercel/blob';
import { Sandbox } from '@vercel/sandbox';
import {getBatchSandbox} from './_orca-batch.js';
import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';

const TEAM_ID = 'team_JhwHO0hq9hBosF0c6mDphhlv';
const PROJECT_ID = 'prj_CgIPThllK03HbPlARsdsQnXpB2fE';
const PREVIEW_ORIGINS = process.env.VERCEL_ENV === 'preview'
  ? ['https://slicer-git-danchu-dev-some6004.vercel.app', ...(process.env.VERCEL_URL ? ['https://' + process.env.VERCEL_URL] : [])]
  : [];
const ALLOWED_ORIGINS = new Set(['https://3d.danchu.me', ...PREVIEW_ORIGINS]);
const MAX_BYTES = 100 * 1024 * 1024;
const REPAIR_TIMEOUT_MS = 600000;
const SANDBOX_TIMEOUT_MS = 1800000; // One quote batch can process multiple waves of up to five models.
const ORCA_BIN = '/opt/orca/squashfs-root/AppRun';

export const config = { maxDuration: 800 };

function nowMs() { return Number(process.hrtime.bigint()) / 1e6; }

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
  if (!claims || claims.exp <= now || claims.iat > now + 30 || !ALLOWED_ORIGINS.has(claims.origin)) {
    throw Object.assign(new Error('수리 인증이 만료되었거나 유효하지 않습니다.'), { statusCode: 401 });
  }
}

function inspectBinaryStl(data, label = 'STL') {
  if (!Buffer.isBuffer(data) || data.length < 84) {
    throw Object.assign(new Error(label + ' 파일 헤더가 손상되었습니다.'), { statusCode: 400 });
  }
  const triangles = data.readUInt32LE(80);
  if (!triangles || triangles > 8_000_000 || 84 + triangles * 50 > data.length) {
    throw Object.assign(new Error(label + ' 삼각형 데이터가 손상되었거나 잘렸습니다.'), { statusCode: 400 });
  }
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let triangle = 0; triangle < triangles; triangle++) {
    const base = 84 + triangle * 50 + 12;
    for (let vertex = 0; vertex < 3; vertex++) {
      const offset = base + vertex * 12;
      const x = data.readFloatLE(offset);
      const y = data.readFloatLE(offset + 4);
      const z = data.readFloatLE(offset + 8);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        throw Object.assign(new Error(label + '에 유효하지 않은 좌표가 포함되어 있습니다.'), { statusCode: 400 });
      }
      minX = Math.min(minX, x); minY = Math.min(minY, y); minZ = Math.min(minZ, z);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); maxZ = Math.max(maxZ, z);
    }
  }
  return {
    triangles,
    extents: [maxX - minX, maxY - minY, maxZ - minZ],
    bounds: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
  };
}

function validateDimensions(before, after) {
  const beforeSize = before.extents;
  const afterSize = after.extents;
  const modelScale = Math.max(...beforeSize.map(Math.abs));
  for (let axis = 0; axis < 3; axis++) {
    const original = beforeSize[axis], repaired = afterSize[axis];
    const tolerance = Math.max(Math.abs(original) * 0.02, modelScale * 1e-5, 1e-4);
    if (Math.abs(repaired - original) > tolerance) {
      throw Object.assign(
        new Error('수리 결과의 외형 크기가 원본과 크게 달라 원본 모델을 유지합니다.'),
        { statusCode: 422 }
      );
    }
  }
}

async function readRepairBlob(pathname, onBlobFound) {
  if (typeof pathname !== 'string' || !/^(?:repair|trial)\/[a-zA-Z0-9._/-]+\.stl$/i.test(pathname) || pathname.includes('..')) {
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
  return data;
}

async function readCommandText(command, method) {
  try {
    const value = await command[method]();
    return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
  } catch { return ''; }
}

async function tryReadJson(sandbox, path) {
  try {
    const buffer = await sandbox.readFileToBuffer({ path });
    return JSON.parse(buffer.toString('utf8'));
  } catch { return null; }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (req.headers.origin && !ALLOWED_ORIGINS.has(req.headers.origin)) {
    return res.status(403).json({ error: '허용되지 않은 사이트입니다.' });
  }

  const totalStarted = nowMs();
  const timings = {};
  let sandbox;
  let sharedBatch = false;
  let jobDir;
  let blobUrl;
  let requestId;
  try {
    verifyRepairToken(req);
    let body = req.body;
    if (typeof body === 'string') body = JSON.parse(body);
    sharedBatch = typeof body?.batchId === 'string' && /^[a-f0-9-]{36}$/i.test(body.batchId);
    const pathname = body?.pathname;

    let started = nowMs();
    const data = await readRepairBlob(pathname, url => { blobUrl = url; });
    timings.blobReadMs = Math.round(nowMs() - started);
    started = nowMs();
    const before = inspectBinaryStl(data, '원본 STL');
    timings.inputValidationMs = Math.round(nowMs() - started);

    const snapshotId = process.env.ORCA_REPAIR_SNAPSHOT_ID;
    if (!snapshotId) throw Object.assign(new Error('Vercel 수리 실행 환경이 준비되지 않았습니다.'), { statusCode: 503 });
    const oidcToken = req.headers['x-vercel-oidc-token'];
    if (typeof oidcToken !== 'string' || !oidcToken) {
      throw Object.assign(new Error('Vercel 실행 인증 토큰을 확인할 수 없습니다.'), { statusCode: 503 });
    }

    requestId = randomUUID();
    started = nowMs();
    const batchId = body?.batchId;
    sharedBatch = typeof batchId === 'string' && /^[a-f0-9-]{36}$/i.test(batchId);
    const sandboxOptions = {
      teamId: TEAM_ID,
      projectId: PROJECT_ID,
      token: oidcToken,
      source: { type: 'snapshot', snapshotId },
      resources: { vcpus: 4 },
      region: 'icn1',
      timeout: SANDBOX_TIMEOUT_MS,
      persistent: false,
      networkPolicy: 'deny-all',
    };
    sandbox = sharedBatch
      ? await getBatchSandbox(sandboxOptions,'danchu-quote-' + batchId.replace(/-/g, '').toLowerCase())
      : await Sandbox.create(sandboxOptions);;
    timings.sandboxCreateMs = Math.round(nowMs() - started);

    jobDir = '/tmp/danchu-repair-' + requestId;
    const configDir = jobDir + '/config';
    const outputDir = jobDir + '/output';
    const inputPath = jobDir + '/input.stl';
    started = nowMs();
    const compressInput = data.length >= 256 * 1024;
    const inputPayload = compressInput ? gzipSync(data, { level: 1 }) : data;
    timings.inputCompressMs = Math.round(nowMs() - started);
    await sandbox.mkDir(jobDir);
    await sandbox.mkDir(configDir);
    await sandbox.mkDir(outputDir);
    await sandbox.writeFiles([{
      path: compressInput ? inputPath + '.gz' : inputPath,
      content: inputPayload,
    }]);
    timings.sandboxWriteMs = Math.round(nowMs() - started);
    if (compressInput) {
      started = nowMs();
      const decompressInput = await sandbox.runCommand({
        cmd: 'gzip',
        args: ['-d', '-f', inputPath + '.gz'],
        cwd: jobDir,
        timeoutMs: 30000,
      });
      if (decompressInput.exitCode !== 0) {
        throw Object.assign(new Error('Sandbox 입력 STL 압축 해제에 실패했습니다.'), { statusCode: 502 });
      }
      timings.inputDecompressMs = Math.round(nowMs() - started);
    }

    // Run OrcaSlicer directly. The former Python/Trimesh wrapper parsed the
    // entire mesh twice and copied the STL through several extra buffers/files.
    started = nowMs();
    const command = await sandbox.runCommand({
      cmd: ORCA_BIN,
      args: ['--datadir', configDir, '--outputdir', outputDir, '--repair', '--export-stl', inputPath],
      cwd: jobDir,
      env: {
        QT_QPA_PLATFORM: 'offscreen',
        APPIMAGE_EXTRACT_AND_RUN: '1',
      },
      timeoutMs: REPAIR_TIMEOUT_MS,
    });
    timings.orcaCliMs = Math.round(nowMs() - started);

    const stdout = await readCommandText(command, 'stdout');
    const stderr = await readCommandText(command, 'stderr');
    const result = await tryReadJson(sandbox, outputDir + '/result.json');
    if (command.exitCode !== 0 || (result && ![0, null].includes(result.return_code))) {
      const detail = result?.error_string && result.error_string !== 'Success.'
        ? result.error_string
        : stderr.slice(-1200) || stdout.slice(-1200) || 'OrcaSlicer가 STL 수리에 실패했습니다.';
      throw Object.assign(new Error(detail), { statusCode: 422 });
    }

    started = nowMs();
    const listCommand = await sandbox.runCommand({
      cmd: 'find',
      args: [outputDir, '-type', 'f', '-name', '*.stl', '-printf', '%s\\t%p\\n'],
      cwd: jobDir,
      timeoutMs: 15000,
    });
    const outputCandidates = (await readCommandText(listCommand, 'stdout')).split(/\r?\n/).map(line => {
      const separator = line.indexOf('\t');
      if (separator > 0) return { bytes: Number(line.slice(0, separator)), path: line.slice(separator + 1) };
      return line.trim() ? { bytes: 0, path: line.trim() } : null;
    }).filter(Boolean).sort((a, b) => b.bytes - a.bytes);
    if (listCommand.exitCode !== 0 || !outputCandidates.length) {
      throw Object.assign(new Error('OrcaSlicer 수리 결과 STL을 찾을 수 없습니다.'), { statusCode: 502 });
    }
    const outputPath = outputCandidates[0].path;
    const compressOutput = outputCandidates[0].bytes >= 256 * 1024;
    const compressedOutputPath = outputPath + '.gz';
    if (compressOutput) {
      const compressStarted = nowMs();
      const compressCommand = await sandbox.runCommand({
        cmd: 'gzip',
        args: ['-1', '-f', outputPath],
        cwd: jobDir,
        timeoutMs: 60000,
      });
      if (compressCommand.exitCode !== 0) {
        throw Object.assign(new Error('수리 결과 STL 압축에 실패했습니다.'), { statusCode: 502 });
      }
      timings.outputCompressMs = Math.round(nowMs() - compressStarted);
    }
    started = nowMs();
    const transferredOutput = await sandbox.readFileToBuffer({
      path: compressOutput ? compressedOutputPath : outputPath,
    });
    if (!transferredOutput?.length) throw Object.assign(new Error('OrcaSlicer 수리 결과 파일이 비어 있습니다.'), { statusCode: 502 });
    timings.outputReadMs = Math.round(nowMs() - started);

    started = nowMs();
    const output = compressOutput ? gunzipSync(transferredOutput) : transferredOutput;
    timings.outputDecompressMs = Math.round(nowMs() - started);
    const after = inspectBinaryStl(output, '수리 결과 STL');
    validateDimensions(before, after);
    timings.outputValidationMs = Math.round(nowMs() - started);
    const changed = !output.equals(data);
    timings.totalMs = Math.round(nowMs() - totalStarted);

    started = nowMs();
    const repairedBlob = await putBlob('trial/repaired-' + requestId + '.stl', output, {
      access: 'private',
      contentType: 'model/stl',
      addRandomSuffix: false,
    });
    timings.blobWriteMs = Math.round(nowMs() - started);
    timings.totalMs = Math.round(nowMs() - totalStarted);
    console.info('[Vercel Orca repair timings]', JSON.stringify({
      requestId,
      bytes: data.length,
      inputTriangles: before.triangles,
      outputTriangles: after.triangles,
      changed,
      pathname: repairedBlob.pathname,
      timings,
    }));
    return res.status(200).json({
      ok: true,
      pathname: repairedBlob.pathname,
      verified: true,
      changed,
      triangles: after.triangles,
      engine: 'OrcaSlicer-2.5.4',
      requestId,
      timings,
    });
  } catch (error) {
    const timedOut = /timed?\s*out|timeout|deadline exceeded/i.test(error?.message || '');
    const status = Number(error?.statusCode) || (timedOut ? 504 : 500);
    if (timedOut) error.message = '모델 수리 제한시간(10분)을 초과했습니다. 원본 파일은 유지했습니다.';
    console.error('[Vercel Orca repair]', JSON.stringify({
      requestId,
      message: error?.message || String(error),
      status,
      timings: { ...timings, totalMs: Math.round(nowMs() - totalStarted) },
    }));
    if (!res.headersSent) return res.status(status).json({ error: error?.message || 'Vercel 수리 실행에 실패했습니다.' });
    return res.end();
  } finally {
    if (blobUrl) {
      try { await deleteBlob(blobUrl); }
      catch (error) { console.error('[Vercel repair Blob cleanup]', error); }
    }
    if (sandbox && jobDir) {
      try { await sandbox.runCommand('rm', ['-rf', jobDir], { timeoutMs: 15000 }); }
      catch (error) { console.error('[Vercel repair job cleanup]', error); }
    }
    if (sandbox && !sharedBatch) {
      try { await sandbox.stop(); } catch (error) { console.error('[legacy repair Sandbox stop]', error); }
    }
  }
}
