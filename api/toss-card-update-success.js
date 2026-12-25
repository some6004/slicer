import { rpc, getCookie } from "./_tenant.js";
function redirect(res,path){res.statusCode=303;res.setHeader("Location",path);return res.end();}
function basicAuth(secret){return "Basic "+Buffer.from(secret+":").toString("base64");}
async function tossRequest(path,secret,body,method="POST",idempotencyKey){
 const headers={Authorization:basicAuth(secret),Accept:"application/json","Content-Type":"application/json"};if(idempotencyKey)headers["Idempotency-Key"]=idempotencyKey;
 const response=await fetch("https://api.tosspayments.com"+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok){const error=new Error(data.message||data.code||"TOSS_REQUEST_FAILED");error.code=data.code||"TOSS_REQUEST_FAILED";throw error;}
 return data;
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 const token=getCookie(req,"danchu_tenant_admin");
 const authKey=String(req.query?.authKey||"");
 const customerKey=String(req.query?.customerKey||"");
 const secret=process.env.TOSS_SECRET_KEY;
 if(req.method!=="GET"||!token||!authKey||!secret)return redirect(res,"/subscribe/fail/?reason=card_auth");
 try{
  const context=await rpc("tenant_admin_billing_auth_context",{p_token:token});
  if(!context?.ok||context.customerKey!==customerKey)return redirect(res,"/subscribe/fail/?reason=card_auth");
  const issued=await tossRequest("/v1/billing/authorizations/issue",secret,{authKey,customerKey});
  const billingKey=issued.billingKey;
  if(!billingKey)return redirect(res,"/"+context.slug+"/admin/?billing=failed");
  const cardInfo={company:issued.card?.company||issued.cardCompany||null,number:issued.card?.number||issued.cardNumber||null,
   cardType:issued.card?.cardType||null,ownerType:issued.card?.ownerType||null};
  const saved=await rpc("tenant_billing_card_update_save",{p_customer_key:customerKey,p_billing_key:billingKey,p_card_info:cardInfo});
  if(!saved?.ok)return redirect(res,"/"+context.slug+"/admin/?billing=failed");
  if(context.status==="past_due"){
   const orderId="DLRUPD"+String(context.tenantId).replace(/-/g,"")+Number(new Date(context.nextBillingAt).getTime()).toString(36);
   try{
    const payment=await tossRequest("/v1/billing/"+encodeURIComponent(billingKey),secret,{
     customerKey,amount:Number(context.renewalAmount),orderId,
     orderName:"단추연구소 미납 구독료 결제",customerEmail:context.email,customerName:context.companyName,taxFreeAmount:0
    },"POST",orderId);
    await rpc("tenant_billing_renewal_success",{
     p_tenant_id:context.tenantId,p_order_id:orderId,
     p_payment_key:payment.paymentKey,p_amount:Number(payment.totalAmount??payment.amount),
     p_card_info:{company:payment.card?.company||null,number:payment.card?.number||null,cardType:payment.card?.cardType||null},
     p_provider_response:{status:payment.status,approvedAt:payment.approvedAt,paymentKey:payment.paymentKey,orderId}
    });
   }catch(error){
    try{await rpc("tenant_billing_renewal_failure",{p_tenant_id:context.tenantId,p_order_id:orderId,p_error_code:String(error.code||"RENEWAL_FAILED"),p_error_message:String(error.message||"Renewal payment failed")});}catch{}
    return redirect(res,"/"+context.slug+"/admin/?billing=failed");
   }
  }
  return redirect(res,"/"+context.slug+"/admin/?billing=updated");
 }catch{return redirect(res,"/subscribe/fail/?reason=card_auth");}
}
