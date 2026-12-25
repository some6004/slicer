import { rpc,json } from "./_tenant.js";
export default async function handler(req,res){
 if(req.method!=="GET")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
 const token=String(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
 if(!token||token!==process.env.DANCHU_OPERATOR_TOKEN)return json(res,401,{error:"OPERATOR_UNAUTHORIZED"});
 try{return json(res,200,await rpc("platform_operator_dashboard",{p_token:token}));}
 catch{return json(res,401,{error:"OPERATOR_UNAUTHORIZED"});}
}