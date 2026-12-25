import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const API = 'https://api.github.com/repos/OrcaSlicer/OrcaSlicer/contents/resources/profiles';
const RAW = 'https://raw.githubusercontent.com/OrcaSlicer/OrcaSlicer/main/resources/profiles/';
const CDN_INDEX = 'https://data.jsdelivr.com/v1/package/gh/OrcaSlicer/OrcaSlicer@main/flat';
const headers = { 'user-agent': 'danchulab-orca-profile-builder/1.0' };
const cache = new Map();

async function json(url) {
  if (cache.has(url)) return cache.get(url);
  const task = (async () => {
    let lastError;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const response = await fetch(url, { headers, signal: AbortSignal.timeout(45000) });
        if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
        return await response.json();
      } catch (error) {
        lastError = error;
        await new Promise(resolve => setTimeout(resolve, 300 * (attempt + 1)));
      }
    }
    throw lastError;
  })();
  cache.set(url, task);
  return task;
}
const rawProfile = (brand, subPath) => RAW + encodeURIComponent(brand.replace(/\.json$/i, '')) + '/' + subPath.split('/').map(encodeURIComponent).join('/');
const first = value => Array.isArray(value) ? value[0] : value;
const isMachineSetting = key => key.startsWith('machine_') || ['printer_model','printer_settings_id','nozzle_diameter','printable_height','gcode_flavor','default_print_profile'].includes(key);
const processSetting = key => /^(outer_wall_|inner_wall_|sparse_infill_|internal_solid_infill_|initial_layer_|top_surface_|bridge_|support_|travel_|machine_)/.test(key) || ['layer_height','wall_loops','top_shell_layers','bottom_shell_layers','enable_overhang_speed','overhang_1_4_speed','overhang_2_4_speed','overhang_3_4_speed','overhang_4_4_speed','small_perimeter_speed','vertical_shell_speed','default_acceleration','gap_infill_speed','ironing_speed'].includes(key);

function bedSize(area) {
  const points = [];
  const add = (x,y) => points.push([Number(x),Number(y)]);
  const parse = value => {
    if (Array.isArray(value) && value.length >= 2 && typeof value[0] !== 'string') add(value[0], value[1]);
    else if (typeof value === 'string') {
      const match = value.match(/^(-?\d+(?:\.\d+)?)x(-?\d+(?:\.\d+)?)$/);
      if (match) add(match[1], match[2]);
    }
  };
  if (Array.isArray(area)) area.forEach(parse);
  else if (typeof area === 'string') area.split(',').forEach(parse);
  if (!points.length) return null;
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return { x: Math.round((Math.max(...xs)-Math.min(...xs))*100)/100, y: Math.round((Math.max(...ys)-Math.min(...ys))*100)/100 };
}

async function resolveInherited(brand, profile, index, filter) {
  const merged = {}, seen = new Set();
  let current = profile;
  while (current && !seen.has(current.name)) {
    seen.add(current.name);
    for (const [key,value] of Object.entries(current)) if (!(key in merged)) merged[key] = value;
    const parent = index.get(current.inherits);
    current = parent?.sub_path ? await json(rawProfile(brand, parent.sub_path)) : null;
  }
  const result = {};
  for (const [key,value] of Object.entries(merged)) {
    if (!filter(key)) continue;
    let normalized = first(value);
    if (typeof normalized === 'string' && normalized.includes(',') && key.startsWith('machine_')) normalized = normalized.split(',')[0];
    if (normalized !== undefined && normalized !== null) result[key] = String(normalized);
  }
  return { merged, settings: result };
}

// Reuse the already-built official catalog published with the production app.
try {
  const pageResponse = await fetch('https://3d.danchu.me/experience/', { signal: AbortSignal.timeout(30000) });
  if (!pageResponse.ok) throw new Error(`production page HTTP ${pageResponse.status}`);
  const pageHtml = await pageResponse.text();
  const assetPath = pageHtml.match(/(?:href|src)="([^"]*orca-machine-profiles-[^"]+\\.js)"/)?.[1];
  if (!assetPath) throw new Error('published Orca profile asset was not found');
  const assetUrl = new URL(assetPath, 'https://3d.danchu.me').toString();
  const assetResponse = await fetch(assetUrl, { signal: AbortSignal.timeout(45000) });
  if (!assetResponse.ok) throw new Error(`profile asset HTTP ${assetResponse.status}`);
  const asset = await assetResponse.text();
  const startToken = 'JSON.parse(`';
  const start = asset.indexOf(startToken);
  const end = start >= 0 ? asset.indexOf('`)', start + startToken.length) : -1;
  if (start < 0 || end < 0) throw new Error('embedded Orca profile JSON was not found');
  const officialProfiles = JSON.parse(asset.slice(start + startToken.length, end));
  if (!Array.isArray(officialProfiles) || officialProfiles.length < 400) throw new Error('published Orca catalog is incomplete');
  const output = fileURLToPath(new URL('../src/orca-machine-profiles.json', import.meta.url));
  await mkdir(new URL('../src/', import.meta.url), { recursive: true });
  await writeFile(output, JSON.stringify({
    source: 'OrcaSlicer official profiles (published catalog)',
    sourceUrl: assetUrl,
    count: officialProfiles.length,
    profiles: officialProfiles,
  }));
  console.log(`[orca-profiles] Reused ${officialProfiles.length} official printers from the published catalog.`);
  process.exit(0);
} catch (error) {
  console.warn(`[orca-profiles] Published catalog unavailable (${error.message}); trying source indexes.`);
}

let brandFiles;
try {
  const listing = await json(API);
  brandFiles = listing.filter(item => item.type === 'file' && item.name.endsWith('.json') && item.name !== 'blacklist.json').map(item => item.name);
} catch (error) {
  console.warn(`[orca-profiles] GitHub directory API unavailable (${error.message}); using jsDelivr package index.`);
  const packageIndex = await json(CDN_INDEX);
  const prefix = '/resources/profiles/';
  brandFiles = (packageIndex.files || [])
    .filter(item => item.name.startsWith(prefix))
    .map(item => item.name.slice(prefix.length))
    .filter(name => name && !name.includes('/') && name.endsWith('.json') && name !== 'blacklist.json');
}
if (brandFiles.length < 60) throw new Error(`[orca-profiles] Profile index list incomplete: ${brandFiles.length} brand files.`);
console.log(`[orca-profiles] Loading ${brandFiles.length} official brand profile indexes...`);
const profiles = [];
let cursor = 0;
const worker = async () => {
  while (cursor < brandFiles.length) {
    const brand = brandFiles[cursor++];
    const data = await json(RAW + encodeURIComponent(brand));
    if (!data || !Array.isArray(data.machine_list)) continue;
    const machineIndex = new Map(data.machine_list.map(item => [item.name,item]));
    const processIndex = new Map((data.process_list || []).map(item => [item.name,item]));
    const candidates = data.machine_list.filter(item => /0\.4\s*nozzle/i.test(item.name || '') && !/template/i.test(item.name || '') && item.sub_path);
    for (const machineMeta of candidates) {
      try {
        const machineFile = await json(rawProfile(brand,machineMeta.sub_path));
        const machineResolved = await resolveInherited(brand,machineFile,machineIndex,isMachineSetting);
        const merged = machineResolved.merged;
        const bed = bedSize(merged.printable_area || merged.bed_shape);
        const height = Number(String(merged.printable_height || merged.max_print_height || '').split(';')[0]);
        if (!bed?.x || !bed?.y || !Number.isFinite(height) || height <= 0) continue;
        let processSettings = {};
        const processMeta = processIndex.get(merged.default_print_profile);
        if (processMeta?.sub_path) {
          const processFile = await json(rawProfile(brand,processMeta.sub_path));
          const resolved = await resolveInherited(brand,processFile,processIndex,processSetting);
          processSettings = resolved.settings;
        }
        const nozzle = Number(String(first(merged.nozzle_diameter || machineFile.nozzle_diameter || '0.4')).split(';')[0]) || 0.4;
        const name = machineFile.printer_model || machineFile.name || machineMeta.name;
        const settings = machineResolved.settings;
        settings.printer_model = String(name);
        settings.nozzle_diameter = String(nozzle);
        profiles.push({
          name: String(name),
          profileName: machineMeta.name,
          brand: brand.replace(/\.json$/i,''),
          x: bed.x, y: bed.y, z: height, nozzle,
          settings, processSettings,
        });
      } catch (error) {
        console.warn(`[orca-profiles] Skipped ${machineMeta.name}: ${error.message}`);
      }
    }
  }
};
await Promise.all(Array.from({ length: 16 }, worker));
profiles.sort((a,b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name) || a.nozzle-b.nozzle);
const unique = [...new Map(profiles.map(profile => [profile.profileName,profile])).values()];
if (unique.length < 400) throw new Error(`[orca-profiles] Incomplete printer catalog: only ${unique.length} profiles resolved`);
const output = fileURLToPath(new URL('../src/orca-machine-profiles.json', import.meta.url));
await mkdir(new URL('../src/', import.meta.url), { recursive: true });
await writeFile(output, JSON.stringify({
  source: 'OrcaSlicer official system profiles',
  sourceUrl: 'https://github.com/OrcaSlicer/OrcaSlicer/tree/main/resources/profiles',
  count: unique.length,
  profiles: unique,
}));
console.log(`[orca-profiles] Generated ${unique.length} printers across ${new Set(unique.map(p=>p.brand)).size} brands.`);
