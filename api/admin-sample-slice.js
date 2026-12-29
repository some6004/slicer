import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import profilesData from '../src/orca-machine-profiles.json' with { type: 'json' };

export const config = { maxDuration: 300 };
const require = createRequire(import.meta.url);
const OrcaModule = require('./slicer-mt.cjs');
const SAMPLE_SIZE_MM = 100;
let busy = false;
let modulePromise;
const materials = {
  PLA: { temps: ['220', '55'], density: 1.26 },
  PETG: { temps: ['245', '70'], density: 1.28 },
  ABS: { temps: ['260', '100'], density: 1.04 },
  'PLA-CF': { temps: ['230', '55'], density: 1.22 },
  TPU: { temps: ['230', '35'], density: 1.22 },
};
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
function readStats(bytes, material) {
  const text = new TextDecoder().decode(bytes);
  const get = patterns => { for (const p of patterns) { const m=text.match(p); if(m) { const a=(m[1]||'').match(/[\d.]+/g); if(a?.length) return a.map(Number).reduce((x,y)=>x+y,0); } } return null; };
  let grams=get([/total filament used\s*\[g\]\s*[:=]\s*([^;\r\n]+)/i,/total filament weight\s*\[g\]\s*[:=]\s*([^;\r\n]+)/i]);
  const volume=get([/^\s*;\s*filament used\s*\[cm3\]\s*[:=]\s*([^\r\n]+)/im,/^\s*;\s*total filament volume\s*\[cm3\]\s*[:=]\s*([^\r\n]+)/im]);
  if (!(grams>0) && volume>0) grams=volume*materials[material].density;
  const t=(text.match(/total estimated time\s*[:=]\s*([^;\r\n]+)/i)||text.match(/estimated printing time(?: \(normal mode\))?\s*[:=]\s*([^;\r\n]+)/i))?.[1]||'';
  let seconds=0;
  for(const m of t.matchAll(/([\d.]+)\s*(d|h|m|s)/gi)) seconds+=Number(m[1])*({d:86400,h:3600,m:60,s:1}[m[2].toLowerCase()]);
  if(!seconds){const m=t.match(/(?:(\d+):)?(\d+):(\d+)/);if(m)seconds=Number(m[1]||0)*3600+Number(m[2])*60+Number(m[3]);}
  if(!seconds){const m=text.match(/^\s*;\s*TIME\s*:\s*([\d.]+)/im);if(m)seconds=Number(m[1]);}
  if(!(grams>0)||!(seconds>0)) throw new Error('G-code에서 재료 사용량 또는 출력시간을 읽지 못했습니다.');
  return { grams, seconds, gcodeBytes: bytes.byteLength };
}
async function loadEngine() {
  if (!modulePromise) modulePromise=(async()=>{
    const wasmPath=path.join(process.cwd(),'public/engine/slicer-mt.wasm');
    const wasm=await readFile(wasmPath);
    const mod=await OrcaModule({ wasmBinary: wasm, locateFile: p=>p.endsWith('.wasm')?wasmPath:path.join(process.cwd(),'public/engine',p), printErr: m=>console.error('[OrcaWasm server]',m), onAbort:m=>console.error('[OrcaWasm abort]',m) });
    return mod;
  })().catch(e=>{modulePromise=null;throw e;});
  return modulePromise;
}
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST') return res.status(405).json({error:'Method not allowed'});
  const origin=req.headers.origin;
  if(origin && origin!==`https://${req.headers.host}`) return res.status(403).json({error:'Same-origin request required'});
  if(busy) return res.status(429).json({error:'다른 테스트가 진행 중입니다. 잠시 후 다시 시도해 주세요.'});
  const material=typeof req.body?.material==='string'?req.body.material:'PLA';
  if(!materials[material]) return res.status(400).json({error:'지원하지 않는 재료입니다.'});
  busy=true; let mod,session;
  const started=Date.now();
  try {
    const requestedProfile=typeof req.body?.profileName==='string'?req.body.profileName:'';
    const profile=profilesData.profiles.find(p=>p.profileName===requestedProfile);
    if(!profile) return res.status(400).json({error:'관리자페이지에서 장비 프로파일을 선택해 주세요.'});
    if(!profile.settings||!profile.processSettings) throw new Error('선택한 장비의 기본 설정값을 불러오지 못했습니다.');
    if(profile.x<SAMPLE_SIZE_MM||profile.y<SAMPLE_SIZE_MM||profile.z<SAMPLE_SIZE_MM) return res.status(400).json({error:'선택한 장비의 출력 영역이 100mm 큐브보다 작습니다.'});
    mod=await loadEngine(); session=mod._orc_session_create();
    if(!session) throw new Error('슬라이서 세션 생성 실패');
    // 장비 및 공정 기본값은 프로파일 원본을 그대로 사용한다.
    // 소재별 필라멘트 종류와 온도만 선택 소재에 맞춰 지정한다.
    const cfg={...profile.settings,...profile.processSettings,printer_model:profile.name,printer_settings_id:profile.profileName,bed_size_x:String(profile.x),bed_size_y:String(profile.y),printable_height:String(profile.z),nozzle_diameter:String(profile.nozzle),filament_type:material,filament_colour:'#FFFFFF',nozzle_temperature:materials[material].temps[0],nozzle_temperature_initial_layer:materials[material].temps[0],bed_temperature:materials[material].temps[1],bed_temperature_initial_layer:materials[material].temps[1],center_object:'1'};
    const json=Buffer.from(JSON.stringify(cfg)), ptr=mod._malloc(json.length); mod.HEAPU8.set(json,ptr);
    try { const rc=mod._orc_init(session,ptr,json.length); if(rc!==0) throw new Error('엔진 설정 초기화 실패: '+mod.UTF8ToString(mod._orc_decode_exception(session))); } finally { mod._free(ptr); }
    const stl=makeCube(SAMPLE_SIZE_MM), input=mod._malloc(stl.length), outPtrPtr=mod._malloc(4), outLenPtr=mod._malloc(4); mod.HEAPU8.set(stl,input); mod.HEAPU32[outPtrPtr>>2]=0; mod.HEAPU32[outLenPtr>>2]=0;
    let outputPtr=0, stats;
    try { const rc=mod._orc_slice(session,input,stl.length,outPtrPtr,outLenPtr); outputPtr=mod.HEAPU32[outPtrPtr>>2]; const len=mod.HEAPU32[outLenPtr>>2]; if(rc!==0||!outputPtr||!len) throw new Error('100mm 큐브 슬라이싱 실패: '+mod.UTF8ToString(mod._orc_decode_exception(session))); stats=readStats(mod.HEAPU8.slice(outputPtr,outputPtr+len),material); }
    finally { if(outputPtr)mod._orc_free(outputPtr); mod._free(input); mod._free(outPtrPtr); mod._free(outLenPtr); }
    return res.status(200).json({ok:true,sizeMm:SAMPLE_SIZE_MM,material,printer:profile.name,profileName:profile.profileName,appliedDefaults:{layerHeight:cfg.layer_height,initialLayerHeight:cfg.initial_layer_print_height,infillDensity:cfg.sparse_infill_density,infillPattern:cfg.sparse_infill_pattern,wallLoops:cfg.wall_loops,topShellLayers:cfg.top_shell_layers,bottomShellLayers:cfg.bottom_shell_layers,support:cfg.enable_support,nozzleDiameter:cfg.nozzle_diameter},grams:stats.grams,seconds:stats.seconds,gcodeBytes:stats.gcodeBytes,serverDurationMs:Date.now()-started,engine:'OrcaWasm Node.js server'});
  } catch(e) { console.error('[admin 100mm cube slice]',e); return res.status(500).json({error:e?.message||String(e),serverDurationMs:Date.now()-started}); }
  finally { if(mod&&session)try{mod._orc_session_destroy(session);}catch{} busy=false; }
}
