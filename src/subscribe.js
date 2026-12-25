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
const resultBox=document.querySelector("#signupResult");
form?.addEventListener("submit",async event=>{
 event.preventDefault();
 validatePasswordMatch();
 if(!form.reportValidity())return;
 const selectedPlan=form.querySelector('input[name="plan"]:checked');
 if(!selectedPlan){status.textContent="이용할 요금제를 선택해 주세요.";return;}
 const payload={
  accountName:accountInput.value.trim().toLowerCase(),
  companyName:document.querySelector("#companyName").value.trim(),
  email:document.querySelector("#email").value.trim(),
  password:passwordInput.value,
  plan:selectedPlan.value
 };
 submitButton.disabled=true;
 submitButton.textContent="계정 생성 중…";
 status.textContent="업체 계정과 전용 주소를 안전하게 생성하고 있습니다. 잠시만 기다려 주세요.";
 resultBox.hidden=true;
 try{
  const response=await fetch("/api/tenant-signup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.ok){
   const messages={
    INVALID_ACCOUNT_NAME:"계정명은 영문 소문자와 숫자로 5~24자 입력해 주세요.",
    INVALID_COMPANY_NAME:"업체명을 2~100자로 입력해 주세요.",
    INVALID_EMAIL:"이메일 주소를 확인해 주세요.",
    PASSWORD_LENGTH:"비밀번호는 10자 이상 입력해 주세요.",
    ACCOUNT_NAME_TAKEN:"이미 사용 중인 계정명입니다. 다른 계정명을 입력해 주세요.",
    SIGNUP_RATE_LIMIT:"가입 요청이 많습니다. 잠시 후 다시 시도해 주세요."
   };
   throw new Error(messages[data.error]||"계정을 생성하지 못했습니다. 입력 내용을 확인하고 다시 시도해 주세요.");
  }
  form.querySelectorAll("input,button").forEach(el=>{if(el!==submitButton)el.disabled=true;});
  status.textContent="계정 생성이 완료되었습니다. 두 주소를 이용해 서비스를 시작하세요.";
  resultBox.innerHTML='<strong>계정 생성 완료</strong><p>결제 없이 바로 이용할 수 있습니다.</p><a class="signup-result-link" href="'+data.quoteUrl+'">고객용 자동견적 페이지 열기 ↗</a><a class="signup-result-link secondary" href="'+data.adminUrl+'">관리자 페이지 열기 ↗</a><small>관리자 페이지 접속에 필요한 계정 정보는 안전하게 보관해 주세요.</small>';
  resultBox.hidden=false;
  submitButton.textContent="계정 생성 완료";
 }catch(error){
  status.textContent=error.message||"계정 생성에 실패했습니다.";
  submitButton.disabled=false;
  submitButton.textContent="계정 생성하고 시작하기";
 }
});
