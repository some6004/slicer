import { db, hashPassword, json, randomToken, sendEmail, audit } from "./_tenant.js";
const maskEmail=email=>{const [name,domain]=String(email).split("@");if(!domain)return "***";return `${name.slice(0,1)}***@${domain}`;};
export default async function handler(req,res){
 if(req.method==="GET"){
  try{
   const slug=String(req.query?.accountName||"").trim().toLowerCase();
   const rows=await db(`tenants?slug=eq.${encodeURIComponent(slug)}&status=eq.active&select=admin_email`);
   if(!rows?.length)return json(res,404,{error:"TENANT_NOT_FOUND"});
   return json(res,200,{email:maskEmail(rows[0].admin_email)});
  }catch{return json(res,503,{error:"RESET_NOT_CONFIGURED"});}
 }
 if(req.method!=="POST")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 try{
  const slug=String(req.body?.accountName||"").trim().toLowerCase();
  const rows=await db(`tenants?slug=eq.${encodeURIComponent(slug)}&status=eq.active&select=id,company_name,admin_email`);
  if(!rows?.length)return json(res,404,{error:"TENANT_NOT_FOUND"});
  const tenant=rows[0];
  const temporaryPassword=`Dch!${randomToken().slice(0,16)}9a`;
  const password_hash=await hashPassword(temporaryPassword);
  const expiresAt=new Date(Date.now()+30*60*1000).toISOString();
  await sendEmail(tenant.admin_email,"[단추연구소] 관리자 입장 키 초기화",`${tenant.company_name} 관리자님,\n\n요청하신 임시 관리자 입장 키입니다.\n\n${temporaryPassword}\n\n30분 이내에 사용해야 하며, 입장 후 관리자 기본설정에서 새 키로 변경해 주세요.\n본인이 요청하지 않았다면 이 메일을 무시해 주세요.`);
  await db(`tenant_admin_credentials?tenant_id=eq.${tenant.id}`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({password_hash,temporary_password_expires_at:expiresAt,password_version:Date.now(),password_changed_at:new Date().toISOString(),updated_at:new Date().toISOString()})});
  await db(`tenant_admin_sessions?tenant_id=eq.${tenant.id}&revoked_at=is.null`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({revoked_at:new Date().toISOString()})});
  await audit("tenant.admin_password_reset",tenant.id,{delivery:"email"});
  return json(res,200,{ok:true,message:"임시 비밀번호를 등록된 이메일로 발송했습니다."});
 }catch(error){
  const msg=String(error?.message||"");
  if(msg.includes("MAIL_PROVIDER_NOT_CONFIGURED"))return json(res,503,{error:"MAIL_NOT_CONFIGURED"});
  return json(res,500,{error:"RESET_SEND_FAILED"});
 }
}