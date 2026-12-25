import { handleUpload } from '@vercel/blob/client';
import { rpc } from './_tenant.js';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const origin = req.headers.origin;
  if (origin && origin !== `https://${req.headers.host}`) {
    return res.status(403).json({ error: 'Same-origin request required' });
  }

  try {
    const result = await handleUpload({
      body: req.body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const isTrialStl = /^trial\/[a-zA-Z0-9._/-]+\.stl$/i.test(pathname) && !pathname.includes('..');
        const isQuoteStl = /^quotes\/[a-zA-Z0-9-]+\/[a-zA-Z0-9._/-]+\.stl$/i.test(pathname) && !pathname.includes('..');
        if (!isTrialStl && !isQuoteStl) {
          throw new Error('체험용 STL 또는 기업 견적 접수용 STL만 업로드할 수 있습니다.');
        }
        if (isQuoteStl) {
          let claims;
          try { claims = JSON.parse(clientPayload || '{}'); } catch { throw new Error('견적 파일 업로드 정보가 올바르지 않습니다.'); }
          const slug = String(claims.tenantSlug || '').toLowerCase();
          const tenantId = String(claims.tenantId || '');
          if (!/^[a-z0-9]{5,24}$/.test(slug) || !/^[0-9a-f-]{36}$/i.test(tenantId) || !pathname.startsWith(`quotes/${tenantId}/`)) {
            throw new Error('견적 파일 업로드 권한이 없습니다.');
          }
          const profile = await rpc('tenant_public_profile', { p_slug: slug });
          if (!profile?.ok || profile.tenant?.id !== tenantId) throw new Error('이 기업의 견적 파일 업로드가 허용되지 않습니다.');
        }
        return {
          allowedContentTypes: ['model/stl', 'application/octet-stream'],
          maximumSizeInBytes: 100 * 1024 * 1024,
          addRandomSuffix: true,
          ttlDays: isQuoteStl ? 7 : 1,
        };
      },
    });
    return res.status(200).json(result);
  } catch (error) {
    console.error('[experience blob upload]', error);
    return res.status(400).json({ error: error?.message || 'Blob 업로드 인증을 발급하지 못했습니다.' });
  }
}