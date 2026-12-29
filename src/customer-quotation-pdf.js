import {smallModelThumbnail,rasterizePaperThumbnails} from "./quote-thumbnail.js";

// Use the same opaque JPEG data as submitted customer orders. Embed each JPEG
// directly in the generated PDF, so html2canvas cannot omit the model image.
const WIDTH=743,HEIGHT=1050;
export async function saveCustomerQuotationPdf(paper,filename){
 const host=document.createElement("div");
 host.style.cssText="position:fixed;left:0;top:0;width:743px;height:1050px;overflow:hidden;z-index:-1000;background:#fff;pointer-events:none";
 const clone=paper.cloneNode(true);
 clone.id="quotationPdfExport";clone.classList.remove("quote-paper-export");clone.removeAttribute("aria-hidden");
 clone.style.cssText="display:block!important;position:relative!important;left:0!important;top:0!important;width:743px!important;height:1050px!important;min-height:1050px!important;max-width:none!important;min-width:0!important;box-sizing:border-box!important;transform:none!important;overflow:hidden!important;margin:0!important;padding:50px 46px!important;background:#fff!important;color:#202a35!important;box-shadow:none!important;flex:none!important";
 host.append(clone);document.body.append(host);
 try{
  await rasterizePaperThumbnails(clone);
  await Promise.all([...clone.querySelectorAll(".paper-company-logo img")].map(img=>img.decode().catch(()=>{})));
  const slots=[...clone.querySelectorAll(".paper-model-thumb")];
  const images=await Promise.all(slots.map(async slot=>{
   const img=slot.querySelector("img");
   if(!img) return null;
   const jpeg=await smallModelThumbnail(img.getAttribute("src"));
   if(!jpeg)throw new Error("모델 썸네일을 PDF용 이미지로 변환하지 못했습니다.");
   img.src=jpeg;img.style.cssText="display:block!important;width:100%!important;height:100%!important;max-width:100%!important;object-fit:contain!important;margin:0!important";
   await img.decode();
   // The PDF overlay is the only printed thumbnail; reserve the slot without a duplicate raster.
   img.style.visibility="hidden";slot.style.background="transparent";
   return {jpeg,width:img.naturalWidth,height:img.naturalHeight};
  }));
  let positions=[];
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  await window.html2pdf().set({margin:0,filename,image:{type:"jpeg",quality:.98},html2canvas:{scale:2,width:WIDTH,height:HEIGHT,windowWidth:WIDTH,windowHeight:HEIGHT,scrollX:0,scrollY:0,useCORS:true,backgroundColor:"#ffffff",logging:false},jsPDF:{unit:"mm",format:"a4",orientation:"portrait",compress:true},pagebreak:{mode:[]}})
   .from(clone).toContainer().get("container",container=>{
    Object.assign(container.style,{width:WIDTH+"px",height:HEIGHT+"px",left:"0",right:"auto",top:"0",margin:"0",padding:"0",boxSizing:"border-box",background:"#fff"});
    const base=container.getBoundingClientRect();
    positions=[...container.querySelectorAll(".paper-model-thumb")].map(slot=>{const r=slot.getBoundingClientRect();return {x:r.left-base.left,y:r.top-base.top,w:r.width,h:r.height};});
   }).toCanvas().toPdf().get("pdf",pdf=>{
    const sx=pdf.internal.pageSize.getWidth()/WIDTH,sy=pdf.internal.pageSize.getHeight()/HEIGHT;
    images.forEach((image,index)=>{
     if(!image)return;
     const r=positions[index];
     if(!r||r.w<=0||r.h<=0||!Number.isFinite(r.x)||!Number.isFinite(r.y))throw new Error("견적서 썸네일 위치를 확인하지 못했습니다.");
     if(r.y<0||r.y+r.h>HEIGHT)return; // Existing A4 layout clips overflow.
     const width=r.w*sx,height=r.h*sy,x=r.x*sx,y=r.y*sy;
     const scale=Math.min(width/image.width,height/image.height);
     pdf.addImage(image.jpeg,"JPEG",x+(width-image.width*scale)/2,y+(height-image.height*scale)/2,image.width*scale,image.height*scale);
    });
   }).save();
 }finally{host.remove();}
}
