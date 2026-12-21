const accountInput=document.querySelector("#accountName");
const quotePreview=document.querySelector("#quoteUrlPreview");
const adminPreview=document.querySelector("#adminUrlPreview");
function updateAccountPreview(){if(!accountInput)return;const clean=accountInput.value.toLowerCase().replace(/[^a-z0-9-]/g,"").replace(/--+/g,"-").replace(/^-|-$/g,"");const label=clean||"your-id";if(quotePreview)quotePreview.textContent=label+".서비스도메인";if(adminPreview)adminPreview.textContent=label+".서비스도메인/admin";}
accountInput?.addEventListener("input",updateAccountPreview);updateAccountPreview();
const queryPlan=new URLSearchParams(location.search).get("plan");
if(queryPlan==="basic"||queryPlan==="premium"){const radio=document.querySelector('input[name="plan"][value="'+queryPlan+'"]');if(radio)radio.checked=true;}

