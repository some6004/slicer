import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const RAW = 'https://raw.githubusercontent.com/OrcaSlicer/OrcaSlicer/main/resources/profiles/BBL/';
const INDEX = 'https://raw.githubusercontent.com/OrcaSlicer/OrcaSlicer/main/resources/profiles/BBL.json';
const headers = { 'user-agent': 'danchu-lab-orca-cli-profile/1.0' };

async function json(url) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error(`Orca profile download failed: HTTP ${response.status} ${url}`);
  return response.json();
}
const encodePath = value => value.split('/').map(encodeURIComponent).join('/');
const first = value => Array.isArray(value) ? value[0] : value;

const index = await json(INDEX);
const groups = {
  machine: new Map((index.machine_list || []).map(item => [item.name, item])),
  process: new Map((index.process_list || []).map(item => [item.name, item])),
  filament: new Map((index.filament_list || []).map(item => [item.name, item])),
};
const profileNames = {
  machine: 'Bambu Lab P2S 0.4 nozzle',
  process: '0.20mm Standard @BBL P2S',
};
async function resolve(group, name) {
  const entry = groups[group].get(name);
  if (!entry?.sub_path) throw new Error(`Missing Orca ${group} preset: ${name}`);
  let current = await json(RAW + encodePath(entry.sub_path));
  const merged = {};
  const seen = new Set();
  while (current) {
    const currentName = current.name || name;
    if (seen.has(currentName)) throw new Error(`Orca preset inheritance cycle: ${name}`);
    seen.add(currentName);
    for (const [key, value] of Object.entries(current)) {
      if (!(key in merged)) merged[key] = value;
    }
    const parent = groups[group].get(current.inherits);
    current = parent?.sub_path ? await json(RAW + encodePath(parent.sub_path)) : null;
  }
  delete merged.inherits;
  merged.from = 'user';
  merged.instantiation = 'false';
  merged.name = `DANCHU ${name}`;
  merged.setting_id = `DANCHU_${name.replace(/[^a-zA-Z0-9]+/g, '_')}`;
  return merged;
}

const machine = await resolve('machine', profileNames.machine);
const process = await resolve('process', profileNames.process);
const defaultFilamentName = first(machine.default_filament_profile);
if (!defaultFilamentName) throw new Error('P2S default filament preset is missing.');
const filament = await resolve('filament', defaultFilamentName);

const output = fileURLToPath(new URL('../api/orca-cli-p2s-profiles.json', import.meta.url));
await mkdir(new URL('../api/', import.meta.url), { recursive: true });
await writeFile(output, JSON.stringify({
  engineVersion: 'OrcaSlicer-2.5.4',
  profileName: profileNames.machine,
  printer: 'Bambu Lab P2S',
  machine,
  process,
  filament,
}));
console.log('[orca-cli-profile] Generated flattened P2S machine, process, and default filament presets.');
