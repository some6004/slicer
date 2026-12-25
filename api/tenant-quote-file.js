import { get as getBlob } from "@vercel/blob";
import { Readable } from "node:stream";
import { rpc, json, getCookie, errorCode } from "./_tenant.js";

export const config = { maxDuration: 60 };

export default async function handler(req,res){
  res.setHeader("Cache-Control","private, no-store");
  if(req.method!=="GET")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
  try{
    const token=getCookie(req,"danchu_tenant_admin");
    if(!token)return json(res,401,{error:"ADMIN_SESSION_REQUIRED"});
    const pathname=String(req.query?.pathname||"");
    const allowed=await rpc("tenant_admin_quote_file_authorize",{p_token:token,p_path:pathname});
    if(!allowed?.ok)return json(res,404,{error:"FILE_NOT_AVAILABLE"});
    const file=await getBlob(pathname,{access:"private"});
    if(!file?.stream)return json(res,404,{error:"FILE_NOT_FOUND"});
    const name=pathname.split("/").pop().replace(/[^a-zA-Z0-9._-]/g,"_")||"quote-model.stl";
    res.statusCode=200;
    res.setHeader("Content-Type","application/octet-stream");
    res.setHeader("Content-Disposition",`attachment; filename="${name}"`);
    res.setHeader("X-Content-Type-Options","nosniff");
    if(file.size)res.setHeader("Content-Length",String(file.size));
    Readable.fromWeb(file.stream).pipe(res);
  }catch(error){
    if(!res.headersSent)return json(res,500,{error:errorCode(error)});
    res.destroy(error);
  }
}