import orcaMachineCatalog from "./orca-machine-profiles.json";
import { OrcaSlicerEngine } from "./orca-engine.js";
const adminRouteParts = location.pathname.split("/").filter(Boolean);
const isDevAdminPath = /^\/dev\/admin(?:\/(?:index\.html)?)?$/.test(location.pathname);
const isExperienceAdmin = /^\/experience\/admin(?:\/(?:index\.html)?)?$/.test(location.pathname);
let adminDeploymentEnvironment = "unknown";
if (isDevAdminPath) {
  try {
    const environmentResponse = await fetch("/api/tenant-admin?action=environment", { cache: "no-store" });
    const environmentData = await environmentResponse.json();
    if (environmentResponse.ok) adminDeploymentEnvironment = environmentData.environment;
  } catch {}
}
window.DANCHU_ADMIN_ENV = adminDeploymentEnvironment;
const isRealTenantAdmin = isDevAdminPath || (adminRouteParts.length >= 2
  && adminRouteParts[1] === "admin"
  && /^[a-z0-9]{5,24}$/.test(adminRouteParts[0])
  && !["experience", "tenant"].includes(adminRouteParts[0]));
if (isRealTenantAdmin) {
  import("./experience-admin-tenant.js");
} else if (isExperienceAdmin) {
  document.documentElement.classList.remove("tenant-admin-auth-required");
  document.querySelector("#tenantAdminAuth").hidden = true;
  document.querySelector('[data-tab="community"]')?.remove();
  document.querySelector('[data-panel="community"]')?.remove();
const tabInfo={settings:["기본설정","사업장 정보와 관리자 계정, 구독 상태를 확인하고 설정합니다."],customers:["고객관리","문의 접수 방법을 설정하고 고객이 보낸 견적 내역을 확인합니다."],rates:["견적단가설정","재료비와 작업·장비 비용 등 견적 산출 기준을 확인합니다."],machine:["장비설정","사용 장비의 프로파일과 출력 베드 크기를 확인합니다."],documents:["견적서","프리미엄 전용 문서 생성과 견적서 양식을 미리 확인합니다."],community:["게시판","관리자 게시판과 업계 커뮤니티에서 의견을 공유합니다."]};
const thumbs={holder:`<svg viewBox="0 0 120 90" aria-hidden="true"><path d="M20 20h80v13H20zM27 33v39h12V33m42 0v39h12V33M18 72h84v7H18z" fill="#8ca6ad" stroke="#45616a" stroke-width="3" stroke-linejoin="round"/><path d="M38 20v-8h44v8" fill="none" stroke="#45616a" stroke-width="3" stroke-linecap="round"/></svg>`,clip:`<svg viewBox="0 0 120 90" aria-hidden="true"><path d="M35 18c-15 0-23 12-23 27s8 27 23 27h12V58H35c-7 0-10-5-10-13s3-13 10-13h50c7 0 10 5 10 13s-3 13-10 13H73v14h12c15 0 23-12 23-27s-8-27-23-27z" fill="#6f9f91" stroke="#365e53" stroke-width="3"/><path d="M48 18v54m25-54v54" stroke="#365e53" stroke-width="3"/></svg>`,robot:`<svg viewBox="0 0 120 90" aria-hidden="true"><path d="M43 15h34v10H43zM32 28h56v37H32z" rx="8" fill="#a7aeb8" stroke="#596675" stroke-width="3"/><rect x="43" y="39" width="10" height="8" rx="3" fill="#3c6570"/><rect x="67" y="39" width="10" height="8" rx="3" fill="#3c6570"/><path d="M47 55h26M43 65v13m34-13v13M32 39H20v18h12m56-18h12v18H88" fill="none" stroke="#596675" stroke-width="5" stroke-linecap="round"/></svg>`};
const customers=[
{name:"김민준",phone:"010-2345-6789",email:"minjun@example.com",date:"2026.12.21. 14:32",total:38500,items:[{name:"desk_holder.stl",size:"118 × 74 × 42 mm",quantity:2,material:"PLA",color:"블랙",density:"15%",layer:"0.20 mm",support:"자동 생성 · 제거 후 발송",unit:12500,total:25000,thumb:thumbs.holder},{name:"cable_clip.stl",size:"52 × 24 × 18 mm",quantity:1,material:"PETG",color:"화이트",density:"20%",layer:"0.20 mm",support:"서포트 없음",unit:10000,total:10000,thumb:thumbs.clip}]},
{name:"이서연",phone:"010-9876-5432",email:"seoyeon@example.com",date:"2026.12.20. 10:08",total:62000,items:[{name:"mini_robot.3mf",size:"96 × 88 × 132 mm",quantity:1,material:"PLA-CF",color:"그레이",density:"20%",layer:"0.16 mm",support:"자동 생성 · 제거 후 발송",unit:62000,total:62000,thumb:thumbs.robot}]}
];
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],money=n=>new Intl.NumberFormat("ko-KR").format(n)+"원";
let toastTimer;
function toast(msg){const el=$("#toast");el.textContent=msg;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),2400);}
function setTab(name){$$(".tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===name));$$(".tab-panel").forEach(p=>p.classList.toggle("active",p.dataset.panel===name));$("#pageTitle").textContent=tabInfo[name][0];$("#pageDescription").textContent=tabInfo[name][1];window.scrollTo({top:0,behavior:"smooth"});}
$$(".tab").forEach(b=>b.addEventListener("click",()=>setTab(b.dataset.tab)));
const THEME_KEY="slicer.quote.theme.v1",THEME_LOCK_KEY="slicer.quote.theme.locked.v1";
function applyLockedTheme(theme,save=true){
 const selected=theme==="dark"?"dark":"light";
 document.documentElement.dataset.theme=selected;
 $$('input[name="theme"]').forEach(i=>i.checked=i.value===selected);
 if(save){try{localStorage.setItem(THEME_KEY,selected);localStorage.setItem(THEME_LOCK_KEY,"true");}catch{}}
}
let initialTheme="light";try{initialTheme=localStorage.getItem(THEME_KEY)||"light";}catch{}
applyLockedTheme(initialTheme,false);
$$('input[name="theme"]').forEach(i=>i.addEventListener("change",()=>applyLockedTheme(i.value,true)));
$("#companyName").addEventListener("input",e=>$("#companyPreview").textContent=e.target.value||"회사명");
$("#companyEnglish").addEventListener("input",e=>$("#englishPreview").textContent=e.target.value||"영문명");
$("#companyLogo").addEventListener("change",e=>{const f=e.target.files&&e.target.files[0];if(!f)return;if(!f.type.startsWith("image/")){toast("이미지 파일을 선택해 주세요.");return;}const reader=new FileReader();reader.onload=()=>{const img=new Image();img.src=reader.result;img.alt="회사 로고";$("#logoPreview").replaceChildren(img);};reader.readAsDataURL(f);});
$("#companyLogoUrl")?.addEventListener("input",()=>{const url=$("#companyLogoUrl").value.trim(),preview=$("#logoPreview");if(url){const img=new Image();img.src=url;img.alt="회사 로고";preview.replaceChildren(img);}else{preview.textContent="3D";}});
$$(".demo-action").forEach(b=>b.addEventListener("click",()=>toast("체험 화면입니다. 실제 구독·결제 변경은 이루어지지 않습니다.")));
$$(".switch input").forEach(i=>i.addEventListener("change",()=>i.closest(".contact-setting").classList.toggle("contact-disabled",!i.checked)));
function customerDetail(index){const c=customers[index];$("#customerModalTitle").textContent=c.name+" 고객 견적 상세";const items=c.items.map((x,i)=>'<div class="model-item"><div class="model-thumb '+(i?"robot":"")+'">'+x.thumb+'</div><div class="model-info"><b>'+x.name+'</b><small>크기 '+x.size+' · 수량 '+x.quantity+'개</small><small>'+x.material+' · '+x.color+' · 밀도 '+x.density+' · 레이어 '+x.layer+'</small><small>'+x.support+'</small></div><div class="model-price"><small>모델 합계</small>'+money(x.total)+'</div></div>').join("");$("#customerDetailContent").innerHTML='<div class="customer-profile"><span>견적 일시 <b>'+c.date+'</b></span><span>고객명 <b>'+c.name+'</b></span><span>전화번호 <b>'+c.phone+'</b></span><span>이메일 <b>'+c.email+'</b></span></div><div class="model-list">'+items+'</div><div class="customer-file-actions" style="display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 0;border-top:1px solid var(--line,#e5e7eb);border-bottom:1px solid var(--line,#e5e7eb);margin:16px 0"><div style="display:grid;gap:6px"><b>접수 파일</b><small>파일은 접수일로부터 7일간 보관되며 이후 삭제됩니다. 삭제된 파일이나 원본·추가 파일이 필요하면 고객에게 직접 요청해 주세요.</small></div><button type="button" class="secondary" disabled aria-disabled="true">파일 다운로드</button></div><div class="customer-total"><span>접수 견적 합계</span><b>'+money(c.total)+'</b></div><p class="sample-caption">※ 고객 정보와 모델 정보는 이해를 돕기 위한 가상 예시입니다.</p>';$("#customerModal").hidden=false;}
$$("[data-customer-detail]").forEach(button=>button.addEventListener("click",()=>customerDetail(Number(button.dataset.customerDetail))));
const searchInput=$("#customerSearch");
searchInput?.addEventListener("input",()=>{
 const q=searchInput.value.trim().toLocaleLowerCase("ko-KR");let visible=0;
 $$('.customer-table [data-customer]').forEach(row=>{const c=customers[Number(row.dataset.customer)];const hay=[c.name,c.phone,c.email].join(" ").toLocaleLowerCase("ko-KR");const show=!q||hay.includes(q);row.hidden=!show;if(show)visible++;});
 $("#customerSearchCount").textContent="검색 결과 "+visible+"건";
});
// Live link preview for the two optional URL-based contact methods.
$$("[data-link-preview]").forEach(preview=>{
 const setting=preview.closest(".contact-setting");
 const fields=setting?.querySelectorAll("input:not([type=checkbox])");
 if(!fields||fields.length<2)return;
 const [labelInput,urlInput]=fields;
 const update=()=>{
  const label=(labelInput.value||"문의하기").trim()||"문의하기";
  let url="";
  try{const parsed=new URL(urlInput.value.trim());if(["http:","https:"].includes(parsed.protocol))url=parsed.href;}catch{}
  preview.replaceChildren();
  const caption=document.createElement("span");caption.textContent="고객 화면 링크 미리보기";preview.append(caption);
  if(url){const a=document.createElement("a");a.href=url;a.target="_blank";a.rel="noopener noreferrer";a.textContent=label+" ↗";preview.append(a);preview.classList.remove("is-empty");}
  else{const em=document.createElement("em");em.textContent="URL을 입력하면 링크가 생성됩니다.";preview.append(em);preview.classList.add("is-empty");}
 };
 labelInput.addEventListener("input",update);urlInput.addEventListener("input",update);update();
});
$("#openDocumentSettings").addEventListener("click",()=>$("#documentSettingsModal").hidden=false);
$$("[data-close]").forEach(b=>b.addEventListener("click",()=>$("#"+b.dataset.close).hidden=true));
$$(".modal-backdrop").forEach(b=>b.addEventListener("click",e=>{if(e.target===b)b.hidden=true;}));
function todayISO(){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const values=Object.fromEntries(parts.map(p=>[p.type,p.value]));return values.year+"-"+values.month+"-"+values.day;}
function updateDocumentDate(value){
 const iso=value||todayISO();const [y,m,d]=iso.split("-");const formatted=`${y}.${m}.${d}.`;
 $("#paperDate").textContent=formatted;$("#paperDateLabel").textContent=`${y}. ${m}. ${d}.`;
}
$("#documentDate").value=todayISO();updateDocumentDate($("#documentDate").value);
function fitA4Preview(){
 const viewport=$(".document-preview-viewport"),paper=$("#quotationPaper");if(!viewport||!paper)return;
 const width=paper.offsetWidth,height=paper.offsetHeight;
 if(!width||!height)return;
 const scale=Math.min((viewport.clientWidth-24)/width,(viewport.clientHeight-24)/height,1);
 paper.style.setProperty("--preview-scale",String(Math.max(.01,scale)));
 viewport.style.setProperty("--preview-width",Math.round(width*scale)+"px");
 viewport.style.setProperty("--preview-height",Math.round(height*scale)+"px");
}
const previewObserver=new ResizeObserver(()=>fitA4Preview());
previewObserver.observe($(".document-preview-viewport"));
window.addEventListener("resize",fitA4Preview);

$("#documentDate").addEventListener("change",e=>updateDocumentDate(e.target.value));
function renderDocument(index){const c=customers[index];$("#paperCustomer").textContent=c.name;const sub=index===0?35000:56364,tax=index===0?3500:5636,grand=index===0?38500:62000;$("#paperSubtotal").textContent=money(sub);$("#paperTax").textContent=money(tax);$("#paperGrandTotal").textContent=money(grand);$("#paperRows").innerHTML=c.items.map((x,i)=>'<tr><td>'+(i+1)+'</td><td><span class="paper-model-thumb">'+x.thumb+'</span><b>'+x.name+'</b><br><small>'+x.size+'</small></td><td>'+x.quantity+'</td><td>'+money(x.unit)+'</td><td>'+money(x.total)+'</td><td>'+x.material+' · '+x.color+'<br>'+x.density+' · '+x.layer+'<br>'+x.support+'</td></tr>').join("");}
$$("[data-generate]").forEach(b=>b.addEventListener("click",()=>{renderDocument(Number(b.dataset.generate));$("#documentTitle").textContent="견 적 서";$$(".doc-type").forEach(t=>t.classList.toggle("active",t.dataset.docType==="견적서"));$("#quotePreviewModal").hidden=false;requestAnimationFrame(()=>{fitA4Preview();requestAnimationFrame(fitA4Preview);});}));
$$(".doc-type").forEach(b=>b.addEventListener("click",()=>{$$(".doc-type").forEach(t=>t.classList.toggle("active",t===b));const t=b.dataset.docType;$("#documentTitle").textContent=t==="견적서"?"견 적 서":t==="거래명세서"?"거 래 명 세 서":"납 품 확 인 서";}));
$("#saveDocumentPdf").addEventListener("click",async()=>{
 const button=$("#saveDocumentPdf"),paper=$("#quotationPaper");
 if(typeof window.html2pdf!=="function"){toast("PDF 생성 모듈을 불러오지 못했습니다. 네트워크 연결을 확인해 주세요.");return;}
 button.disabled=true;button.textContent="PDF 생성 중…";
 const exportHost=document.createElement("div");
 exportHost.style.cssText="position:fixed;left:0;top:0;width:743px;height:1050px;overflow:hidden;z-index:-1000;background:#fff;pointer-events:none";
 const clone=paper.cloneNode(true);clone.id="quotationPdfExport";
 clone.style.cssText="display:block!important;position:relative!important;left:0!important;top:0!important;width:743px!important;height:1050px!important;min-height:1050px!important;max-width:none!important;min-width:0!important;box-sizing:border-box!important;transform:none!important;overflow:hidden!important;margin:0!important;padding:50px 46px!important;background:#fff!important;color:#202a35!important;box-shadow:none!important;flex:none!important";
 exportHost.append(clone);document.body.append(exportHost);
 try{
  const customer=$("#paperCustomer").textContent.trim()||"고객",date=$("#documentDate").value||todayISO();
  const title=$("#documentTitle").textContent.replace(/\\s/g,"")||"견적서";
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  await window.html2pdf().set({margin:0,filename:title+"_"+customer+"_"+date+".pdf",image:{type:"jpeg",quality:.98},html2canvas:{scale:2,width:743,height:1050,windowWidth:743,windowHeight:1050,scrollX:0,scrollY:0,useCORS:true,backgroundColor:"#ffffff",logging:false},jsPDF:{unit:"mm",format:"a4",orientation:"portrait",compress:true},pagebreak:{mode:[]}}).from(clone).toContainer().get("container",container=>{Object.assign(container.style,{width:"743px",height:"1050px",left:"0",right:"auto",top:"0",margin:"0",padding:"0",boxSizing:"border-box",background:"#fff"});}).toCanvas().toPdf().save();
  toast("A4 PDF 파일 다운로드를 시작했습니다.");
 }catch(error){console.error(error);toast("PDF 생성에 실패했습니다. 다시 시도해 주세요.");}
 finally{exportHost.remove();button.disabled=false;button.textContent="PDF 저장";fitA4Preview();}
});
const ORCA_MACHINE_PROFILES=orcaMachineCatalog.profiles||[];
const ORCA_PROFILE_BY_NAME=new Map(ORCA_MACHINE_PROFILES.map(profile=>[profile.profileName,profile]));
function updateCubeMachineLabel(){const profile=ORCA_PROFILE_BY_NAME.get($("#machineName")?.value);$("#cubeMachineName").textContent=profile?.name||$("#machineName")?.selectedOptions?.[0]?.textContent||"선택 장비";}
function applySelectedMachineProfile(){
 const profile=ORCA_PROFILE_BY_NAME.get($("#machineName")?.value);
 if(!profile)return;
 $("#bedSizeX").value=String(profile.x);$("#bedSizeY").value=String(profile.y);$("#bedSizeZ").value=String(profile.z);$("#nozzleDiameter").value=profile.nozzle+" mm";
}
function populateMachineProfiles(){
 const brandSelect=$("#machineBrand"),modelSelect=$("#machineName");if(!brandSelect||!modelSelect)return;
 const grouped=new Map();
 for(const profile of ORCA_MACHINE_PROFILES){if(!grouped.has(profile.brand))grouped.set(profile.brand,[]);grouped.get(profile.brand).push(profile);}
 const brands=[...grouped.keys()].sort((a,b)=>a.localeCompare(b));
 brandSelect.replaceChildren(...brands.map(brand=>{const option=document.createElement("option");option.value=brand;option.textContent=brand;return option;}));
 const populateModels=(brand,preferred="")=>{
  const profiles=grouped.get(brand)||[];
  modelSelect.replaceChildren(...profiles.map(profile=>{const option=document.createElement("option");option.value=profile.profileName;option.textContent=profile.name+" · "+profile.nozzle+"mm 노즐 ("+profile.x+"×"+profile.y+"×"+profile.z+"mm)";return option;}));
  if(profiles.some(profile=>profile.profileName===preferred))modelSelect.value=preferred;
  else if(profiles.some(profile=>profile.profileName==="Bambu Lab P2S 0.4 nozzle"))modelSelect.value="Bambu Lab P2S 0.4 nozzle";
  else if(profiles.length)modelSelect.value=profiles[0].profileName;
 };
 const initial=ORCA_PROFILE_BY_NAME.get("Bambu Lab P2S 0.4 nozzle")||ORCA_MACHINE_PROFILES[0];
 brandSelect.value=initial?.brand||brands[0]||"";
 populateModels(brandSelect.value,initial?.profileName||"");
 brandSelect.addEventListener("change",()=>{populateModels(brandSelect.value);applySelectedMachineProfile();});
 modelSelect.addEventListener("change",()=>{applySelectedMachineProfile();updateCubeMachineLabel();});
 applySelectedMachineProfile();updateCubeMachineLabel();
}
populateMachineProfiles();

const DEMO_RATES_KEY="danchu.admin.demo.rates.v1",DEMO_MACHINE_KEY="danchu.admin.demo.machine.v1";
const rateIds=["ratePLA","ratePETG","rateABS","ratePLACF","rateTPU"];
const workRateInputs=$$(".rate-field input[type=number]");
const allRateInputs=[...rateIds.map(id=>$("#"+id)),...workRateInputs].filter(Boolean);
function loadDemoSettings(){
 try{
  const rates=JSON.parse(localStorage.getItem(DEMO_RATES_KEY)||"null");
  if(rates)allRateInputs.forEach((el,i)=>{if(rates.values?.[i]!=null)el.value=rates.values[i];});
  if(rates?.enabled)rateIds.forEach((id,i)=>{const box=$("#"+id)?.closest(".material-rate-row")?.querySelector('input[type=checkbox]');if(box)box.checked=!!rates.enabled[i];});
  const machine=JSON.parse(localStorage.getItem(DEMO_MACHINE_KEY)||"null");
  if(machine?.profileName&&ORCA_PROFILE_BY_NAME.has(machine.profileName)){
   const profile=ORCA_PROFILE_BY_NAME.get(machine.profileName);$("#machineBrand").value=profile.brand;$("#machineBrand").dispatchEvent(new Event("change"));$("#machineName").value=profile.profileName;applySelectedMachineProfile();
  }
 }catch{}
}
loadDemoSettings();
$("#saveRates")?.addEventListener("click",()=>{
 const enabled=rateIds.map(id=>!!$("#"+id)?.closest(".material-rate-row")?.querySelector('input[type=checkbox]')?.checked);
 try{localStorage.setItem(DEMO_RATES_KEY,JSON.stringify({values:allRateInputs.map(el=>el.value),enabled}));toast("견적단가 설정을 이 브라우저의 체험 환경에 저장했습니다.");}catch{toast("브라우저 저장공간을 사용할 수 없습니다.");}
});
$("#saveMachine")?.addEventListener("click",()=>{
 const profile=ORCA_PROFILE_BY_NAME.get($("#machineName").value);if(!profile){toast("장비 프로파일을 선택해 주세요.");return;}
 try{localStorage.setItem(DEMO_MACHINE_KEY,JSON.stringify({profileName:profile.profileName}));toast("장비 설정을 이 브라우저의 체험 환경에 저장했습니다.");}catch{toast("브라우저 저장공간을 사용할 수 없습니다.");}
});

function cubeBinarySTL(size=50){
 const faces=[
 [[0,0,0],[0,0,size],[0,size,size],[0,size,0]],
 [[size,0,0],[size,size,0],[size,size,size],[size,0,size]],
 [[0,0,0],[size,0,0],[size,0,size],[0,0,size]],
 [[0,size,0],[0,size,size],[size,size,size],[size,size,0]],
 [[0,0,0],[0,size,0],[size,size,0],[size,0,0]],
 [[0,0,size],[size,0,size],[size,size,size],[0,size,size]]
 ];
 const buffer=new ArrayBuffer(84+faces.length*2*50),view=new DataView(buffer);
 const header=new TextEncoder().encode("Danchu Lab 50mm cube · admin demo OrcaSlicer");
 new Uint8Array(buffer,0,Math.min(80,header.length)).set(header.slice(0,80));view.setUint32(80,faces.length*2,true);
 let offset=84;
 const tri=(a,b,c)=>{
  const ab=b.map((v,i)=>v-a[i]),ac=c.map((v,i)=>v-a[i]);
  const n=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
  const len=Math.hypot(...n)||1;
  for(const v of n)view.setFloat32(offset,v/len,true),offset+=4;
  for(const p of [a,b,c])for(const v of p)view.setFloat32(offset,v,true),offset+=4;
  view.setUint16(offset,0,true);offset+=2;
 };
 for(const [a,b,c,d] of faces){tri(a,b,c);tri(a,c,d);}
 return new Uint8Array(buffer);
}
function cubeSliceConfig(material,profile){
 const nozzle=String(profile.nozzle||0.4);
 const settings={...(profile.settings||{}),...(profile.processSettings||{})};
 const temps={PLA:["220","55"],PETG:["245","70"],ABS:["260","100"],"PLA-CF":["230","55"],TPU:["230","35"]}[material]||["220","55"];
 return {
  ...settings,
  printer_model:profile.name,printer_settings_id:profile.profileName,print_settings_id:settings.print_settings_id||"0.20mm Standard",
  bed_size_x:String(profile.x),bed_size_y:String(profile.y),printable_height:String(profile.z),nozzle_diameter:nozzle,
  layer_height:"0.2",initial_layer_print_height:"0.2",wall_loops:"2",top_shell_layers:"4",bottom_shell_layers:"4",
  sparse_infill_density:"15%",sparse_infill_pattern:"gyroid",filament_type:material,filament_colour:"#FFFFFF",
  nozzle_temperature:temps[0],nozzle_temperature_initial_layer:temps[0],bed_temperature:temps[1],bed_temperature_initial_layer:temps[1],
  enable_support:"0",support_type:"tree(auto)",center_object:"1"
 };
}
function parseCubeStats(bytes,material){
 const gcode=new TextDecoder().decode(bytes);
 const pick=patterns=>{for(const p of patterns){const m=gcode.match(p);if(m){const nums=(m[1]||"").match(/[\d.]+/g);if(nums?.length)return nums.map(Number).reduce((a,b)=>a+b,0);}}return null;};
 let grams=pick([/total filament used\s*\[g\]\s*[:=]\s*([^;\r\n]+)/i,/total filament weight\s*\[g\]\s*[:=]\s*([^;\r\n]+)/i]);
 const volume=pick([/^\s*;\s*filament used\s*\[cm3\]\s*[:=]\s*([^\r\n]+)/im,/^\s*;\s*total filament volume\s*\[cm3\]\s*[:=]\s*([^\r\n]+)/im]);
 const density={PLA:1.26,PETG:1.28,ABS:1.04,"PLA-CF":1.22,TPU:1.22}[material]||1.24;
 if(!(grams>0)&&volume>0)grams=volume*density;
 const t=(gcode.match(/total estimated time\s*[:=]\s*([^;\r\n]+)/i)||gcode.match(/estimated printing time(?: \(normal mode\))?\s*[:=]\s*([^;\r\n]+)/i))?.[1]||"";
 let seconds=0;for(const m of t.matchAll(/([\d.]+)\s*(d|h|m|s)/gi)){seconds+=Number(m[1])*({d:86400,h:3600,m:60,s:1}[m[2].toLowerCase()]);}
 if(!seconds){const mm=t.match(/(?:(\d+):)?(\d+):(\d+)/);if(mm)seconds=Number(mm[1]||0)*3600+Number(mm[2])*60+Number(mm[3]);}
 const cura=gcode.match(/^\s*;\s*TIME\s*:\s*([\d.]+)/im);if(!seconds&&cura)seconds=Number(cura[1]);
 if(!(grams>0)||!(seconds>0))throw new Error("슬라이싱 결과에서 필라멘트 사용량 또는 예상 출력시간을 읽지 못했습니다.");
 return {grams,seconds,gcodeBytes:bytes.byteLength};
}
let sampleBusy=false;
$("#sampleCubeDemo")?.addEventListener("click",async()=>{
 if(sampleBusy)return;
 const result=$("#sampleCubeResult"),button=$("#sampleCubeDemo"),material=$("#sampleCubeMaterial").value,profile=ORCA_PROFILE_BY_NAME.get($("#machineName").value);
 if(!profile){toast("장비 프로파일을 먼저 선택해 주세요.");return;}
 const enabled=rateIds.map(id=>!!$("#"+id)?.closest(".material-rate-row")?.querySelector('input[type=checkbox]')?.checked);
 const matIndex={PLA:0,PETG:1,ABS:2,"PLA-CF":3,TPU:4}[material];
 if(!enabled[matIndex]){toast("선택한 소재가 비활성화되어 있습니다.");return;}
 sampleBusy=true;button.disabled=true;button.textContent="서버 슬라이싱 중…";result.textContent="Vercel 서버에서 OrcaSlicer 엔진을 초기화하고 있습니다.";
 try{
  const response=await fetch('/api/admin-sample-slice',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({material,profileName:profile.profileName})});
  const data=await response.json();if(!response.ok||!data.ok)throw new Error(data.error||`서버 요청 실패 (${response.status})`);
  const values=allRateInputs.map(el=>Math.max(0,Number(el.value)||0));
  const rates={PLA:values[0]??40,PETG:values[1]??45,ABS:values[2]??45,"PLA-CF":values[3]??120,TPU:values[4]??100,machineRate:values[5]??3000,setupFee:values[6]??1000,supportBaseFee:values[7]??500,supportRate:values[8]??20,minimumFee:values[9]??3000};
  // Use the original slicer estimate.
  const adjustedSeconds=Number(data.seconds);
  const materialCost=data.grams*rates[material],machineCost=adjustedSeconds/3600*rates.machineRate,raw=materialCost+machineCost+rates.setupFee;
  const total=Math.max(rates.minimumFee,Math.ceil(raw/100)*100);
  result.textContent=`서버 실제 결과 · ${data.printer} · 기본값 적용 · 재료 ${data.grams.toFixed(2)}g · 출력 ${formatSeconds(adjustedSeconds)} · 예상 견적 ${new Intl.NumberFormat("ko-KR").format(total)}원 · 서버 ${((data.serverDurationMs||0)/1000).toFixed(1)}초`;
 }catch(error){result.textContent="서버 슬라이싱 실패 · "+(error?.message||String(error));}
 finally{sampleBusy=false;button.disabled=false;button.textContent="서버에서 미리 계산";}
});
function formatSeconds(seconds){const n=Math.round(seconds),h=Math.floor(n/3600),m=Math.floor(n%3600/60),s=n%60;return [h?h+"시간":"",m?m+"분":"",(!h&&!m)||s?s+"초":""].filter(Boolean).join(" ");}
document.addEventListener("keydown",e=>{if(e.key==="Escape")$(".modal-backdrop:not([hidden])").forEach(m=>m.hidden=true);});

const requestedAdminTab = new URLSearchParams(location.search).get("tab");
if (requestedAdminTab && requestedAdminTab !== 'community' && tabInfo[requestedAdminTab]) setTab(requestedAdminTab);

const demoContactKey = "danchu.experience.contact-settings.v1";
try {
  const stored = JSON.parse(localStorage.getItem(demoContactKey) || "null");
  if (Array.isArray(stored)) $$(".contact-setting").forEach((row, index) => {
    const item = stored[index]; if (!item) return;
    const checkbox = row.querySelector("input[type=checkbox]"); checkbox.checked = !!item.enabled;
    checkbox.dispatchEvent(new Event("change"));
    row.querySelectorAll("input:not([type=checkbox])").forEach((field, i) => { field.value = item.values?.[i] || ""; field.dispatchEvent(new Event("input")); });
  });
} catch {}
$("#saveContactSettings")?.addEventListener("click", () => {
  const status = $("#contactSaveStatus");
  try {
    for (const row of $$(".contact-setting")) {
      if (!row.querySelector("input[type=checkbox]")?.checked) continue;
      for (const field of row.querySelectorAll("input:not([type=checkbox])")) if (!field.reportValidity()) return;
    }
    localStorage.setItem(demoContactKey, JSON.stringify($$(".contact-setting").map(row => ({
      enabled: !!row.querySelector("input[type=checkbox]")?.checked,
      values: [...row.querySelectorAll("input:not([type=checkbox])")].map(field => field.value.trim())
    }))));
    status.dataset.state = "success"; status.textContent = "체험 문의정보가 저장되었습니다."; toast("체험 문의정보를 저장했습니다.");
  } catch { status.dataset.state = "error"; status.textContent = "저장할 수 없습니다. 다시 시도해 주세요."; }
});
const contactSettingsToggle = $("#contactSettingsToggle");
const contactSettingsContent = $("#contactSettingsContent");
contactSettingsToggle?.addEventListener("click", () => {
  const expanded = contactSettingsToggle.getAttribute("aria-expanded") !== "true";
  contactSettingsToggle.setAttribute("aria-expanded", String(expanded));
  contactSettingsToggle.closest(".contact-settings-card")?.classList.toggle("is-collapsed", !expanded);
  contactSettingsContent.hidden = !expanded;
});

}
