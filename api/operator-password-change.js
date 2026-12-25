import { rpc,json } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="POST")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 const token=String(req.headers.authorization||"").replace(/^Bearer\\s+/i,"");
 const body=req.body||{};
 const currentPassword=String(body.currentPassword||"");
 const newPassword=String(body.newPassword||"");
 if(!token||token!==currentPassword)return json(res,401,{error:"OPERATOR_UNAUTHORIZED"});
 if(newPassword.length<16||newPassword.length>128)return json(res,400,{error:"INVALID_NEW_PASSWORD"});
 try{
  const result=await rpc("platform_operator_password_change",{p_current_password:currentPassword,p_new_password:newPassword});
  return json(res,200,result);
 }catch(error){
  const message=String(error?.message||"");
  if(message.includes("OPERATOR_CURRENT_PASSWORD_INVALID"))return json(res,401,{error:"CURRENT_PASSWORD_INVALID"});
  if(message.includes("PASSWORD_UNCHANGED"))return json(res,400,{error:"PASSWORD_UNCHANGED"});
  if(message.includes("INVALID_NEW_PASSWORD"))return json(res,400,{error:"INVALID_NEW_PASSWORD"});
  return json(res,400,{error:"PASSWORD_CHANGE_FAILED"});
 }
}