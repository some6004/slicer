import { handleUpload } from '@vercel/blob/client';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const origin = req.headers.origin;
  if (origin && origin !== `https://${req.headers.host}`) {
    return res.status(403).json({ error: 'Same-origin request required' });
  }

  try {
    const body = req.body;
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        const isTrialStl = /^trial\/[a-zA-Z0-9._/-]+\.stl$/i.test(pathname) && !pathname.includes('..');
        const isQuoteStl = /^quotes\/[a-zA-Z0-9._/-]+\.stl$/i.test(pathname) && !pathname.includes('..');
        if (!isTrialStl && !isQuoteStl) {
          throw new Error('체험용 STL 또는 견적 접수용 STL만 업로드할 수 있습니다.');
        }
        return {
          allowedContentTypes: ['model/stl', 'application/octet-stream'],
          maximumSizeInBytes: 100 * 1024 * 1024,
          addRandomSuffix: true,
          ttlDays: isQuoteStl ? 30 : 1,
        };
      },
    });
    return res.status(200).json(result);
  } catch (error) {
    console.error('[experience blob upload]', error);
    return res.status(400).json({ error: error?.message || 'Blob 업로드 인증을 발급하지 못했습니다.' });
  }
}
