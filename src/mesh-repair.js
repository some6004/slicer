import * as THREE from 'three';

function readMesh(geometry) {
  const position = geometry?.attributes?.position;
  if (!position || position.count < 3) throw new Error('모델의 정점 데이터가 없습니다.');
  const index = geometry.index?.array;
  const count = index ? geometry.index.count : position.count;
  const triangleCount = Math.floor(count / 3);
  const raw = new Array(triangleCount * 3);
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    minX = Math.min(minX, x); minY = Math.min(minY, y); minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); maxZ = Math.max(maxZ, z);
  }
  const diagonal = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) || 1;
  const tolerance = Math.max(1e-7, diagonal * 1e-7);
  const vertexMap = new Map();
  const vertices = [];
  const vertexId = (x, y, z) => {
    const key = Math.round(x / tolerance) + ',' + Math.round(y / tolerance) + ',' + Math.round(z / tolerance);
    let id = vertexMap.get(key);
    if (id === undefined) {
      id = vertices.length;
      vertexMap.set(key, id);
      vertices.push([x, y, z]);
    }
    return id;
  };
  const faces = [];
  let degenerateFaces = 0, duplicateFaces = 0;
  const faceKeys = new Set();
  const areaEpsilon = Math.max(1e-24, diagonal * diagonal * diagonal * diagonal * 1e-20);
  for (let t = 0; t < triangleCount; t++) {
    const ids = [];
    for (let k = 0; k < 3; k++) {
      const sourceIndex = index ? index[t * 3 + k] : t * 3 + k;
      ids.push(vertexId(position.getX(sourceIndex), position.getY(sourceIndex), position.getZ(sourceIndex)));
    }
    const [a, b, c] = ids;
    if (a === b || b === c || c === a || triangleAreaSquared(vertices[a], vertices[b], vertices[c]) <= areaEpsilon) {
      degenerateFaces++;
      continue;
    }
    const canonical = ids.slice().sort((x, y) => x - y).join(',');
    if (faceKeys.has(canonical)) {
      duplicateFaces++;
      continue;
    }
    faceKeys.add(canonical);
    faces.push(ids);
  }
  raw.length = 0;
  return { vertices, faces, diagonal, degenerateFaces, duplicateFaces };
}

function triangleAreaSquared(a, b, c) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
  const x = aby * acz - abz * acy, y = abz * acx - abx * acz, z = abx * acy - aby * acx;
  return x * x + y * y + z * z;
}

function edgeKey(a, b) {
  return a < b ? a + ':' + b : b + ':' + a;
}

function topologyOf(vertices, faces) {
  const edges = new Map();
  for (let face = 0; face < faces.length; face++) {
    const tri = faces[face];
    for (let k = 0; k < 3; k++) {
      const from = tri[k], to = tri[(k + 1) % 3], key = edgeKey(from, to);
      let uses = edges.get(key);
      if (!uses) { uses = []; edges.set(key, uses); }
      uses.push({ face, from, to, direction: from < to ? 1 : -1 });
    }
  }
  const links = Array.from({ length: faces.length }, () => []);
  let nonManifoldEdges = 0;
  for (const uses of edges.values()) {
    if (uses.length > 2) { nonManifoldEdges++; continue; }
    if (uses.length === 2) {
      const sameDirection = uses[0].direction === uses[1].direction;
      links[uses[0].face].push([uses[1].face, sameDirection]);
      links[uses[1].face].push([uses[0].face, sameDirection]);
    }
  }
  return { edges, links, nonManifoldEdges };
}

function orientFaces(vertices, faces, topology) {
  const parity = new Int8Array(faces.length);
  parity.fill(-1);
  const component = new Int32Array(faces.length);
  component.fill(-1);
  const components = [];
  let conflicts = 0;
  for (let seed = 0; seed < faces.length; seed++) {
    if (parity[seed] !== -1) continue;
    const id = components.length, members = [], queue = [seed];
    parity[seed] = 0; component[seed] = id;
    for (let q = 0; q < queue.length; q++) {
      const current = queue[q];
      members.push(current);
      for (const [other, toggle] of topology.links[current]) {
        const expected = parity[current] ^ (toggle ? 1 : 0);
        if (parity[other] === -1) {
          parity[other] = expected;
          component[other] = id;
          queue.push(other);
        } else if (parity[other] !== expected) conflicts++;
      }
    }
    components.push(members);
  }
  const closed = components.map(() => true);
  for (const uses of topology.edges.values()) {
    if (uses.length === 2) continue;
    for (const use of uses) closed[component[use.face]] = false;
  }
  const globalFlip = new Uint8Array(components.length);
  for (let id = 0; id < components.length; id++) {
    if (!closed[id]) continue;
    let volume = 0;
    for (const faceIndex of components[id]) {
      const tri = faces[faceIndex];
      let [a, b, c] = tri.map(v => vertices[v]);
      if (parity[faceIndex]) [b, c] = [c, b];
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    if (volume < 0) globalFlip[id] = 1;
  }
  const flags = new Uint8Array(faces.length);
  let misorientedFaces = 0;
  for (let i = 0; i < faces.length; i++) {
    flags[i] = parity[i] ^ globalFlip[component[i]];
    if (flags[i]) misorientedFaces++;
  }
  return { flags, conflicts, misorientedFaces };
}

function boundarySummary(topology) {
  const adjacency = new Map();
  const boundaryUses = [];
  for (const uses of topology.edges.values()) {
    if (uses.length !== 1) continue;
    const use = uses[0];
    boundaryUses.push(use);
    if (!adjacency.has(use.from)) adjacency.set(use.from, []);
    if (!adjacency.has(use.to)) adjacency.set(use.to, []);
    adjacency.get(use.from).push(use.to);
    adjacency.get(use.to).push(use.from);
  }
  const visited = new Set();
  let holes = 0, openBoundaries = 0;
  const loops = [];
  for (const start of adjacency.keys()) {
    if (visited.has(start)) continue;
    const stack = [start], group = [];
    visited.add(start);
    while (stack.length) {
      const v = stack.pop(); group.push(v);
      for (const next of adjacency.get(v) || []) {
        if (!visited.has(next)) { visited.add(next); stack.push(next); }
      }
    }
    const closed = group.every(v => (adjacency.get(v) || []).length === 2);
    if (closed) holes++; else openBoundaries++;
    loops.push({ vertices: group, closed });
  }
  return { holes, openBoundaries, loops, boundaryUses };
}

function inspectData(data) {
  const topology = topologyOf(data.vertices, data.faces);
  const orientation = orientFaces(data.vertices, data.faces, topology);
  const boundary = boundarySummary(topology);
  return {
    triangleCount: data.faces.length,
    holeCount: boundary.holes,
    openBoundaryCount: boundary.openBoundaries,
    misorientedFaces: orientation.misorientedFaces,
    nonManifoldEdges: topology.nonManifoldEdges,
    degenerateFaces: data.degenerateFaces,
    duplicateFaces: data.duplicateFaces,
    orientationConflicts: orientation.conflicts
  };
}

export function inspectMeshGeometry(geometry) {
  return inspectData(readMesh(geometry));
}

function polygonArea2(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

function pointInTriangle(p, a, b, c, sign, epsilon) {
  const cross = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
  return cross(a, b, p) * sign >= -epsilon &&
    cross(b, c, p) * sign >= -epsilon &&
    cross(c, a, p) * sign >= -epsilon;
}

function triangulatePolygon(points) {
  if (points.length < 3) return null;
  const bounds = points.reduce((b, p) => ({ minX: Math.min(b.minX, p[0]), minY: Math.min(b.minY, p[1]), maxX: Math.max(b.maxX, p[0]), maxY: Math.max(b.maxY, p[1]) }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
  const scale = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1e-9);
  const epsilon = Math.max(1e-14, scale * scale * 1e-12);
  // Remove duplicate and collinear boundary vertices before ear clipping.
  const clean = [];
  for (const point of points) {
    const previous = clean[clean.length - 1];
    if (!previous || Math.hypot(point[0] - previous[0], point[1] - previous[1]) > scale * 1e-10) clean.push(point);
  }
  if (clean.length > 2 && Math.hypot(clean[0][0] - clean[clean.length - 1][0], clean[0][1] - clean[clean.length - 1][1]) <= scale * 1e-10) clean.pop();
  let changed = true;
  while (changed && clean.length > 3) {
    changed = false;
    for (let i = 0; i < clean.length; i++) {
      const a = clean[(i + clean.length - 1) % clean.length], b = clean[i], c = clean[(i + 1) % clean.length];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
      if (Math.abs(cross) <= epsilon && dot >= 0) { clean.splice(i, 1); changed = true; break; }
    }
  }
  const area = polygonArea2(clean);
  if (clean.length < 3 || Math.abs(area) <= epsilon) return null;
  const sign = area > 0 ? 1 : -1;
  const remaining = clean.map((_, i) => i), triangles = [];
  let guard = clean.length * clean.length;
  while (remaining.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < remaining.length; i++) {
      const ia = remaining[(i + remaining.length - 1) % remaining.length], ib = remaining[i], ic = remaining[(i + 1) % remaining.length];
      const a = clean[ia], b = clean[ib], c = clean[ic];
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cross * sign <= epsilon) continue;
      let contains = false;
      for (const ip of remaining) {
        if (ip === ia || ip === ib || ip === ic) continue;
        if (pointInTriangle(clean[ip], a, b, c, sign, epsilon)) { contains = true; break; }
      }
      if (contains) continue;
      triangles.push([ia, ib, ic]); remaining.splice(i, 1); clipped = true; break;
    }
    if (!clipped) return null;
  }
  if (remaining.length === 3) triangles.push([remaining[0], remaining[1], remaining[2]]);
  // Preserve original loop indices after collinear vertices were removed.
  return triangles.map(face => face.map(index => points.indexOf(clean[index])));
}

function orderedBoundaryLoops(topology) {
  const outgoing = new Map(), incoming = new Map();
  const boundary = [];
  for (const uses of topology.edges.values()) {
    if (uses.length !== 1) continue;
    const use = uses[0];
    if (!outgoing.has(use.from)) outgoing.set(use.from, []);
    if (!incoming.has(use.to)) incoming.set(use.to, []);
    outgoing.get(use.from).push(use.to);
    incoming.get(use.to).push(use.from);
    boundary.push(use);
  }
  const starts = new Set(boundary.map(x => x.from));
  const visited = new Set();
  const loops = [];
  for (const start of starts) {
    if (visited.has(start)) continue;
    if ((outgoing.get(start) || []).length !== 1 || (incoming.get(start) || []).length !== 1) {
      return { loops, invalid: true };
    }
    const loop = [];
    let current = start;
    while (!visited.has(current)) {
      visited.add(current);
      loop.push(current);
      const nexts = outgoing.get(current) || [];
      if (nexts.length !== 1 || (incoming.get(current) || []).length !== 1) return { loops, invalid: true };
      current = nexts[0];
      if (loop.length > boundary.length + 1) return { loops, invalid: true };
    }
    if (current !== start || loop.length < 3) return { loops, invalid: true };
    loops.push(loop);
  }
  return { loops, invalid: false };
}

function fillPlanarLoop(vertices, loop, diagonal) {
  const points3 = loop.map(index => vertices[index]);
  const normal = [0, 0, 0];
  for (let i = 0; i < points3.length; i++) {
    const a = points3[i], b = points3[(i + 1) % points3.length];
    normal[0] += (a[1] - b[1]) * (a[2] + b[2]);
    normal[1] += (a[2] - b[2]) * (a[0] + b[0]);
    normal[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const length = Math.hypot(normal[0], normal[1], normal[2]);
  if (length < 1e-12) return null;
  normal[0] /= length; normal[1] /= length; normal[2] /= length;
  const origin = points3[0];
  const maxDeviation = points3.reduce((m, p) => Math.max(m, Math.abs(
    normal[0] * (p[0] - origin[0]) + normal[1] * (p[1] - origin[1]) + normal[2] * (p[2] - origin[2])
  )), 0);
  if (maxDeviation > Math.max(1e-5, diagonal * 0.0005)) return null;
  const drop = Math.abs(normal[0]) >= Math.abs(normal[1]) && Math.abs(normal[0]) >= Math.abs(normal[2]) ? 0
    : Math.abs(normal[1]) >= Math.abs(normal[2]) ? 1 : 2;
  const points2 = points3.map(p => drop === 0 ? [p[1], p[2]] : drop === 1 ? [p[0], p[2]] : [p[0], p[1]]);
  const triangles = triangulatePolygon(points2);
  if (!triangles) return null;
  // The patch must traverse every rim edge in the direction opposite to the existing surface.
  return triangles.map(([a, b, c]) => [loop[a], loop[c], loop[b]]);
}

function createGeometry(vertices, faces) {
  const positions = new Float32Array(faces.length * 9);
  let offset = 0;
  for (const face of faces) {
    for (const id of face) {
      const p = vertices[id];
      positions[offset++] = p[0]; positions[offset++] = p[1]; positions[offset++] = p[2];
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function repairMeshGeometry(geometry) {
  let data;
  try { data = readMesh(geometry); }
  catch (error) { return { ok: false, reason: error.message || String(error), before: null, after: null, geometry: null }; }
  const before = inspectData(data);
  const topology = topologyOf(data.vertices, data.faces);
  const orientation = orientFaces(data.vertices, data.faces, topology);
  if (orientation.conflicts || topology.nonManifoldEdges) {
    return { ok: false, reason: '비매니폴드 연결 또는 서로 모순되는 면 방향은 자동 복구 범위를 벗어납니다.', before, after: before, geometry: null };
  }
  const faces = data.faces.map((face, i) => orientation.flags[i] ? [face[0], face[2], face[1]] : face.slice());
  const correctedTopology = topologyOf(data.vertices, faces);
  const boundary = orderedBoundaryLoops(correctedTopology);
  if (boundary.invalid) {
    return { ok: false, reason: '열린 경계가 단일 폐곡선이 아니어서 안전하게 구멍을 메울 수 없습니다.', before, after: before, geometry: null };
  }
  let filledHoles = 0;
  for (const loop of boundary.loops) {
    const patch = fillPlanarLoop(data.vertices, loop, data.diagonal);
    if (!patch) {
      return { ok: false, reason: '평면형 구멍이 아니거나 경계가 복잡해 자동 복구할 수 없습니다.', before, after: before, geometry: null };
    }
    faces.push(...patch);
    filledHoles++;
  }
  const output = createGeometry(data.vertices, faces);
  let after;
  try { after = inspectMeshGeometry(output); }
  catch (error) {
    output.dispose();
    return { ok: false, reason: error.message || String(error), before, after: null, geometry: null };
  }
  const ok = after.holeCount === 0 && after.openBoundaryCount === 0 &&
    after.misorientedFaces === 0 && after.nonManifoldEdges === 0 &&
    after.degenerateFaces === 0 && after.duplicateFaces === 0 &&
    after.orientationConflicts === 0;
  if (!ok) {
    output.dispose();
    return { ok: false, reason: '자동 복구 후에도 메시 오류가 남아 있습니다.', before, after, geometry: null };
  }
  return { ok: true, reason: '', before, after, geometry: output, filledHoles };
}
