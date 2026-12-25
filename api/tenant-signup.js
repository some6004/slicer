import { db, hashPassword, json, slugPattern, reserved, audit } from "./_tenant.js";
const materials=["PLA","PETG","ABS","PLA-CF","TPU"];
export default async function handler(req,res){
  if(req.method!=="POST")return json(res,405,{error:"METHOD_NOT_ALLOWED"});
  try{
    const {accountName,companyName,email,password,plan}=req.body||{};
    const slug=String(accountName||"").trim().toLowerCase();
    const company=String(companyName||"").trim();
    const mail=String(email||"").trim().toLowerCase();
    const pass=String(password||"");
    const planCode=["basic","premium","premium_coupon"].includes(plan)?plan:"basic";
    if(!slugPattern.test(slug)||reserved.has(slug))return json(res,400,{error:"INVALID_ACCOUNT_NAME"});
    if(company.length<2||company.length>100)return json(res,400,{error:"INVALID_COMPANY_NAME"});
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail))return json(res,400,{error:"INVALID_EMAIL"});
    if(pass.length<10||pass.length>128)return json(res,400,{error:"PASSWORD_LENGTH"});
    const existing=await db(`tenants?slug=eq.${encodeURIComponent(slug)}&select=id`);
    if(existing?.length)return json(res,409,{error:"ACCOUNT_NAME_TAKEN"});
    const created=await db("tenants",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({slug,company_name:company,admin_email:mail,plan_code:planCode,status:"active",subscription_status:"unpaid",app_version:"3d-v1.00.00"})});
    const tenant=created?.[0];
    if(!tenant?.id)throw new Error("TENANT_CREATE_FAILED");
    try{
      const password_hash=await hashPassword(pass);
      await db("tenant_admin_credentials",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({tenant_id:tenant.id,password_hash})});
      await db("tenant_settings",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({tenant_id:tenant.id,company_name:company,settings:{default_material:"PLA",infill_percent:15,layer_height:0.2}})});
      await db("tenant_subscriptions",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({tenant_id:tenant.id,plan_code:planCode,status:"unpaid",metadata:{payment_enabled:false}})});
      await db("tenant_pricing",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify(materials.map(material=>({tenant_id:tenant.id,material,price_per_gram:0,price_per_minute:0,minimum_order_amount:0,currency:"KRW"})))});
      await db("tenant_machines",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({tenant_id:tenant.id,machine_profile:"Bambu Lab P2S 0.4 nozzle",display_name:"Bambu Lab P2S",is_default:true,settings:{}})});
    }catch(error){
      await db(`tenants?id=eq.${tenant.id}`,{method:"DELETE",headers:{Prefer:"return=minimal"}});
      throw error;
    }
    await audit("tenant.signup",tenant.id,{slug,plan_code:planCode});
    return json(res,201,{ok:true,accountName:slug,quoteUrl:`/${slug}/`,adminUrl:`/${slug}/admin/`,subscriptionStatus:"unpaid"});
  }catch(error){
    const msg=String(error?.message||"");
    if(msg.includes("23505")||msg.includes("409"))return json(res,409,{error:"ACCOUNT_NAME_TAKEN"});
    if(msg==="SUPABASE_SERVER_CONFIG_MISSING")return json(res,503,{error:"SIGNUP_NOT_CONFIGURED"});
    return json(res,500,{error:"SIGNUP_FAILED"});
  }
}