import { rpc, json, requestIpHash } from "./_tenant.js";
const VERSION="free-trial-2026-12-29";
const reserved=new Set(["admin","operator","experience","subscribe","community","api","assets","src","public","_next","tenant","complete","fail"]);
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="POST")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 const b=req.body||{};
 if(b.termsAgreed!==true||b.privacyAgreed!==true||b.termsVersion!==VERSION)return json(res,400,{ok:false,error:"CONSENT_REQUIRED"});
 const slug=String(b.accountName||"").trim().toLowerCase(),company=String(b.companyName||"").trim(),email=String(b.email||"").trim().toLowerCase(),password=String(b.password||"");
 if(!/^[a-z0-9]{5,24}$/.test(slug)||reserved.has(slug))return json(res,400,{ok:false,error:"INVALID_ACCOUNT_NAME"});
 if(company.length<2||company.length>100)return json(res,400,{ok:false,error:"INVALID_COMPANY_NAME"});
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return json(res,400,{ok:false,error:"INVALID_EMAIL"});
 if(password.length<10||password.length>128)return json(res,400,{ok:false,error:"PASSWORD_LENGTH"});
 try{
  const data=await rpc("tenant_free_trial_signup",{p_slug:slug,p_company_name:company,p_email:email,p_password:password,p_ip_hash:requestIpHash(req),p_terms_version:VERSION,p_terms_agreed:true,p_privacy_agreed:true});
  if(!data?.ok)return json(res,400,{ok:false,error:"SIGNUP_FAILED"});
  return json(res,201,{ok:true,accountName:slug,quoteUrl:"/"+slug+"/",adminUrl:"/"+slug+"/admin/",plan:"premium",status:"active",subscriptionStatus:"trial"});
 }catch(e){
  const known=["INVALID_ACCOUNT_NAME","INVALID_COMPANY_NAME","INVALID_EMAIL","PASSWORD_LENGTH","ACCOUNT_NAME_TAKEN","SIGNUP_RATE_LIMIT","CONSENT_REQUIRED"];
  const code=known.find(x=>String(e?.message||"").includes(x))||"SIGNUP_FAILED";
  return json(res,code==="SIGNUP_FAILED"?500:400,{ok:false,error:code});
 }
}
