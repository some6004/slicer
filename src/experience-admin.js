import orcaMachineCatalog from "./orca-machine-profiles.json";
const tabInfo={settings:["기본설정","사업장 정보와 관리자 계정, 구독 상태를 확인하고 설정합니다."],customers:["고객관리","문의 접수 방법을 설정하고 고객이 보낸 견적 내역을 확인합니다."],rates:["견적단가설정","재료비와 작업·장비 비용 등 견적 산출 기준을 확인합니다."],machine:["장비설정","사용 장비의 프로파일과 출력 베드 크기를 확인합니다."],documents:["견적서","프리미엄 전용 문서 생성과 견적서 양식을 미리 확인합니다."]};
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
$$('input[name="theme"]').forEach(i=>i.addEventListener("change",()=>document.documentElement.dataset.theme=i.value==="dark"?"dark":"light"));
$("#companyName").addEventListener("input",e=>$("#companyPreview").textContent=e.target.value||"회사명");
$("#companyEnglish").addEventListener("input",e=>$("#englishPreview").textContent=e.target.value||"영문명");
$("#companyLogo").addEventListener("change",e=>{const f=e.target.files&&e.target.files[0];if(!f)return;if(!f.type.startsWith("image/")){toast("이미지 파일을 선택해 주세요.");return;}const reader=new FileReader();reader.onload=()=>{const img=new Image();img.src=reader.result;$("#logoPreview").innerHTML="";$("#logoPreview").append(img);};reader.readAsDataURL(f);});
$$(".demo-action").forEach(b=>b.addEventListener("click",()=>toast("체험 화면입니다. 실제 구독·결제 변경은 이루어지지 않습니다.")));
$$(".switch input").forEach(i=>i.addEventListener("change",()=>i.closest(".contact-setting").classList.toggle("contact-disabled",!i.checked)));
function customerDetail(index){const c=customers[index];$("#customerModalTitle").textContent=c.name+" 고객 견적 상세";const items=c.items.map((x,i)=>'<div class="model-item"><div class="model-thumb '+(i?"robot":"")+'">'+x.thumb+'</div><div class="model-info"><b>'+x.name+'</b><small>크기 '+x.size+' · 수량 '+x.quantity+'개</small><small>'+x.material+' · '+x.color+' · 밀도 '+x.density+' · 레이어 '+x.layer+'</small><small>'+x.support+'</small></div><div class="model-price"><small>모델 합계</small>'+money(x.total)+'</div></div>').join("");$("#customerDetailContent").innerHTML='<div class="customer-profile"><span>견적 일시 <b>'+c.date+'</b></span><span>고객명 <b>'+c.name+'</b></span><span>전화번호 <b>'+c.phone+'</b></span><span>이메일 <b>'+c.email+'</b></span></div><div class="model-list">'+items+'</div><div class="customer-total"><span>접수 견적 합계</span><b>'+money(c.total)+'</b></div><p class="sample-caption">※ 고객 정보와 모델 정보는 이해를 돕기 위한 가상 예시입니다.</p>';$("#customerModal").hidden=false;}
$$("[data-customer]").forEach(row=>{const open=()=>customerDetail(Number(row.dataset.customer));row.addEventListener("click",open);row.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();open();}});});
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
function renderDocument(index){const c=customers[index];$("#paperCustomer").textContent=c.name;const sub=index===0?35000:56364,tax=index===0?3500:5636,grand=index===0?38500:62000;$("#paperSubtotal").textContent=money(sub);$("#paperTax").textContent=money(tax);$("#paperGrandTotal").textContent=money(grand);$("#paperRows").innerHTML=c.items.map((x,i)=>'<tr><td>'+(i+1)+'</td><td><span class="paper-model-thumb">'+x.thumb+'</span><b>'+x.name+'</b><br><small>'+x.size+'</small></td><td>'+x.quantity+'</td><td>'+money(x.unit)+'</td><td>'+money(x.total)+'</td><td>'+x.material+' · '+x.color+'<br>'+x.density+' · '+x.layer+'<br>'+x.support+'</td></tr>').join("");}
$$("[data-generate]").forEach(b=>b.addEventListener("click",()=>{renderDocument(Number(b.dataset.generate));$("#documentTitle").textContent="견 적 서";$$(".doc-type").forEach(t=>t.classList.toggle("active",t.dataset.docType==="견적서"));$("#quotePreviewModal").hidden=false;}));
$$(".doc-type").forEach(b=>b.addEventListener("click",()=>{$$(".doc-type").forEach(t=>t.classList.toggle("active",t===b));const t=b.dataset.docType;$("#documentTitle").textContent=t==="견적서"?"견 적 서":t==="거래명세서"?"거 래 명 세 서":"납 품 확 인 서";}));
$("#saveDocumentPdf").addEventListener("click",()=>{toast("브라우저 인쇄창에서 'PDF로 저장'을 선택하세요.");setTimeout(()=>window.print(),250);});
const ORCA_MACHINE_PROFILES=orcaMachineCatalog.profiles||[];
const ORCA_PROFILE_BY_NAME=new Map(ORCA_MACHINE_PROFILES.map(profile=>[profile.profileName,profile]));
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
 modelSelect.addEventListener("change",applySelectedMachineProfile);
 applySelectedMachineProfile();
}
populateMachineProfiles();
$("#sampleCubeDemo")?.addEventListener("click",()=>toast("실제 슬라이싱 엔진은 체험 관리자 화면에 연결하지 않았습니다."));
document.addEventListener("keydown",e=>{if(e.key==="Escape")$$(".modal-backdrop:not([hidden])").forEach(m=>m.hidden=true);});
