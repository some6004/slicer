const reserved=new Set(["admin","operator","experience","subscribe","community","api","assets","src","public","_next"]);
const slug=location.pathname.split("/").filter(Boolean)[0]||"";
if(/^[a-z0-9]{5,24}$/.test(slug)&&!reserved.has(slug)&&location.pathname!="/experience/"){
  window.__DANCHU_TENANT_SLUG__=slug;
  const tenantStoragePrefix="danchu.tenant."+slug+".";
  const originalGet=Storage.prototype.getItem,originalSet=Storage.prototype.setItem,originalRemove=Storage.prototype.removeItem;
  Storage.prototype.getItem=function(key){return originalGet.call(this,this===window.localStorage?tenantStoragePrefix+key:key);};
  Storage.prototype.setItem=function(key,value){return originalSet.call(this,this===window.localStorage?tenantStoragePrefix+key:key,value);};
  Storage.prototype.removeItem=function(key){return originalRemove.call(this,this===window.localStorage?tenantStoragePrefix+key:key);};
  const block=(message)=>{
    const overlay=document.createElement("div");
    overlay.style.cssText="position:fixed;inset:0;z-index:999999;background:#f7f8fa;color:#20242d;display:grid;place-items:center;padding:24px;font:16px/1.6 'Noto Sans KR',sans-serif";
    overlay.innerHTML='<section style="width:min(480px,100%);padding:36px;border:1px solid #e1e4ea;border-radius:20px;background:white;text-align:center;box-shadow:0 18px 60px #18243a12"><div style="font-size:13px;letter-spacing:.16em;color:#777;font-weight:700">DANCHU LAB</div><h1 style="font-size:24px;margin:16px 0 10px">서비스 이용 안내</h1><p style="color:#626b79;margin:0"></p><a href="https://danchu.me" style="display:inline-block;margin-top:24px;color:#6450c8">단추연구소 홈으로</a></section>';
    overlay.querySelector("p").textContent=message;document.body.append(overlay);
  };
  const start=async()=>{
    try{
      const response=await fetch("/api/tenant-public?slug="+encodeURIComponent(slug),{cache:"no-store"});
      const data=await response.json().catch(()=>({}));
      if(!response.ok||!data.ok){block("이 사업장의 페이지가 아직 개설되지 않았거나 구독이 활성화되지 않았습니다. 사업주에게 문의해 주세요.");return;}
      const tenant=data.tenant||{}, settings=data.settings||{}, config=settings.settings||{};
      window.__DANCHU_TENANT_PROFILE__=data;
      const premium=["premium","premium_coupon"].includes(String(tenant.plan||"").toLowerCase());
      const basicExtensions=["stl","step","stp"];
      const premiumExtensions=["stl","step","stp","3mf","3dm","obj","ply","amf","glb","gltf","iges","igs","svg","zip"];
      window.__DANCHU_ALLOWED_EXTENSIONS__=premium?premiumExtensions:basicExtensions;
      const importHint=document.querySelector(".file-import-warning");
      if(importHint)importHint.textContent=premium
        ?"지원 파일: STL · STEP · STP · 3MF · 3DM · OBJ · PLY · AMF · GLB · GLTF · IGES · IGS · SVG · ZIP. 변환 시 3D 형상만 사용합니다."
        :"BASIC 요금제 지원 파일: STL · STEP · STP. 다른 형식은 PREMIUM 요금제에서 이용할 수 있습니다.";
      const introHintForPlan=document.querySelector(".intro-hint");
      if(introHintForPlan)introHintForPlan.textContent=(premium?"PREMIUM 지원 파일: STL · STEP · STP · 3MF · 3DM · OBJ · PLY · AMF · GLB · GLTF · IGES · IGS · SVG · ZIP.":"BASIC 지원 파일: STL · STEP · STP.")+" 견적은 사업장별 장비·단가 설정으로 계산됩니다.";
      const rates=Object.fromEntries(["PLA","PLA-CF","PETG","ABS","TPU"].map(material=>[material,Number((data.pricing||[]).find(x=>x.material===material)?.pricePerGram??0)]));
      rates.machineRate=Number(config.pricing?.machineRate??3000);
      rates.setupFee=Number(config.pricing?.setupFee??1000);
      rates.supportBaseFee=Number(config.pricing?.supportBaseFee??500);
      rates.supportRate=Number(config.pricing?.supportRate??20);
      rates.minimumFee=Number(config.pricing?.minimumFee??3000);
      localStorage.setItem("slicer.quote.rates.v1",JSON.stringify({
        ratePLA:String(rates.PLA),ratePLACF:String(rates["PLA-CF"]),ratePETG:String(rates.PETG),rateABS:String(rates.ABS),rateTPU:String(rates.TPU),
        machineRate:String(rates.machineRate),setupFee:String(rates.setupFee),supportBaseFee:String(rates.supportBaseFee),
        supportRate:String(rates.supportRate),minimumFee:String(rates.minimumFee)
      }));
      const rateInputs={ratePLA:rates.PLA,ratePLACF:rates["PLA-CF"],ratePETG:rates.PETG,rateABS:rates.ABS,rateTPU:rates.TPU,machineRate:rates.machineRate,setupFee:rates.setupFee,supportBaseFee:rates.supportBaseFee,supportRate:rates.supportRate,minimumFee:rates.minimumFee};
      for(const [id,value] of Object.entries(rateInputs)){const input=document.getElementById(id);if(input)input.value=String(value);}
      const machine=data.machine||{};
      if(machine.profile)localStorage.setItem("slicer.quote.machine.v1",JSON.stringify({machineName:machine.profile}));
      if(machine.profile){const select=document.querySelector("#machineName");if(select&&[...select.options].some(option=>option.value===machine.profile)){const brand=document.querySelector("#machineBrand");const catalogBrand=[...select.options].find(option=>option.value===machine.profile)?.dataset?.brand;if(brand&&catalogBrand)brand.value=catalogBrand;select.value=machine.profile;select.dispatchEvent(new Event("change",{bubbles:true}));}}
      localStorage.setItem("slicer.quote.theme.v1",settings.theme==="dark"?"dark":"light");
      localStorage.setItem("slicer.quote.theme.locked.v1","true");
      const header=document.querySelector("header.top .brand");
      if(header){
        const name=header.querySelector(".brand-name");if(name)name.textContent=tenant.companyName||"3D 프린팅";
        const english=header.querySelector(".brand-copy small");if(english)english.textContent=settings.englishName||"";
        const mark=header.querySelector(".mark");
        if(mark&&settings.logoUrl){const img=document.createElement("img");img.src=settings.logoUrl;img.alt="";img.style.cssText="width:38px;height:38px;object-fit:contain";mark.replaceWith(img);}
      }
      const contact=document.querySelector("#contactSupport");
      if(contact)contact.textContent=(tenant.companyName||"사업장")+"에게 문의하기";
      const contactModal=document.querySelector("#contactModal");
      if(contactModal){
        const contactConfig=config.contact||{};
        const methodDefs=[
          {key:"phone",icon:"☎",label:"전화 문의",type:"phone"},
          {key:"email",icon:"✉",label:"이메일 문의",type:"email"},
          {key:"kakao",icon:"↗",label:"카카오톡 문의",type:"url"},
          {key:"chat",icon:"▤",label:"채팅 상담",type:"url"},
          {key:"other",icon:"↗",label:"기타 문의",type:"url"}
        ];
        const title=contactModal.querySelector("#contactModalTitle");
        if(title)title.textContent=(tenant.companyName||"사업장")+"에게 문의하기";
        const intro=contactModal.querySelector(".contact-intro");
        if(intro)intro.textContent="사업장에 직접 문의하실 수 있는 연락 수단입니다.";
        const list=contactModal.querySelector(".contact-details");
        const note=contactModal.querySelector(".contact-placeholder-note");
        if(list){
          list.replaceChildren();
          for(const def of methodDefs){
            const entry=contactConfig[def.key];
            if(!entry?.enabled)continue;
            const values=Array.isArray(entry.values)?entry.values.map(x=>String(x||"").trim()):[];
            const primary=values[0]||"";
            const secondary=values[1]||"";
            if(!primary)continue;
            const card=document.createElement("div");card.className="contact-detail";
            const icon=document.createElement("span");icon.className="contact-icon";icon.textContent=def.icon;
            const body=document.createElement("div");body.append(document.createElement("small"));
            body.querySelector("small").textContent=def.label;
            let link;
            if(def.type==="phone"){
              link=document.createElement("a");link.href="tel:"+primary.replace(/[^+0-9]/g,"");link.textContent=primary;
              if(secondary){const hours=document.createElement("span");hours.textContent=secondary;body.append(hours);}
            }else if(def.type==="email"){
              link=document.createElement("a");link.href="mailto:"+primary;link.textContent=primary;
            }else{
              link=document.createElement("a");
              try{const u=new URL(secondary||primary,location.origin);if(!["http:","https:"].includes(u.protocol))throw new Error("unsafe");link.href=u.href;}
              catch{continue;}
              link.target="_blank";link.rel="noopener noreferrer";link.textContent=primary;
            }
            body.append(link);card.append(icon,body);list.append(card);
          }
          const hasContacts=list.childElementCount>0;
          if(note){note.hidden=hasContacts;note.textContent=hasContacts?"":"아직 공개된 문의 연락처가 등록되지 않았습니다. 사업주가 관리자 페이지에서 연락 수단을 설정하면 여기에 표시됩니다.";}
          if(intro&&!hasContacts)intro.textContent="현재 공개된 문의 연락처가 없습니다.";
        }
      }
      const adminLink=document.querySelector(".trial-admin-link");if(adminLink){adminLink.href="/"+slug+"/admin/";adminLink.textContent="관리자페이지";}
      const pageHeading=document.querySelector(".intro h1");if(pageHeading)pageHeading.textContent="3D 프린팅 자동견적";
      const introHint=document.querySelector(".intro-hint");if(introHint)introHint.textContent="모델 파일과 출력 조건을 선택하면 해당 사업장의 견적 기준으로 계산합니다.";
      document.title=(tenant.companyName||"3D 프린팅")+" | 자동견적";
      document.documentElement.dataset.theme=settings.theme==="dark"?"dark":"light";
      // Render only contact channels explicitly enabled by this tenant.
      const contactConfig=config.contact||{};
      const contactModal=document.querySelector("#contactModal");
      if(contactModal){
        const heading=contactModal.querySelector("#contactModalTitle");
        if(heading)heading.textContent=(tenant.companyName||"사업장")+"에게 문의하기";
        const details=contactModal.querySelector(".contact-details");
        const placeholder=contactModal.querySelector(".contact-placeholder-note");
        if(details){
          details.replaceChildren();
          const addContact=(icon,label,value,href=null,subtext="")=>{
            if(!value)return;
            const item=document.createElement("div");item.className="contact-detail";
            const symbol=document.createElement("span");symbol.className="contact-icon";symbol.textContent=icon;
            const body=document.createElement("div");
            const small=document.createElement("small");small.textContent=label;body.append(small);
            const strong=href?document.createElement("a"):document.createElement("strong");
            strong.textContent=value;
            if(href){strong.href=href;strong.rel="noopener noreferrer";if(/^https?:/i.test(href))strong.target="_blank";}
            body.append(strong);
            if(subtext){const note=document.createElement("span");note.textContent=subtext;body.append(note);}
            item.append(symbol,body);details.append(item);
          };
          const phone=contactConfig.phone||{};
          const email=contactConfig.email||{};
          const kakao=contactConfig.kakao||{};
          const chat=contactConfig.chat||{};
          const other=contactConfig.other||{};
          if(phone.enabled&&phone.values?.[0]){
            const number=String(phone.values[0]).trim();
            addContact("☎","고객센터 전화번호",number,"tel:"+number.replace(/[^0-9+]/g,""),phone.values?.[1]||"");
          }
          if(email.enabled&&email.values?.[0]){
            const address=String(email.values[0]).trim();
            if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))addContact("✉","이메일 문의",address,"mailto:"+address);
          }
          if(kakao.enabled&&kakao.values?.[0])addContact("K","카카오톡 아이디",String(kakao.values[0]).trim());
          for(const [enabled,values,icon,label] of [[chat.enabled,chat.values,"↗","외부 채팅 상담"],[other.enabled,other.values,"↗","기타 문의"]]){
            if(!enabled||!values?.[0]||!values?.[1])continue;
            try{const url=new URL(String(values[1]).trim());if(["http:","https:"].includes(url.protocol))addContact(icon,label,String(values[0]).trim(),url.href);}catch{}
          }
          if(placeholder){
            if(details.childElementCount){placeholder.hidden=true;}
            else{placeholder.hidden=false;placeholder.textContent="아직 등록된 문의 수단이 없습니다. 사업주에게 문의해 주세요.";}
          }
        }
      }
      const paymentTitle=document.querySelector("#orderPaymentTitle");
      const paymentText=document.querySelector(".order-payment-note p");
      if(paymentTitle)paymentTitle.textContent="결제 및 제작 안내";
      if(paymentText)paymentText.textContent="견적 접수 후 사업주가 금액과 결제 방법, 제작 일정을 별도로 안내합니다. 현재 이 페이지에서 결제는 진행되지 않습니다.";
      if(!window.__danchuGetQuoteSnapshot)return;
      const style=document.createElement("style");style.textContent=".tenant-order-form{display:grid;gap:12px;text-align:left}.tenant-order-form label{display:grid;gap:6px;font-size:13px;font-weight:600}.tenant-order-form input,.tenant-order-form textarea{width:100%;box-sizing:border-box;padding:12px;border:1px solid #d9dce3;border-radius:9px;font:inherit}.tenant-order-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}.tenant-order-actions button{padding:11px 16px;border:0;border-radius:9px;font-weight:700;cursor:pointer}.tenant-order-submit{background:#6450c8;color:#fff}.tenant-order-status{font-size:13px;color:#596273;min-height:20px}";
      document.head.append(style);
      const modal=document.createElement("div");modal.id="tenantOrderDialog";modal.hidden=true;modal.style.cssText="position:fixed;inset:0;z-index:99998;background:#12182680;display:none;place-items:center;padding:20px";
      modal.innerHTML='<section style="width:min(520px,100%);max-height:90vh;overflow:auto;padding:24px;border-radius:18px;background:var(--panel,#fff);color:var(--text,#222);box-shadow:0 20px 80px #0003"><button type="button" id="tenantOrderClose" aria-label="닫기" style="float:right;border:0;background:none;font-size:26px;cursor:pointer">×</button><h2 style="margin:0 0 8px">견적 주문 접수</h2><p id="tenantOrderSummary" style="font-size:13px;color:#687080"></p><form class="tenant-order-form" id="tenantOrderForm"><label>고객명<input name="customerName" required maxlength="100" autocomplete="name"></label><label>이메일<input name="customerEmail" type="email" maxlength="254" autocomplete="email"></label><label>연락처<input name="customerPhone" type="tel" maxlength="30" autocomplete="tel"></label><label>요청사항<textarea name="notes" rows="3" maxlength="2000"></textarea></label><div id="tenantOrderStatus" class="tenant-order-status" role="status"></div><div class="tenant-order-actions"><button type="button" id="tenantOrderCancel">취소</button><button type="submit" class="tenant-order-submit">견적 접수</button></div></form></section>';
      document.body.append(modal);
      const close=()=>{modal.hidden=true;modal.style.display="none";};modal.querySelector("#tenantOrderClose").addEventListener("click",close);modal.querySelector("#tenantOrderCancel").addEventListener("click",close);
      document.addEventListener("click",event=>{
        if(event.target.closest("#sendTrialQuote")){
          event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();
          const snapshot=window.__danchuGetQuoteSnapshot();
          if(!snapshot?.items?.length){alert("견적이 완료된 모델이 없습니다.");return;}
          modal.querySelector("#tenantOrderSummary").textContent=snapshot.items.length+"개 모델 · 예상 합계 "+new Intl.NumberFormat("ko-KR").format(snapshot.total)+"원";
          modal.hidden=false;modal.style.display="grid";modal.querySelector('[name="customerName"]').focus();
        }
      },true);
      modal.querySelector("#tenantOrderForm").addEventListener("submit",async event=>{
        event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type="submit"]'),status=modal.querySelector("#tenantOrderStatus");
        const snapshot=window.__danchuGetQuoteSnapshot();const values=Object.fromEntries(new FormData(form).entries());
        if(!values.customerName.trim())return;
        button.disabled=true;button.textContent="파일 업로드 중…";status.textContent="견적 모델 파일을 사업장 전용 보관함에 업로드하고 있습니다.";
        try{
          const tenant=window.__DANCHU_TENANT_PROFILE__?.tenant;
          if(typeof window.__danchuUploadQuoteModels!=="function")throw new Error("QUOTE_FILE_UPLOAD_UNAVAILABLE");
          const onProgress=event=>{
            status.textContent="모델 파일 업로드 중 · "+event.detail.index+"/"+event.detail.total+"개 · "+event.detail.percentage+"%";
          };
          window.addEventListener("danchu-quote-file-progress",onProgress);
          let files;
          try{files=await window.__danchuUploadQuoteModels(tenant);}finally{window.removeEventListener("danchu-quote-file-progress",onProgress);}
          snapshot.items=snapshot.items.map((item,index)=>({...item,fileSizeBytes:files[index]?.fileSizeBytes||0}));
          button.textContent="견적 접수 중…";status.textContent="기업 전용 파일과 견적 금액을 저장하고 있습니다.";
          const response=await fetch("/api/tenant-quotes",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({slug,quote:{...values,...snapshot,files}})});
          const result=await response.json().catch(()=>({}));
          if(!response.ok||!result.ok)throw new Error(result.error||"QUOTE_SUBMIT_FAILED");
          form.innerHTML='<h3 style="margin:8px 0">견적 접수가 완료되었습니다.</h3><p>접수번호 '+String(result.quoteNumber||"")+'<br>사업주가 견적 내용을 확인할 수 있습니다.</p><div class="tenant-order-actions"><button type="button" id="tenantOrderDone" class="tenant-order-submit">확인</button></div>';
          form.querySelector("#tenantOrderDone").addEventListener("click",close);
        }catch(error){status.textContent=error.message==="TENANT_NOT_AVAILABLE"?"현재 이 사업장의 서비스가 일시 중지되어 있습니다.":error.message==="QUOTE_FILE_UPLOAD_UNAVAILABLE"?"파일 업로드 기능을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.":error.message==="QUOTE_RATE_LIMIT"?"견적 접수 요청이 많습니다. 잠시 후 다시 시도해 주세요.":"접수에 실패했습니다. 잠시 후 다시 시도해 주세요.";button.disabled=false;button.textContent="견적 접수";}
      });
    }catch(error){block("사업장 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");}
  };
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
}
