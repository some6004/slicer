const featureContent = {
slicing:{icon:"◈",kicker:"SLICE-BASED ESTIMATION",title:"실제 슬라이싱 결과로 계산해요.",text:"전 세계적으로 사용되는 오픈소스 OrcaSlicer 기반 슬라이싱 엔진을 활용했어요. 모델을 실제로 슬라이싱하고 생성된 G-code를 분석해 재료 사용량과 출력 시간을 계산해요. 단순히 모델의 부피나 무게만으로 추정하지 않도록 구성했어요.",tags:["OrcaSlicer 기반","G-code 분석","실제 출력 시간"]},
cost:{icon:"◎",kicker:"REALISTIC COST FACTORS",title:"여러 비용 요소를 함께 반영해요.",text:"기본 작업비, 소재 종류와 사용 무게, 출력 시간, 출력 난이도, 서포트 생성량과 제거 작업 등 다양한 항목을 반영해요. 사업 운영에서 놓치기 쉬운 작업 비용까지 견적에 담을 수 있어요.",tags:["기본요금","소재·무게","출력시간·난이도","서포트"]},
price:{icon:"₩",kicker:"OWNER CONTROL",title:"사업주님이 단가를 직접 정해요.",text:"소재별 재료 단가와 장비 사용료, 기본 작업비, 최소 견적, 서포트 제거 비용 등을 항목별로 수정할 수 있어요. 미리 설정된 표준 금액을 실제 장비와 재료 원가, 운영 방식에 맞게 조정하면 돼요.",tags:["항목별 단가","표준값 제공","직접 수정"]},
model:{icon:"◇",kicker:"CUSTOMER MODEL CONTROL",title:"고객이 모델 방향과 크기를 조정해요.",text:"고객이 3D 화면에서 모델을 회전하고 출력 방향을 선택할 수 있어요. 필요한 경우 가로·세로·높이를 직접 조절하고, 변경된 모델 크기를 확인한 뒤 견적을 다시 계산할 수 있도록 만들었어요.",tags:["방향 변경","크기 조절","실시간 미리보기"]},
split:{icon:"⌗",kicker:"MODEL SPLITTING",title:"큰 모델은 고객이 직접 분할해요.",text:"출력 장비의 베드 크기보다 큰 모델은 분할 기능을 이용해 나눠서 제작할 수 있어요. 분할 위치와 방향을 확인하고 각 부품을 따로 출력할 수 있도록 준비했어요.",tags:["대형 모델","분할 위치 선택","부품별 출력"]},
order:{icon:"▤",kicker:"ORDER MANAGEMENT",title:"견적과 주문을 관리자 화면에서 확인해요.",text:"고객이 견적을 확정하면 주문 내용을 관리자 페이지에서 확인할 수 있어요. 고객이 올린 STL 파일은 관리자 이메일로 전달하는 방식으로 구성해, 모델 파일을 다시 요청하거나 채팅방에서 찾는 수고를 줄였어요.",tags:["관리자 페이지","주문 내역","STL 이메일 전달"]},
premium:{icon:"✧",kicker:"PREMIUM SERVICE",title:"새 주문 알림과 견적서 출력까지 지원해요.",text:"프리미엄 구독에는 새 견적이 접수됐을 때 사업주님께 문자 알림을 보내는 기능을 제공할 예정이에요. 고객이 견적서를 직접 출력하는 기능과 회사 로고·기본 사업자 정보를 표시하는 설정도 함께 준비하고 있어요.",tags:["문자 알림","고객용 견적서","회사 로고·정보"]}
};
const tabs=[...document.querySelectorAll(".feature-tab")];
const refs={icon:document.querySelector("#featureIcon"),kicker:document.querySelector("#featureKicker"),title:document.querySelector("#featureTitle"),text:document.querySelector("#featureText"),tags:document.querySelector("#featureTags")};
function setFeature(key){const item=featureContent[key];if(!item)return;tabs.forEach(tab=>{const active=tab.dataset.feature===key;tab.classList.toggle("active",active);tab.setAttribute("aria-selected",String(active));});refs.icon.textContent=item.icon;refs.kicker.textContent=item.kicker;refs.title.textContent=item.title;refs.text.textContent=item.text;refs.tags.replaceChildren(...item.tags.map(label=>{const tag=document.createElement("span");tag.textContent=label;return tag;}));}
tabs.forEach(tab=>tab.addEventListener("click",()=>setFeature(tab.dataset.feature)));
const scroller=document.querySelector("#pageScroll");
document.querySelectorAll("[data-scroll]").forEach(link=>link.addEventListener("click",event=>{const target=document.querySelector(link.dataset.scroll);if(!target||!scroller)return;event.preventDefault();target.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});history.replaceState(null,"",link.dataset.scroll);}));
const modal=document.querySelector("#siteModal"),modalTitle=document.querySelector("#modalTitle"),modalContent=document.querySelector("#modalContent");
const modalCopy={
payment:{title:"결제 및 환불 안내",html:'<p>구독 요금과 결제 방식은 정식 서비스 출시 전에 최종 확정해 안내할 예정이에요.</p><h3>정기 결제</h3><p>구독 상품, 결제 주기, 결제일, 자동 결제 해지 방법을 이곳에서 확인할 수 있도록 구성할 예정이에요.</p><h3>환불 및 해지</h3><p>서비스 이용 시작 시점과 사용 이력, 관계 법령에 따른 환불 기준을 명확히 안내할 예정이에요.</p><div class="notice-box">현재는 구독신청 화면과 결제 화면의 틀을 준비하는 단계예요. 실제 결제는 아직 진행되지 않아요.</div>'},
signup:{title:"회원가입 안내",html:'<p>구독신청 화면에서 관리자 계정명, 비밀번호, 이메일 주소와 구독 요금제를 입력하는 구조로 준비하고 있어요.</p><h3>전용 주소</h3><p>가입이 완료되면 고객이 이용하는 전용 견적 페이지와 사업주님이 사용하는 관리자 페이지 주소를 제공할 예정이에요.</p><h3>계정 관리</h3><p>계정명은 전용 주소에 사용되므로 영문 소문자와 숫자 중심으로 정하고, 비밀번호는 다른 사이트와 다르게 설정하는 것을 권장해요.</p>'},
business:{title:"사업자 정보",html:'<div class="notice-box">서비스 운영 사업자 정보는 정식 오픈 전에 확정된 정보로 입력해야 해요. 현재는 임의의 사업자 정보를 표시하지 않고 입력 항목만 안내하고 있어요.</div><h3>필수 공개 항목</h3><p>상호명 · 대표자명 · 사업자등록번호 · 통신판매업 신고번호(해당 시) · 사업장 주소 · 고객센터 연락처 · 이메일</p><p>사업자 정보가 확정되면 이 창의 안내 내용을 실제 정보로 교체하면 돼요.</p>'},
terms:{title:"서비스 이용약관",html:'<p>이 문서는 실제 서비스 제공 범위와 결제 방식이 확정되기 전의 화면 구성용 안내예요. 정식 서비스 운영 전에는 운영 주체, 서비스 제공 내용, 회원 의무, 이용 제한, 구독·해지·환불, 책임 범위, 분쟁 해결 절차를 반영한 약관을 확정해야 해요.</p><h3>서비스 이용</h3><p>회원은 본인에게 발급된 계정과 전용 페이지를 사용하고, 등록한 견적 단가와 주문 정보를 직접 관리하는 구조로 제공할 예정이에요.</p><h3>정식 오픈 전 확인</h3><p>실제 약관 문구와 시행일, 사업자 정보를 확정한 뒤 이 안내를 정식 약관으로 교체해야 해요.</p>'},
privacy:{title:"개인정보처리방침",html:'<p>개인정보 처리 항목과 보유 기간은 실제 회원가입·주문·이메일·문자 알림 기능이 확정된 뒤 정확히 공개해야 해요.</p><h3>예정 처리 항목</h3><p>회원 계정명, 비밀번호(암호화 저장), 이메일 주소, 구독 및 결제 정보, 서비스 이용 기록, 고객이 제출한 견적 정보와 STL 파일 관련 정보</p><h3>정식 오픈 전 확정할 내용</h3><p>개인정보 처리 목적과 항목, 보유·이용 기간, 파기 방법, 처리 위탁 업체, 정보주체 권리 행사 방법, 개인정보 보호책임자 연락처를 명시할 예정이에요.</p><div class="notice-box">실제 운영 시점에는 법령과 실제 데이터 흐름에 맞는 개인정보처리방침을 게시해야 해요. 이 화면은 확정된 법률 문서가 아니에요.</div>'}
};
document.querySelectorAll("[data-modal]").forEach(button=>button.addEventListener("click",()=>{const data=modalCopy[button.dataset.modal];if(!data||!modal)return;modalTitle.textContent=data.title;modalContent.innerHTML=data.html;modal.showModal();}));
document.querySelectorAll(".modal-close").forEach(button=>button.addEventListener("click",()=>modal?.close()));
modal?.addEventListener("click",event=>{if(event.target===modal)modal.close();});
const demoPrice=document.querySelector(".demo-price");
if(demoPrice){const prices=["18,600","21,400","17,900","19,200"];let index=0;window.setInterval(()=>{index=(index+1)%prices.length;demoPrice.innerHTML=prices[index]+"<span>원</span>";},3200);}

// A FAQ answer stays open on its own; opening another closes the previous one.
const faqItems=[...document.querySelectorAll(".faq-item")];
faqItems.forEach(item=>item.addEventListener("toggle",()=>{
  if(!item.open)return;
  faqItems.forEach(other=>{if(other!==item)other.open=false;});
}));
// Reveal one content group at a time as each full-screen section enters view.
const revealObserver=new IntersectionObserver(entries=>{
  entries.forEach(entry=>{
    if(!entry.isIntersecting)return;
    const inner=entry.target.querySelector(".section-inner");
    if(inner){inner.classList.remove("is-entering");void inner.offsetWidth;inner.classList.add("is-entering");}
  });
},{root:document.querySelector("#pageScroll"),threshold:.22});
document.querySelectorAll(".snap-section").forEach(section=>revealObserver.observe(section));
