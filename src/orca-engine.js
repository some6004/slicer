// Run OrcaWasm outside the browser UI thread so progress updates remain responsive.
const WORKER_URL = '/orca-worker.js';

export const OrcaSlicerEngine = {
  async create() {
    const worker = new Worker(WORKER_URL);
    let nextId = 1;
    const pending = new Map();

    worker.addEventListener('message', event => {
      const { id, ok, result, error } = event.data || {};
      const task = pending.get(id);
      if (!task) return;
      pending.delete(id);
      clearTimeout(task.timer);
      if (ok) task.resolve(result);
      else task.reject(new Error(error || 'OrcaWasm 작업에 실패했습니다.'));
    });

    worker.addEventListener('error', event => {
      const error = new Error(event.message || '슬라이서 작업 워커가 중단되었습니다.');
      workerFailed = true;
      worker.terminate();
      for (const task of pending.values()) {
        clearTimeout(task.timer);
        task.reject(error);
      }
      pending.clear();
    });

    const request = (type, payload = {}, transfer = []) => new Promise((resolve, reject) => {
      const id = nextId++;
      if (workerFailed) { reject(new Error('슬라이서 워커가 중단되었습니다.')); return; }
      const timer = setTimeout(() => {
        const error = new Error('슬라이서 응답 시간 초과(120초). 엔진 세션을 초기화한 뒤 다시 시도해 주세요.');
        workerFailed = true;
        worker.terminate();
        rejectPending(error);
      }, 120000);
      pending.set(id, { resolve, reject, timer });
      try { worker.postMessage({ id, type, ...payload }, transfer); }
      catch (error) { clearTimeout(timer); pending.delete(id); reject(error); }
    });

    try {
      await request('create');
    } catch (error) {
      worker.terminate();
      throw error;
    }

    let disposed = false;
    let workerFailed = false;
    const rejectPending = error => {
      for (const task of pending.values()) {
        clearTimeout(task.timer);
        task.reject(error);
      }
      pending.clear();
    };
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
        worker.terminate();
        rejectPending(new Error('슬라이서 세션이 종료되었습니다.'));
      },
    };
  },
};
