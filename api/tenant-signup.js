import { rpc,json,errorCode,requestIpHash } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="POST")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 try{
  const body=req.body||{};
  const result=await rpc("tenant_signup",{p_slug:String(body.accountName||"").trim().toLowerCase(),
   p_company_name:String(body.companyName||"").trim(),p_email:String(body.email||"").trim().toLowerCase(),
   p_password:String(body.password||""),p_ip_hash:requestIpHash(req),p_plan_code:String(body.plan||"basic")});
  return json(res,201,result);
 }catch(error){
  const code=errorCode(error);
  const status=code==="ACCOUNT_NAME_TAKEN"?409:code==="SIGNUP_RATE_LIMIT"?429:["INVALID_ACCOUNT_NAME","INVALID_COMPANY_NAME","INVALID_EMAIL","PASSWORD_LENGTH"].includes(code)?400:code==="SUPABASE_SERVER_CONFIG_MISSING"?503:500;
  return json(res,status,{error:code});
 }
}