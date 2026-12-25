import { rpc, json } from "./_tenant.js";
export const config={maxDuration:60};
function auth(secret){return "Basic "+Buffer.from(secret+":").toString("base64");}
function idempotency(orderId){return orderId;}
async function charge(item,secret){
 const response=await fetch("https://api.tosspayments.com/v1/billing/"+encodeURIComponent(item.billingKey),{
  method:"POST",headers:{Authorization:auth(secret),Accept:"application/json","Content-Type":"application/json","Idempotency-Key":idempotency(item.orderId)},
  body:JSON.stringify({customerKey:item.customerKey,amount:Number(item.amount),orderId:item.orderId,
   orderName:"단추연구소 "+(item.plan==="basic"?"BASIC":"PREMIUM")+" 월 구독",
   customerEmail:item.email,customerName:item.companyName,taxFreeAmount:0})
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok){const error=new Error(data.message||data.code||"TOSS_RENEWAL_FAILED");error.code=data.code||"TOSS_RENEWAL_FAILED";throw error;}
 return data;
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET"&&req.method!=="POST")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 const cronSecret=process.env.CRON_SECRET;
 const supplied=String(req.headers.authorization||"");
 if(!cronSecret||supplied!=="Bearer "+cronSecret)return json(res,401,{ok:false,error:"UNAUTHORIZED"});
 const secret=process.env.TOSS_SECRET_KEY;
 if(!secret)return json(res,503,{ok:false,error:"TOSS_NOT_CONFIGURED"});
 try{
  await rpc("tenant_billing_expire_cancellations",{});
  const due=await rpc("tenant_billing_due_list",{p_limit:50});
  const items=due?.items||[];let paid=0,failed=0;
  for(const item of items){
   try{
    const payment=await charge(item,secret);
    const result=await rpc("tenant_billing_renewal_success",{
     p_tenant_id:item.tenantId,p_order_id:item.orderId,
     p_payment_key:payment.paymentKey,p_amount:Number(payment.totalAmount??payment.amount),
     p_card_info:{company:payment.card?.company||null,number:payment.card?.number||null,cardType:payment.card?.cardType||null},
     p_provider_response:{status:payment.status,approvedAt:payment.approvedAt,paymentKey:payment.paymentKey,orderId:payment.orderId}
    });
    if(result?.ok)paid++;
   }catch(error){
    failed++;
    try{await rpc("tenant_billing_renewal_failure",{
     p_tenant_id:item.tenantId,p_order_id:item.orderId,
     p_error_code:String(error.code||"TOSS_RENEWAL_FAILED"),
     p_error_message:String(error.message||"Recurring payment failed")
    });}catch{}
   }
  }
  return json(res,200,{ok:true,processed:items.length,paid,failed});
 }catch(error){return json(res,500,{ok:false,error:"RENEWAL_JOB_FAILED"});}
}
