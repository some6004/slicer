import {isModelThumbnail,smallModelThumbnail,createThumbnailPainter} from "./quote-thumbnail.js";
import * as THREE from 'three';
import { renderContactSettings } from './contact-settings.js';
import { upload as uploadToBlob } from '@vercel/blob/client';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OrcaSlicerEngine } from './orca-engine.js';
import orcaMachineCatalog from './orca-machine-profiles.json';
import { convertUploadFile, ALL_MODEL_EXTENSIONS } from './model-importers.js';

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
  panel.innerHTML = '<details><summary style="cursor:pointer;font:700 13px sans-serif;padding:5px">자동견적 진단 도구 · 오류 재현 후 열기</summary><div style="padding:6px"><button id="copySlicerDiagnostic" type="button" style="padding:6px 10px;border:0;border-radius:6px;background:#fff;color:#111827;font-weight:700">진단정보 복사</button><pre id="slicerDiagnosticEvents" style="white-space:pre-wrap;word-break:break-word;margin:8px 0 0">페이지 초기화 중…</pre></div></details>';
  document.addEventListener('DOMContentLoaded', () => document.body.append(panel), { once: true });
  window.addEventListener('load', () => recordDiagnostic('page-load', {}), { once: true });
  document.addEventListener('click', async event => {
    if (event.target.id !== 'copySlicerDiagnostic') return;
    const report = {
      browser: navigator.userAgent,
      platform: navigator.platform,
      language: navigator.language,
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      capabilities: {
        crossOriginIsolated: window.crossOriginIsolated,
        sharedArrayBuffer: typeof SharedArrayBuffer,
        hardwareConcurrency: navigator.hardwareConcurrency,
        deviceMemory: navigator.deviceMemory || null,
        wasm: typeof WebAssembly,
        secureContext: window.isSecureContext
      },
      state: {
        engineStatus: document.getElementById('engineStatus')?.innerText || '',
        quoteStatus: document.getElementById('quoteStatus')?.innerText || '',
        quoteButtonDisabled: document.getElementById('quoteButton')?.disabled ?? null,
        loadingOverlayVisible: !!document.querySelector('.quote-loading-overlay.visible')
      },
      resources: performance.getEntriesByType('resource')
        .filter(x => /orca-worker|slicer-mt|experience-.*\.js/.test(x.name))
        .map(x => ({ name: x.name, duration: Math.round(x.duration), transferSize: x.transferSize || 0 })),
      events: diagnosticEvents
    };
    const value = JSON.stringify(report, null, 2);
    try {
      await navigator.clipboard.writeText(value);
      event.target.textContent = '복사 완료';
    } catch {
      const area = document.createElement('textarea');
      area.value = value;
      area.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      event.target.textContent = '복사 완료';
    }
  });
}

const brandHome = document.querySelector('#brandHome');
brandHome?.addEventListener('click', () => window.location.reload());

const stage = document.querySelector('#stage');
const fileInput = document.querySelector('#file');
const fileMeta = document.querySelector('#fileMeta');


/* Customer option help: compact question-mark controls with illustrated explanations. */
const optionHelp = {
  method: {
    title:'출력방식',
    summary:'FDM과 SLA는 재료를 굳히는 방식과 결과물의 특성이 서로 다릅니다.',
    detail:'FDM은 열로 녹인 열가소성 수지를 노즐로 압출해 한 층씩 쌓습니다. 크기가 큰 출력물이나 기능성 부품, 비교적 경제적인 제작에 적합합니다. 층 결이 보일 수 있습니다. SLA는 액상 광경화 레진에 빛(UV 레이저 또는 광원)을 조사해 층별로 굳힙니다. 작은 글자와 복잡한 형상, 매끄러운 표면과 정밀한 표현에 유리하지만 레진 세척·후경화 공정이 필요합니다. 현재 자동 견적은 FDM 기준이며 SLA는 별도 문의로 진행합니다.',
    svg:'<svg viewBox="0 0 340 190" role="img" aria-label="FDM과 SLA 출력 방식 비교"><g transform="translate(8 8)"><rect x="0" y="0" width="154" height="164" rx="12" fill="#eef2ff"/><text x="77" y="22" text-anchor="middle" font-size="15" font-weight="700" fill="#263b80">FDM</text><path d="M57 34h40v14H57z" fill="#64748b"/><path d="M77 48v24" stroke="#475569" stroke-width="5"/><path d="M70 72l7 10 7-10" fill="#f59e0b"/><path d="M30 139h94" stroke="#475569" stroke-width="4"/><path d="M46 136V116h62v20M52 116v-15h50v15M60 101V86h34v15" fill="#a5b4fc" stroke="#4f46e5" stroke-width="2"/><path d="M48 116h58M52 101h50M60 86h34" stroke="#fff" stroke-width="2"/><text x="77" y="157" text-anchor="middle" font-size="10" fill="#334155">노즐로 녹여 층층이 적층</text></g><g transform="translate(178 8)"><rect x="0" y="0" width="154" height="164" rx="12" fill="#fef3c7"/><text x="77" y="22" text-anchor="middle" font-size="15" font-weight="700" fill="#92400e">SLA</text><path d="M35 125h84l-9 15H44z" fill="#94a3b8"/><path d="M48 124V67h58v57" fill="#fde68a" fill-opacity=".45" stroke="#b45309" stroke-width="2"/><path d="M77 35v34" stroke="#f59e0b" stroke-width="4"/><path d="M67 69h20l-10 14z" fill="#f59e0b"/><path d="M55 113h44" stroke="#b45309" stroke-width="2"/><path d="M61 107h32M67 101h20M72 95h10" stroke="#d97706" stroke-width="2"/><path d="M77 84v28" stroke="#f59e0b" stroke-width="2" stroke-dasharray="3 3"/><text x="77" y="157" text-anchor="middle" font-size="10" fill="#78350f">빛으로 레진을 경화</text></g></svg>'
  },
  material: {
    title:'소재선택',
    summary:'소재별 상대적인 재료비 예시입니다. PLA가 가장 일반적이고, TPU와 카본 계열은 고가 소재입니다.',
    detail:'PLA: 가장 보편적이고 경제적인 기본 소재. PETG: PLA보다 약간 높은 가격대이며 내충격성·내습성이 필요한 부품에 적합합니다. ABS: 내열성이 필요한 부품에 사용합니다. TPU: 고무처럼 유연한 탄성 소재로 가격이 높은 편입니다. PLA-CF(카본): 탄소섬유가 포함되어 강성과 표면 질감이 특징이며 가격이 높은 편입니다.',
    svg:'<svg viewBox="0 0 340 190" role="img" aria-label="소재별 상대 재료비"><g font-size="11" fill="currentColor"><text x="10" y="25">PLA</text><text x="10" y="57">PETG</text><text x="10" y="89">ABS</text><text x="10" y="121">TPU</text><text x="10" y="153">PLA-CF</text></g><g><rect x="85" y="12" width="75" height="17" rx="5" fill="#60a5fa"/><rect x="85" y="44" width="105" height="17" rx="5" fill="#34d399"/><rect x="85" y="76" width="105" height="17" rx="5" fill="#94a3b8"/><rect x="85" y="108" width="220" height="17" rx="5" fill="#f59e0b"/><rect x="85" y="140" width="220" height="17" rx="5" fill="#8b5cf6"/></g><g font-size="10" fill="currentColor"><text x="170" y="25">기본</text><text x="200" y="57">약간 높음</text><text x="200" y="89">중간</text><text x="310" y="121" text-anchor="end">매우 높음</text><text x="310" y="153" text-anchor="end">매우 높음</text></g><text x="85" y="180" font-size="10" fill="currentColor">상대 가격 예시 · 실제 판매 단가와 다를 수 있음</text></svg>'
  },
  color: {
    title:'색상선택',
    summary:'원하는 완성품 색상을 선택해 주세요.',
    detail:'기본 제작은 한 가지 색상으로 출력하는 단색 출력입니다. 한 모형에 최대 4가지 색상을 적용하는 멀티컬러 제작은 별도 문의해 주세요. 화면의 색상은 참고용이며 실제 재료 색상과 약간 차이가 있을 수 있습니다. 재료 종류에 따라 선택 가능한 색상은 달라질 수 있습니다.',
    svg:'<svg viewBox="0 0 340 150" role="img" aria-label="색상 스펙트럼"><defs><linearGradient id="colorSpectrum" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ef4444"/><stop offset=".16" stop-color="#f97316"/><stop offset=".32" stop-color="#facc15"/><stop offset=".48" stop-color="#22c55e"/><stop offset=".64" stop-color="#06b6d4"/><stop offset=".8" stop-color="#3b82f6"/><stop offset="1" stop-color="#a855f7"/></linearGradient></defs><rect x="12" y="32" width="316" height="52" rx="18" fill="url(#colorSpectrum)"/><rect x="12" y="96" width="316" height="18" rx="9" fill="url(#colorSpectrum)" opacity=".55"/><text x="170" y="137" text-anchor="middle" font-size="11" fill="currentColor">색상 선택 예시 · 실제 재료 색상은 차이가 있을 수 있음</text></svg>'
  },
  density: {
    title:'밀도선택',
    summary:'밀도는 모델 내부를 채우는 비율이에요. 5%, 15%, 50%, 100% 중에서 용도에 맞게 선택해요.',
    detail:'5%는 가벼운 모형이나 형태 확인용에 적합해요. 15%는 재료 사용량과 강도의 균형이 좋아 일반 출력에 두루 활용해요. 50%는 힘을 받는 기능성 부품에, 100%는 내부까지 꽉 채워야 하는 특수한 용도에 적합해요. 밀도만으로 강도가 결정되는 것은 아니며 외벽 수, 출력 방향, 형상도 함께 영향을 줘요.',
    svg: `<div class="help-density-layout"><img class="help-density-image" src="/option-help/infill-density.svg" alt="5%, 15%, 50%, 100% 밀도별 3D 프린팅 내부 격자 비교"><div class="help-density-labels"><span><b>5%</b><small>가벼운 출력</small></span><span class="recommended"><b>15%</b><small>기본 추천</small></span><span><b>50%</b><small>높은 강도</small></span><span><b>100%</b><small>완전 충진</small></span></div></div>`
  },
  layer: {
    title:'레이어 높이',
    summary:'레이어 높이는 한 번에 쌓는 한 층의 두께예요. 값이 낮을수록 표면이 더 매끄럽고 세밀해져요.',
    detail:'0.20mm는 출력 속도와 표면 품질의 균형이 좋은 기본 설정이에요. 0.16mm는 표면을 조금 더 매끄럽게 표현하고 싶을 때 적합해요. 0.12mm는 작은 디테일과 정밀한 표면이 중요할 때 선택하며, 층 수가 늘어 출력 시간이 길어질 수 있어요.',
    svg: `<div class="help-layer-layout"><img src="/option-help/layer-comparison.webp" alt="동일한 3D 프린팅 표면을 0.20mm, 0.16mm, 0.12mm 레이어 높이로 비교한 사진"><div class="help-layer-labels"><span><b>0.20 mm · 기본</b>빠른 출력 · 균형 잡힌 품질</span><span><b>0.16 mm</b>더 매끄러운 표면 · 세밀한 표현</span><span><b>0.12 mm</b>정밀한 디테일 · 긴 출력 시간</span></div></div>`
  },
  support: {
    title:'서포트',
    summary:'서포트는 공중에 떠 있는 돌출부를 받쳐주는 임시 지지 구조물입니다.',
    detail:'서포트는 자동 생성만 사용합니다. 모델 형상을 분석해 필요한 위치에 최소한의 서포트만 생성하며, 출력 안정성과 표면 품질을 위해 불가피하게 필요한 구조물입니다. 불필요한 서포트는 줄이되 최소한의 비용으로 최적의 완성도를 얻는 방향으로 산출합니다.',
    svg: `<div class="help-support-layout"><img src="/option-help/support-structure.webp" alt="FDM 출력물 아래에 생성된 서포트 지지 구조"><p>필요한 돌출부를 받치도록 생성된 서포트 지지 구조입니다.</p></div>`
  },
  supportHandling: {
    title:'서포트 제거',
    summary:'서포트 제거 작업은 추가 비용이 발생하며, 제거 난이도에 따라 비용이 달라집니다.',
    detail:'서포트를 제거한 상태로 받으려면 별도의 후처리 작업이 필요합니다. 서포트가 깊은 곳에 있거나 형상이 복잡하고 접촉 면적이 넓을수록 제거 난이도와 비용이 높아질 수 있습니다. 얇거나 약한 모형은 제거 과정에서 손상될 수 있고, 배송 중에도 파손될 우려가 있습니다. 이런 모형은 서포트를 부착한 상태로 받아 직접 제거하는 것도 좋은 방법입니다.',
    svg: `<div class="help-removal-layout"><img src="/option-help/support-removal.webp" alt="3D 프린팅 부품의 서포트 제거 전과 제거 후 비교 사진"><div class="help-removal-captions"><span><b>제거 전</b>서포트가 부착된 상태</span><span><b>제거 후</b>지지 구조물을 정리한 상태</span></div></div>`
  },
  quantity: {
    title:'수량',
    summary:'동일한 모델과 출력 조건으로 제작할 개수입니다.',
    detail:'수량을 늘리면 모델별 제작비가 반복 적용됩니다. 여러 개를 한 번에 출력할 경우 실제 배치와 출력 방식에 따라 소요 시간이 달라질 수 있습니다.',
    svg:''
  }
};
const helpLabels = [
  ['#method','method'],['#material','material'],['#colorTrigger','color'],
  ['#density','density'],['#layer','layer'],['#support','support'],
  ['#supportHandling','supportHandling'],['#quantity','quantity']
];
helpLabels.forEach(([selector,key]) => {
  const control = document.querySelector(selector);
  const field = control?.closest('.field');
  const label = field?.querySelector('.field-label-row label') || field?.querySelector('label');
  if (!label) return;
  const row = label.closest('.field-label-row') || (() => {
    const wrapper = document.createElement('div');
    wrapper.className = 'field-label-row';
    label.parentNode.insertBefore(wrapper, label);
    wrapper.append(label);
    return wrapper;
  })();
  if (row.querySelector('.option-help-button')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'option-help-button';
  button.textContent = '?';
  button.setAttribute('aria-label', optionHelp[key].title + ' 설명 보기');
  button.dataset.optionHelp = key;
  row.append(button);
});
const helpModal = document.createElement('div');
helpModal.className = 'option-help-backdrop';
helpModal.hidden = true;
helpModal.innerHTML = '<section class="option-help-dialog" role="dialog" aria-modal="true" aria-labelledby="optionHelpTitle"><button type="button" class="option-help-close" aria-label="닫기">×</button><h2 id="optionHelpTitle"></h2><div class="option-help-illustration"></div><p class="option-help-summary"></p><p class="option-help-detail"></p><button type="button" class="option-help-confirm">확인</button></section>';
document.body.append(helpModal);
function closeOptionHelp(){ helpModal.hidden = true; }
document.addEventListener('click', event => {
  const trigger = event.target.closest('[data-option-help]');
  if (trigger) {
    const info = optionHelp[trigger.dataset.optionHelp];
    if (!info) return;
    helpModal.querySelector('#optionHelpTitle').textContent = info.title;
    helpModal.querySelector('.option-help-illustration').innerHTML = info.svg;
    helpModal.querySelector('.option-help-summary').textContent = info.summary;
    helpModal.querySelector('.option-help-detail').textContent = info.detail;
    helpModal.hidden = false;
    helpModal.querySelector('.option-help-close').focus();
  }
  if (event.target === helpModal || event.target.closest('.option-help-close,.option-help-confirm')) closeOptionHelp();
});
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !helpModal.hidden) closeOptionHelp(); });

const modelInfo = document.querySelector('#modelInfo');
const quoteButton = document.querySelector('#quoteButton');
const quoteStatus = document.querySelector('#quoteStatus');
const quoteItems = document.querySelector('#quoteItems');
const grandTotal = document.querySelector('#grandTotal');
const quoteCount = document.querySelector('#quoteCount');
const multiNotice = document.querySelector('#multiNotice');
const quoteBreakdown = document.querySelector('#quoteBreakdown');
const emptyDrop = stage.querySelector('.empty');

// Persistent white/dark appearance switch.

document.querySelector('#method')?.addEventListener('change', event => {
  const isSla = event.target.value === 'SLA';
  quoteButton.disabled = isSla;
  setStatus(isSla ? 'SLA는 현재 준비 중입니다.' : 'FDM 자동 견적을 이용할 수 있습니다.', isSla ? 'warning' : '');
});

const themeButtons = document.querySelectorAll('[data-theme-choice]');
const QUOTE_THEME_KEY='slicer.quote.theme.v1';
const QUOTE_THEME_LOCK_KEY='slicer.quote.theme.locked.v1';
let quoteThemeLocked=false;
try { quoteThemeLocked=localStorage.getItem(QUOTE_THEME_LOCK_KEY)==='true'; } catch {}
function applyTheme(theme, persist = true) {
  const lockedTheme=(()=>{try{return localStorage.getItem(QUOTE_THEME_KEY)||'light';}catch{return 'light';}})();
  const selected = (quoteThemeLocked ? lockedTheme : theme) === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = selected;
  document.documentElement.dataset.themeLocked = String(quoteThemeLocked);
  if(quoteThemeLocked) document.querySelector('.theme-switch')?.setAttribute('hidden','');
  themeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.themeChoice === selected)));
  if(persist&&!quoteThemeLocked){try { localStorage.setItem(QUOTE_THEME_KEY, selected); } catch {}}
}
// 개발/체험 페이지는 매번 화이트 테마로 시작합니다. 사용자가 직접 전환한 다크 테마는 현재 화면에서만 적용됩니다.
applyTheme('light',false);
themeButtons.forEach(button => button.addEventListener('click', () => {
  if(quoteThemeLocked)return;
  applyTheme(button.dataset.themeChoice);
  if (scene) { scene.background = new THREE.Color(button.dataset.themeChoice === 'light' ? '#e5e7eb' : '#111827'); createBuildPlate(); }
}));


let renderer, scene, camera, activeMesh, animationFrame, orbitControls, bedGroup;
let modelFitDistance = 0;
const modelFitDirection = new THREE.Vector3(1.45, -1.65, 1.15).normalize();
let session = null;
let viewerOverlay;
let engineReady = false;
let busy = false;
let parts = [];
let activePartId = null;
let nextPartId = 1;
let sourceFileCount = 0;
let quoteOptionsKey = '';

const rateFields = ['ratePLA','ratePLACF','ratePETG','rateABS','rateTPU','machineRate','setupFee','supportBaseFee','supportRate','minimumFee'];
const rateStorageKey = 'slicer.quote.rates.v1';
const machineStorageKey = 'slicer.quote.machine.v1';
const machineFieldIds = ['machineName','bedSizeX','bedSizeY','bedSizeZ','nozzleDiameter'];

function setStatus(message, kind = '') {
  quoteStatus.textContent = message;
  quoteStatus.className = 'quote-status' + (kind ? ' ' + kind : '');
}

function setEngineStatus(message, kind = '') {
  const el = document.getElementById('engineStatus');
  if (!el) return;
  const label = el.querySelector('.engine-status-label');
  if (label) label.textContent = message;
  el.classList.toggle('is-ready', kind === 'ready');
  el.classList.toggle('is-error', kind === 'error');
}

let quoteLoadingOverlay;
let quoteLoadingMessage;
let quoteLoadingTitle;

let quoteLoadingPercent;
let quoteLoadingBar;
let quoteProgressTimer = null;
let quoteProgressValue = 0;
function showQuoteLoading(message = '모델 형상과 출력 조건을 분석하고 있습니다…', title = '견적을 계산하고 있어요', percent = 0) {
  if (!quoteLoadingOverlay) {
    quoteLoadingOverlay = document.createElement('div');
    quoteLoadingOverlay.className = 'quote-loading-overlay';
    quoteLoadingOverlay.setAttribute('role', 'dialog');
    quoteLoadingOverlay.setAttribute('aria-modal', 'true');
    quoteLoadingOverlay.setAttribute('aria-live', 'polite');
    quoteLoadingOverlay.innerHTML = `
      <div class="quote-loading-dialog">
        <img class="quote-loading-brand" src="/danchu-loading.svg" alt="DANCHU LAB 로딩 중">
        <strong class="quote-loading-title">견적을 계산하고 있어요</strong>
        <span class="quote-loading-message"></span>
        <div class="quote-loading-percent">0%</div>
        <div class="quote-loading-track" role="progressbar" aria-label="견적 계산 진행률" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
        <small>계산이 완료될 때까지 페이지를 유지해 주세요.</small>
      </div>`;
    document.body.appendChild(quoteLoadingOverlay);
    quoteLoadingMessage = quoteLoadingOverlay.querySelector('.quote-loading-message');
    quoteLoadingTitle = quoteLoadingOverlay.querySelector('.quote-loading-title');
    quoteLoadingPercent = quoteLoadingOverlay.querySelector('.quote-loading-percent');
    quoteLoadingBar = quoteLoadingOverlay.querySelector('.quote-loading-track');
  }
  quoteLoadingTitle.textContent = title;
  quoteLoadingMessage.textContent = message;
  setQuoteLoadingProgress(percent);
  quoteLoadingOverlay.classList.add('visible');
  document.body.classList.add('quote-calculating');
}
function setQuoteLoadingProgress(percent) {
  quoteProgressValue = Math.max(0, Math.min(100, Number(percent) || 0));
  const value = Math.max(0, Math.min(100, Math.round(quoteProgressValue)));
  if (quoteLoadingPercent) quoteLoadingPercent.textContent = value + '%';
  if (quoteLoadingBar) {
    quoteLoadingBar.setAttribute('aria-valuenow', String(value));
    const fill = quoteLoadingBar.querySelector('i');
    if (fill) {
      fill.style.animation = 'none';
      fill.style.transform = 'none';
      fill.style.width = value + '%';
      fill.dataset.progress = String(value);
    }
  }
}
function stopQuoteProgressTimer() {
  if (quoteProgressTimer) clearInterval(quoteProgressTimer);
  quoteProgressTimer = null;
}
function animateQuoteProgressTo(target, duration = 360) {
  stopQuoteProgressTimer();
  const from = quoteProgressValue;
  const to = Math.max(from, Math.min(100, Number(target) || 0));
  if (to <= from) {
    setQuoteLoadingProgress(to);
    return Promise.resolve();
  }
  return new Promise(resolve => {
    const startedAt = performance.now();
    const tick = now => {
      const elapsed = Math.min(1, (now - startedAt) / duration);
      // Ease out: fast, continuous movement without an abrupt jump.
      const eased = 1 - Math.pow(1 - elapsed, 2);
      setQuoteLoadingProgress(from + (to - from) * eased);
      if (elapsed < 1) requestAnimationFrame(tick);
      else {
        setQuoteLoadingProgress(to);
        resolve();
      }
    };
    requestAnimationFrame(tick);
  });
}
function startQuoteProgressSegment(index, total) {
  stopQuoteProgressTimer();
  const boundary = ((index + 1) / total) * 100;
  const ceiling = Math.max(quoteProgressValue, Math.ceil(boundary) - 1);
  quoteProgressTimer = setInterval(() => {
    if (quoteProgressValue >= ceiling) {
      setQuoteLoadingProgress(ceiling);
      stopQuoteProgressTimer();
      return;
    }
    setQuoteLoadingProgress(Math.min(ceiling, quoteProgressValue + 0.25 + Math.random()));
  }, 250);
}
async function completeQuoteProgressSegment(index, total) {
  const boundary = ((index + 1) / total) * 100;
  await animateQuoteProgressTo(boundary, 360);
}
function hideQuoteLoading() {
  stopQuoteProgressTimer();
  quoteLoadingOverlay?.classList.remove('visible');
  document.body.classList.remove('quote-calculating');
}

function formatMoney(value) {
  return Math.round(value || 0).toLocaleString('ko-KR') + '원';
}

function formatNumber(value, digits = 1) {
  return Number(value || 0).toLocaleString('ko-KR', { maximumFractionDigits: digits });
}

const ORCA_MACHINE_PROFILES = orcaMachineCatalog.profiles || [];
const ORCA_PROFILE_BY_NAME = new Map(ORCA_MACHINE_PROFILES.map(profile => [profile.profileName, profile]));
function populateMachineProfiles() {
  const brandSelect = document.querySelector('#machineBrand');
  const modelSelect = document.querySelector('#machineName');
  if (!brandSelect || !modelSelect || modelSelect.dataset.loaded === 'true') return;
  const grouped = new Map();
  for (const profile of ORCA_MACHINE_PROFILES) {
    if (!grouped.has(profile.brand)) grouped.set(profile.brand, []);
    grouped.get(profile.brand).push(profile);
  }
  const brands = [...grouped.keys()].sort((a,b)=>a.localeCompare(b));
  brandSelect.replaceChildren(...brands.map(brand => { const option=document.createElement('option'); option.value=brand; option.textContent=brand; return option; }));
  const populateModels = (brand, preferred='') => {
    const profiles = grouped.get(brand) || [];
    modelSelect.replaceChildren(...profiles.map(profile => {
      const option=document.createElement('option');
      option.value=profile.profileName;
      option.textContent=`${profile.name} · ${profile.nozzle}mm 노즐 (${profile.x}×${profile.y}×${profile.z}mm)`;
      return option;
    }));
    if (profiles.some(profile=>profile.profileName===preferred)) modelSelect.value=preferred;
    else if (profiles.some(profile=>profile.profileName==='Bambu Lab P2S 0.4 nozzle')) modelSelect.value='Bambu Lab P2S 0.4 nozzle';
    else if (profiles.length) modelSelect.value=profiles[0].profileName;
  };
  const defaultProfile = ORCA_PROFILE_BY_NAME.get('Bambu Lab P2S 0.4 nozzle') || ORCA_MACHINE_PROFILES[0];
  brandSelect.value=defaultProfile?.brand || brands[0] || '';
  populateModels(brandSelect.value, defaultProfile?.profileName || '');
  brandSelect.addEventListener('change',()=>{populateModels(brandSelect.value);applySelectedMachineProfile(true);});
  modelSelect.dataset.loaded='true';
  if (ORCA_PROFILE_BY_NAME.has('Bambu Lab P2S 0.4 nozzle')) modelSelect.value='Bambu Lab P2S 0.4 nozzle';
  applySelectedMachineProfile(false);
}
function applySelectedMachineProfile(shouldInvalidate = true) {
  const select = document.querySelector('#machineName');
  const profile = ORCA_PROFILE_BY_NAME.get(select?.value);
  if (!profile) return;
  const brandSelect=document.querySelector('#machineBrand');
  if(brandSelect && brandSelect.value!==profile.brand) brandSelect.value=profile.brand;
  document.querySelector('#bedSizeX').value = String(profile.x);
  document.querySelector('#bedSizeY').value = String(profile.y);
  document.querySelector('#bedSizeZ').value = String(profile.z);
  document.querySelector('#nozzleDiameter').value = `${profile.nozzle} mm`;
  if (shouldInvalidate) saveMachineSettings();
  if (scene) createBuildPlate();
  if (shouldInvalidate && typeof invalidateQuotes === 'function') invalidateQuotes();
}
populateMachineProfiles();
function getMachineConfig() {
  const read = (id, fallback, min, max) => {
    const raw = document.getElementById(id)?.value;
    if (raw === '' || raw == null) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
  };
  const profile = ORCA_PROFILE_BY_NAME.get(document.querySelector('#machineName')?.value);
  return {
    name: profile?.name || 'Bambu Lab P2S',
    profileName: profile?.profileName || 'Bambu Lab P2S 0.4 nozzle',
    profile,
    bedX: profile?.x ?? read('bedSizeX', 256, 10, 2000),
    bedY: profile?.y ?? read('bedSizeY', 256, 10, 2000),
    bedZ: profile?.z ?? read('bedSizeZ', 256, 10, 3000),
    nozzle: profile?.nozzle ?? 0.4,
  };
}

function restoreMachineSettings() {
  try {
    const values = JSON.parse(localStorage.getItem(machineStorageKey) || '{}');
    // 체험하기의 슬라이싱 장비는 관리자페이지에서 저장한 장비를 우선 사용한다.
    const adminMachine = JSON.parse(localStorage.getItem('danchu.admin.demo.machine.v1') || 'null');
    if (adminMachine?.profileName && ORCA_PROFILE_BY_NAME.has(adminMachine.profileName)) {
      values.machineName = adminMachine.profileName;
    }
    for (const id of machineFieldIds) {
      if (values[id] !== undefined && document.getElementById(id) && id !== 'bedSizeX' && id !== 'bedSizeY' && id !== 'bedSizeZ' && id !== 'nozzleDiameter') { const field=document.getElementById(id); if(id==='machineName' && !ORCA_PROFILE_BY_NAME.has(values[id])) { const legacy=ORCA_MACHINE_PROFILES.find(p=>p.name===values[id]); field.value=legacy?.profileName || 'Bambu Lab P2S 0.4 nozzle'; } else field.value=values[id]; }
    }
    if(values.machineName && ORCA_PROFILE_BY_NAME.has(values.machineName)) {
      const savedProfile=ORCA_PROFILE_BY_NAME.get(values.machineName);
      const brandSelect=document.querySelector('#machineBrand');
      if(brandSelect && brandSelect.value!==savedProfile.brand){brandSelect.value=savedProfile.brand;brandSelect.dispatchEvent(new Event('change'));}
      document.querySelector('#machineName').value=savedProfile.profileName;
    }
  } catch (error) { console.warn('저장된 장비 설정을 읽지 못했습니다.', error); }
  applySelectedMachineProfile(false);
}
restoreMachineSettings();

function saveMachineSettings() {
  try {
    const values = {};
    for (const id of machineFieldIds) values[id] = document.getElementById(id).value;
    localStorage.setItem(machineStorageKey, JSON.stringify(values));
  } catch (error) { console.warn('장비 설정을 저장하지 못했습니다.', error); }
}

function disposeObject3D(object) {
  object.traverse(child => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (Array.isArray(child.material)) child.material.forEach(material => material.dispose());
      else child.material.dispose();
    }
  });
}

function createBuildPlate() {
  if (!scene) return;
  if (bedGroup) { scene.remove(bedGroup); disposeObject3D(bedGroup); }
  const { bedX, bedY } = getMachineConfig();
  const halfX = bedX / 2, halfY = bedY / 2;
  bedGroup = new THREE.Group();
  bedGroup.name = 'build-plate';
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(bedX, bedY), new THREE.MeshBasicMaterial({ color: '#cbd0d6', side: THREE.DoubleSide, transparent: true, opacity: 0.075, depthWrite: false }));
  plate.position.z = -0.45;
  bedGroup.add(plate);
  const spacing = Math.max(5, Math.ceil(Math.max(bedX, bedY) / 32 / 5) * 5);
  const points = [];
  for (let x = -halfX; x <= halfX + 0.001; x += spacing) points.push(new THREE.Vector3(x,-halfY,-0.35),new THREE.Vector3(x,halfY,-0.35));
  for (let y = -halfY; y <= halfY + 0.001; y += spacing) points.push(new THREE.Vector3(-halfX,y,-0.35),new THREE.Vector3(halfX,y,-0.35));
  const gridGeometry = new THREE.BufferGeometry().setFromPoints(points);
  const lightTheme=document.documentElement.dataset.theme==='light';bedGroup.add(new THREE.LineSegments(gridGeometry, new THREE.LineBasicMaterial({ color: lightTheme?'#657386':'#aeb5be', transparent: true, opacity: lightTheme?0.68:0.22 })));
  const border = [new THREE.Vector3(-halfX,-halfY,-0.2),new THREE.Vector3(halfX,-halfY,-0.2),new THREE.Vector3(halfX,halfY,-0.2),new THREE.Vector3(-halfX,halfY,-0.2),new THREE.Vector3(-halfX,-halfY,-0.2)];
  bedGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(border), new THREE.LineBasicMaterial({ color: lightTheme?'#657386':'#aeb5be', transparent: true, opacity: lightTheme?0.72:0.42 })));
  const z=getMachineConfig().bedZ;
  const corners=[[-halfX,-halfY],[halfX,-halfY],[halfX,halfY],[-halfX,halfY]], cage=[];
  for(let i=0;i<4;i++){const a=corners[i],b=corners[(i+1)%4];cage.push(new THREE.Vector3(a[0],a[1],0),new THREE.Vector3(b[0],b[1],0));cage.push(new THREE.Vector3(a[0],a[1],z),new THREE.Vector3(b[0],b[1],z));cage.push(new THREE.Vector3(a[0],a[1],0),new THREE.Vector3(a[0],a[1],z));}
  bedGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(cage),new THREE.LineBasicMaterial({color:'#aeb5be',transparent:true,opacity:.26})));
  scene.add(bedGroup);
}
function initViewer() {
  const width = stage.clientWidth || 800;
  const height = stage.clientHeight || 480;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(document.documentElement.dataset.theme === 'light' ? '#e5e7eb' : '#111827');
  camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100000);
  camera.up.set(0, 0, 1);
  camera.position.set(360, -420, 300);
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stage.insertBefore(renderer.domElement, stage.firstChild);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x46516a, 2.1));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(120, -160, 220);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xb8c7ff, 0.8);
  fillLight.position.set(-160, 120, 120);
  scene.add(fillLight);
  createBuildPlate();

  orbitControls = new OrbitControls(camera, renderer.domElement);
  orbitControls.enableDamping = true;
  orbitControls.dampingFactor = 0.075;
  orbitControls.zoomSpeed = 0.7;
  orbitControls.screenSpacePanning = false;
  orbitControls.minDistance = 10;
  orbitControls.maxDistance = 10000;
  orbitControls.target.set(0, 0, 5);
  const mobileViewerQuery = window.matchMedia('(max-width: 760px)');
  const syncViewerTouchMode = () => {
    // Enable one-finger model rotation and two-finger pinch zoom on touch devices.
    // Page scrolling remains available outside the interactive 3D canvas.
    orbitControls.enableRotate = true;
    orbitControls.enableZoom = true;
    orbitControls.enablePan = false;
    orbitControls.touches.ONE = THREE.TOUCH.ROTATE;
    orbitControls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    renderer.domElement.style.touchAction = 'none';
  };
  syncViewerTouchMode();
  mobileViewerQuery.addEventListener?.('change', syncViewerTouchMode);
  orbitControls.update();

  createViewerOverlay();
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
    orbitControls.update();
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
  // Select a bed face by measuring the actual triangle area that touches the
  // lowest support plane for each candidate orientation. This avoids relying
  // on STL winding or the model centroid (both are unreliable for many STLs).
  const geometry = sourceGeometry.clone();
  const positions = geometry.attributes.position;
  const indices = geometry.index;
  const triangleCount = Math.floor((indices ? indices.count : positions.count) / 3);
  if (!triangleCount) {
    normalizeOnBed(geometry);
    return geometry;
  }

  const sampleCount = Math.min(triangleCount, 30000);
  const step = triangleCount / sampleCount;
  const normalTolerance = 0.025;
  const candidates = new Map();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const normal = new THREE.Vector3();

  const vertexIndex = (offset) => indices ? indices.getX(offset) : offset;
  for (let sample = 0; sample < sampleCount; sample++) {
    const offset = Math.floor(sample * step) * 3;
    const ia = vertexIndex(offset);
    const ib = vertexIndex(offset + 1);
    const ic = vertexIndex(offset + 2);
    a.fromBufferAttribute(positions, ia);
    b.fromBufferAttribute(positions, ib);
    c.fromBufferAttribute(positions, ic);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    normal.crossVectors(ab, ac);
    const twiceArea = normal.length();
    if (twiceArea < 1e-10) continue;
    const area = twiceArea * 0.5;
    normal.multiplyScalar(1 / twiceArea);

    // Canonicalize the sign so opposite STL winding maps to the same plane.
    if (normal.x < -1e-8 ||
        (Math.abs(normal.x) <= 1e-8 && normal.y < -1e-8) ||
        (Math.abs(normal.x) <= 1e-8 && Math.abs(normal.y) <= 1e-8 && normal.z < 0)) {
      normal.negate();
    }
    const qx = Math.round(normal.x / normalTolerance);
    const qy = Math.round(normal.y / normalTolerance);
    const qz = Math.round(normal.z / normalTolerance);
    const key = qx + ':' + qy + ':' + qz;
    let candidate = candidates.get(key);
    if (!candidate) {
      candidate = { area: 0, normal: new THREE.Vector3() };
      candidates.set(key, candidate);
    }
    candidate.area += area;
    candidate.normal.addScaledVector(normal, area);
  }

  const ranked = [...candidates.values()]
    .filter(item => item.normal.lengthSq() > 1e-12)
    .sort((left, right) => right.area - left.area)
    .slice(0, 40);

  let bestNormal = null;
  let bestContactArea = -1;
  const projectionTolerance = Math.max(
    0.02,
    (() => {
      geometry.computeBoundingBox();
      const size = new THREE.Vector3();
      geometry.boundingBox.getSize(size);
      return size.length() * 0.0001;
    })()
  );

  // Test both sides of each candidate plane. The winning direction is the
  // one whose lowest support plane contains the greatest real triangle area.
  for (const candidate of ranked) {
    const base = candidate.normal.clone().normalize();
    for (const sign of [1, -1]) {
      const axis = base.clone().multiplyScalar(sign);
      let minProjection = Infinity;
      for (let vertex = 0; vertex < positions.count; vertex++) {
        const projection =
          positions.getX(vertex) * axis.x +
          positions.getY(vertex) * axis.y +
          positions.getZ(vertex) * axis.z;
        if (projection < minProjection) minProjection = projection;
      }

      let contactArea = 0;
      for (let triangle = 0; triangle < triangleCount; triangle++) {
        const offset = triangle * 3;
        const ia = vertexIndex(offset);
        const ib = vertexIndex(offset + 1);
        const ic = vertexIndex(offset + 2);
        const ax = positions.getX(ia), ay = positions.getY(ia), az = positions.getZ(ia);
        const bx = positions.getX(ib), by = positions.getY(ib), bz = positions.getZ(ib);
        const cx = positions.getX(ic), cy = positions.getY(ic), cz = positions.getZ(ic);
        const pa = ax * axis.x + ay * axis.y + az * axis.z;
        const pb = bx * axis.x + by * axis.y + bz * axis.z;
        const pc = cx * axis.x + cy * axis.y + cz * axis.z;
        if (pa - minProjection > projectionTolerance ||
            pb - minProjection > projectionTolerance ||
            pc - minProjection > projectionTolerance) continue;
        ab.set(bx - ax, by - ay, bz - az);
        ac.set(cx - ax, cy - ay, cz - az);
        contactArea += ab.cross(ac).length() * 0.5;
      }

      if (contactArea > bestContactArea) {
        bestContactArea = contactArea;
        bestNormal = axis;
      }
    }
  }

  if (bestNormal && bestContactArea > 1e-8) {
    const rotation = new THREE.Quaternion().setFromUnitVectors(
      bestNormal,
      new THREE.Vector3(0, 0, 1)
    );
    geometry.applyQuaternion(rotation);
    geometry.userData.autoOrientation = 'maximum-contact-area';
    geometry.userData.baseFaceArea = bestContactArea;
  } else {
    geometry.userData.autoOrientation = 'fallback';
  }

  normalizeOnBed(geometry);
  return geometry;
}
async function splitConnectedComponents(sourceGeometry) {
  const positions = sourceGeometry.attributes.position;
  const triangleCount = Math.floor(positions.count / 3);
  if (triangleCount <= 0) throw new Error('파일에 출력 가능한 삼각형 데이터가 없습니다.');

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

  // Join triangles only when their geometry is physically connected.
  // STL duplicates vertices per face, so use a small spatial tolerance rather
  // than requiring byte-for-byte identical vertex coordinates.
  const contactTolerance = 0.05; // mm
  const cellSize = contactTolerance;
  const vertexBuckets = new Map();
  const exactOwners = new Map();
  const bucketKey = (x, y, z) => {
    const bx = Math.floor(x / cellSize);
    const by = Math.floor(y / cellSize);
    const bz = Math.floor(z / cellSize);
    return { bx, by, bz, key: bx + ',' + by + ',' + bz };
  };
  const nearbyOwners = (x, y, z, triangle) => {
    const { bx, by, bz } = bucketKey(x, y, z);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = vertexBuckets.get((bx + dx) + ',' + (by + dy) + ',' + (bz + dz));
          if (!bucket) continue;
          for (const vertex of bucket) {
            const ox = x - vertex.x, oy = y - vertex.y, oz = z - vertex.z;
            if (ox * ox + oy * oy + oz * oz <= contactTolerance * contactTolerance) {
              union(triangle, vertex.triangle);
            }
          }
        }
      }
    }
  };

  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const firstVertex = triangle * 3;
    for (let j = 0; j < 3; j++) {
      const index = firstVertex + j;
      const x = positions.getX(index);
      const y = positions.getY(index);
      const z = positions.getZ(index);
      const exactKey = x + ',' + y + ',' + z;
      const owner = exactOwners.get(exactKey);
      if (owner !== undefined) {
        union(triangle, owner);
        continue;
      }
      exactOwners.set(exactKey, triangle);
      nearbyOwners(x, y, z, triangle);
      const { key } = bucketKey(x, y, z);
      if (!vertexBuckets.has(key)) vertexBuckets.set(key, []);
      vertexBuckets.get(key).push({ x, y, z, triangle });
    }
    // Yield periodically so the browser can paint the loader and process UI events.
    if ((triangle + 1) % 1200 === 0 || triangle + 1 === triangleCount) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }

  const groups = new Map();
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const root = find(triangle);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(triangle);
    if ((triangle + 1) % 1200 === 0 || triangle + 1 === triangleCount) {
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }

  return { triangleCount, groups: [...groups.values()] };
}

async function materializeConnectedComponents(sourceGeometry, detected, onProgress = null) {
  const positions = sourceGeometry.attributes.position;
  const components = [];
  let completed = 0;
  for (const triangleIds of detected.groups) {
    const data = new Float32Array(triangleIds.length * 9);
    let target = 0;
    for (const triangle of triangleIds) {
      const start = triangle * 3;
      for (let j = 0; j < 3; j++) {
        data[target++] = positions.getX(start + j);
        data[target++] = positions.getY(start + j);
        data[target++] = positions.getZ(start + j);
      }
      if ((++completed % 1200) === 0) {
        onProgress?.(completed, detected.triangleCount);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    const component = new THREE.BufferGeometry();
    component.setAttribute('position', new THREE.BufferAttribute(data, 3));
    component.computeVertexNormals();
    component.computeBoundingBox();
    components.push(component);
  }
  // Larger shells are emitted first. Triangle count is a cheap, stable proxy
  // that avoids rescanning every triangle to calculate volume just for sorting.
  components.sort((a, b) => b.attributes.position.count - a.attributes.position.count);
  return components;
}

function calculateSurfaceArea(geometry) {
  const p = geometry.attributes.position, values = p.array, stride = p.itemSize;
  let area = 0;
  for (let i = 0; i < p.count; i += 3) {
    const a = i * stride, b = (i + 1) * stride, c = (i + 2) * stride;
    const abx = values[b] - values[a], aby = values[b + 1] - values[a + 1], abz = values[b + 2] - values[a + 2];
    const acx = values[c] - values[a], acy = values[c + 1] - values[a + 1], acz = values[c + 2] - values[a + 2];
    area += Math.hypot(aby * acz - abz * acy, abz * acx - abx * acz, abx * acy - aby * acx) / 2;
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

function makeThumbnail(geometry, colorHex = '#c4c8ce') {
  const width = 161, height = 117, pixelRatio = 1;
  const canvas = document.createElement('canvas');
  canvas.width = width * pixelRatio;
  canvas.height = height * pixelRatio;
  const ctx = canvas.getContext('2d');
  if (!renderer || !ctx || !geometry?.attributes?.position?.count) return canvas.toDataURL('image/png');

  // Use a sampled mesh for thumbnails; the full model remains untouched in the viewer.
  let thumbnailGeometry = null, renderGeometry = geometry;
  const sourcePosition = geometry.attributes.position;
  const sourceIndices = geometry.index;
  const sourceTriangles = Math.floor((sourceIndices?.count || sourcePosition.count) / 3);
  const maxThumbnailTriangles = 5000;
  if (sourceTriangles > maxThumbnailTriangles) {
    const sampled = new Float32Array(maxThumbnailTriangles * 9);
    const stride = sourceTriangles / maxThumbnailTriangles;
    let offset = 0;
    for (let triangle = 0; triangle < maxThumbnailTriangles; triangle++) {
      const first = Math.floor(triangle * stride) * 3;
      for (let vertex = 0; vertex < 3; vertex++) {
        const sourceVertex = sourceIndices ? sourceIndices.getX(first + vertex) : first + vertex;
        sampled[offset++] = sourcePosition.getX(sourceVertex);
        sampled[offset++] = sourcePosition.getY(sourceVertex);
        sampled[offset++] = sourcePosition.getZ(sourceVertex);
      }
    }
    thumbnailGeometry = new THREE.BufferGeometry();
    thumbnailGeometry.setAttribute('position', new THREE.BufferAttribute(sampled, 3));
    thumbnailGeometry.computeVertexNormals();
    thumbnailGeometry.computeBoundingBox();
    thumbnailGeometry.computeBoundingSphere();
    renderGeometry = thumbnailGeometry;
  }

  const { box } = geometryBounds(geometry);
  const center = new THREE.Vector3();
  box.getCenter(center);
  geometry.computeBoundingSphere();
  const radius = Math.max(geometry.boundingSphere?.radius || 1, 1);
  const target = new THREE.WebGLRenderTarget(canvas.width, canvas.height, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
    samples: 0
  });
  target.texture.colorSpace = THREE.SRGBColorSpace;

  const previewScene = new THREE.Scene();
  previewScene.add(new THREE.HemisphereLight(0xffffff, 0x596273, 2.0));
  const key = new THREE.DirectionalLight(0xffffff, 2.3);
  key.position.set(2, -3, 4);
  previewScene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.8);
  fill.position.set(-3, 2, 2);
  previewScene.add(fill);

  const previewMaterial = new THREE.MeshStandardMaterial({
    color: colorHex || '#c4c8ce',
    metalness: 0.04,
    roughness: 0.68,
    side: THREE.DoubleSide
  });
  const previewMesh = new THREE.Mesh(renderGeometry, previewMaterial);
  previewScene.add(previewMesh);

  const previewCamera = new THREE.PerspectiveCamera(34, width / height, Math.max(0.01, radius / 1000), radius * 20);
  previewCamera.up.set(0, 0, 1);
  const direction = modelFitDirection?.clone?.() || new THREE.Vector3(1, -1.2, 0.9).normalize();
  previewCamera.position.copy(center).addScaledVector(direction, radius * 3.3);
  previewCamera.lookAt(center);
  previewCamera.updateProjectionMatrix();

  const previousTarget = renderer.getRenderTarget();
  const previousColor = renderer.getClearColor(new THREE.Color()).clone();
  const previousAlpha = renderer.getClearAlpha();
  const previousToneMapping = renderer.toneMapping;
  try {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setClearColor(0xffffff, 0);
    renderer.setRenderTarget(target);
    renderer.clear(true, true, true);
    renderer.render(previewScene, previewCamera);
    const pixels = new Uint8Array(canvas.width * canvas.height * 4);
    renderer.readRenderTargetPixels(target, 0, 0, canvas.width, canvas.height, pixels);
    const image = ctx.createImageData(canvas.width, canvas.height);
    for (let y = 0; y < canvas.height; y++) {
      const sourceStart = (canvas.height - 1 - y) * canvas.width * 4;
      image.data.set(pixels.subarray(sourceStart, sourceStart + canvas.width * 4), y * canvas.width * 4);
    }
    ctx.putImageData(image, 0, 0);
  } finally {
    renderer.setRenderTarget(previousTarget);
    renderer.setClearColor(previousColor, previousAlpha);
    renderer.toneMapping = previousToneMapping;
    target.dispose();
    previewMaterial.dispose();
    thumbnailGeometry?.dispose();
  }
  return canvas.toDataURL('image/png');
}
function geometryFingerprint(geometry) {
  const positions = geometry?.attributes?.position?.array;
  if (!positions) throw new Error('모델의 정점 데이터를 찾을 수 없습니다.');
  const bytes = new Uint8Array(positions.buffer, positions.byteOffset, positions.byteLength);
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 16777619);
  return `${positions.length}:${(hash >>> 0).toString(16)}`;
}

function toBinarySTL(geometry) {
  const p = geometry.attributes.position;
  const positions = p.array;
  const triangleCount = Math.floor(p.count / 3);
  const buffer = new ArrayBuffer(84 + triangleCount * 50);
  const view = new DataView(buffer);
  const header = new TextEncoder().encode('SLICER QUOTE - AUTO ORIENTED STL');
  new Uint8Array(buffer, 0, header.length).set(header);
  view.setUint32(80, triangleCount, true);
  let offset = 84;

  // Avoid allocating THREE.Vector3 objects for every triangle. High-poly STL
  // files can contain millions of vertices, making per-triangle allocation costly.
  for (let i = 0; i + 8 < positions.length; i += 9) {
    const ax = positions[i], ay = positions[i + 1], az = positions[i + 2];
    const bx = positions[i + 3], by = positions[i + 4], bz = positions[i + 5];
    const cx = positions[i + 6], cy = positions[i + 7], cz = positions[i + 8];
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const length = Math.hypot(nx, ny, nz) || 1;
    view.setFloat32(offset, nx / length, true); offset += 4;
    view.setFloat32(offset, ny / length, true); offset += 4;
    view.setFloat32(offset, nz / length, true); offset += 4;
    view.setFloat32(offset, ax, true); offset += 4;
    view.setFloat32(offset, ay, true); offset += 4;
    view.setFloat32(offset, az, true); offset += 4;
    view.setFloat32(offset, bx, true); offset += 4;
    view.setFloat32(offset, by, true); offset += 4;
    view.setFloat32(offset, bz, true); offset += 4;
    view.setFloat32(offset, cx, true); offset += 4;
    view.setFloat32(offset, cy, true); offset += 4;
    view.setFloat32(offset, cz, true); offset += 4;
    view.setUint16(offset, 0, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}

function fitCamera() {
 if (!camera || !orbitControls || !activeMesh) return;
 activeMesh.geometry.computeBoundingSphere();
 const sphere = activeMesh.geometry.boundingSphere;
 const target = sphere.center.clone();
 const verticalFov = THREE.MathUtils.degToRad(camera.fov);
 const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * Math.max(camera.aspect, 0.01));
 const limitingFov = Math.min(verticalFov, horizontalFov);
 // Keep the model occupying about 80% of the available viewer frame.
 modelFitDistance = Math.max(sphere.radius, 1) / Math.sin(limitingFov / 2) / 0.8;
 camera.up.set(0, 0, 1);
 camera.position.copy(target).addScaledVector(modelFitDirection, modelFitDistance);
 camera.near = Math.max(0.01, modelFitDistance / 1000);
 camera.far = modelFitDistance * 100;
 camera.updateProjectionMatrix();
 orbitControls.target.copy(target);
 orbitControls.minDistance = Math.max(1, modelFitDistance * 0.08);
 orbitControls.maxDistance = modelFitDistance * 8;
 orbitControls.update();
 const slider = stage?.querySelector('#viewerZoom');
 if (slider) { slider.value = '100'; slider.dispatchEvent(new Event('zoomreset')); }
}

function isWithinBuildVolume(g){const s=geometryBounds(g).size,m=getMachineConfig();return s.x<=m.bedX+.01&&s.y<=m.bedY+.01&&s.z<=m.bedZ+.01;}
function applyScaleToPart(p,refresh=true){const n=p.baseGeometry.clone(),v=p.scalePercent||{x:100,y:100,z:100};n.scale(v.x/100,v.y/100,v.z/100);n.computeBoundingBox();n.computeVertexNormals();if(p.geometry&&p.geometry!==p.baseGeometry)p.geometry.dispose();p.geometry=n;p.thumbnail=makeThumbnail(n);p.volume=calculateVolume(n);p.surfaceArea=calculateSurfaceArea(n);p.quote=null;p.quoteError=null;if(refresh&&p.id===activePartId)renderActivePart();updateViewerOverlay();invalidateQuotes();}
function splitSelectedPart(axis,cutValue){
 const source=getSelectedPart();if(!source)return;
 const bounds=geometryBounds(source.geometry),coord=axis;
 const min=bounds.box.min[coord],max=bounds.box.max[coord];
 const cut=Number.isFinite(Number(cutValue))?Number(cutValue):(min+max)/2;
 const position=source.geometry.attributes.position;
 const epsilon=Math.max(1e-7,Math.max(bounds.size.x,bounds.size.y,bounds.size.z)*1e-7);
 const pointKey=p=>[p.x,p.y,p.z].map(v=>Math.round(v/epsilon)).join(',');
 const samePoint=(a,b)=>a.distanceToSquared(b)<=epsilon*epsilon;
 const sides=[[],[]],segments=[];
 const addUnique=(list,p)=>{if(!list.some(q=>samePoint(q,p)))list.push(p);};
 const interpolate=(a,b,da,db)=>a.clone().lerp(b,da/(da-db));
 for(let i=0;i<position.count;i+=3){
  const tri=[0,1,2].map(j=>new THREE.Vector3().fromBufferAttribute(position,i+j));
  const distances=tri.map(p=>p[coord]-cut);
  const hits=[];
  for(let j=0;j<3;j++){
   const a=tri[j],b=tri[(j+1)%3],da=distances[j],db=distances[(j+1)%3];
   if(Math.abs(da)<=epsilon)addUnique(hits,a.clone());
   if((da < -epsilon && db > epsilon)||(da > epsilon && db < -epsilon))addUnique(hits,interpolate(a,b,da,db));
  }
  if(hits.length>2){
   let pair=[hits[0],hits[1]],longest=-1;
   for(let a=0;a<hits.length;a++)for(let b=a+1;b<hits.length;b++){const d=hits[a].distanceToSquared(hits[b]);if(d>longest){longest=d;pair=[hits[a],hits[b]];}}
   hits.splice(0,hits.length,...pair);
  }
  if(hits.length===2&&!samePoint(hits[0],hits[1]))segments.push(hits);
  for(let side=0;side<2;side++){
   const sign=side===0?1:-1;
   let poly=[];
   for(let j=0;j<3;j++){
    const a=tri[j],b=tri[(j+1)%3],da=sign*distances[j],db=sign*distances[(j+1)%3];
    const insideA=da<=epsilon,insideB=db<=epsilon;
    if(insideA)poly.push(a);
    if(insideA!==insideB)poly.push(interpolate(a,b,da,db));
   }
   const clean=[];
   for(const p of poly)if(!clean.length||!samePoint(clean[clean.length-1],p))clean.push(p);
   if(clean.length>2&&samePoint(clean[0],clean[clean.length-1]))clean.pop();
   for(let j=1;j+1<clean.length;j++)sides[side].push(...clean[0].toArray(),...clean[j].toArray(),...clean[j+1].toArray());
  }
 }
 // Reconstruct every closed contour from triangle/plane intersection segments.
 const nodes=new Map(),edges=[],edgeIdsByNode=new Map();
 const getNode=p=>{const key=pointKey(p);if(!nodes.has(key))nodes.set(key,{key,p:p.clone(),links:[]});return nodes.get(key);};
 for(const [a,b] of segments){
  const na=getNode(a),nb=getNode(b);if(na===nb)continue;
  if(na.links.includes(nb))continue;
  na.links.push(nb);nb.links.push(na);
  const edgeId=edges.length;edges.push([na,nb]);
  if(!edgeIdsByNode.has(na))edgeIdsByNode.set(na,[]);edgeIdsByNode.get(na).push(edgeId);
  if(!edgeIdsByNode.has(nb))edgeIdsByNode.set(nb,[]);edgeIdsByNode.get(nb).push(edgeId);
 }
 if(!edges.length){setStatus('절단면이 모델과 교차하지 않습니다. 절단 위치를 다시 선택해주세요.','error');return;}
 const unused=new Set(edges.map((_,index)=>index)),loops=[];
 while(unused.size){
  const firstId=unused.values().next().value;unused.delete(firstId);
  const firstEdge=edges[firstId],loop=[firstEdge[0]],startNode=firstEdge[0];let previous=firstEdge[0],current=firstEdge[1],guard=0;
  while(current!==startNode&&guard++<=edges.length+2){
   loop.push(current);
   const nextEdgeId=(edgeIdsByNode.get(current)||[]).find(id=>unused.has(id));
   if(nextEdgeId===undefined)break;
   unused.delete(nextEdgeId);
   const nextEdge=edges[nextEdgeId],next=nextEdge[0]===current?nextEdge[1]:nextEdge[0];
   previous=current;current=next;
  }
  if(current!==startNode||loop.length<3||loop.some(node=>node.links.length!==2)){
   setStatus('절단면의 윤곽을 닫을 수 없습니다. 원본 모델은 유지했습니다. 메시가 손상되었거나 열린 형상일 수 있습니다.','error');return;
  }
  loops.push(loop.map(node=>node.p));
 }
 const project=p=>axis==='x'?new THREE.Vector2(p.y,p.z):axis==='y'?new THREE.Vector2(p.x,p.z):new THREE.Vector2(p.x,p.y);
 const contours=loops.map(points=>({points,flat:points.map(project)}));
 const area=poly=>{let a=0;for(let i=0;i<poly.length;i++){const p=poly[i],q=poly[(i+1)%poly.length];a+=p.x*q.y-q.x*p.y;}return a/2;};
 const contains=(poly,p)=>{let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if(((a.y>p.y)!==(b.y>p.y))&&(p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x))inside=!inside;}return inside;};
 contours.forEach(c=>{c.parent=null;c.depth=0;c.absArea=Math.abs(area(c.flat));});
 contours.forEach(c=>{let parent=null;for(const other of contours){if(other===c||other.absArea<=c.absArea)continue;if(contains(other.flat,c.flat[0])&&(!parent||other.absArea<parent.absArea))parent=other;}c.parent=parent;});
 contours.forEach(c=>{let p=c.parent;while(p){c.depth++;p=p.parent;}});
 for(const outer of contours.filter(c=>c.depth%2===0)){
  const holes=contours.filter(c=>c.parent===outer&&c.depth===outer.depth+1);
  const shapePoints=outer.flat, holePoints=holes.map(h=>h.flat);
  const triangles=THREE.ShapeUtils.triangulateShape(shapePoints.map(p=>p.clone()),holePoints.map(h=>h.map(p=>p.clone())));
  const flat=[...shapePoints,...holePoints.flat()];
  for(const face of triangles){
   const points=face.map(index=>{const p=flat[index];const xyz=axis==='x'?new THREE.Vector3(cut,p.x,p.y):axis==='y'?new THREE.Vector3(p.x,cut,p.y):new THREE.Vector3(p.x,p.y,cut);return xyz;});
   const normal=new THREE.Vector3().subVectors(points[1],points[0]).cross(new THREE.Vector3().subVectors(points[2],points[0]));
   const desired=new THREE.Vector3(axis==='x'?1:0,axis==='y'?1:0,axis==='z'?1:0);
   if((normal.dot(desired)>0)!==(outer.depth%2===0)) [points[1],points[2]]=[points[2],points[1]];
   for(let side=0;side<2;side++){
    const outward=side===0?desired:desired.clone().negate();
    const ordered=points.map(p=>p.clone());
    const n=new THREE.Vector3().subVectors(ordered[1],ordered[0]).cross(new THREE.Vector3().subVectors(ordered[2],ordered[0]));
    if(n.dot(outward)<0)[ordered[1],ordered[2]]=[ordered[2],ordered[1]];
    sides[side].push(...ordered.flatMap(p=>p.toArray()));
   }
  }
 }
 const results=[];
 for(let side=0;side<2;side++){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(sides[side],3));
  g.computeVertexNormals();
  if(!g.attributes.position||g.attributes.position.count<9){g.dispose();results.forEach(x=>x.dispose());setStatus('분할 결과가 유효하지 않아 원본 모델을 유지했습니다.','error');return;}
  normalizeOnBed(g);results.push(g);
 }
 const index=parts.indexOf(source);
 if(index<0){results.forEach(g=>g.dispose());return;}
 source.geometry.dispose();source.baseGeometry.dispose();source.originalGeometry.dispose();parts.splice(index,1);
 results.forEach((g,i)=>{const part={...source,id:nextPartId++,name:source.name+' · '+(i===0?'분할 A':'분할 B'),geometry:g,baseGeometry:g.clone(),originalGeometry:g.clone(),scalePercent:{x:100,y:100,z:100},uniformScale:true,thumbnail:makeThumbnail(g),volume:calculateVolume(g),surfaceArea:calculateSurfaceArea(g),quote:null,quoteError:null};parts.splice(index+i,0,part);});
 activePartId=parts[index].id;renderActivePart();renderQuoteList();updateFileMeta();invalidateQuotes();setStatus('모델을 '+axis.toUpperCase()+' 방향으로 분할했습니다. 절단면을 확인한 뒤 견적을 확인하세요.','success');
}
function createViewerOverlay(){
 viewerOverlay=document.createElement('div');viewerOverlay.className='viewer-overlay';
 const list=document.createElement('div');list.id='viewerModelList';list.className='viewer-model-list';viewerOverlay.append(list);
 const warning=document.createElement('div');warning.hidden=true;warning.className='viewer-overlimit-warning';warning.id='viewerOverlimitWarning';warning.textContent='최대 출력 사이즈 초과 · 모델을 축소하거나 분할해 주세요.';stage.append(warning);
 const actions=document.createElement('div');actions.className='viewer-actions';
 const toggle=document.createElement('button');toggle.type='button';toggle.id='scaleToggle';toggle.textContent='모델 사이즈 변경';actions.append(toggle);viewerOverlay.append(actions);
 const panel=document.createElement('div');panel.id='viewerScale';panel.className='viewer-scale';
 panel.innerHTML='<div class="viewer-scale-head"><div><b>모델 크기 조정</b><small class="scale-guidance">최대사이즈 초과 시 분할해서 출력하세요.</small></div><button type="button" id="scaleClose">×</button></div><div class="scale-grid"><span>스케일</span><input id="scaleX" type="number" min="1" max="500" step="1"><input id="scaleY" type="number" min="1" max="500" step="1"><input id="scaleZ" type="number" min="1" max="500" step="1"><small>%</small><span>사이즈</span><input id="sizeX" type="number" min=".01" step=".01"><input id="sizeY" type="number" min=".01" step=".01"><input id="sizeZ" type="number" min=".01" step=".01"><small>mm</small></div><label class="uniform-toggle"><input id="uniformScale" type="checkbox" checked> 균일한 스케일</label>';
 viewerOverlay.append(panel);
 const splitButton=document.createElement('button');splitButton.type='button';splitButton.id='splitToggle';splitButton.className='viewer-split-toggle';splitButton.textContent='모델 자르기';actions.append(splitButton);
 const splitPanel=document.createElement('div');splitPanel.id='viewerSplit';splitPanel.className='viewer-split';
 splitPanel.innerHTML='<b>절단 방향 선택</b><p>방향을 선택한 뒤 잘라질 위치를 지정하세요.</p><div class="split-axis-grid">'+
 '<button type="button" data-split-axis="x"><svg viewBox="0 0 64 54" aria-hidden="true"><path d="M8 17 32 5 56 17 32 30Z M8 17V43L32 53V30 M56 17V43L32 53" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M20 11 44 23 44 47 20 35Z" fill="#f59e0b" fill-opacity=".5" stroke="#f59e0b" stroke-width="2"/></svg><span>X 방향</span></button>'+
 '<button type="button" data-split-axis="y"><svg viewBox="0 0 64 54" aria-hidden="true"><path d="M8 17 32 5 56 17 32 30Z M8 17V43L32 53V30 M56 17V43L32 53" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 17 32 30 32 53 8 43Z" fill="#f59e0b" fill-opacity=".5" stroke="#f59e0b" stroke-width="2"/></svg><span>Y 방향</span></button>'+
 '<button type="button" data-split-axis="z"><svg viewBox="0 0 64 54" aria-hidden="true"><path d="M8 17 32 5 56 17 32 30Z M8 17V43L32 53V30 M56 17V43L32 53" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 17 32 5 56 17 32 30Z" fill="#f59e0b" fill-opacity=".5" stroke="#f59e0b" stroke-width="2"/></svg><span>Z 방향</span></button></div>'+
 '<div class="split-position" hidden><label>잘라질 위치를 선택해주세요.<input id="splitPosition" type="range" min="0" max="100" value="50" step=".1"></label><div class="split-readout"><span id="splitPositionValue">0.0 mm</span><button type="button" id="splitConfirm">확정 분할</button></div></div><small>좀 더 복잡한 분할의 경우 별도로 문의해주세요.</small>';viewerOverlay.append(splitPanel);
 if(window.matchMedia('(max-width:760px)').matches){const viewerPanel=document.querySelector('.viewer-panel');const toolbar=viewerPanel?.querySelector('.viewer-toolbar');if(viewerPanel){viewerPanel.insertBefore(panel,toolbar||null);viewerPanel.insertBefore(splitPanel,toolbar||null);}}
 let splitPlane=null,splitAxis=null,splitCut=0;
 const removeSplitPlane=()=>{if(splitPlane){scene.remove(splitPlane);splitPlane.geometry.dispose();splitPlane.material.dispose();splitPlane=null;}};
 const showSplitPlane=axis=>{const part=getSelectedPart();if(!part)return;removeSplitPlane();splitAxis=axis;const b=geometryBounds(part.geometry),min=b.box.min[axis],max=b.box.max[axis];splitCut=(min+max)/2;const size=b.size;const planeDimensions=axis==='x'?{width:size.z*2,height:size.y*2}:axis==='y'?{width:size.x*2,height:size.z*2}:{width:size.x*2,height:size.y*2};const planeGeo=new THREE.PlaneGeometry(planeDimensions.width,planeDimensions.height);splitPlane=new THREE.Mesh(planeGeo,new THREE.MeshBasicMaterial({color:0xffa629,transparent:true,opacity:.34,side:THREE.DoubleSide,depthWrite:false}));if(axis==='x'){splitPlane.rotation.y=Math.PI/2;splitPlane.position.set(splitCut,(b.box.min.y+b.box.max.y)/2,(b.box.min.z+b.box.max.z)/2);}else if(axis==='y'){splitPlane.rotation.x=Math.PI/2;splitPlane.position.set((b.box.min.x+b.box.max.x)/2,splitCut,(b.box.min.z+b.box.max.z)/2);}else{splitPlane.position.set((b.box.min.x+b.box.max.x)/2,(b.box.min.y+b.box.max.y)/2,splitCut);}scene.add(splitPlane);const range=splitPanel.querySelector('#splitPosition');range.min=(min+0.01).toFixed(3);range.max=(max-0.01).toFixed(3);range.value=splitCut;splitPanel.querySelector('#splitPositionValue').textContent=splitCut.toFixed(1)+' mm';splitPanel.querySelector('.split-position').hidden=false;splitPanel.querySelectorAll('[data-split-axis]').forEach(btn=>btn.classList.toggle('active',btn.dataset.splitAxis===axis));};
 splitPanel.querySelectorAll('[data-split-axis]').forEach(button=>button.addEventListener('click',()=>showSplitPlane(button.dataset.splitAxis)));
 splitPanel.querySelector('#splitPosition').addEventListener('input',e=>{splitCut=Number(e.target.value);if(splitPlane){if(splitAxis==='x')splitPlane.position.x=splitCut;else if(splitAxis==='y')splitPlane.position.y=splitCut;else splitPlane.position.z=splitCut;}splitPanel.querySelector('#splitPositionValue').textContent=splitCut.toFixed(1)+' mm';});
 splitPanel.querySelector('#splitConfirm').addEventListener('click',()=>{const axis=splitAxis,cut=splitCut;removeSplitPlane();splitPanel.classList.remove('open');splitSelectedPart(axis,cut);});

 const viewTools=document.createElement('div');viewTools.className='viewer-view-tools';viewTools.innerHTML='<button type="button" class="viewer-zoom-plus" aria-label="확대">＋</button><input id="viewerZoom" class="viewer-zoom-slider" type="range" min="60" max="160" step="2" value="100" aria-label="화면 확대 및 축소"><button type="button" class="viewer-zoom-minus" aria-label="축소">−</button><button type="button" id="viewerCenter" class="viewer-center-button">모델 가운데로 보기</button>';
 stage.append(viewTools);
 viewTools.querySelectorAll('button,input').forEach(control=>control.disabled=true);
 const zoomSlider=viewTools.querySelector('#viewerZoom');
 let currentZoom=100;
 zoomSlider.addEventListener('zoomreset',()=>{currentZoom=100;});
 const setZoom=value=>{
  const next=Math.max(60,Math.min(160,Number(value)||100));
  const previous=currentZoom;
  zoomSlider.value=String(next);
  if(!activeMesh||!orbitControls){currentZoom=next;return;}
  const offset=camera.position.clone().sub(orbitControls.target);
  const distance=offset.length();
  if(!distance)return;
  camera.position.copy(orbitControls.target).addScaledVector(offset.normalize(),distance*previous/next);
  currentZoom=next;
  orbitControls.update();
 };
 viewTools.querySelector('.viewer-zoom-plus').addEventListener('click',()=>setZoom(currentZoom+4));
 viewTools.querySelector('.viewer-zoom-minus').addEventListener('click',()=>setZoom(currentZoom-4));
 zoomSlider.addEventListener('input',event=>setZoom(event.target.value));
 zoomSlider.addEventListener('change',event=>setZoom(event.target.value));
 viewTools.querySelector('#viewerCenter').addEventListener('click',()=>{if(activeMesh)fitCamera();});
 zoomSlider.addEventListener('wheel',event=>{if(!activeMesh)return;event.preventDefault();event.stopPropagation();const current=Number(zoomSlider.value)||100;setZoom(current+(event.deltaY<0?2:-2));},{passive:false});
 const updateViewTools=()=>{viewTools.querySelectorAll('button,input').forEach(control=>control.disabled=!activeMesh);};
 viewTools.dataset.updateDisabled='true';
 window.addEventListener('slicer-viewer-model-change',updateViewTools);
 stage.append(viewerOverlay);
 toggle.onclick=()=>{panel.classList.toggle('open');splitPanel.classList.remove('open');};panel.querySelector('#scaleClose').onclick=()=>panel.classList.remove('open');
 splitButton.onclick=()=>{splitPanel.classList.toggle('open');panel.classList.remove('open');if(!splitPanel.classList.contains('open')){if(splitPlane){scene.remove(splitPlane);splitPlane.geometry.dispose();splitPlane.material.dispose();splitPlane=null;}splitPanel.querySelector('.split-position').hidden=true;}};
 panel.querySelector('#uniformScale').onchange=e=>{const p=getSelectedPart();if(p)p.uniformScale=e.target.checked;};
 for(const a of ['X','Y','Z']){panel.querySelector('#scale'+a).onchange=e=>changeScale(a,e.target.value,false);panel.querySelector('#size'+a).onchange=e=>changeScale(a,e.target.value,true);}
 updateViewerOverlay();
}
function changeScale(axis,value,isSize){const p=getSelectedPart();if(!p)return;const k=axis.toLowerCase(),n=Math.max(.01,Number(value)||1),base=geometryBounds(p.baseGeometry).size,current=geometryBounds(p.geometry).size;const percent=isSize?n/base[k]*100:n;if(isSize&&p.uniformScale){const ratio=n/current[k];for(const a of ['x','y','z'])p.scalePercent[a]=(p.scalePercent[a]||100)*ratio;}else if(p.uniformScale){for(const a of ['x','y','z'])p.scalePercent[a]=percent;}else p.scalePercent[k]=percent;applyScaleToPart(p);}
function updateViewerModelInfo(part){
  if(!modelInfo)return;
  modelInfo.replaceChildren();
  if(!part){modelInfo.textContent='모델 없음';return;}
  const size=geometryBounds(part.geometry).size,machine=getMachineConfig();
  const lines=[
    '출력 가능 영역: '+machine.bedX+' × '+machine.bedY+' × '+machine.bedZ+' mm',
    '파일명: '+part.fileName,
    '모델 크기: '+formatNumber(size.x)+' × '+formatNumber(size.y)+' × '+formatNumber(size.z)+' mm'
  ];
  modelInfo.classList.toggle('model-over-limit',!isWithinBuildVolume(part.geometry));
  lines.forEach((value,index)=>{const line=document.createElement('span');line.className='model-info-line model-info-line-'+(index+1);line.textContent=value;modelInfo.append(line);});
}
function updateViewerOverlay(){
 if(!viewerOverlay)return;
 const anyPartOverLimit=parts.some(p=>!isWithinBuildVolume(p.geometry));const warning=document.getElementById('viewerOverlimitWarning');if(warning)warning.hidden=!anyPartOverLimit;
 const list=viewerOverlay.querySelector('#viewerModelList');list.replaceChildren();
 for(const [index,p] of parts.entries()){
  p.thumbnail=makeThumbnail(p.geometry,p.options?.colorHex||'#c4c8ce');
  const b=document.createElement('button');b.type='button';b.className='viewer-model-chip'+(p.id===activePartId?' active':'')+(parts.length>1?' numbered':'');
  if(parts.length>1){const badge=document.createElement('b');badge.className='viewer-model-index';badge.textContent=String(index+1).padStart(2,'0');badge.setAttribute('aria-hidden','true');b.append(badge);}
  const im=document.createElement('img');im.src=p.thumbnail;im.alt='';
  const n=document.createElement('span');n.textContent=p.name;b.append(im,n);
  const remove=document.createElement('span');remove.className='viewer-chip-remove';remove.textContent='×';remove.setAttribute('role','button');remove.setAttribute('aria-label',p.name+' 제거');remove.tabIndex=0;remove.addEventListener('click',event=>{event.stopPropagation();removePart(p.id);});remove.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();removePart(p.id);}});b.append(remove);
  b.setAttribute('aria-label',(parts.length>1?'모델 '+(index+1)+', ':'')+p.name);
  b.onclick=()=>{activePartId=p.id;renderActivePart();renderQuoteList();};list.append(b);
 }
 const p=getSelectedPart();if(!p){updateViewerModelInfo(null);return;}
 const sz=geometryBounds(p.geometry).size;
 for(const a of ['X','Y','Z']){const k=a.toLowerCase();document.getElementById('scale'+a).value=(p.scalePercent[k]||100).toFixed(1);document.getElementById('size'+a).value=sz[k].toFixed(2);}
 document.getElementById('uniformScale').checked=!!p.uniformScale;
 updateViewerModelInfo(p);
 const overLimit=viewerOverlay?.querySelector('#viewerOverlimitWarning');if(overLimit)overLimit.hidden=!p||isWithinBuildVolume(p.geometry);
 updateQuoteButton();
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
    const overLimit=viewerOverlay?.querySelector('#viewerOverlimitWarning');if(overLimit)overLimit.hidden=true;
    modelFitDistance = 0;
    stage.querySelectorAll('.viewer-view-tools button,.viewer-view-tools input').forEach(control=>control.disabled=true);
    modelInfo.textContent = '모델 없음';
    emptyDrop.hidden = false;
    document.querySelectorAll('.orientation-tools button').forEach(button => button.disabled = true);
    updateViewerOverlay();
    return;
  }

  emptyDrop.hidden = true;
  const selectedColor = part.options?.colorHex || readOptions().colorHex || '#c4c8ce';
  activeMesh = new THREE.Mesh(
    part.geometry,
    new THREE.MeshStandardMaterial({ color: selectedColor, metalness: 0.08, roughness: 0.62 })
  );
  scene.add(activeMesh);
  activeMesh.rotation.set(0, 0, 0);
  fitCamera();
  stage.querySelectorAll('.viewer-view-tools button,.viewer-view-tools input').forEach(control=>control.disabled=false);
  updateViewerOverlay();

  updateViewerModelInfo(part);
  document.querySelectorAll('.orientation-tools button').forEach(button => button.disabled = false);
  document.querySelector('#autoOrient').classList.toggle('active', part.orientationMode === 'auto');
  document.querySelectorAll('.rotate-button').forEach(button => button.classList.toggle('active', part.orientationMode === 'manual'));
}

function readOptions() {
  const qty = Math.max(1, Math.min(999, Number(document.querySelector('#quantity').value) || 1));
  const colorSelect = document.querySelector('#color');
  return {
    method: document.querySelector('#method').value,
    material: document.querySelector('#material').value,
    color: colorSelect.value,
    colorHex: colorSelect.selectedOptions[0]?.dataset.hex || '#FFFFFF',
    colorNote: colorSelect.value === '기타' ? (document.querySelector('#colorNote')?.value || '').trim() : '',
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
    TPU: numberFrom('#rateTPU', 100),
    machineRate: numberFrom('#machineRate', 3000),
    setupFee: numberFrom('#setupFee', 1000),
    supportBaseFee: numberFrom('#supportBaseFee', 500),
    supportRate: numberFrom('#supportRate', 20),
    minimumFee: numberFrom('#minimumFee', 3000),
  };
}

function numberFrom(selector, fallback) {
  const value = Number(document.querySelector(selector).value);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function optionFingerprint(options, rates) {
  return JSON.stringify({ options, rates, machine: getMachineConfig(), activeIds: parts.map(part => part.id) });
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
  for (const part of parts) {
    part.quote = null;
    part.quoteError = null;
  }
  renderQuoteList();
}

function updateQuoteButton() {
  const oversized=parts.some(p=>!isWithinBuildVolume(p.geometry));
  quoteButton.disabled=busy||parts.length===0||oversized;
  if(oversized&&!busy)setStatus('출력 영역 초과 모델이 있습니다. 크기를 축소하거나 분할해 주세요.','error');
  quoteButton.textContent = busy ? '견적 확인 중…' : '견적 확인';
}

function editPartOption(part, key, chip, requiresSlice) {
  const source = document.querySelector('#' + key);
  if (!source) return;
  const current = part.options || part.quote?.options || readOptions();
  if (key === 'quantity') {
    const select = document.createElement('select');
    select.className = 'option-inline-select option-quantity-select';
    for (let quantity = 1; quantity <= 100; quantity++) {
      const option = document.createElement('option');
      option.value = String(quantity);
      option.textContent = String(quantity) + '개';
      select.append(option);
    }
    select.value = String(Math.max(1, Math.min(100, Number(current.quantity) || 1)));
    chip.replaceWith(select);
    select.focus();
    let applied = false;
    const apply = () => {
      if (applied) return;
      applied = true;
      const next = Math.max(1, Math.min(100, Number(select.value) || 1));
      select.replaceWith(chip);
      part.options = { ...current, quantity: next };
      if (part.quote) {
        const rates = getRates();
        const price = calculatePrice(part.quote, part.options, rates);
        Object.assign(part.quote, price, { options: { ...part.options } });
      }
      renderQuoteList();
    };
    select.addEventListener('change', apply, { once: true });
    return;
  }
  if (key === 'color') {
    const palette=[...source.options].map(option=>({value:option.value,hex:option.dataset.hex||'#999999'}));
    const menu=document.createElement('div');menu.className='option-inline-color-menu';menu.setAttribute('role','listbox');menu.setAttribute('aria-label','색상 선택');
    palette.forEach(entry=>{const choice=document.createElement('button');choice.type='button';choice.className='option-inline-color-choice';choice.setAttribute('role','option');choice.setAttribute('aria-selected',String(entry.value===current.color));const dot=document.createElement('i');dot.className='option-color-dot';dot.style.background=entry.hex;choice.append(dot,document.createTextNode(entry.value));choice.addEventListener('click',event=>{event.stopPropagation();part.options={...current,color:entry.value,colorHex:entry.hex,colorNote:entry.value==='기타'?current.colorNote||'':''};part.thumbnail=makeThumbnail(part.geometry,entry.hex);if(part.id===activePartId&&activeMesh)activeMesh.material.color.set(entry.hex);if(part.quote){const price=calculatePrice(part.quote,part.options,getRates());Object.assign(part.quote,price,{options:{...part.options}});}menu.remove();updateViewerOverlay();renderQuoteList();});menu.append(choice);});
    chip.replaceWith(menu);
    ['click','pointerdown','mousedown','touchstart'].forEach(type=>menu.addEventListener(type,event=>event.stopPropagation(),{passive:true}));
    return;
  }
  const select = source.cloneNode(true);
  select.removeAttribute('id');
  select.className = 'option-inline-select';
  if (key === 'color') {
    select.value = current.color;
  } else {
    select.value = String(current[key]);
  }
  chip.replaceWith(select);
  ['click','pointerdown','mousedown','touchstart'].forEach(type=>select.addEventListener(type,event=>event.stopPropagation(),{passive:true}));
  select.focus();
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    const nextValue = key === 'density' || key === 'layer' ? Number(select.value) : select.value;
    select.replaceWith(chip);
    if (nextValue === current[key]) return;
    part.options = { ...current, [key]: nextValue };
    if (key === 'color') {
      const selected = select.selectedOptions[0];
      part.options.colorHex = selected?.dataset.hex || '#FFFFFF';
      part.options.colorNote = nextValue === '기타' ? current.colorNote || '' : '';
    }
    if (requiresSlice) {
      part.quote = null;
      part.quoteError = null;
      setStatus('출력 조건이 변경되었습니다. 해당 모델은 금액을 다시 계산해야 합니다. 견적 확인 버튼을 눌러주세요.', 'warning');
    } else if (part.quote) {
      const rates = getRates();
      const price = calculatePrice(part.quote, part.options, rates);
      Object.assign(part.quote, price, { options: { ...part.options } });
    }
    renderQuoteList();
  };
  select.addEventListener('change', finish, { once: true });
}

function createQuoteItem(part) {
  const { size } = geometryBounds(part.geometry);
  const quote = part.quote;
  const options = part.options || quote?.options || readOptions();
  const item = document.createElement('div');
  item.className = 'quote-item' + (part.id === activePartId ? ' selected' : '') + (part.quoteError ? ' unquotable' : '');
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
  if(!isWithinBuildVolume(part.geometry)){const warning=document.createElement('strong');warning.className='quote-overlimit-warning';warning.textContent='최대 출력 사이즈 초과 · 모델을 축소하거나 분할해 주세요.';title.append(warning);}

  const chips = document.createElement('div');
  chips.className = 'item-options';
  const editHint = document.createElement('small');
  editHint.className = 'option-edit-hint';
  editHint.textContent = '모델별 수량·옵션을 목록에서 개별 변경할 수 있습니다.';
  chips.append(editHint);
  const optionDefs = [
    ['method', options.method, '출력방식', false],
    ['material', options.material, '소재', true],
    ['color', options.color, '색상', false],
    ['density', options.density + '%', '밀도', true],
    ['layer', options.layer.toFixed(2) + 'mm', '레이어 높이', true],
    ['support', options.support === 'none' ? '서포트 없음' : options.support === 'everywhere' ? '전체 서포트' : '자동 서포트', '서포트', true],
    ['supportHandling', options.supportHandling === 'remove' ? '서포트 제거' : '서포트 미제거', '서포트 제거', false],
    ['quantity', '수량 ' + options.quantity, '수량', false]
  ];
  for (const [key, value, label, requiresSlice] of optionDefs) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'option-chip' + (key === 'method' ? ' locked' : ' editable');
    chip.textContent = value;
    chip.title = key === 'method' ? '출력방식은 변경할 수 없습니다.' : '눌러서 ' + label + ' 변경';
    if (key !== 'method') chip.addEventListener('click', event => {
      event.stopPropagation();
      editPartOption(part, key, chip, requiresSlice);
    });
    chips.append(chip);
  }

  const price = document.createElement('div');
  price.className = 'item-price';
  const priceStrong = document.createElement('b');
  priceStrong.textContent = quote
    ? formatMoney(quote.total)
    : part.quoteError ? '산출 실패' : '견적 확인 전';
  const priceSmall = document.createElement('small');
  priceSmall.textContent = quote
    ? `개당 ${formatMoney(quote.unitPrice)} × ${quote.options.quantity}개 · ${formatNumber(quote.grams, 2)}g · ${quote.timeText}`
    : part.quoteError ? part.quoteError : '견적 확인 버튼을 눌러주세요';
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
  item.addEventListener('click', event => {
    if(event.target.closest('button,select,input,.option-inline-color-menu')) return;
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
    quoteBreakdown.hidden = true;
    quoteBreakdown.replaceChildren();
    multiNotice.hidden = true;
    const quoteActions=document.querySelector('#quoteActions');if(quoteActions)quoteActions.hidden=true;
    quoteButton.disabled = true;
    return;
  }

  for (const part of parts) quoteItems.append(createQuoteItem(part));
  const filesWithMultiple = new Set(parts.filter(part => part.filePartCount > 1).map(part => part.fileId));
  multiNotice.hidden = filesWithMultiple.size === 0;

  const quotedParts = parts.filter(part => part.quote);
  const allQuoted = quotedParts.length === parts.length;
  const total = quotedParts.reduce((sum, part) => sum + part.quote.total, 0);
  const failedCount = parts.filter(part => part.quoteError).length;

  if (parts.some(part => !part.quote && !part.quoteError)) grandTotal.textContent = '재견적 필요';
  else if (allQuoted) grandTotal.textContent = formatMoney(total);
  else if (failedCount) grandTotal.textContent = '산출불가모델 제외 · ' + formatMoney(total);
  else if (quotedParts.length) grandTotal.textContent = formatMoney(total);
  else grandTotal.textContent = '산출 전';
  grandTotal.classList.toggle('excluded-total', failedCount > 0);

  if (quotedParts.length) {
    const supportRemovalTotal = quotedParts.reduce((sum, part) => {
      return sum + part.quote.supportCost * part.quote.options.quantity;
    }, 0);
    const cells = [
      ['서포트 제거비용', formatMoney(supportRemovalTotal)],
      [failedCount ? '산출불가모델 제외' : '총 견적비용', formatMoney(total), true],
    ];
    quoteBreakdown.replaceChildren();
    for (const [label, value, isTotal] of cells) {
      const cell = document.createElement('div');
      cell.className = 'breakdown-cell' + (isTotal ? ' total' : '') + (isTotal && failedCount ? ' excluded-total' : '');
      const name = document.createElement('span');
      name.textContent = label;
      const amount = document.createElement('b');
      amount.textContent = value;
      cell.append(name, amount);
      quoteBreakdown.append(cell);
    }
    quoteBreakdown.hidden = false;
  } else {
    quoteBreakdown.hidden = true;
    quoteBreakdown.replaceChildren();
  }

  quoteCount.textContent = allQuoted
    ? `견적 완료 · 모델 ${parts.length}개`
    : `견적 완료 ${quotedParts.length}/${parts.length}개`;
  document.querySelector('#quoteFootNote').textContent = failedCount
    ? '산출할 수 없는 모델이 있습니다. 해당 모델의 출력 가능 여부와 형상을 확인하기 위해 별도로 문의해 주세요.'
    : allQuoted
      ? '모델별 단가와 수량을 반영한 총 견적금액입니다.'
      : '모델별 썸네일을 선택해 미리보기하고, 필요 없는 모델은 ×로 제외할 수 있습니다.';
  const quoteActions=document.querySelector('#quoteActions');if(quoteActions)quoteActions.hidden=!(allQuoted&&parts.length>0);
  updateQuoteButton();
}

function removePart(id) {
  const index = parts.findIndex(part => part.id === id);
  if (index < 0) return;
  const [removed] = parts.splice(index, 1);
  removed.geometry.dispose();
  removed.baseGeometry.dispose();
  removed.originalGeometry.dispose();
  if (activePartId === id) activePartId = parts[0]?.id ?? null;
  renderActivePart();
  invalidateQuotes();
  updateFileMeta();
}

function updateFileMeta() {
  const files = new Set(parts.map(part => part.fileName));
  fileMeta.textContent = files.size
    ? `${files.size}개 모델링 파일 · 모델 ${parts.length}개`
    : '파일 추가 버튼에서 모델링 파일을 선택하세요';
}

function setPartOrientation(part, mode, axis = null, angle = 0) {
  if (mode === 'auto') {
    part.baseGeometry.dispose();
    part.baseGeometry = autoOrientGeometry(part.originalGeometry);
    part.orientationMode = 'auto';
  } else {
    const geometry = part.baseGeometry.clone();
    const radians = THREE.MathUtils.degToRad(angle);
    const axisVector = axis === 'x' ? new THREE.Vector3(1, 0, 0)
      : axis === 'y' ? new THREE.Vector3(0, 1, 0)
      : new THREE.Vector3(0, 0, 1);
    geometry.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(axisVector, radians));
    normalizeOnBed(geometry);
    part.baseGeometry.dispose();
    part.baseGeometry = geometry;
    part.orientationMode = 'manual';
  }
  applyScaleToPart(part,false);
  part.thumbnail = makeThumbnail(part.geometry);
  part.volume = calculateVolume(part.geometry);
  part.surfaceArea = calculateSurfaceArea(part.geometry);
  part.quote = null;
  part.quoteError = null;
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


const fileImportModal = document.querySelector('#fileImportModal');
const pickModelFiles = document.querySelector('#pickModelFiles');
const selectedFileList = document.querySelector('#selectedFileList');
const fileImportCount = document.querySelector('#fileImportCount');
const uploadSelectedFiles = document.querySelector('#uploadSelectedFiles');
const cancelFileImport = document.querySelector('#cancelFileImport');
const addFilesButton = document.querySelector('#addFilesButton');
let stagedFileItems = [];
let stagedProcessing = false;
let stagedApplying = false;

function fileExtension(name) {
  const value = String(name || '').split(/[?#]/)[0];
  return value.includes('.') ? value.split('.').pop().toLowerCase() : '';
}
function showFileImportModal() {
  stagedFileItems = [];
  stagedProcessing = false;
  fileInput.value = '';
  renderStagedFiles();
  fileImportModal.hidden = false;
  document.body.classList.add('file-import-open');
}
function closeFileImportModal() {
  if (stagedProcessing || stagedApplying) return;
  for (const item of stagedFileItems) {
    for (const converted of item.converted || []) {
      for (const geometry of converted.geometries || []) geometry.dispose?.();
    }
  }
  stagedFileItems = [];
  renderStagedFiles();
  fileImportModal.hidden = true;
  document.body.classList.remove('file-import-open');
  fileInput.value = '';
}
function renderStagedFiles() {
  selectedFileList.replaceChildren();
  if (!stagedFileItems.length) {
    const empty = document.createElement('div');
    empty.className = 'file-list-empty';
    empty.textContent = '아직 선택한 파일이 없습니다.';
    selectedFileList.append(empty);
  }
  for (const item of stagedFileItems) {
    const row = document.createElement('div');
    row.className = 'selected-file-row state-' + item.state;
    const top = document.createElement('div');
    top.className = 'selected-file-top';
    const name = document.createElement('b');
    name.className = 'selected-file-name';
    name.textContent = item.file.name;
    const status = document.createElement('span');
    status.className = 'selected-file-state';
    status.textContent = item.message || '대기 중';
    const removeFile=document.createElement('button');removeFile.type='button';removeFile.className='staged-file-remove';removeFile.textContent='삭제';removeFile.disabled=stagedProcessing||stagedApplying;removeFile.addEventListener('click',()=>{const index=stagedFileItems.indexOf(item);if(index>=0){for(const converted of item.converted||[])for(const geometry of converted.geometries||[])geometry.dispose?.();stagedFileItems.splice(index,1);renderStagedFiles();}});top.append(name, status, removeFile);
    row.append(top);
    if (item.state !== 'linked') {
      const track = document.createElement('div');
      track.className = 'file-progress-track';
      const bar = document.createElement('span');
      bar.style.width = (item.progress || 0) + '%';
      track.append(bar);
      row.append(track);
      const foot = document.createElement('div');
      foot.className = 'selected-file-foot';
      const kind = document.createElement('small');
      kind.textContent = item.state === 'ready' ? 'STL 변환 완료' : item.state === 'error' ? '변환 실패' : 'STL 변환 중';
      const percent = document.createElement('small');
      percent.textContent = (item.progress || 0) + '%';
      foot.append(kind, percent);
      row.append(foot);
      if (item.error) {
        const err = document.createElement('small');
        err.className = 'selected-file-error';
        err.textContent = item.error;
        row.append(err);
      }
    } else {
      const note = document.createElement('small');
      note.className = 'selected-file-error';
      note.textContent = 'GLTF 모델의 외부 형상 연결 파일입니다.';
      row.append(note);
    }
    selectedFileList.append(row);
  }
  const count = stagedFileItems.filter(x => x.state !== 'linked').length;
  fileImportCount.textContent = count ? count + '개 모델 파일' : '선택한 파일 없음';
  uploadSelectedFiles.disabled = stagedProcessing || stagedApplying || !stagedFileItems.some(x => x.state === 'ready');
  uploadSelectedFiles.textContent = stagedProcessing || stagedApplying ? '잠시만 기다리세요' : '선택파일 업로드';
  uploadSelectedFiles.classList.toggle('is-processing',stagedProcessing || stagedApplying);
}
function queueSelectedFiles(fileList) {
  const keys = new Set(stagedFileItems.map(x => x.key));
  for (const file of Array.from(fileList || [])) {
    const key = [file.name, file.size, file.lastModified].join(':');
    if (keys.has(key)) continue;
    keys.add(key);
    const ext = fileExtension(file.name);
    if (ext === 'bin') stagedFileItems.push({ key, file, state: 'linked', progress: 100, message: '연결 파일' });
    else if (!ALL_MODEL_EXTENSIONS.includes(ext)) stagedFileItems.push({ key, file, state: 'error', progress: 0, message: '지원하지 않는 형식', error: '지원 가능한 파일 확장자를 선택해 주세요.' });
    else stagedFileItems.push({ key, file, state: 'queued', progress: 0, message: '변환 대기 중', converted: null });
  }
  renderStagedFiles();
  processStagedFiles();
}
async function processStagedFiles() {
  if (stagedProcessing) return;
  stagedProcessing = true;
  renderStagedFiles();
  const pending = stagedFileItems.filter(x => x.state === 'queued');
  const relatedFiles = stagedFileItems.map(x => x.file);
  // File conversion progress is shown in each file row; do not cover it with a second loading modal.
  try {
    for (const item of pending) {
      item.state = 'converting';
      item.message = fileExtension(item.file.name) === 'stl' ? '파일 분석 중' : 'STL로 변환 중';
      item.progress = 5;
      renderStagedFiles();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      try {
        item.converted = await convertUploadFile(item.file, (percent, message) => {
          item.progress = Math.round(percent);
          item.message = message || 'STL로 변환 중';
          renderStagedFiles();
        }, relatedFiles);
        item.progress = 100;
        item.state = 'ready';
        item.message = '변환 완료';
      } catch (error) {
        item.state = 'error';
        item.progress = Math.min(item.progress || 0, 99);
        item.message = '변환 실패';
        item.error = error && error.message ? error.message : String(error);
        console.error('모델 파일 변환 실패:', item.file.name, error);
      }
      renderStagedFiles();
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
  } finally {
    stagedProcessing = false;
    renderStagedFiles();
    if (stagedFileItems.some(item => item.state === 'queued')) {
      queueMicrotask(processStagedFiles);
    }
  }
}
async function createPartsFromGeometries(fileName, sourceGeometries, splitModels = true, keepSeparate = false, onProgress = null) {
  const allParts = [];
  const sourceList = sourceGeometries || [];
  for (let sourceIndex = 0; sourceIndex < sourceList.length; sourceIndex++) {
    const convertedGeometry = sourceList[sourceIndex];
    if (onProgress) await new Promise(resolve => requestAnimationFrame(resolve));
    if (splitModels) {
      try {
        allParts.push(...await splitConnectedComponents(convertedGeometry));
      } finally {
        if (convertedGeometry && convertedGeometry.dispose) convertedGeometry.dispose();
      }
    } else {
      // The staged geometry is already owned by this import flow; transfer it
      // directly instead of cloning a potentially very large STL buffer.
      allParts.push(convertedGeometry);
    }
  }
  if (!allParts.length) throw new Error('분리할 수 있는 출력 형상이 없습니다.');
  let outputGeometries = allParts;
  if (!splitModels && !keepSeparate && allParts.length > 1) {
    const arrays = allParts.map(g => g.attributes.position.array);
    const total = arrays.reduce((n, a) => n + a.length, 0);
    const merged = new Float32Array(total);
    let offset = 0;
    for (const array of arrays) { merged.set(array, offset); offset += array.length; }
    const combined = new THREE.BufferGeometry();
    combined.setAttribute('position', new THREE.BufferAttribute(merged, 3));
    combined.computeVertexNormals();
    combined.computeBoundingBox();
    outputGeometries = [combined];
    allParts.forEach(g => g.dispose());
  }
  const fileId = 'file-' + (sourceFileCount++);
  const filePartCount = outputGeometries.length;
  for (let index = 0; index < outputGeometries.length; index++) {
    if (onProgress) await new Promise(resolve => requestAnimationFrame(resolve));
    const sourceGeometry = outputGeometries[index];
    const autoGeometry = autoOrientGeometry(sourceGeometry);
    const baseName = fileName.replace(/\\.[^.]+$/, '');
    const name = filePartCount > 1 ? baseName + ' · 모델 ' + String(index + 1).padStart(2, '0') : baseName;
    const part = {
      id: nextPartId++, fileId, fileName, filePartCount, name,
      originalGeometry: sourceGeometry,
      serverRepairRequested: Boolean(sourceGeometry.userData?.serverRepairRequested),
      // The displayed mesh and base mesh are identical until the first edit.
      baseGeometry: autoGeometry,
      scalePercent: {x:100,y:100,z:100}, uniformScale: true,
      geometry: autoGeometry, orientationMode: 'auto',
      thumbnail: makeThumbnail(autoGeometry, readOptions().colorHex),
      options: { ...readOptions() },
      volume: calculateVolume(autoGeometry), surfaceArea: calculateSurfaceArea(autoGeometry),
      quote: null, quoteError: null,
    };
    parts.push(part);
    if (!activePartId) activePartId = part.id;
    if (onProgress) onProgress(index + 1, outputGeometries.length);
  }
}
function showModelArrangementChoice(fileName, modelCount) {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'model-arrangement-overlay';
    const wasImportModalHidden = fileImportModal.hidden;
    fileImportModal.hidden = true;
    overlay.innerHTML = `
      <section class="model-arrangement-dialog" role="dialog" aria-modal="true" aria-labelledby="modelArrangementTitle">
        <button type="button" class="model-arrangement-close" aria-label="닫기">×</button>
        <div class="model-arrangement-eyebrow">MULTIPLE MODELS DETECTED</div>
        <h2 id="modelArrangementTitle"></h2>
        <p class="model-arrangement-description">파일 하나에 서로 분리된 모델 <b>${modelCount}개</b>가 있습니다.<br>출력 방식을 선택해 주세요.</p>
        <div class="model-arrangement-options">
          <button type="button" class="model-arrangement-option" data-choice="together">
            <span class="model-arrangement-illustration">
              <svg viewBox="0 0 240 145" role="img" aria-label="하나의 출력 플레이트 위에 여러 모델 배치"><path d="M22 35 178 35 218 58 62 58Z" fill="#eef1f6" stroke="#8b95a5" stroke-width="1.8"/><path d="M22 35v66l40 23V58" fill="#e2e7ef" stroke="#8b95a5" stroke-width="1.8"/><path d="M62 58h156v66H62z" fill="#f7f8fb" stroke="#8b95a5" stroke-width="1.8"/><path d="M22 101 178 101 218 124" fill="none" stroke="#c1c8d3" stroke-dasharray="3 4"/><g stroke="#6555c8" stroke-width="1.5"><path d="M78 76 92 68 106 76 92 84Z" fill="#b9aef8"/><path d="M78 76v19l14 8V84Z" fill="#9686eb"/><path d="M92 84v19l14-8V76Z" fill="#7d6bdd"/><path d="M126 68 139 61 152 68 139 76Z" fill="#b9aef8"/><path d="M126 68v16l13 8V76Z" fill="#9686eb"/><path d="M139 76v16l13-8V68Z" fill="#7d6bdd"/><path d="M169 84 181 77 193 84 181 91Z" fill="#b9aef8"/><path d="M169 84v14l12 7V91Z" fill="#9686eb"/><path d="M181 91v14l12-7V84Z" fill="#7d6bdd"/></g><text x="120" y="142" text-anchor="middle" fill="currentColor" font-size="9">ONE BUILD PLATE</text></svg>
            </span>
            <b>한 베드에 함께 배치</b><small>여러 모델을 하나의 출력 작업으로 묶습니다.</small>
          </button>
          <button type="button" class="model-arrangement-option" data-choice="separate">
            <span class="model-arrangement-illustration">
              <svg viewBox="0 0 240 145" role="img" aria-label="모델마다 별도 출력 플레이트에 하나씩 배치"><g transform="translate(2 0)"><path d="M2 33 61 33 76 42 17 42Z" fill="#eef1f6" stroke="#8b95a5"/><path d="M2 33v62l15 9V42" fill="#e2e7ef" stroke="#8b95a5"/><path d="M17 42h59v62H17z" fill="#f7f8fb" stroke="#8b95a5"/><path d="M28 65 41 58 54 65 41 72Z" fill="#b9aef8" stroke="#6555c8"/><path d="M28 65v17l13 8V72Z" fill="#9686eb" stroke="#6555c8"/><path d="M41 72v18l13-8V65Z" fill="#7d6bdd" stroke="#6555c8"/></g><g transform="translate(82 0)"><path d="M2 33 61 33 76 42 17 42Z" fill="#eef1f6" stroke="#8b95a5"/><path d="M2 33v62l15 9V42" fill="#e2e7ef" stroke="#8b95a5"/><path d="M17 42h59v62H17z" fill="#f7f8fb" stroke="#8b95a5"/><path d="M28 65 41 58 54 65 41 72Z" fill="#b9aef8" stroke="#6555c8"/><path d="M28 65v17l13 8V72Z" fill="#9686eb" stroke="#6555c8"/><path d="M41 72v18l13-8V65Z" fill="#7d6bdd" stroke="#6555c8"/></g><g transform="translate(162 0)"><path d="M2 33 61 33 76 42 17 42Z" fill="#eef1f6" stroke="#8b95a5"/><path d="M2 33v62l15 9V42" fill="#e2e7ef" stroke="#8b95a5"/><path d="M17 42h59v62H17z" fill="#f7f8fb" stroke="#8b95a5"/><path d="M28 65 41 58 54 65 41 72Z" fill="#b9aef8" stroke="#6555c8"/><path d="M28 65v17l13 8V72Z" fill="#9686eb" stroke="#6555c8"/><path d="M41 72v18l13-8V65Z" fill="#7d6bdd" stroke="#6555c8"/></g><text x="120" y="142" text-anchor="middle" fill="currentColor" font-size="9">SEPARATE BUILD PLATES</text></svg>
            </span>
            <b>모델 분리</b><small>모델을 각각 별도 항목으로 나눠 견적을 계산합니다.</small>
          </button>
        </div>
        <p class="model-arrangement-footnote">선택한 방식은 이 파일에만 적용됩니다.</p>
      </section>`;
    const title = overlay.querySelector('#modelArrangementTitle');
    title.textContent = fileName + ' 파일에 여러 개의 모델이 발견되었습니다.';
    const finish = choice => { overlay.remove(); fileImportModal.hidden = wasImportModalHidden; resolve(choice); };
    overlay.querySelectorAll('[data-choice]').forEach(button => button.addEventListener('click', () => finish(button.dataset.choice)));
    overlay.querySelector('.model-arrangement-close').addEventListener('click', () => finish(null));
    document.body.append(overlay);
    overlay.querySelector('[data-choice="together"]').focus();
  });
}
function meshIssueSummary(stats) {
  const issues = [];
  if (stats.holeCount) issues.push('구멍 ' + stats.holeCount + '개');
  if (stats.openBoundaryCount) issues.push('불규칙 열린 경계 ' + stats.openBoundaryCount + '개');
  if (stats.misorientedFaces) issues.push('면 방향 오류 ' + stats.misorientedFaces + '개');
  if (stats.nonManifoldEdges) issues.push('비정상 연결 모서리 ' + stats.nonManifoldEdges + '개');
  if (stats.degenerateFaces) issues.push('퇴화 면 ' + stats.degenerateFaces + '개');
  if (stats.duplicateFaces) issues.push('중복 면 ' + stats.duplicateFaces + '개');
  if (stats.orientationConflicts) issues.push('방향 충돌 ' + stats.orientationConflicts + '개');
  return issues.length ? issues.join(' · ') : '검사 통과';
}

async function prepareStagedModelSplits(ready) {
  const pending = [];
  for (const item of ready) {
    for (const converted of item.converted || []) {
      if (converted.componentsPrepared) continue;
      const geometries = converted.geometries || [];
      if (geometries.length) pending.push({ item, converted, geometries });
    }
  }
  const totalSourceModels = pending.reduce((sum, entry) => sum + entry.geometries.length, 0);
  for (const { item, converted, geometries: sourceGeometries } of pending) {
    // The file parser already produced discrete models. Do not run a second
    // connected-component traversal on every model of an established batch.
    let detections = null;
    let componentCount = sourceGeometries.length;
    if (totalSourceModels === 1 && sourceGeometries.length === 1) {
      // Only an undivided source needs its initial separation: STL may hold
      // many loose shells even though the loader returned one geometry.
      showImportLoading();
      setImportLoadingMessage('모델 분리 분석 중…');
      await new Promise(resolve => requestAnimationFrame(resolve));
      detections = [await splitConnectedComponents(sourceGeometries[0])];
      componentCount = detections[0].groups.length;
    }
    if (componentCount <= 1) {
      converted.keepSeparateModels = false;
      converted.componentsPrepared = true;
      continue;
    }
    hideImportLoading();
    const choice = await showModelArrangementChoice(converted.name || item.file.name, componentCount);
    if (!choice) {
      converted.geometries = [];
      converted.cancelled = true;
      converted.componentsPrepared = true;
      sourceGeometries.forEach(geometry => geometry.dispose?.());
      continue;
    }
    if (choice === 'together') {
      converted.keepSeparateModels = false;
      converted.componentsPrepared = true;
      continue;
    }
    if (detections) {
      showImportLoading();
      setImportLoadingMessage('선택한 모델 분리 중…');
      const separated = await materializeConnectedComponents(sourceGeometries[0], detections[0],
        (done, total) => setImportLoadingMessage('모델 분리 중… ' + Math.round(done / total * 100) + '%'));
      sourceGeometries[0].dispose?.();
      converted.geometries = separated;
    }
    converted.keepSeparateModels = true;
    converted.componentsPrepared = true;
    recordDiagnostic('model-components-prepared', {
      file: converted.name || item.file.name, sourceGeometries: sourceGeometries.length,
      separatedModels: converted.geometries.length, componentDetectionPasses: detections ? 1 : 0
    });
  }
}

async function repairGeometryWithOrca(geometry, name, batchId) {
  const startedAt = performance.now();
  const phases = {};
  let exported;
  try {
    const exporter = new STLExporter();
    const loader = new STLLoader();

    let phaseAt = performance.now();
    exported = exporter.parse(new THREE.Mesh(geometry), { binary: true });
    let buffer;
    if (exported instanceof ArrayBuffer) buffer = exported;
    else if (exported.byteOffset === 0 && exported.byteLength === exported.buffer.byteLength) buffer = exported.buffer;
    else buffer = exported.buffer.slice(exported.byteOffset, exported.byteOffset + exported.byteLength);
    phases.exportMs = Math.round(performance.now() - phaseAt);

    phaseAt = performance.now();
    const tokenResponse = await fetch('/api/repair-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origin: location.origin }),
      cache: 'no-store',
    });
    if (!tokenResponse.ok) throw new Error('수리 인증을 발급하지 못했습니다. (' + tokenResponse.status + ')');
    const { token } = await tokenResponse.json();
    if (!token) throw new Error('수리 인증 정보가 올바르지 않습니다.');
    phases.tokenMs = Math.round(performance.now() - phaseAt);

    const safeName = (name || 'model').replace(/[^a-zA-Z0-9._-]/g, '_') + '.stl';
    const uploadFile = new File([buffer], safeName, { type: 'model/stl' });
    // The Blob upload bypasses Vercel's function request-body size limit.
    buffer = null;
    exported = null;
    recordDiagnostic('repair-blob-upload-start', { size: uploadFile.size });
    phaseAt = performance.now();
    const uploaded = await uploadToBlob('repair/' + crypto.randomUUID() + '-' + safeName, uploadFile, {
      access: 'private',
      handleUploadUrl: '/api/repair-upload',
      multipart: uploadFile.size > 5 * 1024 * 1024,
      onUploadProgress: event => {
        recordDiagnostic('repair-blob-upload-progress', { percentage: Math.round(event.percentage || 0) });
      },
    });
    phases.blobUploadMs = Math.round(performance.now() - phaseAt);
    if (!uploaded?.pathname) throw new Error('수리용 STL 업로드가 완료되지 않았습니다.');
    recordDiagnostic('repair-blob-upload-complete', { pathname: uploaded.pathname, size: uploaded.size });

    phaseAt = performance.now();
    const response = await fetch('/api/experience-repair', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify({ pathname: uploaded.pathname, ...(batchId ? { batchId } : {}) }),
      cache: 'no-store',
    });
    phases.apiWaitMs = Math.round(performance.now() - phaseAt);
    if (!response.ok) {
      let message = '서버 수리 실패 (' + response.status + ')';
      try { const detail = await response.json(); message = detail.error || detail.detail || message; } catch {}
      throw new Error(message);
    }
    if (response.headers.get('X-Repair-Verified') !== 'true') {
      throw new Error('수리 서버가 결과 형상 검증을 완료하지 않았습니다.');
    }
    let serverTimings = null;
    try { serverTimings = JSON.parse(response.headers.get('X-Repair-Timings') || 'null'); } catch {}
    const requestId = response.headers.get('X-Repair-Request-Id') || '';

    phaseAt = performance.now();
    const repairedBuffer = await response.arrayBuffer();
    const repairedGeometry = loader.parse(repairedBuffer);
    repairedGeometry.computeBoundingBox();
    repairedGeometry.computeBoundingSphere();
    const originalBox = geometry.boundingBox || (geometry.computeBoundingBox(), geometry.boundingBox);
    const repairedBox = repairedGeometry.boundingBox;
    const originalCenter = new THREE.Vector3();
    const repairedCenter = new THREE.Vector3();
    originalBox.getCenter(originalCenter);
    repairedBox.getCenter(repairedCenter);
    // The server validates binary structure and model dimensions before returning this STL.
    // Restore the original viewer position without repeating the heavy topology scan here.
    repairedCenter.sub(originalCenter);
    repairedGeometry.translate(-repairedCenter.x, -repairedCenter.y, -repairedCenter.z);
    repairedGeometry.computeBoundingBox();
    repairedGeometry.computeBoundingSphere();
    phases.downloadAndParseMs = Math.round(performance.now() - phaseAt);
    phases.totalMs = Math.round(performance.now() - startedAt);

    const diagnostics = {
      file: name,
      bytes: uploadFile.size,
      phases,
      serverTimings,
      requestId,
    };
    recordDiagnostic('repair-phase-timings', diagnostics);
    return {
      geometry: repairedGeometry,
      changed: response.headers.get('X-Repair-Changed') === 'true',
      timings: diagnostics,
    };
  } catch (error) {
    phases.totalMs = Math.round(performance.now() - startedAt);
    recordDiagnostic('repair-phase-timings-failed', {
      file: name,
      phases,
      message: error?.message || String(error),
    });
    throw error;
  }
}

async function repairStagedModelsWithOrca(ready) {
  const jobs = [];
  const sandboxBatchId = crypto.randomUUID();
  for (const item of ready) {
    for (const converted of item.converted || []) {
      for (let i = 0; i < (converted.geometries || []).length; i++) {
        jobs.push({ item, converted, index: i, geometry: converted.geometries[i], name: converted.name || item.file.name });
      }
    }
  }
  let completed = 0;
  let active = 0;
  let nextJobIndex = 0;
  const workerCount = Math.min(5, jobs.length);
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  status.style.cssText = 'position:fixed;z-index:100000;left:50%;top:50%;transform:translate(-50%,-50%);width:min(340px,calc(100vw - 36px));padding:22px 20px;border-radius:14px;background:#fff;color:#7c3aed;box-shadow:0 12px 48px #0003;text-align:center;font-size:14px;font-weight:800;';
  status.textContent = '모델 수정 중… 0/' + jobs.length;
  document.body.append(status);

  const updateStatus = () => {
    status.textContent = '모델 수정 중… 완료 ' + completed + '/' + jobs.length + ' · 진행 ' + active + '/' + workerCount;
  };
  const worker = async () => {
    while (true) {
      const jobIndex = nextJobIndex++;
      if (jobIndex >= jobs.length) return;
      const job = jobs[jobIndex];
      active++;
      updateStatus();
      try {
        const result = await repairGeometryWithOrca(job.geometry, job.name, sandboxBatchId);
        const currentIndex = job.converted.geometries.indexOf(job.geometry);
        if (currentIndex >= 0) job.converted.geometries[currentIndex] = result.geometry;
        job.geometry.dispose?.();
        job.geometry = result.geometry;
        job.item.orcaRepairApplied = true;
        recordDiagnostic('orca-repair-success', { file: job.name, changed: result.changed, triangles: result.geometry.attributes.position?.count / 3 });
      } catch (error) {
        job.item.orcaRepairError = error?.message || String(error);
        recordDiagnostic('orca-repair-failed', { file: job.name, message: job.item.orcaRepairError });
      } finally {
        active--;
        completed++;
        updateStatus();
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  } finally {
    status.remove();
    await closeOrcaBatchSandbox(sandboxBatchId);
  }
}

async function inspectGeometryOnServer(geometry, name) {
  const stlBytes = toBinarySTL(geometry);
  const safeName = (name || 'model').replace(/[^a-zA-Z0-9._-]/g, '_') + '.stl';
  const uploadFile = new File([stlBytes], safeName, { type: 'model/stl' });
  const uploaded = await uploadToBlob('repair/inspect-' + crypto.randomUUID() + '-' + safeName, uploadFile, {
    access: 'private',
    handleUploadUrl: '/api/repair-upload',
    multipart: uploadFile.size > 5 * 1024 * 1024,
  });
  if (!uploaded?.pathname) throw new Error('서버 검사 파일 업로드가 완료되지 않았습니다.');
  const tokenResponse = await fetch('/api/repair-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ origin: location.origin }),
    cache: 'no-store',
  });
  const tokenResult = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || !tokenResult.token) throw new Error(tokenResult.error || '검사 인증을 발급하지 못했습니다.');
  const response = await fetch('/api/experience-inspect', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + tokenResult.token,
    },
    body: JSON.stringify({ pathname: uploaded.pathname }),
    cache: 'no-store',
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok || !result.stats) {
    throw new Error(result.error || '서버 메시 검사에 실패했습니다.');
  }
  recordDiagnostic('server-mesh-inspection-complete', {
    file: name,
    pathname: uploaded.pathname,
    triangles: result.triangles,
    hasIssues: result.hasIssues,
  });
  return result;
}

// Inspect complete final geometries locally using the exact same topology algorithm
// as the server. A worker keeps the renderer responsive; the server is only used
// for very large meshes or when the worker cannot complete.
function inspectGeometryInWorker(geometry) {
  const position = geometry.attributes.position;
  const triangles = Math.floor((geometry.index?.count || position.count) / 3);
  if (triangles > 250000) return Promise.reject(new Error('large mesh: use server inspection'));
  const positions = !position.isInterleavedBufferAttribute && position.itemSize === 3 && !position.normalized
    ? new Float32Array(position.array)
    : new Float32Array(position.count * 3);
  if (position.isInterleavedBufferAttribute || position.itemSize !== 3 || position.normalized) {
    for (let i = 0; i < position.count; i++) {
      positions[i * 3] = position.getX(i);
      positions[i * 3 + 1] = position.getY(i);
      positions[i * 3 + 2] = position.getZ(i);
    }
  }
  const indices = geometry.index ? new Uint32Array(geometry.index.array) : null;
  return new Promise((resolve, reject) => {
    let worker;
    let timeout;
    const finish = (error, result) => {
      clearTimeout(timeout);
      worker?.terminate();
      if (error) reject(error); else resolve(result);
    };
    try {
      worker = new Worker(new URL('./mesh-inspection-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => data.ok ? finish(null, data) : finish(new Error(data.error));
      worker.onerror = event => finish(new Error(event.message || 'mesh worker failed'));
      timeout = setTimeout(() => finish(new Error('mesh worker timeout')), 20000);
      worker.postMessage({ positions, indices }, indices ? [positions.buffer, indices.buffer] : [positions.buffer]);
    } catch (error) { finish(error); }
  });
}

async function prepareStagedMeshChecks(ready) {
  const jobs = [];
  const pendingItems = ready.filter(item => !item.meshPrepared);
  const summaries = new Map();
  for (const item of pendingItems) {
    let modelNumber = 0;
    const summary = { entries: [], inspectionTotalMs: 0, inspectedModels: 0, inspectionMaxMs: 0, serverModels: 0 };
    summaries.set(item, summary);
    for (const converted of item.converted || []) {
      for (let geometryIndex = 0; geometryIndex < (converted.geometries || []).length; geometryIndex++) {
        const geometry = converted.geometries[geometryIndex];
        modelNumber++;
        const name = (converted.name || item.file.name) + (converted.geometries.length > 1 ? ' · 모델 ' + modelNumber : '');
        const entry = { item, converted, geometry, geometryIndex, name, stats: null, needsRepair: false };
        summary.entries.push(entry);
        jobs.push({ entry, summary });
      }
    }
  }
  const totalModels = jobs.length;
  if (totalModels) {
    showImportLoading();
    setImportLoadingMessage('메시 오류 검사 중… 0/' + totalModels + '개');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }
  try {
    // Keep exact inspection and server fallback; only overlap independent jobs.
    // Limit concurrency on memory-constrained clients and large meshes.
    const cores = Number(navigator.hardwareConcurrency) || 2;
    const memory = Number(navigator.deviceMemory) || 4;
    const largest = jobs.reduce((max, job) => Math.max(max,
      Math.floor((job.entry.geometry.index?.count || job.entry.geometry.attributes.position.count) / 3)), 0);
    const concurrency = Math.max(1, Math.min(5, Math.max(1, cores - 1),
      memory <= 2 ? 1 : memory <= 4 || largest > 150000 ? 2 : 5));
    let next = 0, completed = 0;
    async function inspectNext() {
      while (next < jobs.length) {
        const { entry, summary } = jobs[next++];
        const { geometry, name } = entry;
        const inspectionStartedAt = performance.now();
        let result, inspectionError;
        try {
          try {
            result = await inspectGeometryInWorker(geometry);
          } catch (error) {
            summary.serverModels++;
            recordDiagnostic('mesh-inspection-server-fallback', { file: name, reason: error.message });
            result = await inspectGeometryOnServer(geometry, name);
          }
          summary.inspectedModels++;
        } catch (error) {
          inspectionError = error?.message || String(error);
        }
        const inspectionMs = Math.round(performance.now() - inspectionStartedAt);
        summary.inspectionTotalMs += inspectionMs;
        summary.inspectionMaxMs = Math.max(summary.inspectionMaxMs, inspectionMs);
        Object.assign(entry, { stats: result?.stats || null, needsRepair: !result || Boolean(result.hasIssues), inspectionError });
        completed++;
        setImportLoadingMessage('메시 오류 검사 중… ' + completed + '/' + totalModels + '개');
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, () => inspectNext()));
    for (const [item, summary] of summaries) {
      item.meshRepairEntries = summary.entries;
      item.meshPrepared = true;
      recordDiagnostic('mesh-inspection-batch-timings', {
        file: item.file.name, models: summary.entries.length, inspectedModels: summary.inspectedModels,
        serverModels: summary.serverModels, totalMs: summary.inspectionTotalMs, maxMs: summary.inspectionMaxMs, concurrency
      });
    }
    const repairEntries = ready.flatMap(item => item.meshRepairEntries || []);
    return repairEntries.some(entry => entry.needsRepair) ? repairEntries : [];
  } finally {
    hideImportLoading();
  }
}
function showMeshRepairDialog(entries) {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'mesh-repair-overlay';
    overlay.setAttribute('role', 'presentation');

    const dialog = document.createElement('section');
    dialog.className = 'mesh-repair-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'meshRepairTitle');

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'mesh-repair-close';
    close.textContent = '×';
    close.setAttribute('aria-label', '메쉬 검사 창 닫기');

    const eyebrow = document.createElement('div');
    eyebrow.className = 'mesh-repair-eyebrow';
    eyebrow.textContent = 'MESH INSPECTION';

    const title = document.createElement('h2');
    title.id = 'meshRepairTitle';
    title.textContent = '모델 형상을 확인해 주세요.';

    const lead = document.createElement('p');
    lead.className = 'mesh-repair-lead';
    lead.textContent = '수리는 선택 사항입니다. 미리보기에서 원본 형상을 확인하고 필요한 모델만 선택하세요. 자동 수리 과정에서 일부 형상이 달라질 수 있습니다.';

    const summary = document.createElement('div');
    summary.className = 'mesh-repair-summary';
    summary.setAttribute('aria-live', 'polite');
    summary.innerHTML = '<strong data-summary-main></strong><span data-summary-sub></span>';

    const totalCount = entries.length;
    const defectiveCount = entries.filter(entry => entry.needsRepair).length;
    for (const entry of entries) {
      if (typeof entry.repairSelected !== 'boolean') entry.repairSelected = Boolean(entry.needsRepair);
    }

    const summaryMain = summary.querySelector('[data-summary-main]');
    const summarySub = summary.querySelector('[data-summary-sub]');

    const list = document.createElement('div');
    list.className = 'mesh-repair-list';

    const selectionToolbar = document.createElement('div');
    selectionToolbar.className = 'mesh-repair-selection-toolbar';
    const selectionLabel = document.createElement('span');
    selectionLabel.className = 'mesh-repair-selection-label';
    selectionLabel.textContent = '수리할 모델 선택';
    const selectionActions = document.createElement('div');
    selectionActions.className = 'mesh-repair-selection-actions';
    const selectAll = document.createElement('button');
    selectAll.type = 'button';
    selectAll.className = 'mesh-repair-select-all';
    selectAll.textContent = '모두 선택';
    const deselectAll = document.createElement('button');
    deselectAll.type = 'button';
    deselectAll.className = 'mesh-repair-deselect-all';
    deselectAll.textContent = '모두 해제';
    selectionActions.append(selectAll, deselectAll);
    selectionToolbar.append(selectionLabel, selectionActions);

    const progress = document.createElement('div');
    progress.className = 'mesh-repair-progress';
    progress.hidden = true;
    progress.innerHTML = '<div class="mesh-repair-progress-label"><span data-progress-count>0/' + entries.filter(entry => entry.repairSelected).length + '개 완료</span><strong data-progress-percent>0%</strong></div><div class="mesh-repair-progress-track" role="progressbar" aria-label="선택 모델 수리 진행률" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span data-progress-fill></span></div>';

    const progressPercent = progress.querySelector('[data-progress-percent]');
    const progressCount = progress.querySelector('[data-progress-count]');
    const progressTrack = progress.querySelector('[role="progressbar"]');
    const progressFill = progress.querySelector('[data-progress-fill]');

    let progressValue = 0;
    let progressTimer = null;

    const setRepairProgress = value => {
      progressValue = Math.max(progressValue, Math.min(100, Number(value) || 0));
      const shown = Math.round(progressValue);
      progressPercent.textContent = shown + '%';
      progressTrack.setAttribute('aria-valuenow', String(shown));
      progressFill.style.width = shown + '%';
    };

    const stopRepairProgressCreep = () => {
      if (progressTimer) clearInterval(progressTimer);
      progressTimer = null;
    };

    const startRepairProgressCreep = (done, total) => {
      stopRepairProgressCreep();
      if (!total || done >= total) return;
      // 현재 수리 중인 모델의 완료 구간 직전까지 1%씩 천천히 진행한다.
      progressTimer = setInterval(() => {
        const completed = typeof processed === 'number' ? processed : done;
        const nextBoundary = Math.min(100, ((completed + 1) / total) * 100);
        const ceiling = Math.max(progressValue, nextBoundary - 1);
        if (progressValue < ceiling) setRepairProgress(Math.min(ceiling, progressValue + 1));
      }, 650);
    };

    const animateRepairProgressTo = (target, duration = 360) => {
      stopRepairProgressCreep();
      const from = progressValue;
      const to = Math.max(from, Math.min(100, Number(target) || 0));
      if (to <= from) {
        setRepairProgress(to);
        return Promise.resolve();
      }
      return new Promise(done => {
        const startedAt = performance.now();
        const tick = now => {
          const elapsed = Math.min(1, (now - startedAt) / duration);
          const eased = 1 - Math.pow(1 - elapsed, 2);
          setRepairProgress(from + (to - from) * eased);
          if (elapsed < 1) requestAnimationFrame(tick);
          else {
            setRepairProgress(to);
            done();
          }
        };
        requestAnimationFrame(tick);
      });
    };

    const actions = document.createElement('div');
    actions.className = 'mesh-repair-actions';

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'mesh-repair-cancel';
    cancel.textContent = '취소';

    const repair = document.createElement('button');
    repair.type = 'button';
    repair.className = 'mesh-repair-submit';
    repair.dataset.phase = 'choose';

    const cards = new Map();

    const selectedEntries = () => entries.filter(entry => entry.repairSelected);

    const updateSummary = (mode = 'choose', done = 0, total = 0, result = null) => {
      if (mode === 'running') {
        summaryMain.textContent = '수리 진행 중 · ' + done + ' / ' + total + '개 완료';
        summarySub.textContent = '전체 ' + entries.length + '개 모델 중 선택한 모델만 수리하고 있습니다.';
        return;
      }
      if (mode === 'complete' && result) {
        summaryMain.textContent = '수리 처리 완료 · ' + result.succeeded + ' / ' + total + '개 성공';
        const notes = [];
        if (result.partial) notes.push('일부 완료 ' + result.partial + '개');
        if (result.failed) notes.push('수리불가 ' + result.failed + '개');
        summarySub.textContent = notes.length ? notes.join(' · ') : '수리 결과를 미리보기에서 확인해 주세요.';
        return;
      }
      const selected = selectedEntries().length;
      summaryMain.textContent = '전체 ' + entries.length + '개 모델 중 불량 ' + entries.filter(entry => entry.needsRepair).length + '개 감지';
      summarySub.textContent = '수리 선택 ' + selected + '개 · 미선택 모델은 원본 그대로 업로드';
    };

    const updateRepairButton = () => {
      if (repair.dataset.phase === 'running') return;
      const selected = selectedEntries().length;
      if (repair.dataset.phase === 'upload') {
        repair.textContent = '선택 결과 업로드';
        repair.disabled = entries.length === 0;
        return;
      }
      repair.textContent = selected ? selected + '개 수리 후 업로드' : '수리 없이 업로드';
      repair.disabled = entries.length === 0;
    };

    for (const entry of entries) {
      const card = document.createElement('article');
      card.className = 'mesh-repair-card';

      const thumb = document.createElement('img');
      thumb.className = 'mesh-repair-thumb';
      if (entry.thumbnail) thumb.src = entry.thumbnail;
      thumb.alt = '메쉬 검사 대상 모델 미리보기';

      const body = document.createElement('div');
      body.className = 'mesh-repair-card-body';

      const name = document.createElement('b');
      name.textContent = entry.name;

      const issue = document.createElement('p');
      issue.className = 'mesh-repair-issue';
      issue.textContent = entry.stats ? meshIssueSummary(entry.stats) : '메쉬 검사 오류: ' + entry.inspectionError;

      const state = document.createElement('small');
      state.className = 'mesh-repair-state';
      state.textContent = entry.needsRepair ? '수리 필요' : '정상 · 수리 불필요';
      state.classList.add(entry.needsRepair ? 'is-needed' : 'is-clean');
      if (!entry.needsRepair) {
        card.classList.add('is-clean');
        issue.hidden = true;
      }

      body.append(name, state, issue);

      const controls = document.createElement('div');
      controls.className = 'mesh-repair-card-actions';

      const toggleRow = document.createElement('div');
      toggleRow.className = 'mesh-repair-toggle-row';

      const toggleText = document.createElement('small');
      toggleText.className = 'mesh-repair-toggle-text';
      toggleText.textContent = '수리';

      const toggleLabel = document.createElement('label');
      toggleLabel.className = 'mesh-repair-switch';
      toggleLabel.setAttribute('aria-label', entry.name + ' 수리 선택');

      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = entry.repairSelected;
      toggle.setAttribute('aria-label', entry.name + ' 수리 여부');

      const switchTrack = document.createElement('span');
      switchTrack.setAttribute('aria-hidden', 'true');
      toggleLabel.append(toggle, switchTrack);
      toggleRow.append(toggleText, toggleLabel);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'mesh-repair-remove';
      remove.textContent = '모델 제거';
      remove.setAttribute('aria-label', entry.name + ' 제거');

      controls.append(toggleRow, remove);
      card.append(thumb, body, controls);
      list.append(card);

      toggle.addEventListener('change', () => {
        if (repair.dataset.phase !== 'choose') return;
        entry.repairSelected = toggle.checked;
        updateSummary();
        updateRepairButton();
      });

      remove.addEventListener('click', () => {
        if (repair.dataset.phase === 'running') return;
        const index = entry.converted.geometries.indexOf(entry.geometry);
        if (index >= 0) entry.converted.geometries.splice(index, 1);
        entry.geometry.dispose?.();
        const entryIndex = entries.indexOf(entry);
        if (entryIndex >= 0) entries.splice(entryIndex, 1);
        card.remove();
        updateSummary();
        updateRepairButton();
        if (!entries.length) {
          lead.textContent = '모든 모델이 제거되었습니다. 파일을 다시 선택해 주세요.';
        }
      });

      cards.set(entry, { card, state, toggle, remove, thumb });
    }

    const syncBulkSelection = selected => {
      if (repair.dataset.phase !== 'choose') return;
      for (const entry of entries) {
        entry.repairSelected = selected;
        const card = cards.get(entry);
        if (card) card.toggle.checked = selected;
      }
      updateSummary();
      updateRepairButton();
    };
    selectAll.addEventListener('click', () => syncBulkSelection(true));
    deselectAll.addEventListener('click', () => syncBulkSelection(false));

    updateSummary();
    updateRepairButton();

    dialog.append(close, eyebrow, title, lead, summary, selectionToolbar, list, progress, actions);
    actions.append(cancel, repair);
    overlay.append(dialog);
    document.body.append(overlay);
    document.body.classList.add('mesh-repair-open');
    // Paint the dialog before generating thumbnails, prioritizing defective models.
    const thumbnailQueue = [...entries].sort((a, b) => Number(b.needsRepair) - Number(a.needsRepair));
    const renderNextThumbnail = () => {
      if (!overlay.isConnected) return;
      const entry = thumbnailQueue.shift();
      if (!entry) return;
      const target = cards.get(entry);
      if (target?.card.isConnected && entries.includes(entry) && !entry.thumbnail) {
        try { entry.thumbnail = makeThumbnail(entry.geometry); target.thumb.src = entry.thumbnail; }
        catch (error) { recordDiagnostic('repair-thumbnail-failed', { file: entry.name, message: String(error) }); }
      }
      requestAnimationFrame(renderNextThumbnail);
    };
    requestAnimationFrame(() => requestAnimationFrame(renderNextThumbnail));

    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      stopRepairProgressCreep();
      overlay.remove();
      document.body.classList.remove('mesh-repair-open');
      resolve(result);
    };

    close.addEventListener('click', () => finish({ proceed: false }));
    cancel.addEventListener('click', () => finish({ proceed: false }));
    overlay.addEventListener('click', event => {
      if (event.target === overlay && repair.dataset.phase !== 'running') finish({ proceed: false });
    });

    repair.addEventListener('click', async () => {
      if (!entries.length) return;

      if (repair.dataset.phase === 'upload') {
        finish({ proceed: true, failed: [] });
        return;
      }

      const repairJobs = selectedEntries();
      const repairQueue = [...repairJobs];
      if (!repairJobs.length) {
        lead.textContent = '수리하지 않은 모델은 원본 형상 그대로 업로드합니다. 3D 미리보기에서 확인해 주세요.';
        finish({ proceed: true, failed: [] });
        return;
      }

      repair.dataset.phase = 'running';
      repair.disabled = true;
      cancel.disabled = true;
      close.disabled = true;
      for (const entry of entries) {
        const card = cards.get(entry);
        card.toggle.disabled = true;
        card.remove.disabled = true;
      }

      let processed = 0;
      const repairTotal = repairJobs.length;
      const repairConcurrency = 5;
      let progressQueue = Promise.resolve();

      progress.hidden = false;
      progressValue = 0;
      setRepairProgress(0);
      if (progressCount) progressCount.textContent = '0/' + repairTotal + '개 완료';
      updateSummary('running', 0, repairTotal);
      startRepairProgressCreep(0, repairTotal);
      entries.filter(entry => !entry.repairSelected).forEach(entry => {
        entry.repairResult = { ok: true, unchanged: true };
      });

      const updateRunningButton = () => {
        repair.textContent = '모델 수정 중… ' + processed + '/' + repairTotal;
      };

      const repairWorker = async () => {
        while (true) {
          const entry = repairQueue.shift();
          if (!entry) return;
          const card = cards.get(entry);
          card.state.textContent = '모델 수정 중…';
          card.state.classList.remove('is-success', 'is-partial', 'is-failed');
          card.card.classList.remove('is-repaired', 'is-partial', 'is-failed');
          updateRunningButton();

          try {
            // 선택 모델은 STL을 서버에 한 번 올린 뒤 서버에서 수리하고 바로 슬라이싱한다.
            // 이 단계에서는 브라우저로 수리 결과 STL을 내려받지 않는다.
            entry.geometry.userData = { ...(entry.geometry.userData || {}), serverRepairRequested: true };
            entry.repaired = true;
            entry.repairResult = {
              ok: true,
              unchanged: true,
              partial: false,
              geometry: entry.geometry,
              changed: false,
              serverPending: true
            };
            card.state.textContent = '견적 계산 시 서버 수리';
            card.state.classList.remove('is-success', 'is-partial', 'is-failed');
            card.card.classList.remove('is-repaired', 'is-partial', 'is-failed');
            recordDiagnostic('server-repair-queued', { file: entry.name, stage: 'quote-slicing' });
          } catch (error) {
            // Repair is optional. Preserve the original geometry when repair fails.
            entry.repairResult = { ok: false, reason: error?.message || String(error), unchanged: true };
            card.state.textContent = '수리불가 · 원본 유지';
            card.state.classList.add('is-failed');
            card.card.classList.add('is-failed');
            recordDiagnostic('orca-repair-failed-original-kept', { file: entry.name, message: entry.repairResult.reason });
          } finally {
            const doneSnapshot = ++processed;
            updateRunningButton();
            progressQueue = progressQueue.then(async () => {
              await animateRepairProgressTo((doneSnapshot / repairTotal) * 100, 360);
              updateSummary('running', doneSnapshot, repairTotal);
              if (progressCount) progressCount.textContent = doneSnapshot + '/' + repairTotal + '개 완료';
              if (doneSnapshot < repairTotal) startRepairProgressCreep(doneSnapshot, repairTotal);
            });
            await progressQueue;
          }
        }
      };

      await Promise.all(Array.from({ length: Math.min(repairConcurrency, repairTotal) }, () => repairWorker()));
      await progressQueue;
      stopRepairProgressCreep();
      await animateRepairProgressTo(100, 180);

      const failed = repairJobs.filter(entry => entry.repairResult && !entry.repairResult.ok).length;
      const succeeded = repairJobs.filter(entry => entry.repairResult?.ok && !entry.repairResult?.unchanged).length;
      const partial = repairJobs.filter(entry => entry.repairResult?.ok && entry.repairResult.partial).length;

      updateSummary('complete', repairTotal, repairTotal, { succeeded, failed, partial });
      lead.textContent = '선택한 ' + repairTotal + '개 모델은 견적 계산 시 서버에서 수리한 뒤 슬라이싱합니다. 수리 결과 STL은 브라우저로 다시 가져오지 않습니다.' +
        (failed ? ' 수리불가 ' + failed + '개는 원본 형상을 유지했습니다.' : '') +
        (partial ? ' 일부 완료 모델에도 오류가 남아 있을 수 있습니다.' : '');

      repair.dataset.phase = 'upload';
      repair.disabled = entries.length === 0;
      repair.textContent = '선택 결과 업로드';
      cancel.disabled = false;
      close.disabled = false;
      for (const entry of entries) {
        const card = cards.get(entry);
        card.remove.disabled = false;
      }
    });

    repair.focus();
  });
}

let importLoadingOverlay = null;
function showImportLoading() {
  if (!importLoadingOverlay) {
    importLoadingOverlay = document.createElement('div');
    importLoadingOverlay.className = 'import-loading-overlay';
    importLoadingOverlay.setAttribute('role', 'dialog');
    importLoadingOverlay.setAttribute('aria-modal', 'true');
    importLoadingOverlay.setAttribute('aria-label', '모델 파일 업로드 준비 중');
    importLoadingOverlay.innerHTML = '<div class="import-loading-dialog"><img src="/danchu-loading.svg" alt="DANCHU LAB 로딩 중"><p class="import-loading-message" aria-live="polite">메시 오류 검사 중…</p></div>';
    document.body.append(importLoadingOverlay);
  }
  importLoadingOverlay.hidden = false;
  document.body.classList.add('import-loading-open');
}
function setImportLoadingMessage(message) {
  const label = importLoadingOverlay?.querySelector('.import-loading-message');
  if (label) label.textContent = message;
}
function hideImportLoading() {
  if (importLoadingOverlay) importLoadingOverlay.hidden = true;
  document.body.classList.remove('import-loading-open');
}

async function applyStagedFiles() {
  if (stagedApplying) return;
  const ready = stagedFileItems.filter(x => x.state === 'ready' && Array.isArray(x.converted));
  if (!ready.length) return;
  stagedApplying = true;
  renderStagedFiles();
  try {
    // Resolve component arrangement once, before inspecting final geometries.
    if (ready.some(item => (item.converted || []).some(converted =>
      !converted.componentsPrepared && (converted.geometries || []).length))) {
      try { await prepareStagedModelSplits(ready); }
      finally { hideImportLoading(); }
    }
    const repairEntries = await prepareStagedMeshChecks(ready);
    if (repairEntries.length) {
      hideImportLoading();
      const decision = await showMeshRepairDialog(repairEntries);
      if (!decision.proceed) {
        stagedApplying = false;
        renderStagedFiles();
        return;
      }
      // Models not selected for repair, or whose repair failed, continue with their current geometry.
    }

    let applied = 0;
    let failedFileCount = 0;
    const totalUploadModels = ready.reduce((sum, item) => sum + (item.converted || []).reduce((count, converted) => count + ((converted.geometries || []).length ? (converted.keepSeparateModels ? converted.geometries.length : 1) : 0), 0), 0);
    let uploadedModels = 0;
    if (totalUploadModels > 0) {
      showImportLoading();
      setImportLoadingMessage('모델 업로드 중… 0/' + totalUploadModels + '개');
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }
    for (const item of ready) {
      for (const converted of item.converted || []) {
        const sourceGeometries = converted.geometries || [];
        if (!sourceGeometries.length) continue;
        try {
          await createPartsFromGeometries(
            converted.name || item.file.name,
            sourceGeometries,
            false,
            Boolean(converted.keepSeparateModels),
            (done, total) => {
              uploadedModels += 1;
              setImportLoadingMessage('모델 업로드 중… ' + uploadedModels + '/' + totalUploadModels + '개');
            }
          );
          converted.geometries = [];
          applied += converted.keepSeparateModels ? sourceGeometries.length : 1;
        } catch (error) {
          console.error('변환 형상 적용 실패:', converted.name, error);
          setStatus((converted.name || item.file.name) + ': ' + (error.message || String(error)), 'error');
          failedFileCount++;
        }
      }
    }
    stagedApplying = false;
    renderStagedFiles();
    if (applied) {
      closeFileImportModal();
      emptyDrop.hidden = true;
      renderActivePart();
      updateFileMeta();
      invalidateQuotes();
      setStatus('모델링 파일 ' + applied + '개를 불러왔습니다.' +
        (failedFileCount ? ' · 적용 실패 ' + failedFileCount + '개' : '') +
        ' 출력 옵션을 선택하고 견적을 확인하세요.', failedFileCount ? 'error' : 'success');
      scheduleDraftSave();
    } else {
      fileImportModal.hidden = false;
      document.body.classList.add('file-import-open');
      setStatus('불러올 수 있는 모델이 없습니다. 파일을 확인해 주세요.', 'error');
    }
  } catch (error) {
    console.error('메쉬 검사 또는 업로드 실패:', error);
    setStatus('메쉬 검사 중 오류가 발생했습니다: ' + (error?.message || String(error)), 'error');
  } finally {
    hideImportLoading();
    stagedApplying = false;
    renderStagedFiles();
  }
}

// Disable the browser's native file-drop navigation; file selection is exclusively button-driven.
document.addEventListener('dragover', event => {
  if (event.dataTransfer?.types?.includes('Files')) event.preventDefault();
}, true);
document.addEventListener('drop', event => {
  if (event.dataTransfer?.files?.length) event.preventDefault();
}, true);
addFilesButton?.addEventListener('click', showFileImportModal);

// Native label-to-input activation is used here for iOS Safari, Android and desktop browsers.
fileInput.disabled = false;
fileInput.removeAttribute('disabled');
fileInput.removeAttribute('accept');
fileInput.multiple = true;
fileInput.addEventListener('change', event => {
  queueSelectedFiles(event.target.files);
  fileInput.value = '';
});
uploadSelectedFiles?.addEventListener('click', applyStagedFiles);
cancelFileImport?.addEventListener('click', closeFileImportModal);
fileImportModal?.querySelector('.file-import-close')?.addEventListener('click', closeFileImportModal);
fileImportModal?.querySelector('.file-import-backdrop')?.addEventListener('click', closeFileImportModal);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && fileImportModal && !fileImportModal.hidden && !stagedProcessing) closeFileImportModal();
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
    if(selector==='#color'){
      const selected=getSelectedPart(),select=document.querySelector('#color'),hex=select.selectedOptions[0]?.dataset.hex||'#c4c8ce';
      if(selected){selected.options={...(selected.options||readOptions()),color:select.value,colorHex:hex,colorNote:select.value==='기타'?(document.querySelector('#colorNote')?.value||'').trim():''};selected.thumbnail=makeThumbnail(selected.geometry,hex);if(activeMesh&&selected.id===activePartId)activeMesh.material.color.set(hex);updateViewerOverlay();renderQuoteList();}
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

function syncColorPicker(name, hex) {
  const trigger = document.querySelector('#colorTrigger');
  const indicator = document.querySelector('#colorIndicator');
  const label = document.querySelector('#colorSelectedLabel');
  const menu = document.querySelector('#colorMenu');
  const option = Array.from(document.querySelector('#color').options).find(item => item.value === name);
  if (!option) return;
  option.dataset.hex = hex;
  label.textContent = name;
  indicator.style.background = hex;
  document.querySelector('#customColorFields').hidden = name !== '기타';
  document.querySelectorAll('#colorMenu button').forEach(button => button.classList.toggle('selected', button.dataset.color === name));
  trigger.setAttribute('aria-expanded', 'false');
  menu.hidden = true;
}

syncColorPicker('화이트', '#f4f4ef');

function chooseColor(name, hex) {
  const select = document.querySelector('#color');
  select.value = name;
  syncColorPicker(name, hex);
  if (name === '기타') document.querySelector('#customColor').value = hex;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

document.querySelector('#colorTrigger').addEventListener('click', () => {
  const menu = document.querySelector('#colorMenu');
  const opening = menu.hidden;
  menu.hidden = !opening;
  document.querySelector('#colorTrigger').setAttribute('aria-expanded', String(opening));
});
document.querySelectorAll('#colorMenu button').forEach(button => {
  button.addEventListener('click', () => chooseColor(button.dataset.color, button.dataset.hex));
});
document.addEventListener('click', event => {
  const picker = document.querySelector('#colorPicker');
  if (!picker.contains(event.target)) {
    document.querySelector('#colorMenu').hidden = true;
    document.querySelector('#colorTrigger').setAttribute('aria-expanded', 'false');
  }
});
document.querySelector('#customColor').addEventListener('input', event => {
  if (document.querySelector('#color').value !== '기타') return;
  const hex = event.target.value;
  syncColorPicker('기타', hex);
  document.querySelector('#color').dispatchEvent(new Event('change', { bubbles: true }));
});
document.querySelector('#colorNote').addEventListener('input', () => {
  if (document.querySelector('#color').value === '기타') invalidateQuotes();
});

for (const id of machineFieldIds) {
  document.getElementById(id).addEventListener('change', () => {
    saveMachineSettings();
    createBuildPlate();
    const selected = getSelectedPart();
    if (selected) fitCamera(selected.geometry);
    invalidateQuotes();
    const machine = getMachineConfig();
    setStatus(`${machine.name} · 베드 ${machine.bedX} × ${machine.bedY} × ${machine.bedZ} mm 설정을 적용했습니다.`, 'success');
  });
}
function readNumberList(gcode, patterns) {
  for (const pattern of patterns) {
    const match = gcode.match(pattern);
    if (!match) continue;
    const values = (match[1] || '').match(/\d+(?:\.\d+)?/g);
    if (values?.length) {
      const numbers = values.map(Number).filter(Number.isFinite);
      if (numbers.length) return numbers.reduce((sum, value) => sum + value, 0);
    }
  }
  return null;
}

function parseDurationSeconds(value) {
  if (!value) return null;
  const input = value.toLowerCase().trim();

  // OrcaSlicer/Bambu Studio forms: 1d 2h 3m 4s, 23m 46s.
  const d = input.match(/(\d+(?:\.\d+)?)\s*d(?:ays?)?/);
  const h = input.match(/(\d+(?:\.\d+)?)\s*h(?:ours?)?/);
  const m = input.match(/(\d+(?:\.\d+)?)\s*m(?:in(?:utes?)?)?/);
  const s = input.match(/(\d+(?:\.\d+)?)\s*s(?:ec(?:onds?)?)?/);
  if (d || h || m || s) {
    const total = Number(d?.[1] || 0) * 86400
      + Number(h?.[1] || 0) * 3600
      + Number(m?.[1] || 0) * 60
      + Number(s?.[1] || 0);
    return total > 0 ? total : null;
  }

  // HH:MM:SS or MM:SS.
  const colon = input.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:\.\d+)?$/);
  if (colon) {
    const total = Number(colon[1] || 0) * 3600 + Number(colon[2]) * 60 + Number(colon[3]);
    return total > 0 ? total : null;
  }

  // Cura-style ;TIME:1234 (seconds).
  const numeric = Number(input.replace(/[^\d.]/g, ''));
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
}

function getSupportExtrusionRatio(gcode) {
  let absoluteExtrusion = true;
  let previousE = 0;
  let supportSection = false;
  let totalExtrusion = 0;
  let supportExtrusion = 0;

  for (const line of gcode.split(/\r?\n/)) {
    const feature = line.match(/;\s*(?:TYPE|FEATURE)\s*:\s*(.*)$/i);
    if (feature) supportSection = /support/i.test(feature[1]);

    const command = line.split(';', 1)[0].trim();
    if (/^M82\b/i.test(command)) { absoluteExtrusion = true; continue; }
    if (/^M83\b/i.test(command)) { absoluteExtrusion = false; continue; }
    const reset = command.match(/^G92\b.*?\bE\s*(-?\d+(?:\.\d+)?)/i);
    if (reset) { previousE = Number(reset[1]); continue; }

    if (!/^G[0-3]\b/i.test(command)) continue;
    const match = command.match(/(?:^|\s)E\s*(-?\d+(?:\.\d+)?)(?=\s|$)/i);
    if (!match) continue;

    const e = Number(match[1]);
    const delta = absoluteExtrusion ? e - previousE : e;
    if (absoluteExtrusion) previousE = e;
    if (delta > 0) {
      totalExtrusion += delta;
      if (supportSection) supportExtrusion += delta;
    }
  }
  return totalExtrusion > 0 ? Math.min(1, Math.max(0, supportExtrusion / totalExtrusion)) : 0;
}

function extractSliceMetrics(gcodeBytes, material) {
  const gcode = new TextDecoder().decode(gcodeBytes);
  const grams = readNumberList(gcode, [
    /\btotal filament used\s*\[g\]\s*[:=]\s*([^;\r\n]+)/i,
    /\btotal filament weight\s*\[g\]\s*[:=]\s*([^;\r\n]+)/i,
    /\bfilament used\s*\[g\]\s*[:=]\s*([^;\r\n]+)/i,
  ]);

  const lengthMm = readNumberList(gcode, [
    /\btotal filament length\s*\[mm\]\s*[:=]\s*([^;\r\n]+)/i,
    /\bfilament used\s*\[mm\]\s*[:=]\s*([^;\r\n]+)/i,
  ]);

  const volumeCm3 = readNumberList(gcode, [
    /^\s*;\s*filament used\s*\[cm3\]\s*[:=]\s*([^\r\n]+)/im,
    /^\s*;\s*total filament volume\s*\[cm3\]\s*[:=]\s*([^\r\n]+)/im,
  ]);

  let density = readNumberList(gcode, [
    /^\s*;\s*filament_density\s*[:=]\s*([^\r\n]+)/im,
    /^\s*;\s*filament density\s*[:=]\s*([^\r\n]+)/im,
  ]);
  if (!density || density <= 0) {
    density = material === 'ABS' ? 1.04
      : material === 'PETG' ? 1.27
      : material === 'PLA-CF' ? 1.25
      : material === 'TPU' ? 1.21
      : 1.24;
  }

  let calculatedGrams = grams;
  let weightSource = 'G-code 중량 통계';
  if ((!Number.isFinite(calculatedGrams) || calculatedGrams <= 0) && Number.isFinite(volumeCm3) && volumeCm3 > 0) {
    calculatedGrams = volumeCm3 * density;
    weightSource = 'G-code 부피 통계 환산';
  }
  if ((!Number.isFinite(calculatedGrams) || calculatedGrams <= 0) && Number.isFinite(lengthMm) && lengthMm > 0) {
    const filamentDiameter = readNumberList(gcode, [
      /^\s*;\s*filament_diameter\s*[:=]\s*([^\r\n]+)/im,
      /^\s*;\s*filament diameter\s*[:=]\s*([^\r\n]+)/im,
    ]) || 1.75;
    const filamentVolumeCm3 = (Math.PI * Math.pow(filamentDiameter / 2, 2) * lengthMm) / 1000;
    calculatedGrams = filamentVolumeCm3 * density;
    weightSource = '필라멘트 길이·소재 밀도 환산';
  }

  const timeText = (
    gcode.match(/\btotal estimated time\s*[:=]\s*([^;\r\n]+)/i)
    || gcode.match(/\bestimated printing time \(normal mode\)\s*[:=]\s*([^;\r\n]+)/i)
    || gcode.match(/\bestimated printing time\s*[:=]\s*([^;\r\n]+)/i)
    || gcode.match(/\bmodel printing time\s*[:=]\s*([^;\r\n]+)/i)
  )?.[1]?.trim() || '';

  const seconds = parseDurationSeconds(timeText);
  const curaTime = gcode.match(/^\s*;\s*TIME\s*:\s*([\d.]+)/im);
  const finalSeconds = seconds || (curaTime ? Number(curaTime[1]) : null);

  if (!Number.isFinite(calculatedGrams) || calculatedGrams <= 0 || !Number.isFinite(finalSeconds) || finalSeconds <= 0) {
    const hasWeight = Number.isFinite(calculatedGrams) && calculatedGrams > 0;
    const hasTime = Number.isFinite(finalSeconds) && finalSeconds > 0;
    throw new Error(
      '견적 통계 누락: ' +
      (!hasWeight ? '필라멘트 사용량(g/mm/cm³)' : '') +
      (!hasWeight && !hasTime ? ' 및 ' : '') +
      (!hasTime ? '예상 출력시간' : '') +
      '. 출력 통계가 포함된 G-code를 엔진에서 확인하지 못했습니다.'
    );
  }

  const supportGrams = calculatedGrams * getSupportExtrusionRatio(gcode);
  return {
    grams: calculatedGrams,
    supportGrams: Number.isFinite(supportGrams) ? Math.max(0, supportGrams) : 0,
    seconds: finalSeconds,
    timeText: timeText || formatDuration(finalSeconds),
    weightSource,
  };
}

function formatDuration(seconds) {
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remain = total % 60;
  return [hours ? hours + '시간' : '', minutes ? minutes + '분' : '', (!hours && !minutes) || remain ? remain + '초' : ''].filter(Boolean).join(' ');
}

// Official OrcaSlicer system-profile values for Bambu Lab P2S, 0.4 mm nozzle.
// Source profiles: Bambu Lab P2S 0.4 nozzle + 0.20mm Standard @BBL P2S.
// Array-valued profile settings below use the first variant: Direct Drive Standard.
const P2S_04_PROCESS = {
  printer_model: 'Bambu Lab P2S',
  printer_settings_id: 'Bambu Lab P2S 0.4 nozzle',
  print_settings_id: '0.20mm Standard @BBL P2S',
  nozzle_diameter: '0.4',
  bed_size_x: '256',
  bed_size_y: '256',
  printable_height: '256',
  machine_max_acceleration_travel: '10000',
  machine_max_acceleration_extruding: '20000',
  machine_max_acceleration_retracting: '5000',
  machine_max_acceleration_x: '20000',
  machine_max_acceleration_y: '20000',
  machine_max_acceleration_z: '500',
  machine_max_speed_x: '1000',
  machine_max_speed_y: '1000',
  machine_max_speed_z: '20',
  machine_max_speed_e: '30',
  machine_max_jerk_x: '9',
  machine_max_jerk_y: '9',
  machine_max_jerk_z: '3',
  machine_max_jerk_e: '2.5',
  default_acceleration: '10000',
  initial_layer_acceleration: '500',
  initial_layer_travel_acceleration: '6000',
  outer_wall_speed: '200',
  inner_wall_speed: '300',
  sparse_infill_speed: '270',
  internal_solid_infill_speed: '250',
  initial_layer_speed: '50',
  initial_layer_infill_speed: '105',
  top_surface_speed: '200',
  gap_infill_speed: '250',
  bridge_speed: '50',
  support_speed: '150',
  support_interface_speed: '80',
  travel_speed: '1000',
  travel_acceleration: '10000',
  travel_short_distance_acceleration: '250',
  outer_wall_acceleration: '6000',
  top_surface_acceleration: '2000',
  small_perimeter_speed: '50%',
  vertical_shell_speed: '80%',
  enable_overhang_speed: '1',
  overhang_2_4_speed: '50',
  overhang_3_4_speed: '30',
  overhang_4_4_speed: '10',
  wall_loops: '2',
  top_shell_layers: '5',
  bottom_shell_layers: '5',
  sparse_infill_pattern: 'gyroid',
  support_type: 'tree(auto)',
  support_threshold_angle: '30',
  support_top_z_distance: '0.2',
  support_bottom_z_distance: '0.2',
  support_interface_top_layers: '2',
  support_interface_bottom_layers: '2',
  support_interface_spacing: '0.5',
  support_object_xy_distance: '0.35',
  filament_type: 'PLA',
  filament_colour: '#FFFFFF',
  filament_flow_ratio: '0.98',
  filament_max_volumetric_speed: '21',
  nozzle_temperature: '220',
  nozzle_temperature_initial_layer: '220',
  bed_temperature: '55',
  bed_temperature_initial_layer: '55',
  eng_plate_temp: '55',
  eng_plate_temp_initial_layer: '55',
  slow_down_min_speed: '20',
};

const P2S_04_FILAMENTS = {
  PLA: {
    filament_settings_id: 'Bambu PLA Basic @BBL P2S',
    filament_type: 'PLA',
    filament_max_volumetric_speed: '21',
    filament_flow_ratio: '0.98',
    filament_density: '1.26',
    nozzle_temperature: '220',
    nozzle_temperature_initial_layer: '220',
    bed_temperature: '55',
    bed_temperature_initial_layer: '55',
    eng_plate_temp: '55',
    eng_plate_temp_initial_layer: '55',
  },
  PETG: {
    filament_settings_id: 'Bambu PETG HF @BBL P2S 0.4 nozzle',
    filament_type: 'PETG',
    filament_max_volumetric_speed: '21',
    filament_flow_ratio: '0.95',
    filament_density: '1.28',
    nozzle_temperature: '245',
    nozzle_temperature_initial_layer: '230',
    bed_temperature: '70',
    bed_temperature_initial_layer: '70',
    eng_plate_temp: '60',
    eng_plate_temp_initial_layer: '60',
    fan_min_speed: '30',
    fan_max_speed: '60',
  },
  ABS: {
    filament_settings_id: 'Bambu ABS @BBL P2S',
    filament_type: 'ABS',
    filament_max_volumetric_speed: '16',
    filament_flow_ratio: '0.95',
    nozzle_temperature: '270',
    nozzle_temperature_initial_layer: '260',
    bed_temperature: '100',
    bed_temperature_initial_layer: '100',
    chamber_temperatures: '65',
    fan_max_speed: '60',
  },
  TPU: {
    filament_settings_id: 'Bambu TPU 95A @BBL P2S',
    filament_type: 'TPU',
    filament_max_volumetric_speed: '3.6',
    filament_flow_ratio: '1',
    filament_density: '1.22',
    nozzle_temperature: '230',
    nozzle_temperature_initial_layer: '230',
    bed_temperature: '35',
    bed_temperature_initial_layer: '35',
    eng_plate_temp: '35',
    eng_plate_temp_initial_layer: '35',
  },
  'PLA-CF': {
    filament_settings_id: 'Bambu PLA-CF @BBL P2S 0.4 nozzle',
    filament_type: 'PLA-CF',
    filament_max_volumetric_speed: '15',
    filament_flow_ratio: '0.98',
    filament_density: '1.22',
    nozzle_temperature: '230',
    nozzle_temperature_initial_layer: '230',
    bed_temperature: '55',
    bed_temperature_initial_layer: '55',
    eng_plate_temp: '55',
    eng_plate_temp_initial_layer: '55',
  },
};

function buildSlicerConfig(options) {
  const material = options.material;
  const machine = getMachineConfig();
  if (!machine.profile?.settings || !machine.profile?.processSettings) {
    throw new Error('선택한 장비의 기본 프로파일 설정을 불러오지 못했습니다.');
  }

  // 선택 장비의 원본 프린터·공정 프로파일을 기본값으로 사용한다.
  // 고객이 선택한 출력 옵션과 소재별 설정만 해당 기본값 위에 반영한다.
  const nozzleTemp = material === 'ABS' ? '260' : material === 'PETG' ? '245' : material === 'TPU' ? '230' : material === 'PLA-CF' ? '230' : '220';
  const bedTemp = material === 'ABS' ? '100' : material === 'PETG' ? '70' : material === 'TPU' ? '35' : '55';

  return {
    ...machine.profile.settings,
    ...machine.profile.processSettings,
    printer_model: machine.name,
    printer_settings_id: machine.profileName,
    bed_size_x: String(machine.bedX),
    bed_size_y: String(machine.bedY),
    printable_height: String(machine.bedZ),
    nozzle_diameter: String(machine.nozzle),
    layer_height: String(options.layer),
    initial_layer_print_height: String(options.layer),
    sparse_infill_density: options.density + '%',
    filament_type: material,
    filament_colour: options.colorHex || '#FFFFFF',
    nozzle_temperature: nozzleTemp,
    nozzle_temperature_initial_layer: nozzleTemp,
    bed_temperature: bedTemp,
    bed_temperature_initial_layer: bedTemp,
    eng_plate_temp: bedTemp,
    eng_plate_temp_initial_layer: bedTemp,
    enable_support: options.support === 'none' ? '0' : '1',
    support_type: options.support === 'everywhere' ? 'normal' : 'tree(auto)',
  };
}

function explainQuoteFailure(error) {
  const raw=String(error?.message||error||'').trim();
  const value=raw.toLowerCase();
  if(/memory|out of memory|allocation|allocate|heap|cannot enlarge|wasm.*abort|aborted/.test(value)) return '모델이 복잡해 슬라이서 메모리가 부족합니다. 모델을 단순화하거나 폴리곤 수를 줄인 파일로 다시 시도해 주세요.';
  if(/worker.*(terminated|stopped|crash)|슬라이서 작업 워커가 중단/.test(value)) return '슬라이싱 작업이 예기치 않게 중단됐습니다. 잠시 후 다시 시도해 주세요. 반복되면 모델 파일을 단순화해 주세요.';
  if(/unsupported|not supported|unknown file|format/.test(value)) return '지원하지 않거나 변환할 수 없는 파일 형식입니다. STL 또는 STEP 파일로 변환해 다시 올려 주세요.';
  if(/vector/.test(value)) return '모델의 배치 또는 면 방향을 해석하지 못했습니다. 모델을 자동 정렬하거나 STL로 다시 저장해 주세요.';
  if(/empty|no triangles|no printable|invalid geometry|degenerate|mesh.*(open|invalid)/.test(value)) return '출력 가능한 삼각형 메시를 찾지 못했습니다. 열린 면이나 손상된 형상을 복구한 뒤 다시 올려 주세요.';
  if(/bed|outside|build volume|printable area/.test(value)) return '선택한 장비의 출력 가능 크기를 초과했습니다. 모델을 축소하거나 분할해 주세요.';
  if(/설정 초기화 실패|config/.test(value)) return '선택한 장비의 출력 설정을 적용하지 못했습니다. 장비 프로파일을 다시 선택해 주세요.';
  if(/슬라이싱 실패|orca|g-code|gcode/.test(value)) return '슬라이서가 이 형상의 출력 경로를 만들지 못했습니다. 메시를 복구하거나 출력 조건을 변경해 다시 시도해 주세요.';
  if(/[가-힣]/.test(raw)) return raw;
  return '슬라이싱 중 오류가 발생했습니다. 모델 형상과 출력 조건을 확인한 뒤 다시 시도해 주세요.';
}

function calculatePrice(metrics, options, rates) {
  const materialRate = rates[options.material] ?? rates.PLA;
  const materialCost = metrics.grams * materialRate;
  const machineCost = (metrics.seconds / 3600) * rates.machineRate;
  const setupCost = rates.setupFee;
  // Missing support statistics must never turn the entire quote into NaN.
  const supportGrams = Number.isFinite(metrics.supportGrams) ? Math.max(0, metrics.supportGrams) : 0;
  const supportBaseCost = options.supportHandling === 'remove' && supportGrams > 0 ? rates.supportBaseFee : 0;
  const supportVariableCost = options.supportHandling === 'remove' ? supportGrams * rates.supportRate : 0;
  const supportCost = supportBaseCost + supportVariableCost;
  const raw = materialCost + machineCost + setupCost + supportCost;
  if (!Number.isFinite(raw) || !Number.isFinite(options.quantity) || options.quantity < 1) {
    throw new Error('견적 계산값이 올바르지 않습니다. 출력 통계와 단가 설정을 확인해 주세요.');
  }
  const unitPrice = Math.max(rates.minimumFee, Math.ceil(raw / 100) * 100);
  return {
    materialCost,
    machineCost,
    setupCost,
    supportGrams,
    supportCost,
    raw,
    unitPrice,
    total: unitPrice * options.quantity,
  };
}

async function closeOrcaBatchSandbox(batchId) {
  try {
    const tokenResponse = await fetch('/api/repair-token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ origin: location.origin }), cache: 'no-store' });
    const tokenResult = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || !tokenResult.token) return;
    const response = await fetch('/api/experience-slice-cli', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tokenResult.token },
      body: JSON.stringify({ shutdown: true, batchId }),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('Orca 작업 서버 종료 확인 실패 (' + response.status + ')');
    recordDiagnostic('orca-quote-sandbox-stopped', { batchId });
  } catch (error) {
    recordDiagnostic('orca-quote-sandbox-stop-failed', { batchId, message: error?.message || String(error) });
    console.warn('Orca quote sandbox cleanup failed:', error);
  }
}

async function createQuote() {
  if (!parts.length || busy) return;
  const sandboxBatchId = crypto.randomUUID();
  recordDiagnostic('quote-start', { modelCount: parts.length, modelVertexCounts: parts.map(p => p.geometry?.attributes?.position?.count || 0) });
  if (parts.some(part => !isWithinBuildVolume(part.geometry))) { setStatus('출력 영역을 초과한 모델이 있습니다. 크기를 축소하거나 분할해 주세요.', 'error'); return; }
  if(parts.some(p=>!isWithinBuildVolume(p.geometry))){setStatus('출력 영역을 초과한 모델이 있어 견적을 진행할 수 없습니다. 모델을 축소하거나 분할해 주세요.','error');return;}
  busy = true;
  updateQuoteButton();
  setStatus('견적 산출을 진행하고 있습니다.');
  stopQuoteProgressTimer();
  quoteProgressValue = 0;
  showQuoteLoading('모델 형상과 출력 조건을 분석하고 있습니다…', '견적을 계산하고 있어요', 0);
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  const options = readOptions();
  const rates = getRates();
  const quoteKey = optionFingerprint(options, rates);
  let successCount = 0;
  let failureCount = 0;

  try {
    const maxConcurrentSlices = 5;
    let nextIndex = 0;
    let completedCount = 0;
    let activeCount = 0;
    let progressAdvance = Promise.resolve();
    const startProgressCreep = () => {
      stopQuoteProgressTimer();
      const nextBoundary = ((completedCount + 1) / parts.length) * 100;
      const ceiling = Math.max(quoteProgressValue, Math.ceil(nextBoundary) - 1);
      quoteProgressTimer = setInterval(() => {
        if (quoteProgressValue >= ceiling) {
          setQuoteLoadingProgress(ceiling);
          stopQuoteProgressTimer();
          return;
        }
        setQuoteLoadingProgress(Math.min(ceiling, quoteProgressValue + 0.25 + Math.random()));
      }, 250);
    };
    startProgressCreep();
    const processNextPart = async () => {
      while (nextIndex < parts.length) {
        const index = nextIndex++;
        const part = parts[index];
        part.quoteError = null;
        activeCount++;
        const progressMessage = `${part.name} · ${completedCount} / ${parts.length}개 완료`;
        showQuoteLoading(progressMessage, '견적을 계산하고 있어요', quoteProgressValue);
        await new Promise(resolve => requestAnimationFrame(resolve));
        try {
          const partOptions = part.options || { ...options };
          const partConfig = buildSlicerConfig(partOptions);
          // Quantity, color and post-processing fees do not change the sliced
          // geometry. Reuse metrics whenever the model and actual slicer config match.
          const cacheConfig = { ...partConfig };
          delete cacheConfig.filament_colour;
          const sliceCacheKey = JSON.stringify(cacheConfig) + ':' + geometryFingerprint(part.geometry);
          let metrics = part.sliceCacheKey === sliceCacheKey && part.sliceMetrics
            ? part.sliceMetrics
            : null;
          if (!metrics) {
            showQuoteLoading(`${part.name} · ${completedCount} / ${parts.length}개 완료`, '모델을 슬라이싱하고 있어요', quoteProgressValue);
            const stlBytes = toBinarySTL(part.geometry);
            recordDiagnostic('quote-blob-upload-start', { modelIndex: index, stlBytes: stlBytes.byteLength, profileName: getMachineConfig().profileName });
            const sliceStartedAt = Date.now();
            const uploadFile = new File([stlBytes], (part.name || 'model').replace(/[^a-zA-Z0-9._-]/g, '_') + '.stl', { type: 'model/stl' });
            const blobPath = 'trial/' + crypto.randomUUID() + '-' + uploadFile.name;
            const uploadedBlob = await uploadToBlob(blobPath, uploadFile, {
              access: 'private',
              handleUploadUrl: '/api/experience-upload',
              multipart: uploadFile.size > 5 * 1024 * 1024,
              onUploadProgress: event => {
                recordDiagnostic('quote-blob-upload-progress', { modelIndex: index, percentage: Math.round(event.percentage || 0) });
              },
            });
            recordDiagnostic('quote-blob-upload-complete', { modelIndex: index, pathname: uploadedBlob.pathname, size: uploadedBlob.size });
            const tokenResponse = await fetch('/api/repair-token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ origin: location.origin }),
              cache: 'no-store',
            });
            const tokenResult = await tokenResponse.json().catch(() => ({}));
            if (!tokenResponse.ok || !tokenResult.token) {
              throw new Error(tokenResult.error || 'CLI 실행 인증을 발급하지 못했습니다.');
            }
            const sliceRequest = {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: 'Bearer ' + tokenResult.token,
              },
              body: JSON.stringify({
                pathname: uploadedBlob.pathname,
                batchId: sandboxBatchId,
                profileName: getMachineConfig().profileName,
                options: partOptions,
                repair: Boolean(part.serverRepairRequested),
              }),
              cache: 'no-store',
            };
            let usedCli = true;
            let response = await fetch('/api/experience-slice-cli', sliceRequest);
            let payload = await response.json().catch(() => ({}));
            if (response.status === 409 && payload.fallback === true) {
              usedCli = false;
              recordDiagnostic('quote-cli-fallback', {
                modelIndex: index,
                profileName: getMachineConfig().profileName,
                reason: payload.error || 'CLI profile unavailable',
              });
              let fallbackPathname = uploadedBlob.pathname;
              if (part.serverRepairRequested) {
                const repairResponse = await fetch('/api/experience-repair', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: 'Bearer ' + tokenResult.token,
                  },
                  body: JSON.stringify({ pathname: fallbackPathname, batchId: sandboxBatchId }),
                  cache: 'no-store',
                });
                const repaired = await repairResponse.json().catch(() => ({}));
                if (!repairResponse.ok || !repaired.ok || repaired.verified !== true || !repaired.pathname) {
                  throw new Error(repaired.error || '서버 모델 수리에 실패했습니다.');
                }
                fallbackPathname = repaired.pathname;
                recordDiagnostic('server-repair-stored', {
                  modelIndex: index,
                  pathname: fallbackPathname,
                  changed: repaired.changed,
                  triangles: repaired.triangles,
                });
              }
              response = await fetch('/api/experience-slice', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  pathname: fallbackPathname,
                  profileName: getMachineConfig().profileName,
                  options: partOptions,
                }),
                cache: 'no-store',
              });
              payload = await response.json().catch(() => ({}));
            }
            if (!response.ok || !payload.ok) throw new Error(payload.error || ('서버 슬라이싱 요청 실패 (' + response.status + ')'));
            const adjustedSeconds = Number(payload.seconds);
            metrics = {
              grams: Number(payload.grams),
              supportGrams: Number(payload.supportGrams) || 0,
              seconds: adjustedSeconds,
              timeText: formatDuration(adjustedSeconds),
            };
            if (!Number.isFinite(metrics.grams) || metrics.grams <= 0 || !Number.isFinite(metrics.seconds) || metrics.seconds <= 0) {
              throw new Error('서버 슬라이싱 결과에 재료 사용량 또는 출력시간이 없습니다.');
            }
            recordDiagnostic('quote-server-slice-complete', {
              modelIndex: index, durationMs: Date.now() - sliceStartedAt,
              serverDurationMs: payload.serverDurationMs, gcodeBytes: payload.gcodeBytes,
              profileName: payload.profileName, appliedDefaults: payload.appliedDefaults,
              engine: payload.engine || (usedCli ? 'OrcaSlicer CLI' : 'OrcaWasm'),
              slicingSeconds: payload.slicingSeconds || null,
            });
            part.sliceCacheKey = sliceCacheKey;
            part.sliceMetrics = metrics;
          } else {
            showQuoteLoading(`${part.name} · ${completedCount} / ${parts.length}개 완료`, '견적을 계산하고 있어요', quoteProgressValue);
          }
          const price = calculatePrice(metrics, partOptions, rates);
          part.quote = {
            ...metrics,
            ...price,
            timeText: formatDuration(metrics.seconds),
            options: { ...partOptions },
          };
          successCount++;
        } catch (error) {
          recordDiagnostic('quote-model-failed', { modelIndex: index, message: error?.message || String(error), stack: error?.stack || '' });
          console.error('모델별 견적 산출 실패:', part.name, error);
          part.quoteError = explainQuoteFailure(error);
          failureCount++;
        } finally {
          activeCount--;
          completedCount++;
          renderQuoteList();
          const completedSnapshot = completedCount;
          progressAdvance = progressAdvance.then(async () => {
            stopQuoteProgressTimer();
            const boundary = (completedSnapshot / parts.length) * 100;
            await animateQuoteProgressTo(boundary, 360);
            if (completedSnapshot === completedCount) startProgressCreep();
          });
          showQuoteLoading(`${part.name} · ${completedCount} / ${parts.length}개 완료`, '견적을 계산하고 있어요', quoteProgressValue);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(maxConcurrentSlices, parts.length) }, () => processNextPart()));

    quoteOptionsKey = quoteKey;
    renderQuoteList();
    const total = parts.reduce((sum, part) => sum + (part.quote?.total || 0), 0);
    document.querySelector('#quoteTimestamp').textContent = new Date().toLocaleString('ko-KR');

    if (failureCount === 0) {
      setStatus(`견적 산출 완료 · 모델 ${successCount}개 · 총 견적금액 ${formatMoney(total)}`, 'success');
    } else {
      setStatus(`일부 모델 산출불가 · 산출 가능한 ${successCount}개 모델 금액 ${formatMoney(total)} · 산출불가 모델은 문의해 주세요.`, 'error');
    }
    recordDiagnostic('quote-finished', { successCount, failureCount, total });
    scheduleDraftSave();
  } catch (error) {
    recordDiagnostic('quote-fatal-error', { message: error?.message || String(error), stack: error?.stack || '' });
    console.error(error);
    setStatus(error?.message || String(error), 'error');
  } finally {
    await closeOrcaBatchSandbox(sandboxBatchId);
    hideQuoteLoading();
    busy = false;
    updateQuoteButton();
    if (draftSaveQueued) { draftSaveQueued = false; scheduleDraftSave(); }
  }
}
quoteButton.addEventListener('click', createQuote);

document.querySelector('#reset').addEventListener('click', () => {
  window.location.reload();
});


/* IndexedDB autosave: persist geometry, options, quotes and camera state locally. */
const tenantDraftSlug=location.pathname.split('/').filter(Boolean)[0]||'';
const tenantDraftKey=/^[a-z0-9]{5,24}$/.test(tenantDraftSlug)&&!['admin','operator','experience','subscribe','community','api','assets','src','public','_next'].includes(tenantDraftSlug)?'current-work-v2-'+tenantDraftSlug:'current-work-v2';
const DRAFT_DB_NAME = 'slicer-experience-drafts', DRAFT_DB_VERSION = 1, DRAFT_STORE = 'drafts', DRAFT_KEY = tenantDraftKey, LEGACY_DRAFT_KEY = 'current-work';
let draftSaveTimer = null, draftSaveInProgress = false, draftSaveQueued = false, draftRestoring = false, draftDirty = false;
if (orbitControls) orbitControls.addEventListener('change', scheduleDraftSave);
function openDraftDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DRAFT_DB_NAME,DRAFT_DB_VERSION);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(DRAFT_STORE))r.result.createObjectStore(DRAFT_STORE);};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function readDraft(){const db=await openDraftDB();return new Promise((resolve,reject)=>{const tx=db.transaction(DRAFT_STORE,'readwrite');const store=tx.objectStore(DRAFT_STORE);const r=store.get(DRAFT_KEY);store.delete(LEGACY_DRAFT_KEY);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error);tx.oncomplete=()=>db.close();tx.onerror=tx.onabort=()=>{db.close();reject(tx.error||r.error||new Error('임시 저장 읽기 실패'));};});}
async function writeDraft(data){const db=await openDraftDB();return new Promise((resolve,reject)=>{const tx=db.transaction(DRAFT_STORE,'readwrite');tx.objectStore(DRAFT_STORE).put(data,DRAFT_KEY);tx.oncomplete=()=>{db.close();resolve();};tx.onerror=tx.onabort=()=>{db.close();reject(tx.error||new Error('저장 실패'));};});}
async function clearDraftStorage(){try{const db=await openDraftDB();await new Promise((resolve,reject)=>{const tx=db.transaction(DRAFT_STORE,'readwrite');const store=tx.objectStore(DRAFT_STORE);store.delete(DRAFT_KEY);store.delete(LEGACY_DRAFT_KEY);tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error);});db.close();}catch(e){console.warn('임시 저장 삭제 실패',e);}}
function updateDraftStatus(message,savedAt){const el=document.getElementById('draftStatus');if(!el)return;const label=el.querySelector('span:last-child');if(label)label.textContent=message;el.classList.toggle('is-saved',!!savedAt);if(savedAt)el.title='마지막 저장: '+new Date(savedAt).toLocaleString('ko-KR');else el.removeAttribute('title');}
function serializeGeometry(g){const attributes={};for(const [name,a] of Object.entries(g.attributes))attributes[name]={itemSize:a.itemSize,normalized:a.normalized,arrayType:a.array.constructor.name,array:a.array};return {attributes,index:g.index?{arrayType:g.index.array.constructor.name,array:g.index.array}:null,groups:g.groups.map(x=>({...x}))};}
function typedArrayFrom(type,values){const types={Float32Array,Float64Array,Uint8Array,Uint16Array,Uint32Array,Int8Array,Int16Array,Int32Array};return new (types[type]||Float32Array)(values);}
function deserializeGeometry(d){const g=new THREE.BufferGeometry();for(const [name,a] of Object.entries(d.attributes||{}))g.setAttribute(name,new THREE.BufferAttribute(typedArrayFrom(a.arrayType,a.array),a.itemSize,a.normalized));if(d.index)g.setIndex(new THREE.BufferAttribute(typedArrayFrom(d.index.arrayType,d.index.array),1));for(const x of d.groups||[])g.addGroup(x.start,x.count,x.materialIndex);g.computeBoundingBox();g.computeBoundingSphere();if(!g.attributes.normal&&g.attributes.position)g.computeVertexNormals();return g;}
function collectDraftSnapshot(){
 const fields={};document.querySelectorAll('.settings-panel input,.settings-panel select,.settings-panel textarea,.viewer-scale input,#machineName,#bedSizeX,#bedSizeY,#bedSizeZ,#nozzleDiameter').forEach(el=>{if(el.id&&el.type!=='file')fields[el.id]=el.type==='checkbox'?el.checked:el.value;});
 const savedParts=parts.map(p=>({id:p.id,fileId:p.fileId,fileName:p.fileName,filePartCount:p.filePartCount,name:p.name,originalGeometry:serializeGeometry(p.originalGeometry),baseGeometry:(p.orientationMode||'auto')==='auto'?null:serializeGeometry(p.baseGeometry),scalePercent:{...(p.scalePercent||{x:100,y:100,z:100})},uniformScale:!!p.uniformScale,orientationMode:p.orientationMode||'auto',options:p.options?{...p.options}:null,volume:p.volume,surfaceArea:p.surfaceArea,quote:p.quote?JSON.parse(JSON.stringify(p.quote)):null,quoteError:p.quoteError||null,sliceCacheKey:p.sliceCacheKey||null,sliceMetrics:p.sliceMetrics?{...p.sliceMetrics}:null}));
 return {version:1,savedAt:Date.now(),fields,parts:savedParts,activePartId,sourceFileCount,nextPartId,quoteOptionsKey,quoteTimestamp:document.querySelector('#quoteTimestamp')?.textContent||'',camera:camera?{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),target:orbitControls?.target.toArray()||[0,0,5],zoom:camera.zoom}:null,theme:document.documentElement.dataset.theme||'light'};
}
async function saveDraftNow(){
 if(draftRestoring||!engineReady||busy){if(busy)draftSaveQueued=true;return;}if(!parts.length&&!draftDirty)return;if(draftSaveInProgress){draftSaveQueued=true;return;}
 const geometryBytes=parts.reduce((total,p)=>total+(p.originalGeometry?.attributes?.position?.array?.byteLength||0)+((p.orientationMode||'auto')==='auto'?0:(p.baseGeometry?.attributes?.position?.array?.byteLength||0)),0);
 if(geometryBytes>16*1024*1024){draftDirty=false;updateDraftStatus('대용량 모델은 메모리 보호를 위해 자동 임시 저장을 건너뜁니다.');return;}
 draftSaveInProgress=true;try{const snap=collectDraftSnapshot();await writeDraft(snap);draftDirty=false;updateDraftStatus('임시 저장 · '+new Date(snap.savedAt).toLocaleString('ko-KR'),snap.savedAt);}catch(e){console.warn('임시 저장 실패',e);updateDraftStatus('임시 저장 실패 · 브라우저 저장 공간을 확인해 주세요');}finally{draftSaveInProgress=false;if(draftSaveQueued){draftSaveQueued=false;scheduleDraftSave();}}
}
function scheduleDraftSave(){if(draftRestoring||!engineReady)return;draftDirty=true;clearTimeout(draftSaveTimer);draftSaveTimer=setTimeout(saveDraftNow,350);}
function restoreDraftSnapshot(snap){
  draftRestoring=true;try{
   for(const [id,value] of Object.entries(snap.fields||{})){const el=document.getElementById(id);if(!el)continue;if(el.type==='checkbox')el.checked=!!value;else el.value=value;}
   const color=snap.fields?.color;if(color){const btn=Array.from(document.querySelectorAll('#colorMenu [data-color]')).find(x=>x.dataset.color===color);const hex=btn?.dataset.hex||snap.parts?.find(x=>x.options)?.options?.colorHex||'#c4c8ce';syncColorPicker(color,hex);}
   parts=(snap.parts||[]).map(p=>{
    const originalGeometry=deserializeGeometry(p.originalGeometry);
    const orientationMode=p.orientationMode||'auto';
    const baseGeometry=p.baseGeometry?deserializeGeometry(p.baseGeometry):orientationMode==='auto'?autoOrientGeometry(originalGeometry):originalGeometry.clone();
    const scale=p.scalePercent||{x:100,y:100,z:100};
    const isUnscaled=(scale.x??100)===100&&(scale.y??100)===100&&(scale.z??100)===100;
    let geometry=baseGeometry;
    if(!isUnscaled){geometry=baseGeometry.clone();geometry.scale((scale.x??100)/100,(scale.y??100)/100,(scale.z??100)/100);geometry.computeBoundingBox();geometry.computeBoundingSphere();geometry.computeVertexNormals();}
    return {...p,originalGeometry,baseGeometry,geometry,orientationMode,thumbnail:'',quote:p.quote||null};
   });
   activePartId=snap.activePartId??parts[0]?.id??null;sourceFileCount=snap.sourceFileCount||0;nextPartId=snap.nextPartId||parts.reduce((n,p)=>Math.max(n,p.id),0)+1;quoteOptionsKey=snap.quoteOptionsKey||'';
   renderQuoteList();updateFileMeta();renderActivePart();
   if(snap.camera&&camera&&orbitControls){camera.position.fromArray(snap.camera.position);camera.quaternion.fromArray(snap.camera.quaternion);camera.zoom=snap.camera.zoom||1;camera.updateProjectionMatrix();orbitControls.target.fromArray(snap.camera.target);orbitControls.update();}
   document.querySelector('#quoteTimestamp').textContent=snap.quoteTimestamp||'';applyTheme(snap.theme||'light');if(scene)scene.background=new THREE.Color((snap.theme||'light')==='light'?'#e5e7eb':'#111827');
   renderQuoteList();updateQuoteButton();draftDirty=true;updateDraftStatus('임시 저장 · '+new Date(snap.savedAt).toLocaleString('ko-KR'),snap.savedAt);setStatus('임시 저장된 작업을 불러왔습니다.','success');
  }finally{draftRestoring=false;}
 }
function showDraftChoice(snap){
 const overlay=document.createElement('div');overlay.className='draft-restore-overlay';
 const box=document.createElement('section');box.className='draft-restore-dialog';box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');
 const title=document.createElement('h2');title.textContent='이전 작업이 임시 저장되어 있습니다.';
 const p=document.createElement('p');p.append(document.createTextNode(new Date(snap.savedAt).toLocaleString('ko-KR')+'에 작업하시던 내용이 임시 저장되어 있습니다. 내용을 불러올까요?'));
 const summary=document.createElement('div');summary.className='draft-restore-summary';summary.textContent=snap.parts?.length?'STL 모델 '+snap.parts.length+'개와 출력 옵션, 견적 내역이 저장되어 있습니다.':'이전 출력 옵션과 작업 설정이 저장되어 있습니다.';
 const actions=document.createElement('div');actions.className='draft-restore-actions';
 const load=document.createElement('button');load.type='button';load.className='draft-restore-load';load.textContent='불러오기';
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

function openHowtoGuide(forceOpen = false) {
  const modal = document.getElementById('howtoModal');
  if (!modal || !engineReady) return;
  const steps = [...modal.querySelectorAll('.howto-step')];
  const dots = [...modal.querySelectorAll('.howto-progress i')];
  const counter = modal.querySelector('#howtoCounter');
  const next = modal.querySelector('#howtoNext');
  const skip = modal.querySelector('#howtoSkip');
  const hideForDay = modal.querySelector('#howtoHideForDay');
  const hideKey = 'danchu-howto-hidden-until';
  let current = 0;
  let onKey;
  const close = () => {
    if (hideForDay?.checked) {
      try { localStorage.setItem(hideKey, String(Date.now() + 24 * 60 * 60 * 1000)); } catch {}
    }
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
  let hiddenUntil = 0;
  try { hiddenUntil = Number(localStorage.getItem(hideKey) || 0); } catch {}
  if (!forceOpen && hiddenUntil > Date.now()) return;
  if (hideForDay) hideForDay.checked = false;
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


document.querySelector("#helpGuide")?.addEventListener("click", () => openHowtoGuide(true));

const contactModal = document.querySelector('#contactModal');
document.querySelector('#contactSupport')?.addEventListener('click', () => {
  if (!contactModal) return;
  if (/^\/experience\/?$/.test(location.pathname)) {
    try { const saved=JSON.parse(localStorage.getItem('danchu.experience.contact-settings.v1')||'null'); if(Array.isArray(saved)) renderContactSettings(saved); } catch {}
  }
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


// The trial admin shortcut must never appear on customer or development quote routes.
if (!/^\/experience\/?$/.test(location.pathname)) {
  document.querySelectorAll('.trial-admin-link').forEach(link => link.remove());
}

function connectEngine() {
  // The browser only prepares model geometry. All production slicing runs in
  // the Vercel Node.js API so device memory and browser WASM do not affect quotes.
  engineReady = true;
  session = null;
  recordDiagnostic('server-slicing-ready', { endpoint: '/api/experience-slice' });
  setEngineStatus('오르카슬라이서 서버 정상', 'ready');
  setStatus('모델링 파일을 추가하고 서버에서 견적을 확인할 수 있습니다.');
  updateQuoteButton();
  handleDraftOnReady();
}
connectEngine();

// Warm the slicing engines in the background. Repair now starts its Sandbox only
// when a user requests repair; an ephemeral warmup VM was never reused.
(async () => {
  const startedAt = Date.now();
  try {
    const sliceResponse = await fetch('/api/experience-slice', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ warmup: true }), cache: 'no-store',
    });
    const sliceResult = await sliceResponse.json().catch(() => ({}));
    if (!sliceResponse.ok || !sliceResult.ready) throw new Error(sliceResult.error || '슬라이싱 서버 준비 실패');
    recordDiagnostic('slice-server-warmup-ready', { durationMs: Date.now() - startedAt });

    const tokenResponse = await fetch('/api/repair-token', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origin: location.origin }), cache: 'no-store',
    });
    const tokenResult = await tokenResponse.json().catch(() => ({}));
    if (!tokenResponse.ok || !tokenResult.token) throw new Error(tokenResult.error || '수리 인증 준비 실패');
    // OrcaSlicer starts only when a quote batch is submitted; no sandbox is created on page load.

  } catch (error) {
    recordDiagnostic('server-warmup-failed', { durationMs: Date.now() - startedAt, message: error?.message || String(error) });
  }
})();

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
window.DANCHU_TENANT_GET_QUOTE=()=>Promise.all(parts.filter(part=>part.quote).map(async part=>{const options=part.quote.options||part.options||{};const geometry=part.geometry;if(geometry&&!geometry.boundingBox)geometry.computeBoundingBox();const size=geometry?.boundingBox?geometry.boundingBox.getSize(new THREE.Vector3()):{x:0,y:0,z:0};return {fileName:part.name||part.fileName||"model",thumbnail:await smallModelThumbnail(part.thumbnail||(geometry?makeThumbnail(geometry,options.colorHex):null)),material:options.material||"PLA",color:options.color||"기본",layerHeight:Number(options.layer)||0.2,infillPercent:Number(options.density)||15,supports:options.support!=="none",supportHandling:options.supportHandling||"remove",quantity:Number(options.quantity)||1,x:Number(size.x)||0,y:Number(size.y)||0,z:Number(size.z)||0,filamentGrams:Number(part.quote.grams)||0,supportGrams:Number(part.quote.supportGrams)||0,printSeconds:Number(part.quote.seconds)||0};}));
window.DANCHU_TENANT_UPLOAD_FILES=async(onProgress)=>{const tenantId=window.DANCHU_TENANT?.tenant?.id;if(!tenantId)throw new Error("업체 정보를 확인할 수 없습니다.");const quoted=parts.filter(part=>part.quote);const files=[];for(const part of quoted){const bytes=toBinarySTL(part.geometry);const name=(part.name||part.fileName||"model").replace(/[^a-zA-Z0-9._-]/g,"_")+".stl";const file=new File([bytes],name,{type:"model/stl"});const pathname="quotes/"+tenantId+"/"+crypto.randomUUID()+"-"+name;const uploaded=await uploadToBlob(pathname,file,{access:"private",handleUploadUrl:"/api/experience-upload",multipart:file.size>5*1024*1024});files.push({pathname:uploaded.pathname});onProgress?.(files.length,quoted.length);}return files;};
function openTrialMessage(){const quoted=parts.filter(part=>part.quote);if(!quoted.length){setStatus('견적이 완료된 모델이 없습니다. 먼저 견적을 확인해 주세요.','warning');return;}document.querySelector('#quoteSendModelCount').textContent=quoted.length+'개';document.querySelector('#quoteSendTotal').textContent=formatMoney(quoted.reduce((sum,part)=>sum+part.quote.total,0));document.querySelector('#quotationCustomer').value='';document.querySelector('#quotationIssueDate').value=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'});document.querySelector('#quotationIssueStatus').textContent='PDF는 A4 세로 형식으로 발급됩니다.';document.querySelector('#trialMessageModal').hidden=false;document.querySelector('#quotationCustomer').focus();}
document.querySelector('#sendTrialQuote')?.addEventListener('click',openTrialMessage);
document.querySelectorAll('[data-quote-send-close]').forEach(button=>button.addEventListener('click',()=>{document.querySelector('#trialMessageModal').hidden=true;}));
document.querySelector('#trialMessageClose')?.addEventListener('click',()=>document.querySelector('#trialMessageModal').hidden=true);
document.querySelector('#quotationClose')?.addEventListener('click',()=>document.querySelector('#quotationModal').hidden=true);
document.querySelector('#quotationBackdrop')?.addEventListener('click',()=>document.querySelector('#quotationModal').hidden=true);
function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));}
function fitQuotationPreview(){
 const viewport=document.querySelector('.quotation-preview-viewport'),paper=document.querySelector('#quotationPaper');
 if(!viewport||!paper)return;
 const scale=Math.min((viewport.clientWidth-20)/743,(viewport.clientHeight-20)/1050,1);
 paper.style.setProperty('--quotation-preview-scale',String(Math.max(.1,scale)));
 viewport.style.setProperty('--quotation-preview-width',Math.round(743*scale)+'px');
 viewport.style.setProperty('--quotation-preview-height',Math.round(1050*scale)+'px');
}
window.addEventListener('resize',fitQuotationPreview);
function renderQuotationPreview(customerName,issueDate){const target=document.querySelector('#quotationPaper');const parsedDate=new Date(issueDate+'T00:00:00+09:00');const date=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(parsedDate).replace(/\. /g,'.').replace(/\.$/,'');const quoted=parts.filter(p=>p.quote);const rows=quoted.map((p,i)=>{const q=p.quote,o=p.options||q.options||{},s=geometryBounds(p.geometry).size,thumb=p.thumbnail||(p.geometry?makeThumbnail(p.geometry,o.colorHex):null),support=o.support==='none'?'서포트 없음':o.support==='everywhere'?'전체 서포트':'자동 서포트',handling=o.supportHandling==='remove'?'서포트 제거':'서포트 미제거';return '<tr><td>'+(i+1)+'</td><td><span class="paper-model-thumb">'+(isModelThumbnail(thumb)?'<img src="'+escapeHtml(thumb)+'" alt="모델 미리보기">':'3D')+'</span><b>'+escapeHtml(p.name)+'</b><br><small>'+formatNumber(s.x)+' × '+formatNumber(s.y)+' × '+formatNumber(s.z)+' mm</small></td><td>'+formatNumber(o.quantity||1)+'</td><td>'+formatMoney(q.unitPrice)+'</td><td>'+formatMoney(q.total)+'</td><td>'+escapeHtml(o.material||'PLA')+' · '+escapeHtml(o.color||'기본')+'<br>'+escapeHtml(o.density??'15')+'% · '+escapeHtml(o.layer??'0.2')+'mm<br>'+support+' · '+handling+'</td></tr>';}).join('');const grand=quoted.reduce((sum,p)=>sum+p.quote.total,0);const documentNo='DQ-'+Date.now().toString().slice(-8);target.innerHTML='<div class="paper-brand"><div class="paper-company-logo">3D</div><div><b>기업명</b><small>영문명 · 3D PRINTING SERVICE</small></div>'+(/^\/experience(?:\/(?:index\.html)?)?$/.test(location.pathname)?'<strong class="paper-stamp">견적샘플</strong>':'')+'</div><div class="paper-rule"></div><div class="paper-title"><h1>견 적 서</h1><span>DOCUMENT · <b>'+date+'</b></span></div><div class="paper-info"><span>문서번호 <b>'+documentNo+'</b></span><span>발급일 <b>'+date+'</b></span><span>공급자 <b>기업명 · 대표자</b></span><span>사업자등록번호 <b>(사업자등록번호)</b></span></div><div class="paper-recipient"><b>'+escapeHtml(customerName)+'</b> 귀하 <small>건명 3D 프린터 출력물 제작</small></div><table class="paper-table"><thead><tr><th>No.</th><th>품목 / 모델 미리보기</th><th>수량</th><th>단가</th><th>금액 (부가세 포함)</th><th>출력 옵션</th></tr></thead><tbody>'+rows+'</tbody></table><div class="paper-total"><strong>총 견적금액 (부가세 포함) <b>'+formatMoney(grand)+'</b></strong></div><div class="paper-notes"><div><b>결제 방법</b><span>(결제 방법)</span></div><div><b>계좌 정보</b><span>(은행명 · 계좌번호 · 예금주)</span></div><div><b>견적 유효기간</b><span>발급일로부터 30일 이내</span></div><div><b>비고</b><span>'+(/^\/experience(?:\/(?:index\.html)?)?$/.test(location.pathname)?'체험하기에서 생성한 견적 샘플이며 실제 발송·결제 효력이 없습니다.':'제작 일정은 협의 후 확정합니다.')+'</span></div></div><footer class="paper-footer"><b>기업명</b><span>주소 (사업장 주소) · 전화 (연락처) · 이메일 (이메일)</span><i>대표자</i></footer>';}
document.querySelector('#quotationPdf')?.addEventListener('click',async()=>{const button=document.querySelector('#quotationPdf'),paper=document.querySelector('#quotationPaper'),customer=document.querySelector('#quotationCustomer').value.trim(),issueDate=document.querySelector('#quotationIssueDate').value,status=document.querySelector('#quotationIssueStatus');if(!customer){status.textContent='고객명을 입력해 주세요.';document.querySelector('#quotationCustomer').focus();return;}if(!issueDate){status.textContent='발급일을 지정해 주세요.';document.querySelector('#quotationIssueDate').focus();return;}if(new Date(issueDate+'T00:00:00+09:00')>new Date()){status.textContent='발급일은 오늘 또는 이전 날짜로 지정해 주세요.';return;}if(typeof window.html2pdf!=='function'){status.textContent='PDF 생성 모듈을 불러오지 못했습니다. 다시 시도해 주세요.';return;}renderQuotationPreview(customer,issueDate);button.disabled=true;button.querySelector('span').textContent='PDF 생성 중…';status.textContent='견적서를 PDF로 생성하고 있습니다.';const host=document.createElement('div');host.style.cssText='position:fixed;left:0;top:0;width:743px;height:1050px;overflow:hidden;z-index:-1000;background:#fff;pointer-events:none';const clone=paper.cloneNode(true);clone.id='quotationPdfExport';clone.classList.remove('quote-paper-export');clone.removeAttribute('aria-hidden');clone.style.cssText='display:block!important;position:relative!important;left:0!important;top:0!important;width:743px!important;height:1050px!important;min-height:1050px!important;max-width:none!important;min-width:0!important;box-sizing:border-box!important;transform:none!important;overflow:hidden!important;margin:0!important;padding:50px 46px!important;background:#fff!important;color:#202a35!important;box-shadow:none!important;flex:none!important';host.append(clone);document.body.append(host);try{await Promise.all([...clone.querySelectorAll('.paper-model-thumb img')].map(img=>img.decode()));const thumbnailPainter=createThumbnailPainter(clone);await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));await window.html2pdf().set({margin:0,filename:'견적서_'+customer.replace(/[\\/:*?"<>|]/g,'_')+'_'+issueDate+'.pdf',image:{type:'jpeg',quality:.98},html2canvas:{scale:2,width:743,height:1050,windowWidth:743,windowHeight:1050,scrollX:0,scrollY:0,useCORS:true,backgroundColor:'#ffffff',logging:false},jsPDF:{unit:'mm',format:'a4',orientation:'portrait',compress:true},pagebreak:{mode:[]}}).from(clone).toContainer().get('container',container=>{Object.assign(container.style,{width:'743px',height:'1050px',left:'0',right:'auto',margin:'0',padding:'0',boxSizing:'border-box',background:'#fff'});thumbnailPainter.capture(container);}).toCanvas().get("canvas",canvas=>thumbnailPainter.paint(canvas)).toPdf().save();status.textContent='견적서 PDF 다운로드가 완료되었습니다.';}catch(error){console.error(error);status.textContent='PDF 생성에 실패했습니다. 다시 시도해 주세요.';}finally{host.remove();button.disabled=false;button.querySelector('span').textContent='견적서 PDF 다운로드';}});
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
  if(busy)return;
  button.disabled=true;button.textContent='서버에서 슬라이싱 중…';result.textContent='선택한 장비 프로파일로 Vercel 서버에서 100mm 큐브를 슬라이싱하고 있습니다…';
  busy=true;
  try{
   const material=document.querySelector('#sampleCubeMaterial').value;
   const response=await fetch('/api/admin-sample-slice',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({material,profileName:getMachineConfig().profileName})});
   const payload=await response.json().catch(()=>({}));
   if(!response.ok||!payload.ok)throw new Error(payload.error||'서버 슬라이싱에 실패했습니다.');
   if(Number(payload.sizeMm)!==100)throw new Error('서버의 큐브 크기가 올바르지 않습니다.');
   const options={...readOptions(),material,quantity:1,supportHandling:'remove'};
   const metrics={grams:Number(payload.grams),seconds:Number(payload.seconds),supportGrams:Number(payload.supportGrams)||0};
   const price=calculatePrice(metrics,options,getRates());
   result.textContent='서버 실제 결과 · '+payload.printer+' · 100mm 큐브 · 재료 '+metrics.grams.toFixed(2)+'g · 예상 금액 '+formatMoney(price.total)+' · 출력 '+formatDuration(metrics.seconds)+' · '+payload.engine;
   recordDiagnostic('sample-server-quote-complete',{material,profileName:payload.profileName,grams:metrics.grams,seconds:metrics.seconds,total:price.total,serverDurationMs:payload.serverDurationMs});
  }catch(error){
   recordDiagnostic('sample-server-quote-failed',{message:error?.message||String(error)});
   result.textContent='계산 실패: '+explainQuoteFailure(error);
  }finally{
   busy=false;button.disabled=false;button.textContent='예상금액 계산하기';updateQuoteButton();
  }
 });;
}
installMaterialControls();syncEnabledMaterials();
document.querySelector('#machineName')?.addEventListener('change',()=>applySelectedMachineProfile(true));
