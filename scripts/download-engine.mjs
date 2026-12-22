import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const release = 'wasm-v2.4.2-patch15-multithreaded';
const outputDir = fileURLToPath(new URL('../public/engine/', import.meta.url));
const apiDir = fileURLToPath(new URL('../api/', import.meta.url));

const assets = [
  {
    name: 'slicer-mt.js',
    size: 247944,
    sha256: '7f3e5f7187b35abbc1297713fc7321110730ec4f523f08514e54a771206fddc3',
  },
  {
    name: 'slicer-mt.wasm',
    size: 37162450,
    sha256: '908844262bdca0f92453c415b011187a5badac5a12049e28778de22c9766d8d0',
  },
];

await mkdir(outputDir, { recursive: true });
await mkdir(apiDir, { recursive: true });

for (const asset of assets) {
  const url = `https://github.com/Hiosdra/OrcaWasm/releases/download/${release}/${asset.name}`;
  console.log(`[engine] Downloading ${asset.name} from OrcaWasm release...`);

  const response = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(180_000),
    headers: { 'user-agent': 'slicer-vercel-build/1.0' },
  });

  if (!response.ok) {
    throw new Error(`[engine] Download failed for ${asset.name}: HTTP ${response.status} ${response.statusText}`);
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength !== asset.size) {
    throw new Error(`[engine] Unexpected size for ${asset.name}: got ${bytes.byteLength}, expected ${asset.size}`);
  }

  const digest = createHash('sha256').update(bytes).digest('hex');
  if (digest !== asset.sha256) {
    throw new Error(`[engine] SHA-256 mismatch for ${asset.name}: ${digest}`);
  }

  let outputBytes = bytes;
  if (asset.name === 'slicer-mt.js') {
    const source = new TextDecoder().decode(bytes);
    const poolNeedle = 'var pthreadPoolSize=navigator.hardwareConcurrency+4;';
    if (!source.includes(poolNeedle)) throw new Error('[engine] Expected OrcaWasm pthread pool declaration was not found.');
    const patched = source.replace(poolNeedle, 'var pthreadPoolSize=Math.max(2,Math.min(4,(navigator.hardwareConcurrency||2)));');
    if (patched === source || patched.includes(poolNeedle)) throw new Error('[engine] Failed to size OrcaWasm worker pool.');
    outputBytes = new TextEncoder().encode(patched);
    console.log('[engine] Sized OrcaWasm pthread pool to up to available CPU cores (min 2, max 4).');
  }
  await writeFile(join(outputDir, asset.name), outputBytes);
  if (asset.name === 'slicer-mt.js') await writeFile(join(apiDir, 'slicer-mt.cjs'), outputBytes);
  console.log(`[engine] Verified upstream ${asset.name}: ${bytes.byteLength.toLocaleString()} bytes, SHA-256 OK`);
}

console.log('[engine] Both verified multithreaded Orca API-compatible OrcaWasm assets are ready for same-origin deployment.');
