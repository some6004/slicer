const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const SUPABASE_URL = "https://wcoyotoqymjimwqioawt.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indjb3lvdG9xeW1qaW13cWlvYXd0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc1MzUxMDcsImV4cCI6MjExMzExMTEwN30.iJfvDmSMX16zovDHDWbyI9AzvaoAB3VhN6T47llF1uA";

const boardMeta = {
  inquiry: {
    title: "관리자 게시판",
    kicker: "ADMIN BOARD",
    description: "관리자 공지와 업무 공유, 내부 의견을 나누는 공간입니다."
  },
  community: {
    title: "업계 커뮤니티",
    kicker: "INDUSTRY COMMUNITY",
    description: "3D 프린팅 업계 소식과 장비, 출력 노하우, 협업 정보를 나누는 공간입니다."
  }
};
const state = {
  sessionToken: "",
  nickname: "",
  board: "inquiry",
  posts: [],
  post: null,
  editingPost: null,
  editingComment: null
};

async function rpc(name, args) {
  const response = await fetch(SUPABASE_URL + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: "Bearer " + SUPABASE_KEY,
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify(args)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!response.ok) {
    throw new Error(data?.message || data?.details || data?.hint || "요청을 처리하지 못했습니다.");
  }
  return data;
}
function toast(text) {
  const el = $("#operatorToast");
  el.textContent = text;
  el.classList.add("show");
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => el.classList.remove("show"), 2400);
}
function errorText(id, text = "") { $(id).textContent = text; }
function formatDate(value, withTime = false) {
  const options = withTime
    ? { year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit" }
    : { year:"numeric",month:"2-digit",day:"2-digit" };
  return new Intl.DateTimeFormat("ko-KR", options).format(new Date(value));
}
function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function enterWorkspace() {
  $("#loginView").hidden = true;
  $("#workspaceView").hidden = false;
  $("#operatorUserBar").hidden = false;
  $("#operatorUserName").textContent = state.nickname;
  $("#postSearch").value = "";
  setBoard("inquiry");
}
function leaveWorkspace() {
  if (state.sessionToken) rpc("operator_session_revoke", { p_session_token: state.sessionToken }).catch(() => {});
  state.sessionToken = "";
  state.nickname = "";
  state.posts = [];
  state.post = null;
  state.editingPost = null;
  state.editingComment = null;
  $("#loginForm").reset();
  $("#workspaceView").hidden = true;
  $("#loginView").hidden = false;
  $("#operatorUserBar").hidden = true;
  $("#postList").replaceChildren();
  $("#commentList").replaceChildren();
  $("#operatorPassword").value = "";
  errorText("#loginError");
  $("#operatorNickname").focus();
}

async function login(event) {
  event.preventDefault();
  const button = $("#loginSubmit");
  const nickname = $("#operatorNickname").value.trim();
  const password = $("#operatorPassword").value;
  errorText("#loginError");
  if (!nickname || nickname.length > 24 || !password) {
    errorText("#loginError", "관리자 이름과 운영자 암호를 입력해 주세요.");
    return;
  }
  button.disabled = true;
  button.textContent = "인증 중…";
  try {
    const token = await rpc("operator_session_create", { p_password: password });
    if (typeof token !== "string" || token.length < 48) throw new Error("운영자 인증 정보를 확인하지 못했습니다.");
    state.sessionToken = token;
    state.nickname = nickname;
    $("#operatorPassword").value = "";
    enterWorkspace();
  } catch (error) {
    errorText("#loginError", error.message);
  } finally {
    button.disabled = false;
    button.textContent = "운영자 공간 접속";
  }
}

function setBoard(board) {
  if (!boardMeta[board]) return;
  state.board = board;
  state.post = null;
  $("#postDetailView").hidden = true;
  $("#boardListView").hidden = false;
  $("#postList").replaceChildren();
  $("#postSearch").value = "";
  $$(".board-switch").forEach(button => {
    const active = button.dataset.board === board;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  $("#boardKicker").textContent = boardMeta[board].kicker;
  $("#boardTitle").textContent = boardMeta[board].title;
  $("#boardDescription").textContent = boardMeta[board].description;
  $("#detailBoardLabel").textContent = boardMeta[board].title;
  loadPosts();
}

function renderPosts() {
  const list = $("#postList");
  list.replaceChildren();
  const query = $("#postSearch").value.trim().toLocaleLowerCase("ko-KR");
  const visible = state.posts.filter(post =>
    !query || [post.title, post.nickname].some(value => String(value || "").toLocaleLowerCase("ko-KR").includes(query))
  );
  $("#postCount").textContent = query ? "검색 결과 " + visible.length + "건" : "총 " + state.posts.length + "건";
  if (!visible.length) {
    list.append(make("div", "board-state", query ? "검색 결과가 없습니다." : "아직 게시글이 없습니다. 첫 글을 작성해 보세요."));
    return;
  }
  visible.forEach(post => {
    const button = make("button", "post-row");
    button.type = "button";
    const main = make("span", "post-row-main");
    main.append(
      make("span", "post-row-title", post.title),
      make("span", "post-row-meta", (post.nickname || "관리자") + " · " + formatDate(post.created_at, true))
    );
    button.append(main, make("span", "post-row-date", formatDate(post.updated_at || post.created_at)), make("span", "post-row-arrow", "›"));
    button.addEventListener("click", () => openPost(post));
    list.append(button);
  });
}

async function loadPosts() {
  const list = $("#postList");
  list.replaceChildren(make("div", "board-state", "게시글을 불러오고 있습니다."));
  $("#postCount").textContent = "불러오는 중";
  try {
    const rows = await rpc("operator_board_list", { p_board: state.board, p_session_token: state.sessionToken });
    state.posts = Array.isArray(rows) ? rows : [];
    renderPosts();
  } catch (error) {
    list.replaceChildren(make("div", "board-state", error.message));
    $("#postCount").textContent = "조회 실패";
  }
}

async function openPost(row) {
  try {
    const result = await rpc("operator_board_read", {
      p_id: row.id,
      p_session_token: state.sessionToken
    });
    const post = Array.isArray(result) ? result[0] : null;
    if (!post) throw new Error("게시글을 찾을 수 없습니다.");
    state.post = post;
    $("#boardListView").hidden = true;
    $("#postDetailView").hidden = false;
    $("#detailBoardLabel").textContent = boardMeta[state.board].title;
    $("#detailTitle").textContent = post.title;
    $("#detailMeta").textContent = (post.nickname || "관리자") + " · " + formatDate(post.created_at, true)
      + (post.updated_at && post.updated_at !== post.created_at ? " · 수정 " + formatDate(post.updated_at, true) : "");
    $("#detailContent").textContent = post.content;
    await loadComments(post.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (error) {
    toast(error.message);
  }
}

async function loadComments(postId) {
  const list = $("#commentList");
  list.replaceChildren(make("div", "comment-empty", "댓글을 불러오는 중입니다."));
  try {
    const rows = await rpc("operator_comment_list", {
      p_post_id: postId,
      p_session_token: state.sessionToken
    });
    renderComments(Array.isArray(rows) ? rows : []);
  } catch (error) {
    list.replaceChildren(make("div", "comment-empty", error.message));
    $("#commentCount").textContent = "!";
  }
}

function renderComments(rows) {
  const list = $("#commentList");
  list.replaceChildren();
  $("#commentCount").textContent = String(rows.length);
  if (!rows.length) {
    list.append(make("div", "comment-empty", "아직 댓글이 없습니다. 첫 의견을 남겨보세요."));
    return;
  }
  rows.forEach(comment => {
    const row = make("article", "comment-row");
    const main = make("div", "comment-main");
    const meta = make("div", "comment-meta");
    meta.append(make("b", "", comment.nickname), make("time", "", formatDate(comment.created_at, true)));
    main.append(meta, make("p", "comment-content", comment.content));
    const actions = make("div", "comment-actions");
    const edit = make("button", "", "수정");
    edit.type = "button";
    edit.addEventListener("click", () => openCommentEditor(comment));
    const remove = make("button", "", "삭제");
    remove.type = "button";
    remove.addEventListener("click", () => deleteComment(comment));
    actions.append(edit, remove);
    row.append(main, actions);
    list.append(row);
  });
}

function openPostEditor(post = null) {
  state.editingPost = post;
  errorText("#postError");
  $("#postDialogTitle").textContent = post ? "게시글 수정" : "새 게시글";
  $("#postNickname").value = post?.nickname || state.nickname;
  $("#postTitle").value = post?.title || "";
  $("#postContent").value = post?.content || "";
  $("#postSaveButton").textContent = post ? "수정 저장" : "등록하기";
  $("#postDialog").showModal();
}
async function savePost(event) {
  event.preventDefault();
  const button = $("#postSaveButton");
  const nickname = $("#postNickname").value.trim();
  const title = $("#postTitle").value.trim();
  const content = $("#postContent").value.trim();
  const editing = state.editingPost;
  errorText("#postError");
  button.disabled = true;
  button.textContent = "저장 중…";
  try {
    if (editing) {
      await rpc("operator_board_update", {
        p_id: editing.id,
        p_nickname: nickname,
        p_title: title,
        p_content: content,
        p_session_token: state.sessionToken
      });
    } else {
      await rpc("operator_board_create", {
        p_board: state.board,
        p_nickname: nickname,
        p_title: title,
        p_content: content,
        p_session_token: state.sessionToken
      });
    }
    $("#postDialog").close();
    state.editingPost = null;
    await loadPosts();
    if (editing && state.post?.id === editing.id) {
      const refreshed = state.posts.find(item => item.id === editing.id);
      if (refreshed) await openPost(refreshed);
    } else {
      toast(editing ? "게시글을 수정했습니다." : "게시글을 등록했습니다.");
    }
  } catch (error) {
    errorText("#postError", error.message);
  } finally {
    button.disabled = false;
    button.textContent = editing ? "수정 저장" : "등록하기";
  }
}

async function deletePost() {
  if (!state.post || !window.confirm("게시글과 댓글을 모두 삭제할까요? 삭제한 내용은 복구할 수 없습니다.")) return;
  const button = $("#deletePostButton");
  button.disabled = true;
  try {
    await rpc("operator_board_delete", {
      p_id: state.post.id,
      p_session_token: state.sessionToken
    });
    state.post = null;
    $("#postDetailView").hidden = true;
    $("#boardListView").hidden = false;
    await loadPosts();
    toast("게시글을 삭제했습니다.");
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
  }
}

async function submitComment(event) {
  event.preventDefault();
  if (!state.post) return;
  const content = $("#commentContent").value.trim();
  errorText("#commentError");
  if (!content) return;
  const button = $("#commentSubmit");
  button.disabled = true;
  button.textContent = "등록 중…";
  try {
    await rpc("operator_comment_create", {
      p_post_id: state.post.id,
      p_nickname: state.nickname,
      p_content: content,
      p_session_token: state.sessionToken
    });
    $("#commentContent").value = "";
    await loadComments(state.post.id);
    toast("댓글을 등록했습니다.");
  } catch (error) {
    errorText("#commentError", error.message);
  } finally {
    button.disabled = false;
    button.textContent = "댓글 등록";
  }
}

function openCommentEditor(comment) {
  state.editingComment = comment;
  errorText("#commentEditError");
  $("#editCommentNickname").value = comment.nickname;
  $("#editCommentContent").value = comment.content;
  $("#commentDialog").showModal();
}
async function saveCommentEdit(event) {
  event.preventDefault();
  if (!state.editingComment) return;
  const button = $("#commentEditSave");
  button.disabled = true;
  errorText("#commentEditError");
  try {
    await rpc("operator_comment_update", {
      p_id: state.editingComment.id,
      p_nickname: $("#editCommentNickname").value.trim(),
      p_content: $("#editCommentContent").value.trim(),
      p_session_token: state.sessionToken
    });
    $("#commentDialog").close();
    await loadComments(state.post.id);
    toast("댓글을 수정했습니다.");
  } catch (error) {
    errorText("#commentEditError", error.message);
  } finally {
    button.disabled = false;
  }
}
async function deleteComment(comment) {
  if (!window.confirm("이 댓글을 삭제할까요?")) return;
  try {
    await rpc("operator_comment_delete", {
      p_id: comment.id,
      p_session_token: state.sessionToken
    });
    await loadComments(state.post.id);
    toast("댓글을 삭제했습니다.");
  } catch (error) {
    toast(error.message);
  }
}

$("#loginForm").addEventListener("submit", login);
$("#logoutButton").addEventListener("click", () => {
  if (window.confirm("운영자 공간에서 로그아웃할까요?")) leaveWorkspace();
});
$$(".board-switch").forEach(button => button.addEventListener("click", () => setBoard(button.dataset.board)));
$("#newPostButton").addEventListener("click", () => openPostEditor());
$("#postForm").addEventListener("submit", savePost);
$("#editPostButton").addEventListener("click", () => { if (state.post) openPostEditor(state.post); });
$("#deletePostButton").addEventListener("click", deletePost);
$("#backToList").addEventListener("click", () => {
  state.post = null;
  $("#postDetailView").hidden = true;
  $("#boardListView").hidden = false;
});
$("#commentForm").addEventListener("submit", submitComment);
$("#commentEditForm").addEventListener("submit", saveCommentEdit);
$("#postSearch").addEventListener("input", renderPosts);
$$("[data-close]").forEach(button => button.addEventListener("click", () => {
  const dialog = document.getElementById(button.dataset.close);
  if (dialog?.open) dialog.close();
}));
$$("dialog").forEach(dialog => dialog.addEventListener("click", event => {
  if (event.target === dialog) dialog.close();
}));
$("#operatorNickname").focus();
