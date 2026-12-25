const devMode=location.pathname.startsWith("/dev/admin/");
const slug=(devMode?new URLSearchParams(location.search).get("tenant"):decodeURIComponent(location.pathname.split("/").filter(Boolean)[0]||"")||"").toLowerCase();
const $=s=>document.querySelector(s);
const loginView=$("#loginView"),app=$("#adminApp");
$("#loginSlug").value=slug;
if(devMode){document.querySelectorAll("#tab-basic input,#tab-basic select,#tab-pricing input,#tab-machine input,#tab-password input,#tab-billing button").forEach(el=>el.disabled=true);}
let context=null;
const call=async(action,method="GET",body)=>{
 if(devMode){
  if(action==="login"&&method==="POST")return {ok:true};
  if(method!=="GET")throw new Error("개발용 미리보기에서는 데이터 변경이 비활성화되어 있습니다.");
  if(action==="context")return {ok:true,tenant:{slug,companyName:"단추연구소 개발 테스트",plan:"premium",subscriptionStatus:"trial"},settings:{company_name:"단추연구소 개발 테스트",settings:{english_name:"DANCHU LAB",theme:"light"}},pricing:[{material:"PLA",pricePerGram:40},{material:"PETG",pricePerGram:45},{material:"ABS",pricePerGram:45},{material:"PLA-CF",pricePerGram:120},{material:"TPU",pricePerGram:100}],machine:{profile:"Bambu Lab P2S 0.4 nozzle",name:"Bambu Lab P2S"},subscription:{plan_code:"premium",status:"trial",next_billing_at:"2027-01-25T00:00:00Z",renewal_amount:49000,provider:"preview",metadata:{card:{company:"테스트 카드",number:"****-****-****-1234"}}},access:{readOnly:false}};
  if(action==="quotes")return {quotes:[{id:"preview-1",createdAt:"2026-12-24T09:30:00Z",quoteNumber:"DEV-0001",customerName:"테스트 고객",total:28900,status:"submitted"},{id:"preview-2",createdAt:"2026-12-23T15:10:00Z",quoteNumber:"DEV-0002",customerName:"샘플 고객",total:12500,status:"reviewing"}]};
  throw new Error("개발용 미리보기에서 지원하지 않는 요청입니다.");
 }
 const response=await fetch("/api/tenant-admin?action="+encodeURIComponent(action),{method,headers:method==="GET"?{}:{"Content-Type":"application/json"},...(method==="GET"?{}:{body:JSON.stringify(body||{})})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok||data?.ok===false)throw new Error(data.error||"요청을 처리하지 못했습니다.");
 return data;
};
function showApp(){loginView.classList.add("hidden");app.classList.remove("hidden");}
function setTab(name){document.querySelectorAll(".nav button").forEach(b=>b.classList.toggle("active",b.dataset.tab===name));document.querySelectorAll(".panel").forEach(p=>p.classList.toggle("active",p.id==="tab-"+name));}
document.querySelectorAll(".nav button").forEach(b=>b.addEventListener("click",()=>setTab(b.dataset.tab)));
function fillContext(data){
 context=data;
 const access=data.access||{},readOnly=Boolean(access.readOnly);
 const banner=$("#accessStatus");
 if(banner){
  banner.classList.toggle("warning",readOnly);
  banner.classList.toggle("normal",!readOnly);
  const until=access.adminGraceUntil?new Date(access.adminGraceUntil).toLocaleString("ko-KR"):"-";
  banner.innerHTML=readOnly
   ? "<strong>견적페이지 사용 중지</strong><span>자동결제 실패로 고객용 견적페이지가 즉시 중지되었습니다. 관리자페이지는 "+until+"까지 접속할 수 있으며, 기존 주문정보 열람 및 파일 다운로드가 가능합니다. 설정 변경은 제한됩니다.</span>"
   : "<strong>견적페이지 정상 운영</strong><span>고객용 견적페이지가 정상적으로 이용 가능한 상태입니다.</span>";
 }
 document.querySelectorAll(".nav button").forEach(button=>{
  const allowed= !readOnly || ["quotes","billing"].includes(button.dataset.tab);
  button.disabled=!allowed;
  button.title=allowed?"": "자동결제 실패로 설정 변경이 제한된 상태입니다.";
 });
 ["saveBasic","savePricing","saveMachine","changePassword","cancelSubscription"].forEach(id=>{const el=$("#"+id);if(el)el.disabled=readOnly;});
 if(readOnly){
  $("#basicStatus").textContent="자동결제 복구 전까지 업체 설정을 변경할 수 없습니다.";
  document.querySelectorAll("#tab-basic input,#tab-basic select,#tab-pricing input,#tab-machine input,#tab-password input").forEach(el=>el.disabled=true);
  setTab("quotes");
 }

 const t=data.tenant||{},s=data.settings||{},raw=s.settings||{},pricing=data.pricing||[];
 $("#companyHeading").textContent=t.companyName||"업체 관리자";$("#accountCaption").textContent=t.slug||slug;
 $("#companyName").value=t.companyName||s.company_name||"";
 $("#englishName").value=s.english_name||"";
 $("#logoUrl").value=s.logo_url||"";
 $("#theme").value=s.theme||"light";
 const priceMap=Object.fromEntries(pricing.map(x=>[x.material,x.pricePerGram]));
 const sub=data.subscription||{};
 const statusNames={active:"정상 이용 중",past_due:"자동결제 실패 · 결제수단 확인 필요",cancelled:"해지됨",trial:"체험 중",unpaid:"미결제"};
 $("#billingPlan").textContent=(sub.plan_code||t.plan||"-").toUpperCase();
 $("#billingState").textContent=sub.cancel_at_period_end?"해지 예약됨":(statusNames[sub.status||t.subscriptionStatus]||sub.status||t.subscriptionStatus||"-");
 $("#billingNextDate").textContent=sub.next_billing_at?new Date(sub.next_billing_at).toLocaleString("ko-KR"):"-";
 $("#billingAmount").textContent=sub.renewal_amount?Number(sub.renewal_amount).toLocaleString("ko-KR")+"원 / 월":"-";
 const card=sub.metadata?.card||{};
 $("#billingCard").textContent=card.number?"등록 카드: "+(card.company||"카드")+" "+card.number:"등록된 카드 정보가 없습니다.";
 const updateCard=$("#updateBillingCard");
 updateCard.disabled=!sub.provider||sub.status==="cancelled"||Boolean(sub.cancel_at_period_end);
 updateCard.textContent=sub.status==="past_due"?"카드 변경 및 미납 결제":"결제 카드 변경";
 const cancelButton=$("#cancelSubscription");
 cancelButton.disabled=!sub.provider||sub.status==="cancelled";
 cancelButton.textContent=sub.cancel_at_period_end?"구독 유지하기":"다음 결제일에 구독 해지";
 const p=raw.pricing||{};
 const values={ratePLA:priceMap.PLA??40,ratePETG:priceMap.PETG??45,rateABS:priceMap.ABS??45,ratePLACF:priceMap["PLA-CF"]??120,rateTPU:priceMap.TPU??100,machineRate:p.machineRate??3000,setupFee:p.setupFee??1000,supportBaseFee:p.supportBaseFee??500,supportRate:p.supportRate??20,minimumFee:p.minimumFee??3000};
 Object.entries(values).forEach(([id,v])=>$("#"+id).value=v);
 $("#machineProfile").value=data.machine?.profile||"Bambu Lab P2S 0.4 nozzle";
 $("#machineDisplay").value=data.machine?.name||"Bambu Lab P2S";
}
async function loadQuotes(){
 const body=$("#quoteRows");body.innerHTML='<tr><td colspan="6">불러오는 중…</td></tr>';
 try{
  const data=await call("quotes");const quotes=data.quotes||[];
  if(!quotes.length){body.innerHTML='<tr><td colspan="6">아직 접수된 견적이 없습니다.</td></tr>';return;}
  body.innerHTML=quotes.map(q=>{
   const date=new Date(q.createdAt).toLocaleString("ko-KR");
   const statusName={submitted:"접수",reviewing:"검토 중",accepted:"승인",rejected:"거절"}[q.status]||q.status;
   return '<tr><td>'+date+'</td><td>'+q.quoteNumber+'</td><td>'+q.customerName+'</td><td>'+Number(q.total||0).toLocaleString("ko-KR")+'원</td><td><span class="status">'+statusName+'</span></td><td><select data-quote="'+q.id+'"><option value="submitted" '+(q.status==="submitted"?"selected":"")+'>접수</option><option value="reviewing" '+(q.status==="reviewing"?"selected":"")+'>검토 중</option><option value="accepted" '+(q.status==="accepted"?"selected":"")+'>승인</option><option value="rejected" '+(q.status==="rejected"?"selected":"")+'>거절</option></select></td></tr>';
  }).join("");
  body.querySelectorAll("select[data-quote]").forEach(select=>{select.disabled=Boolean(context?.access?.readOnly);select.addEventListener("change",async()=>{
   try{await call("quote-status","POST",{quoteId:select.dataset.quote,status:select.value});}catch(e){alert(e.message);await loadQuotes();}
  });});
 }catch(e){body.innerHTML='<tr><td colspan="6">'+e.message+'</td></tr>';}
}
async function loadContext(){
 const data=await call("context");fillContext(data);showApp();await loadQuotes();
}
$("#loginForm").addEventListener("submit",async e=>{
 e.preventDefault();$("#loginError").textContent="";
 try{await call("login","POST",{slug:$("#loginSlug").value.trim().toLowerCase(),password:$("#loginPassword").value});await loadContext();}
 catch(error){$("#loginError").textContent=error.message==="ADMIN_GRACE_EXPIRED"?"자동결제 실패 후 30일이 지나 관리자페이지 이용이 종료되었습니다.":(error.message==="INVALID_CREDENTIALS"?"계정명 또는 비밀번호를 확인해 주세요.":error.message);}
});
$("#saveBasic").addEventListener("click",async()=>{
 const status=$("#basicStatus");status.textContent="저장 중…";
 const previous=context?.settings?.settings||{};
 try{
  await call("settings","POST",{payload:{companyName:$("#companyName").value.trim(),englishName:$("#englishName").value.trim(),logoUrl:$("#logoUrl").value.trim(),theme:$("#theme").value,settings:previous}});
  status.textContent="업체 정보가 저장되었습니다.";await loadContext();
 }catch(e){status.textContent=e.message;}
});
$("#savePricing").addEventListener("click",async()=>{
 const status=$("#pricingStatus");status.textContent="저장 중…";
 const values=Object.fromEntries(["ratePLA","ratePETG","rateABS","ratePLACF","rateTPU","machineRate","setupFee","supportBaseFee","supportRate","minimumFee"].map(id=>[id,Math.max(0,Number($("#"+id).value)||0)]));
 const pricing=[["PLA",values.ratePLA],["PETG",values.ratePETG],["ABS",values.rateABS],["PLA-CF",values.ratePLACF],["TPU",values.rateTPU]].map(([material,pricePerGram])=>({material,pricePerGram,pricePerMinute:0,minimumOrderAmount:0}));
 const details={machineRate:values.machineRate,setupFee:values.setupFee,supportBaseFee:values.supportBaseFee,supportRate:values.supportRate,minimumFee:values.minimumFee};
 try{await call("pricing","POST",{pricing,details});status.textContent="견적 단가가 저장되었습니다.";await loadContext();}
 catch(e){status.textContent=e.message;}
});
$("#saveMachine").addEventListener("click",async()=>{
 const status=$("#machineStatus");status.textContent="저장 중…";
 try{await call("machine","POST",{profile:$("#machineProfile").value.trim(),displayName:$("#machineDisplay").value.trim(),settings:context?.machine?.settings||{}});status.textContent="장비 설정이 저장되었습니다.";await loadContext();}
 catch(e){status.textContent=e.message;}
});
$("#changePassword").addEventListener("click",async()=>{
 const status=$("#passwordStatus"),currentPassword=$("#currentPassword").value,newPassword=$("#newPassword").value;
 if(newPassword.length<10||newPassword!==$("#newPasswordConfirm").value){status.textContent="새 비밀번호는 10자 이상이며 확인 값과 일치해야 합니다.";return;}
 try{await call("password","POST",{currentPassword,newPassword});status.textContent="비밀번호가 변경되었습니다. 새 비밀번호로 다시 로그인해 주세요.";app.classList.add("hidden");loginView.classList.remove("hidden");$("#loginPassword").value="";}
 catch(e){status.textContent=e.message;}
});
$("#cancelSubscription").addEventListener("click",async()=>{
 const button=$("#cancelSubscription"),message=$("#billingStatusMessage");
 const cancel=button.textContent!=="구독 유지하기";
 if(cancel&&!confirm("현재 결제 기간이 끝나는 시점에 구독을 해지할까요? 기간 종료일까지는 이용할 수 있습니다."))return;
 if(!cancel&&!confirm("구독 해지 예약을 취소하고 정기결제를 유지할까요?"))return;
 button.disabled=true;message.textContent="구독 설정을 변경하고 있습니다.";
 try{
  await call("cancel-subscription","POST",{cancel});
  message.textContent=cancel?"다음 결제일에 해지되도록 예약했습니다.":"구독 해지 예약을 취소했습니다.";
  await loadContext();
 }catch(error){message.textContent=error.message;button.disabled=false;}
});
$("#updateBillingCard").addEventListener("click",async()=>{
 const message=$("#billingStatusMessage");message.textContent="카드 등록창을 준비하고 있습니다.";
 const button=$("#updateBillingCard");button.disabled=true;
 try{
  const response=await fetch("/api/tenant-admin?action=billing-auth",{cache:"no-store"});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.ok)throw new Error(data.error||"카드 변경 요청을 준비하지 못했습니다.");
  const toss=window.TossPayments(data.clientKey);
  const payment=toss.payment({customerKey:data.customerKey});
  await payment.requestBillingAuth({method:"CARD",successUrl:data.successUrl,failUrl:data.failUrl,
   customerName:data.customerName,customerEmail:data.customerEmail,windowTarget:"self"});
 }catch(error){message.textContent=error.message||"카드 변경을 시작하지 못했습니다.";button.disabled=false;}
});
$("#logoutButton").addEventListener("click",async()=>{try{await call("logout","POST");}catch{}location.reload();});
const billingResult=new URLSearchParams(location.search).get("billing");
if(billingResult==="updated")$("#billingStatusMessage").textContent="결제 카드가 변경되었습니다. 구독 상태를 확인해 주세요.";
else if(billingResult==="failed")$("#billingStatusMessage").textContent="카드 변경 또는 미납 결제에 실패했습니다. 카드 정보를 확인한 뒤 다시 시도해 주세요.";
else if(billingResult==="card_auth_failed")$("#billingStatusMessage").textContent="카드 인증이 취소되었거나 실패했습니다.";
loadContext().catch(()=>{});
