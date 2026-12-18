import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OrcaSlicerEngine } from './orca-engine.js';

const stage = document.querySelector('#stage');
const fileInput = document.querySelector('#file');
const meta = document.querySelector('#fileMeta');
const modelInfo = document.querySelector('#modelInfo');
const result = document.querySelector('#result');
const sliceButton = document.querySelector('#slice');
const engineStatus = document.querySelector('#engineStatus');
let renderer, scene, camera, mesh, frame;
let selectedFile = null;
let engine = null;
let session = null;
let busy = false;

function initViewer() {
  const w = stage.clientWidth || 800, h = stage.clientHeight || 520;
  scene = new THREE.Scene(); scene.background = new THREE.Color('#111827');
  camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 10000); camera.position.set(140, 120, 150);
  renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h);
  stage.replaceChildren(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x475569, 2));
  const light = new THREE.DirectionalLight(0xffffff, 2); light.position.set(80, 120, 100); scene.add(light);
  scene.add(new THREE.GridHelper(180, 18, 0x475569, 0x293548));
  const animate = () => { frame = requestAnimationFrame(animate); renderer.render(scene, camera); }; animate();
  let dragging=false, prev={x:0,y:0};
  renderer.domElement.addEventListener('pointerdown',e=>{dragging=true;prev={x:e.clientX,y:e.clientY};renderer.domElement.setPointerCapture(e.pointerId)});
  renderer.domElement.addEventListener('pointerup',()=>dragging=false);
  renderer.domElement.addEventListener('pointermove',e=>{if(!dragging||!mesh)return;mesh.rotation.z+=(e.clientX-prev.x)*.008;mesh.rotation.x+=(e.clientY-prev.y)*.008;prev={x:e.clientX,y:e.clientY}});
  renderer.domElement.addEventListener('wheel',e=>{camera.position.multiplyScalar(e.deltaY>0?1.08:.92);},{passive:true});
  new ResizeObserver(()=>{if(!renderer)return;const width=stage.clientWidth,height=stage.clientHeight;camera.aspect=width/height;camera.updateProjectionMatrix();renderer.setSize(width,height)}).observe(stage);
}
initViewer();

async function connectEngine() {
  setEngineState('OrcaWasm 엔진 파일 확인 중…','loading');
  try {
    if (!window.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined') {
      throw new Error('COOP/COEP 격리 헤더가 적용되지 않았습니다.');
    }
    engine = await OrcaSlicerEngine.create();
    engineReady = true;
    setEngineState('OrcaWasm 엔진 로드 완료','ready');
    setBusy(false);
  } catch (error) {
    engineReady = false;
    setEngineState('엔진 연결 실패: ' + (error?.message || String(error)).slice(0,100),'error');
    result.textContent = '엔진 연결 실패: ' + (error?.message || String(error));
    setBusy(false);
  }
}
connectEngine();

function setEngineState(label, state='loading') {
  if (engineStatus) {
    engineStatus.querySelector('b').textContent = label;
    engineStatus.dataset.state = state;
  }
}
let engineReady = false;
function setBusy(value) {
  busy = value;
  sliceButton.disabled = value || !selectedFile || !engineReady;
  sliceButton.textContent = value ? '슬라이싱 처리 중…' : '실제 슬라이싱 시작';
}
function prettyTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '계산 결과 없음';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  return [h ? h+'시간' : '', m ? m+'분' : '', (!h && !m) || s ? s+'초' : ''].filter(Boolean).join(' ');
}

async function loadModel(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext !== 'stl') throw new Error('현재 연결된 엔진 입력은 STL입니다. OBJ·3MF는 후속 포맷 어댑터 연결 후 활성화됩니다.');
  const buffer = await file.arrayBuffer();
  const geometry = new STLLoader().parse(buffer); geometry.computeVertexNormals();
  if(mesh){scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();}
  geometry.computeBoundingBox();
  const size=new THREE.Vector3();geometry.boundingBox.getSize(size);geometry.center();
  mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:'#8b9cf6',metalness:.12,roughness:.58}));
  scene.add(mesh);
  const max=Math.max(size.x,size.y,size.z)||1;camera.position.set(max*1.8,max*1.5,max*2);camera.lookAt(0,0,0);
  meta.textContent=file.name;
  modelInfo.textContent=`크기 ${size.x.toFixed(1)} × ${size.y.toFixed(1)} × ${size.z.toFixed(1)} mm · 삼각형 ${geometry.attributes.position.count/3|0}개`;
  selectedFile = file;
  setBusy(false);
  result.textContent='모델이 준비되었습니다. 출력 조건을 설정한 뒤 실제 슬라이싱을 시작하세요.';
}
fileInput.addEventListener('change', async () => {
  const file=fileInput.files?.[0]; if(!file)return;
  try { await loadModel(file); } catch(error) { alert(error.message); fileInput.value=''; selectedFile=null; setBusy(false); }
});

document.querySelector('#infill').addEventListener('input',e=>document.querySelector('#infillValue').textContent=e.target.value+'%');

sliceButton.addEventListener('click', async () => {
  if (!selectedFile || busy) return;
  setBusy(true);
  result.textContent='OrcaSlicer 엔진을 준비하고 있습니다…';
  try {
    if (!engineReady || !engine) throw new Error('슬라이서 엔진이 아직 준비되지 않았습니다. 상단 엔진 상태를 확인하세요.');
    if (session) { await session.dispose(); session = null; }
    session = await engine.api.createSession();
    const settings = {
      bed_size_x: 256, bed_size_y: 256, printable_height: 256,
      nozzle_diameter: Number(document.querySelector('#nozzle').value.replace(' mm','')),
      layer_height: Number(document.querySelector('#layer').value.replace(' mm','')),
      initial_layer_print_height: Number(document.querySelector('#layer').value.replace(' mm','')),
      wall_loops: 2, top_shell_layers: 4, bottom_shell_layers: 4,
      sparse_infill_density: Number(document.querySelector('#infill').value),
      sparse_infill_pattern: 'gyroid',
      filament_type: document.querySelector('#material').value,
      nozzle_temperature: document.querySelector('#material').value === 'ABS' ? 260 : document.querySelector('#material').value === 'PETG' ? 245 : 220,
      nozzle_temperature_initial_layer: document.querySelector('#material').value === 'ABS' ? 260 : document.querySelector('#material').value === 'PETG' ? 245 : 220,
      bed_temperature: document.querySelector('#material').value === 'ABS' ? 100 : document.querySelector('#material').value === 'PETG' ? 75 : 55,
      enable_support: document.querySelector('#support').value !== 'none' ? '1' : '0',
      support_type: document.querySelector('#support').value === 'everywhere' ? 'normal' : 'tree(auto)',
      printer_model: 'Bambu Lab P2S',
      printer_variant: '0.4',
    };
    const quantity = Math.max(1, Math.min(999, Number(document.querySelector('#quantity').value) || 1));
    const modelBytes = new Uint8Array(await selectedFile.arrayBuffer());
    const manifest = {
      schemaVersion: '0.7.0',
      plates: [{ id: 'plate-0', label: 'Plate 1', index: 0 }],
      meshes: [{ id: 'mesh-0', format: 'stl', dataRange: { offset: 0, length: modelBytes.byteLength } }],
      objects: [{ id: 'object-0', meshId: 'mesh-0' }],
      instances: Array.from({length: quantity}, (_, i) => ({
        id: 'instance-'+i, objectId: 'object-0', plateId: 'plate-0',
        transform: { matrix: [1,0,0,128+(i%4)*2,0,1,0,128+Math.floor(i/4)*2,0,0,1,0,0,0,0,1] }
      })),
      modifierVolumes: [],
    };
    await session.init(new TextEncoder().encode(JSON.stringify(settings)));
    await session.setObjects(modelBytes, manifest);
    result.textContent='모델 분석 및 슬라이싱 중…';
    const sliceResult = await session.slice({
      schemaVersion: '0.7.0',
      plateSelection: 'all',
      plateIds: ['plate-0'],
      includeGcode: true,
      includeStatistics: true,
    }, { onProgress: (event) => {
      if (event.percent != null) result.textContent = `슬라이싱 중… ${Math.round(event.percent)}% · ${event.stage || '처리 중'}`;
    }});
    const plate = sliceResult.plateResults?.[0];
    const gcodeAsset = plate?.assets?.find(asset => asset.kind === 'gcode');
    if (!gcodeAsset) throw new Error('엔진이 G-code 결과를 반환하지 않았습니다.');
    const gcode = await session.getAsset(gcodeAsset.id);
    const blob = new Blob([gcode], {type:'text/x.gcode'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url; a.download=selectedFile.name.replace(/\.stl$/i,'')+'.gcode'; a.click();
    setTimeout(()=>URL.revokeObjectURL(url), 30000);
    const stats = plate.statistics || {};
    const weight = stats.filamentMassGrams ?? stats.filament_mass_g ?? stats.usedFilamentGrams;
    const duration = stats.estimatedPrintSeconds ?? stats.estimated_print_time_s ?? stats.printTimeSeconds;
    result.innerHTML = `<b>슬라이싱 완료 · G-code 다운로드 시작</b><p>파일 크기: ${(gcode.byteLength/1024).toFixed(1)} KB</p><p>예상 소재 사용량: ${Number.isFinite(Number(weight)) ? Number(weight).toFixed(2)+' g' : '엔진 결과에서 제공되지 않음'}</p><p>예상 출력시간: ${Number.isFinite(Number(duration)) ? prettyTime(Number(duration)) : '엔진 결과에서 제공되지 않음'}</p>`;
  } catch(error) {
    console.error(error);
    result.textContent = '슬라이싱 실패: ' + (error?.message || String(error));
    setEngineState('엔진 오류: ' + (error?.message || String(error)).slice(0,100),'error');
  } finally { setBusy(false); }
});

document.querySelector('#reset').addEventListener('click',()=>{
  fileInput.value='';selectedFile=null;
  if(mesh){scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();mesh=null;}
  meta.textContent='STL 파일을 불러오세요';modelInfo.textContent='모델 없음';
  result.textContent='슬라이싱 결과가 아직 없습니다.';setBusy(false);
});
