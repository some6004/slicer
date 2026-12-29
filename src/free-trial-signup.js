const button=document.querySelector("#freeSignupButton");
const status=document.querySelector("#freeSignupStatus");
const result=document.querySelector("#freeSignupResult");
const get=id=>document.getElementById(id);
const fields=["companyName","accountName","password","passwordConfirm","email","agree","freeTermsAgree","freePrivacyAgree"];
const errors={INVALID_ACCOUNT_NAME:"계정명을 확인해 주세요.",INVALID_COMPANY_NAME:"업체명을 확인해 주세요.",INVALID_EMAIL:"이메일 주소를 확인해 주세요.",PASSWORD_LENGTH:"비밀번호는 10자 이상 입력해 주세요.",ACCOUNT_NAME_TAKEN:"이미 사용 중인 계정명입니다.",SIGNUP_RATE_LIMIT:"가입 요청이 많습니다. 잠시 후 다시 시도해 주세요.",CONSENT_REQUIRED:"필수 안내와 개인정보 처리에 동의해 주세요."};
let busy=false,done=false;
button?.addEventListener("click",async()=>{
 if(busy||done)return;
 get("passwordConfirm").setCustomValidity(get("password").value!==get("passwordConfirm").value?"비밀번호가 일치하지 않습니다.":"");
 for(const id of fields){if(!get(id).reportValidity())return;}
 if(!get("freeTermsAgree").checked||!get("freePrivacyAgree").checked||!get("agree").checked){status.textContent=errors.CONSENT_REQUIRED;return;}
 const payload={accountName:get("accountName").value.trim().toLowerCase(),companyName:get("companyName").value.trim(),email:get("email").value.trim(),password:get("password").value,termsVersion:"free-trial-2026-12-29",termsAgreed:true,privacyAgreed:true};
 busy=true;button.disabled=true;button.textContent="계정 발급 중…";status.textContent="무료체험 계정을 발급하고 있습니다.";
 try{
  const res=await fetch("/api/tenant-free-trial-signup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const data=await res.json().catch(()=>({}));
  if(!res.ok||!data.ok)throw new Error(errors[data.error]||"가입에 실패했습니다. 잠시 후 다시 시도해 주세요.");
  done=true;status.textContent="결제 없이 가입이 완료되었습니다.";button.textContent="무료체험 가입 완료";
  get("password").value="";get("passwordConfirm").value="";
  const heading=document.createElement("strong");heading.textContent="프리미엄 무료체험 계정이 발급되었어요.";
  result.append(heading);
  for(const [path,label,secondary] of [[data.quoteUrl,"자동견적 페이지",false],[data.adminUrl,"관리자 페이지",true]]){
   const a=document.createElement("a");a.href=path;a.className="signup-result-link"+(secondary?" secondary":"");a.textContent=label+" · "+location.host+path;result.append(a);
  }
  result.hidden=false;result.scrollIntoView({block:"nearest",behavior:"smooth"});
 }catch(error){status.textContent=error.message==="Failed to fetch"?"네트워크 연결을 확인해 주세요.":error.message;button.disabled=false;button.textContent="무료체험계정 가입하기";}
 finally{busy=false;}
});
