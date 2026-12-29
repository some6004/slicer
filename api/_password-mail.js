import { randomBytes } from "node:crypto";
import { rpc,requestIpHash,json } from "./_tenant.js";
import { normalize,render,resend } from "./_mail-service.js";
const generic={ok:true,message:"가입 이메일과 일치하면 임시 비밀번호가 발송됩니다. 메일함을 확인해 주세요."};
export async function resetPassword(req,res){
 if(req.method!=="POST")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 res.setHeader("Cache-Control","no-store");
 const slug=String(req.body?.slug||"").toLowerCase(),email=String(req.body?.email||"").trim().toLowerCase();
 if(!/^[a-z0-9]{5,24}$/.test(slug)||email.length>254||!/^\S+@\S+\.\S+$/.test(email))return json(res,400,{ok:false,error:"가입 이메일을 확인해 주세요."});
 if(!process.env.RESEND_API_KEY)return json(res,503,{ok:false,error:"메일 발송이 일시적으로 제한됩니다. 잠시 후 다시 시도해 주세요."});
 const temporary=randomBytes(18).toString("base64url");let pending;
 try{
 pending=await rpc("danchu_password_reset_prepare",{p_slug:slug,p_email:email,p_password:temporary,p_ip_hash:requestIpHash(req)});
 if(!pending?.ok)return json(res,200,generic);
 const config=normalize(pending.config),t=config.templates.find(t=>t.id==="password_reset");
 const data={temporary_password:temporary,company_name:pending.companyName,account_name:slug,admin_url:"https://3d.danchu.me/"+slug+"/admin/",quote_url:"https://3d.danchu.me/"+slug+"/"};
 const message=render(config.settings,t,data);
 const result=await resend("/emails",{method:"POST",headers:{"Idempotency-Key":"danchu-password-reset/"+pending.id},body:JSON.stringify({from:config.settings.senderName+" <"+config.settings.senderEmail+">",to:[pending.email],reply_to:config.settings.senderEmail,...message,tags:[{name:"category",value:"password-reset"}]})});
 if(!result.id)throw Error("MAIL_SEND_FAILED");
 const activated=await rpc("danchu_password_reset_finish",{p_id:pending.id,p_provider_id:result.id,p_success:true});
 if(!activated)throw Error("RESET_ACTIVATION_FAILED");
 return json(res,200,generic);
 }catch{if(pending?.id)await rpc("danchu_password_reset_finish",{p_id:pending.id,p_provider_id:null,p_success:false}).catch(()=>{});return json(res,200,generic);}
}
export async function changeTemporaryPassword(req,res){
 if(req.method!=="POST")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 res.setHeader("Cache-Control","no-store");
 const slug=String(req.body?.slug||"").toLowerCase(),temporary=String(req.body?.temporary||""),password=String(req.body?.newPassword||"");
 if(!/^[a-z0-9]{5,24}$/.test(slug)||temporary.length>128||password.length<10||Buffer.byteLength(password)>72||temporary===password)return json(res,400,{ok:false,error:"새 비밀번호는 임시 비밀번호와 다르게 10자 이상 입력해 주세요."});
 try{const result=await rpc("danchu_password_reset_change",{p_slug:slug,p_temporary:temporary,p_new_password:password,p_ip_hash:requestIpHash(req)});
 return json(res,result?.ok?200:400,result?.ok?result:{ok:false,error:"임시 비밀번호를 확인해 주세요."});}catch{return json(res,400,{ok:false,error:"임시 비밀번호를 확인해 주세요."});}
}
