import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';

const stage = document.querySelector('#stage');
const fileInput = document.querySelector('#file');
const meta = document.querySelector('#fileMeta');
const modelInfo = document.querySelector('#modelInfo');
const result = document.querySelector('#result');
let renderer, scene, camera, controls, mesh, frame;

function initViewer() {
  const w = stage.clientWidth || 800, h = stage.clientHeight || 520;
  scene = new THREE.Scene(); scene.background = new THREE.Color('#111827');
  camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 10000); camera.position.set(140, 120, 150);
  renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h);
  stage.replaceChildren(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x475569, 2));
  const light = new THREE.DirectionalLight(0xffffff, 2); light.position.set(80, 120, 100); scene.add(light);
  const grid = new THREE.GridHelper(180, 18, 0x475569, 0x293548); scene.add(grid);
  const animate = () => { frame = requestAnimationFrame(animate); if(mesh) mesh.rotation.z += 0; renderer.render(scene, camera); }; animate();
  let dragging=false, prev={x:0,y:0};
  renderer.domElement.addEventListener('pointerdown',e=>{dragging=true;prev={x:e.clientX,y:e.clientY};renderer.domElement.setPointerCapture(e.pointerId)});
  renderer.domElement.addEventListener('pointerup',()=>dragging=false);
  renderer.domElement.addEventListener('pointermove',e=>{if(!dragging||!mesh)return;mesh.rotation.z+=(e.clientX-prev.x)*.008;mesh.rotation.x+=(e.clientY-prev.y)*.008;prev={x:e.clientX,y:e.clientY}});
  renderer.domElement.addEventListener('wheel',e=>{camera.position.multiplyScalar(e.deltaY>0?1.08:.92);},{passive:true});
  new ResizeObserver(()=>{if(!renderer)return;const width=stage.clientWidth,height=stage.clientHeight;camera.aspect=width/height;camera.updateProjectionMatrix();renderer.setSize(width,height)}).observe(stage);
}
initViewer();

fileInput.addEventListener('change', async () => {
  const file=fileInput.files?.[0]; if(!file)return;
  if(!file.name.toLowerCase().endsWith('.stl')) { alert('현재 미리보기는 STL만 지원합니다. OBJ와 3MF는 실제 엔진 연결 후 지원할 예정입니다.'); fileInput.value=''; return; }
  const buffer=await file.arrayBuffer();
  const geometry=new STLLoader().parse(buffer); geometry.computeVertexNormals();
  if(mesh){scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();}
  geometry.computeBoundingBox();
  const size=new THREE.Vector3();geometry.boundingBox.getSize(size);
  geometry.center();
  const material=new THREE.MeshStandardMaterial({color:'#8b9cf6',metalness:.12,roughness:.58});
  mesh=new THREE.Mesh(geometry,material);scene.add(mesh);
  const max=Math.max(size.x,size.y,size.z)||1;camera.position.set(max*1.8,max*1.5,max*2);camera.lookAt(0,0,0);
  const volume=geometry.attributes.position.count/3;
  meta.textContent=file.name;modelInfo.textContent=`크기 ${size.x.toFixed(1)} × ${size.y.toFixed(1)} × ${size.z.toFixed(1)} mm · 삼각형 ${volume.toLocaleString()}개`;
  result.textContent='모델을 불러왔습니다. 실제 슬라이싱 엔진 연결 후 무게와 출력시간을 계산합니다.';
});
document.querySelector('#infill').addEventListener('input',e=>document.querySelector('#infillValue').textContent=e.target.value+'%');
document.querySelector('#reset').addEventListener('click',()=>{fileInput.value='';if(mesh){scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();mesh=null;}meta.textContent='STL 파일을 불러오세요';modelInfo.textContent='모델 없음';result.textContent='슬라이싱 결과가 아직 없습니다.';});
