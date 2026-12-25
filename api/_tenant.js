import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(scryptCallback);
export const json = (res,status,payload)=>res.status(status).json(payload);
export const supabaseReady = ()=>Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
export async function db(path, options={}) {
  if(!supabaseReady()) throw new Error("SUPABASE_SERVER_CONFIG_MISSING");
  const response=await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`,{
    ...options, headers:{
      apikey:process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization:`Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type":"application/json",
      ...(options.headers||{})
    }
  });
  const text=await response.text();
  if(!response.ok) throw new Error(`DB_${response.status}:${text.slice(0,300)}`);
  return text?JSON.parse(text):null;
}
export async function hashPassword(password) {
  const salt=randomBytes(16).toString("hex");
  const key=await scrypt(password,salt,64);
  return `scrypt:${salt}:${Buffer.from(key).toString("hex")}`;
}
export async function verifyPassword(password,encoded) {
  const [kind,salt,hex]=String(encoded||"").split(":");
  if(kind!=="scrypt"||!salt||!hex)return false;
  const key=Buffer.from(await scrypt(password,salt,64));
  const expected=Buffer.from(hex,"hex");
  return key.length===expected.length && timingSafeEqual(key,expected);
}
export const randomToken=()=>randomBytes(32).toString("base64url");
export const tokenHash=token=>createHash("sha256").update(token).digest("hex");
export const slugPattern=/^[a-z0-9]{5,24}$/;
export const reserved=new Set(["admin","operator","experience","subscribe","community","api","assets","src","public","_next"]);
export function cookie(res,name,value,maxAge) {
  const parts=[`${name}=${value}`,"Path=/","HttpOnly","Secure","SameSite=Lax",`Max-Age=${maxAge}`];
  res.setHeader("Set-Cookie",parts.join("; "));
}
export function clearCookie(res,name){cookie(res,name,"",0);}
export async function sendEmail(to,subject,text) {
  if(!process.env.RESEND_API_KEY||!process.env.MAIL_FROM) throw new Error("MAIL_PROVIDER_NOT_CONFIGURED");
  const response=await fetch("https://api.resend.com/emails",{
    method:"POST",headers:{Authorization:`Bearer ${process.env.RESEND_API_KEY}`,"Content-Type":"application/json"},
    body:JSON.stringify({from:process.env.MAIL_FROM,to:[to],subject,text})
  });
  if(!response.ok) throw new Error(`MAIL_SEND_FAILED_${response.status}`);
  return response.json();
}
export async function audit(action,tenantId=null,details={}) {
  try { await db("platform_audit_logs",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({actor_type:"system",tenant_id:tenantId,action,details})}); } catch {}
}