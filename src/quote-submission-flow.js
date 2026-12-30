import {isPremiumPlan,isBasicModel,PREMIUM_REQUIRED} from "./plan-access.js";
import {saveCustomerQuotationPdf} from "./customer-quotation-pdf.js";

export function installQuoteSubmission({render,profile,sample,premiumMode=sample||isPremiumPlan(profile?.tenant?.plan),collect=()=>window.DANCHU_TENANT_GET_QUOTE(),upload=progress=>window.DANCHU_TENANT_UPLOAD_FILES(progress),send=fetch}){
 const $=id=>document.getElementById(id);
 const entry=$("trialMessageModal"),submit=$("tenantSubmitQuote"),entryStatus=$("tenantSubmitStatus"),paper=$("quotationPaper");
 if(!entry||!submit||!paper)return {reset(){}};
 const result=document.createElement("div");
 result.id="quoteSubmissionResult";result.className="app-dialog quote-send-modal";result.hidden=true;result.setAttribute("role","dialog");result.setAttribute("aria-modal","true");result.setAttribute("aria-labelledby","quoteResultTitle");
 result.innerHTML='<div class="app-dialog-backdrop"></div><section class="app-dialog-card quote-send-card quote-result-card"><h2 id="quoteResultTitle" tabindex="-1" aria-live="polite"></h2><div id="quoteResultSpinner" class="quote-result-spinner" aria-hidden="true"></div><p id="quoteResultStatus" role="status" aria-live="polite"></p><button type="button" id="quotationPdf" class="quote-issue-download" hidden><span>견적서 다운로드</span><b>↓</b></button><p id="quotationIssueStatus" class="quote-issue-status" aria-live="polite"></p><div class="quote-send-footer"><button id="quoteResultClose" type="button" hidden>닫기</button></div></section>';
 document.body.append(result);
 const title=$("quoteResultTitle"),detail=$("quoteResultStatus"),spinner=$("quoteResultSpinner"),download=$("quotationPdf"),pdfStatus=$("quotationIssueStatus"),close=$("quoteResultClose");
 let state="idle",customer="",date="",documentAllowed=premiumMode;
 async function checkDocumentAccess(){
  if(sample)return true;
  const response=await send("/api/tenant-profile?slug="+encodeURIComponent(profile.slug),{cache:"no-store"});
  const current=await response.json();
  return response.ok&&isPremiumPlan(current.tenant?.plan);
 }
 function reset(){
  if(state==="pending")return;
  state="idle";result.hidden=true;entryStatus.textContent="";entryStatus.dataset.state="";submit.disabled=false;
  submit.textContent="견적 제출하기 →";download.hidden=true;pdfStatus.textContent="";
  for(const id of ["tenantCustomerPhone","tenantCustomerEmail","tenantCustomerNotes"])if($(id))$(id).value="";
 }
 function fail(message,field){entryStatus.dataset.state="error";entryStatus.textContent=message;field?.focus();}
 function show(next,message){
  state=next;result.hidden=false;entry.hidden=true;
  title.textContent=next==="pending"?"견적을 제출중입니다.":next==="saved"?"견적이 완료되었습니다":"견적 제출에 실패했습니다.";
  detail.textContent=message;spinner.hidden=next!=="pending";download.hidden=next!=="saved"||!documentAllowed;close.hidden=next==="pending";
  close.textContent=next==="error"?"다시 입력하기":"닫기";title.focus();
 }
 close.addEventListener("click",()=>{if(state==="pending")return;result.hidden=true;if(state==="error"){state="idle";entry.hidden=false;submit.focus();}});
 submit.addEventListener("click",async()=>{
  if(state==="pending"||state==="saved")return;
  customer=$("quotationCustomer").value.trim();date=$("quotationIssueDate").value;
  const phone=$("tenantCustomerPhone"),email=$("tenantCustomerEmail");
  if(!customer)return fail("고객명을 입력해 주세요.",$("quotationCustomer"));
  if(!phone?.value.trim())return fail("연락처를 입력해 주세요.",phone);
  if(!date||new Date(date+"T00:00:00+09:00")>new Date())return fail("발급일은 오늘 또는 이전 날짜로 지정해 주세요.",$("quotationIssueDate"));
  if(email&&!email.reportValidity())return fail("이메일 주소를 확인해 주세요.",email);
  if(!sample&&profile?.canSubmit===false)return fail("개발 샘플에서는 실제 견적 제출이 비활성화되어 있습니다.");
  const payload={customerName:customer,customerPhone:phone.value.trim(),customerEmail:email?.value.trim()||"",notes:$("tenantCustomerNotes")?.value.trim()||""};
  submit.disabled=true;pdfStatus.textContent="";show("pending","견적 정보를 준비하고 있습니다.");
  try{
   // Keep the submitted document immutable after the receipt is obtained.
   if(documentAllowed)render(customer,date);
   if(sample){
    await new Promise(resolve=>setTimeout(resolve,450));
    show("saved","체험용 견적입니다. 실제 주문이나 파일 저장은 이루어지지 않습니다.");
   }else{
    if(!profile?.slug)throw new Error("업체 정보를 확인할 수 없습니다.");
    payload.items=await collect();
    if(!payload.items?.length)throw new Error("제출할 수 있는 견적 모델이 없습니다.");
    if(!premiumMode&&payload.items.some(item=>!isBasicModel(item.sourceFileName)))throw new Error("지원하지 않는 파일입니다. STL, STEP, STP 파일만 지원합니다.");
    detail.textContent="견적 모델 파일을 보관하고 있습니다…";
    payload.files=await upload((done,total)=>{detail.textContent="견적 모델 파일 보관 중 ("+done+"/"+total+")…";});
    if(payload.files?.length!==payload.items.length)throw new Error("모델 파일을 모두 저장하지 못했습니다.");
    detail.textContent="업체에 견적을 접수하고 있습니다…";
    const response=await send("/api/tenant-quote-submit",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({slug:profile.slug,payload})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data.ok)throw new Error(data.error||"견적 제출에 실패했습니다.");
    // The receipt is authoritative; no additional upload or submission on PDF export.
    documentAllowed=documentAllowed&&data.documentAllowed===true;
    const number=paper.querySelector("[data-receipt-number]"),total=paper.querySelector("[data-receipt-total]");
    if(number&&data.quoteNumber)number.textContent=data.quoteNumber;
    if(total&&Number.isFinite(Number(data.total)))total.textContent=new Intl.NumberFormat("ko-KR").format(Number(data.total))+"원";
    show("saved","견적이 정상적으로 접수되었습니다."+(data.quoteNumber?" 견적번호: "+data.quoteNumber:""));
   }
  }catch(error){console.error("견적 제출 실패",error);show("error",error.message||"다시 시도해 주세요.");submit.disabled=false;}
 });
 download.addEventListener("click",async()=>{
  if(state!=="saved"||download.disabled||!documentAllowed)return;
  if(typeof window.html2pdf!=="function"){pdfStatus.textContent="PDF 생성 모듈을 불러오지 못했습니다. 다시 시도해 주세요.";return;}
  download.disabled=true;download.querySelector("span").textContent="PDF 생성 중…";pdfStatus.textContent="견적서를 PDF로 생성하고 있습니다.";
  try{if(!await checkDocumentAccess()){documentAllowed=false;download.hidden=true;pdfStatus.textContent=PREMIUM_REQUIRED;return;}await saveCustomerQuotationPdf(paper,"견적서_"+customer.replace(/[\\/:*?"<>|]/g,"_")+"_"+date+".pdf");pdfStatus.textContent="견적서 PDF 다운로드가 완료되었습니다.";}
  catch(error){console.error(error);pdfStatus.textContent="PDF 생성에 실패했습니다. 다시 시도해 주세요.";}
  finally{download.disabled=false;download.querySelector("span").textContent="견적서 다운로드";}
 });
 return {reset};
}
