// Classic dedicated worker: all synchronous WASM calls stay off the UI thread.
let modulePromise;
let mod;
let session;

function loadModule() {
  if (modulePromise) return modulePromise;
  modulePromise = (async () => {
    if (!self.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined') {
      throw new Error('슬라이서 워커에서 SharedArrayBuffer를 사용할 수 없습니다. COOP/COEP 설정을 확인하세요.');
    }
    importScripts('/engine/slicer-mt.js');
    if (typeof self.OrcaModule !== 'function') throw new Error('OrcaWasm 팩토리를 찾을 수 없습니다.');
    const scriptUrl = new URL('/engine/slicer-mt.js', self.location.origin).href;
    const wasmUrl = new URL('/engine/slicer-mt.wasm', self.location.origin).href;
    const loaded = await self.OrcaModule({
      locateFile(path) {
        if (path.endsWith('.wasm')) return wasmUrl;
        return new URL('/engine/' + path, self.location.origin).href;
      },
      mainScriptUrlOrBlob: scriptUrl,
      printErr: message => console.error('[OrcaWasm worker]', message),
      onAbort: message => console.error('[OrcaWasm worker abort]', message),
    });
    for (const name of ['_orc_session_create','_orc_session_destroy','_orc_init','_orc_slice','_orc_free','_orc_decode_exception','_malloc','_free']) {
      if (typeof loaded[name] !== 'function') throw new Error('엔진 ABI 누락: ' + name);
    }
    mod = loaded;
    session = mod._orc_session_create();
    if (!session) throw new Error('슬라이서 세션 생성에 실패했습니다.');
    return mod;
  })().catch(error => { modulePromise = null; throw error; });
  return modulePromise;
}
function allocBytes(bytes) {
  const ptr = mod._malloc(bytes.length);
  if (!ptr) throw new Error('WASM 메모리 할당에 실패했습니다.');
  mod.HEAPU8.set(bytes, ptr);
  return ptr;
}
self.onmessage = async event => {
  const { id, type, config, bytes } = event.data || {};
  try {
    if (type === 'create') {
      await loadModule();
      self.postMessage({ id, ok: true });
      return;
    }
    if (!mod || !session) throw new Error('슬라이서 엔진이 초기화되지 않았습니다.');
    if (type === 'init') {
      const input = new TextEncoder().encode(JSON.stringify(config));
      const ptr = allocBytes(input);
      try {
        const rc = mod._orc_init(session, ptr, input.length);
        if (rc !== 0) throw new Error('OrcaSlicer 설정 초기화 실패 (' + rc + '): ' + mod.UTF8ToString(mod._orc_decode_exception(session)));
      } finally { mod._free(ptr); }
      self.postMessage({ id, ok: true });
      return;
    }
    if (type === 'slice') {
      const inputBytes = new Uint8Array(bytes);
      const input = allocBytes(inputBytes);
      const outPtrPtr = mod._malloc(4), outLenPtr = mod._malloc(4);
      let outputPtr = 0;
      if (!outPtrPtr || !outLenPtr) {
        mod._free(input);
        if(outPtrPtr)mod._free(outPtrPtr);
        if(outLenPtr)mod._free(outLenPtr);
        throw new Error('G-code 출력 버퍼 할당 실패');
      }
      try {
        mod.HEAPU32[outPtrPtr >> 2] = 0;
        mod.HEAPU32[outLenPtr >> 2] = 0;
        const rc = mod._orc_slice(session, input, inputBytes.length, outPtrPtr, outLenPtr);
        outputPtr = mod.HEAPU32[outPtrPtr >> 2];
        if (rc !== 0) throw new Error('슬라이싱 실패 (' + rc + '): ' + mod.UTF8ToString(mod._orc_decode_exception(session)));
        const outputLen = mod.HEAPU32[outLenPtr >> 2];
        if (!outputPtr || !outputLen) throw new Error('엔진에서 G-code가 생성되지 않았습니다.');
        const output = mod.HEAPU8.slice(outputPtr, outputPtr + outputLen);
        self.postMessage({ id, ok: true, result: output.buffer }, [output.buffer]);
      } finally {
        if(outputPtr)mod._orc_free(outputPtr);
        mod._free(input);
        mod._free(outPtrPtr);
        mod._free(outLenPtr);
      }
      return;
    }
    if (type === 'dispose') {
      mod._orc_session_destroy(session);
      session = null;
      self.postMessage({ id, ok: true });
      return;
    }
    throw new Error('알 수 없는 슬라이서 작업: ' + type);
  } catch (error) {
    self.postMessage({ id, ok: false, error: error?.message || String(error) });
  }
};
