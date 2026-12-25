import { rpc, getCookie } from "./_tenant.js";
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 const token=getCookie(req,"danchu_tenant_admin");
 const sessionId=String(req.query?.sessionId||"");
 if(token&&sessionId){
  try{
   const admin=await rpc("tenant_admin_context",{p_token:token});
   const session=await rpc("tenant_billing_update_session_get",{p_session_id:sessionId});
   if(admin?.ok&&session?.ok&&session.tenantId===admin.tenant.id){
    await rpc("tenant_billing_update_session_finish",{p_session_id:sessionId,p_status:"failed"});
    res.statusCode=303;res.setHeader("Location","/"+session.slug+"/admin/?billing=card_auth_failed");return res.end();
   }
  }catch{}
 }
 res.statusCode=303;res.setHeader("Location","/subscribe/fail/?reason=card_auth");return res.end();
}
