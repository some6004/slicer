const accountInput=document.querySelector("#accountName");
const quotePreview=document.querySelector("#quoteUrlPreview");
const adminPreview=document.querySelector("#adminUrlPreview");
const inlinePreview=document.querySelector("#accountUrlInline");
function updateAccountPreview(){if(!accountInput)return;const clean=accountInput.value.toLowerCase().replace(/[^a-z0-9]/g,"");const label=clean||"계정명";if(quotePreview)quotePreview.textContent="3d.danchu.me/"+label;if(adminPreview)adminPreview.textContent="3d.danchu.me/"+label+"/admin";if(inlinePreview)inlinePreview.textContent="3d.danchu.me/"+label;}
accountInput?.addEventListener("input",updateAccountPreview);updateAccountPreview();
const queryPlan=new URLSearchParams(location.search).get("plan");
if(queryPlan==="basic"||queryPlan==="premium"||queryPlan==="premium_coupon"){const radio=document.querySelector('input[name="plan"][value="'+queryPlan+'"]');if(radio)radio.checked=true;}


const couponRadio=document.querySelector('input[name="plan"][value="premium_coupon"]');
const couponTerms=document.querySelector("#couponTerms");
const couponConsent=document.querySelector("#couponConsent");
function syncCouponTerms(){
  const selected=!!couponRadio?.checked;
  couponTerms?.classList.toggle("is-open",selected);
  couponTerms?.setAttribute("aria-hidden",String(!selected));
  if(couponConsent){couponConsent.required=selected;if(!selected)couponConsent.checked=false;}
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
document.querySelector("#subscribeForm")?.addEventListener("submit",validatePasswordMatch);

const signupForm=document.querySelector("#subscribeForm");
const signupStatus=document.querySelector("#signupStatus");
const signupButton=signupForm?.querySelector('button[type="submit"]');
signupForm?.addEventListener("submit",async event=>{
 event.preventDefault();
 validatePasswordMatch();
 if(!signupForm.reportValidity())return;
 if(couponRadio?.checked&&!couponConsent?.checked){couponConsent?.focus();couponConsent?.reportValidity();return;}
 const selectedPlan=document.querySelector('input[name="plan"]:checked')?.value||"basic";
 const payload={
  companyName:document.querySelector("#companyName")?.value.trim(),
  accountName:accountInput?.value.trim().toLowerCase(),
  email:document.querySelector("#email")?.value.trim(),
  password:passwordInput?.value,
  plan:selectedPlan
 };
 if(signupButton){signupButton.disabled=true;signupButton.textContent="계정 생성 중…";}
 if(signupStatus)signupStatus.textContent="기업 계정과 기본 설정을 생성하고 있습니다.";
 try{
  const response=await fetch("/api/tenant-signup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||"SIGNUP_FAILED");
  signupForm.innerHTML=`<div class="form-heading"><span>✓</span><div><b>계정 개설이 완료되었습니다.</b><small>결제 없이 기업 전용 페이지가 생성되었습니다.</small></div></div><div class="url-preview"><span class="url-preview-label">자동견적페이지</span><b><a href="${result.quoteUrl}">${location.origin}${result.quoteUrl}</a></b><span class="url-preview-label admin-url-label">관리자페이지</span><small><a href="${result.adminUrl}">${location.origin}${result.adminUrl}</a></small></div><p class="payment-hint">관리자 입장 키는 가입 시 설정한 비밀번호입니다. 안전한 곳에 보관해 주세요.</p>`;
 }catch(error){
  const messages={ACCOUNT_NAME_TAKEN:"이미 사용 중인 계정명입니다.",INVALID_ACCOUNT_NAME:"계정명은 영문 소문자와 숫자 5~24자로 입력해 주세요.",PASSWORD_LENGTH:"비밀번호는 10자 이상 입력해 주세요.",MAIL_NOT_CONFIGURED:"메일 서비스 설정이 필요합니다.",SIGNUP_NOT_CONFIGURED:"서버 설정이 완료되지 않았습니다."};
  if(signupStatus)signupStatus.textContent=messages[error.message]||"계정 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.";
  if(signupButton){signupButton.disabled=false;signupButton.textContent="결제 없이 계정 만들기";}
 }
});
