import { rpc,json } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="POST")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 const token=String(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
 if(!token||token!==process.env.DANCHU_OPERATOR_TOKEN)return json(res,401,{error:"OPERATOR_UNAUTHORIZED"});
 const body=req.body||{};
 try{
  const result=await rpc("platform_operator_tenant_update",{p_token:token,p_tenant_id:body.tenantId,
   p_status:body.status,p_subscription_status:body.subscriptionStatus,p_plan_code:body.plan});
  return json(res,200,result);
 }catch{return json(res,400,{error:"TENANT_UPDATE_FAILED"});}
}