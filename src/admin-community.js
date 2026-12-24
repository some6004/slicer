const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const SUPABASE_URL = "https://wcoyotoqymjimwqioawt.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indjb3lvdG9xeW1qaW13cWlvYXd0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc1MzUxMDcsImV4cCI6MjExMzExMTEwN30.iJfvDmSMX16zovDHDWbyI9AzvaoAB3VhN6T47llF1uA";
const state = { password:"", board:"inquiry", rows:[], post:null, editing:null };
const boardLabels = {
  inquiry:{title:"관리자 게시판",description:"관리자 공지와 업무 공유를 위한 내부 게시판입니다."},
  community:{title:"업계 커뮤니티",description:"3D 프린팅 업계 소식과 실무 경험을 관리자들끼리 나누는 공간입니다."}
};
async function rpc(name,args){
  const response=await fetch(SUPABASE_URL+"/rest/v1/rpc/"+name,{
    method:"POST",
    headers:{apikey:SUPABASE_KEY,Authorization:"Bearer "+SUPABASE_KEY,"Content-Type":"application/json",Accept:"application/json"},
    body:JSON.stringify(args)
  });
  const raw=await response.text();let data=null;
  try{data=raw?JSON.parse(raw):null;}catch{data=raw;}
  if(!response.ok)throw new Error(data?.message||data?.details||"요청을 처리하지 못했습니다.");
  return data;
}
function message(el,text){el.textContent=text||"";}
function setBoard(name){
  state.board=name;state.post=null;state.editing=null;
  $$("[data-internal-board]").forEach(b=>b.classList.toggle("active",b.dataset.internalBoard===name));
  $("#internalBoardHeading").textContent=boardLabels[name].title;
  $("#internalBoardDescription").textContent=boardLabels[name].description;
  $("#internalBoardReader").hidden=true;
  $("#internalBoardList").hidden=false;
  $("#internalBoardEditor")?.remove();
  loadPosts();
}
async function loadPosts(){
  const list=$("#internalBoardList");list.replaceChildren();
  const loading=document.createElement("p");loading.className="admin-board-empty";loading.textContent="게시글을 불러오는 중입니다.";list.append(loading);
  try{
    const rows=await rpc("board_list",{p_board:state.board,p_admin_password:state.password});
    state.rows=Array.isArray(rows)?rows:[];
    list.replaceChildren();
    if(!state.rows.length){const empty=document.createElement("p");empty.className="admin-board-empty";empty.textContent="아직 게시글이 없습니다. 첫 글을 작성해 보세요.";list.append(empty);return;}
    state.rows.forEach(row=>{
      const button=document.createElement("button");button.type="button";button.className="admin-board-row";
      const left=document.createElement("span");const title=document.createElement("b");title.textContent=row.title;
      const meta=document.createElement("small");meta.textContent=(row.nickname||"관리자")+" · "+new Intl.DateTimeFormat("ko-KR",{dateStyle:"medium"}).format(new Date(row.created_at));
      left.append(title,meta);const arrow=document.createElement("span");arrow.textContent="›";arrow.setAttribute("aria-hidden","true");
      button.append(left,arrow);button.addEventListener("click",()=>readPost(row));list.append(button);
    });
  }catch(error){list.replaceChildren();const err=document.createElement("p");err.className="admin-board-empty";err.textContent=error.message;list.append(err);}
}
async function readPost(row){
  try{
    const result=await rpc("board_read",{p_id:row.id,p_password:null,p_admin_password:state.password});
    const post=Array.isArray(result)?result[0]:null;if(!post)throw new Error("게시글을 찾을 수 없습니다.");
    state.post=post;$("#internalBoardList").hidden=true;$("#internalBoardReader").hidden=false;
    $("#internalPostTitle").textContent=post.title;
    $("#internalPostMeta").textContent=(post.nickname||"관리자")+" · "+new Intl.DateTimeFormat("ko-KR",{dateStyle:"medium",timeStyle:"short"}).format(new Date(post.created_at));
    $("#internalPostContent").textContent=post.content;
  }catch(error){window.alert(error.message);}
}
function openEditor(post=null){
  state.editing=post;
  $("#internalBoardEditor")?.remove();
  const editor=document.createElement("form");editor.id="internalBoardEditor";editor.className="admin-board-editor";
  const makeField=(label,id,tag,value,placeholder)=>{
    const wrap=document.createElement("label");wrap.textContent=label;
    const input=document.createElement(tag);input.id=id;
    if(tag==="textarea")input.rows=8;else input.type="text";
    input.maxLength=id==="internalEditorTitle"?100: id==="internalEditorNickname"?24:10000;
    input.value=value||"";input.placeholder=placeholder||"";input.required=true;wrap.append(input);return wrap;
  };
  editor.append(
    makeField("작성자 닉네임","internalEditorNickname","input",post?.nickname||""),
    makeField("제목","internalEditorTitle","input",post?.title||""),
    makeField("내용","internalEditorContent","textarea",post?.content||"")
  );
  const actions=document.createElement("div");actions.className="admin-board-editor-actions";
  const cancel=document.createElement("button");cancel.type="button";cancel.className="secondary";cancel.textContent="취소";cancel.addEventListener("click",()=>editor.remove());
  const submit=document.createElement("button");submit.type="submit";submit.className="primary";submit.textContent=post?"수정 저장":"게시글 등록";
  actions.append(cancel,submit);editor.append(actions);
  editor.addEventListener("submit",async event=>{
    event.preventDefault();submit.disabled=true;submit.textContent="저장 중…";
    try{
      const nickname=$("#internalEditorNickname").value.trim(),title=$("#internalEditorTitle").value.trim(),content=$("#internalEditorContent").value.trim();
      if(post){
        await rpc("board_update",{p_id:post.id,p_nickname:nickname,p_title:title,p_content:content,p_password:null,p_admin_password:state.password,p_is_private:false});
      }else{
        await rpc("board_create",{p_board:state.board,p_nickname:nickname,p_title:title,p_content:content,p_password:state.password,p_is_private:false});
      }
      editor.remove();state.post=null;$("#internalBoardReader").hidden=true;$("#internalBoardList").hidden=false;await loadPosts();
    }catch(error){window.alert(error.message);}
    finally{submit.disabled=false;submit.textContent=post?"수정 저장":"게시글 등록";}
  });
  $("#internalBoardReader").hidden=true;$("#internalBoardList").hidden=false;$("#internalBoardList").after(editor);
  editor.scrollIntoView({behavior:"smooth",block:"nearest"});
}
$("#adminBoardUnlock").addEventListener("click",async()=>{
  const password=$("#adminBoardPassword").value;
  message($("#adminBoardGateError"),"");
  const button=$("#adminBoardUnlock");button.disabled=true;button.textContent="확인 중…";
  try{
    const valid=await rpc("board_admin_check",{p_password:password});
    if(valid!==true)throw new Error("관리자 암호가 일치하지 않습니다.");
    state.password=password;$("#adminBoardGate").hidden=true;$("#adminBoardWorkspace").hidden=false;setBoard(state.board);
  }catch(error){message($("#adminBoardGateError"),error.message);}
  finally{button.disabled=false;button.textContent="게시판 접속";}
});
$("#adminBoardPassword").addEventListener("keydown",event=>{if(event.key==="Enter")$("#adminBoardUnlock").click();});
$$("[data-internal-board]").forEach(button=>button.addEventListener("click",()=>setBoard(button.dataset.internalBoard)));
$("#internalBoardNew").addEventListener("click",()=>openEditor());
$("#internalPostBack").addEventListener("click",()=>{$("#internalBoardReader").hidden=true;$("#internalBoardList").hidden=false;state.post=null;});
$("#internalPostEdit").addEventListener("click",()=>{if(state.post)openEditor(state.post);});
$("#internalPostDelete").addEventListener("click",async()=>{
  if(!state.post||!window.confirm("이 게시글을 삭제할까요?"))return;
  const button=$("#internalPostDelete");button.disabled=true;
  try{await rpc("board_delete",{p_id:state.post.id,p_password:null,p_admin_password:state.password});state.post=null;$("#internalBoardReader").hidden=true;$("#internalBoardList").hidden=false;await loadPosts();}
  catch(error){window.alert(error.message);}
  finally{button.disabled=false;}
});
