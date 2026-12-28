const board$ = (selector) => document.querySelector(selector);
const board$$ = (selector) => [...document.querySelectorAll(selector)];
const BOARD_SUPABASE_URL = "https://wcoyotoqymjimwqioawt.supabase.co";
const BOARD_SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indjb3lvdG9xeW1qaW13cWlvYXd0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc1MzUxMDcsImV4cCI6MjExMzExMTEwN30.iJfvDmSMX16zovDHDWbyI9AzvaoAB3VhN6T47llF1uA";
const BOARD_AUTHOR_KEY="danchu-board-author-v1";
let savedAuthor={};try{savedAuthor=JSON.parse(localStorage.getItem(BOARD_AUTHOR_KEY)||"{}");}catch{}
const boardState = { token:"", ownedPosts:new Set(savedAuthor.posts||[]), ownedComments:new Set(savedAuthor.comments||[]), type:"inquiry", posts:[], post:null, editing:null, sessionPromise:null };
function boardSaveAuthor(){try{localStorage.setItem(BOARD_AUTHOR_KEY,JSON.stringify({token:boardState.token,posts:[...boardState.ownedPosts],comments:[...boardState.ownedComments]}));}catch{}}
const boardInfo = {
  inquiry:{title:"관리자 게시판",description:"관리자 공지와 업무 공유, 내부 의견을 나누는 공간입니다."},
  community:{title:"업계 커뮤니티",description:"3D 프린팅 업계 소식과 장비, 출력 노하우, 협업 정보를 나누는 공간입니다."}
};

async function boardRpc(name,args){
  const response=await fetch(BOARD_SUPABASE_URL+"/rest/v1/rpc/"+name,{
    method:"POST",
    headers:{apikey:BOARD_SUPABASE_KEY,Authorization:"Bearer "+BOARD_SUPABASE_KEY,"Content-Type":"application/json",Accept:"application/json"},
    body:JSON.stringify(args)
  });
  const raw=await response.text();let data=null;
  try{data=raw?JSON.parse(raw):null;}catch{data=raw;}
  if(!response.ok)throw new Error(data?.message||data?.details||data?.hint||"게시판 요청을 처리하지 못했습니다.");
  return data;
}
async function ensureBoardSession(force=false){
  if(boardState.token&&!force)return boardState.token;
  if(boardState.sessionPromise&&!force)return boardState.sessionPromise;
  boardState.sessionPromise=(async()=>{
    const previous=boardState.token||savedAuthor.token;
    if(previous){
      try{if(await boardRpc("operator_guest_session_resume",{p_session_token:previous})){boardState.token=previous;boardSaveAuthor();return previous;}}catch{}
    }
    const token=await boardRpc("operator_guest_session_create",{});
    if(typeof token!=="string"||token.length<48)throw new Error("게시판 연결 토큰을 발급하지 못했습니다.");
    boardState.token=token;boardState.ownedPosts.clear();boardState.ownedComments.clear();savedAuthor={};boardSaveAuthor();return token;
  })().finally(()=>{boardState.sessionPromise=null;});
  return boardState.sessionPromise;
}
async function boardCall(name,args){
  await ensureBoardSession();
  try{return await boardRpc(name,{...args,p_session_token:boardState.token});}
  catch(error){
    if(/세션이 만료|invalid.*session|session.*expired/i.test(error.message)){
      await ensureBoardSession(true);
      return boardRpc(name,{...args,p_session_token:boardState.token});
    }
    throw error;
  }
}
function boardDate(value){return new Intl.DateTimeFormat("ko-KR",{dateStyle:"medium",timeStyle:"short"}).format(new Date(value));}
function boardNode(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=text;
  return node;
}
function boardMessage(id,text=""){board$(id).textContent=text;}
function boardToast(text){
  const toast=board$("#toast");
  if(!toast)return;
  toast.textContent=text;toast.classList.add("show");
  clearTimeout(boardToast.timer);
  boardToast.timer=setTimeout(()=>toast.classList.remove("show"),2300);
}
function boardSetType(type){
  if(!boardInfo[type])return;
  boardState.type=type;boardState.post=null;boardState.editing=null;
  board$$("[data-internal-board]").forEach(button=>{
    const active=button.dataset.internalBoard===type;
    button.classList.toggle("active",active);
    button.setAttribute("aria-selected",String(active));
  });
  board$("#internalBoardTitle").textContent=boardInfo[type].title;
  board$("#internalBoardDescription").textContent=boardInfo[type].description;
  board$("#internalBoardDetailCategory").textContent=boardInfo[type].title;
  board$("#internalBoardListView").hidden=false;
  board$("#internalBoardDetail").hidden=true;
  board$("#internalBoardEditor").hidden=true;
  boardLoadPosts();
}
function boardAuthor(row){
  const author=boardNode("span","internal-board-author");
  if(row.nickname==="단추연구소"&&row.is_admin){
    const logo=document.createElement("img");logo.src="/danchu-mark.svg";logo.alt="";author.append(logo);
  }
  author.append(document.createTextNode(row.nickname||"관리자"));return author;
}
function boardRenderPosts(){
  const list=board$("#internalBoardPosts");list.replaceChildren();
  const q=board$("#internalBoardSearch").value.trim().toLocaleLowerCase("ko-KR");
  const rows=boardState.posts.filter(row=>!q||[row.title,row.nickname].some(v=>String(v||"").toLocaleLowerCase("ko-KR").includes(q)));
  board$("#internalBoardCount").textContent=q?"검색 "+rows.length+"건":"총 "+boardState.posts.length+"건";
  if(!rows.length){
    list.append(boardNode("div","internal-board-empty",q?"검색 결과가 없습니다.":"아직 게시글이 없습니다. 첫 글을 작성해 보세요."));
    return;
  }
  rows.forEach(row=>{
    const button=boardNode("button","internal-board-post-row");
    button.type="button";
    const main=boardNode("span","internal-board-post-row-main");
    const meta=boardNode("span","internal-board-post-row-meta");meta.append(boardAuthor(row),document.createTextNode(" · "+boardDate(row.created_at)));
    main.append(boardNode("span","internal-board-post-row-title",row.title),meta);
    button.append(main,boardNode("span","internal-board-post-row-date",boardDate(row.updated_at||row.created_at)));
    button.addEventListener("click",()=>boardOpenPost(row));
    list.append(button);
  });
}
async function boardLoadPosts(){
  const list=board$("#internalBoardPosts");
  list.replaceChildren(boardNode("div","internal-board-empty","게시글을 불러오는 중입니다."));
  board$("#internalBoardCount").textContent="불러오는 중";
  try{
    const rows=await boardCall("operator_board_list",{p_board:boardState.type});
    boardState.posts=Array.isArray(rows)?rows:[];
    boardRenderPosts();
  }catch(error){
    list.replaceChildren(boardNode("div","internal-board-empty",error.message));
    board$("#internalBoardCount").textContent="조회 실패";
  }
}
async function boardOpenPost(row){
  try{
    const result=await boardCall("operator_board_read",{p_id:row.id});
    const post=Array.isArray(result)?result[0]:null;
    if(!post)throw new Error("게시글을 찾을 수 없습니다.");
    boardState.post=post;
    board$("#internalBoardListView").hidden=true;
    board$("#internalBoardEditor").hidden=true;
    board$("#internalBoardDetail").hidden=false;
    board$("#internalBoardPostTitle").textContent=post.title;
    board$("#internalBoardPostMeta").replaceChildren(boardAuthor(post),document.createTextNode(" · "+boardDate(post.created_at)+(post.updated_at&&post.updated_at!==post.created_at?" · 수정 "+boardDate(post.updated_at):"")));
    const official=post.nickname==="단추연구소"&&post.is_admin;
    board$("#internalBoardEdit").hidden=official||!boardState.ownedPosts.has(post.id);
    board$("#internalBoardDelete").hidden=official||!boardState.ownedPosts.has(post.id);
    board$("#internalBoardPostContent").textContent=post.content;
    await boardLoadComments(post.id);
  }catch(error){boardToast(error.message);}
}
async function boardLoadComments(postId){
  const list=board$("#internalBoardComments");list.replaceChildren(boardNode("div","internal-board-empty","댓글을 불러오는 중입니다."));
  try{
    const rows=await boardCall("operator_comment_list",{p_post_id:postId});
    list.replaceChildren();
    board$("#internalBoardCommentCount").textContent=String(rows.length);
    if(!rows.length){list.append(boardNode("div","internal-board-empty","아직 댓글이 없습니다."));return;}
    rows.forEach(comment=>{
      const row=boardNode("article","internal-board-comment"),main=boardNode("div","internal-board-comment-main"),meta=boardNode("div","internal-board-comment-meta");
      meta.append(boardNode("b","",comment.nickname),boardNode("time","",boardDate(comment.created_at)));
      main.append(meta,boardNode("p","internal-board-comment-content",comment.content));
      const actions=boardNode("div","internal-board-comment-actions");
      const edit=boardNode("button","","수정");edit.type="button";edit.addEventListener("click",()=>boardEditComment(comment));
      const remove=boardNode("button","","삭제");remove.type="button";remove.addEventListener("click",()=>boardDeleteComment(comment));
      if(boardState.ownedComments.has(comment.id))actions.append(edit,remove);row.append(main,actions);list.append(row);
    });
  }catch(error){list.replaceChildren(boardNode("div","internal-board-empty",error.message));}
}
function boardOpenEditor(post=null){
  boardState.editing=post;
  boardMessage("#internalBoardEditorError");
  board$("#internalBoardEditorTitle").textContent=post?"게시글 수정":"새 게시글";
  board$("#internalBoardNickname").value=post?.nickname||"관리자";
  board$("#internalBoardTitleInput").value=post?.title||"";
  board$("#internalBoardContentInput").value=post?.content||"";
  board$("#internalBoardEditorSave").textContent=post?"수정 저장":"등록하기";
  board$("#internalBoardDetail").hidden=true;
  board$("#internalBoardListView").hidden=true;
  board$("#internalBoardEditor").hidden=false;
  board$("#internalBoardEditor").scrollIntoView({behavior:"smooth",block:"nearest"});
}
async function boardSavePost(event){
  event.preventDefault();
  const button=board$("#internalBoardEditorSave"),editing=boardState.editing;
  const nickname=board$("#internalBoardNickname").value.trim(),title=board$("#internalBoardTitleInput").value.trim(),content=board$("#internalBoardContentInput").value.trim();
  boardMessage("#internalBoardEditorError");button.disabled=true;button.textContent="저장 중…";
  try{
    if(editing){
      await boardCall("operator_board_update",{p_id:editing.id,p_nickname:nickname,p_title:title,p_content:content});
    }else{
      const id=await boardCall("operator_board_create",{p_board:boardState.type,p_nickname:nickname,p_title:title,p_content:content});boardState.ownedPosts.add(id);boardSaveAuthor();
    }
    boardState.editing=null;board$("#internalBoardEditor").hidden=true;
    await boardLoadPosts();
    if(editing&&boardState.post?.id===editing.id){
      const updated=boardState.posts.find(row=>row.id===editing.id);if(updated)await boardOpenPost(updated);
    }else{
      board$("#internalBoardListView").hidden=false;boardToast(editing?"게시글을 수정했습니다.":"게시글을 등록했습니다.");
    }
  }catch(error){boardMessage("#internalBoardEditorError",error.message);}
  finally{button.disabled=false;button.textContent=editing?"수정 저장":"등록하기";}
}
async function boardDeletePost(){
  if(!boardState.post||!confirm("게시글과 댓글을 모두 삭제할까요?"))return;
  const button=board$("#internalBoardDelete");button.disabled=true;
  try{
    await boardCall("operator_board_delete",{p_id:boardState.post.id});boardState.ownedPosts.delete(boardState.post.id);boardSaveAuthor();
    boardState.post=null;board$("#internalBoardDetail").hidden=true;board$("#internalBoardListView").hidden=false;
    await boardLoadPosts();boardToast("게시글을 삭제했습니다.");
  }catch(error){boardToast(error.message);}
  finally{button.disabled=false;}
}
async function boardSaveComment(event){
  event.preventDefault();
  if(!boardState.post)return;
  const nickname=board$("#internalBoardCommentNickname").value.trim(),content=board$("#internalBoardCommentContent").value.trim(),button=board$("#internalBoardCommentSubmit");
  boardMessage("#internalBoardCommentError");
  if(!nickname||!content)return;
  button.disabled=true;button.textContent="등록 중…";
  try{
    const id=await boardCall("operator_comment_create",{p_post_id:boardState.post.id,p_nickname:nickname,p_content:content});boardState.ownedComments.add(id);boardSaveAuthor();
    board$("#internalBoardCommentContent").value="";
    await boardLoadComments(boardState.post.id);boardToast("댓글을 등록했습니다.");
  }catch(error){boardMessage("#internalBoardCommentError",error.message);}
  finally{button.disabled=false;button.textContent="댓글 등록";}
}
async function boardEditComment(comment){
  const content=prompt("댓글 내용을 수정하세요.",comment.content);
  if(content===null)return;
  if(!content.trim())return boardToast("댓글 내용을 입력해 주세요.");
  try{
    await boardCall("operator_comment_update",{p_id:comment.id,p_nickname:comment.nickname,p_content:content.trim()});
    await boardLoadComments(boardState.post.id);boardToast("댓글을 수정했습니다.");
  }catch(error){boardToast(error.message);}
}
async function boardDeleteComment(comment){
  if(!confirm("이 댓글을 삭제할까요?"))return;
  try{
    await boardCall("operator_comment_delete",{p_id:comment.id});boardState.ownedComments.delete(comment.id);boardSaveAuthor();
    await boardLoadComments(boardState.post.id);boardToast("댓글을 삭제했습니다.");
  }catch(error){boardToast(error.message);}
}
function boardInit(){
  const tab=board$('[data-tab="community"]');
  if(!tab||/^\/experience\/admin(?:\/(?:index\.html)?)?$/.test(location.pathname))return;
  board$$("[data-internal-board]").forEach(button=>button.addEventListener("click",()=>boardSetType(button.dataset.internalBoard)));
  board$("#internalBoardWrite").addEventListener("click",()=>boardOpenEditor());
  board$("#internalBoardSearch").addEventListener("input",boardRenderPosts);
  board$("#internalBoardBack").addEventListener("click",()=>{
    boardState.post=null;board$("#internalBoardDetail").hidden=true;board$("#internalBoardListView").hidden=false;
  });
  board$("#internalBoardEdit").addEventListener("click",()=>{if(boardState.post)boardOpenEditor(boardState.post);});
  board$("#internalBoardDelete").addEventListener("click",boardDeletePost);
  board$("#internalBoardEditor").addEventListener("submit",boardSavePost);
  board$("#internalBoardEditorClose").addEventListener("click",()=>{board$("#internalBoardEditor").hidden=true;board$("#internalBoardListView").hidden=false;});
  board$("#internalBoardEditorCancel").addEventListener("click",()=>{board$("#internalBoardEditor").hidden=true;board$("#internalBoardListView").hidden=false;});
  board$("#internalBoardCommentForm").addEventListener("submit",boardSaveComment);
  tab.addEventListener("click",async()=>{
    if(tab.dataset.boardLoaded==="true")return;
    tab.dataset.boardLoaded="true";
    await ensureBoardSession();
    boardSetType("inquiry");
  });
  if(tab.classList.contains("active"))tab.click();
}
boardInit();
