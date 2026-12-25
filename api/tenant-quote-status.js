import { rpc,json,getCookie,errorCode } from "./_tenant.js";
export default async function handler(req,res){
 res.setHeader("Cache-Control","private, no-store");
 if(req.method!=="POST")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 try{
  const token=getCookie(req,"danchu_tenant_admin");
  if(!token)return json(res,401,{error:"ADMIN_SESSION_REQUIRED"});
  const quoteId=String(req.body?.quoteId||"");
  const status=String(req.body?.status||"");
  if(!/^[0-9a-f-]{36}$/i.test(quoteId))return json(res,400,{error:"INVALID_QUOTE_ID"});
  if(!["submitted","reviewing","accepted","rejected"].includes(status))return json(res,400,{error:"INVALID_QUOTE_STATUS"});
  const result=await rpc("tenant_admin_quote_status_update",{p_token:token,p_quote_id:quoteId,p_status:status});
  return json(res,result?.ok?200:result?.error==="ADMIN_SESSION_EXPIRED"?401:404,result);
 }catch(error){return json(res,500,{error:errorCode(error)});}
}