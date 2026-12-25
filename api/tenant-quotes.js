import { rpc,json,getCookie,errorCode,requestIpHash } from "./_tenant.js";
export default async function handler(req,res){
 try{
  if(req.method==="GET"){
   const token=getCookie(req,"danchu_tenant_admin");if(!token)return json(res,401,{error:"ADMIN_SESSION_REQUIRED"});
   const data=await rpc("tenant_admin_quotes",{p_token:token,p_limit:Math.min(200,Math.max(1,Number(req.query?.limit)||100))});
   return json(res,data?.ok?200:401,data);
  }
  if(req.method==="POST"){
   const slug=String(req.body?.slug||"").trim().toLowerCase(),payload=req.body?.quote||{};
   if(!/^[a-z0-9]{5,24}$/.test(slug))return json(res,400,{error:"INVALID_ACCOUNT_NAME"});
   const data=await rpc("tenant_quote_submit",{p_slug:slug,p_payload:payload,p_ip_hash:requestIpHash(req)});
   return json(res,201,data);
  }
  return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 }catch(error){const code=errorCode(error);return json(res,code==="TENANT_NOT_AVAILABLE"?403:code==="QUOTE_RATE_LIMIT"?429:400,{error:code});}
}