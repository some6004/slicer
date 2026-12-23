import { Readable } from 'node:stream';

const REPAIR_URL = (process.env.ORCA_REPAIR_URL || '').replace(/\/+$/, '');

export const config = {
  api: { bodyParser: false },
  maxDuration: 180,
};

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!REPAIR_URL) return res.status(503).json({ error: '수리 서버 연결 설정이 없습니다.' });
  const authorization = req.headers.authorization || '';
  if (!authorization.startsWith('Bearer ')) {
    return res.status(401).json({ error: '수리 인증이 필요합니다.' });
  }
  const contentType = req.headers['content-type'] || '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data;')) {
    return res.status(415).json({ error: 'STL 파일 전송 형식이 올바르지 않습니다.' });
  }

  try {
    const upstream = await fetch(REPAIR_URL + '/repair', {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'Content-Type': contentType,
      },
      body: Readable.toWeb(req),
      duplex: 'half',
      signal: AbortSignal.timeout(175000),
    });
    res.statusCode = upstream.status;
    for (const name of ['content-type', 'content-length', 'x-orca-engine', 'x-repair-changed', 'x-repair-triangles', 'x-repair-verified']) {
      const value = upstream.headers.get(name);
      if (value) res.setHeader(name, value);
    }
    if (!upstream.body) return res.end();
    Readable.fromWeb(upstream.body).pipe(res);
  } catch (error) {
    console.error('[Orca repair proxy]', error);
    if (!res.headersSent) return res.status(502).json({ error: error?.message || '수리 서버 연결에 실패했습니다.' });
    res.end();
  }
}
