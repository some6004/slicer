import { rpc, json } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="GET")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 try{
  const result=await rpc("tenant_billing_prices_public",{});
  const clientKey=process.env.TOSS_CLIENT_KEY||"";
  const secretKey=process.env.TOSS_SECRET_KEY||"";
  const matching=(clientKey.startsWith("test_ck")&&secretKey.startsWith("test_sk"))||
    (clientKey.startsWith("live_ck")&&secretKey.startsWith("live_sk"));
  return json(res,200,{ok:true,clientKey:matching?clientKey:null,prices:result?.prices||[]});
 }catch{return json(res,503,{ok:false,error:"BILLING_CONFIG_UNAVAILABLE"});}
}
