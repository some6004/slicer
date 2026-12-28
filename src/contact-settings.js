export function renderContactSettings(contactSettings) {
  const contactList=document.querySelector("#contactModal .contact-details");
  const contactNote=document.querySelector("#contactModal .contact-placeholder-note");
  if(contactList){
   const rows=Array.isArray(contactSettings)?contactSettings:[];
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
}
