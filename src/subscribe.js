const accountInput=document.querySelector("#accountName");
const quotePreview=document.querySelector("#quoteUrlPreview");
const adminPreview=document.querySelector("#adminUrlPreview");
function updateAccountPreview(){if(!accountInput)return;const clean=accountInput.value.toLowerCase().replace(/[^a-z0-9-]/g,"").replace(/--+/g,"-").replace(/^-|-$/g,"");const label=clean||"your-id";if(quotePreview)quotePreview.textContent=label+".서비스도메인";if(adminPreview)adminPreview.textContent=label+".서비스도메인/admin";}
accountInput?.addEventListener("input",updateAccountPreview);updateAccountPreview();
const queryPlan=new URLSearchParams(location.search).get("plan");
if(queryPlan==="basic"||queryPlan==="premium"){const radio=document.querySelector('input[name="plan"][value="'+queryPlan+'"]');if(radio)radio.checked=true;}

const subscribeThemeButtons=[...document.querySelectorAll('[data-subscribe-theme]')];
function applySubscribeTheme(theme){const selected=theme==='dark'?'dark':'light';document.documentElement.dataset.subscribeTheme=selected;subscribeThemeButtons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.subscribeTheme===selected)));try{localStorage.setItem('slicer.subscribe.theme.v1',selected)}catch{}}
let savedSubscribeTheme='light';try{savedSubscribeTheme=localStorage.getItem('slicer.subscribe.theme.v1')||'light'}catch{}
applySubscribeTheme(savedSubscribeTheme);subscribeThemeButtons.forEach(button=>button.addEventListener('click',()=>applySubscribeTheme(button.dataset.subscribeTheme)));
