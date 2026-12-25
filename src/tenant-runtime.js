const slug=decodeURIComponent(location.pathname.split("/").filter(Boolean)[0]||"").toLowerCase();
const errorView=(message)=>{
 document.body.innerHTML='<main style="min-height:100vh;display:grid;place-items:center;padding:24px;font-family:system-ui,sans-serif;text-align:center"><div><h1 style="font-size:24px">페이지를 열 수 없습니다.</h1><p style="color:#667085">'+message+'</p><a href="/subscribe/">내 업체 계정 만들기</a></div></main>';
};
if(!/^[a-z0-9]{5,24}$/.test(slug)){errorView("주소를 확인해 주세요.");}
else{
 try{
  const response=await fetch("/api/tenant-profile?slug="+encodeURIComponent(slug),{cache:"no-store"});
  const profile=await response.json();
  if(!response.ok||!profile?.ok)throw new Error("이 업체의 서비스 주소가 아직 활성화되지 않았거나 존재하지 않습니다.");
  const tenant=profile.tenant||{},settings=profile.settings||{},raw=settings.settings||{},pricing=profile.pricing||[],machine=profile.machine||{};
  window.DANCHU_TENANT={slug,tenant,settings,pricing,machine};
  document.title=(tenant.companyName||slug)+" | 3D 프린팅 자동견적";
  document.querySelector(".brand-name")?.replaceChildren(document.createTextNode(tenant.companyName||slug));
  const english=document.querySelector(".brand-copy small");if(english)english.textContent=settings.englishName||"3D PRINTING SERVICE";
  const logo=document.querySelector(".brand .mark");if(logo&&settings.logoUrl){logo.textContent="";logo.style.backgroundImage="url("+JSON.stringify(settings.logoUrl)+")";logo.style.backgroundSize="contain";logo.style.backgroundPosition="center";logo.style.backgroundRepeat="no-repeat";}
  const contact=document.querySelector("#contactSupport");if(contact)contact.textContent=(tenant.companyName||"업체")+"에게 문의하기";
  const contactHeading=document.querySelector("#contactModalTitle");if(contactHeading)contactHeading.textContent=(tenant.companyName||"업체")+"에게 문의하기";
  const introHint=document.querySelector(".intro-hint");if(introHint)introHint.textContent="이 페이지는 "+(tenant.companyName||"업체")+"의 전용 자동견적 페이지입니다.";
  const adminLink=document.querySelector("#tenantAdminLink");if(adminLink)adminLink.href="/"+slug+"/admin/";
  const rateMap=Object.fromEntries(pricing.map(row=>[row.material,row.pricePerGram]));
  const p=raw.pricing||{};
  const rates={ratePLA:rateMap.PLA??40,ratePLACF:rateMap["PLA-CF"]??120,ratePETG:rateMap.PETG??45,rateABS:rateMap.ABS??45,rateTPU:rateMap.TPU??100,machineRate:p.machineRate??3000,setupFee:p.setupFee??1000,supportBaseFee:p.supportBaseFee??500,supportRate:p.supportRate??20,minimumFee:p.minimumFee??3000};
  localStorage.removeItem("slicer.quote.rates.v1");localStorage.setItem("slicer.quote.rates.v1",JSON.stringify(rates));
  localStorage.removeItem("slicer.quote.machine.v1");
  if(machine.profile)localStorage.setItem("slicer.quote.machine.v1",JSON.stringify({machineName:machine.profile}));
  localStorage.removeItem("danchu.admin.demo.machine.v1");
  if(machine.profile)localStorage.setItem("danchu.admin.demo.machine.v1",JSON.stringify({profileName:machine.profile}));
  await import("/src/main.js");
 }catch(error){errorView(error.message||"업체 정보를 불러오지 못했습니다.");}
}
