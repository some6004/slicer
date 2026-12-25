import { json } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="POST")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 if(!process.env.RESEND_API_KEY||!process.env.MAIL_FROM)return json(res,503,{error:"MAIL_PROVIDER_NOT_CONFIGURED"});
 return json(res,501,{error:"PASSWORD_RESET_FLOW_PENDING"});
}