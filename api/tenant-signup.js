import { rpc, json, requestIpHash } from "./_tenant.js";
const slugPattern=/^[a-z0-9]{5,24}$/;
const reserved=new Set(["admin","operator","experience","subscribe","community","api","assets","src","public","_next","tenant","complete","fail"]);
export default async function handler(req,res){
 if(req.method!=="POST")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 const body=req.body||{};
 const slug=String(body.accountName||"").trim().toLowerCase();
 const companyName=String(body.companyName||"").trim();
 const email=String(body.email||"").trim().toLowerCase();
 const password=String(body.password||"");
 const plan=String(body.plan||"");
 const offer=String(body.offer||"standard");
 if(!slugPattern.test(slug)||reserved.has(slug))return json(res,400,{ok:false,error:"INVALID_ACCOUNT_NAME"});
 if(companyName.length<2||companyName.length>100)return json(res,400,{ok:false,error:"INVALID_COMPANY_NAME"});
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)return json(res,400,{ok:false,error:"INVALID_EMAIL"});
 if(password.length<10||password.length>128)return json(res,400,{ok:false,error:"PASSWORD_LENGTH"});
 if(!["basic","premium"].includes(plan)||!["standard","premium_trial"].includes(offer)||(offer==="premium_trial"&&plan!=="premium"))return json(res,400,{ok:false,error:"INVALID_PLAN"});
 const clientKey=process.env.TOSS_CLIENT_KEY,secretKey=process.env.TOSS_SECRET_KEY;
 if(!clientKey||!secretKey)return json(res,503,{ok:false,error:"TOSS_NOT_CONFIGURED"});
 if((clientKey.startsWith("test_ck")&&!secretKey.startsWith("test_sk"))||(clientKey.startsWith("live_ck")&&!secretKey.startsWith("live_sk")))return json(res,503,{ok:false,error:"TOSS_KEY_PAIR_MISMATCH"});
 try{
  const result=await rpc("tenant_payment_pending_start",{
   p_slug:slug,p_company_name:companyName,p_email:email,p_password:password,
   p_ip_hash:requestIpHash(req),p_plan_code:plan,p_offer_code:offer
  });
  if(!result?.ok)return json(res,400,result||{ok:false,error:"SIGNUP_FAILED"});
  return json(res,201,{ok:true,pendingId:result.pendingId,customerKey:result.customerKey,orderId:result.orderId,
   plan:result.plan,offer:result.offer,initialAmount:result.initialAmount,renewalAmount:result.renewalAmount,
   clientKey,successUrl:"https://3d.danchu.me/api/toss-billing-success",
   failUrl:"https://3d.danchu.me/api/toss-billing-fail?customerKey="+encodeURIComponent(result.customerKey)});
 }catch(error){
  const message=String(error?.message||"");
  const known=["INVALID_ACCOUNT_NAME","INVALID_COMPANY_NAME","INVALID_EMAIL","PASSWORD_LENGTH","ACCOUNT_NAME_TAKEN","SIGNUP_RATE_LIMIT","INVALID_PLAN","BILLING_PRICE_NOT_CONFIGURED"];
  const code=known.find(x=>message.includes(x))||"SIGNUP_FAILED";
  return json(res,code==="SIGNUP_FAILED"?500:400,{ok:false,error:code});
 }
}
