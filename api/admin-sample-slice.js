import profilesData from '../src/orca-machine-profiles.json' with { type: 'json' };
import { sliceCli, supportsCliProfile } from './experience-slice-cli.js';
import { sliceWasm } from './experience-slice.js';
import issueRepairToken from './repair-token.js';

export const config = { maxDuration: 800 };
const SAMPLE_SIZE_MM = 100;
function makeCube(size) {
  const faces = [
    [[0,0,0],[0,0,size],[0,size,size],[0,size,0]],
    [[size,0,0],[size,size,0],[size,size,size],[size,0,size]],
    [[0,0,0],[size,0,0],[size,0,size],[0,0,size]],
    [[0,size,0],[0,size,size],[size,size,size],[size,size,0]],
    [[0,0,0],[0,size,0],[size,size,0],[size,0,0]],
    [[0,0,size],[size,0,size],[size,size,size],[0,size,size]],
  ];
  const out = Buffer.alloc(84 + faces.length * 2 * 50);
  out.writeUInt32LE(faces.length * 2, 80);
  let offset = 84;
  for (const face of faces) for (const tri of [[face[0],face[1],face[2]],[face[0],face[2],face[3]]]) {
    const ab = tri[1].map((v,i)=>v-tri[0][i]), ac = tri[2].map((v,i)=>v-tri[0][i]);
    const n = [ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
    const len = Math.hypot(...n) || 1;
    for (const v of n) { out.writeFloatLE(v/len,offset); offset+=4; }
    for (const p of tri) for (const v of p) { out.writeFloatLE(v,offset); offset+=4; }
    out.writeUInt16LE(0,offset); offset+=2;
  }
  return out;
}

// Use the same public token issuer and verification as the customer quote path.
async function getExecutionToken(req, origin) {
  let status = 200, body;
  const capture = { setHeader() {}, status(code) { status = code; return this; }, json(value) { body = value; return this; } };
  await issueRepairToken({method:'POST',headers:{...req.headers,origin},body:{origin}}, capture);
  if(status !== 200 || !body?.token) throw Object.assign(new Error(body?.error || '서버 실행 인증을 발급하지 못했습니다.'), {statusCode:status === 200 ? 503 : status});
  return body.token;
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store, max-age=0');
  if(req.method !== 'POST') return res.status(405).json({ok:false,error:'Method not allowed'});
  const origin = req.headers.origin || ('https://' + req.headers.host);
  if(origin !== 'https://' + req.headers.host) return res.status(403).json({ok:false,error:'Same-origin request required'});
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const profileName = String(body?.profileName || '');
    const material = String(body?.material || 'PLA');
    const profile = profilesData.profiles.find(p => p.profileName === profileName);
    if(!profile?.settings || !profile?.processSettings) return res.status(400).json({ok:false,error:'관리자페이지에서 장비 프로파일을 선택해 주세요.'});
    if([profile.x,profile.y,profile.z].some(size => Number(size) < SAMPLE_SIZE_MM)) return res.status(400).json({ok:false,error:'선택한 장비의 출력 영역이 100mm 큐브보다 작습니다.'});
    if(!['PLA','PETG','ABS','PLA-CF','TPU'].includes(material)) return res.status(400).json({ok:false,error:'지원하지 않는 재료입니다.'});
    // Same default customer conditions: PLA (or selected material), 0.2mm,
    // 15% infill, white, automatic support. The selected machine profile
    // is passed unchanged; the same engine handler builds its presets.
    const options = {material,layer:0.2,density:15,colorHex:'#FFFFFF',support:'auto',supportHandling:'remove',quantity:1};
    const stl = makeCube(SAMPLE_SIZE_MM);
    const request = {method:'POST',headers:{...req.headers,origin},body:{profileName,options}};
    if(supportsCliProfile(profileName)){
      request.headers.authorization = 'Bearer ' + await getExecutionToken(req, origin);
      return await sliceCli(request,res,stl);
    }
    // Exactly the same unsupported-profile fallback as customer quotes.
    return await sliceWasm(request,res,stl);
  }catch(error){
    console.error('[admin sample quote]',error);
    if(!res.headersSent) return res.status(Number(error.statusCode)||500).json({ok:false,error:error.message||'샘플 슬라이싱에 실패했습니다.'});
  }
}
