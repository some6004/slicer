import {mailDefaults,mailTemplates} from "./_mail-defaults.js";
const defaults={...mailDefaults,logoUrl:"",logoText:"DANCHU LAB",termsUrl:"",privacyUrl:""};
const sample={company_name:"샘플 기업",account_name:"sample",plan:"프리미엄",temporary_password:"TEST-ONLY-1234",end_date:"2027년 1월 31일",payment_amount:"49,000원",next_billing_date:"2027년 1월 31일",effective_date:"2027년 1월 31일",quote_number:"DL-SAMPLE",customer_name:"테스트 고객",schedule:"2027년 1월 31일 02:00~03:00",notice:"본 메일은 운영자 발송 테스트입니다.",admin_url:"https://3d.danchu.me",quote_url:"https://3d.danchu.me"};
const clean=(v,n)=>String(v??"").trim().slice(0,n);
const email=v=>/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(v);
const url=v=>{try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password?u.href:""}catch{return ""}};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fill=(v,data)=>String(v??"").replace(/\{\{([a-z_]+)\}\}/g,(_,k)=>data[k]??"");
export function normalize(raw={}){
 const config={...defaults}; for(const k of Object.keys(defaults)) if(k in (raw.settings||{}))config[k]=clean(raw.settings[k],k==="footer"?1500:300);
 if(!email(config.senderEmail)||!email(config.testEmail)||!email(config.operatorEmail)||!config.senderName||!config.companyName||!config.serviceName||!/^#[a-f0-9]{6}$/i.test(config.accent))throw Error("메일 기본 설정을 확인해 주세요.");
 for(const k of ["serviceUrl","companyUrl","logoUrl","termsUrl","privacyUrl"]) {if(config[k]&&!url(config[k]))throw Error("HTTPS 주소만 입력해 주세요.");}
 config.testEmail=config.operatorEmail;
 const automatic=new Set(["signup","password_reset","password_changed","trial_end","paid_start","renewal_notice","renewal_success","renewal_failed","plan_changed","cancelled","service_end","data_deleted","order_received"]);
 const templates=mailTemplates.map(t=>{const saved=(raw.templates||[]).find(x=>x.id===t.id)||{};return {...t,subject:clean(saved.subject??t.subject,180),heading:clean(saved.heading??t.heading,180),body:clean(saved.body??t.body,10000),enabled:t.id==="password_reset"||automatic.has(t.id)&&saved.enabled!==false,automatic:automatic.has(t.id)};});
 if(templates.some(t=>!t.subject||!t.heading||!t.body))throw Error("제목과 본문을 입력해 주세요.");
 if(!templates.find(t=>t.id==="password_reset").body.includes("{{temporary_password}}"))throw Error("임시 비밀번호 메일에는 {{temporary_password}}가 필요합니다.");
 return {settings:config,templates};
}
export function render(settings,t,data,test=false){
 const s=settings, link=(u,l)=>url(u)?'<a href="'+esc(url(u))+'" style="color:#475467;text-decoration:underline">'+esc(l)+'</a>':"";
 const subject=(test?"[테스트] ":"")+fill(t.subject,data);
 const body=fill(t.body,data);
 const dots=s.logoUrl&&url(s.logoUrl)?'<img src="'+esc(url(s.logoUrl))+'" width="28" height="28" alt="" style="vertical-align:middle;object-fit:contain">':'<table role="presentation" cellpadding="0" cellspacing="4" style="display:inline-table;vertical-align:middle"><tr><td style="background:#7f7f7f;width:8px;height:8px;border-radius:8px"></td><td style="background:#7f7f7f;width:8px;height:8px;border-radius:8px"></td></tr><tr><td style="background:#7f7f7f;width:8px;height:8px;border-radius:8px"></td><td style="background:#7f7f7f;width:8px;height:8px;border-radius:8px"></td></tr></table>';
 const links=[link(s.serviceUrl,"자동견적 서비스"),link(s.companyUrl,"단추연구소"),link(s.termsUrl,"이용약관"),link(s.privacyUrl,"개인정보처리방침")].filter(Boolean).join(" &nbsp;·&nbsp; ");
 const html='<!doctype html><html lang="ko"><meta charset="utf-8"><body style="margin:0;background:#f3f5f6;font-family:Arial,\'Malgun Gothic\',sans-serif;color:#253442"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f6"><tr><td align="center" style="padding:28px 12px"><table width="100%" role="presentation" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border:1px solid #e2e8ed;border-radius:12px"><tr><td style="padding:24px 30px;border-top:4px solid '+esc(s.accent)+';border-bottom:1px solid #e5e7eb">'+dots+' <span style="vertical-align:middle;font-weight:700;letter-spacing:2px">'+esc(s.logoText||s.englishName)+'</span><div style="margin-top:9px;font-size:12px;color:#667085">'+esc(s.companyName)+' | '+esc(s.serviceName)+'</div></td></tr><tr><td style="padding:32px 30px">'+(test?'<div style="font-size:12px;color:#a15e00">운영자 테스트 · 실제 회원에게 전송되지 않습니다.</div>':'')+'<h1 style="font-size:22px;margin:12px 0 24px">'+esc(fill(t.heading,data))+'</h1><div style="font-size:15px;line-height:1.8">'+esc(body).replace(/\n/g,"<br>")+'</div><p style="margin:28px 0 0"><a href="'+esc(url(data.admin_url||s.serviceUrl)||url(s.serviceUrl))+'" style="display:inline-block;padding:12px 18px;color:white;background:'+esc(s.accent)+';border-radius:7px;text-decoration:none;font-weight:700">서비스 확인하기</a></p></td></tr><tr><td style="padding:23px 30px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.8;color:#667085"><b>'+esc(s.companyName)+' · '+esc(s.serviceName)+'</b><br>'+links+'<br>고객지원: '+esc(s.senderEmail)+'<br>'+esc(s.footer).replace(/\n/g,"<br>")+'</td></tr></table></td></tr></table></body></html>';
 return {subject,html,text:[test?"운영자 테스트":null,fill(t.heading,data),body,s.serviceUrl,s.companyUrl,s.footer].filter(Boolean).join("\n\n")};
}
export async function resend(path,options={}){
 if(!process.env.RESEND_API_KEY) throw Error("RESEND_API_KEY 미등록");
 const response=await fetch("https://api.resend.com"+path,{...options,headers:{Authorization:"Bearer "+process.env.RESEND_API_KEY,"Content-Type":"application/json",...(options.headers||{})},signal:AbortSignal.timeout(10000)});
 const data=await response.json().catch(()=>({})); if(!response.ok)throw Error("Resend "+response.status+": "+clean(data.message||data.name||"요청 실패",250));return data;
}
