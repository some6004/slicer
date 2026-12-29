import { readFile } from 'node:fs/promises';
import { get as getBlob } from '@vercel/blob';
import { createRequire } from 'node:module';
import path from 'node:path';
import profilesData from '../src/orca-machine-profiles.json' with { type: 'json' };

export const config = { maxDuration: 300 };
const require = createRequire(import.meta.url);
const OrcaModule = require('./slicer-mt.cjs');
const materials = {
  PLA: { temps: ['220','55'], density: 1.26 },
  PETG: { temps: ['245','70'], density: 1.28 },
  ABS: { temps: ['260','100'], density: 1.04 },
  'PLA-CF': { temps: ['230','55'], density: 1.22 },
  TPU: { temps: ['230','35'], density: 1.22 },
};
let modulePromise;

async function readBlob(pathname) {
  if (typeof pathname !== 'string' || !/^(?:trial|repair)\/[a-zA-Z0-9._/-]+\.stl$/i.test(pathname) || pathname.includes('..')) {
    throw new Error('업로드된 STL 파일 경로가 올바르지 않습니다.');
  }
  const file = await getBlob(pathname, { access: 'private' });
  if (!file?.stream) throw new Error('업로드 파일을 찾을 수 없습니다. 다시 파일을 추가해 주세요.');
  const chunks = [];
  let size = 0;
  for await (const chunk of file.stream) {
    size += chunk.length;
    if (size > 100 * 1024 * 1024) throw new Error('모델 파일이 너무 큽니다. 100MB 이하 STL로 다시 시도해 주세요.');
    chunks.push(Buffer.from(chunk));
  }
  const bytes = Buffer.concat(chunks, size);
  if (bytes.length < 84) throw new Error('STL 파일이 비어 있거나 손상되었습니다.');
  return bytes;
}
async function loadEngine() {
  if (!modulePromise) modulePromise=(async()=>{
    const wasmPath=path.join(process.cwd(),'public/engine/slicer-mt.wasm');
    const wasm=await readFile(wasmPath);
    return OrcaModule({wasmBinary:wasm,locateFile:p=>p.endsWith('.wasm')?wasmPath:path.join(process.cwd(),'public/engine',p),printErr:m=>console.error('[OrcaWasm experience]',m),onAbort:m=>console.error('[OrcaWasm experience abort]',m)});
  })().catch(e=>{modulePromise=null;throw e;});
  return modulePromise;
}
function parseStats(bytes, material) {
  const text=new TextDecoder().decode(bytes);
  const read=patterns=>{for(const p of patterns){const m=text.match(p);if(m){const a=(m[1]||'').match(/[\d.]+/g);if(a?.length)return a.map(Number).reduce((x,y)=>x+y,0);}}return null;};
  let grams=read([/total filament used\s*\[g\]\s*[:=]\s*([^;\r\n]+)/i,/total filament weight\s*\[g\]\s*[:=]\s*([^;\r\n]+)/i]);
  const volume=read([/^\s*;\s*filament used\s*\[cm3\]\s*[:=]\s*([^\r\n]+)/im,/^\s*;\s*total filament volume\s*\[cm3\]\s*[:=]\s*([^\r\n]+)/im]);
  if(!(grams>0)&&volume>0)grams=volume*materials[material].density;
  const t=(text.match(/\btotal estimated time\s*[:=]\s*([^;\r\n]+)/i)||text.match(/\bestimated printing time(?: \(normal mode\))?\s*[:=]\s*([^;\r\n]+)/i)||text.match(/\bmodel printing time\s*[:=]\s*([^;\r\n]+)/i))?.[1]?.trim()||'';
  let seconds=0;
  for(const m of t.matchAll(/([\d.]+)\s*(d|h|m|s)/gi))seconds+=Number(m[1])*({d:86400,h:3600,m:60,s:1}[m[2].toLowerCase()]);
  if(!seconds){const m=t.match(/(?:(\d+):)?(\d+):(\d+)/);if(m)seconds=Number(m[1]||0)*3600+Number(m[2])*60+Number(m[3]);}
  if(!seconds){const m=text.match(/^\s*;\s*TIME\s*:\s*([\d.]+)/im);if(m)seconds=Number(m[1]);}
  if(!(grams>0)||!(seconds>0))throw new Error('G-code에서 재료 사용량 또는 출력시간을 읽지 못했습니다.');
  // Approximate support extrusion share from Orca's feature annotations.
  let absolute=true,prevE=0,support=false,total=0,supported=0;
  for(const line of text.split(/\r?\n/)){
    const feature=line.match(/;\s*(?:TYPE|FEATURE)\s*:\s*(.*)$/i);if(feature)support=/support/i.test(feature[1]);
    const cmd=line.split(';',1)[0].trim();if(/^M82\b/i.test(cmd)){absolute=true;continue;}if(/^M83\b/i.test(cmd)){absolute=false;prevE=0;continue;}
    const m=cmd.match(/^G[01]\b.*?\bE(-?[\d.]+)/i);if(!m)continue;const e=Number(m[1]);if(!Number.isFinite(e))continue;
    const delta=absolute?e-prevE:e;if(absolute)prevE=e;const amount=Math.max(0,delta);total+=amount;if(support)supported+=amount;
  }
  return {grams,seconds,supportGrams:total>0?grams*supported/total:0,gcodeBytes:bytes.byteLength};
}
export default function handler(req,res){return sliceWasm(req,res);}
export async function sliceWasm(req,res,sampleStl=null){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({error:'Method not allowed'});
  const origin=req.headers.origin;if(origin&&origin!==`https://${req.headers.host}`)return res.status(403).json({error:'Same-origin request required'});
  let mod,session;
  const started=Date.now();
  try{
    let requestBody = req.body;
    if (requestBody?.warmup === true) {
      mod = await loadEngine();
      session = mod._orc_session_create();
      if (!session) throw new Error('슬라이서 사전 준비 세션 생성 실패');
      return res.status(200).json({ ok: true, ready: true, engine: 'OrcaWasm Node.js server' });
    }
    if (typeof requestBody === 'string') { try { requestBody = JSON.parse(requestBody); } catch {} }
    if (!requestBody || typeof requestBody !== 'object') throw new Error('슬라이싱 요청 정보를 확인할 수 없습니다.');
    const profileName = String(requestBody.profileName || '');
    const options = requestBody.options && typeof requestBody.options === 'object' ? requestBody.options : {};
    const profile=profilesData.profiles.find(p=>p.profileName===profileName);
    if(!profile?.settings||!profile?.processSettings)throw new Error('선택한 장비의 기본 프로파일을 찾지 못했습니다.');
    const material=String(options.material||'PLA');if(!materials[material])return res.status(400).json({error:'지원하지 않는 소재입니다.'});
    const stl = sampleStl ?? await readBlob(requestBody.pathname);
    const cfg={...profile.settings,...profile.processSettings,
      printer_model:profile.name,printer_settings_id:profile.profileName,
      bed_size_x:String(profile.x),bed_size_y:String(profile.y),printable_height:String(profile.z),nozzle_diameter:String(profile.nozzle),
      layer_height:String(options.layer??0.2),initial_layer_print_height:String(options.layer??0.2),
      sparse_infill_density:String(options.density??15)+'%',filament_type:material,filament_colour:String(options.colorHex||'#FFFFFF'),
      nozzle_temperature:materials[material].temps[0],nozzle_temperature_initial_layer:materials[material].temps[0],
      bed_temperature:materials[material].temps[1],bed_temperature_initial_layer:materials[material].temps[1],
      eng_plate_temp:materials[material].temps[1],eng_plate_temp_initial_layer:materials[material].temps[1],
      enable_support:options.support==='none'?'0':'1',support_type:options.support==='everywhere'?'normal':'tree(auto)',center_object:'1'};
    mod=await loadEngine();session=mod._orc_session_create();if(!session)throw new Error('슬라이서 세션 생성 실패');
    const json=Buffer.from(JSON.stringify(cfg)),ptr=mod._malloc(json.length);mod.HEAPU8.set(json,ptr);
    try{const rc=mod._orc_init(session,ptr,json.length);if(rc!==0)throw new Error('엔진 설정 초기화 실패: '+mod.UTF8ToString(mod._orc_decode_exception(session)));}finally{mod._free(ptr);}
    const input=mod._malloc(stl.length),outPtrPtr=mod._malloc(4),outLenPtr=mod._malloc(4);mod.HEAPU8.set(stl,input);mod.HEAPU32[outPtrPtr>>2]=0;mod.HEAPU32[outLenPtr>>2]=0;
    let outputPtr=0,stats;
    try{const rc=mod._orc_slice(session,input,stl.length,outPtrPtr,outLenPtr);outputPtr=mod.HEAPU32[outPtrPtr>>2];const len=mod.HEAPU32[outLenPtr>>2];if(rc!==0||!outputPtr||!len)throw new Error('서버 슬라이싱 실패: '+mod.UTF8ToString(mod._orc_decode_exception(session)));stats=parseStats(mod.HEAPU8.slice(outputPtr,outputPtr+len),material);}
    finally{if(outputPtr)mod._orc_free(outputPtr);mod._free(input);mod._free(outPtrPtr);mod._free(outLenPtr);}
    return res.status(200).json({ok:true,...(sampleStl?{sizeMm:100}:{}),printer:profile.name,profileName,appliedDefaults:{layerHeight:cfg.layer_height,infillDensity:cfg.sparse_infill_density,infillPattern:cfg.sparse_infill_pattern,wallLoops:cfg.wall_loops,topShellLayers:cfg.top_shell_layers,bottomShellLayers:cfg.bottom_shell_layers,nozzleDiameter:cfg.nozzle_diameter},...stats,serverDurationMs:Date.now()-started,engine:'OrcaWasm Node.js server'});
  }catch(e){console.error('[experience server slice]',e);return res.status(500).json({error:e?.message||String(e),serverDurationMs:Date.now()-started});}
  finally{if(mod&&session)try{mod._orc_session_destroy(session);}catch{}}
}
