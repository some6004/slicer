import { rpc } from "./_tenant.js";
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 const customerKey=String(req.query?.customerKey||"");
 if(customerKey){
  try{await rpc("tenant_payment_pending_fail",{p_customer_key:customerKey,p_code:String(req.query?.code||req.query?.errorCode||"AUTH_FAILED"),p_message:"Card registration was cancelled or failed",p_status:"cancelled"});}catch{}
 }
 res.statusCode=303;res.setHeader("Location","/subscribe/fail/?reason=card_auth");return res.end();
}
