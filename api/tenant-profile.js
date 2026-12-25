import { rpc, json } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="GET")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 const slug=String(req.query?.slug||"").toLowerCase();
 if(!/^[a-z0-9]{5,24}$/.test(slug))return json(res,400,{ok:false,error:"INVALID_ACCOUNT_NAME"});
 try{
  const data=await rpc("tenant_public_profile",{p_slug:slug});
  if(!data?.ok)return json(res,404,{ok:false,error:"TENANT_NOT_AVAILABLE"});
  return json(res,200,data);
 }catch{return json(res,404,{ok:false,error:"TENANT_NOT_AVAILABLE"});}
}
