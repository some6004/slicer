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
      if (ok) task.resolve(result);
      else task.reject(new Error(error || 'OrcaWasm 작업에 실패했습니다.'));
    });

    worker.addEventListener('error', event => {
      const error = new Error(event.message || '슬라이서 작업 워커가 중단되었습니다.');
      for (const task of pending.values()) task.reject(error);
      pending.clear();
    });

    const request = (type, payload = {}, transfer = []) => new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      try { worker.postMessage({ id, type, ...payload }, transfer); }
      catch (error) { pending.delete(id); reject(error); }
    });

    try {
      await request('create');
    } catch (error) {
      worker.terminate();
      throw error;
    }

    let disposed = false;
    return {
      async init(config) {
        if (disposed) throw new Error('슬라이서 세션이 종료되었습니다.');
        await request('init', { config });
      },
      async slice(stlBytes) {
        if (disposed) throw new Error('슬라이서 세션이 종료되었습니다.');
        const source = stlBytes instanceof Uint8Array ? stlBytes : new Uint8Array(stlBytes);
        const bytes = source.byteOffset === 0 && source.byteLength === source.buffer.byteLength ? source : source.slice();
        const output = await request('slice', { bytes: bytes.buffer }, [bytes.buffer]);
        return new Uint8Array(output);
      },
      async dispose() {
        if (disposed) return;
        disposed = true;
        try { await request('dispose'); } catch {}
        worker.terminate();
      },
    };
  },
};
