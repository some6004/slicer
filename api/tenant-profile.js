import { isPremiumPlan } from "../src/plan-access.js";
import { rpc, json } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="GET")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 const slug=String(req.query?.slug||"").toLowerCase();
 if(!/^[a-z0-9]{5,24}$/.test(slug))return json(res,400,{ok:false,error:"INVALID_ACCOUNT_NAME"});
 try{
  const data=await rpc("tenant_public_profile",{p_slug:slug});
  if(!data?.ok)return json(res,404,{ok:false,error:"TENANT_NOT_AVAILABLE"});
  res.setHeader("Cache-Control","no-store");
  if(!isPremiumPlan(data.tenant?.plan)&&data.settings?.settings)delete data.settings.settings.document;
  return json(res,200,data);
 }catch(error){
  const message=String(error?.message||"");
  const environment=process.env.VERCEL_ENV==="production"?"production":"preview";
  const code=message.includes("RUNTIME_AUTH_REQUIRED")?"RUNTIME_AUTH_REQUIRED"
    :message.includes("TENANT_NOT_AVAILABLE")?"TENANT_NOT_AVAILABLE":"SUPABASE_RPC_FAILED";
  console.error("[tenant-profile] RPC failure",{environment,code,message});
  return json(res,code==="RUNTIME_AUTH_REQUIRED"?503:404,{ok:false,error:code});
 }
}

