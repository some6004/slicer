import {rpc,json} from "./_tenant.js";
import { normalize,render,resend } from "./_mail-service.js";
export const config={maxDuration:60};
const work=(action,payload={})=>rpc("danchu_mail_worker",{p_action:action,p_payload:payload});
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="GET")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
 if(!process.env.CRON_SECRET||req.headers.authorization!=="Bearer "+process.env.CRON_SECRET)return json(res,401,{ok:false,error:"UNAUTHORIZED"});
 if(!process.env.RESEND_API_KEY)return json(res,503,{ok:false,error:"MAIL_PROVIDER_NOT_CONFIGURED"});
 try{
 const result=await work("claim"),config=normalize(result.config||{});let sent=0,failed=0,skipped=0;
 for(const item of result.items||[]){
  const t=config.templates.find(t=>t.id===item.type);
  if(!t || (t.automatic&&!t.enabled)){await work("skipped",{id:item.id});skipped++;continue;}
  try{
   const message=render(config.settings,t,item.variables);
   const reply=await resend("/emails",{method:"POST",headers:{"Idempotency-Key":"danchu-event/"+item.id},body:JSON.stringify({from:config.settings.senderName+" <"+config.settings.senderEmail+">",to:[item.recipient],reply_to:config.settings.senderEmail,...message,tags:[{name:"category",value:item.type}]})});
   if(!reply.id)throw Error("MAIL_PROVIDER_ID_REQUIRED");
   await work("sent",{id:item.id,providerId:reply.id});sent++;
  }catch{await work("failed",{id:item.id});failed++;}
  await new Promise(r=>setTimeout(r,550));
 }
 return json(res,200,{ok:true,sent,failed,skipped});
 }catch{return json(res,500,{ok:false,error:"MAIL_JOB_FAILED"});}
}
