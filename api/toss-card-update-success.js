import { rpc, getCookie } from "./_tenant.js";
function redirect(res,path){res.statusCode=303;res.setHeader("Location",path);return res.end();}
function basicAuth(secret){return "Basic "+Buffer.from(secret+":").toString("base64");}
async function tossRequest(path,secret,body,method="POST",idempotencyKey){
 const headers={Authorization:basicAuth(secret),Accept:"application/json","Content-Type":"application/json"};
 if(idempotencyKey)headers["Idempotency-Key"]=idempotencyKey;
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
 const sessionId=String(req.query?.sessionId||"");
 const secret=process.env.TOSS_SECRET_KEY;
 if(req.method!=="GET"||!token||!authKey||!customerKey||!sessionId||!secret)return redirect(res,"/subscribe/fail/?reason=card_auth");
 let session=null;
 try{
  const admin=await rpc("tenant_admin_context",{p_token:token});
  if(!admin?.ok)return redirect(res,"/subscribe/fail/?reason=card_auth");
  session=await rpc("tenant_billing_update_session_get",{p_session_id:sessionId});
  if(!session?.ok||session.tenantId!==admin.tenant.id||session.customerKey!==customerKey)return redirect(res,"/"+admin.tenant.slug+"/admin/?billing=failed");
  if(session.status==="completed")return redirect(res,"/"+session.slug+"/admin/?billing=updated");
  let billingKey=session.billingKey;
  let cardInfo={};
  if(!billingKey){
   const issued=await tossRequest("/v1/billing/authorizations/issue",secret,{authKey,customerKey});
   billingKey=issued.billingKey;
   if(!billingKey)throw new Error("BILLING_KEY_ISSUE_FAILED");
   cardInfo={company:issued.card?.company||issued.cardCompany||null,number:issued.card?.number||issued.cardNumber||null,
    cardType:issued.card?.cardType||null,ownerType:issued.card?.ownerType||null};
   const savedSession=await rpc("tenant_billing_update_session_save_key",{p_session_id:sessionId,p_billing_key:billingKey});
   if(!savedSession?.ok)throw new Error("BILLING_KEY_SAVE_FAILED");
  }
  const saved=await rpc("tenant_billing_card_update_save",{p_customer_key:customerKey,p_billing_key:billingKey,p_card_info:cardInfo});
  if(!saved?.ok)throw new Error("BILLING_CARD_UPDATE_FAILED");
  if(session.subscriptionStatus==="past_due"){
   try{
    const payment=await tossRequest("/v1/billing/"+encodeURIComponent(billingKey),secret,{
     customerKey,amount:Number(session.renewalAmount),orderId:session.orderId,
     orderName:"단추연구소 미납 구독료 결제",customerEmail:session.email,customerName:session.companyName,taxFreeAmount:0
    },"POST",session.orderId);
    const renewed=await rpc("tenant_billing_renewal_success",{
     p_tenant_id:session.tenantId,p_order_id:session.orderId,
     p_payment_key:payment.paymentKey,p_amount:Number(payment.totalAmount??payment.amount),
     p_card_info:{company:payment.card?.company||null,number:payment.card?.number||null,cardType:payment.card?.cardType||null},
     p_provider_response:{status:payment.status,approvedAt:payment.approvedAt,paymentKey:payment.paymentKey,orderId:session.orderId}
    });
    if(!renewed?.ok)throw new Error("RENEWAL_RECORD_FAILED");
   }catch(error){
    try{await rpc("tenant_billing_renewal_failure",{p_tenant_id:session.tenantId,p_order_id:session.orderId,
     p_error_code:String(error.code||"RENEWAL_FAILED"),p_error_message:String(error.message||"Renewal payment failed")});}catch{}
    await rpc("tenant_billing_update_session_finish",{p_session_id:sessionId,p_status:"failed"});
    return redirect(res,"/"+session.slug+"/admin/?billing=failed");
   }
  }
  await rpc("tenant_billing_update_session_finish",{p_session_id:sessionId,p_status:"completed"});
  return redirect(res,"/"+session.slug+"/admin/?billing=updated");
 }catch(error){
  if(session?.slug){try{await rpc("tenant_billing_update_session_finish",{p_session_id:sessionId,p_status:"failed"});}catch{}return redirect(res,"/"+session.slug+"/admin/?billing=failed");}
  return redirect(res,"/subscribe/fail/?reason=card_auth");
 }
}
