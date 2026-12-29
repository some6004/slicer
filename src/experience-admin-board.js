const board$ = (selector) => document.querySelector(selector);
const board$$ = (selector) => [...document.querySelectorAll(selector)];
const BOARD_AUTHOR_KEY="danchu-board-author-v1";
let legacyToken="";try{legacyToken=JSON.parse(localStorage.getItem(BOARD_AUTHOR_KEY)||"{}").token||"";}catch{}
const boardState={type:"inquiry",posts:[],post:null,editing:null,author:""};
const boardInfo={inquiry:{title:"단추연구소에 문의하기",description:"단추연구소에 오류를 신고하고 개선사항을 제안하는 공간입니다."},community:{title:"커뮤니티 공간",description:"3D 프린팅 소식과 장비, 출력 노하우, 협업 정보를 나누는 공간입니다."}};
function boardCompany(){return document.querySelector(".brand-copy b")?.textContent?.trim()||boardState.author||"";}
async function ensureBoardSession(){return true;}
async function boardCall(name,args){
 const map={operator_board_list:"list",operator_board_read:"read",operator_board_create:"create",operator_board_update:"update",operator_board_delete:"delete",operator_comment_list:"comments",operator_comment_create:"comment-create",operator_comment_update:"comment-update",operator_comment_delete:"comment-delete"};
 const action=map[name],payload={board:args.p_board,id:args.p_post_id||(name.startsWith("operator_board_")?args.p_id:undefined),commentId:name.startsWith("operator_comment_")?args.p_id:undefined,title:args.p_title,content:args.p_content,legacyToken};
 const response=await fetch("/api/tenant-admin?action=board",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({boardAction:action,payload}),cache:"no-store"});
 const data=await response.json().catch(()=>({}));if(!response.ok||!data.ok)throw Error(data.error==="BOARD_FORBIDDEN"?"작성자만 수정하거나 삭제할 수 있습니다.":data.error==="ADMIN_SESSION_EXPIRED"?"관리자 로그인이 만료되었습니다. 다시 로그인해 주세요.":data.error||"게시판 요청을 처리하지 못했습니다.");
 if(data.author)boardState.author=data.author;
 if(action==="list"||action==="comments")return data.rows||[];
 if(action==="read")return [data.post];
 return data.id||true;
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
  const rows=boardState.posts.filter(row=>!q||[row.title,row.nickname].some(v=>String(v||"").toLocaleLowerCase("ko-KR").includes(q))).sort((a,b)=>Number(!!b.is_admin)-Number(!!a.is_admin)||new Date(b.created_at)-new Date(a.created_at));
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
    const title=boardNode("span","internal-board-post-row-title",row.title); title.style.fontWeight=row.is_admin?"700":"400"; main.append(title,meta);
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
    board$("#internalBoardEdit").hidden=!post.canEdit;
    board$("#internalBoardDelete").hidden=!post.canEdit;
    board$("#internalBoardPostContent").textContent=post.content;
    board$("#internalBoardCommentNickname").value=boardCompany();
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
      if(comment.canEdit)actions.append(edit,remove);row.append(main,actions);list.append(row);
    });
  }catch(error){list.replaceChildren(boardNode("div","internal-board-empty",error.message));}
}
function boardOpenEditor(post=null){
  boardState.editing=post;
  boardMessage("#internalBoardEditorError");
  board$("#internalBoardEditorTitle").textContent=post?"게시글 수정":"새 게시글";
  board$("#internalBoardNickname").value=boardCompany();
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
      const id=await boardCall("operator_board_create",{p_board:boardState.type,p_nickname:nickname,p_title:title,p_content:content});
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
    await boardCall("operator_board_delete",{p_id:boardState.post.id});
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
    const id=await boardCall("operator_comment_create",{p_post_id:boardState.post.id,p_nickname:nickname,p_content:content});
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
    await boardCall("operator_comment_delete",{p_id:comment.id});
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
