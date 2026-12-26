import { get as getBlob, del as deleteBlob } from '@vercel/blob';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { inspectMeshGeometry } from '../src/mesh-repair.js';

const PREVIEW_ORIGINS = process.env.VERCEL_ENV === 'preview'
  ? ['https://slicer-git-danchu-dev-some6004.vercel.app', ...(process.env.VERCEL_URL ? ['https://' + process.env.VERCEL_URL] : [])]
  : [];
const ALLOWED_ORIGINS = new Set(['https://3d.danchu.me', ...PREVIEW_ORIGINS]);
const MAX_BYTES = 100 * 1024 * 1024;
export const config = { maxDuration: 120 };

function verifyToken(req) {
  const secret = process.env.ORCA_REPAIR_TOKEN_SECRET;
  if (!secret) throw Object.assign(new Error('검사 인증 설정이 없습니다.'), { statusCode: 503 });
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) throw Object.assign(new Error('검사 인증이 필요합니다.'), { statusCode: 401 });
  const [payload, signature] = auth.slice(7).split('.');
  if (!payload || !signature) throw Object.assign(new Error('검사 인증 형식이 올바르지 않습니다.'), { statusCode: 401 });
  const expected = createHmac('sha256', secret).update(payload).digest();
  const supplied = Buffer.from(signature, 'base64url');
  if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) {
    throw Object.assign(new Error('검사 인증이 올바르지 않습니다.'), { statusCode: 401 });
  }
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  const now = Math.floor(Date.now() / 1000);
  if (!claims || claims.exp <= now || claims.iat > now + 30 || !ALLOWED_ORIGINS.has(claims.origin)) {
    throw Object.assign(new Error('검사 인증이 만료되었거나 유효하지 않습니다.'), { statusCode: 401 });
  }
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) throw Object.assign(new Error('허용되지 않은 사이트입니다.'), { statusCode: 403 });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  let blobUrl = null;
  let geometry = null;
  try {
    verifyToken(req);
    let body = req.body;
    if (typeof body === 'string') body = JSON.parse(body);
    const pathname = body?.pathname;
    if (typeof pathname !== 'string' || !/^repair\/[a-zA-Z0-9._/-]+\.stl$/i.test(pathname) || pathname.includes('..')) {
      throw Object.assign(new Error('검사할 STL 파일 경로가 올바르지 않습니다.'), { statusCode: 400 });
    }
    const file = await getBlob(pathname, { access: 'private' });
    if (!file?.stream) throw Object.assign(new Error('검사할 STL 파일을 찾을 수 없습니다.'), { statusCode: 404 });
    blobUrl = file.url || pathname;
    const chunks = [];
    let size = 0;
    for await (const chunk of file.stream) {
      const bytes = Buffer.from(chunk);
      size += bytes.length;
      if (size > MAX_BYTES) throw Object.assign(new Error('STL 파일은 100MB 이하만 검사할 수 있습니다.'), { statusCode: 413 });
      chunks.push(bytes);
    }
    const data = Buffer.concat(chunks, size);
    if (data.length < 84) throw Object.assign(new Error('STL 파일이 비어 있거나 손상되었습니다.'), { statusCode: 400 });
    const exact = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    geometry = new STLLoader().parse(exact);
    const stats = inspectMeshGeometry(geometry);
    const hasIssues = Boolean(stats.holeCount || stats.openBoundaryCount || stats.misorientedFaces ||
      stats.nonManifoldEdges || stats.degenerateFaces || stats.duplicateFaces || stats.orientationConflicts);
    return res.status(200).json({ ok: true, stats, hasIssues, triangles: stats.triangleCount });
  } catch (error) {
    const status = Number(error?.statusCode) || 500;
    console.error('[experience mesh inspect]', error);
    return res.status(status).json({ ok: false, error: error?.message || '서버 메시 검사에 실패했습니다.' });
  } finally {
    geometry?.dispose?.();
    if (blobUrl) {
      try { await deleteBlob(blobUrl); }
      catch (error) { console.error('[experience mesh inspect Blob cleanup]', error); }
    }
  }
}
