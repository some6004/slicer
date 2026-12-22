// Run OrcaWasm outside the browser UI thread so progress updates remain responsive.
const WORKER_URL = '/orca-worker.js';

export const OrcaSlicerEngine = {
  async create() {
    const worker = new Worker(WORKER_URL);
    let nextId = 1;
    const pending = new Map();
    let workerFailed = false;
    const trace = (event, detail = {}) => {
      try {
        window.dispatchEvent(new CustomEvent('slicer-engine-diagnostic', {
          detail: { event, ...detail, timestamp: new Date().toISOString() }
        }));
      } catch {}
    };
    const rejectPending = error => {
      for (const task of pending.values()) {
        clearTimeout(task.timer);
        task.reject(error);
      }
      pending.clear();
    };

    worker.addEventListener('message', event => {
      const { id, ok, result, error } = event.data || {};
      const task = pending.get(id);
      if (!task) return;
      pending.delete(id);
      clearTimeout(task.timer);
      trace('worker-response', {
        requestId: id, requestType: task.type, ok,
        durationMs: Date.now() - task.startedAt,
        error: ok ? undefined : (error || 'OrcaWasm 작업에 실패했습니다.')
      });
      if (ok) task.resolve(result);
      else task.reject(new Error(error || 'OrcaWasm 작업에 실패했습니다.'));
    });

    worker.addEventListener('error', event => {
      const error = new Error(event.message || '슬라이서 작업 워커가 중단되었습니다.');
      trace('worker-error', { message: error.message, filename: event.filename || '', line: event.lineno || 0 });
      workerFailed = true;
      worker.terminate();
      rejectPending(error);
    });

    const request = (type, payload = {}, transfer = []) => new Promise((resolve, reject) => {
      const id = nextId++;
      if (workerFailed) { reject(new Error('슬라이서 워커가 중단되었습니다.')); return; }
      const startedAt = Date.now();
      trace('request-start', { requestId: id, requestType: type });
      const timer = setTimeout(() => {
        const error = new Error('슬라이서 응답 시간 초과(120초). 엔진 세션을 초기화한 뒤 다시 시도해 주세요.');
        trace('request-timeout', { requestId: id, requestType: type, durationMs: Date.now() - startedAt });
        workerFailed = true;
        worker.terminate();
        rejectPending(error);
        reject(error);
      }, 120000);
      pending.set(id, { resolve, reject, timer, type, startedAt });
      try { worker.postMessage({ id, type, ...payload }, transfer); }
      catch (error) { clearTimeout(timer); pending.delete(id); trace('request-post-error', { requestId: id, requestType: type, message: error.message }); reject(error); }
    });

    trace('worker-created', { workerUrl: WORKER_URL });
    try {
      await request('create');
      trace('engine-session-created');
    } catch (error) {
      trace('engine-session-create-failed', { message: error.message });
      worker.terminate();
      throw error;
    }

    let disposed = false;
    return {
      async init(config) {
        if (disposed || workerFailed) throw new Error('슬라이서 세션이 종료되었습니다. 새 세션으로 다시 시도해 주세요.');
        await request('init', { config });
      },
      async slice(stlBytes) {
        if (disposed || workerFailed) throw new Error('슬라이서 세션이 종료되었습니다. 새 세션으로 다시 시도해 주세요.');
        const source = stlBytes instanceof Uint8Array ? stlBytes : new Uint8Array(stlBytes);
        const bytes = source.byteOffset === 0 && source.byteLength === source.buffer.byteLength ? source : source.slice();
        const output = await request('slice', { bytes: bytes.buffer }, [bytes.buffer]);
        return new Uint8Array(output);
      },
      async dispose() {
        if (disposed) return;
        disposed = true;
        // Terminate immediately: a WASM call may be synchronously stuck and
        // cannot receive a queued "dispose" message until it returns.
        trace('engine-session-disposed');
        worker.terminate();
        rejectPending(new Error('슬라이서 세션이 종료되었습니다.'));
      },
    };
  },
};
