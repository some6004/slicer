import { rpc, json, requestIpHash } from "./_tenant.js";

const slugPattern=/^[a-z0-9]{5,24}$/;
const reserved=new Set(["admin","operator","experience","subscribe","community","api","assets","src","public","_next"]);

export default async function handler(req,res){
 if(req.method!=="POST")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 const body=req.body||{};
 const slug=String(body.accountName||"").trim().toLowerCase();
 const companyName=String(body.companyName||"").trim();
 const email=String(body.email||"").trim().toLowerCase();
 const password=String(body.password||"");
 const plan=String(body.plan||"basic");
 if(!slugPattern.test(slug)||reserved.has(slug))return json(res,400,{ok:false,error:"INVALID_ACCOUNT_NAME"});
 if(companyName.length<2||companyName.length>100)return json(res,400,{ok:false,error:"INVALID_COMPANY_NAME"});
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return json(res,400,{ok:false,error:"INVALID_EMAIL"});
 if(password.length<10||password.length>128)return json(res,400,{ok:false,error:"PASSWORD_LENGTH"});
 if(!["basic","premium"].includes(plan))return json(res,400,{ok:false,error:"INVALID_PLAN"});
 try{
  const result=await rpc("tenant_signup_free",{
   p_slug:slug,p_company_name:companyName,p_email:email,p_password:password,
   p_ip_hash:requestIpHash(req),p_plan_code:plan
  });
  if(!result?.ok)return json(res,400,result||{ok:false,error:"SIGNUP_FAILED"});
  const origin="https://3d.danchu.me";
  return json(res,201,{...result,quoteUrl:origin+"/"+encodeURIComponent(slug)+"/",adminUrl:origin+"/"+encodeURIComponent(slug)+"/admin/"});
 }catch(error){
  const message=String(error?.message||"");
  const known=["INVALID_ACCOUNT_NAME","INVALID_COMPANY_NAME","INVALID_EMAIL","PASSWORD_LENGTH","ACCOUNT_NAME_TAKEN","SIGNUP_RATE_LIMIT"];
  const code=known.find(x=>message.includes(x))||"SIGNUP_FAILED";
  return json(res,code==="SIGNUP_FAILED"?500:400,{ok:false,error:code});
 }
}
