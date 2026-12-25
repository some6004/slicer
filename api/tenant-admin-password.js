import { db, hashPassword, json, verifyPassword, tokenHash, clearCookie } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="POST")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 try{
  const token=String(req.cookies?.danchu_tenant_admin||"");
  if(!token)return json(res,401,{error:"ADMIN_SESSION_REQUIRED"});
  const sessions=await db(`tenant_admin_sessions?token_hash=eq.${tokenHash(token)}&revoked_at=is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=id,tenant_id,password_version`);
  const session=sessions?.[0];
  if(!session)return json(res,401,{error:"ADMIN_SESSION_EXPIRED"});
  const rows=await db(`tenant_admin_credentials?tenant_id=eq.${session.tenant_id}&select=password_hash,password_version`);
  const credential=rows?.[0];
  if(!credential||Number(credential.password_version)!==Number(session.password_version))return json(res,401,{error:"ADMIN_SESSION_REVOKED"});
  const {currentPassword,newPassword}=req.body||{};
  if(String(newPassword||"").length<10||String(newPassword||"").length>128)return json(res,400,{error:"PASSWORD_LENGTH"});
  if(!await verifyPassword(String(currentPassword||""),credential.password_hash))return json(res,403,{error:"CURRENT_PASSWORD_INVALID"});
  const password_hash=await hashPassword(String(newPassword));
  await db(`tenant_admin_credentials?tenant_id=eq.${session.tenant_id}`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({password_hash,temporary_password_expires_at:null,password_version:Number(credential.password_version)+1,password_changed_at:new Date().toISOString(),updated_at:new Date().toISOString()})});
  await db(`tenant_admin_sessions?tenant_id=eq.${session.tenant_id}&revoked_at=is.null`,{method:"PATCH",headers:{Prefer:"return=minimal"},body:JSON.stringify({revoked_at:new Date().toISOString()})});
  clearCookie(res,"danchu_tenant_admin");
  return json(res,200,{ok:true,message:"관리자 입장 키가 변경되었습니다. 새 키로 다시 입장해 주세요."});
 }catch{return json(res,500,{error:"PASSWORD_CHANGE_FAILED"});}
}