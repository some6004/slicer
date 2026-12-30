import {isPremiumPlan,isBasicModel} from "../src/plan-access.js";
import { rpc, json, requestIpHash } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="POST")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 const slug=String(req.body?.slug||"").toLowerCase();
 const payload=req.body?.payload;
 if(!/^[a-z0-9]{5,24}$/.test(slug)||!payload||typeof payload!=="object")return json(res,400,{ok:false,error:"INVALID_REQUEST"});
 try{
  const profile=await rpc("tenant_public_profile",{p_slug:slug});
  if(!profile?.ok)return json(res,404,{ok:false,error:"TENANT_NOT_AVAILABLE"});
  const documentAllowed=isPremiumPlan(profile.tenant?.plan);
  if(!documentAllowed&&(!Array.isArray(payload.items)||payload.items.some(item=>!isBasicModel(item?.sourceFileName))))return json(res,403,{ok:false,error:"지원하지 않는 파일입니다. STL, STEP, STP 파일만 지원합니다."});
  const result=await rpc("tenant_quote_submit",{p_slug:slug,p_payload:payload,p_ip_hash:requestIpHash(req)});
  return json(res,result?.ok?201:400,{...result,documentAllowed});
 }catch(error){
  const message=String(error?.message||"");
  const known=["TENANT_NOT_AVAILABLE","CUSTOMER_NAME_REQUIRED","INVALID_QUOTE_ITEMS","INVALID_QUOTE_FILES","QUOTE_RATE_LIMIT"];
  return json(res,400,{ok:false,error:known.find(x=>message.includes(x))||"QUOTE_SUBMIT_FAILED"});
 }
}

