import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const release = 'wasm-v2.4.2-patch15';
const outputDir = fileURLToPath(new URL('../public/engine/', import.meta.url));

const assets = [
  {
    name: 'slicer.js',
    size: 227243,
    sha256: 'dc377dfcbb0dfecfcf753170830476cf93f270329d20065036213dc7473941d4',
  },
  {
    name: 'slicer.wasm',
    size: 38072552,
    sha256: '1a3c6fc7197f6029207410297e27a93ab4c1bb2f9b72745162052ba42236187c',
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

  const outputBytes = bytes;
  await writeFile(join(outputDir, asset.name), outputBytes);
  console.log(`[engine] Verified upstream ${asset.name}: ${bytes.byteLength.toLocaleString()} bytes, SHA-256 OK`);
}

console.log('[engine] Both verified single-threaded Orca API-compatible OrcaWasm assets are ready for same-origin deployment.');
