import { rpc,json,getCookie,errorCode } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="GET"&&req.method!=="POST")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 try{
  const token=getCookie(req,"danchu_tenant_admin");if(!token)return json(res,401,{error:"ADMIN_SESSION_REQUIRED"});
  if(req.method==="GET"){
   const result=await rpc("tenant_admin_context",{p_token:token});
   return json(res,result?.ok?200:401,result);
  }
  const body=req.body||{};
  if(body.action==="pricing")return json(res,200,await rpc("tenant_admin_pricing_update",{p_token:token,p_pricing:body.pricing||[],p_pricing_details:body.pricingDetails||{}}));
  if(body.action==="machine")return json(res,200,await rpc("tenant_admin_machine_update",{p_token:token,p_profile:body.profile,p_display_name:body.displayName,p_settings:body.settings||{}}));
  return json(res,200,await rpc("tenant_admin_settings_update",{p_token:token,p_payload:body.settings||body}));
 }catch(error){return json(res,500,{error:errorCode(error)});}
}