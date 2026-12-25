import { rpc, getCookie } from "./_tenant.js";
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 const token=getCookie(req,"danchu_tenant_admin");
 if(token){
  try{
   const context=await rpc("tenant_admin_billing_auth_context",{p_token:token});
   if(context?.ok){res.statusCode=303;res.setHeader("Location","/"+context.slug+"/admin/?billing=card_auth_failed");return res.end();}
  }catch{}
 }
 res.statusCode=303;res.setHeader("Location","/subscribe/fail/?reason=card_auth");return res.end();
}
