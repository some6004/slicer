import { rpc } from "./_tenant.js";
export const config={maxDuration:60};
function redirect(res,path){res.statusCode=303;res.setHeader("Location",path);return res.end();}
function basicAuth(secret){return "Basic "+Buffer.from(secret+":").toString("base64");}
async function tossRequest(path,secret,body,method="POST",idempotencyKey){
 const headers={Authorization:basicAuth(secret),Accept:"application/json","Content-Type":"application/json"};
 if(idempotencyKey)headers["Idempotency-Key"]=idempotencyKey;
 const response=await fetch("https://api.tosspayments.com"+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok){const error=new Error(data.message||data.code||"TOSS_REQUEST_FAILED");error.code=data.code||"TOSS_REQUEST_FAILED";error.status=response.status;throw error;}
 return data;
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET")return redirect(res,"/subscribe/fail/?reason=invalid_request");
 const authKey=String(req.query?.authKey||"");
 const customerKey=String(req.query?.customerKey||"");
 const secret=process.env.TOSS_SECRET_KEY;
 if(!secret||!authKey||authKey.length>300||!/^[a-zA-Z0-9_-]{22,255}$/.test(customerKey))return redirect(res,"/subscribe/fail/?reason=invalid_request");
 let pending;let billingKey=null;
 try{
  pending=await rpc("tenant_payment_pending_get",{p_customer_key:customerKey});
  if(!pending?.ok)return redirect(res,"/subscribe/fail/?reason="+encodeURIComponent(pending?.error||"pending_not_found"));
  if(pending.status==="completed")return redirect(res,"/subscribe/complete/?accountName="+encodeURIComponent(pending.slug));
  billingKey=pending.billingKey||null;
  if(!billingKey){
   const issued=await tossRequest("/v1/billing/authorizations/issue",secret,{authKey,customerKey});
   billingKey=issued.billingKey;
   if(!billingKey)throw new Error("BILLING_KEY_ISSUE_FAILED");
   const saved=await rpc("tenant_payment_pending_save_billing_key",{p_customer_key:customerKey,p_billing_key:billingKey});
   if(!saved?.ok)throw new Error(saved?.error||"BILLING_KEY_SAVE_FAILED");
  }
  const payment=await tossRequest("/v1/billing/"+encodeURIComponent(billingKey),secret,{
   customerKey,amount:Number(pending.initialAmount),orderId:pending.orderId,
   orderName:pending.offer==="premium_trial"?"단추연구소 PREMIUM 1개월 체험권":"단추연구소 "+(pending.plan==="basic"?"BASIC":"PREMIUM")+" 월 구독",
   customerEmail:pending.email,customerName:pending.companyName,taxFreeAmount:0
  },"POST","initial-"+pending.orderId);
  const cardInfo={company:payment.card?.company||null,number:payment.card?.number||null,
   cardType:payment.card?.cardType||null,ownerType:payment.card?.ownerType||null};
  const activationArgs={
   p_pending_id:pending.pendingId,p_customer_key:customerKey,p_billing_key:billingKey,
   p_payment_key:payment.paymentKey,p_paid_amount:Number(payment.totalAmount??payment.amount),
   p_card_info:cardInfo,p_provider_response:{status:payment.status,approvedAt:payment.approvedAt,orderId:payment.orderId,paymentKey:payment.paymentKey}
  };
  let activated;
  try{activated=await rpc("tenant_activate_paid_signup",activationArgs);}
  catch{activated=await rpc("tenant_activate_paid_signup",activationArgs);}
  if(!activated?.ok||!activated.quoteUrl||!activated.adminUrl)throw new Error("TENANT_ACTIVATION_PENDING");
  return redirect(res,"/subscribe/complete/?accountName="+encodeURIComponent(activated.accountName));
 }catch(error){
  const code=String(error.code||error.message||"PAYMENT_FAILED").toLowerCase();
  if(pending?.customerKey&&code!=="tenant_activation_pending"){
   if(billingKey){try{await tossRequest("/v1/billing/"+encodeURIComponent(billingKey),secret,null,"DELETE");}catch{}}
   try{await rpc("tenant_payment_pending_fail",{p_customer_key:customerKey,p_code:code,p_message:"Toss billing payment failed",p_status:"failed"});}catch{}
  }
  return redirect(res,"/subscribe/fail/?reason="+(code==="tenant_activation_pending"?"activation_pending":"payment_failed"));
 }
}
