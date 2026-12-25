import { createHash, randomInt } from "node:crypto";
import { rpc, json } from "./_tenant.js";
function ipHash(req){
 const raw=String(req.headers["x-forwarded-for"]||req.socket?.remoteAddress||"unknown").split(",")[0].trim();
 return createHash("sha256").update(raw).digest("hex");
}
async function sendResetCode(to,code,slug){
 if(!process.env.RESEND_API_KEY||!process.env.MAIL_FROM)throw new Error("MAIL_PROVIDER_NOT_CONFIGURED");
 const response=await fetch("https://api.resend.com/emails",{
  method:"POST",headers:{Authorization:"Bearer "+process.env.RESEND_API_KEY,"Content-Type":"application/json"},
  body:JSON.stringify({from:process.env.MAIL_FROM,to:[to],subject:"[단추연구소] 관리자 비밀번호 재설정 인증번호",
   text:`단추연구소 ${slug} 관리자 계정의 비밀번호 재설정 인증번호입니다.\n\n인증번호: ${code}\n유효시간: 10분\n\n본인이 요청하지 않았다면 이 메일을 무시해 주세요.`})
 });
 if(!response.ok)throw new Error("MAIL_SEND_FAILED");
}
export default async function handler(req,res){
 if(req.method!=="POST")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 try{
  const body=req.body||{},action=String(body.action||"");
  const slug=String(body.accountName||"").trim().toLowerCase();
  const email=String(body.email||"").trim().toLowerCase();
  if(!/^[a-z0-9]{5,24}$/.test(slug)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json(res,400,{error:"INVALID_INPUT"});
  if(action==="request"){
   const code=String(randomInt(100000,1000000));
   const result=await rpc("tenant_admin_reset_start",{p_slug:slug,p_email:email,p_code:code,p_ip_hash:ipHash(req)});
   if(result?.error==="RESET_RATE_LIMIT")return json(res,429,{error:"RESET_RATE_LIMIT"});
   await sendResetCode(email,code,slug);
   return json(res,200,{ok:true,message:"등록 이메일을 확인해 인증번호를 발송했습니다."});
  }
  if(action==="confirm"){
   const code=String(body.code||"").trim(),password=String(body.newPassword||"");
   if(!/^\d{6}$/.test(code)||password.length<10||password.length>128)return json(res,400,{error:"INVALID_RESET_INPUT"});
   const result=await rpc("tenant_admin_reset_finish",{p_slug:slug,p_email:email,p_code:code,p_new_password:password});
   return json(res,result?.ok?200:400,result);
  }
  return json(res,400,{error:"INVALID_ACTION"});
 }catch(error){
  const message=String(error?.message||"");
  if(message.includes("MAIL_PROVIDER_NOT_CONFIGURED"))return json(res,503,{error:"MAIL_PROVIDER_NOT_CONFIGURED"});
  if(message.includes("RESET_RATE_LIMIT"))return json(res,429,{error:"RESET_RATE_LIMIT"});
  return json(res,500,{error:"PASSWORD_RESET_FAILED"});
 }
}