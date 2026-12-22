import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { OrcaSlicerEngine } from './orca-engine.js';
import orcaMachineCatalog from './orca-machine-profiles.json';
import { convertUploadFile, ALL_MODEL_EXTENSIONS } from './model-importers.js';
import { inspectMeshGeometry, repairMeshGeometry } from './mesh-repair.js';

const diagnosticMode = new URLSearchParams(location.search).get('diag') === '1';
const diagnosticEvents = [];
function recordDiagnostic(event, detail = {}) {
  const item = { time: new Date().toISOString(), event, ...detail };
  diagnosticEvents.push(item);
  if (diagnosticEvents.length > 80) diagnosticEvents.shift();
  if (diagnosticMode) {
    const output = document.getElementById('slicerDiagnosticEvents');
    if (output) output.textContent = JSON.stringify(diagnosticEvents.slice(-18), null, 2);
  }
}
window.addEventListener('slicer-engine-diagnostic', event => recordDiagnostic(event.detail?.event || 'engine-event', event.detail || {}));
window.addEventListener('error', event => recordDiagnostic('window-error', {
  message: event.message, filename: event.filename, line: event.lineno, column: event.colno
}));
window.addEventListener('unhandledrejection', event => recordDiagnostic('unhandled-rejection', {
  message: String(event.reason?.stack || event.reason?.message || event.reason || '')
}));
if (diagnosticMode) {
  const panel = document.createElement('aside');
  panel.id = 'slicerDiagnosticPanel';
  panel.style.cssText = 'position:fixed;z-index:999999;right:12px;top:12px;width:min(420px,calc(100vw - 24px));max-height:42vh;overflow:auto;padding:8px;background:#111827;color:#f9fafb;border:1px solid #64748b;border-radius:10px;box-shadow:0 8px 30px #0006;font:12px/1.45 monospace;';
  panel.innerHTML = '<details><summary style="cursor:pointer;font:700 13px sans-serif;padding:5px">자동견적 진단 도구 · 오류 재현 후 열기</summary><div style="padding:6px"><button id="copySlicerDiagnostic" type="button" style="padd
…[1 chars truncated — re-run with head/grep/tail for full output]…
='불러오기';
 const fresh=document.createElement('button');fresh.type='button';fresh.className='draft-restore-new';fresh.textContent='새로 작성';
 const note=document.createElement('small');note.textContent='새로 작성하면 이전 작업 내용은 모두 초기화되며 복구할 수 없습니다.';
 actions.append(load,fresh);box.append(title,p,summary,actions,note);overlay.append(document.createElement('div'),box);overlay.firstChild.className='draft-restore-backdrop';document.body.append(overlay);
 return new Promise(resolve=>{load.onclick=()=>{overlay.remove();resolve('load');};fresh.onclick=()=>{overlay.remove();resolve('new');};});
}
async function handleDraftOnReady(){
 updateDraftStatus('임시 저장 확인 중…');let snap=null;try{snap=await readDraft();}catch(e){recordDiagnostic('draft-read-failed',{message:e?.message||String(e)});console.warn('임시 저장 확인 실패',e);}
 if(snap?.savedAt){recordDiagnostic('draft-found',{savedAt:snap.savedAt,partCount:snap.parts?.length||0,hasSliceMetrics:!!snap.parts?.some(p=>p.sliceMetrics)});const choice=await showDraftChoice(snap);if(choice==='load'){recordDiagnostic('draft-restored',{partCount:snap.parts?.length||0});restoreDraftSnapshot(snap);return;}recordDiagnostic('draft-discarded',{});await clearDraftStorage();draftDirty=false;updateDraftStatus('새 작업 시작 · 임시 저장 대기 중');openHowtoGuide();return;}
 updateDraftStatus('임시 저장 대기 중');openHowtoGuide();
}
document.addEventListener('input',e=>{if(e.target.closest('.settings-panel,.viewer-scale,#quoteItems,#splitPanel') || ['machineName','bedSizeX','bedSizeY','bedSizeZ','nozzleDiameter'].includes(e.target.id))scheduleDraftSave();},true);
document.addEventListener('change',e=>{if(e.target.closest('.settings-panel,.viewer-scale'))scheduleDraftSave();},true);
document.addEventListener('click',e=>{if(e.target.closest('.settings-panel,.viewer-toolbar,.viewer-model-list,.viewer-view-tools,.orientation-tools,#quoteItems,#splitPanel,#viewerScale'))setTimeout(scheduleDraftSave,100);},true);
window.addEventListener('pagehide',()=>{if(draftDirty&&engineReady&&!busy)saveDraftNow();});

function openHowtoGuide() {
  const modal = document.getElementById('howtoModal');
  if (!modal || !engineReady) return;
  const steps = [...modal.querySelectorAll('.howto-step')];
  const dots = [...modal.querySelectorAll('.howto-progress i')];
  const counter = modal.querySelector('#howtoCounter');
  const next = modal.querySelector('#howtoNext');
  const skip = modal.querySelector('#howtoSkip');
  let current = 0;
  let onKey;
  const close = () => {
    modal.hidden = true;
    document.body.classList.remove('howto-open');
    if (onKey) document.removeEventListener('keydown', onKey);
  };
  const render = () => {
    steps.forEach((step, index) => {
      step.classList.toggle('active', index === current);
      step.classList.remove('replay');
    });
    dots.forEach((dot, index) => dot.classList.toggle('active', index <= current));
    counter.textContent = String(current + 1).padStart(2, '0') + ' / 03';
    next.innerHTML = current === 2 ? '체험 시작하기 <b>→</b>' : '다음 <b>→</b>';
    if (skip) skip.hidden = current === 2;
  };
  const advance = () => { if (current === 2) close(); else { current += 1; render(); } };
  modal.hidden = false;
  document.body.classList.add('howto-open');
  render();
  modal.querySelector('.howto-x').onclick = close;
  modal.querySelector('.howto-backdrop').onclick = close;
  next.onclick = advance;
  if (skip) skip.onclick = close;
  onKey = event => {
    if (event.key === 'Escape') close();
    if (event.key === 'ArrowRight') advance();
  };
  document.addEventListener('keydown', onKey);
}


document.querySelector("#helpGuide")?.addEventListener("click", openHowtoGuide);

const contactModal = document.querySelector('#contactModal');
document.querySelector('#contactSupport')?.addEventListener('click', () => {
  if (!contactModal) return;
  contactModal.hidden = false;
  document.body.classList.add('contact-open');
});
contactModal?.querySelectorAll('[data-contact-close]').forEach(button => button.addEventListener('click', () => {
  contactModal.hidden = true;
  document.body.classList.remove('contact-open');
}));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && contactModal && !contactModal.hidden) {
    contactModal.hidden = true;
    document.body.classList.remove('contact-open');
  }
});


async function connectEngine() {
  recordDiagnostic('engine-start', {
    crossOriginIsolated: window.crossOriginIsolated,
    sharedArrayBuffer: typeof SharedArrayBuffer,
    hardwareConcurrency: navigator.hardwareConcurrency
  });
  engineReady = false;
  setEngineStatus('견적 엔진 로딩 중…');
  showQuoteLoading('견적 프로그램을 처음 실행하고 있습니다. 엔진을 불러오는 동안 잠시 기다려 주세요.', '견적 프로그램을 로딩중입니다');
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  try {
    if (!window.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined') {
      throw new Error('브라우저의 보안 격리 설정을 사용할 수 없습니다.');
    }
    session = await OrcaSlicerEngine.create();
    engineReady = true;
    recordDiagnostic('engine-ready', {});
    setEngineStatus('견적 엔진 로딩 완료 · 사용 가능', 'ready');
    setStatus('모델링 파일을 추가하고 견적을 확인할 수 있습니다.');
  } catch (error) {
    engineReady = false;
    recordDiagnostic('engine-load-failed', { message: error?.message || String(error), stack: error?.stack || '' });
    setEngineStatus('견적 엔진 로딩 실패 · ' + (error?.message || String(error)), 'error');
    setStatus('견적 프로그램을 불러오지 못했습니다: ' + (error?.message || String(error)), 'error');
  } finally {
    hideQuoteLoading();
    updateQuoteButton();
    if (engineReady) await handleDraftOnReady();
  }
}
connectEngine();

window.addEventListener('beforeunload', () => {
  if (animationFrame) cancelAnimationFrame(animationFrame);
  if (session?.dispose) session.dispose();
});


/* Trial quote actions, A4 landscape preview and admin settings dialogs */
const adminSettingsModal=document.querySelector('#adminSettingsModal');
const adminSettingsBody=document.querySelector('#adminSettingsBody');
let adminSettingsReturnTarget=null;
const adminSettingsTitle=document.querySelector('#adminSettingsTitle');
function openAdminSettings(kind){
 const source=document.querySelector(kind==='rates'?'.pricing-config:not(.machine-config) details':'.machine-config details');
 if(!source||!adminSettingsModal)return;
 adminSettingsTitle.textContent=kind==='rates'?'견적 단가 설정':'장비 · 베드 설정';
 adminSettingsReturnTarget=source.parentElement;
 source.removeAttribute('hidden');
 source.open=true;
 adminSettingsBody.replaceChildren(source);
 adminSettingsModal.hidden=false;adminSettingsModal.dataset.theme=document.documentElement.dataset.theme||'dark';
}
function closeAdminSettings(){
 const source=adminSettingsBody?.querySelector('details');
 if(source&&adminSettingsReturnTarget){source.open=false;source.setAttribute('hidden','');adminSettingsReturnTarget.append(source);}
 adminSettingsReturnTarget=null;
 if(adminSettingsModal)adminSettingsModal.hidden=true;
}
document.querySelector('#openRateSettings')?.addEventListener('click',()=>openAdminSettings('rates'));
document.querySelector('#openMachineSettings')?.addEventListener('click',()=>openAdminSettings('machine'));
adminSettingsModal?.querySelectorAll('[data-admin-close]').forEach(x=>x.addEventListener('click',closeAdminSettings));
function openTrialMessage(){document.querySelector('#trialMessageModal').hidden=false;}
document.querySelector('#sendTrialQuote')?.addEventListener('click',openTrialMessage);
document.querySelector('#saveTrialQuote')?.addEventListener('click',renderQuotationPreview);
document.querySelector('#trialMessageClose')?.addEventListener('click',()=>document.querySelector('#trialMessageModal').hidden=true);
document.querySelector('#quotationClose')?.addEventListener('click',()=>document.querySelector('#quotationModal').hidden=true);
document.querySelector('#quotationBackdrop')?.addEventListener('click',()=>document.querySelector('#quotationModal').hidden=true);
document.querySelector('#quotationPdf')?.addEventListener('click',()=>{const paper=document.querySelector('#quotationPaper');const win=window.open('','_blank');if(!win){window.print();return;}win.document.write('<!doctype html><html lang=ko><head><meta charset=utf-8><title>견적서</title><style>@page{size:A4 landscape;margin:10mm}body{font:10px Arial;color:#18232d}.quotation-paper{width:100%}.quotation-paper table{width:100%;border-collapse:collapse;table-layout:fixed}.quotation-paper th,.quotation-paper td{border:1px solid #ccd4da;padding:5px;overflow-wrap:anywhere}.quotation-paper th{background:#18394b;color:white}.quotation-paper img{width:42px;height:36px;object-fit:contain}.quotation-paper tr,.quotation-total,.quotation-notes,footer{break-inside:avoid;page-break-inside:avoid}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}</style></head><body>'+paper.outerHTML+'</body></html>');win.document.close();win.focus();setTimeout(()=>win.print(),300);});
function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));}
function renderQuotationPreview(){
 const target=document.querySelector('#quotationPaper');const date=new Date().toLocaleDateString('ko-KR');
 const rows=parts.filter(p=>p.quote).map((p,i)=>{const q=p.quote,o=p.options||q.options||{},s=geometryBounds(p.geometry).size,support=o.support==='none'?'서포트 없음':o.support==='everywhere'?'전체 서포트':'자동 서포트',handling=o.supportHandling==='remove'?'서포트 제거':'서포트 미제거';return '<tr><td>'+(i+1)+'</td><td><img src="'+p.thumbnail+'" alt=""><b>'+escapeHtml(p.name)+'</b><small>'+formatNumber(s.x)+' × '+formatNumber(s.y)+' × '+formatNumber(s.z)+' mm</small></td><td>'+formatNumber(o.quantity||1)+'</td><td>'+formatMoney(q.unitPrice)+'</td><td>'+formatMoney(q.total)+'</td><td><small>'+escapeHtml(o.material||'PLA')+' · '+escapeHtml(o.color||'기본')+' · 밀도 '+escapeHtml(o.density??'15')+'% · 레이어 '+escapeHtml(o.layer??'0.2')+'mm</small><small>'+support+' · '+handling+'</small></td></tr>';}).join('');
 const subtotal=parts.filter(p=>p.quote).reduce((s,p)=>s+p.quote.total,0),tax=Math.round(subtotal*.1),grand=subtotal+tax;
 target.innerHTML='<div class="quotation-brand"><div class="quotation-logo"><svg viewBox="0 0 64 56" aria-hidden="true"><path d="M4 29 32 4 60 29M12 23v29h40V23M27 52V35h11v17" fill="none" stroke="#e52b2b" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg><span>(회사명)</span></div><div><b>(회사명)</b><small>3D PRINTING SERVICE</small></div><strong>견적샘플</strong></div><div class="quotation-rule"></div><div class="quotation-title"><h1>견 적 서</h1><span>QUOTATION · '+date+'</span></div><div class="quotation-meta"><span>문서번호 <b>DQ-'+Date.now().toString().slice(-8)+'</b></span><span>작성일 <b>'+date+'</b></span><span>공급자 <b>(회사명) · (대표자)</b></span><span>사업자등록번호 <b>(사업자등록번호)</b></span></div><div class="quotation-recipient"><b>(고객명)</b> 귀하 <small>사업자등록번호 (고객 사업자등록번호) · 건명 3D프린터 출력물 제작</small></div><table><thead><tr><th>No.</th><th>품목 / 모델 미리보기</th><th>수량</th><th>단가</th><th>공급가액</th><th>출력 옵션</th></tr></thead><tbody>'+rows+'</tbody></table><div class="quotation-total"><span>공급가액 <b>'+formatMoney(subtotal)+'</b></span><span>세액 (10%) <b>'+formatMoney(tax)+'</b></span><strong>총 합계 <b>'+formatMoney(grand)+'</b></strong></div><div class="quotation-notes"><div><b>결제 방법</b><span>(결제 방법)</span></div><div><b>계좌 정보</b><span>(은행명 · 계좌번호 · 예금주)</span></div><div><b>견적 유효기간</b><span>견적일로부터 30일 이내</span></div><div><b>비고</b><span>체험하기에서 생성한 견적 샘플이며 실제 발송·결제 효력이 없습니다.</span></div></div><footer><b>(회사명)</b><span>주소 (사업장 주소) · 전화 (연락처) · 이메일 (이메일)</span><i>(대표자 서명)</i></footer>';
 document.querySelector('#quotationModal').hidden=false;
}


/* Admin settings enhancements */
const enabledMaterialKey='slicer.quote.enabled-materials.v1';
function getEnabledMaterials(){try{return JSON.parse(localStorage.getItem(enabledMaterialKey)||'{"PLA":true,"PETG":true,"ABS":true,"PLA-CF":true,"TPU":true}')}catch{return {PLA:true,PETG:true,ABS:true,'PLA-CF':true,TPU:true}}}
function syncEnabledMaterials(){const enabled=getEnabledMaterials();const select=document.querySelector('#material');if(!select)return;select.querySelectorAll('option').forEach(option=>{if(option.value)option.disabled=enabled[option.value]===false});if(select.selectedOptions[0]?.disabled){const next=[...select.options].find(o=>o.value&&!o.disabled);if(next)select.value=next.value;}}
function installMaterialControls(){
 const detail=document.querySelector('.pricing-config:not(.machine-config) details');if(!detail||detail.querySelector('.material-rate-grid'))return;
 const section=document.createElement('section');section.className='material-rate-section';const heading=document.createElement('h3');heading.textContent='재료비';const grid=document.createElement('div');grid.className='material-rate-grid';
 const enabled=getEnabledMaterials();
 [['PLA','ratePLA'],['PETG','ratePETG'],['ABS','rateABS'],['PLA-CF','ratePLACF'],['TPU','rateTPU']].forEach(([name,id])=>{const row=document.createElement('label');row.className='material-rate-row';const check=document.createElement('input');check.type='checkbox';check.checked=enabled[name]!==false;check.addEventListener('change',()=>{const v={};grid.querySelectorAll('input[type=checkbox]').forEach(x=>v[x.dataset.material]=x.checked);localStorage.setItem(enabledMaterialKey,JSON.stringify(v));syncEnabledMaterials();invalidateQuotes();});check.dataset.material=name;const title=document.createElement('b');title.textContent=name;const field=document.querySelector('#'+id);const originalLabel=field?.closest('label');const rateWrap=document.createElement('span');rateWrap.append(field,' 원/g');originalLabel?.remove();row.append(check,title,rateWrap);grid.append(row);});
 const desc=document.createElement('p');desc.className='setting-description';desc.textContent='체크한 소재만 고객의 출력 옵션에서 선택할 수 있습니다. 단가는 필라멘트 구매가와 운영 기준에 맞춰 입력하세요.';
 section.append(heading,grid,desc);detail.querySelector('.rate-grid')?.before(section);
 const explanations={machineRate:'실제 슬라이싱으로 산출한 출력 시간에 시간당 적용하는 장비 가동·전력·유지관리 비용입니다.',setupFee:'파일 확인, 장비 준비, 출력 시작 등 모델 1개당 기본으로 발생하는 작업 비용입니다.',supportBaseFee:'서포트 제거를 선택한 모델에 1회 적용하는 기본 후처리 비용입니다.',supportRate:'슬라이싱 결과에 포함된 서포트 중량 1g당 추가되는 제거 작업 비용입니다.',minimumFee:'재료비와 장비료 등을 합산한 금액이 이 값보다 낮으면 모델 1개당 최소 견적을 적용합니다.'};
 for(const [id,description] of Object.entries(explanations)){const label=detail.querySelector('#'+id)?.closest('label');if(label){label.querySelector('small')?.remove();const small=document.createElement('small');small.textContent=description;label.append(small);}}
 const sample=document.createElement('section');sample.className='sample-cube-box';sample.innerHTML='<b>100 × 100 × 100 mm 큐브 예상 견적</b><p>선택한 장비 프로파일과 출력 조건으로 실제 슬라이싱해 계산합니다.</p><div class="sample-cube-controls"><select id="sampleCubeMaterial"><option>PLA</option><option>PETG</option><option>ABS</option><option>PLA-CF</option><option>TPU</option></select><button type="button" id="calculateSampleCube">예상금액 계산하기</button></div><strong id="sampleCubeResult"></strong>';detail.append(sample);
 document.querySelector('#calculateSampleCube').addEventListener('click',async()=>{
  const button=document.querySelector('#calculateSampleCube');
  const result=document.querySelector('#sampleCubeResult');
  if(!engineReady||busy||!session)return;
  button.disabled=true;
  button.textContent='엔진 메모리 정리 중…';
  result.textContent='기존 견적 엔진을 정리하고 안전하게 계산을 준비하고 있습니다…';
  busy=true;
  const previousSession=session;
  session=null;
  engineReady=false;
  setEngineStatus('샘플 큐브 계산 중 · 엔진 메모리 확보');
  updateQuoteButton();
  let sampleSession=null;
  try{
   // Release the normal quote WASM instance before starting the heavier 100mm
   // sample. Keeping both initialized instances alive can exhaust mobile memory.
   await previousSession.dispose();
   recordDiagnostic('sample-engine-released',{});
   sampleSession=await OrcaSlicerEngine.create();
   recordDiagnostic('sample-engine-created',{});
   const g=new THREE.BoxGeometry(100,100,100).toNonIndexed();
   let bytes;
   try{normalizeOnBed(g);bytes=toBinarySTL(g);}finally{g.dispose();}
   const material=document.querySelector('#sampleCubeMaterial').value;
   const options={...readOptions(),material,quantity:1};
   result.textContent='100mm 큐브를 실제 슬라이싱하고 있습니다…';
   await sampleSession.init(buildSlicerConfig(options));
   const gcode=await sampleSession.slice(bytes);
   const metrics=extractSliceMetrics(gcode,material);
   const price=calculatePrice(metrics,options,getRates());
   result.textContent='예상 금액 '+formatMoney(price.total)+' · 출력 '+formatDuration(metrics.seconds);
   recordDiagnostic('sample-quote-complete',{material,grams:metrics.grams,seconds:metrics.seconds,gcodeBytes:gcode.byteLength,total:price.total});
  }catch(error){
   recordDiagnostic('sample-quote-failed',{message:error?.message||String(error),stack:error?.stack||''});
   result.textContent='계산 실패: '+explainQuoteFailure(error);
  }finally{
   if(sampleSession){try{await sampleSession.dispose();}catch(error){recordDiagnostic('sample-session-dispose-failed',{message:error?.message||String(error)});}}
   busy=false;
   button.textContent='예상금액 계산하기';
   button.disabled=false;
   try{
    result.textContent += ' · 견적 엔진 복구 중…';
    session=await OrcaSlicerEngine.create();
    engineReady=true;
    setEngineStatus('견적 엔진 로딩 완료 · 사용 가능','ready');
    result.textContent=result.textContent.replace(' · 견적 엔진 복구 중…','');
    recordDiagnostic('sample-main-engine-restored',{});
   }catch(error){
    session=null;
    engineReady=false;
    setEngineStatus('견적 엔진 복구 실패 · '+(error?.message||String(error)),'error');
    recordDiagnostic('sample-main-engine-restore-failed',{message:error?.message||String(error),stack:error?.stack||''});
    result.textContent += ' · 일반 견적 엔진을 다시 불러오지 못했습니다. 페이지를 새로고침해 주세요.';
   }
   updateQuoteButton();
  }
 });
}
installMaterialControls();syncEnabledMaterials();
document.querySelector('#machineName')?.addEventListener('change',()=>applySelectedMachineProfile(true));
