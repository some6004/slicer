import {isPremiumPlan,PREMIUM_REQUIRED} from "../src/plan-access.js";
import { get as getBlob } from "@vercel/blob";
import { Readable } from "node:stream";
import {resetPassword,changeTemporaryPassword} from "./_password-mail.js";
import { rpc, json, getCookie, clearCookie, requestIpHash } from "./_tenant.js";

// Read the version of this successful deployment, never the latest attempted deployment.
const RELEASE_TEAM_ID="team_JhwHO0hq9hBosF0c6mDphhlv";
let resolvedReleaseVersion;
function normalizeReleaseVersion(raw){
 const m=String(raw||"").trim().match(/^(?:3d-)?v?(\d{1,2})\.(\d{1,2})\.(\d{1,2})$/i);
 return m?"v"+Number(m[1])+"."+m[2].padStart(2,"0")+"."+m[3].padStart(2,"0"):null;
}
async function readReleaseVersion(){
 if(process.env.VERCEL_ENV==="preview"){
  const response=await fetch("https://3d.danchu.me/api/tenant-admin?action=release-version",{cache:"no-store",signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw new Error("PRODUCTION_VERSION_UNAVAILABLE");
  return normalizeReleaseVersion((await response.json()).version);
 }
 if(resolvedReleaseVersion)return resolvedReleaseVersion;
 const deployment=process.env.VERCEL_DEPLOYMENT_ID||process.env.VERCEL_URL;
 const token=process.env.VERCEL_TOKEN;
 if(deployment&&token){
  try{
   const response=await fetch("https://api.vercel.com/v13/deployments/"+encodeURIComponent(deployment)+"?teamId="+RELEASE_TEAM_ID,{
    headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(5000)
   });
   if(response.ok){
    const data=await response.json();
    const version=normalizeReleaseVersion(data.meta?.danchuVersion);
    if(version){resolvedReleaseVersion=version;return version;}
   }
  }catch{/* The configured current build version remains the fallback. */}
 }
 return normalizeReleaseVersion(process.env.DANCHU_APP_VERSION);
}

export default async function handler(req,res){
 const action=String(req.query?.action||req.body?.action||"context");
 if(action==="version-history"&&req.method==="GET"){
  res.setHeader("Cache-Control","no-store");
  const page=Math.max(1,Math.min(10000,Number.parseInt(req.query?.page||"1",10)||1)),limit=req.query?.limit==="3"?3:10;
  try{const response=await fetch("https://danchu-operator.vercel.app/api/operator-sync?action=public-history&limit="+limit+"&page="+page,{signal:AbortSignal.timeout(8000),cache:"no-store"});if(response.ok){const data=await response.json();if(data.ok)return json(res,200,data);}}catch{}
  try{return json(res,200,await rpc("danchu_release_archive",{p_action:"public-list",p_token:null,p_payload:{page,limit}}));}catch{return json(res,503,{ok:false,error:"VERSION_HISTORY_UNAVAILABLE"});}
 }
 if(action==="environment"&&req.method==="GET")
  return json(res,200,{ok:true,environment:process.env.VERCEL_ENV==="production"?"production":"preview"});
 if((action==="release-version"||action==="preview-version")&&req.method==="GET"){
  res.setHeader("Cache-Control","no-store");
  try{
   const version=await readReleaseVersion();
   if(!version)return json(res,503,{ok:false,error:"VERSION_UNAVAILABLE"});
   return json(res,200,{ok:true,version});
  }catch{return json(res,503,{ok:false,error:"VERSION_UNAVAILABLE"});}
 }
 if(action==="emergency-login"){
  if(req.method!=="POST")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
  const token=String(req.body?.token||"");
  if(!/^[a-f0-9]{64}$/i.test(token))return json(res,401,{ok:false,error:"ADMIN_SESSION_EXPIRED"});
  try{
   const context=await rpc("tenant_admin_context",{p_token:token});
   if(!context?.ok)return json(res,401,context);
   const expiresAt=context?.access?.emergencySessionExpiresAt;
   const maxAge=expiresAt?Math.max(60,Math.min(7200,Math.floor((new Date(expiresAt).getTime()-Date.now())/1000))):3600;
   setSession(res,token,maxAge);
   return json(res,200,{ok:true,tenant:context.tenant,access:context.access});
  }catch{return json(res,401,{ok:false,error:"ADMIN_SESSION_EXPIRED"});}
 }
 if(action==="password-reset")return resetPassword(req,res);
 if(action==="temporary-password-change")return changeTemporaryPassword(req,res);
 if(action==="login"){
  if(req.method!=="POST")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
  const slug=String(req.body?.slug||"").toLowerCase(),password=String(req.body?.password||"");
  if(!/^[a-z0-9]{5,24}$/.test(slug)||!password)return json(res,400,{ok:false,error:"INVALID_CREDENTIALS"});
  try{
   const result=await rpc("tenant_admin_login_remember",{p_slug:slug,p_password:password,p_ip_hash:requestIpHash(req),p_remember:req.body?.remember===true});
   if(!result?.ok)return json(res,401,result);
   if(result.requiresPasswordChange){await rpc("tenant_admin_logout",{p_token:result.token});clearCookie(res,"danchu_tenant_admin");return json(res,200,{ok:true,requiresPasswordChange:true});}
   setSession(res,result.token,req.body?.remember===true?2592000:28800);
   const {token,...safe}=result;return json(res,200,safe);
  }catch{return json(res,401,{ok:false,error:"INVALID_CREDENTIALS"});}
 }
 const token=getCookie(req,"danchu_tenant_admin");
 if(!token)return json(res,401,{ok:false,error:"ADMIN_SESSION_EXPIRED"});
 if(action==="board"&&req.method==="POST"){try{return json(res,200,await rpc("tenant_board_action",{p_token:token,p_action:String(req.body?.boardAction||""),p_payload:req.body?.payload||{}}));}catch(e){const m=String(e.message||"");return json(res,m.includes("FORBIDDEN")||m.includes("ACCESS_DENIED")?403:400,{ok:false,error:["BOARD_FORBIDDEN","ADMIN_SESSION_EXPIRED","BOARD_ACCESS_DENIED","BOARD_READ_ONLY","INVALID_COMPANY_NAME","INVALID_POST","INVALID_COMMENT","POST_NOT_FOUND"].find(x=>m.includes(x))||"게시판 요청을 처리하지 못했습니다."});}}
 try{
  if(action==="logout"){
   if(req.method!=="POST")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
   const result=await rpc("tenant_admin_logout",{p_token:token});clearCookie(res,"danchu_tenant_admin");return json(res,200,result);
  }
  if(req.method==="GET"&&action==="billing-auth"){
   const access=await rpc("tenant_admin_context",{p_token:token});
   if(access?.access?.isEmergencySession)return json(res,403,{ok:false,error:"ADMIN_EMERGENCY_RESTRICTED"});
   const clientKey=process.env.TOSS_CLIENT_KEY||"",secretKey=process.env.TOSS_SECRET_KEY||"";
   const matching=(clientKey.startsWith("test_ck")&&secretKey.startsWith("test_sk"))||(clientKey.startsWith("live_ck")&&secretKey.startsWith("live_sk"));
   if(!matching)return json(res,503,{ok:false,error:"TOSS_NOT_CONFIGURED"});
   const context=await rpc("tenant_admin_billing_auth_start",{p_token:token});
   if(!context?.ok)return json(res,400,context);
   const sessionId=encodeURIComponent(context.sessionId);
   return json(res,200,{ok:true,clientKey,customerKey:context.customerKey,
    customerName:context.companyName,customerEmail:context.email,
    successUrl:"https://3d.danchu.me/api/toss-card-update-success?sessionId="+sessionId,
    failUrl:"https://3d.danchu.me/api/toss-card-update-fail?sessionId="+sessionId});
  }
  if(req.method==="GET"&&["context","document-access"].includes(action)){
   res.setHeader("Cache-Control","private, no-store");
   const data=await rpc("tenant_admin_context",{p_token:token});
   const allowed=isPremiumPlan(data?.tenant?.plan);
   if(action==="document-access")return data?.ok&&allowed?json(res,200,{ok:true}):json(res,403,{ok:false,error:PREMIUM_REQUIRED});
   if(!allowed&&data?.settings?.settings)delete data.settings.settings.document;
   return json(res,200,data);
  }
  if(req.method==="GET"&&action==="quotes")return json(res,200,await rpc("tenant_admin_quotes",{p_token:token,p_limit:100}));
  if(req.method==="GET"&&action==="download-file"){
   res.setHeader("Cache-Control","private, no-store");
   const quoteId=String(req.query?.quoteId||""),indexText=String(req.query?.index??"");
   if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(quoteId)||!/^\d{1,3}$/.test(indexText))return json(res,400,{ok:false,error:"INVALID_FILE_REQUEST"});
   const access=await rpc("tenant_admin_context",{p_token:token});
   if(!access?.ok)return json(res,403,access);
   const data=await rpc("tenant_admin_quotes",{p_token:token,p_limit:100});
   if(!data?.ok)return json(res,403,data);
   const quote=data.quotes?.find(row=>row.id===quoteId);
   const pathname=quote?.files?.[Number(indexText)]?.pathname;
   const prefix="quotes/"+access.tenant.id+"/";
   if(typeof pathname!=="string"||!pathname.startsWith(prefix)||!/^[-a-zA-Z0-9._/]+\.stl$/i.test(pathname)||pathname.includes(".."))return json(res,404,{ok:false,error:"FILE_NOT_FOUND"});
   if(Date.now()-Date.parse(quote.createdAt)>=7*24*60*60*1000)return json(res,410,{ok:false,error:"FILE_EXPIRED"});
   let file;
   try{file=await getBlob(pathname,{access:"private"});}
   catch(error){if(error?.name==="BlobNotFoundError")return json(res,404,{ok:false,error:"FILE_NOT_FOUND"});throw error;}
   if(file?.statusCode!==200||!file.stream)return json(res,404,{ok:false,error:"FILE_NOT_FOUND"});
   const filename=pathname.split("/").pop().replace(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}-/i,"")||"model.stl";
   res.setHeader("Content-Type","application/octet-stream");
   res.setHeader("X-Content-Type-Options","nosniff");
   res.setHeader("Content-Disposition",'attachment; filename="'+filename+'"');
   return Readable.fromWeb(file.stream).pipe(res);
  }
  if(req.method!=="POST")return json(res,405,{ok:false,error:"METHOD_NOT_ALLOWED"});
  const body=req.body||{};
  const accessContext=await rpc("tenant_admin_context",{p_token:token});
  if(!accessContext?.ok)return json(res,403,accessContext);
  if(accessContext?.access?.isEmergencySession && ["password","cancel-subscription"].includes(action))
   return json(res,403,{ok:false,error:"ADMIN_EMERGENCY_RESTRICTED"});
  if(accessContext?.access?.readOnly && !["cancel-subscription"].includes(action))
   return json(res,403,{ok:false,error:"ADMIN_READ_ONLY"});
  if(action==="settings"){
   const payload=body.payload||{},settings=payload.settings||{};
   if(Object.hasOwn(settings,"document")&&!isPremiumPlan(accessContext.tenant?.plan))return json(res,403,{ok:false,error:PREMIUM_REQUIRED});
   const previous=accessContext.settings?.settings||{};
   const merged={...previous,...settings};
   return json(res,200,await rpc("tenant_admin_settings_update",{p_token:token,p_payload:{...payload,settings:merged}}));
  }
  if(action==="pricing")return json(res,200,await rpc("tenant_admin_pricing_update",{p_token:token,p_pricing:body.pricing||[],p_pricing_details:body.details||{}}));
  if(action==="machine")return json(res,200,await rpc("tenant_admin_machine_update",{p_token:token,p_profile:body.profile,p_display_name:body.displayName,p_settings:body.settings||{}}));
  if(action==="quote-status")return json(res,200,await rpc("tenant_admin_quote_status_update",{p_token:token,p_quote_id:body.quoteId,p_status:body.status}));
  if(action==="cancel-subscription")return json(res,200,await rpc("tenant_admin_subscription_cancel",{p_token:token,p_cancel:body.cancel!==false}));
  if(action==="password"){
   const result=await rpc("tenant_admin_password_change",{p_token:token,p_current_password:body.currentPassword,p_new_password:body.newPassword});
   if(result?.ok)clearCookie(res,"danchu_tenant_admin");
   return json(res,result?.ok?200:400,result);
  }
  return json(res,404,{ok:false,error:"UNKNOWN_ACTION"});
 }catch(error){
  const message=String(error?.message||"");
  return json(res,400,{ok:false,error:message.includes("ADMIN_SESSION_EXPIRED")?"ADMIN_SESSION_EXPIRED":"REQUEST_FAILED"});
 }
}
function setSession(res,token,maxAge=28800){res.setHeader("Set-Cookie",`danchu_tenant_admin=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.max(60,Math.min(2592000,Number(maxAge)||28800))}`);}


