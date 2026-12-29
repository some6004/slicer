import { get as getBlob, del as deleteBlob } from '@vercel/blob';
import { Sandbox } from '@vercel/sandbox';
import {getBatchSandbox} from './_orca-batch.js';
import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import p2sPresets from './orca-cli-p2s-profiles.json' with { type: 'json' };

const TEAM_ID = 'team_JhwHO0hq9hBosF0c6mDphhlv';
const PROJECT_ID = 'prj_CgIPThllK03HbPlARsdsQnXpB2fE';
const PREVIEW_ORIGINS = process.env.VERCEL_ENV === 'preview'
  ? ['https://slicer-git-danchu-dev-some6004.vercel.app', ...(process.env.VERCEL_URL ? ['https://' + process.env.VERCEL_URL] : [])]
  : [];
const ALLOWED_ORIGINS = new Set(['https://3d.danchu.me', ...PREVIEW_ORIGINS]);
const MAX_BYTES = 100 * 1024 * 1024;
const SANDBOX_TIMEOUT_MS = 1800000; // One quote batch can process multiple waves of up to five models.
const ORCA_APP = '/opt/orca/squashfs-root/AppRun';

export const config = { maxDuration: 800 };

const materials = {
  PLA: { density: '1.26', nozzle: '220', bed: '55', type: 'PLA' },
  PETG: { density: '1.28', nozzle: '245', bed: '70', type: 'PETG' },
  ABS: { density: '1.04', nozzle: '260', bed: '100', type: 'ABS' },
  'PLA-CF': { density: '1.22', nozzle: '230', bed: '55', type: 'PLA-CF' },
  TPU: { density: '1.22', nozzle: '230', bed: '35', type: 'TPU' },
};

function verifyToken(req) {
  const secret = process.env.ORCA_REPAIR_TOKEN_SECRET;
  if (!secret) throw Object.assign(new Error('수리 인증 설정이 없습니다.'), { statusCode: 503 });
  const authorization = req.headers.authorization || '';
  if (!authorization.startsWith('Bearer ')) throw Object.assign(new Error('서버 실행 인증이 필요합니다.'), { statusCode: 401 });
  const parts = authorization.slice(7).split('.');
  if (parts.length !== 2) throw Object.assign(new Error('서버 실행 인증 형식이 올바르지 않습니다.'), { statusCode: 401 });
  const [payload, signature] = parts;
  const expected = createHmac('sha256', secret).update(payload).digest();
  const supplied = Buffer.from(signature, 'base64url');
  if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) {
    throw Object.assign(new Error('서버 실행 인증이 올바르지 않습니다.'), { statusCode: 401 });
  }
  let claims;
  try { claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); }
  catch { throw Object.assign(new Error('서버 실행 인증 정보가 손상되었습니다.'), { statusCode: 401 }); }
  const now = Math.floor(Date.now() / 1000);
  if (!claims || claims.exp <= now || claims.iat > now + 30 || !ALLOWED_ORIGINS.has(claims.origin)) {
    throw Object.assign(new Error('서버 실행 인증이 만료되었거나 유효하지 않습니다.'), { statusCode: 401 });
  }
  const origin = req.headers.origin;
  if (origin && (origin !== claims.origin || !ALLOWED_ORIGINS.has(origin))) throw Object.assign(new Error('허용되지 않은 사이트입니다.'), { statusCode: 403 });
}

async function readTrialBlob(pathname, onBlobFound) {
  if (typeof pathname !== 'string' || !/^trial\/[a-zA-Z0-9._/-]+\.stl$/i.test(pathname) || pathname.includes('..')) {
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
    if (size > MAX_BYTES) throw Object.assign(new Error('STL 파일은 100MB 이하만 슬라이싱할 수 있습니다.'), { statusCode: 413 });
    chunks.push(part);
  }
  const data = Buffer.concat(chunks, size);
  if (data.length < 84) throw Object.assign(new Error('STL 파일이 비어 있거나 손상되었습니다.'), { statusCode: 400 });
  return data;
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
  return { triangles, extents: [maxX - minX, maxY - minY, maxZ - minZ] };
}

function validateRepairDimensions(before, after) {
  const modelScale = Math.max(...before.extents.map(Math.abs));
  for (let axis = 0; axis < 3; axis++) {
    const original = before.extents[axis], repaired = after.extents[axis];
    const tolerance = Math.max(Math.abs(original) * 0.02, modelScale * 1e-5, 1e-4);
    if (Math.abs(repaired - original) > tolerance) {
      throw Object.assign(new Error('수리 결과의 외형 크기가 원본과 크게 달라 수리를 중단했습니다.'), { statusCode: 422 });
    }
  }
}

async function commandText(command, method) {
  try {
    const value = await command[method]();
    return Buffer.isBuffer(value) ? value.toString('utf8') : String(value ?? '');
  } catch { return ''; }
}

function setArraySetting(preset, key, value) {
  preset[key] = Array.isArray(preset[key]) ? preset[key].map(() => String(value)) : [String(value)];
}

function buildPresets(options) {
  const material = materials[String(options.material || 'PLA')];
  if (!material) throw Object.assign(new Error('지원하지 않는 소재입니다.'), { statusCode: 400 });
  const machine = structuredClone(p2sPresets.machine);
  const process = structuredClone(p2sPresets.process);
  const filament = structuredClone(p2sPresets.filament);
  const layer = Number(options.layer ?? 0.2);
  const density = Number(options.density ?? 15);
  if (!Number.isFinite(layer) || layer < 0.08 || layer > 0.4) throw Object.assign(new Error('레이어 높이 설정이 올바르지 않습니다.'), { statusCode: 400 });
  if (!Number.isFinite(density) || density < 0 || density > 100) throw Object.assign(new Error('내부 채움 밀도 설정이 올바르지 않습니다.'), { statusCode: 400 });
  Object.assign(process, {
    layer_height: String(layer),
    initial_layer_print_height: String(layer),
    sparse_infill_density: String(density) + '%',
    sparse_infill_pattern: String(options.infillPattern || 'grid'),
    wall_loops: String(options.wallLoops ?? 2),
    top_shell_layers: String(options.topShellLayers ?? 5),
    bottom_shell_layers: String(options.bottomShellLayers ?? 3),
    enable_support: options.support === 'none' ? '0' : '1',
    support_type: options.support === 'everywhere' ? 'normal' : 'tree(auto)',
  });
  setArraySetting(filament, 'filament_type', material.type);
  setArraySetting(filament, 'filament_density', material.density);
  setArraySetting(filament, 'filament_colour', String(options.colorHex || '#FFFFFF'));
  setArraySetting(filament, 'nozzle_temperature', material.nozzle);
  setArraySetting(filament, 'nozzle_temperature_initial_layer', material.nozzle);
  for (const key of ['hot_plate_temp', 'hot_plate_temp_initial_layer', 'eng_plate_temp', 'eng_plate_temp_initial_layer']) {
    if (key in filament) setArraySetting(filament, key, material.bed);
  }
  return { machine, process, filament, material, layer, density };
}

function getBatchSandboxName(batchId) {
  if (typeof batchId !== 'string' || !/^[a-f0-9-]{36}$/i.test(batchId)) {
    throw Object.assign(new Error('슬라이싱 작업 식별자가 올바르지 않습니다.'), { statusCode: 400 });
  }
  return 'danchu-quote-' + batchId.replace(/-/g, '').toLowerCase();
}

async function createSandbox(req, batchId, timeout = SANDBOX_TIMEOUT_MS) {
  const snapshotId = process.env.ORCA_REPAIR_SNAPSHOT_ID;
  const oidcToken = req.headers['x-vercel-oidc-token'];
  if (!snapshotId) throw Object.assign(new Error('OrcaSlicer CLI 실행 환경이 준비되지 않았습니다.'), { statusCode: 503 });
  if (typeof oidcToken !== 'string' || !oidcToken) {
    throw Object.assign(new Error('Vercel 실행 인증 토큰을 확인할 수 없습니다.'), { statusCode: 503 });
  }
  const options = {
    teamId: TEAM_ID,
    projectId: PROJECT_ID,
    token: oidcToken,
    source: { type: 'snapshot', snapshotId },
    resources: { vcpus: 4 },
    region: 'icn1',
    timeout,
    persistent: false,
    networkPolicy: 'deny-all',
  };
  // Cached older browser tabs without a batch ID keep the one-off sandbox flow.
  if (typeof batchId === 'string' && /^[a-f0-9-]{36}$/i.test(batchId)) {
    return getBatchSandbox(options,getBatchSandboxName(batchId));
  }
  return Sandbox.create(options);
}

export function supportsCliProfile(profileName) { return profileName === p2sPresets.profileName; }

export default function handler(req, res) { return sliceCli(req, res); }

// The admin sample supplies a server-generated STL, never a client-supplied buffer.
export async function sliceCli(req, res, sampleStl = null) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  let sandbox;
  let sharedBatch = false;
  let jobDir;
  let blobUrl;
  const started = Date.now();
  try {
    verifyToken(req);
    let body = req.body;
    if (typeof body === 'string') body = JSON.parse(body);
    sharedBatch = typeof body?.batchId === 'string' && /^[a-f0-9-]{36}$/i.test(body.batchId);
    if (body?.shutdown === true) {
      const name = getBatchSandboxName(body?.batchId);
      try {
        const existing = await Sandbox.get({ name, teamId: TEAM_ID, projectId: PROJECT_ID, token: req.headers['x-vercel-oidc-token'] });
        await existing.stop();
      } catch (error) {
        if (Number(error?.status) !== 404 && !/not found|does not exist/i.test(error?.message || '')) throw error;
      }
      return res.status(200).json({ ok: true, stopped: true });
    }

    if (body?.warmup === true) {
      sandbox = await createSandbox(req, body?.batchId, body?.batchId ? SANDBOX_TIMEOUT_MS : 60000);
      const check = await sandbox.runCommand({
        cmd: ORCA_APP,
        args: ['--help'],
        env: { QT_QPA_PLATFORM: 'offscreen', APPIMAGE_EXTRACT_AND_RUN: '1' },
        timeoutMs: 45000,
      });
      if (check.exitCode !== 0) throw new Error('OrcaSlicer CLI 사전 실행에 실패했습니다.');
      const help = await commandText(check, 'stdout');
      if (!help.includes('OrcaSlicer-2.5.4') || !help.includes('--slice')) {
        throw new Error('준비된 실행 환경에서 OrcaSlicer CLI 버전을 확인하지 못했습니다.');
      }
      return res.status(200).json({ ok: true, ready: true, engine: p2sPresets.engineVersion, warmupMs: Date.now() - started });
    }

    const profileName = String(body?.profileName || '');
    if (!supportsCliProfile(profileName)) {
      return res.status(409).json({
        ok: false,
        fallback: true,
        error: '선택한 장비는 기존 서버 슬라이싱 엔진으로 처리합니다.',
      });
    }
    const presets = buildPresets(body?.options && typeof body.options === 'object' ? body.options : {});
    const stl = sampleStl ?? await readTrialBlob(body.pathname, url => { blobUrl = url; });
    const sourceInspection = inspectBinaryStl(stl, '업로드 STL');
    if (sampleStl && !sourceInspection.extents.every(size => size === 100)) throw new Error('100mm 샘플 STL 크기가 올바르지 않습니다.');
    sandbox = await createSandbox(req, body?.batchId);
    const id = randomUUID();
    jobDir = '/tmp/danchu-cli-slice-' + id;
    await sandbox.mkDir(jobDir);
    const inputPath = jobDir + '/input.stl';
    const outputDir = jobDir + '/out';
    await sandbox.mkDir(outputDir);
    const machinePath = jobDir + '/machine.json';
    const processPath = jobDir + '/process.json';
    const filamentPath = jobDir + '/filament.json';
    await sandbox.writeFiles([
      { path: inputPath, content: stl },
      { path: machinePath, content: Buffer.from(JSON.stringify(presets.machine)) },
      { path: processPath, content: Buffer.from(JSON.stringify(presets.process)) },
      { path: filamentPath, content: Buffer.from(JSON.stringify(presets.filament)) },
    ]);

    let repairResult = null;
    if (body.repair === true) {
      const repairConfigDir = jobDir + '/repair-config';
      const repairOutputDir = jobDir + '/repair-output';
      await sandbox.mkDir(repairConfigDir);
      await sandbox.mkDir(repairOutputDir);
      const repairStarted = Date.now();
      const repairCommand = await sandbox.runCommand({
        cmd: ORCA_APP,
        args: ['--datadir', repairConfigDir, '--outputdir', repairOutputDir, '--repair', '--export-stl', inputPath],
        cwd: jobDir,
        env: { QT_QPA_PLATFORM: 'offscreen', APPIMAGE_EXTRACT_AND_RUN: '1' },
        timeoutMs: 600000,
      });
      const repairStdout = await commandText(repairCommand, 'stdout');
      const repairStderr = await commandText(repairCommand, 'stderr');
      const repairJson = await (async () => {
        try {
          const value = await sandbox.readFileToBuffer({ path: repairOutputDir + '/result.json' });
          return JSON.parse(Buffer.from(value).toString('utf8'));
        } catch { return null; }
      })();
      if (repairCommand.exitCode !== 0 || (repairJson && ![0, null].includes(repairJson.return_code))) {
        const detail = repairJson?.error_string && repairJson.error_string !== 'Success.'
          ? repairJson.error_string
          : repairStderr.slice(-1200) || repairStdout.slice(-1200) || 'OrcaSlicer 모델 수리에 실패했습니다.';
        throw Object.assign(new Error(detail), { statusCode: 422 });
      }
      const listRepairOutputs = await sandbox.runCommand({
        cmd: 'find',
        args: [repairOutputDir, '-type', 'f', '-name', '*.stl', '-printf', '%s\\t%p\\n'],
        cwd: jobDir,
        timeoutMs: 15000,
      });
      const repairCandidates = (await commandText(listRepairOutputs, 'stdout')).split(/\\r?\\n/).map(line => {
        const separator = line.indexOf('\\t');
        if (separator > 0) return { bytes: Number(line.slice(0, separator)), path: line.slice(separator + 1) };
        return line.trim() ? { bytes: 0, path: line.trim() } : null;
      }).filter(Boolean).sort((a, b) => b.bytes - a.bytes);
      if (listRepairOutputs.exitCode !== 0 || !repairCandidates.length) {
        throw Object.assign(new Error('수리 결과 STL 파일을 찾을 수 없습니다.'), { statusCode: 502 });
      }
      const repairedBytes = Buffer.from(await sandbox.readFileToBuffer({ path: repairCandidates[0].path }));
      const repairedInspection = inspectBinaryStl(repairedBytes, '수리 결과 STL');
      validateRepairDimensions(sourceInspection, repairedInspection);
      await sandbox.writeFiles([{ path: inputPath, content: repairedBytes }]);
      repairResult = {
        changed: !repairedBytes.equals(stl),
        trianglesBefore: sourceInspection.triangles,
        trianglesAfter: repairedInspection.triangles,
        durationMs: Date.now() - repairStarted,
        verified: true,
      };
    }

    let result,statistics,completedOutputDir;
    // Each concurrent Orca process must have its own datadir and output tree.
    // Missing results are an infrastructure failure; retry only that model.
    for(let attempt=1;attempt<=3;attempt++){
      const attemptDir=jobDir+'/attempt-'+attempt;
      const configDir=attemptDir+'/config';
      const currentOutputDir=attemptDir+'/out';
      await sandbox.mkDir(attemptDir);
      await sandbox.mkDir(configDir);
      await sandbox.mkDir(currentOutputDir);
      const remaining=750000-(Date.now()-started);
      if(remaining<2000)throw Object.assign(new Error('슬라이싱 서버 제한시간을 초과했습니다.'),{statusCode:504});
      try{
        const command=await sandbox.runCommand({
          cmd:ORCA_APP,
          args:['--datadir',configDir,'--debug','0','--load-settings',processPath+';'+machinePath,
            '--load-filaments',filamentPath,'--load-defaultfila','--arrange','1','--slice','0',
            '--export-statistics','--outputdir',currentOutputDir,inputPath],
          cwd:attemptDir,
          env:{QT_QPA_PLATFORM:'offscreen',APPIMAGE_EXTRACT_AND_RUN:'1'},
          timeoutMs:Math.min(600000,remaining),
        });
        const stderr=await commandText(command,'stderr');
        if(command.exitCode!==0){
          if(stderr)console.error('[Orca CLI slice stderr]',stderr.slice(-1800));
          throw Object.assign(new Error('OrcaSlicer CLI 슬라이싱에 실패했습니다. '+stderr.slice(-400)),{statusCode:422});
        }
        const resultBuffer=await sandbox.readFileToBuffer({path:currentOutputDir+'/result.json'});
        const statisticsBuffer=await sandbox.readFileToBuffer({path:currentOutputDir+'/plate_1.statistics.json'});
        if(!resultBuffer?.length||!statisticsBuffer?.length)throw Object.assign(new Error('OrcaSlicer 결과 파일이 생성되지 않았습니다.'),{statusCode:502});
        try{result=JSON.parse(Buffer.from(resultBuffer).toString('utf8'));statistics=JSON.parse(Buffer.from(statisticsBuffer).toString('utf8'));}
        catch{throw Object.assign(new Error('OrcaSlicer 결과 파일을 읽을 수 없습니다.'),{statusCode:502});}
        completedOutputDir=currentOutputDir;break;
      }catch(error){
        if(error?.statusCode===422||attempt===3||750000-(Date.now()-started)<2000)throw error;
        console.warn('[Orca CLI retry] model attempt '+attempt+' failed:',String(error?.message||error));
        await new Promise(resolve=>setTimeout(resolve,300*attempt));
      }
    }
    const summary = statistics.summary || {};
    const plate = result.sliced_plates?.[0] || {};
    if (result.return_code !== 0 || !Number.isFinite(Number(summary.time)) || Number(summary.time) <= 0
      || !Number.isFinite(Number(summary.weight)) || Number(summary.weight) <= 0) {
      throw Object.assign(new Error(result.error_string || 'OrcaSlicer CLI가 유효한 출력 통계를 반환하지 않았습니다.'), { statusCode: 422 });
    }
    const statCommand = await sandbox.runCommand({
      cmd: '/usr/bin/stat',
      args: ['-c', '%s', completedOutputDir + '/plate_1.gcode'],
      timeoutMs: 10000,
    });
    const gcodeBytes = Number((await commandText(statCommand, 'stdout')).trim()) || 0;
    if (statCommand.exitCode !== 0 || gcodeBytes <= 0) {
      throw Object.assign(new Error('OrcaSlicer CLI G-code 파일 생성 여부를 확인하지 못했습니다.'), { statusCode: 502 });
    }
    const filaments = Array.isArray(summary.filaments) ? summary.filaments : [];
    const supportGrams = filaments.reduce((sum, item) => sum + Number(item.support?.weight || 0), 0);
    return res.status(200).json({
      ok: true,
      ...(sampleStl ? {sizeMm: sourceInspection.extents[0]} : {}),
      printer: 'Bambu Lab P2S',
      profileName,
      appliedDefaults: {
        layerHeight: presets.layer,
        infillDensity: presets.density + '%',
        infillPattern: presets.process.sparse_infill_pattern,
        wallLoops: presets.process.wall_loops,
        topShellLayers: presets.process.top_shell_layers,
        bottomShellLayers: presets.process.bottom_shell_layers,
        nozzleDiameter: '0.4',
      },
      grams: Number(summary.weight),
      supportGrams,
      seconds: Number(summary.time),
      gcodeBytes,
      slicingSeconds: Number(plate.sliced_time || 0),
      serverDurationMs: Date.now() - started,
      engine: p2sPresets.engineVersion + ' CLI',
      repair: repairResult,
      sourceInspection: {
        triangles: sourceInspection.triangles,
        extents: sourceInspection.extents,
        verified: true,
      },
      warnings: Array.isArray(result.warnings) ? result.warnings : [],
    });
  } catch (error) {
    console.error('[experience CLI slice]', error);
    const timedOut = /timed?\s*out|timeout|deadline exceeded/i.test(error?.message || '');
    const status = Number(error?.statusCode) || (timedOut ? 504 : 500);
    if (timedOut) error.message = 'CLI 슬라이싱 제한시간(10분)을 초과했습니다. 원본 파일은 유지했습니다.';
    if (!res.headersSent) return res.status(status).json({ ok: false, error: error?.message || 'CLI 슬라이싱에 실패했습니다.' });
    return res.end();
  } finally {
    if (blobUrl) {
      try { await deleteBlob(blobUrl); }
      catch (error) { console.error('[experience CLI Blob cleanup]', error); }
    }
    if (sandbox && jobDir) {
      try { await sandbox.runCommand({ cmd: 'rm', args: ['-rf', jobDir], timeoutMs: 15000 }); }
      catch (error) { console.error('[experience CLI job cleanup]', error); }
    }
    if (sandbox && !sharedBatch) {
      try { await sandbox.stop(); } catch (error) { console.error('[legacy CLI Sandbox stop]', error); }
    }
  }
}
