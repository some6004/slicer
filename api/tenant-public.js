import { rpc,json,errorCode } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="GET")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 try{
  const slug=String(req.query?.slug||"").trim().toLowerCase();
  if(!/^[a-z0-9]{5,24}$/.test(slug))return json(res,400,{error:"INVALID_ACCOUNT_NAME"});
  const data=await rpc("tenant_public_profile",{p_slug:slug});
  if(!data?.ok)return json(res,404,{error:"TENANT_NOT_AVAILABLE"});
  return json(res,200,data);
 }catch(error){return json(res,500,{error:errorCode(error)});}
}