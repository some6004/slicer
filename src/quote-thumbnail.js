export function isModelThumbnail(src){return typeof src==="string"&&/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(src);}
function canvas(){const c=document.createElement("canvas");c.width=144;c.height=104;return c;}
function encode(c){for(const quality of [.75,.5,.3]){const src=c.toDataURL("image/jpeg",quality);if(src.length<=24000&&isModelThumbnail(src))return src;}return null;}
export async function smallModelThumbnail(src){
 if(!isModelThumbnail(src))return null;
 try{const image=new Image();image.src=src;await image.decode();const c=canvas(),ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);const scale=Math.min(c.width/image.width,c.height/image.height);const w=image.width*scale,h=image.height*scale;ctx.drawImage(image,(c.width-w)/2,(c.height-h)/2,w,h);return encode(c);}catch{return null;}
}
export async function legacyModelThumbnail(quote,item){
 const files=Array.isArray(quote.files)?quote.files:[];if(!files.length)return null;
 const name=String(item.fileName||item.file_name||"").replace(/[^a-zA-Z0-9._-]/g,"_").replace(/\.stl$/i,"")+".stl";
 const matches=files.map((f,i)=>({f,i})).filter(({f})=>String(f.pathname||"").toLowerCase().endsWith("-"+name.toLowerCase()));
 const index=matches.length===1?matches[0].i:(files.length===1&&(quote.items||[]).length===1?0:-1);
 if(index<0)return null;
 const params=new URLSearchParams({action:"download-file",quoteId:quote.id,index:String(index)});
 const response=await fetch("/api/tenant-admin?"+params,{credentials:"same-origin",signal:AbortSignal.timeout(10000)});
 if(!response.ok||Number(response.headers.get("content-length"))>15000000)return null;
 const buffer=await response.arrayBuffer();if(buffer.byteLength>15000000)return null;
 const {STLLoader}=await import("three/addons/loaders/STLLoader.js");
 const geometry=new STLLoader().parse(buffer);
 try{
 const p=geometry.getAttribute("position");if(!p||!p.count)return null;
 const project=(x,y,z)=>[(x-y)*.707,(x+y)*.35-z*.87,(x+y)*.61+z*.5];
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(let i=0;i<p.count;i++){const [x,y]=project(p.getX(i),p.getY(i),p.getZ(i));minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
 const c=canvas(),ctx=c.getContext("2d"),scale=Math.min((c.width-12)/Math.max(maxX-minX,1e-6),(c.height-12)/Math.max(maxY-minY,1e-6));
 if(!Number.isFinite(scale))return null;const tx=(c.width-(maxX-minX)*scale)/2,ty=(c.height-(maxY-minY)*scale)/2;
 const triangles=[],step=Math.max(1,Math.ceil(p.count/3/6000))*3;
 for(let i=0;i+2<p.count;i+=step){const pts=[0,1,2].map(j=>project(p.getX(i+j),p.getY(i+j),p.getZ(i+j)));triangles.push({pts,d:pts.reduce((s,a)=>s+a[2],0)/3});}
 triangles.sort((a,b)=>a.d-b.d);ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);
 for(const {pts} of triangles){ctx.beginPath();pts.forEach(([x,y],i)=>{const a=tx+(x-minX)*scale,b=ty+(y-minY)*scale;i?ctx.lineTo(a,b):ctx.moveTo(a,b);});ctx.closePath();ctx.fillStyle="#a6bec0";ctx.fill();ctx.strokeStyle="#708f92";ctx.lineWidth=.3;ctx.stroke();}
 return encode(c);
 }finally{geometry.dispose();}
}

export async function rasterizePaperThumbnails(paper){
 await Promise.all([...paper.querySelectorAll(".paper-model-thumb svg")].map(async svg=>{
  const copy=svg.cloneNode(true);copy.setAttribute("xmlns","http://www.w3.org/2000/svg");copy.setAttribute("width","144");copy.setAttribute("height","108");
  const image=new Image();image.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(new XMLSerializer().serializeToString(copy));await image.decode();
  const c=canvas();c.getContext("2d").drawImage(image,0,0,c.width,c.height);
  const replacement=new Image();replacement.src=c.toDataURL("image/png");replacement.alt="모델 미리보기";await replacement.decode();svg.replaceWith(replacement);
 }));
 await Promise.all([...paper.querySelectorAll(".paper-model-thumb img")].map(img=>img.decode()));
}

export function createThumbnailPainter(source){
 const images=[...source.querySelectorAll(".paper-model-thumb")].map(el=>el.querySelector("img"));
 let positions=[];
 return {
  capture(container){
   const base=container.getBoundingClientRect();
   positions=[...container.querySelectorAll(".paper-model-thumb")].map(el=>{const r=el.getBoundingClientRect();return {x:r.left-base.left,y:r.top-base.top,w:r.width,h:r.height};});
  },
  paint(canvas){
   const ctx=canvas.getContext("2d"),sx=canvas.width/743,sy=canvas.height/1050;
   images.forEach((img,i)=>{
    const r=positions[i];if(!img?.naturalWidth||!r?.w||!r?.h)return;
    const w=r.w*sx,h=r.h*sy,x=r.x*sx,y=r.y*sy;
    const scale=Math.min(w/img.naturalWidth,h/img.naturalHeight);
    ctx.save();ctx.fillStyle="#ebf1f2";ctx.fillRect(x,y,w,h);ctx.drawImage(img,x+(w-img.naturalWidth*scale)/2,y+(h-img.naturalHeight*scale)/2,img.naturalWidth*scale,img.naturalHeight*scale);ctx.restore();
   });
  }
 };
}
