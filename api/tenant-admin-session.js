import { rpc,json,getCookie,setCookie,clearCookie,errorCode,requestIpHash } from "./_tenant.js";
const COOKIE="danchu_tenant_admin";
export default async function handler(req,res){
 try{
  if(req.method==="POST"){
   const body=req.body||{};
   const result=await rpc("tenant_admin_login",{p_slug:String(body.accountName||"").trim().toLowerCase(),p_password:String(body.password||""),p_ip_hash:requestIpHash(req)});
   if(!result?.ok)return json(res,result?.error==="TOO_MANY_ATTEMPTS"?429:401,{error:result?.error||"INVALID_CREDENTIALS"});
   setCookie(res,COOKIE,result.token,8*60*60);
   return json(res,200,{ok:true,accountName:result.accountName,companyName:result.companyName,requiresPasswordChange:result.requiresPasswordChange});
  }
  const token=getCookie(req,COOKIE);
  if(req.method==="GET"){
   if(!token)return json(res,401,{error:"ADMIN_SESSION_REQUIRED"});
   const context=await rpc("tenant_admin_context",{p_token:token});
   if(!context?.ok){clearCookie(res,COOKIE);return json(res,401,{error:context?.error||"ADMIN_SESSION_EXPIRED"});}
   return json(res,200,context);
  }
  if(req.method==="DELETE"){
   if(token)await rpc("tenant_admin_logout",{p_token:token});
   clearCookie(res,COOKIE);return json(res,200,{ok:true});
  }
  return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 }catch(error){return json(res,500,{error:errorCode(error)});}
}