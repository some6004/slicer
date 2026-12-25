const pathParts=location.pathname.split("/").filter(Boolean);
const tenantSlug=new URLSearchParams(location.search).get("tenant")||(pathParts.length>=2&&pathParts[1]==="admin"?pathParts[0]:"");
const reserved=new Set(["admin","operator","experience","subscribe","community","api","assets","src","public","_next"]);
if(/^[a-z0-9]{5,24}$/.test(tenantSlug)&&!reserved.has(tenantSlug)){
  if(!window.__DANCHU_STORAGE_SCOPED__){
    const prefix="danchu.tenant."+tenantSlug+".";
    const get=Storage.prototype.getItem,set=Storage.prototype.setItem,remove=Storage.prototype.removeItem;
    Storage.prototype.getItem=function(key){return get.call(this,this===window.localStorage?prefix+key:key);};
    Storage.prototype.setItem=function(key,value){return set.call(this,this===window.localStorage?prefix+key:key,value);};
    Storage.prototype.removeItem=function(key){return remove.call(this,this===window.localStorage?prefix+key:key);};
    window.__DANCHU_STORAGE_SCOPED__=true;
  }
  const $=selector=>document.querySelector(selector),$$=selector=>[...document.querySelectorAll(selector)];
  const html=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const money=value=>new Intl.NumberFormat("ko-KR").format(Number(value)||0)+"원";
  const originalMain=$(".admin-main");
  const style=document.createElement("style");
  style.textContent=`
  #tenantAdminGate{position:fixed;inset:0;z-index:1000000;background:#f4f6f9;display:grid;place-items:center;padding:20px;font-family:Inter,'Noto Sans KR',sans-serif}
  #tenantAdminGate .gate-card{width:min(440px,100%);background:#fff;border:1px solid #e1e5eb;border-radius:20px;padding:32px;box-shadow:0 18px 60px #13213a12}
  #tenantAdminGate h1{font-size:24px;margin:10px 0 8px}#tenantAdminGate p{color:#667085;font-size:14px;line-height:1.6}
  #tenantAdminGate label{display:grid;gap:7px;margin-top:16px;font-size:13px;font-weight:700}
  #tenantAdminGate input{width:100%;box-sizing:border-box;border:1px solid #d7dce5;border-radius:9px;padding:13px;font:inherit}
  #tenantAdminGate button{border:0;border-radius:9px;background:#6250c8;color:white;padding:13px 16px;font-weight:800;cursor:pointer}
  #tenantAdminGate button:disabled{opacity:.55;cursor:wait}
  #tenantAdminGate .gate-submit{width:100%;margin-top:22px}#tenantAdminGate .gate-error{min-height:20px;color:#b42318}
  #tenantAdminGate .gate-reset-toggle{border:0;background:transparent;color:#6250c8;text-decoration:underline;font-size:12px;margin-top:14px;cursor:pointer}
  #tenantAdminGate .gate-reset-section{margin-top:12px;padding:14px;background:#f8f7fc;border:1px solid #e6e0f1;border-radius:12px}
  #tenantAdminGate .gate-reset-section[hidden]{display:none}
  #tenantAdminGate .gate-reset-section label{margin-top:10px}
  #tenantAdminGate .gate-reset-send{width:100%;margin-top:12px}
  #tenantAdminGate .gate-reset-status{font-size:12px;color:#695a8e;min-height:18px;margin-bottom:0}
  .tenant-admin-session{display:flex;align-items:center;gap:10px;padding:6px 12px;border:1px solid var(--line,#e5e7eb);border-radius:10px;font-size:12px}
  .tenant-admin-session button{border:0;background:transparent;color:inherit;font-weight:700;cursor:pointer}
  .tenant-live-status{padding:12px 16px;border-radius:10px;background:#eef8f2;color:#216b42;margin:0 0 16px;font-size:13px}
  .tenant-live-status.error{background:#fff0ed;color:#a43b2c}
  `;
  document.head.append(style);
  const gate=document.createElement("div");gate.id="tenantAdminGate";
  gate.innerHTML=`<section class="gate-card"><div style="font-size:12px;letter-spacing:.18em;color:#777;font-weight:800">DANCHU LAB</div><h1>${tenantSlug} 관리자페이지</h1><p>가입 시 설정한 관리자 입장 키를 입력해 주세요.</p><form id="tenantAdminLoginForm"><label>관리자 계정명<input name="accountName" value="${html(tenantSlug)}" readonly></label><label>비밀번호<input name="password" type="password" autocomplete="current-password" required minlength="10" autofocus></label><div class="gate-error" id="tenantAdminGateError" role="alert"></div><button class="gate-submit" type="submit">관리자 입장</button></form>
<button type="button" id="tenantAdminResetToggle" class="gate-reset-toggle">비밀번호를 잊으셨나요?</button>
<section id="tenantAdminResetSection" class="gate-reset-section" hidden>
<form id="tenantAdminResetRequest"><label>가입 이메일<input name="email" type="email" required autocomplete="email" placeholder="가입 시 등록한 이메일"></label><button type="submit" class="gate-reset-send">인증번호 발송</button></form>
<form id="tenantAdminResetConfirm"><label>이메일 인증번호<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required placeholder="6자리 인증번호"></label><label>새 관리자 입장 키<input name="newPassword" type="password" minlength="10" maxlength="128" required autocomplete="new-password" placeholder="10자 이상"></label><button type="submit" class="gate-submit">새 비밀번호로 변경</button></form>
<p id="tenantAdminResetStatus" class="gate-reset-status" role="status"></p></section>
<p style="margin-bottom:0">계정 접속에 문제가 있으면 단추연구소 고객지원으로 문의해 주세요.</p></section>`;
  document.body.append(gate);
  const originalBody=originalMain?.innerHTML||"";
  if(originalMain)originalMain.hidden=true;
  const gateError=$("#tenantAdminGateError");
  let profile=null;
  const request=async(url,options={})=>{
    const response=await fetch(url,{...options,headers:{"Content-Type":"application/json",...(options.headers||{})},cache:"no-store"});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||"REQUEST_FAILED");
    return data;
  };
  const toast=message=>{
    let el=$("#tenantAdminToast");
    if(!el){el=document.createElement("div");el.id="tenantAdminToast";el.style.cssText="position:fixed;z-index:99999;bottom:20px;left:50%;transform:translateX(-50%);padding:12px 18px;border-radius:10px;background:#202633;color:#fff;font-size:13px;box-shadow:0 6px 25px #0003";document.body.append(el);}
    el.textContent=message;el.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.hidden=true,2600);
  };
  const context=async()=>request("/api/tenant-admin-session");
  const save=async body=>request("/api/tenant-admin-settings",{method:"POST",body:JSON.stringify(body)});
  const showProfile=async data=>{
    profile=data;
    gate.remove();if(originalMain)originalMain.hidden=false;
    const tenant=data.tenant||{},settings=data.settings||{},config=settings.settings||{},rates=config.pricing||{};
    const brand=$(".admin-header .brand");
    if(brand){const b=brand.querySelector(".brand-copy b"),small=brand.querySelector(".brand-copy small");if(b)b.textContent=tenant.companyName||tenantSlug;if(small)small.textContent=settings.english_name||"";brand.href="/"+tenantSlug+"/admin/";}
    const link=$(".header-quote-link");if(link)link.href="/"+tenantSlug+"/";
    const notice=$(".demo-notice");if(notice){notice.innerHTML="<b>기업 관리자페이지</b><span>이 화면에서 변경한 설정과 고객 견적은 해당 사업장 계정에 서버 저장됩니다.</span>";}
    const communityTab=$('.tab[data-tab="community"]');communityTab?.remove();
    $('[data-panel="community"]')?.remove();
    if(tenant.plan!=="premium"){
      $('.tab[data-tab="documents"]')?.remove();
      $('[data-panel="documents"]')?.remove();
    }else{
      $('[data-panel="documents"] .premium-lock-card')?.remove();
    }
    $$(".demo-action").forEach(button=>{button.disabled=true;button.title="결제사 연동 후 활성화됩니다.";});
    const company=$("#companyName"),english=$("#companyEnglish");
    if(company){company.value=tenant.companyName||"";$("#companyPreview").textContent=company.value;company.addEventListener("change",saveCompany);}
    if(english){english.value=settings.english_name||"";$("#englishPreview").textContent=english.value;english.addEventListener("change",saveCompany);}
    const logo=settings.logo_url||"";
    if(logo&&logo.startsWith("data:image/")){const img=new Image();img.src=logo;$("#logoPreview").replaceChildren(img);}
    const logoInput=$("#companyLogo");
    logoInput?.addEventListener("change",async event=>{
      const file=event.target.files?.[0];if(!file)return;
      if(!file.type.startsWith("image/")||file.size>250000){toast("로고는 이미지 파일 250KB 이하로 선택해 주세요.");return;}
      const reader=new FileReader();reader.onload=async()=>{try{const result=String(reader.result);await save({companyName:company?.value||tenant.companyName,englishName:english?.value||settings.english_name,logoUrl:result,theme:document.querySelector('input[name="theme"]:checked')?.value||"light",settings:config});const img=new Image();img.src=result;$("#logoPreview").replaceChildren(img);toast("회사 로고를 저장했습니다.");}catch{toast("로고 저장에 실패했습니다.");}};reader.readAsDataURL(file);
    });
    $$('input[name="theme"]').forEach(input=>{input.checked=input.value===(settings.theme||"light");input.addEventListener("change",saveCompany);});
    const mail=$(".email-setting input[type=email]");if(mail)mail.value=tenant.email||"";
    const contactRoot=$("#contactSettingsContent");
    const contactKeys=["phone","email","kakao","chat","other"];
    const contactDefaults={
      phone:{enabled:false,values:["",""]},
      email:{enabled:true,values:[tenant.email||""]},
      kakao:{enabled:false,values:[""]},
      chat:{enabled:false,values:["",""]},
      other:{enabled:false,values:["",""]}
    };
    const savedContact=config.contact||{};
    const contactPanels=contactRoot?[...contactRoot.querySelectorAll(".contact-setting")]:[];
    contactPanels.forEach((panel,index)=>{
      const key=contactKeys[index];if(!key)return;
      const value=savedContact[key]||contactDefaults[key];
      const toggle=panel.querySelector('input[type="checkbox"]');
      if(toggle)toggle.checked=Boolean(value.enabled);
      const fields=[...panel.querySelectorAll('.contact-setting-body input:not([type="checkbox"])')];
      fields.forEach((field,i)=>{field.value=value.values?.[i]??contactDefaults[key].values[i]??"";});
      panel.classList.toggle("contact-disabled",!value.enabled);
    });
    const contactIntro=contactRoot?.querySelector(".sample-caption");
    if(contactIntro)contactIntro.textContent="토글이 켜진 연락 수단만 고객용 문의하기 팝업에 표시됩니다. 저장 후 고객 페이지에 반영됩니다.";
    let contactSave=$("#saveTenantContact");
    if(contactRoot&&!contactSave){
      const actions=document.createElement("div");actions.className="card-actions";
      contactSave=document.createElement("button");contactSave.type="button";contactSave.id="saveTenantContact";contactSave.className="primary";contactSave.textContent="문의하기 정보 저장";
      actions.append(contactSave);contactRoot.append(actions);
    }
    contactSave?.addEventListener("click",async()=>{
      const contact={};
      contactPanels.forEach((panel,index)=>{
        const key=contactKeys[index];if(!key)return;
        const enabled=Boolean(panel.querySelector('input[type="checkbox"]')?.checked);
        const values=[...panel.querySelectorAll('.contact-setting-body input:not([type="checkbox"])')].map(field=>field.value.trim());
        contact[key]={enabled,values};
      });
      contact.notificationEmail=mail?.value.trim()||tenant.email||"";
      const previous=contactSave.textContent;contactSave.disabled=true;contactSave.textContent="저장 중…";
      try{
        const nextSettings={...config,contact};
        await save({companyName:$("#companyName")?.value.trim()||tenant.companyName,
          englishName:$("#companyEnglish")?.value.trim()||settings.english_name||"",
          theme:document.querySelector('input[name="theme"]:checked')?.value||"light",
          logoUrl:settings.logo_url||"",settings:nextSettings});
        config.contact=contact;
        if(profile?.settings)profile.settings.settings=nextSettings;
        toast("문의하기 정보가 저장되었습니다.");
      }catch{toast("문의하기 정보 저장에 실패했습니다.");}
      finally{contactSave.disabled=false;contactSave.textContent=previous;}
    });
    const plan=$(".plan-summary-main strong");if(plan)plan.textContent=(tenant.plan||"basic").toUpperCase();
    const price=$(".plan-summary-price b");if(price)price.textContent=tenant.plan==="premium"?"49,000원":tenant.plan==="premium_coupon"?"10,000원":"29,000원";
    const statusText=({active:"이용 중",trial:"체험 이용 중",unpaid:"결제 대기",past_due:"결제 확인 필요",cancelled:"해지됨"}[tenant.subscriptionStatus]||tenant.subscriptionStatus);
    const statusLabel=$(".plan-summary-price span");if(statusLabel)statusLabel.textContent="구독 상태: "+statusText;
    const statusPill=$(".subscription-summary")?.closest(".card")?.querySelector(".card-heading .status-pill");
    if(statusPill)statusPill.textContent=statusText;
    const planDescription=$(".plan-summary-main span:last-child");
    if(planDescription)planDescription.textContent=tenant.plan==="premium"?"프리미엄 요금제":tenant.plan==="premium_coupon"?"프리미엄 체험 프로그램":"베이직 요금제";
    const planPriceLabel=$(".plan-summary-price small");if(planPriceLabel)planPriceLabel.textContent="안내 이용료";
    const historyHeading=$(".history-heading");
    if(historyHeading){const label=historyHeading.querySelector("span");if(label)label.textContent="결제 연동 전";}
    const historyTable=$(".history-heading")?.nextElementSibling?.querySelector("tbody");
    if(historyTable)historyTable.innerHTML='<tr><td colspan="5" style="text-align:center;color:#667085;padding:22px">현재 결제 내역이 없습니다. 결제 기능 연결 후 실제 내역이 표시됩니다.</td></tr>';
    const paymentNote=$(".history-heading")?.nextElementSibling?.nextElementSibling;
    if(paymentNote)paymentNote.textContent="현재는 결제 수단 등록, 자동 정기결제 및 구독 변경 기능이 비활성화되어 있습니다.";
    $$(".subscription-actions button").forEach(button=>{button.disabled=true;button.textContent=button.textContent+" (결제 연동 후)";});
    const pricing=new Map((data.pricing||[]).map(item=>[item.material,item]));
    const rateFields={ratePLA:"PLA",ratePETG:"PETG",rateABS:"ABS",ratePLACF:"PLA-CF",rateTPU:"TPU"};
    for(const [id,material] of Object.entries(rateFields)){const row=pricing.get(material);const input=$("#"+id);if(input&&row)input.value=row.pricePerGram;}
    const cfgRates=config.pricing||{};
    for(const [id,key] of Object.entries({machineRate:"machineRate",setupFee:"setupFee",supportBaseFee:"supportBaseFee",supportRate:"supportRate",minimumFee:"minimumFee"})){const input=$("#"+id);if(input&&cfgRates[key]!=null)input.value=cfgRates[key];}
    const machine=data.machine;
    if(machine?.profile){const select=$("#machineName");if(select&&[...select.options].some(option=>option.value===machine.profile)){select.value=machine.profile;select.dispatchEvent(new Event("change",{bubbles:true}));}}
    const settingsPanel=$('[data-panel="settings"]');
    if(settingsPanel&&!$("#tenantPasswordChangeCard")){
      const passwordCard=document.createElement("article");
      passwordCard.id="tenantPasswordChangeCard";passwordCard.className="card";
      passwordCard.innerHTML='<div class="card-heading"><div><span class="card-index">SECURITY</span><div><h2>관리자 입장 키 변경</h2><p>이 사업장 관리자 페이지에 입장할 때 사용하는 비밀번호를 변경합니다.</p></div></div></div><form id="tenantPasswordChangeForm" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px"><label class="field"><span>현재 비밀번호</span><input name="currentPassword" type="password" minlength="10" maxlength="128" required autocomplete="current-password"></label><label class="field"><span>새 비밀번호</span><input name="newPassword" type="password" minlength="10" maxlength="128" required autocomplete="new-password"></label><div style="grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap"><small id="tenantPasswordChangeStatus" role="status">10자 이상의 새 비밀번호를 입력해 주세요.</small><button class="primary" type="submit">관리자 입장 키 변경</button></div></form>';
      settingsPanel.append(passwordCard);
      $("#tenantPasswordChangeForm").addEventListener("submit",async event=>{
        event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type="submit"]'),status=$("#tenantPasswordChangeStatus");
        if(!form.reportValidity())return;
        const values=Object.fromEntries(new FormData(form).entries());
        if(values.currentPassword===values.newPassword){status.textContent="현재 비밀번호와 다른 비밀번호를 입력해 주세요.";return;}
        button.disabled=true;button.textContent="변경 중…";status.textContent="새 비밀번호를 안전하게 저장하고 있습니다.";
        try{
          const response=await fetch("/api/tenant-admin-password",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(values),cache:"no-store"});
          const result=await response.json().catch(()=>({}));
          if(!response.ok||!result.ok)throw new Error(result.error||"PASSWORD_CHANGE_FAILED");
          status.textContent="변경이 완료되었습니다. 새 비밀번호로 다시 입장해 주세요.";
          button.disabled=true;
          setTimeout(()=>location.reload(),900);
        }catch(error){
          status.textContent=error.message==="CURRENT_PASSWORD_INVALID"?"현재 비밀번호가 올바르지 않습니다.":error.message==="PASSWORD_LENGTH"?"새 비밀번호는 10자 이상이어야 합니다.":"비밀번호 변경에 실패했습니다. 다시 시도해 주세요.";
          button.disabled=false;button.textContent="관리자 입장 키 변경";
        }
      });
    }
    await loadQuotes();
    const logout=document.createElement("div");logout.className="tenant-admin-session";logout.innerHTML='<span>사업장 관리자</span><button type="button" id="tenantAdminLogout">로그아웃</button>';
    $(".admin-header")?.append(logout);
    $("#tenantAdminLogout")?.addEventListener("click",async()=>{try{await fetch("/api/tenant-admin-session",{method:"DELETE"});}finally{location.reload();}});
    document.addEventListener("click",async event=>{
      const button=event.target.closest("#saveRates,#saveMachine");
      if(!button)return;
      event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();
      const original=button.textContent;button.disabled=true;button.textContent="저장 중…";
      try{
        if(button.id==="saveRates"){
          const items=Object.entries(rateFields).map(([id,material])=>({material,pricePerGram:Number($("#"+id)?.value||0),pricePerMinute:0,minimumOrderAmount:0}));
          const pricingDetails={};
          for(const [id,key] of Object.entries({machineRate:"machineRate",setupFee:"setupFee",supportBaseFee:"supportBaseFee",supportRate:"supportRate",minimumFee:"minimumFee"}))pricingDetails[key]=Number($("#"+id)?.value||0);
          await save({action:"pricing",pricing:items,pricingDetails});toast("기업별 견적 단가를 서버에 저장했습니다.");
        }else{
          const select=$("#machineName"),profile=select?.value||"Bambu Lab P2S 0.4 nozzle";
          await save({action:"machine",profile,displayName:select?.selectedOptions?.[0]?.textContent||profile,settings:{bedX:Number($("#bedSizeX")?.value||256),bedY:Number($("#bedSizeY")?.value||256),bedZ:Number($("#bedSizeZ")?.value||256),nozzle:Number.parseFloat($("#nozzleDiameter")?.value)||0.4}});
          toast("기업별 장비 설정을 서버에 저장했습니다.");
        }
      }catch(error){toast("저장 실패: "+error.message);}finally{button.disabled=false;button.textContent=original;}
    },true);
  };
  async function saveCompany(){
    const tenant=profile?.tenant||{},settings=profile?.settings||{};
    try{
      const payload={companyName:$("#companyName")?.value.trim()||tenant.companyName,englishName:$("#companyEnglish")?.value.trim()||"",theme:document.querySelector('input[name="theme"]:checked')?.value||"light",logoUrl:settings.logo_url||"",settings:settings.settings||{}};
      await save(payload);
      $("#companyPreview").textContent=payload.companyName;$("#englishPreview").textContent=payload.englishName;
      toast("사업장 기본정보를 서버에 저장했습니다.");
    }catch{toast("기본정보 저장에 실패했습니다.");}
  }
  async function loadQuotes(){
    try{
      const data=await request("/api/tenant-quotes?limit=100");
      const rows=Array.isArray(data.quotes)?data.quotes:[];
      const tbody=$('[data-panel="customers"] .customer-table tbody');
      if(!tbody)return;
      tbody.replaceChildren();
      const quoteCard=tbody.closest(".card");
      const quoteHeading=quoteCard?.querySelector(".card-heading p");
      if(quoteHeading)quoteHeading.textContent="고객이 접수한 실제 견적입니다. 상세 내용을 확인하고 주문을 확정할 수 있습니다.";
      const countChip=quoteCard?.querySelector(".card-heading .chip");
      if(countChip)countChip.textContent="실제 접수 "+rows.length+"건";
      const sampleNote=quoteCard?.querySelector(".sample-caption");
      if(sampleNote)sampleNote.textContent="표시된 내역은 해당 사업장 계정에 실제 접수된 견적입니다.";
      if(!rows.length){
        const tr=document.createElement("tr");tr.innerHTML='<td colspan="4" style="padding:24px;text-align:center;color:#7b8492">아직 접수된 견적이 없습니다.</td>';tbody.append(tr);
      }else{
        for(const quote of rows){
          const tr=document.createElement("tr");tr.className="clickable-row";
          const date=new Date(quote.createdAt).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"});
          tr.innerHTML='<td>'+html(date)+'</td><td><b>'+html(quote.customerName||"")+'</b></td><td class="align-right"><b>'+money(quote.total)+'</b></td><td><button type="button" class="mini-secondary" data-tenant-quote="'+html(quote.id)+'">상세</button></td>';
          tbody.append(tr);
        }
      }
      $("#customerSearchCount")?.replaceChildren(document.createTextNode("총 "+rows.length+"건"));
      const liveQuoteCard=tbody.closest(".card");
      const liveQuoteHeading=liveQuoteCard?.querySelector(".card-heading p");
      if(liveQuoteHeading)liveQuoteHeading.textContent="고객이 접수한 실제 견적입니다. 상세 내용을 확인하고 주문을 확정할 수 있습니다.";
      const liveQuoteChip=liveQuoteCard?.querySelector(".card-heading .chip");
      if(liveQuoteChip)liveQuoteChip.textContent="실제 접수 "+rows.length+"건";
      const liveQuoteNote=liveQuoteCard?.querySelector(".sample-caption");
      if(liveQuoteNote)liveQuoteNote.textContent="표시된 내역은 해당 사업장 계정에 실제 접수된 견적입니다.";
      const searchInput=$("#customerSearch");
      if(searchInput&&!searchInput.dataset.tenantSearchBound){
        searchInput.dataset.tenantSearchBound="1";
        searchInput.addEventListener("input",()=>{
          const query=searchInput.value.trim().toLocaleLowerCase("ko-KR");
          let visible=0;
          tbody.querySelectorAll("tr").forEach(row=>{
            const show=!query||row.textContent.toLocaleLowerCase("ko-KR").includes(query);
            row.hidden=!show;if(show)visible++;
          });
          $("#customerSearchCount")?.replaceChildren(document.createTextNode("검색 결과 "+visible+"건"));
        });
      }
      tbody.addEventListener("click",event=>{
        const button=event.target.closest("[data-tenant-quote]");if(!button)return;
        const quote=rows.find(row=>row.id===button.dataset.tenantQuote);if(!quote)return;
        const items=(quote.items||[]).map(item=>'<div style="padding:12px 0;border-bottom:1px solid #e5e7eb"><b>'+html(item.fileName)+'</b><small style="display:block;color:#697586">'+html(item.material)+' · '+html(item.quantity)+'개 · '+html(item.x)+' × '+html(item.y)+' × '+html(item.z)+'mm</small><strong>'+money(item.lineTotal)+'</strong></div>').join("");
        $("#customerModalTitle").textContent=(quote.customerName||"고객")+" 견적 상세";
        const files=(quote.files||[]).map(file=>'<a href="/api/tenant-quote-file?pathname='+encodeURIComponent(file.pathname)+'" style="display:inline-flex;align-items:center;gap:8px;padding:9px 12px;margin:4px 6px 4px 0;border:1px solid #d8dce5;border-radius:8px;color:inherit;text-decoration:none;font-size:13px">↓ '+html(file.fileName||file.pathname.split("/").pop())+'</a>').join("");
        $("#customerDetailContent").innerHTML='<div style="display:grid;gap:8px"><span>접수번호 <b>'+html(quote.quoteNumber)+'</b></span><span>접수일시 <b>'+html(new Date(quote.createdAt).toLocaleString("ko-KR"))+'</b></span><span>이메일 <b>'+html(quote.customerEmail||"-")+'</b></span><span>연락처 <b>'+html(quote.customerPhone||"-")+'</b></span><span>요청사항 <b>'+html(quote.notes||"-")+'</b></span><div>'+items+'</div><section><b>접수 STL 파일</b><div>'+(files||"접수 파일 없음")+'</div><small>미확정 견적 파일은 업로드 후 30분, 주문 확정 파일은 확정 시점부터 7일간 보관됩니다.</small></section><div style="text-align:right;font-size:18px;font-weight:800">합계 '+money(quote.total)+'</div></div>';
        const quoteStatusLabels={draft:"임시 저장",submitted:"견적 접수",reviewing:"검토 중",accepted:"주문 확정",rejected:"접수 거절"};
        const quoteStatusRow=document.createElement("div");quoteStatusRow.style.cssText="padding:10px 0;font-size:13px;color:#667085";
        quoteStatusRow.textContent="접수 상태 · "+(quoteStatusLabels[quote.status]||quote.status||"견적 접수");
        $("#customerDetailContent").append(quoteStatusRow);
        if(quote.status!=="accepted"){
          const confirmButton=document.createElement("button");confirmButton.type="button";confirmButton.className="primary";confirmButton.textContent="주문 확정 · 파일 7일 보관";confirmButton.style.marginTop="12px";
          confirmButton.addEventListener("click",async()=>{
            confirmButton.disabled=true;confirmButton.textContent="확정 처리 중…";
            try{
              const response=await fetch("/api/tenant-quote-status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({quoteId:quote.id,status:"accepted"}),cache:"no-store"});
              const result=await response.json().catch(()=>({}));
              if(!response.ok||!result.ok)throw new Error(result.error||"QUOTE_STATUS_UPDATE_FAILED");
              quote.status="accepted";quoteStatusRow.textContent="접수 상태 · 주문 확정";confirmButton.remove();
              toast("주문이 확정되었습니다. 모델 파일은 확정 시점부터 7일간 보관됩니다.");
            }catch(error){toast("주문 확정 처리에 실패했습니다.");confirmButton.disabled=false;confirmButton.textContent="주문 확정 · 파일 7일 보관";}
          });
          $("#customerDetailContent").append(confirmButton);
        }
        $("#customerModal").hidden=false;
      });
      const docTbody=$('[data-panel="documents"] .customer-table tbody');
      if(docTbody){
        docTbody.replaceChildren();
        for(const quote of rows){
          const tr=document.createElement("tr");
          tr.innerHTML="<td>"+html(new Date(quote.createdAt).toLocaleDateString("ko-KR"))+"</td><td><b>"+html(quote.customerName||"")+"</b></td><td class='align-right'><b>"+money(quote.total)+"</b></td><td><button type='button' class='mini-primary' data-tenant-document='"+html(quote.id)+"'>견적서 생성</button></td>";
          docTbody.append(tr);
        }
        docTbody.addEventListener("click",event=>{
          const button=event.target.closest("[data-tenant-document]");if(!button)return;
          const quote=rows.find(row=>row.id===button.dataset.tenantDocument);if(!quote)return;
          const items=(quote.items||[]).map((item,index)=>"<tr><td>"+(index+1)+"</td><td><b>"+html(item.fileName)+"</b><br><small>"+html(item.x)+" × "+html(item.y)+" × "+html(item.z)+" mm</small></td><td>"+html(item.quantity)+"</td><td>"+money(item.unitPrice)+"</td><td>"+money(item.lineTotal)+"</td><td>"+html(item.material)+" · "+html(item.color)+"<br>"+html(item.infillPercent)+"% · "+html(item.layerHeight)+"mm</td></tr>").join("");
          $("#paperCustomer").textContent=quote.customerName||"고객";
          $("#paperSubtotal").textContent=money(quote.subtotal);
          $("#paperTax").textContent=money(Math.max(0,Number(quote.total)-Number(quote.subtotal)));
          $("#paperGrandTotal").textContent=money(quote.total);
          $("#paperRows").innerHTML=items;
          $("#documentDate").value=new Date(quote.createdAt).toLocaleDateString("en-CA",{timeZone:"Asia/Seoul"});
          $("#paperDate").textContent=new Date(quote.createdAt).toLocaleDateString("ko-KR");
          $("#paperDateLabel").textContent=new Date(quote.createdAt).toLocaleDateString("ko-KR");
          $("#documentTitle").textContent="견 적 서";
          $("#quotePreviewModal").hidden=false;
          window.dispatchEvent(new Event("resize"));
        });
      }
    }catch(error){toast("견적 목록을 불러오지 못했습니다.");}
  }
  $("#tenantAdminResetToggle").addEventListener("click",()=>{
    $("#tenantAdminResetSection").hidden=!$("#tenantAdminResetSection").hidden;
  });
  $("#tenantAdminResetRequest").addEventListener("submit",async event=>{
    event.preventDefault();
    const form=event.currentTarget,button=form.querySelector("button"),status=$("#tenantAdminResetStatus");
    if(!form.reportValidity())return;
    button.disabled=true;button.textContent="발송 중…";status.textContent="등록된 이메일 확인 후 인증번호를 발송합니다.";
    try{
      const email=new FormData(form).get("email");
      await request("/api/tenant-admin-reset",{method:"POST",body:JSON.stringify({action:"request",accountName:tenantSlug,email})});
      status.textContent="인증번호 발송 요청을 처리했습니다. 메일을 확인해 주세요.";
    }catch(error){
      status.textContent=error.message==="MAIL_PROVIDER_NOT_CONFIGURED"?"이메일 발송 서비스가 아직 설정되지 않았습니다. 고객지원에 문의해 주세요.":error.message==="RESET_RATE_LIMIT"?"요청 횟수를 초과했습니다. 한 시간 후 다시 시도해 주세요.":"인증번호 발송에 실패했습니다. 이메일을 확인해 주세요.";
    }finally{button.disabled=false;button.textContent="인증번호 발송";}
  });
  $("#tenantAdminResetConfirm").addEventListener("submit",async event=>{
    event.preventDefault();
    const form=event.currentTarget,button=form.querySelector("button"),status=$("#tenantAdminResetStatus");
    if(!form.reportValidity())return;
    button.disabled=true;button.textContent="변경 중…";status.textContent="인증번호를 확인하고 있습니다.";
    try{
      const code=new FormData(form).get("code");
      const newPassword=new FormData(form).get("newPassword");
      const email=$("#tenantAdminResetRequest [name=email]").value.trim();
      await request("/api/tenant-admin-reset",{method:"POST",body:JSON.stringify({action:"confirm",accountName:tenantSlug,email,code,newPassword})});
      status.textContent="비밀번호가 변경되었습니다. 새 비밀번호로 로그인해 주세요.";
      $("#tenantAdminLoginForm [name=password]").value="";
    }catch(error){
      status.textContent=error.message==="RESET_CODE_INVALID"?"인증번호가 올바르지 않거나 만료되었습니다.":error.message==="PASSWORD_LENGTH"?"새 비밀번호는 10자 이상이어야 합니다.":"비밀번호 변경에 실패했습니다.";
    }finally{button.disabled=false;button.textContent="새 비밀번호로 변경";}
  });
  $("#tenantAdminLoginForm").addEventListener("submit",async event=>{
    event.preventDefault();const form=event.currentTarget,button=form.querySelector("button");
    button.disabled=true;button.textContent="확인 중…";gateError.textContent="";
    try{
      await request("/api/tenant-admin-session",{method:"POST",body:JSON.stringify({accountName:tenantSlug,password:new FormData(form).get("password")})});
      const data=await context();
      if(data.ok){await showProfile(data);return;}
      throw new Error(data.error||"ADMIN_SESSION_EXPIRED");
    }catch(error){
      gateError.textContent=error.message==="TOO_MANY_ATTEMPTS"?"로그인 시도 횟수를 초과했습니다. 15분 후 다시 시도해 주세요.":error.message==="INVALID_CREDENTIALS"?"계정명 또는 비밀번호가 올바르지 않습니다.":error.message==="TEMPORARY_PASSWORD_EXPIRED"?"임시 비밀번호 유효기간이 지났습니다. 고객지원에 문의해 주세요.":"로그인할 수 없습니다. 입력 내용을 확인해 주세요.";
      button.disabled=false;button.textContent="관리자 입장";
    }
  });
  // Existing session can be resumed without requiring another password entry.
  context().then(data=>{if(data.ok)showProfile(data);}).catch(()=>{});
}
