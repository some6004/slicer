// OrcaWasm release adapter: use the C ABI exported by the published artifact.
// This release does NOT expose OneSlicerEngine; it exports _orc_* functions.
const RELEASE = 'wasm-v2.4.2-patch5-multithreaded';
const BASE = '/engine/';
const SCRIPT_URL = BASE + 'slicer-mt.js';
let modulePromise;

function loadScript() {
  if (window.OrcaModule) return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=SCRIPT_URL; script.async=true;
    script.onload=resolve;
    script.onerror=()=>reject(new Error('OrcaWasm JavaScript 파일을 불러오지 못했습니다. /engine/slicer-mt.js 응답을 확인하세요.'));
    document.head.appendChild(script);
  });
}
async function createModule() {
  if (!window.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined') {
    throw new Error('SharedArrayBuffer를 사용할 수 없습니다. COOP/COEP 헤더가 적용되지 않았습니다.');
  }
  await loadScript();
  if (typeof window.OrcaModule !== 'function') throw new Error('OrcaWasm Emscripten 팩토리(OrcaModule)를 찾을 수 없습니다.');
  const wasmUrl = new URL(BASE + 'slicer-mt.wasm', location.href);
  const mod = await window.OrcaModule({
    locateFile(path) {
      if (path.endsWith('.wasm')) return wasmUrl.href;
      if (path.endsWith('.worker.js')) return new URL(BASE + path, location.href).href;
      return new URL(path, location.href).href;
    },
    mainScriptUrlOrBlob: new URL(SCRIPT_URL, location.href).href,
    printErr: message => console.error('[OrcaWasm]', message),
    onAbort: message => console.error('[OrcaWasm abort]', message),
  });
  for (const name of ['_orc_session_create','_orc_session_destroy','_orc_init','_orc_slice','_orc_free','_orc_decode_exception','_malloc','_free']) {
    if (typeof mod[name] !== 'function') throw new Error('엔진 ABI 누락: ' + name);
  }
  return mod;
}
function allocBytes(mod, bytes) {
  const ptr=mod._malloc(bytes.length);
  if (!ptr) throw new Error('WASM 메모리 할당에 실패했습니다.');
  mod.HEAPU8.set(bytes,ptr);
  return ptr;
}
export const OrcaSlicerEngine = {
  async create() {
    if (!modulePromise) modulePromise=createModule().catch(error=>{modulePromise=null;throw error;});
    const mod=await modulePromise;
    const session=mod._orc_session_create();
    if (!session) throw new Error('슬라이서 세션 생성에 실패했습니다.');
    return {
      mod, session,
      async init(config) {
        const bytes=new TextEncoder().encode(JSON.stringify(config));
        const ptr=allocBytes(mod,bytes);
        try {
          const rc=mod._orc_init(session,ptr,bytes.length);
          if(rc!==0) throw new Error('OrcaSlicer 설정 초기화 실패 ('+rc+'): '+mod.UTF8ToString(mod._orc_decode_exception(session)));
        } finally { mod._free(ptr); }
      },
      async slice(stlBytes) {
        const input=allocBytes(mod,stlBytes);
        const outPtrPtr=mod._malloc(4), outLenPtr=mod._malloc(4);
        if(!outPtrPtr||!outLenPtr) throw new Error('G-code 출력 버퍼 할당 실패');
        try {
          mod.HEAPU32[outPtrPtr>>2]=0; mod.HEAPU32[outLenPtr>>2]=0;
          const rc=mod._orc_slice(session,input,stlBytes.length,outPtrPtr,outLenPtr);
          if(rc!==0) throw new Error('슬라이싱 실패 ('+rc+'): '+mod.UTF8ToString(mod._orc_decode_exception(session)));
          const outputPtr=mod.HEAPU32[outPtrPtr>>2], outputLen=mod.HEAPU32[outLenPtr>>2];
          if(!outputPtr||!outputLen) throw new Error('엔진에서 G-code가 생성되지 않았습니다.');
          const output=mod.HEAPU8.slice(outputPtr,outputPtr+outputLen);
          mod._orc_free(outputPtr);
          return output;
        } finally {
          mod._free(input); mod._free(outPtrPtr); mod._free(outLenPtr);
        }
      },
      dispose() { mod._orc_session_destroy(session); },
    };
  }
};
