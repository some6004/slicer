import { rpc, json, requestIpHash, setCookie } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="POST")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 const slug=String(req.body?.slug||"").toLowerCase();
 const password=String(req.body?.password||"");
 if(!/^[a-z0-9]{5,24}$/.test(slug)||!password)return json(res,400,{ok:false,error:"INVALID_CREDENTIALS"});
 try{
  const result=await rpc("tenant_admin_login",{p_slug:slug,p_password:password,p_ip_hash:requestIpHash(req)});
  if(!result?.ok)return json(res,401,result);
  setCookie(res,"danchu_tenant_admin",result.token,8*60*60);
  const {token,...safe}=result;
  return json(res,200,safe);
 }catch{return json(res,401,{ok:false,error:"INVALID_CREDENTIALS"});}
}
