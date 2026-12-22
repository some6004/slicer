import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const release = 'wasm-v2.4.2-patch5-multithreaded';
const outputDir = fileURLToPath(new URL('../public/engine/', import.meta.url));

const assets = [
  {
    name: 'slicer-mt.js',
    size: 247758,
    sha256: '33c5635b3a9db7a2288446a1ddb0dabcfd0aba2574326246b4ab61cbb3014b64',
  },
  {
    name: 'slicer-mt.wasm',
    size: 37138860,
    sha256: 'dfa1b4cd7de78df732d0faab93e076dca976cc308a3eb5c56aff2dbefe80299d',
  },
];

await mkdir(outputDir, { recursive: true });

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
    const patched = source.replace(poolNeedle, 'var pthreadPoolSize=(/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.deviceMemory&&navigator.deviceMemory<=4))?2:Math.min(4,Math.max(2,(navigator.hardwareConcurrency||2)));');
    if (patched === source || patched.includes(poolNeedle)) throw new Error('[engine] Failed to cap OrcaWasm worker pool.');
    outputBytes = new TextEncoder().encode(patched);
    console.log('[engine] Capped OrcaWasm pthread pool at 4 workers (was hardwareConcurrency + 4).');
  }
  await writeFile(join(outputDir, asset.name), outputBytes);
  console.log(`[engine] Verified upstream ${asset.name}: ${bytes.byteLength.toLocaleString()} bytes, SHA-256 OK`);
}

console.log('[engine] Both verified OrcaWasm assets are ready for same-origin deployment.');
