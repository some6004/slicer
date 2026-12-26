const devMode=location.pathname.startsWith("/dev/quote/");
const slug=(devMode?(new URLSearchParams(location.search).get("tenant")||"danchudev"):decodeURIComponent(location.pathname.split("/").filter(Boolean)[0]||"")).toLowerCase();
const errorView=(message)=>{
 document.body.innerHTML='<main style="min-height:100vh;display:grid;place-items:center;padding:24px;font-family:system-ui,sans-serif;text-align:center"><div><h1 style="font-size:24px">페이지를 열 수 없습니다.</h1><p style="color:#667085">'+message+'</p><a href="/subscribe/">내 업체 계정 만들기</a></div></main>';
};
if(!/^[a-z0-9]{5,24}$/.test(slug)){errorView("주소를 확인해 주세요.");}
else{
 try{
  const profile=devMode
   ? {ok:true,tenant:{slug,companyName:"단추연구소 개발 테스트"},settings:{englishName:"DANCHU LAB",theme:"dark",settings:{pricing:{machineRate:3000,setupFee:1000,supportBaseFee:500,supportRate:20,minimumFee:3000}}},pricing:[{material:"PLA",pricePerGram:40},{material:"PETG",pricePerGram:45},{material:"ABS",pricePerGram:45},{material:"PLA-CF",pricePerGram:120},{material:"TPU",pricePerGram:100}],machine:{profile:"Bambu Lab P2S 0.4 nozzle"}}
   : await (async()=>{const response=await fetch("/api/tenant-profile?slug="+encodeURIComponent(slug),{cache:"no-store"});const data=await response.json();if(!response.ok||!data?.ok)throw new Error("이 업체의 서비스 주소가 아직 활성화되지 않았거나 존재하지 않습니다.");return data;})();
  const tenant=profile.tenant||{},settings=profile.settings||{},raw=settings.settings||{},pricing=profile.pricing||[],machine=profile.machine||{};
  window.DANCHU_TENANT={slug,tenant,settings,pricing,machine};
  document.title=(tenant.companyName||slug)+" | 3D 프린팅 자동견적";
  document.querySelector(".brand-name")?.replaceChildren(document.createTextNode(tenant.companyName||slug));
  const english=document.querySelector(".brand-copy small");if(english)english.textContent=settings.englishName||"3D PRINTING SERVICE";
  const logo=document.querySelector(".brand .mark");if(logo&&settings.logoUrl){logo.textContent="";logo.style.backgroundImage="url("+JSON.stringify(settings.logoUrl)+")";logo.style.backgroundSize="contain";logo.style.backgroundPosition="center";logo.style.backgroundRepeat="no-repeat";}
  const contact=document.querySelector("#contactSupport");if(contact)contact.textContent=(tenant.companyName||"업체")+"에게 문의하기";
  const contactHeading=document.querySelector("#contactModalTitle");if(contactHeading)contactHeading.textContent=(tenant.companyName||"업체")+"에게 문의하기";
  const contactList=document.querySelector("#contactModal .contact-details");
  const contactNote=document.querySelector("#contactModal .contact-placeholder-note");
  if(contactList){
   const rows=Array.isArray(raw.contactSettings)?raw.contactSettings:[];
   const entries=[
    {index:0,title:"고객센터 전화번호",icon:"☎",value:0,extra:1,kind:"phone"},
    {index:1,title:"이메일 문의",icon:"✉",value:0,kind:"email"},
    {index:2,title:"카카오톡 아이디",icon:"K",value:0,kind:"text"},
    {index:3,title:"채팅 상담",icon:"↗",value:0,extra:1,kind:"url"},
    {index:4,title:"기타 문의",icon:"↗",value:0,extra:1,kind:"url"}
   ];
   contactList.replaceChildren();let count=0;
   for(const entry of entries){
    const item=rows[entry.index];if(!item||item.enabled===false)continue;
    const value=String(item.values?.[entry.value]||"").trim();const extra=String(item.values?.[entry.extra]||"").trim();if(!value)continue;
    const card=document.createElement("div");card.className="contact-detail";
    const icon=document.createElement("span");icon.className="contact-icon";icon.textContent=entry.icon;
    const body=document.createElement("div");const title=document.createElement("small");title.textContent=entry.title;body.append(title);
    if(entry.kind==="phone"){
     const phone=document.createElement("a");phone.href="tel:"+value.replace(/[^+0-9]/g,"");phone.textContent=value;phone.className="contact-value-link";body.append(phone);
     if(extra){const hours=document.createElement("span");hours.textContent=extra;body.append(hours);}
    }else if(entry.kind==="email"){
     const email=document.createElement("a");email.href="mailto:"+value;email.textContent=value;email.className="contact-value-link";body.append(email);
    }else if(entry.kind==="text"){
     const text=document.createElement("strong");text.textContent=value;body.append(text);
    }else{
     let url="";try{const parsed=new URL(extra);if(["https:","http:"].includes(parsed.protocol))url=parsed.href;}catch{}
     if(!url)continue;
     const link=document.createElement("a");link.href=url;link.target="_blank";link.rel="noopener noreferrer";link.textContent=value+" ↗";link.className="contact-value-link";body.append(link);
    }
    card.append(icon,body);contactList.append(card);count++;
   }
   if(contactNote){contactNote.hidden=count>0;contactNote.textContent=count?"":"등록된 문의 방법이 없습니다. 업체 관리자에게 문의해 주세요.";}
  }
  const introHint=document.querySelector(".intro-hint");if(introHint)introHint.textContent="이 페이지는 "+(tenant.companyName||"업체")+"의 전용 자동견적 페이지입니다.";
  const adminLink=document.querySelector("#tenantAdminLink");if(adminLink)adminLink.href="/"+slug+"/admin/";
  const rateMap=Object.fromEntries(pricing.map(row=>[row.material,row.pricePerGram]));
  const p=raw.pricing||{};
  const rates={ratePLA:rateMap.PLA??40,ratePLACF:rateMap["PLA-CF"]??120,ratePETG:rateMap.PETG??45,rateABS:rateMap.ABS??45,rateTPU:rateMap.TPU??100,machineRate:p.machineRate??3000,setupFee:p.setupFee??1000,supportBaseFee:p.supportBaseFee??500,supportRate:p.supportRate??20,minimumFee:p.minimumFee??3000};
  localStorage.setItem("slicer.quote.theme.v1",settings.theme==="dark"?"dark":"light");
  localStorage.removeItem("slicer.quote.rates.v1");localStorage.setItem("slicer.quote.rates.v1",JSON.stringify(rates));
  const materialEnabled=p.materialEnabled||{};
  localStorage.setItem("slicer.quote.enabled-materials.v1",JSON.stringify({PLA:materialEnabled.PLA!==false,PETG:materialEnabled.PETG!==false,ABS:materialEnabled.ABS!==false,"PLA-CF":materialEnabled["PLA-CF"]!==false,TPU:materialEnabled.TPU!==false}));
  localStorage.removeItem("slicer.quote.machine.v1");
  if(machine.profile)localStorage.setItem("slicer.quote.machine.v1",JSON.stringify({machineName:machine.profile}));