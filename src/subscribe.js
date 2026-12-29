const accountInput=document.querySelector("#accountName");
const quotePreview=document.querySelector("#quoteUrlPreview");
const adminPreview=document.querySelector("#adminUrlPreview");
const inlinePreview=document.querySelector("#accountUrlInline");
function updateAccountPreview(){
 if(!accountInput)return;
 const clean=accountInput.value.toLowerCase().replace(/[^a-z0-9]/g,"").slice(0,24);
 const label=clean||"계정명";
 if(quotePreview)quotePreview.textContent="3d.danchu.me/"+label;
 if(adminPreview)adminPreview.textContent="3d.danchu.me/"+label+"/admin";
 if(inlinePreview)inlinePreview.textContent="3d.danchu.me/"+label;
}
accountInput?.addEventListener("input",updateAccountPreview);updateAccountPreview();

const queryPlan=new URLSearchParams(location.search).get("plan");
if(["basic","premium","premium_trial","premium_free_trial"].includes(queryPlan)){
 const radio=document.querySelector('input[name="plan"][value="'+queryPlan+'"]');
 if(radio&&!radio.disabled)radio.checked=true;
}
const couponRadio=document.querySelector('input[name="plan"][value="premium_trial"]');
const couponTerms=document.querySelector("#couponTerms");
const billingConsentText=document.querySelector("#billingConsentText");
function syncCouponTerms(){
 const selected=!!couponRadio?.checked;
 couponTerms?.classList.toggle("is-open",selected);
 couponTerms?.setAttribute("aria-hidden",String(!selected));
 const plan=document.querySelector('input[name="plan"]:checked')?.value;
 if(billingConsentText){billingConsentText.textContent=plan==="premium_trial"?"첫 결제 10,000원 및 1개월 후부터 프리미엄 월 49,000원의 정기 자동결제에 동의합니다.":plan==="premium"?"프리미엄 월 49,000원의 정기 자동결제에 동의합니다.":plan==="basic"?"베이직 월 29,000원의 정기 자동결제에 동의합니다.":"선택한 요금제의 첫 결제와 이후 매월 정기 자동결제에 동의합니다.";}
}
document.querySelectorAll('input[name="plan"]').forEach(radio=>radio.addEventListener("change",syncCouponTerms));
syncCouponTerms();

const passwordInput=document.querySelector("#password");
const passwordConfirmInput=document.querySelector("#passwordConfirm");
function validatePasswordMatch(){
 if(!passwordInput||!passwordConfirmInput)return;
 passwordConfirmInput.setCustomValidity(passwordConfirmInput.value&&passwordConfirmInput.value!==passwordInput.value?"비밀번호가 일치하지 않습니다.":"");
}
passwordInput?.addEventListener("input",validatePasswordMatch);
passwordConfirmInput?.addEventListener("input",validatePasswordMatch);

const form=document.querySelector("#subscribeForm");
const submitButton=form?.querySelector('button[type="submit"]');
const status=document.querySelector("#signupStatus");
const messages={
 INVALID_ACCOUNT_NAME:"계정명은 영문 소문자와 숫자로 5~24자 입력해 주세요.",
 INVALID_COMPANY_NAME:"업체명을 2~100자로 입력해 주세요.",
 INVALID_EMAIL:"이메일 주소를 확인해 주세요.",
 PASSWORD_LENGTH:"비밀번호는 10자 이상 입력해 주세요.",
 INVALID_PLAN:"요금제 선택을 확인해 주세요.",
 ACCOUNT_NAME_TAKEN:"이미 사용 중인 계정명입니다. 다른 계정명을 입력해 주세요.",
 SIGNUP_RATE_LIMIT:"가입 요청이 많습니다. 잠시 후 다시 시도해 주세요.",
 BILLING_PRICE_NOT_CONFIGURED:"선택한 요금제의 결제 금액 설정을 확인할 수 없습니다. 고객센터에 문의해 주세요.",
 TOSS_NOT_CONFIGURED:"결제 시스템 설정이 완료되지 않았습니다. 잠시 후 다시 이용해 주세요.",
 TOSS_KEY_PAIR_MISMATCH:"결제 시스템 키 설정이 일치하지 않습니다. 고객센터에 문의해 주세요."
};
let paymentReady=false;
fetch("/api/tenant-billing-config",{cache:"no-store"}).then(r=>r.json()).then(data=>{
 paymentReady=Boolean(data?.ok&&data?.clientKey&&typeof window.TossPayments==="function");
 if(!paymentReady && !submitButton.disabled){
  status.textContent="현재 토스페이먼츠 결제 키 설정이 완료되지 않아 결제를 시작할 수 없습니다.";
  submitButton.disabled=true;
 }
}).catch(()=>{
 paymentReady=false;
 if(!submitButton.disabled)status.textContent="결제 설정을 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.";
 submitButton.disabled=true;
});

form?.addEventListener("submit",async event=>{
 event.preventDefault();
 if(submitButton.disabled)return;
 validatePasswordMatch();
 syncCouponTerms();
 if(!form.reportValidity())return;
 const selectedPlan=form.querySelector('input[name="plan"]:checked');
 if(!selectedPlan){status.textContent="이용할 요금제를 선택해 주세요.";return;}
 if(!document.querySelector("#billingConsent")?.checked){status.textContent="정기 자동결제 동의에 체크해 주세요.";return;}
 if(!paymentReady||typeof window.TossPayments!=="function"){status.textContent="토스페이먼츠 결제 설정이 준비되지 않았습니다.";return;}
 const payload={
  accountName:accountInput.value.trim().toLowerCase(),
  companyName:document.querySelector("#companyName").value.trim(),
  email:document.querySelector("#email").value.trim(),
  password:passwordInput.value,
  plan:selectedPlan.value==="premium_trial"?"premium":selectedPlan.value,
  offer:selectedPlan.value==="premium_trial"?"premium_trial":"standard"
 };
 submitButton.disabled=true;submitButton.textContent="결제 준비 중…";
 status.textContent="업체 정보와 결제 금액을 확인하고 있습니다.";
 try{
  const response=await fetch("/api/tenant-signup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.ok)throw new Error(messages[data.error]||"결제 준비에 실패했습니다. 입력 내용을 확인해 주세요.");
  status.textContent="토스페이먼츠 카드 등록창을 열고 있습니다.";
  const toss=window.TossPayments(data.clientKey);
  const payment=toss.payment({customerKey:data.customerKey});
  await payment.requestBillingAuth({
   method:"CARD",
   successUrl:data.successUrl,
   failUrl:data.failUrl,
   customerName:payload.companyName,
   customerEmail:payload.email,
   windowTarget:"self"
  });
 }catch(error){
  const msg=error?.message||"결제 요청을 시작하지 못했습니다.";
  status.textContent=messages[dataErrorCode(error)]|| (msg==="Failed to fetch"?"결제 요청을 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.":msg);
  submitButton.disabled=false;submitButton.textContent="카드 등록 및 첫 결제하기";
 }
});
function dataErrorCode(error){return String(error?.message||"").match(/[A-Z_]{4,}/)?.[0]||"";}
