import { rpc,json,getCookie,clearCookie,errorCode } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="POST")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 try{
  const token=getCookie(req,"danchu_tenant_admin");
  if(!token)return json(res,401,{error:"ADMIN_SESSION_REQUIRED"});
  const result=await rpc("tenant_admin_password_change",{p_token:token,p_current_password:String(req.body?.currentPassword||""),p_new_password:String(req.body?.newPassword||"")});
  if(result?.ok)clearCookie(res,"danchu_tenant_admin");
  return json(res,result?.ok?200:400,result);
 }catch(error){return json(res,400,{error:errorCode(error)});}
}