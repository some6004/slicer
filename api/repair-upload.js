import { handleUpload } from '@vercel/blob/client';

export const config = { maxDuration: 60 };
const PREVIEW_ORIGINS = process.env.VERCEL_ENV === 'preview'
  ? ['https://slicer-git-danchu-dev-some6004.vercel.app', ...(process.env.VERCEL_URL ? ['https://' + process.env.VERCEL_URL] : [])]
  : [];
const ALLOWED_ORIGINS = new Set(['https://3d.danchu.me', ...PREVIEW_ORIGINS]);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return res.status(403).json({ error: 'Same-origin request required' });
  }

  try {
    const result = await handleUpload({
      body: req.body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!/^repair\/[a-zA-Z0-9._/-]+\.stl$/i.test(pathname) || pathname.includes('..')) {
          throw new Error('수리용 STL 파일 경로가 올바르지 않습니다.');
        }
        return {
          allowedContentTypes: ['model/stl', 'application/octet-stream'],
          maximumSizeInBytes: 100 * 1024 * 1024,
          addRandomSuffix: true,
          ttlDays: 1,
        };
      },
    });
    return res.status(200).json(result);
  } catch (error) {
    console.error('[repair blob upload]', error);
    return res.status(400).json({ error: error?.message || '수리 파일 업로드 인증에 실패했습니다.' });
  }
}
