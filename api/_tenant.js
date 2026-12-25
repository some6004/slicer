import { createHash } from "node:crypto";
export const json=(res,status,payload)=>res.status(status).json(payload);
export function requestIpHash(req){
 const forwarded=String(req.headers?.["x-forwarded-for"]||req.headers?.["x-real-ip"]||req.socket?.remoteAddress||"unknown");
 const address=forwarded.split(",").pop().trim().toLowerCase();
 return createHash("sha256").update(address).digest("hex");
}
export function getCookie(req,name){
 const direct=req.cookies?.[name];if(direct)return String(direct);
 const raw=String(req.headers?.cookie||"");
 for(const item of raw.split(";")){const [key,...parts]=item.trim().split("=");if(key===name)return decodeURIComponent(parts.join("="));}
 return "";
}
export function setCookie(res,name,value,maxAge){res.setHeader("Set-Cookie",`${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);}
export function clearCookie(res,name){setCookie(res,name,"",0);}
export async function rpc(name,args){
 const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_ANON_KEY;
 const runtimeToken=process.env.DANCHU_RUNTIME_TOKEN;
 if(!url||!key||!runtimeToken)throw new Error("SUPABASE_SERVER_CONFIG_MISSING");
 const environment=process.env.VERCEL_ENV==="production"?"production":"preview";
 const response=await fetch(`${url}/rest/v1/rpc/${name}`,{
  method:"POST",headers:{
   apikey:key,Authorization:`Bearer ${key}`,"Content-Type":"application/json",Accept:"application/json",
   "x-danchu-environment":environment,"x-danchu-runtime-token":runtimeToken
  },body:JSON.stringify(args),cache:"no-store"
 });
 const text=await response.text();let data=null;try{data=text?JSON.parse(text):null;}catch{data=text;}
 if(!response.ok)throw new Error(data?.message||data?.details||data?.hint||`SUPABASE_RPC_${response.status}`);
 return data;
}
export function errorCode(error){
 const value=String(error?.message||"");
 return ["INVALID_ACCOUNT_NAME","INVALID_COMPANY_NAME","INVALID_EMAIL","PASSWORD_LENGTH","ACCOUNT_NAME_TAKEN","INVALID_CREDENTIALS","TEMPORARY_PASSWORD_EXPIRED","ADMIN_SESSION_EXPIRED","CURRENT_PASSWORD_INVALID","CUSTOMER_NAME_REQUIRED","INVALID_QUOTE_ITEMS","TENANT_NOT_AVAILABLE","MAIL_PROVIDER_NOT_CONFIGURED","SIGNUP_RATE_LIMIT","TOO_MANY_ATTEMPTS","QUOTE_RATE_LIMIT","RUNTIME_AUTH_REQUIRED"].find(x=>value.includes(x))||"REQUEST_FAILED";
}