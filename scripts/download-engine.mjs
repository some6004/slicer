import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const release = 'wasm-v2.4.2-patch24';
const outputDir = fileURLToPath(new URL('../public/engine/', import.meta.url));

const assets = [
  {
    name: 'slicer.js',
    size: 101200,
    sha256: '14f811376d71bdfee6703cc57ff96e06d9e9f95c987434c1638d3398593e295b',
  },
  {
    name: 'slicer.wasm',
    size: 28664673,
    sha256: 'd245cfb01d20dfe964f54a5146c1362ed7bc4dc53c595338d9cb39f99910b8cf',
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

console.log('[engine] Both verified single-threaded OrcaWasm assets are ready for same-origin deployment.');
