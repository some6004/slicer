import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OrcaSlicerEngine } from './orca-engine.js';

const stage = document.querySelector('#stage');
const fileInput = document.querySelector('#file');
const fileMeta = document.querySelector('#fileMeta');
const modelInfo = document.querySelector('#modelInfo');
const engineStatus = document.querySelector('#engineStatus');
const quoteButton = document.querySelector('#quoteButton');
const quoteStatus = document.querySelector('#quoteStatus');
const quoteItems = document.querySelector('#quoteItems');
const grandTotal = document.querySelector('#grandTotal');
const quoteCount = document.querySelector('#quoteCount');
const multiNotice = document.querySelector('#multiNotice');
const emptyDrop = stage.querySelector('.empty');

let renderer, scene, camera, activeMesh, animationFrame;
let session = null;
let engineReady = false;
let busy = false;
let parts = [];
let activePartId = null;
let nextPartId = 1;
let sourceFileCount = 0;
let quoteOptionsKey = '';

const rateFields = ['ratePLA','ratePLACF','ratePETG','rateABS','machineRate','setupFee','supportFee','minimumFee'];
const rateStorageKey = 'slicer.quote.rates.v1';

function setEngineState(label, state = 'loading') {
  engineStatus.querySelector('b').textContent = label;
  engineStatus.dataset.state = state;
}

function setStatus(message, kind = '') {
  quoteStatus.textContent = message;
  quoteStatus.className = 'quote-status' + (kind ? ' ' + kind : '');
}

function formatMoney(value) {
  return Math.round(value || 0).toLocaleString('ko-KR') + '원';
}

function formatNumber(value, digits = 1) {
  return Number(value || 0).toLocaleString('ko-KR', { maximumFractionDigits: digits });
}

function initViewer() {
  const width = stage.clientWidth || 800;
  const height = stage.clientHeight || 480;
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#111827');
  camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100000);
  camera.position.set(180, 150, 190);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stage.insertBefore(renderer.domElement, stage.firstChild);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x46516a, 2.1));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(120, 160, 130);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xb8c7ff, 0.8);
  fillLight.position.set(-100, 80, -80);
  scene.add(fillLight);
  const grid = new THREE.GridHelper(240, 24, 0x52617a, 0x29364d);
  scene.add(grid);

  let dragging = false;
  let last = { x: 0, y: 0 };
  renderer.domElement.addEventListener('pointerdown', event => {
    if (!activeMesh) return;
    dragging = true;
    last = { x: event.clientX, y: event.clientY };
    renderer.domElement.setPointerCapture(event.pointerId);
  });
  renderer.domElement.addEventListener('pointerup', () => { dragging = false; });
  renderer.domElement.addEventListener('pointercancel', () => { dragging = false; });
  renderer.domElement.addEventListener('pointermove', event => {
    if (!dragging || !activeMesh) return;
    activeMesh.rotation.z += (event.clientX - last.x) * 0.008;
    activeMesh.rotation.x += (event.clientY - last.y) * 0.008;
    last = { x: event.clientX, y: event.clientY };
  });

  stage.addEventListener('wheel', event => {
    event.preventDefault();
    if (!activeMesh) return;
    const factor = event.deltaY > 0 ? 1.08 : 0.92;
    camera.position.multiplyScalar(factor);
  }, { passive: false });

  const resize = new ResizeObserver(() => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });
  resize.observe(stage);

  const animate = () => {
    animationFrame = requestAnimationFrame(animate);
    renderer.render(scene, camera);
  };
  animate();
}
initViewer();

function geometryBounds(geometry) {
  geometry.computeBoundingBox();
  const size = new THREE.Vector3();
  geometry.boundingBox.getSize(size);
  return { box: geometry.boundingBox.clone(), size };
}

function normalizeOnBed(geometry) {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const centerX = (box.min.x + box.max.x) / 2;
  const centerY = (box.min.y + box.max.y) / 2;
  geometry.translate(-centerX, -centerY, -box.min.z);
  geometry.computeBoundingBox();
  geometry.computeVertexNormals();
  return geometry;
}

function autoOrientGeometry(sourceGeometry) {
  const geometry = sourceGeometry.clone();
  const positions = geometry.attributes.position;
  const planeGroups = new Map();
  let largestFace = { area: 0, normal: new THREE.Vector3(0, 0, -1) };

  for (let i = 0; i < positions.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(positions, i);
    const b = new THREE.Vector3().fromBufferAttribute(positions, i + 1);
    const c = new THREE.Vector3().fromBufferAttribute(positions, i + 2);
    const ab = new THREE.Vector3().subVectors(b, a);
    const ac = new THREE.Vector3().subVectors(c, a);
    const cross = new THREE.Vector3().crossVectors(ab, ac);
    const twiceArea = cross.length();
    if (twiceArea < 1e-10) continue;
    const normal = cross.multiplyScalar(1 / twiceArea);
    const area = twiceArea / 2;
    if (area > largestFace.area) largestFace = { area, normal: normal.clone() };

    // Merge coplanar triangles into candidate build faces.
    const nx = Math.round(normal.x * 40);
    const ny = Math.round(normal.y * 40);
    const nz = Math.round(normal.z * 40);
    const plane = Math.round(normal.dot(a) * 5);
    const key = nx + ':' + ny + ':' + nz + ':' + plane;
    let group = planeGroups.get(key);
    if (!group) {
      group = { area: 0, normal: new THREE.Vector3(), count: 0 };
      planeGroups.set(key, group);
    }
    group.area += area;
    group.normal.addScaledVector(normal, area);
    group.count += 1;
  }

  let best = null;
  for (const group of planeGroups.values()) {
    if (!best || group.area > best.area) best = group;
  }
  const baseNormal = best && best.normal.lengthSq() > 1e-10
    ? best.normal.normalize()
    : largestFace.normal.normalize();

  // Put the outward-facing normal of the largest flat face downward onto the bed.
  const rotation = new THREE.Quaternion().setFromUnitVectors(baseNormal, new THREE.Vector3(0, 0, -1));
  geometry.applyQuaternion(rotation);
  normalizeOnBed(geometry);
  return geometry;
}

function splitConnectedComponents(sourceGeometry) {
  const positions = sourceGeometry.attributes.position;
  const triangleCount = Math.floor(positions.count / 3);
  if (triangleCount <= 0) throw new Error('STL 파일에 삼각형 데이터가 없습니다.');

  const parent = new Int32Array(triangleCount);
  const rank = new Uint8Array(triangleCount);
  for (let i = 0; i < triangleCount; i++) parent[i] = i;

  const find = value => {
    let root = value;
    while (parent[root] !== root) root = parent[root];
    while (parent[value] !== value) {
      const next = parent[value];
      parent[value] = root;
      value = next;
    }
    return root;
  };
  const union = (a, b) => {
    let ra = find(a), rb = find(b);
    if (ra === rb) return;
    if (rank[ra] < rank[rb]) [ra, rb] = [rb, ra];
    parent[rb] = ra;
    if (rank[ra] === rank[rb]) rank[ra]++;
  };

  const ownerByVertex = new Map();
  const keyForVertex = index => {
    const x = Math.round(positions.getX(index) * 10000);
    const y = Math.round(positions.getY(index) * 10000);
    const z = Math.round(positions.getZ(index) * 10000);
    return x + ',' + y + ',' + z;
  };

  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const firstVertex = triangle * 3;
    for (let j = 0; j < 3; j++) {
      const key = keyForVertex(firstVertex + j);
      const owner = ownerByVertex.get(key);
      if (owner === undefined) ownerByVertex.set(key, triangle);
      else union(triangle, owner);
    }
  }

  const groups = new Map();
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const root = find(triangle);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(triangle);
  }

  const components = [];
  for (const triangleIds of groups.values()) {
    const data = new Float32Array(triangleIds.length * 9);
    let target = 0;
    for (const triangle of triangleIds) {
      const start = triangle * 3;
      for (let j = 0; j < 3; j++) {
        data[target++] = positions.getX(start + j);
        data[target++] = positions.getY(start + j);
        data[target++] = positions.getZ(start + j);
      }
    }
    const component = new THREE.BufferGeometry();
    component.setAttribute('position', new THREE.BufferAttribute(data, 3));
    component.computeVertexNormals();
    component.computeBoundingBox();
    components.push(component);
  }
  components.sort((a, b) => {
    const va = Math.abs(calculateVolume(a));
    const vb = Math.abs(calculateVolume(b));
    return vb - va;
  });
  return components;
}

function calculateSurfaceArea(geometry) {
  const p = geometry.attributes.position;
  let area = 0;
  for (let i = 0; i < p.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(p, i);
    const b = new THREE.Vector3().fromBufferAttribute(p, i + 1);
    const c = new THREE.Vector3().fromBufferAttribute(p, i + 2);
    area += new THREE.Vector3().crossVectors(b.sub(a), c.sub(a)).length() / 2;
  }
  return area;
}

function calculateVolume(geometry) {
  const p = geometry.attributes.position;
  let signedVolume = 0;
  for (let i = 0; i < p.count; i += 3) {
    const ax = p.getX(i), ay = p.getY(i), az = p.getZ(i);
    const bx = p.getX(i + 1), by = p.getY(i + 1), bz = p.getZ(i + 1);
    const cx = p.getX(i + 2), cy = p.getY(i + 2), cz = p.getZ(i + 2);
    signedVolume += (
      ax * (by * cz - bz * cy) +
      ay * (bz * cx - bx * cz) +
      az * (bx * cy - by * cx)
    ) / 6;
  }
  return Math.abs(signedVolume);
}

function makeThumbnail(geometry) {
  const width = 124, height = 90;
  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.fillStyle = '#0c1423';
  ctx.fillRect(0, 0, width, height);

  const p = geometry.attributes.position;
  const { box } = geometryBounds(geometry);
  const center = new THREE.Vector3();
  box.getCenter(center);
  const size = new THREE.Vector3();
  box.getSize(size);
  const maxSize = Math.max(size.x, size.y, size.z, 1);
  const scale = 66 / maxSize;
  const project = v => ({
    x: width / 2 + ((v.x - center.x) - (v.y - center.y)) * 0.7071 * scale,
    y: height / 2 + ((v.x - center.x) + (v.y - center.y)) * 0.27 * scale - (v.z - center.z) * 0.82 * scale,
    depth: (v.x + v.y + v.z)
  });

  const triCount = Math.floor(p.count / 3);
  const stride = Math.max(1, Math.ceil(triCount / 1300));
  const faces = [];
  for (let tri = 0; tri < triCount; tri += stride) {
    const i = tri * 3;
    const a = new THREE.Vector3().fromBufferAttribute(p, i);
    const b = new THREE.Vector3().fromBufferAttribute(p, i + 1);
    const c = new THREE.Vector3().fromBufferAttribute(p, i + 2);
    const pa = project(a), pb = project(b), pc = project(c);
    const avgDepth = (pa.depth + pb.depth + pc.depth) / 3;
    const normal = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
    const light = Math.max(0, normal.dot(new THREE.Vector3(0.35, -0.45, 0.82)));
    faces.push({ points: [pa, pb, pc], depth: avgDepth, light });
  }
  faces.sort((a, b) => a.depth - b.depth);
  for (const face of faces) {
    const shade = Math.round(42 + face.light * 34);
    ctx.beginPath();
    ctx.moveTo(face.points[0].x, face.points[0].y);
    ctx.lineTo(face.points[1].x, face.points[1].y);
    ctx.lineTo(face.points[2].x, face.points[2].y);
    ctx.closePath();
    ctx.fillStyle = `rgb(${shade+24},${shade+31},${shade+63})`;
    ctx.fill();
    ctx.strokeStyle = '#aab8ff55';
    ctx.lineWidth = 0.35;
    ctx.stroke();
  }
  return canvas.toDataURL('image/png');
}

function toBinarySTL(geometry) {
  const p = geometry.attributes.position;
  const triangleCount = Math.floor(p.count / 3);
  const buffer = new ArrayBuffer(84 + triangleCount * 50);
  const view = new DataView(buffer);
  const header = new TextEncoder().encode('SLICER QUOTE - AUTO ORIENTED STL');
  new Uint8Array(buffer, 0, header.length).set(header);
  view.setUint32(80, triangleCount, true);
  let offset = 84;

  for (let i = 0; i < p.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(p, i);
    const b = new THREE.Vector3().fromBufferAttribute(p, i + 1);
    const c = new THREE.Vector3().fromBufferAttribute(p, i + 2);
    const normal = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
    for (const value of [normal.x, normal.y, normal.z, a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z]) {
      view.setFloat32(offset, value, true);
      offset += 4;
    }
    view.setUint16(offset, 0, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}

function fitCamera(geometry) {
  const { box, size } = geometryBounds(geometry);
  const maxSize = Math.max(size.x, size.y, size.z, 1);
  const target = new THREE.Vector3(0, 0, size.z / 2);
  camera.position.set(maxSize * 1.65, maxSize * 1.35, maxSize * 1.8);
  camera.lookAt(target);
  camera.near = Math.max(0.01, maxSize / 1000);
  camera.far = maxSize * 100;
  camera.updateProjectionMatrix();
}

function getSelectedPart() {
  return parts.find(part => part.id === activePartId) || null;
}

function renderActivePart() {
  const part = getSelectedPart();
  if (activeMesh) {
    scene.remove(activeMesh);
    activeMesh.material.dispose();
    activeMesh = null;
  }

  if (!part) {
    modelInfo.textContent = '모델 없음';
    emptyDrop.hidden = false;
    document.querySelectorAll('.orientation-tools button').forEach(button => button.disabled = true);
    return;
  }

  emptyDrop.hidden = true;
  const selectedColor = document.querySelector('#color').selectedOptions[0]?.dataset.hex || '#8b9cf6';
  activeMesh = new THREE.Mesh(
    part.geometry,
    new THREE.MeshStandardMaterial({ color: selectedColor, metalness: 0.08, roughness: 0.62 })
  );
  scene.add(activeMesh);
  activeMesh.rotation.set(0, 0, 0);
  fitCamera(part.geometry);

  const { size } = geometryBounds(part.geometry);
  modelInfo.textContent = `${part.name} · ${formatNumber(size.x)} × ${formatNumber(size.y)} × ${formatNumber(size.z)} mm · ${Math.floor(part.geometry.attributes.position.count / 3).toLocaleString()} faces`;
  document.querySelectorAll('.orientation-tools button').forEach(button => button.disabled = false);
  document.querySelector('#autoOrient').classList.toggle('active', part.orientationMode === 'auto');
  document.querySelectorAll('.rotate-button').forEach(button => button.classList.toggle('active', part.orientationMode === 'manual'));
}

function readOptions() {
  const qty = Math.max(1, Math.min(999, Number(document.querySelector('#quantity').value) || 1));
  return {
    method: document.querySelector('#method').value,
    material: document.querySelector('#material').value,
    color: document.querySelector('#color').value,
    density: Number(document.querySelector('#density').value),
    layer: Number(document.querySelector('#layer').value),
    support: document.querySelector('#support').value,
    supportHandling: document.querySelector('#supportHandling').value,
    quantity: qty,
  };
}

function getRates() {
  return {
    PLA: numberFrom('#ratePLA', 40),
    'PLA-CF': numberFrom('#ratePLACF', 80),
    PETG: numberFrom('#ratePETG', 45),
    ABS: numberFrom('#rateABS', 45),
    machineRate: numberFrom('#machineRate', 3000),
    setupFee: numberFrom('#setupFee', 1000),
    supportFee: numberFrom('#supportFee', 500),
    minimumFee: numberFrom('#minimumFee', 3000),
  };
}

function numberFrom(selector, fallback) {
  const value = Number(document.querySelector(selector).value);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function optionFingerprint(options, rates) {
  return JSON.stringify({ options, rates, activeIds: parts.map(part => part.id) });
}

function saveRates() {
  try {
    const values = {};
    for (const id of rateFields) values[id] = document.getElementById(id).value;
    localStorage.setItem(rateStorageKey, JSON.stringify(values));
  } catch (error) {
    console.warn('단가 설정을 저장하지 못했습니다.', error);
  }
}

function restoreRates() {
  try {
    const values = JSON.parse(localStorage.getItem(rateStorageKey) || '{}');
    for (const id of rateFields) {
      if (values[id] !== undefined) document.getElementById(id).value = values[id];
    }
  } catch (error) {
    console.warn('저장된 단가 설정을 읽지 못했습니다.', error);
  }
}
restoreRates();

function invalidateQuotes() {
  quoteOptionsKey = '';
  for (const part of parts) part.quote = null;
  renderQuoteList();
}

function updateQuoteButton() {
  quoteButton.disabled = busy || !engineReady || parts.length === 0;
  quoteButton.textContent = busy ? '견적 산출 중…' : '견적 확인';
}

function createQuoteItem(part) {
  const { size } = geometryBounds(part.geometry);
  const options = readOptions();
  const quote = part.quote;
  const item = document.createElement('div');
  item.className = 'quote-item' + (part.id === activePartId ? ' selected' : '');
  item.dataset.id = String(part.id);

  const thumbnail = document.createElement('img');
  thumbnail.className = 'thumb';
  thumbnail.src = part.thumbnail;
  thumbnail.alt = part.name + ' 모델 썸네일';

  const title = document.createElement('div');
  title.className = 'item-title';
  const titleText = document.createElement('b');
  titleText.textContent = part.name;
  const detail = document.createElement('small');
  detail.textContent = `${formatNumber(size.x)} × ${formatNumber(size.y)} × ${formatNumber(size.z)} mm · 면적 ${formatNumber(part.surfaceArea, 0)} mm² · 체적 ${formatNumber(part.volume, 0)} mm³`;
  title.append(titleText, detail);

  const chips = document.createElement('div');
  chips.className = 'item-options';
  const values = [
    options.method, options.material, options.color,
    options.density + '%', options.layer.toFixed(2) + 'mm',
    options.support === 'none' ? '서포트 없음' : options.support === 'everywhere' ? '전체 서포트' : '자동 서포트',
    options.supportHandling === 'remove' ? '서포트 제거' : '미제거',
    '수량 ' + options.quantity
  ];
  for (const value of values) {
    const chip = document.createElement('span');
    chip.className = 'option-chip';
    chip.textContent = value;
    chips.append(chip);
  }

  const price = document.createElement('div');
  price.className = 'item-price';
  const priceStrong = document.createElement('b');
  priceStrong.textContent = quote ? formatMoney(quote.total) : '산출 전';
  const priceSmall = document.createElement('small');
  priceSmall.textContent = quote ? `개당 ${formatMoney(quote.unitPrice)} · ${formatNumber(quote.grams, 2)}g · ${quote.timeText}` : '견적 확인 필요';
  price.append(priceStrong, priceSmall);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'remove-part';
  remove.textContent = '×';
  remove.title = '이 모델 견적에서 제외';
  remove.setAttribute('aria-label', part.name + ' 삭제');
  remove.addEventListener('click', event => {
    event.stopPropagation();
    removePart(part.id);
  });

  item.append(thumbnail, title, chips, price, remove);
  item.addEventListener('click', () => {
    activePartId = part.id;
    renderActivePart();
    renderQuoteList();
  });
  return item;
}

function renderQuoteList() {
  quoteItems.replaceChildren();
  const options = readOptions();
  quoteCount.textContent = parts.length ? `모델 ${parts.length}개 · 수량 ${options.quantity}개/모델` : '견적 확인 전';

  if (!parts.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-quote';
    empty.innerHTML = '<span class="empty-icon">₩</span><b>견적 내역이 여기에 표시됩니다.</b><small>STL 업로드 후 출력 옵션을 선택하고 ‘견적 확인’을 눌러주세요.</small>';
    quoteItems.append(empty);
    grandTotal.textContent = '- 원';
    multiNotice.hidden = true;
    quoteButton.disabled = true;
    return;
  }

  for (const part of parts) quoteItems.append(createQuoteItem(part));
  const filesWithMultiple = new Set(parts.filter(part => part.filePartCount > 1).map(part => part.fileId));
  multiNotice.hidden = filesWithMultiple.size === 0;
  const allQuoted = parts.every(part => part.quote);
  const total = allQuoted ? parts.reduce((sum, part) => sum + part.quote.total, 0) : 0;
  grandTotal.textContent = allQuoted ? formatMoney(total) : '산출 전';
  document.querySelector('#quoteFootNote').textContent = allQuoted
    ? '실제 슬라이싱 사용량과 출력시간을 기준으로 계산한 예상 금액입니다.'
    : '모델별 썸네일을 선택해 미리보기하고, 필요 없는 모델은 ×로 제외할 수 있습니다.';
  updateQuoteButton();
}

function removePart(id) {
  const index = parts.findIndex(part => part.id === id);
  if (index < 0) return;
  const [removed] = parts.splice(index, 1);
  removed.geometry.dispose();
  removed.originalGeometry.dispose();
  if (activePartId === id) activePartId = parts[0]?.id ?? null;
  renderActivePart();
  invalidateQuotes();
  updateFileMeta();
}

function updateFileMeta() {
  const files = new Set(parts.map(part => part.fileName));
  fileMeta.textContent = files.size
    ? `${files.size}개 STL 파일 · 모델 ${parts.length}개`
    : 'STL 파일을 드래그하거나 선택하세요';
}

function setPartOrientation(part, mode, axis = null, angle = 0) {
  if (mode === 'auto') {
    part.geometry.dispose();
    part.geometry = autoOrientGeometry(part.originalGeometry);
    part.orientationMode = 'auto';
  } else {
    const geometry = part.geometry.clone();
    const radians = THREE.MathUtils.degToRad(angle);
    const axisVector = axis === 'x' ? new THREE.Vector3(1, 0, 0)
      : axis === 'y' ? new THREE.Vector3(0, 1, 0)
      : new THREE.Vector3(0, 0, 1);
    geometry.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(axisVector, radians));
    normalizeOnBed(geometry);
    part.geometry.dispose();
    part.geometry = geometry;
    part.orientationMode = 'manual';
  }
  part.thumbnail = makeThumbnail(part.geometry);
  part.volume = calculateVolume(part.geometry);
  part.surfaceArea = calculateSurfaceArea(part.geometry);
  part.quote = null;
  if (part.id === activePartId) renderActivePart();
  invalidateQuotes();
}

document.querySelector('#autoOrient').addEventListener('click', () => {
  const part = getSelectedPart();
  if (part) setPartOrientation(part, 'auto');
});

document.querySelectorAll('.rotate-button').forEach(button => {
  button.addEventListener('click', () => {
    const part = getSelectedPart();
    if (!part) return;
    setPartOrientation(part, 'manual', button.dataset.axis, Number(button.dataset.angle));
  });
});

async function addFiles(fileList) {
  const files = Array.from(fileList || []).filter(file => file.name.toLowerCase().endsWith('.stl'));
  if (!files.length) {
    setStatus('STL 파일만 업로드할 수 있습니다.', 'error');
    return;
  }

  setStatus(`STL ${files.length}개 파일을 분석 중입니다…`);
  for (const file of files) {
    try {
      const buffer = await file.arrayBuffer();
      const parsed = new STLLoader().parse(buffer);
      if (!parsed.attributes.position || parsed.attributes.position.count < 3) {
        parsed.dispose();
        throw new Error('유효한 삼각형 데이터가 없습니다.');
      }
      const geometries = splitConnectedComponents(parsed);
      parsed.dispose();

      const fileId = 'file-' + (sourceFileCount++);
      const fileName = file.name;
      const filePartCount = geometries.length;

      geometries.forEach((sourceGeometry, index) => {
        const autoGeometry = autoOrientGeometry(sourceGeometry);
        const name = filePartCount > 1
          ? `${fileName.replace(/\.stl$/i, '')} · 모델 ${String(index + 1).padStart(2, '0')}`
          : fileName;
        const part = {
          id: nextPartId++,
          fileId,
          fileName,
          filePartCount,
          name,
          originalGeometry: sourceGeometry,
          geometry: autoGeometry,
          orientationMode: 'auto',
          thumbnail: makeThumbnail(autoGeometry),
          volume: calculateVolume(autoGeometry),
          surfaceArea: calculateSurfaceArea(autoGeometry),
          quote: null,
        };
        parts.push(part);
        if (!activePartId) activePartId = part.id;
      });
    } catch (error) {
      console.error('STL 처리 오류:', file.name, error);
      setStatus(`${file.name}: ${error.message || String(error)}`, 'error');
    }
  }

  if (parts.length) {
    renderActivePart();
    updateFileMeta();
    invalidateQuotes();
    setStatus(`모델 ${parts.length}개를 불러왔습니다. 출력 옵션을 선택하고 견적을 확인하세요.`, 'success');
  }
  fileInput.value = '';
}

fileInput.addEventListener('change', event => addFiles(event.target.files));

for (const eventName of ['dragenter','dragover']) {
  stage.addEventListener(eventName, event => {
    event.preventDefault();
    event.stopPropagation();
    stage.classList.add('drag-active');
  });
}
for (const eventName of ['dragleave','dragend']) {
  stage.addEventListener(eventName, event => {
    event.preventDefault();
    stage.classList.remove('drag-active');
  });
}
stage.addEventListener('drop', event => {
  event.preventDefault();
  event.stopPropagation();
  stage.classList.remove('drag-active');
  addFiles(event.dataTransfer?.files);
});
document.addEventListener('dragover', event => {
  if (event.dataTransfer?.types?.includes('Files')) event.preventDefault();
});
document.addEventListener('drop', event => {
  if (event.dataTransfer?.types?.includes('Files') && !stage.contains(event.target)) event.preventDefault();
});

document.querySelector('#qtyMinus').addEventListener('click', () => {
  const input = document.querySelector('#quantity');
  input.value = String(Math.max(1, Number(input.value || 1) - 1));
  invalidateQuotes();
});
document.querySelector('#qtyPlus').addEventListener('click', () => {
  const input = document.querySelector('#quantity');
  input.value = String(Math.min(999, Number(input.value || 1) + 1));
  invalidateQuotes();
});
document.querySelector('#quantity').addEventListener('change', event => {
  event.target.value = String(Math.max(1, Math.min(999, Number(event.target.value) || 1)));
  invalidateQuotes();
});

for (const selector of ['#method','#material','#color','#density','#layer','#support','#supportHandling']) {
  document.querySelector(selector).addEventListener('change', () => {
    if (activeMesh && selector === '#color') {
      activeMesh.material.color.set(document.querySelector('#color').selectedOptions[0].dataset.hex);
    }
    invalidateQuotes();
  });
}
for (const id of rateFields) {
  document.getElementById(id).addEventListener('change', () => {
    saveRates();
    invalidateQuotes();
  });
}

function parseDurationSeconds(value) {
  if (!value) return null;
  const input = value.toLowerCase();
  const h = input.match(/(\d+(?:\.\d+)?)\s*h(?:ours?)?/);
  const m = input.match(/(\d+(?:\.\d+)?)\s*m(?:in(?:utes?)?)?/);
  const s = input.match(/(\d+(?:\.\d+)?)\s*s(?:ec(?:onds?)?)?/);
  if (h || m || s) {
    return Number(h?.[1] || 0) * 3600 + Number(m?.[1] || 0) * 60 + Number(s?.[1] || 0);
  }
  const numeric = Number(input.replace(/[^\d.]/g, ''));
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
}

function extractSliceMetrics(gcodeBytes) {
  const gcode = new TextDecoder().decode(gcodeBytes);
  const weightMatch = gcode.match(/filament used\s*\[g\]\s*=\s*([\d.]+)/i)
    || gcode.match(/total filament used\s*\[g\]\s*=\s*([\d.]+)/i);
  const timeMatch = gcode.match(/estimated printing time \(normal mode\)\s*=\s*([^\r\n]+)/i)
    || gcode.match(/estimated printing time\s*=\s*([^\r\n]+)/i);
  const grams = weightMatch ? Number(weightMatch[1]) : null;
  const timeText = timeMatch ? timeMatch[1].trim() : '';
  const seconds = parseDurationSeconds(timeText);
  if (!Number.isFinite(grams) || grams < 0 || !seconds) {
    throw new Error('엔진은 슬라이싱했지만 소재 사용량 또는 출력시간 통계를 읽지 못했습니다. 견적을 산출하지 않았습니다.');
  }
  return { grams, seconds, timeText };
}

function formatDuration(seconds) {
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remain = total % 60;
  return [hours ? hours + '시간' : '', minutes ? minutes + '분' : '', (!hours && !minutes) || remain ? remain + '초' : ''].filter(Boolean).join(' ');
}

function buildSlicerConfig(options) {
  const material = options.material;
  const nozzleTemp = material === 'ABS' ? '260' : material === 'PETG' ? '245' : '220';
  const bedTemp = material === 'ABS' ? '100' : material === 'PETG' ? '75' : '55';
  return {
    printer_model: 'Bambu Lab P2S',
    bed_size_x: '256',
    bed_size_y: '256',
    printable_height: '256',
    nozzle_diameter: '0.4',
    layer_height: String(options.layer),
    initial_layer_print_height: String(options.layer),
    wall_loops: '2',
    top_shell_layers: '4',
    bottom_shell_layers: '4',
    sparse_infill_density: options.density + '%',
    sparse_infill_pattern: 'gyroid',
    filament_type: material,
    filament_colour: document.querySelector('#color').selectedOptions[0]?.dataset.hex || '#FFFFFF',
    nozzle_temperature: nozzleTemp,
    nozzle_temperature_initial_layer: nozzleTemp,
    bed_temperature: bedTemp,
    enable_support: options.support === 'none' ? '0' : '1',
    support_type: options.support === 'everywhere' ? 'normal' : 'tree(auto)',
  };
}

function calculatePrice(metrics, options, rates) {
  const materialRate = rates[options.material] ?? rates.PLA;
  const materialCost = metrics.grams * materialRate;
  const machineCost = (metrics.seconds / 3600) * rates.machineRate;
  const setupCost = rates.setupFee;
  const supportCost = options.supportHandling === 'remove' && options.support !== 'none' ? rates.supportFee : 0;
  const raw = materialCost + machineCost + setupCost + supportCost;
  const unitPrice = Math.max(rates.minimumFee, Math.ceil(raw / 100) * 100);
  return {
    materialCost,
    machineCost,
    setupCost,
    supportCost,
    raw,
    unitPrice,
    total: unitPrice * options.quantity,
  };
}

async function createQuote() {
  if (!parts.length || busy || !engineReady) return;
  busy = true;
  updateQuoteButton();
  setStatus('OrcaSlicer로 모델별 소재 사용량과 출력시간을 분석하고 있습니다…');

  const options = readOptions();
  const rates = getRates();
  const config = buildSlicerConfig(options);
  const quoteKey = optionFingerprint(options, rates);
  let successCount = 0;

  try {
    if (!session) session = await OrcaSlicerEngine.create();
    for (let index = 0; index < parts.length; index++) {
      const part = parts[index];
      setStatus(`견적 산출 중… ${index + 1}/${parts.length} · ${part.name}`);
      await session.init(config);
      const stlBytes = toBinarySTL(part.geometry);
      const gcodeBytes = await session.slice(stlBytes);
      const metrics = extractSliceMetrics(gcodeBytes);
      const price = calculatePrice(metrics, options, rates);
      part.quote = {
        ...metrics,
        ...price,
        timeText: formatDuration(metrics.seconds),
        options: { ...options },
      };
      successCount++;
      renderQuoteList();
    }

    quoteOptionsKey = quoteKey;
    renderQuoteList();
    const total = parts.reduce((sum, part) => sum + (part.quote?.total || 0), 0);
    document.querySelector('#quoteTimestamp').textContent = new Date().toLocaleString('ko-KR');
    setStatus(`견적 산출 완료 · 모델 ${successCount}개 · 예상 합계 ${formatMoney(total)}`, 'success');
  } catch (error) {
    console.error(error);
    setStatus(error?.message || String(error), 'error');
  } finally {
    busy = false;
    updateQuoteButton();
  }
}
quoteButton.addEventListener('click', createQuote);

document.querySelector('#reset').addEventListener('click', () => {
  for (const part of parts) {
    part.geometry.dispose();
    part.originalGeometry.dispose();
  }
  parts = [];
  activePartId = null;
  sourceFileCount = 0;
  nextPartId = 1;
  if (activeMesh) {
    scene.remove(activeMesh);
    activeMesh.material.dispose();
    activeMesh = null;
  }
  fileInput.value = '';
  emptyDrop.hidden = false;
  fileMeta.textContent = 'STL 파일을 드래그하거나 선택하세요';
  modelInfo.textContent = '모델 없음';
  document.querySelector('#quoteTimestamp').textContent = '';
  setStatus('STL 파일을 추가하면 견적을 확인할 수 있습니다.');
  renderQuoteList();
  updateQuoteButton();
});

async function connectEngine() {
  setEngineState('견적 엔진 연결 중…', 'loading');
  try {
    if (!window.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined') {
      throw new Error('브라우저의 COOP/COEP 격리 설정을 사용할 수 없습니다.');
    }
    session = await OrcaSlicerEngine.create();
    engineReady = true;
    setEngineState('견적 엔진 연결 완료', 'ready');
    setStatus('견적 엔진이 준비되었습니다. STL 파일을 추가하세요.', 'success');
  } catch (error) {
    engineReady = false;
    setEngineState('엔진 연결 실패', 'error');
    setStatus('견적 엔진 연결 실패: ' + (error?.message || String(error)), 'error');
  } finally {
    updateQuoteButton();
  }
}
connectEngine();

window.addEventListener('beforeunload', () => {
  if (animationFrame) cancelAnimationFrame(animationFrame);
  if (session?.dispose) session.dispose();
});
