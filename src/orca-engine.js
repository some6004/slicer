// OrcaWasm browser runtime adapter.
// The release is immutable; JS and WASM are loaded from the same GitHub release.
const RELEASE = 'wasm-v2.4.2-multithreaded';
const BASE = `https://github.com/Hiosdra/OrcaWasm/releases/download/${RELEASE}/`;
const SCRIPT_URL = BASE + 'slicer-mt.js';
const WASM_URL = BASE + 'slicer-mt.wasm';
let enginePromise;

function loadClassicScript(url) {
  return new Promise((resolve, reject) => {
    if (window.OneSlicerEngine) return resolve();
    const existing = document.querySelector('script[data-orcawasm]');
    if (existing) {
      existing.addEventListener('load', resolve, {once:true});
      existing.addEventListener('error', () => reject(new Error('OrcaWasm 스크립트를 불러오지 못했습니다.')), {once:true});
      return;
    }
    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    script.dataset.orcawasm = 'true';
    script.onload = resolve;
    script.onerror = () => reject(new Error('OrcaWasm 엔진 파일을 가져오지 못했습니다. 릴리스 파일 또는 브라우저의 교차 출처 정책을 확인하세요.'));
    document.head.appendChild(script);
  });
}

async function create() {
  if (!window.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined') {
    throw new Error('이 브라우저 탭이 교차 출처 격리 상태가 아닙니다. Vercel의 COOP/COEP 응답 헤더가 적용됐는지 확인하세요.');
  }
  await loadClassicScript(SCRIPT_URL);
  if (!window.OneSlicerEngine?.createEngine) throw new Error('OrcaWasm OneSlicerEngine 바인딩을 찾을 수 없습니다.');
  const wasmUrl = new URL(WASM_URL);
  const runtime = {
    locateFile(path) {
      return path.endsWith('.wasm') ? wasmUrl.href : new URL(path, BASE).href;
    },
    mainScriptUrlOrBlob: SCRIPT_URL,
  };
  const api = await window.OneSlicerEngine.createEngine({runtime});
  const session = await api.createSession();
  return {api, session, dispose: async () => { await session.dispose(); await api.dispose(); }};
}

export const OrcaSlicerEngine = {
  create() {
    if (!enginePromise) enginePromise = create().catch(error => { enginePromise = null; throw error; });
    return enginePromise;
  }
};
