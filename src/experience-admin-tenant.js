import {isPremiumPlan,PREMIUM_REQUIRED} from "./plan-access.js";
import {formatCubeQuote,sampleMaterialEnabled} from "./sample-cube-quote.js";
import {isModelThumbnail,legacyModelThumbnail} from "./quote-thumbnail.js";
import {saveCustomerQuotationPdf} from "./customer-quotation-pdf.js";
import orcaMachineCatalog from "./orca-machine-profiles.json";

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const parts = location.pathname.split("/").filter(Boolean);
const developmentAdmin = /^\/dev\/admin(?:\/(?:index\.html)?)?$/.test(location.pathname);
const developmentPreview = developmentAdmin && window.DANCHU_ADMIN_ENV === "preview";
const requestedTenant = new URLSearchParams(location.search).get("tenant");
const slug = developmentAdmin
  ? String(requestedTenant || "saasqa").toLowerCase()
  : decodeURIComponent(parts[0] || "").toLowerCase();
const money = value => new Intl.NumberFormat("ko-KR").format(Number(value || 0)) + "원";
const dateText = value => value ? new Date(value).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" }) : "-";
const auth = $("#tenantAdminAuth");
const authForm = $("#tenantAdminLoginForm");
const authError = $("#tenantAdminLoginError");
const authButton = $("#tenantAdminLoginButton");
const main = $(".admin-main");
const tabs = $(".admin-tabs");
const rememberKey='danchu-admin-remember:'+slug;
const remembered=()=>{try{return localStorage.getItem(rememberKey)==='1';}catch{return false;}};
const setRemember=value=>{try{if(value)localStorage.setItem(rememberKey,'1');else localStorage.removeItem(rememberKey);}catch{}};
let context = null;
const premium=()=>isPremiumPlan(context?.tenant?.plan);
function applyPlan(){
 const allowed=premium(),tab=$('[data-tab="documents"]'),panel=$('[data-panel="documents"]');
 tab.textContent=allowed?"견적서":"견적서 🔒";
 tab.title=allowed?"":PREMIUM_REQUIRED;
 const lock=panel.querySelector(".premium-lock-card");
 lock.querySelector("p").textContent=allowed?"견적서 생성, 거래명세서 및 납품확인서 출력은 프리미엄 전용 기능입니다.":PREMIUM_REQUIRED;
 for(const card of panel.querySelectorAll(":scope > .card:not(.premium-lock-card)"))card.style.display=allowed?"":"none";
 if(!allowed){$("#documentSettingsModal").hidden=true;$("#quotePreviewModal").hidden=true;}
}
let quotes = [];
let selectedQuote = null;
let savedSettings = {};
let toastTimer = null;
let emergencySession = false;
let logoValue = "";
let logoPending = Promise.resolve();
let logoSelection = 0;

function renderLogoPreview(url) {
  const logo = $("#logoPreview");
  logo.replaceChildren();
  if (!url) { logo.textContent = "3D"; return; }
  const image = document.createElement("img");
  image.src = url; image.alt = "회사 로고";
  image.style.cssText = "max-width:100%;max-height:100%;object-fit:contain";
  logo.append(image);
}

async function readCompanyLogo(file) {
  if (!file.type.startsWith("image/")) throw new Error("이미지 파일을 선택해 주세요.");
  if (file.size > 5 * 1024 * 1024) throw new Error("로고 파일은 최대 5MB까지 첨부할 수 있습니다.");
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image(); image.src = objectUrl; await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("이미지를 읽을 수 없습니다.");
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL("image/png");
    const webp = canvas.toDataURL("image/webp", 0.92);
    return webp.startsWith("data:image/webp;") && webp.length < png.length ? webp : png;
  } finally { URL.revokeObjectURL(objectUrl); }
}

function toast(message) {
  const element = $("#toast");
  if (!element) return;
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove("show"), 2600);
}

async function api(action, method = "GET", body = undefined) {
  const response = await fetch("/api/tenant-admin?action=" + encodeURIComponent(action), {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: method === "GET" ? {} : { "Content-Type": "application/json" },
    ...(method === "GET" ? {} : { body: JSON.stringify(body || {}) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.ok === false) throw new Error(data?.error || "요청을 처리하지 못했습니다.");
  return data;
}

function showLogin(message = "") {
  document.documentElement.classList.add("tenant-admin-auth-required");
  auth.hidden = false;
  $("#tenantAdminLogout").hidden = true;
  authError.textContent = message;
  $("#tenantAdminPassword").value = "";
  main?.classList.add("tenant-admin-locked");
  $("#tenantAdminPassword").focus();
}

function showAdmin() {
  auth.hidden = true;
  document.documentElement.classList.remove("tenant-admin-auth-required");
  main?.classList.remove("tenant-admin-locked");
  $("#tenantAdminLogout").hidden = false;
}

function setTab(name) {
  $$(".admin-tabs .tab").forEach(button => button.classList.toggle("active", button.dataset.tab === name));
  $$(".tab-panel").forEach(panel => panel.classList.toggle("active", panel.dataset.panel === name));
  const title = $("#pageTitle");
  const description = $("#pageDescription");
  const active = $(`.admin-tabs .tab[data-tab="${name}"]`);
  if (title && active) title.textContent = active.textContent.trim();
  if (description) {
    const summaries = {
      settings: "업체 정보와 구독 상태, 계정 보안을 관리합니다.",
      customers: "문의 접수 방법과 고객이 제출한 실제 견적을 관리합니다.",
      rates: "실제 고객 견적에 적용되는 소재·작업 단가를 설정합니다.",
      machine: "업체에서 사용하는 장비 프로파일과 출력 영역을 설정합니다.",
      documents: "접수된 견적을 이용해 견적서와 거래 문서를 생성합니다.",
      community: "단추연구소에 문의하거나 커뮤니티 공간을 이용하세요.",
    };
    description.textContent = name==="documents"&&!premium()?PREMIUM_REQUIRED:summaries[name] || "";
  }
  if (name === "customers") loadQuotes();
  if (name === "documents" && premium()) renderDocumentList();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function fillCompany(contextData) {
  const tenant = contextData.tenant || {};
  const settingRow = contextData.settings || {};
  savedSettings = settingRow.settings || {};
  const companyName = tenant.companyName || settingRow.company_name || "업체 관리자";
  const englishName = settingRow.english_name || "";
  const logoUrl = settingRow.logo_url || "";
  $(".brand-copy b").textContent = companyName;
  $(".brand-copy small").textContent = englishName || tenant.slug || slug;
  const quoteLink = $("#headerQuoteLink");
  if (quoteLink) {
    quoteLink.href = developmentPreview
      ? "/dev/quote/?tenant=" + encodeURIComponent(tenant.slug || slug)
      : "/" + encodeURIComponent(tenant.slug || slug) + "/";
    quoteLink.textContent = "자동견적페이지 ↗";
  }
  $("#companyName").value = companyName;
  $("#companyEnglish").value = englishName;
  logoValue = logoUrl;
  const logoInput = $("#companyLogoUrl");
  logoInput.value = logoUrl.startsWith("data:image/") ? "" : logoUrl;
  logoInput.placeholder = logoUrl.startsWith("data:image/") ? "업로드된 로고 이미지" : "https://.../logo.png";
  $("#companyPreview").textContent = companyName;
  $("#englishPreview").textContent = englishName || "영문명";
  for (const logo of [$("#logoPreview"), $(".admin-header .mark")]) {
    if (!logo) continue;
    logo.replaceChildren();
    if (logoUrl) {
      const image = document.createElement("img");
      image.src = logoUrl;
      image.alt = "회사 로고";
      logo.append(image);
    } else logo.textContent = "3D";
  }
  $("#tenantAdminEmail").value = savedSettings.notificationEmail || tenant.email || "";
  const theme = settingRow.theme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  $$('input[name="theme"]').forEach(input => { input.checked = input.value === theme; });
  try { localStorage.setItem("slicer.quote.theme.v1", theme); } catch {}
  fillContactSettings(savedSettings.contactSettings || {});
  fillDocumentSettings(savedSettings.document || {});
}

function readContactSettings() {
  return $$(".contact-setting").map(setting => {
    const checkbox = $("input[type=checkbox]", setting);
    const fields = $$('input:not([type="checkbox"])', setting);
    return { enabled: !!checkbox?.checked, values: fields.map(field => field.value.trim()) };
  });
}

function fillContactSettings(data) {
  if (!Array.isArray(data)) data = [];
  $$(".contact-setting").forEach((setting, index) => {
    const item = data[index] || {};
    const checkbox = $("input[type=checkbox]", setting);
    if (checkbox) checkbox.checked = item.enabled === true;
    const fields = $$('input:not([type="checkbox"])', setting);
    fields.forEach((field, i) => { field.value = String(item.values?.[i] ?? ""); field.dispatchEvent(new Event("input")); });
    setting.classList.toggle("contact-disabled", !checkbox?.checked);
  });
}

function fillDocumentSettings(data) {
  const fields = $$("#documentSettingsModal .modal-form-grid input");
  fields.forEach((field, index) => { field.value = data.values?.[index] ?? ""; });
  (data.fields || []).forEach((checked, index) => {
    const input = $(`#documentSettingsModal [data-document-field="${index}"]`);
    if (input) input.checked = checked !== false;
  });
  const note = $("#documentSettingsModal .note-field textarea");
  if (note && data.note != null) note.value = data.note;
}

function readDocumentSettings() {
  return {
    values: $$("#documentSettingsModal .modal-form-grid input").map(input => input.value.trim()),
    fields: $$("#documentSettingsModal [data-document-field]").map(input => input.checked),
    note: $("#documentSettingsModal .note-field textarea")?.value.trim() || "",
  };
}

function fillBilling(data) {
  const tenant = data.tenant || {};
  const sub = data.subscription || {};
  const code = sub.plan_code || tenant.plan || "basic";
  const planNames = { basic: "BASIC", premium: "PREMIUM", premium_coupon: "PREMIUM TRIAL" };
  const statusNames = { active: "정상 이용 중", trial: "체험 중", past_due: "자동결제 실패", cancelled: "해지됨", unpaid: "결제 정보 없음" };
  $("#tenantPlanCode").textContent = planNames[code] || String(code).toUpperCase();
  $("#tenantPlanName").textContent = statusNames[sub.status || tenant.subscriptionStatus] || "요금제 이용";
  $("#tenantRenewalAmount").textContent = sub.renewal_amount ? money(sub.renewal_amount) : "-";
  $("#tenantNextBilling").textContent = sub.next_billing_at ? "다음 결제 예정일 " + new Date(sub.next_billing_at).toLocaleDateString("ko-KR") : "다음 결제일 미정";
  const cancel = $("#tenantCancelSubscription");
  const update = $("#tenantUpdateBillingCard");
  const isCancelled = sub.status === "cancelled";
  cancel.textContent = sub.cancel_at_period_end ? "구독 유지하기" : "구독 해지";
  cancel.disabled = !sub.provider || isCancelled;
  update.disabled = !sub.provider || isCancelled || Boolean(sub.cancel_at_period_end);
  const card = sub.metadata?.card || {};
  const statusPill = $("[data-panel=\"settings\"] .status-pill");
  if (statusPill) statusPill.textContent = statusNames[sub.status || tenant.subscriptionStatus] || sub.status || tenant.subscriptionStatus || "상태 미확인";
  const historyHeading = $("[data-panel=\"settings\"] .history-heading span");
  if (historyHeading) historyHeading.textContent = "실제 결제 내역";
  const exampleNote = $("[data-panel=\"settings\"] .subscription-summary + .subscription-actions + #tenantBillingStatus + .sample-caption");
  if (exampleNote) exampleNote.textContent = "결제 내역은 실제 구독 정보를 기준으로 표시됩니다.";
  $$('[data-panel="settings"] .sample-caption').forEach(note => {
    if (note.textContent.includes("예시이며 실제 결제")) note.textContent = "구독과 결제 상태는 실제 계정 정보를 기준으로 표시됩니다.";
  });
  const historyBody = $("[data-panel=\"settings\"] .history-heading")?.nextElementSibling?.querySelector("tbody");
  if (historyBody) {
    historyBody.replaceChildren();
    if (sub.last_billed_at) {
      const row = document.createElement("tr");
      const date = document.createElement("td"); date.textContent = dateText(sub.last_billed_at);
      const content = document.createElement("td"); content.textContent = "정기 구독 결제";
      const method = document.createElement("td"); method.textContent = card.number ? (card.company || "카드") + " " + card.number : "등록 결제수단";
      const amount = document.createElement("td"); amount.textContent = money(sub.renewal_amount || 0);
      const statusCell = document.createElement("td"); statusCell.textContent = statusNames[sub.status] || sub.status || "-";
      row.append(date,content,method,amount,statusCell); historyBody.append(row);
    } else {
      const row = document.createElement("tr"), cell = document.createElement("td");
      cell.colSpan = 5; cell.textContent = "표시할 실제 결제 이력이 없습니다."; row.append(cell); historyBody.append(row);
    }
  }
  const billingStatus = $("#tenantBillingStatus");
  billingStatus.textContent = card.number ? "등록 카드: " + (card.company || "카드") + " " + card.number : "등록된 결제 카드 정보가 없습니다.";
}

function applyAccess(data) {
  const access = data.access || {};
  const banner = $("#tenantEmergencyBanner");
  emergencySession = Boolean(access.isEmergencySession);
  if (emergencySession) {
    banner.classList.add("visible");
    const expires = access.emergencySessionExpiresAt ? new Date(access.emergencySessionExpiresAt).toLocaleString("ko-KR") : "만료 시간 미확인";
    banner.textContent = "운영지원 세션으로 접속 중입니다. 세션 만료: " + expires + " · 접속 기록이 보관됩니다.";
  } else banner.classList.remove("visible");
  const locked = Boolean(access.readOnly);
  if (locked) {
    const note = document.createElement("div");
    note.className = "tenant-admin-emergency-banner visible";
    note.textContent = "자동결제 실패로 설정 변경이 제한된 읽기 전용 상태입니다.";
    banner.after(note);
  }
  ["tenantSaveBasic", "saveContactSettings", "saveRates", "saveMachine", "saveDocumentSettings", "tenantChangePassword", "tenantCancelSubscription", "tenantUpdateBillingCard"].forEach(id => {
    const element = $("#" + id);
    if (element) element.disabled = locked || (emergencySession && ["tenantChangePassword", "tenantCancelSubscription", "tenantUpdateBillingCard"].includes(id));
  });
  if (emergencySession) {
    $("#tenantPasswordStatus").textContent = "운영지원 세션에서는 업체 관리자 비밀번호를 변경할 수 없습니다.";
    $("#tenantBillingStatus").textContent = "운영지원 세션에서는 구독·결제수단을 변경할 수 없습니다.";
  }
  if (locked) {
    $$('[data-panel="settings"] input, [data-panel="settings"] select, [data-panel="rates"] input, [data-panel="machine"] select').forEach(el => { el.disabled = true; });
    $("#tenantCancelSubscription").disabled = false;
  }
}

function fillPricing(data) {
  const priceMap = Object.fromEntries((data.pricing || []).map(item => [item.material, item.pricePerGram]));
  const pricingDetails = savedSettings.pricing || {};
  const values = {
    ratePLA: priceMap.PLA ?? 40,
    ratePETG: priceMap.PETG ?? 45,
    rateABS: priceMap.ABS ?? 45,
    ratePLACF: priceMap["PLA-CF"] ?? 120,
    rateTPU: priceMap.TPU ?? 100,
    machineRate: pricingDetails.machineRate ?? 3000,
    setupFee: pricingDetails.setupFee ?? 1000,
    supportBaseFee: pricingDetails.supportBaseFee ?? 500,
    supportRate: pricingDetails.supportRate ?? 20,
    minimumFee: pricingDetails.minimumFee ?? 3000,
  };
  Object.entries(values).forEach(([id, value]) => { const field = $("#" + id); if (field) field.value = value; });
  const enabled = pricingDetails.materialEnabled || {};
  const ids = ["ratePLA", "ratePETG", "rateABS", "ratePLACF", "rateTPU"];
  const materials = ["PLA", "PETG", "ABS", "PLA-CF", "TPU"];
  ids.forEach((id, index) => {
    const checkbox = $("#" + id)?.closest(".material-rate-row")?.querySelector('input[type="checkbox"]');
    if (checkbox) checkbox.checked = enabled[materials[index]] !== false;
  });
}

const materialFields = [
  ["PLA", "ratePLA"], ["PETG", "ratePETG"], ["ABS", "rateABS"], ["PLA-CF", "ratePLACF"], ["TPU", "rateTPU"],
];
async function savePricing() {
  const pricing = materialFields.map(([material, id]) => ({
    material,
    pricePerGram: Math.max(0, Number($("#" + id).value) || 0),
    pricePerMinute: 0,
    minimumOrderAmount: 0,
  }));
  const materialEnabled = Object.fromEntries(materialFields.map(([material, id]) => [
    material, $("#" + id).closest(".material-rate-row").querySelector('input[type="checkbox"]').checked,
  ]));
  const details = {
    machineRate: Number($("#machineRate").value) || 0,
    setupFee: Number($("#setupFee").value) || 0,
    supportBaseFee: Number($("#supportBaseFee").value) || 0,
    supportRate: Number($("#supportRate").value) || 0,
    minimumFee: Number($("#minimumFee").value) || 0,
    materialEnabled,
  };
  await api("pricing", "POST", { pricing, details });
  savedSettings.pricing = details;
  toast("견적 단가를 서버에 저장했습니다.");
  await loadContext();
}

function fillMachine(data) {
  const groups = new Map();
  for (const profile of (orcaMachineCatalog.profiles || [])) {
    if (!groups.has(profile.brand)) groups.set(profile.brand, []);
    groups.get(profile.brand).push(profile);
  }
  const brand = $("#machineBrand");
  const model = $("#machineName");
  brand.replaceChildren(...[...groups.keys()].sort((a,b) => a.localeCompare(b)).map(name => new Option(name, name)));
  const profile = data.machine?.profile || "Bambu Lab P2S 0.4 nozzle";
  const selected = (orcaMachineCatalog.profiles || []).find(item => item.profileName === profile)
    || (orcaMachineCatalog.profiles || []).find(item => item.profileName === "Bambu Lab P2S 0.4 nozzle")
    || orcaMachineCatalog.profiles?.[0];
  function populate(preferred = selected?.profileName) {
    const list = groups.get(brand.value) || [];
    model.replaceChildren(...list.map(item => new Option(
      item.name + " · " + item.nozzle + "mm 노즐 (" + item.x + "×" + item.y + "×" + item.z + "mm)", item.profileName
    )));
    if (list.some(item => item.profileName === preferred)) model.value = preferred;
  }
  brand.value = selected?.brand || "";
  populate(profile);
  brand.onchange = () => { populate(); updateBed(); };
  model.onchange = updateBed;
  updateBed();
  function updateBed() {
    const item = (orcaMachineCatalog.profiles || []).find(profileItem => profileItem.profileName === model.value);
    if (!item) return;
    $("#bedSizeX").value = item.x;
    $("#bedSizeY").value = item.y;
    $("#bedSizeZ").value = item.z;
    $("#nozzleDiameter").value = item.nozzle + " mm";
    $("#cubeMachineName").textContent = item.name;
  }
}

function renderQuoteRows() {
  const tbody = $(".customer-table", $('[data-panel="customers"]'))?.querySelector("tbody");
  if (!tbody) return;
  tbody.replaceChildren();
  const query = $("#customerSearch").value.trim().toLocaleLowerCase("ko-KR");
  const filtered = quotes.filter(quote => [quote.customerName, quote.customerPhone, quote.customerEmail, quote.quoteNumber]
    .some(value => String(value || "").toLocaleLowerCase("ko-KR").includes(query)));
  $("#customerSearchCount").textContent = query ? "검색 결과 " + filtered.length + "건" : "총 " + quotes.length + "건";
  if (!filtered.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td"); cell.colSpan = 4; cell.textContent = "접수된 견적이 없습니다.";
    row.append(cell); tbody.append(row); return;
  }
  filtered.forEach(quote => {
    const index = quotes.indexOf(quote);
    const row = document.createElement("tr"); row.className = "clickable-row"; row.dataset.customer = String(index);
    const date = document.createElement("td"); date.textContent = dateText(quote.createdAt);
    const name = document.createElement("td"); const nameStrong = document.createElement("b"); nameStrong.textContent = quote.customerName || "고객"; name.append(nameStrong);
    const total = document.createElement("td"); total.className = "align-right"; const totalStrong = document.createElement("b"); totalStrong.textContent = money(quote.total); total.append(totalStrong);
    const action = document.createElement("td"); const button = document.createElement("button"); button.type = "button"; button.className = "mini-secondary"; button.textContent = "상세"; button.dataset.customerDetail = String(index); action.append(button);
    row.append(date,name,total,action); tbody.append(row);
    row.addEventListener("click", event => { if (!event.target.closest("button")) showQuoteDetail(quote); });
    button.addEventListener("click", event => { event.stopPropagation(); showQuoteDetail(quote); });
  });
}

function showQuoteDetail(quote) {
  selectedQuote = quote;
  $("#customerModalTitle").textContent = (quote.customerName || "고객") + " 고객 견적 상세 · " + (quote.quoteNumber || "");
  const host = $("#customerDetailContent"); host.replaceChildren();
  const profile = document.createElement("div"); profile.className = "customer-profile";
  const addInfo = (label,value) => { const span = document.createElement("span"); const strong = document.createElement("b"); strong.textContent = value || "-"; span.append(document.createTextNode(label + " "),strong); profile.append(span); };
  addInfo("접수 일시", dateText(quote.createdAt)); addInfo("고객명", quote.customerName); addInfo("전화번호", quote.customerPhone); addInfo("이메일", quote.customerEmail);
  host.append(profile);
  const list = document.createElement("div"); list.className = "model-list";
  (quote.items || []).forEach(item => {
    const card = document.createElement("div"); card.className = "model-item";
    const info = document.createElement("div"); info.className = "model-info";
    const name = document.createElement("b"); name.textContent = item.fileName || "model.stl";
    const size = document.createElement("small"); size.textContent = "크기 " + [item.x,item.y,item.z].map(v => Number(v || 0).toFixed(1)).join(" × ") + " mm · 수량 " + Number(item.quantity || 1) + "개";
    const detail = document.createElement("small"); detail.textContent = [item.material,item.color,"밀도 " + (item.infillPercent ?? 15) + "%","레이어 " + (item.layerHeight ?? 0.2) + " mm"].join(" · ");
    const support = document.createElement("small"); support.textContent = item.supports ? (item.supportHandling === "remove" ? "서포트 생성 · 제거" : "서포트 생성 · 유지") : "서포트 없음";
    info.append(name,size,detail,support);
    const price = document.createElement("div"); price.className = "model-price"; price.textContent = money(item.lineTotal || item.unitPrice || 0);
    card.append(info,price); list.append(card);
  });
  host.append(list);
  const files = Array.isArray(quote.files) ? quote.files : [];
  const expired = Number.isFinite(Date.parse(quote.createdAt)) && Date.now()-Date.parse(quote.createdAt)>=7*24*60*60*1000;
  const filePanel = document.createElement("div"); filePanel.className="customer-file-panel";
  const heading = document.createElement("b"); heading.textContent="접수 파일"; filePanel.append(heading);
  const caption = document.createElement("small");
  caption.textContent=expired?"파일 보관 기간(7일)이 만료되었습니다.":files.length?"접수 파일은 7일 동안 다운로드할 수 있습니다.":"저장된 첨부 파일이 없습니다.";
  filePanel.append(caption);
  if (!files.length || expired) {
    const button=document.createElement("button");button.type="button";button.className="mini-secondary";button.disabled=true;button.textContent="파일 다운로드";filePanel.append(button);
  } else files.forEach((file,index)=>{
    const row=document.createElement("div");row.className="customer-file-row";
    const name=String(file.pathname||"").split("/").pop().replace(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}-/i,"")||"model.stl";
    const label=document.createElement("span");label.textContent=name;
    const button=document.createElement("button");button.className="mini-secondary";button.type="button";button.textContent="파일 다운로드";
    button.addEventListener("click",async()=>{
      button.disabled=true;button.textContent="다운로드 중…";
      try{
        const params=new URLSearchParams({action:"download-file",quoteId:quote.id,index:String(index)});
        const response=await fetch("/api/tenant-admin?"+params,{credentials:"same-origin",cache:"no-store"});
        if(!response.ok){
          const data=await response.json().catch(()=>({}));
          throw new Error(response.status===404||response.status===410?"파일이 만료되었거나 삭제되었습니다.":data.error==="ADMIN_SESSION_EXPIRED"?"관리자 페이지에 다시 로그인해 주세요.":"파일을 불러오지 못했습니다.");
        }
        const url=URL.createObjectURL(await response.blob());const link=document.createElement("a");
        link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
        toast("파일 다운로드를 시작했습니다.");
      }catch(error){toast(error.message);}
      finally{button.disabled=false;button.textContent="파일 다운로드";}
    });
    row.append(label,button);filePanel.append(row);
  });
  host.append(filePanel);
  $("#customerModal").hidden = false;
}

async function loadQuotes() {
  const body = $(".customer-table", $('[data-panel="customers"]'))?.querySelector("tbody");
  if (body) body.innerHTML = '<tr><td colspan="4">실제 고객 견적을 불러오는 중…</td></tr>';
  try {
    const data = await api("quotes");
    quotes = data.quotes || [];
    renderQuoteRows();
    renderDocumentList();
  } catch (error) {
    if (body) body.innerHTML = '<tr><td colspan="4">' + error.message + '</td></tr>';
  }
}

function renderDocumentList() {
  if(!premium())return;
  const tbody = $('[data-panel="documents"] .customer-table tbody');
  if (!tbody) return;
  tbody.replaceChildren();
  const badge = $('[data-panel="documents"] .chip.soft');
  if (badge) badge.textContent = "실제 접수 " + quotes.length + "건";
  if (!quotes.length) {
    const row = document.createElement("tr"); const cell = document.createElement("td"); cell.colSpan = 4; cell.textContent = "견적서로 생성할 접수 내역이 없습니다."; row.append(cell); tbody.append(row); return;
  }
  quotes.forEach((quote,index) => {
    const row = document.createElement("tr");
    const date = document.createElement("td"); date.textContent = dateText(quote.createdAt);
    const name = document.createElement("td"); name.textContent = quote.customerName || "고객";
    const total = document.createElement("td"); total.className = "align-right"; total.textContent = money(quote.total);
    const action = document.createElement("td"); const button = document.createElement("button"); button.className = "mini-primary"; button.type = "button"; button.textContent = "견적서 생성"; button.addEventListener("click",() => openQuoteDocument(quote)); action.append(button);
    row.append(date,name,total,action); tbody.append(row);
  });
}

function fitA4Preview() {
  const viewport=$(".document-preview-viewport"),paper=$("#quotationPaper");
  if(!viewport||!paper||!viewport.clientWidth||!viewport.clientHeight||!paper.offsetWidth||!paper.offsetHeight)return;
  const scale=Math.min((viewport.clientWidth-24)/paper.offsetWidth,(viewport.clientHeight-24)/paper.offsetHeight,1);
  paper.style.setProperty("--preview-scale",String(Math.max(0.01,scale)));
}
const previewObserver=new ResizeObserver(fitA4Preview);
previewObserver.observe($(".document-preview-viewport"));
window.addEventListener("resize",fitA4Preview);

let pendingQuoteThumbnails=Promise.resolve();
async function openQuoteDocument(quote) {
  if(!premium())return toast(PREMIUM_REQUIRED);
  try{await api("document-access");}catch(error){toast(error.message);return;}
  selectedQuote = quote;
  const tenant = context.tenant || {};
  const settingRow = context.settings || {};
  const doc = savedSettings.document || {};
  const values = doc.values || [];
  const show = doc.fields || [];
  $("#paperCustomer").textContent = quote.customerName || "고객";
  $("#paperDate").textContent = new Date().toLocaleDateString("ko-KR").replaceAll(". ",".").replace(/\.$/,".");
  $("#paperDateLabel").textContent = new Date().toLocaleDateString("ko-KR");
  $("#documentTitle").textContent = "견 적 서";
  const paperBrand = $(".paper-brand");
  if (paperBrand) {
    const logo = $(".paper-company-logo",paperBrand); logo.replaceChildren(); logo.style.removeProperty("background-image");
    if (settingRow.logo_url) { const image = document.createElement("img"); image.src = settingRow.logo_url; image.alt = "회사 로고"; logo.append(image); }
    else { logo.textContent="3D"; }
    $(".paper-brand b").textContent = values[0] || "";
    $(".paper-brand small").textContent = values[8] || "";
  }
  const infos = $$(".paper-info span");
  if (infos[0]) infos[0].textContent = "문서번호 " + (quote.quoteNumber || "-");
  if (infos[1]) infos[1].textContent = "작성일 " + $("#paperDate").textContent;
  if (infos[2]) infos[2].textContent = "공급자 " + [values[0],values[1]].filter(Boolean).join(" · ");
  if (infos[3]) infos[3].textContent = "사업자 정보 " + (values[2] || "미등록");
  const sub = Number(quote.subtotal || quote.total || 0); const total = Number(quote.total || sub); const tax = Math.max(0,total-sub);
  $("#paperSubtotal").textContent=money(sub);$("#paperTax").textContent=money(tax);$("#paperGrandTotal").textContent=money(total);
  const rows = $("#paperRows"); rows.replaceChildren();
  const missingThumbnails=[];
  (quote.items || []).forEach((item,index)=>{
    const row=document.createElement("tr");
    const vals=[String(index+1),item.fileName||"모델",String(item.quantity||1),money(item.unitPrice||0),money(item.lineTotal||0),[item.material,item.color,"밀도 "+(item.infillPercent??15)+"%","레이어 "+(item.layerHeight??0.2),item.supports?"서포트":"서포트 없음"].filter(Boolean).join(" · ")];
    vals.forEach((value,col)=>{
      const cell=document.createElement("td");
      if(col===1){
        const thumb=document.createElement("span");thumb.className="paper-model-thumb";thumb.textContent="3D";
        const setThumbnail=src=>{if(!isModelThumbnail(src))return;const image=document.createElement("img");image.src=src;image.alt="모델 미리보기";thumb.replaceChildren(image);};
        if(isModelThumbnail(item.thumbnail))setThumbnail(item.thumbnail);
        else missingThumbnails.push({item,setThumbnail});
        const wrapper=document.createElement("div");wrapper.className="paper-model-cell";const name=document.createElement("span");name.textContent=value;wrapper.append(thumb,name);cell.append(wrapper);
      }else cell.textContent=value;
      row.append(cell);
    });rows.append(row);
  });
  pendingQuoteThumbnails=(async()=>{let next=0;await Promise.all(Array.from({length:Math.min(3,missingThumbnails.length)},async()=>{while(next<missingThumbnails.length&&selectedQuote===quote){const entry=missingThumbnails[next++];try{const src=await legacyModelThumbnail(quote,entry.item);if(src&&selectedQuote===quote)entry.setThumbnail(src);}catch{}}}));})();
  const notes = $(".paper-notes span");
  const payment = "계좌이체 / 카드결제 협의";
  const account = [values[6],values[7]].filter(Boolean).join(" · ");
  if(notes[0])notes[0].textContent=payment;
  if(notes[1])notes[1].textContent=account.trim() || "계좌 정보 미등록";
  if(notes[2])notes[2].textContent="견적일로부터 30일 이내";
  if(notes[3])notes[3].textContent=doc.note || "제작 일정은 협의 후 확정합니다.";
  const footer = $(".paper-footer");
  if(footer){$("b",footer).textContent=values[0]||"";$("span",footer).textContent=[values[4],values[3],values[5]].filter(Boolean).join(" · ");$("i",footer).textContent=values[1]||"";}
  $("#quotePreviewModal").hidden=false;
  requestAnimationFrame(()=>{fitA4Preview();requestAnimationFrame(fitA4Preview);});
}

async function saveBasic(saveDocument=false) {
  await logoPending;
  const previous = { ...savedSettings };
  previous.notificationEmail = $("#tenantAdminEmail").value.trim();
  previous.contactSettings = readContactSettings();
  delete previous.document;
  if(saveDocument){if(!premium())throw new Error(PREMIUM_REQUIRED);previous.document=readDocumentSettings();}
  await api("settings", "POST", { payload: {
    companyName: $("#companyName").value.trim(),
    englishName: $("#companyEnglish").value.trim(),
    logoUrl: logoValue,
    theme: $("input[name=theme]:checked")?.value || "light",
    settings: previous,
  }});
  const savedLogo = logoValue;
  const refreshed = await loadContext();
  if ((refreshed.settings?.logo_url || "") !== savedLogo) throw new Error("로고가 저장되지 않았습니다. 다시 시도해 주세요.");
  toast("업체 기본정보와 문의 설정을 저장했습니다.");
}

async function saveContactSettings() {
  const button = $("#saveContactSettings"), status = $("#contactSaveStatus");
  if (context?.access?.readOnly || button.disabled) return;
  const settingRow = context?.settings || {};
  for (const field of $$(".contact-setting input:not([type=checkbox])")) {
    if (field.closest(".contact-setting")?.querySelector("input[type=checkbox]")?.checked && !field.reportValidity()) {
      status.dataset.state = "error"; status.textContent = "입력값을 확인해 주세요."; return;
    }
  }
  button.disabled = true; status.dataset.state = ""; status.textContent = "저장 중…";
  try {
    const settings = { ...savedSettings, contactSettings: readContactSettings() };
    delete settings.document;
    await api("settings", "POST", { payload: {
      companyName: context?.tenant?.companyName || settingRow.company_name || "",
      englishName: settingRow.english_name || "", logoUrl: settingRow.logo_url || "",
      theme: settingRow.theme || "light", settings,
    }});
    savedSettings = { ...savedSettings, ...settings };
    if (context?.settings) context.settings.settings = savedSettings;
    status.dataset.state = "success"; status.textContent = "문의하기 정보가 저장되었습니다.";
    toast("문의하기 정보를 저장했습니다.");
  } catch (error) {
    status.dataset.state = "error"; status.textContent = error.message || "저장에 실패했습니다. 다시 시도해 주세요.";
  } finally { button.disabled = Boolean(context?.access?.readOnly); }
}

async function saveMachine() {
  const profile = (orcaMachineCatalog.profiles || []).find(item => item.profileName === $("#machineName").value);
  if (!profile) throw new Error("장비 프로파일을 선택해 주세요.");
  const old = context.machine?.settings || {};
  await api("machine", "POST", { profile: profile.profileName, displayName: profile.name, settings: old });
  toast("장비 설정을 저장했습니다.");
  await loadContext();
}

async function changePassword() {
  const currentPassword=$("#tenantCurrentPassword").value;
  const newPassword=$("#tenantNewPassword").value;
  const confirmPassword=$("#tenantConfirmPassword").value;
  if(newPassword.length<10||newPassword!==confirmPassword) throw new Error("새 비밀번호는 10자 이상이며 확인 값과 일치해야 합니다.");
  await api("password","POST",{currentPassword,newPassword});
  $("#tenantCurrentPassword").value="";$("#tenantNewPassword").value="";$("#tenantConfirmPassword").value="";
  await logout(false);
  showLogin("비밀번호가 변경되었습니다. 새 비밀번호로 다시 로그인해 주세요.");
}

async function changeSubscription() {
  const button=$("#tenantCancelSubscription");
  const cancel = button.textContent !== "구독 유지하기";
  if (cancel && !confirm("현재 결제 기간이 끝나는 시점에 구독을 해지할까요? 기간 종료일까지는 이용할 수 있습니다.")) return;
  if (!cancel && !confirm("구독 해지 예약을 취소하고 정기결제를 유지할까요?")) return;
  button.disabled = true;
  try {
    await api("cancel-subscription", "POST", { cancel });
    $("#tenantBillingStatus").textContent = cancel ? "다음 결제일에 해지되도록 예약했습니다." : "구독 해지 예약을 취소했습니다.";
    await loadContext();
  } catch(error) { $("#tenantBillingStatus").textContent = error.message; }
  finally { button.disabled = false; }
}

async function updateBillingCard() {
  const button=$("#tenantUpdateBillingCard");
  button.disabled=true;$("#tenantBillingStatus").textContent="카드 등록창을 준비하고 있습니다.";
  try {
    const response=await fetch("/api/tenant-admin?action=billing-auth",{cache:"no-store"});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data.ok)throw new Error(data.error||"카드 변경 요청을 준비하지 못했습니다.");
    if(typeof window.TossPayments!=="function")throw new Error("결제 모듈을 불러오지 못했습니다.");
    const toss=window.TossPayments(data.clientKey);
    await toss.payment({customerKey:data.customerKey}).requestBillingAuth({method:"CARD",successUrl:data.successUrl,failUrl:data.failUrl,customerName:data.customerName,customerEmail:data.customerEmail,windowTarget:"self"});
  } catch(error) { $("#tenantBillingStatus").textContent=error.message;button.disabled=false; }
}

async function logout(redirect = true) {
  setRemember(false);
  try { await api("logout","POST"); } catch {}
  if (redirect) location.reload();
}

async function loadContext() {
  const data = await api("context");
  if (!data?.ok) throw new Error(data?.error || "ADMIN_SESSION_EXPIRED");
  if (String(data.tenant?.slug || "").toLowerCase() !== slug) throw new Error("접속한 업체 계정이 일치하지 않습니다.");
  context = data;
  fillCompany(data);
  fillPricing(data);
  fillMachine(data);
  fillBilling(data);
  applyAccess(data);
  applyPlan();
  showAdmin();
  if (!quotes.length) await loadQuotes();
  return data;
}

async function start() {
  // Block the sample screen immediately. A production tenant must never see demo values while auth is loading.
  auth.hidden = false;
  main?.classList.add("tenant-admin-locked");
  $("#tenantAdminSlug").value = slug;
  $(".admin-header .brand").href = location.pathname + location.search;
  if (developmentAdmin && !developmentPreview) {
    showLogin("개발용 관리자 페이지는 개발 미리보기 환경에서 접속해 주세요.");
    authButton.disabled = true;
    return;
  }
  authButton.disabled = false;
  const notice = $(".demo-notice");
  if (notice) {
    notice.innerHTML = developmentPreview
      ? "<b>개발 DB · 테스트 계정</b><span>미리보기 환경의 데이터베이스와 테스트 계정을 사용합니다.</span>"
      : "<b>실제 업체 데이터</b><span>설정과 견적 내역은 업체 계정에 저장되며 고객용 견적 페이지에 적용됩니다.</span>";
  }
  const settingsNotice = $("[data-panel=\"rates\"] .settings-warning p");
  if (settingsNotice) settingsNotice.textContent = "실제 판매 단가를 입력하세요. 저장하면 해당 업체의 고객용 견적에 적용됩니다.";
  const machineNotice = $("[data-panel=\"machine\"] .settings-warning p");
  if (machineNotice) machineNotice.textContent = "선택한 OrcaSlicer 공식 장비 프로파일의 베드 크기와 노즐 정보가 실제 서버 슬라이싱 설정에 저장됩니다.";
  const contactNote = $("[data-panel=\"customers\"] .contact-settings-content .sample-caption");
  if (contactNote) contactNote.textContent = "토글을 켠 항목만 고객용 문의하기 팝업에 노출됩니다. 저장 후 고객용 견적 페이지에 반영됩니다.";
  const quoteNote = $("[data-panel=\"customers\"] .card:last-child .sample-caption");
  if (quoteNote) quoteNote.textContent = "고객이 전용 페이지에서 실제 접수한 견적 내역입니다.";
  const documentNote = $("[data-panel=\"documents\"] .card:nth-of-type(2) .sample-caption");
  if (documentNote) documentNote.textContent = "실제 고객 접수 내역으로 문서를 생성합니다.";
  const documentHint = $("[data-panel=\"documents\"] .document-config-summary small");
  if (documentHint) documentHint.textContent = "서버에 저장되는 업체별 문서 설정";
  const premium = $("[data-panel=\"documents\"] .premium-lock-card");
  if (premium) premium.hidden = false;

  const emergency = location.hash.match(/(?:^#|&)emergency=([a-f0-9]{64})/i)?.[1];
  if (emergency) {
    try {
      const response = await fetch("/api/tenant-admin?action=emergency-login", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: emergency }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error || "ADMIN_SESSION_EXPIRED");
      history.replaceState(null, "", location.pathname + location.search);
      await loadContext();
      return;
    } catch (error) {
      history.replaceState(null, "", location.pathname + location.search);
      showLogin("비상 관리자 세션이 만료되었거나 종료되었습니다. " + error.message);
      return;
    }
  }
  if(remembered()){try{await loadContext();return;}catch{setRemember(false);}}
  showLogin();
}

const passwordDialog=$("#tenantPasswordDialog");
let resetMode="request",temporaryValue="";
function openPasswordDialog(mode,temporary=""){
 resetMode=mode;temporaryValue=temporary;
 $("#tenantPasswordDialogTitle").textContent=mode==="request"?"비밀번호 초기화":"새 비밀번호 설정";
 $("#tenantPasswordDialogText").textContent=mode==="request"?"가입 시 등록한 이메일을 입력해 주세요. 일치하면 임시 비밀번호가 발송됩니다. 발급된 비밀번호는 24시간 이내 변경해 주세요.":"임시 비밀번호로 확인했습니다. 새 비밀번호를 설정한 뒤 다시 로그인해 주세요.";
 $("#tenantResetEmailField").hidden=mode!=="request";$("#tenantResetChangeFields").hidden=mode!=="change";
 $("#tenantResetSubmit").textContent=mode==="request"?"임시 비밀번호 발송":"비밀번호 변경";
 $("#tenantResetEmail").value="";$("#tenantResetNew").value="";$("#tenantResetConfirm").value="";$("#tenantPasswordDialogStatus").textContent="";
 if(!passwordDialog.open)passwordDialog.showModal();
}
$("#tenantForgotPassword").addEventListener("click",()=>openPasswordDialog("request"));
$("#tenantResetClose").addEventListener("click",()=>passwordDialog.close());
passwordDialog.addEventListener("close",()=>{temporaryValue="";$("#tenantResetNew").value="";$("#tenantResetConfirm").value="";});
$("#tenantPasswordDialogForm").addEventListener("submit",async e=>{
 e.preventDefault();const status=$("#tenantPasswordDialogStatus"),button=$("#tenantResetSubmit");status.textContent="";button.disabled=true;
 try{
  if(developmentAdmin){throw new Error("개발용 페이지에서는 실제 비밀번호 초기화를 진행하지 않습니다.");}
  if(resetMode==="request"){const email=$("#tenantResetEmail").value.trim();if(!email||!$("#tenantResetEmail").checkValidity())throw new Error("가입 이메일을 입력해 주세요.");
   const result=await api("password-reset","POST",{slug,email});status.textContent=result.message||"가입 이메일과 일치하면 임시 비밀번호가 발송됩니다.";$("#tenantResetEmail").value="";
  }else{const newPassword=$("#tenantResetNew").value;if(newPassword.length<10||newPassword!==$("#tenantResetConfirm").value||newPassword===temporaryValue)throw new Error("10자 이상의 새 비밀번호를 입력하고 확인 값과 일치시켜 주세요.");
   await api("temporary-password-change","POST",{slug,temporary:temporaryValue,newPassword});passwordDialog.close();showLogin("비밀번호가 변경되었습니다. 새 비밀번호로 로그인해 주세요.");
  }
 }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
});

authForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (developmentAdmin && !developmentPreview) return;
  authError.textContent = "";authButton.disabled=true;authButton.textContent="로그인 중…";
  try {
    const remember=$("#tenantAdminRemember").checked;
    const password=$("#tenantAdminPassword").value;
    const result=await api("login","POST",{slug,password,remember});
    setRemember(remember&&!result.requiresPasswordChange);
    $("#tenantAdminPassword").value="";
    if(result.requiresPasswordChange){openPasswordDialog("change",password);return;}
    await loadContext();
  } catch (error) { authError.textContent = error.message === "INVALID_CREDENTIALS" ? "계정명 또는 비밀번호가 올바르지 않습니다." : error.message; }
  finally { authButton.disabled=false;authButton.textContent="로그인"; }
});

$("#tenantAdminLogout").addEventListener("click",()=>logout());
$$('input[name="theme"]').forEach(input=>input.addEventListener("change",async()=>{
  document.documentElement.dataset.theme=input.value;
  try { await saveBasic(); } catch(error) { toast(error.message); }
}));
$("#companyLogo").addEventListener("change",event=>{
  const file=event.target.files?.[0]; if(!file)return;
  const selection = ++logoSelection;
  logoPending = readCompanyLogo(file).then(data => {
    if (selection !== logoSelection) return;
    logoValue = data;
    $("#companyLogoUrl").value = "";
    $("#companyLogoUrl").placeholder = file.name;
    renderLogoPreview(data);
  }).catch(error => {
    if (selection === logoSelection) { event.target.value = ""; toast(error.message || "로고 이미지를 읽을 수 없습니다."); }
  });
});
$("#headerQuoteLink").href = developmentPreview
  ? "/dev/quote/?tenant=" + encodeURIComponent(slug)
  : "/" + encodeURIComponent(slug) + "/";
$("#headerQuoteLink").textContent = "자동견적페이지 ↗";
$("#tenantSaveBasic").addEventListener("click",async()=>{const button=$("#tenantSaveBasic");button.disabled=true;try{await saveBasic();}catch(error){toast(error.message);}finally{button.disabled=false;}});
$("#saveRates")?.addEventListener("click",async()=>{try{await savePricing();}catch(error){toast(error.message);}});
$("#saveMachine").addEventListener("click",async()=>{const button=$("#saveMachine");button.disabled=true;try{await saveMachine();}catch(error){toast(error.message);}finally{button.disabled=false;}});
$("#tenantChangePassword").addEventListener("click",async()=>{const button=$("#tenantChangePassword");button.disabled=true;try{await changePassword();}catch(error){$("#tenantPasswordStatus").textContent=error.message;}finally{button.disabled=false;}});
$("#tenantCancelSubscription").addEventListener("click",changeSubscription);
$("#tenantUpdateBillingCard").addEventListener("click",updateBillingCard);
$("#customerSearch")?.addEventListener("input",renderQuoteRows);
const today = new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Seoul"});
$("#documentDate").value = today;
$("#documentDate").addEventListener("change",()=>{
  const value=$("#documentDate").value||today;
  const [year,month,day]=value.split("-");
  $("#paperDate").textContent=`${year}.${month}.${day}.`;
  $("#paperDateLabel").textContent=`${year}. ${month}. ${day}.`;
});
$$(".doc-type").forEach(button=>button.addEventListener("click",()=>{
  $$(".doc-type").forEach(item=>item.classList.toggle("active",item===button));
  const title=button.dataset.docType||"견적서";
  $("#documentTitle").textContent=title==="견적서"?"견 적 서":title==="거래명세서"?"거 래 명 세 서":"납 품 확 인 서";
}));
$$("[data-link-preview]").forEach(preview=>{
  const fields=preview.closest(".contact-setting")?.querySelectorAll("input:not([type=checkbox])");
  if(!fields||fields.length<2)return;
  const [label,urlField]=fields;
  const update=()=>{
    let url="";try{const parsed=new URL(urlField.value.trim());if(["https:","http:"].includes(parsed.protocol))url=parsed.href;}catch{}
    preview.replaceChildren();const caption=document.createElement("span");caption.textContent="고객 화면 링크 미리보기";preview.append(caption);
    if(url){const link=document.createElement("a");link.href=url;link.target="_blank";link.rel="noopener noreferrer";link.textContent=(label.value.trim()||"문의하기")+" ↗";preview.append(link);preview.classList.remove("is-empty");}
    else{const empty=document.createElement("em");empty.textContent="URL을 입력하면 링크가 생성됩니다.";preview.append(empty);preview.classList.add("is-empty");}
  };
  label.addEventListener("input",update);urlField.addEventListener("input",update);update();
});
$("#saveDocumentPdf").addEventListener("click",async()=>{
 if(!premium())return toast(PREMIUM_REQUIRED);
 const button=$("#saveDocumentPdf"),paper=$("#quotationPaper");
 if(typeof window.html2pdf!=="function"){toast("PDF 생성 모듈을 불러오지 못했습니다.");return;}
 button.disabled=true;button.textContent="PDF 생성 중…";
 try{await api("document-access");await pendingQuoteThumbnails;const customer=$("#paperCustomer").textContent.trim()||"고객";const date=$("#documentDate").value||today;const title=$("#documentTitle").textContent.replace(/\s/g,"")||"견적서";await saveCustomerQuotationPdf(paper,title+"_"+customer+"_"+date+".pdf");toast("A4 PDF 다운로드를 시작했습니다.");}
 catch(error){console.error(error);toast("PDF 생성에 실패했습니다.");}
 finally{button.disabled=false;button.textContent="PDF 저장";}
});
$("#sampleCubeDemo").addEventListener("click",async()=>{
  const button=$("#sampleCubeDemo"),output=$("#sampleCubeResult"),profile=orcaMachineCatalog.profiles.find(item=>item.profileName===$("#machineName").value);
  if(!profile){toast("장비 프로파일을 선택해 주세요.");return;}
  const material=$("#sampleCubeMaterial").value;
  if(!sampleMaterialEnabled(material)){toast("선택한 소재가 비활성화되어 있습니다.");return;}
  button.disabled=true;button.textContent="서버 슬라이싱 중…";output.textContent="Vercel 서버에서 OrcaSlicer 엔진을 실행하고 있습니다.";
  try{const response=await fetch("/api/admin-sample-slice",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({material,profileName:profile.profileName})});const data=await response.json().catch(()=>({}));if(!response.ok||!data.ok)throw new Error(data.error||"서버 슬라이싱 실패");output.textContent=formatCubeQuote(data,material);
  }catch(error){output.textContent=error.message;}
  finally{button.disabled=false;button.textContent="서버에서 미리 계산";}
});
$("#saveContactSettings")?.addEventListener("click",saveContactSettings);
$("#contactSettingsToggle")?.addEventListener("click",()=>{
  const button=$("#contactSettingsToggle"),content=$("#contactSettingsContent");
  const expanded=button.getAttribute("aria-expanded")==="true";
  button.setAttribute("aria-expanded",String(!expanded));content.hidden=expanded;
  button.closest(".contact-settings-card")?.classList.toggle("is-collapsed",expanded);
});
$$(".contact-setting").forEach(setting=>{
  const checkbox=$("input[type=checkbox]",setting);
  checkbox?.addEventListener("change",()=>setting.classList.toggle("contact-disabled",!checkbox.checked));
});
$("#openDocumentSettings").addEventListener("click",async()=>{if(!premium())return toast(PREMIUM_REQUIRED);try{await api("document-access");$("#documentSettingsModal").hidden=false;}catch(error){toast(error.message);}});
$("#saveDocumentSettings").addEventListener("click",async()=>{
  try { await saveBasic(true); $("#documentSettingsModal").hidden=true; $("#documentSettingsStatus").textContent="문서 설정이 저장되었습니다."; }
  catch(error) { $("#documentSettingsStatus").textContent=error.message; }
});
$$('[data-close]').forEach(button=>button.addEventListener("click",()=>$("#"+button.dataset.close).hidden=true));
$$(".modal-backdrop").forEach(backdrop=>backdrop.addEventListener("click",event=>{if(event.target===backdrop)backdrop.hidden=true;}));
$$(".admin-tabs .tab").forEach(button=>button.addEventListener("click",()=>setTab(button.dataset.tab)));

$("#companyName").addEventListener("input",event=>$("#companyPreview").textContent=event.target.value||"회사명");
$("#companyEnglish").addEventListener("input",event=>$("#englishPreview").textContent=event.target.value||"영문명");
$("#companyLogoUrl").addEventListener("input",()=>{
  ++logoSelection;
  logoPending = Promise.resolve();
  logoValue = $("#companyLogoUrl").value.trim();
  $("#companyLogo").value = "";
  renderLogoPreview(logoValue);
});

start();


