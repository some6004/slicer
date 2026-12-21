import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { AMFLoader } from 'three/addons/loaders/AMFLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { Rhino3dmLoader } from 'three/addons/loaders/3DMLoader.js';
import { unzipSync } from 'three/addons/libs/fflate.module.js';

export const BASIC_EXTENSIONS = ['stl', 'step', 'stp'];
export const PREMIUM_EXTENSIONS = ['3mf','3dm','obj','ply','amf','glb','gltf','iges','igs','svg','zip'];
export const ALL_MODEL_EXTENSIONS = [...BASIC_EXTENSIONS, ...PREMIUM_EXTENSIONS];
export const ACCEPTED_FILE_INPUT = [...ALL_MODEL_EXTENSIONS, 'bin'].map(ext => '.' + ext).join(',');

function extOf(name = '') { const clean=String(name).split(/[?#]/)[0]; return clean.includes('.')?clean.split('.').pop().toLowerCase():''; }
function progress(cb,n,msg){cb?.(Math.max(0,Math.min(100,n)),msg);}
function geometryFromPositions(values,indexValues=null){
  const src=values instanceof Float32Array?values:Float32Array.from(values||[]);
  const idx=indexValues?Array.from(indexValues):null;
  const vertexCount=idx?idx.length:src.length/3;
  const count=Math.floor(vertexCount/3)*3;
  if(count<3)throw new Error('출력 가능한 삼각형 형상을 찾지 못했습니다.');
  const dst=new Float32Array(count*3);let k=0;
  for(let i=0;i<count;i++){const o=(idx?Number(idx[i]):i)*3;dst[k++]=Number(src[o]||0);dst[k++]=Number(src[o+1]||0);dst[k++]=Number(src[o+2]||0);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(dst,3));g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();return g;
}
function objectToGeometries(root,scale=1){
  root.updateMatrixWorld(true);const out=[];const v=new THREE.Vector3();const visibleInHierarchy=new WeakMap();
  root.traverse(o=>{
    const parentVisible=o.parent?visibleInHierarchy.get(o.parent)!==false:true;
    const isVisible=parentVisible&&o.visible!==false;
    visibleInHierarchy.set(o,isVisible);
    if(!isVisible||!o.isMesh||!o.geometry?.attributes?.position)return;
    const a=o.geometry.attributes.position,idx=o.geometry.index?.array,count=idx?idx.length:a.count,n=Math.floor(count/3)*3;
    if(n<3)return;
    const p=new Float32Array(n*3);let k=0;
    for(let i=0;i<n;i++){v.fromBufferAttribute(a,idx?idx[i]:i).applyMatrix4(o.matrixWorld).multiplyScalar(scale);p[k++]=v.x;p[k++]=v.y;p[k++]=v.z;}
    out.push(geometryFromPositions(p));
  });
  if(!out.length)throw new Error('메시 형상을 찾지 못했습니다. 곡선·점·텍스트만 포함된 파일일 수 있습니다.');
  return out;
}
let occtPromise=null,rhinoLoaderPromise=null;
async function loadOcct(){
  if(!occtPromise){
    occtPromise=new Promise((resolve,reject)=>{
      if(typeof window.occtimportjs==='function'){resolve(window.occtimportjs());return;}
      const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/occt-import-js.js';
      script.onload=()=>typeof window.occtimportjs==='function'?resolve(window.occtimportjs()):reject(new Error('CAD 변환 모듈 초기화 실패'));
      script.onerror=()=>reject(new Error('CAD 변환 모듈 다운로드 실패'));document.head.append(script);
    }).catch(e=>{occtPromise=null;throw e;});
  }
  return occtPromise;
}
async function loadRhino(){
  if(!rhinoLoaderPromise){const loader=new Rhino3dmLoader();loader.setLibraryPath('https://cdn.jsdelivr.net/npm/rhino3dm@8.4.0/');loader.setWorkerLimit(2);rhinoLoaderPromise=Promise.resolve(loader).catch(e=>{rhinoLoaderPromise=null;throw e;});}
  return rhinoLoaderPromise;
}
function relatedFileMap(files=[]){const map=new Map();for(const f of files)map.set(f.name.toLowerCase().split('/').pop(),f);return map;}
async function convertGltf(file,relatedFiles=[]){
  const manager=new THREE.LoadingManager(),urls=[],map=relatedFileMap(relatedFiles);
  const blank='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==';
  manager.setURLModifier(url=>{const name=decodeURIComponent(url.split(/[?#]/)[0]).split('/').pop().toLowerCase();const f=map.get(name);if(f){const u=URL.createObjectURL(f);urls.push(u);return u;}return blank;});
  try{const loader=new GLTFLoader(manager);const gltf=await loader.parseAsync(await file.arrayBuffer(),'');
    // glTF/GLB coordinates are meters; the quote engine uses millimeters.
    return objectToGeometries(gltf.scene, 1000);
  }
  finally{urls.forEach(URL.revokeObjectURL);}
}
async function convertCad(file,ext,cb){
  progress(cb,18,'CAD 변환 모듈 준비 중');const occt=await loadOcct();progress(cb,42,'CAD 형상을 STL 메시로 변환 중');
  const params={linearUnit:'millimeter',linearDeflectionType:'absolute_value',linearDeflection:0.08,angularDeflection:0.35};
  const bytes=new Uint8Array(await file.arrayBuffer());
  const result=(ext==='iges'||ext==='igs')?occt.ReadIgesFile(bytes,params):occt.ReadStepFile(bytes,params);
  if(!result?.success||!result.meshes?.length)throw new Error(result?.error||'CAD 형상을 메시로 변환하지 못했습니다.');
  progress(cb,86,'삼각형 메시 정리 중');
  const out=result.meshes.filter(m=>m?.attributes?.position?.array?.length>=9).map(m=>geometryFromPositions(m.attributes.position.array,m.index?.array||null));
  if(!out.length)throw new Error('CAD 파일에 출력 가능한 솔리드 형상이 없습니다.');return out;
}
async function convertSvg(file){
  const data=new SVGLoader().parse(await file.text()),shapes=[];
  for(const path of data.paths)shapes.push(...SVGLoader.createShapes(path));
  if(!shapes.length)throw new Error('SVG에서 닫힌 외곽선을 찾지 못했습니다.');
  const g=new THREE.ExtrudeGeometry(shapes,{depth:1,bevelEnabled:false,curveSegments:12});g.scale(25.4/96,25.4/96,1);g.computeVertexNormals();return [g];
}
async function convertOne(file,relatedFiles=[],cb=()=>{}){
  const ext=extOf(file.name);progress(cb,8,'파일 읽는 중');const buffer=await file.arrayBuffer();progress(cb,20,'형상 분석 중');
  if(ext==='stl')return [geometryFromPositions(new STLLoader().parse(buffer).attributes.position.array)];
  if(ext==='3mf')return objectToGeometries(new ThreeMFLoader().parse(buffer));
  if(ext==='obj')return objectToGeometries(new OBJLoader().parse(await file.text()));
  if(ext==='ply'){const g=new PLYLoader().parse(buffer);return [geometryFromPositions(g.attributes.position.array,g.index?.array||null)];}
  if(ext==='amf')return objectToGeometries(new AMFLoader().parse(buffer));
  if(ext==='glb'||ext==='gltf')return convertGltf(file,relatedFiles);
  if(ext==='3dm'){
    progress(cb,25,'Rhino 형상 읽는 중');
    const loader=await loadRhino();
    const root=await new Promise((resolve,reject)=>loader.parse(buffer,resolve,reject));
    // Convert the Rhino document's declared model units into the quote engine's millimeters.
    const unitCode=root.userData?.settings?.modelUnitSystem?.value;
    const unitToMm={1:0.001,2:1,3:10,4:1000,5:1000000,6:0.0000254,7:0.0254,8:25.4,9:304.8,10:1609344,12:1e-7,13:1e-6,14:100,15:10000,16:100000,17:1e9,18:1e12,19:914.4,20:25.4/72,21:25.4/6,22:1852000,23:149597870700000,24:9.460730472e18,25:3.085677581e19};
    const scaleToMm=unitToMm[unitCode]||1; // None, custom, and unset units default to millimeters.
    if(unitCode===0||unitCode===11||unitCode===255)console.warn('Rhino 3DM unit system is unspecified/custom; coordinates are interpreted as millimeters.');
    return objectToGeometries(root,scaleToMm);
  }
  if(['step','stp','iges','igs'].includes(ext))return convertCad(file,ext,cb);
  if(ext==='svg')return convertSvg(file);
  throw new Error('지원하지 않는 파일 형식입니다.');
}
export async function convertUploadFile(file,onProgress=()=>{},relatedFiles=[]){
  if(extOf(file.name)!=='zip'){return [{name:file.name,geometries:await convertOne(file,relatedFiles,onProgress)}];}
  progress(onProgress,12,'ZIP 압축 해제 중');
  const entries=Object.entries(unzipSync(new Uint8Array(await file.arrayBuffer())))
    .filter(([name,data])=>data?.length&&(ALL_MODEL_EXTENSIONS.includes(extOf(name))||extOf(name)==='bin')&&extOf(name)!=='zip');
  if(!entries.length)throw new Error('ZIP 안에서 지원하는 모델 파일을 찾지 못했습니다.');
  const children=entries.map(([name,data])=>new File([data],name.split('/').pop(),{type:'application/octet-stream'}));
  const out=[];
  for(let i=0;i<children.length;i++){
    const child=children[i];
    if(extOf(child.name)==='bin')continue;
    const base=18+(i/children.length)*70;
    const geometries=await convertOne(child,children.filter(x=>x!==child),(n,msg)=>progress(onProgress,base+n*0.7/children.length,msg));
    out.push({name:child.name,geometries});
  }
  if(!out.length)throw new Error('ZIP 안에 변환할 모델이 없습니다.');
  progress(onProgress,100,'변환 완료');return out;
}
