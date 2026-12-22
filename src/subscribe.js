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
document.querySelector("#subscribeForm")?.addEventListener("submit",event=>{
  if(couponRadio?.checked&&!couponConsent?.checked){
    event.preventDefault();
    couponConsent?.focus();
    couponConsent?.reportValidity();
  }
});

const passwordInput=document.querySelector("#password");
const passwordConfirmInput=document.querySelector("#passwordConfirm");
function validatePasswordMatch(){
 if(!passwordInput||!passwordConfirmInput)return;
 passwordConfirmInput.setCustomValidity(passwordConfirmInput.value&&passwordConfirmInput.value!==passwordInput.value?"비밀번호가 일치하지 않습니다.":"");
}
passwordInput?.addEventListener("input",validatePasswordMatch);
passwordConfirmInput?.addEventListener("input",validatePasswordMatch);
document.querySelector("#subscribeForm")?.addEventListener("submit",validatePasswordMatch);
