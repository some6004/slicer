import { db, verifyPassword, json, randomToken, tokenHash, cookie, clearCookie } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="POST")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 try{
  const {accountName,password}=req.body||{};
  const slug=String(accountName||"").trim().toLowerCase();
  const tenants=await db(`tenants?slug=eq.${encodeURIComponent(slug)}&status=eq.active&select=id`);
  if(!tenants?.length)return json(res,401,{error:"INVALID_CREDENTIALS"});
  const tenant=tenants[0];
  const rows=await db(`tenant_admin_credentials?tenant_id=eq.${tenant.id}&select=password_hash,password_version,temporary_password_expires_at`);
  const credential=rows?.[0];
  if(!credential||!await verifyPassword(String(password||""),credential.password_hash))return json(res,401,{error:"INVALID_CREDENTIALS"});
  if(credential.temporary_password_expires_at && new Date(credential.temporary_password_expires_at)<new Date())return json(res,401,{error:"TEMPORARY_PASSWORD_EXPIRED"});
  const token=randomToken();
  const expiresAt=new Date(Date.now()+8*60*60*1000).toISOString();
  await db("tenant_admin_sessions",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({tenant_id:tenant.id,token_hash:tokenHash(token),password_version:credential.password_version,expires_at:expiresAt})});
  cookie(res,"danchu_tenant_admin",token,8*60*60);
  return json(res,200,{ok:true,tenantId:tenant.id,accountName:slug,requiresPasswordChange:Boolean(credential.temporary_password_expires_at)});
 }catch(error){
  return json(res,500,{error:"ADMIN_ACCESS_FAILED"});
 }
}