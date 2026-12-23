import { sharedHeader, sharedFooter } from "./site-shell.js";

const SUPABASE_URL = "https://wcoyotoqymjimwqioawt.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indjb3lvdG9xeW1qaW13cWlvYXd0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc1MzUxMDcsImV4cCI6MjExMzExMTEwN30.iJfvDmSMX16zovDHDWbyI9AzvaoAB3VhN6T47llF1uA";
const board = document.body.dataset.board === "community" ? "community" : "inquiry";
const isInquiry = board === "inquiry";
const $ = (s) => document.querySelector(s);
const state = { adminPassword: "", row: null, post: null, ownerPassword: "", editing: null };

$("[data-shared-header]").innerHTML = sharedHeader();
$("[data-shared-footer]").innerHTML = sharedFooter();

function node(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}
function errorAt(id, message = "") { $(id).textContent = message; }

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
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) {
    throw new Error(data?.message || data?.details || data?.hint || "요청을 처리하지 못했습니다. 다시 시도해 주세요.");
  }
  return data;
}

function author(row) {
  if (!row.is_admin) return node("span", "board-author", row.nickname);
  const wrap = node("span", "board-author admin");
  const logo = node("img");
  logo.src = "/danchu-mark.svg";
  logo.alt = "단추연구소 로고";
  wrap.append(logo, node("strong", "", "단추연구소"));
  return wrap;
}
function date(value) {
  return new Intl.DateTimeFormat("ko-KR", { year:"numeric", month:"2-digit", day:"2-digit" }).format(new Date(value));
}
function render(rows) {
  const list = $("#boardList");
  list.replaceChildren();
  $("#postCount").textContent = "총 " + rows.length + "건";
  if (!rows.length) {
    list.append(node("div", "board-empty", "아직 등록된 게시글이 없습니다. 첫 글을 남겨주세요."));
    return;
  }
  rows.forEach(row => {
    const article = node("article", "board-row");
    const open = node("button", "board-row-main");
    open.type = "button";
    const heading = node("div", "board-row-heading");
    if (row.is_notice) heading.append(node("span", "notice-tag", "공지"));
    if (row.is_private) heading.append(node("span", "private-tag", "🔒 비공개"));
    heading.append(node("span", "board-row-title" + (row.is_private ? " is-private" : ""), row.title));
    const meta = node("div", "board-row-meta");
    meta.append(author(row), node("span", "board-date", date(row.created_at)));
    open.append(heading, meta);
    open.addEventListener("click", () => openPost(row));
    article.append(open);
    if (row.is_private) article.append(node("span", "board-row-side", "작성자·관리자 열람"));
    list.append(article);
  });
}
async function loadPosts() {
  $("#boardList").replaceChildren(node("div", "board-loading", "게시글을 불러오고 있습니다."));
  try {
    const rows = await rpc("board_list", { p_board:board, p_admin_password:state.adminPassword || null });
    render(Array.isArray(rows) ? rows : []);
  } catch (e) {
    $("#boardList").replaceChildren(node("div", "board-empty", e.message));
    $("#postCount").textContent = "조회 실패";
  }
}
function close(id) { const d = document.getElementById(id); if (d?.open) d.close(); }

function openWrite(row = null) {
  state.editing = row;
  $("#writeForm").reset();
  errorAt("#writeError");
  $("#writeDialogTitle").textContent = row ? "게시글 수정" : (isInquiry ? "문의 남기기" : "게시글 작성");
  $("#writeSubmit").textContent = row ? "수정하기" : "등록하기";
  $("#writeNickname").value = row ? row.nickname : (state.adminPassword ? "단추연구소" : "");
  $("#writeNickname").disabled = !!(row?.is_admin);
  $("#writeTitle").value = row ? row.title : "";
  $("#writeContent").value = row ? row.content : "";
  $("#writePassword").value = state.adminPassword || state.ownerPassword || "";
  $("#writePassword").required = !state.adminPassword;
  $("#writePasswordLabel").textContent = (row?.is_admin || state.adminPassword) ? "관리자 특수 암호" : "비밀번호";
  if (row?.is_admin && !state.adminPassword) $("#writePassword").value = "";
  $("#writePrivate").checked = !!row?.is_private;
  $("#writePrivate").closest(".private-choice").hidden = !isInquiry;
  $("#writeDialog").showModal();
}

async function openPost(row) {
  state.row = row;
  state.post = null;
  state.ownerPassword = "";
  $("#readTitle").textContent = row.is_private && !state.adminPassword ? "비공개 문의" : row.title;
  $("#readLocked").hidden = !(row.is_private && !state.adminPassword);
  $("#readContent").hidden = true;
  errorAt("#readError");
  errorAt("#readActionError");
  $("#readPassword").value = "";
  $("#readDialog").showModal();
  if (!row.is_private || state.adminPassword) await readPost(row, "");
}
async function readPost(row, password) {
  try {
    const rows = await rpc("board_read", {
      p_id:row.id, p_password:password || null, p_admin_password:state.adminPassword || null
    });
    const post = Array.isArray(rows) ? rows[0] : null;
    if (!post) throw new Error("게시글을 불러오지 못했습니다.");
    state.post = post;
    state.ownerPassword = password || "";
    $("#readTitle").textContent = post.title;
    $("#readLocked").hidden = true;
    $("#readContent").hidden = false;
    $("#readMeta").replaceChildren(author(post), node("span", "", date(post.created_at)));
    $("#readBody").textContent = post.content;
    const canEdit = !!state.adminPassword || !post.is_admin;
    $("#editButton").hidden = !canEdit;
    $("#deleteButton").hidden = !canEdit;
  } catch (e) {
    if (row.is_private && !state.adminPassword) {
      errorAt("#readError", "비밀번호가 일치하지 않거나 게시글을 확인할 수 없습니다.");
      $("#readLocked").hidden = false;
    } else errorAt("#readActionError", e.message);
  }
}

$("#writeButton").addEventListener("click", () => openWrite());
$("#adminModeButton").addEventListener("click", () => {
  if (state.adminPassword) {
    state.adminPassword = "";
    $("#adminModeButton").textContent = "관리자 열람";
    $("#adminModeNote").hidden = true;
    loadPosts();
    return;
  }
  errorAt("#adminError");
  $("#adminPassword").value = "";
  $("#adminDialog").showModal();
});
$("#adminForm").addEventListener("submit", async event => {
  event.preventDefault();
  errorAt("#adminError");
  try {
    const password = $("#adminPassword").value;
    const valid = await rpc("board_admin_check", { p_password:password });
    if (valid !== true) throw new Error("관리자 암호가 일치하지 않습니다.");
    state.adminPassword = password;
    close("adminDialog");
    $("#adminModeButton").textContent = "관리자 모드 해제";
    $("#adminModeNote").hidden = false;
    await loadPosts();
  } catch (e) { errorAt("#adminError", e.message); }
});

$("#writeNickname").addEventListener("input", () => {
  const adminName = $("#writeNickname").value.trim() === "단추연구소";
  $("#writePasswordLabel").textContent = adminName ? "관리자 특수 암호" : "비밀번호";
  $("#writePassword").placeholder = adminName ? "단추연구소 전용 암호" : "수정·삭제에 사용할 비밀번호";
});

$("#writeForm").addEventListener("submit", async event => {
  event.preventDefault();
  errorAt("#writeError");
  const row = state.editing;
  const password = $("#writePassword").value;
  const submit = $("#writeSubmit");
  submit.disabled = true;
  submit.textContent = "처리 중…";
  try {
    if (row) {
      await rpc("board_update", {
        p_id:row.id,
        p_nickname:row.is_admin ? "단추연구소" : $("#writeNickname").value.trim(),
        p_title:$("#writeTitle").value.trim(),
        p_content:$("#writeContent").value.trim(),
        p_password:state.adminPassword ? null : password,
        p_admin_password:state.adminPassword || (row.is_admin ? password : null),
        p_is_private:isInquiry && $("#writePrivate").checked
      });
    } else {
      await rpc("board_create", {
        p_board:board,
        p_nickname:$("#writeNickname").value.trim(),
        p_title:$("#writeTitle").value.trim(),
        p_content:$("#writeContent").value.trim(),
        p_password:password,
        p_is_private:isInquiry && $("#writePrivate").checked
      });
    }
    close("writeDialog");
    state.editing = null;
    state.ownerPassword = "";
    await loadPosts();
  } catch (e) {
    errorAt("#writeError", e.message);
  } finally {
    submit.disabled = false;
    submit.textContent = row ? "수정하기" : "등록하기";
  }
});

$("#unlockForm").addEventListener("submit", async event => {
  event.preventDefault();
  errorAt("#readError");
  await readPost(state.row, $("#readPassword").value);
});
$("#editButton").addEventListener("click", () => {
  if (!state.post) return;
  const post = { ...state.post };
  close("readDialog");
  openWrite(post);
});
$("#deleteButton").addEventListener("click", async () => {
  if (!state.post) return;
  let ownerPassword = state.ownerPassword;
  let adminPassword = state.adminPassword;
  if (state.post.is_admin && !adminPassword) adminPassword = window.prompt("관리자 암호를 입력하세요.") || "";
  else if (!adminPassword && !ownerPassword) ownerPassword = window.prompt("게시글 비밀번호를 입력하세요.") || "";
  if (!adminPassword && !ownerPassword) return;
  if (!window.confirm("이 게시글을 삭제할까요? 삭제한 글은 복구할 수 없습니다.")) return;
  try {
    await rpc("board_delete", {
      p_id:state.post.id,
      p_password:adminPassword ? null : ownerPassword,
      p_admin_password:adminPassword || null
    });
    close("readDialog");
    await loadPosts();
  } catch (e) { errorAt("#readActionError", e.message); }
});

document.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => close(button.dataset.close)));
document.querySelectorAll(".board-dialog").forEach(dialog => dialog.addEventListener("click", event => {
  if (event.target === dialog) dialog.close();
}));
loadPosts();
