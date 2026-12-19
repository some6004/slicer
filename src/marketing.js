const featureContent = {
slicing:{icon:"◈",kicker:"SLICE-BASED ESTIMATION",title:"OrcaSlicer와 실제 장비 프로파일로 계산해요.",text:"OrcaSlicer 슬라이싱 엔진에 실제 사업장에서 사용하는 프린터·노즐·출력 프로파일 설정을 적용해 모델을 슬라이싱해요. 생성된 G-code를 분석해 재료 사용량과 예상 출력 시간을 산출하고, 이를 견적에 반영해요.",tags:["OrcaSlicer 엔진","실제 장비 프로파일","G-code 출력 데이터"]},
cost:{icon:"◎",kicker:"REALISTIC COST FACTORS",title:"여러 비용 요소를 함께 반영해요.",text:"기본 작업비, 소재 종류와 사용 무게, 출력 시간, 출력 난이도, 서포트 생성량과 제거 작업 등 다양한 항목을 반영해요. 사업 운영에서 놓치기 쉬운 작업 비용까지 견적에 담을 수 있어요.",tags:["기본요금","소재·무게","출력시간·난이도","서포트"]},
price:{icon:"₩",kicker:"OWNER CONTROL",title:"사업주님이 단가를 직접 정해요.",text:"소재별 재료 단가와 장비 사용료, 기본 작업비, 최소 견적, 서포트 제거 비용 등을 항목별로 수정할 수 있어요. 미리 설정된 표준 금액을 실제 장비와 재료 원가, 운영 방식에 맞게 조정하면 돼요.",tags:["항목별 단가","표준값 제공","직접 수정"]},
model:{icon:"◇",kicker:"CUSTOMER MODEL CONTROL",title:"고객이 모델 방향과 크기를 조정해요.",text:"고객이 3D 화면에서 모델을 회전하고 출력 방향을 선택할 수 있어요. 필요한 경우 가로·세로·높이를 직접 조절하고, 변경된 모델 크기를 확인한 뒤 견적을 다시 계산할 수 있도록 만들었어요.",tags:["방향 변경","크기 조절","실시간 미리보기"]},
split:{icon:"⌗",kicker:"MODEL SPLITTING",title:"큰 모델은 고객이 직접 분할해요.",text:"출력 장비의 베드 크기보다 큰 모델도 고객이 견적 페이지에서 직접 분할할 수 있어요. 분할 위치와 방향을 확인해 모델을 여러 부품으로 나눈 뒤, 분할한 상태 그대로 견적을 요청할 수 있어요. 큰 모델이라도 고객이 별도로 파일을 편집하거나 사업주님께 분할을 요청하지 않고 직접 견적을 접수할 수 있어요.",tags:["대형 모델","분할 위치 선택","부품별 출력"]},
order:{icon:"▤",kicker:"ORDER MANAGEMENT",title:"견적과 주문을 관리자 화면에서 확인해요.",text:"고객이 견적을 확정하면 주문 내용을 관리자 페이지에서 확인할 수 있어요. 고객이 올린 STL 파일은 관리자 이메일로 전달하는 방식으로 구성해, 모델 파일을 다시 요청하거나 채팅방에서 찾는 수고를 줄였어요.",tags:["관리자 페이지","주문 내역","STL 이메일 전달"]},
premium:{icon:"✧",kicker:"PREMIUM SERVICE",title:"새 주문 알림과 견적서 출력까지 지원해요.",text:"프리미엄 구독에는 새 견적이 접수됐을 때 사업주님께 문자 알림을 보내는 기능을 제공할 예정이에요. 고객이 견적서를 직접 출력하는 기능과 회사 로고·기본 사업자 정보를 표시하는 설정도 함께 준비하고 있어요.",tags:["문자 알림","고객용 견적서","회사 로고·정보"]}
};
const highlightTerms = ["분할한 모델","견적을 요청","견적을 접수","OrcaSlicer","G-code","실제 슬라이싱","슬라이싱 엔진","재료 사용량","출력 시간","출력 프로파일","프린터·노즐","레이어 높이","서포트 제거 비용","서포트 생성량","기본 작업비","장비 사용료","최소 견적","소재별 재료 단가","항목별 금액","직접 조정","가로·세로·높이","출력 방향","모델 크기","분할 기능","분할 위치","각 부품","관리자 페이지","STL 파일","관리자 이메일","문자 알림","견적서 PDF","견적서","거래명세서","프리미엄 구독","베이직","프리미엄","전용 URL","iframe","웹브라우저","별도 프로그램","오픈마켓","주문 및 결제 알림"];
function emphasizeText(element){
  if(!element)return;
  const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT,{acceptNode(node){return node.parentElement?.closest("strong,b,em,script,style")?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;}});
  const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
  const pattern=new RegExp(highlightTerms.sort((a,b)=>b.length-a.length).join("|"),"gi");
  nodes.forEach(node=>{const value=node.nodeValue;if(!pattern.test(value)){pattern.lastIndex=0;return;}pattern.lastIndex=0;const fragment=document.createDocumentFragment();let last=0,match;while((match=pattern.exec(value))){if(match.index>last)fragment.append(value.slice(last,match.index));const strong=document.createElement("strong");strong.textContent=match[0];fragment.append(strong);last=match.index+match[0].length;}if(last<value.length)fragment.append(value.slice(last));node.replaceWith(fragment);});
}
document.querySelectorAll(".faq-item summary,.faq-item p").forEach(emphasizeText);
const tabs=[...document.querySelectorAll(".feature-tab")];
const refs={icon:document.querySelector("#featureIcon"),kicker:document.querySelector("#featureKicker"),title:document.querySelector("#featureTitle"),text:document.querySelector("#featureText"),tags:document.querySelector("#featureTags")};
function setFeature(key){
 const item=featureContent[key];
 if(!item)return;
 const detail=document.querySelector(".feature-detail");
 const detailChildren=detail?[...detail.children]:[];
 detailChildren.forEach(el=>el.classList.remove("is-feature-revealing"));
 if(detail)void detail.offsetWidth;
 tabs.forEach(tab=>{
   const active=tab.dataset.feature===key;
   tab.classList.toggle("active",active);
   tab.setAttribute("aria-selected",String(active));
 });
 refs.icon.textContent=item.icon;
 refs.kicker.textContent=item.kicker;
 refs.title.textContent=item.title;
 refs.text.textContent=item.text;
 emphasizeText(refs.text);
 emphasizeText(refs.title);
 refs.tags.replaceChildren(...item.tags.map(label=>{
   const tag=document.createElement("span");
   tag.textContent=label;
   return tag;
 }));
 detailChildren.forEach((el,index)=>{
   void el.offsetWidth;
   el.classList.add("is-feature-revealing");
 });
}
tabs.forEach(tab=>tab.addEventListener("click",()=>setFeature(tab.dataset.feature)));
const scroller=document.querySelector("#pageScroll");
document.querySelectorAll("[data-scroll]").forEach(link=>link.addEventListener("click",event=>{const target=document.querySelector(link.dataset.scroll);if(!target||!scroller)return;event.preventDefault();target.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});history.replaceState(null,"",link.dataset.scroll);}));
const modal=document.querySelector("#siteModal"),modalTitle=document.querySelector("#modalTitle"),modalContent=document.querySelector("#modalContent");
const modalCopy={"payment":{"title":"결제 및 환불 안내","html":"<p><b>오픈 기념 요금:</b> 베이직은 첫 달 29,000원(정상가 월 49,000원), 프리미엄은 첫 달 49,000원(정상가 월 99,000원)입니다. 첫 달 특별가 적용 기간이 끝나면 다음 결제일부터 해당 요금제 정상가로 자동결제됩니다.</p>\n<h3>1. 프리미엄 7일 체험권</h3><p>오픈 기념 프리미엄 7일 체험권은 1,000원이며, 결제 후 7일 이용 기간이 끝나면 자동 해지됩니다. 체험권은 자동결제되지 않으며, 7일 이후 추가 요금이 청구되지 않습니다. 계속 이용하려면 별도로 유료 요금제를 신청해야 합니다.</p>\n<h3>2. 결제와 정기구독</h3><p>베이직·프리미엄 월 구독은 첫 달 특별가로 시작하고, 다음 결제일부터 각 요금제 정상가가 매월 자동결제됩니다. 최초·다음 결제일, 총 결제금액, 부가세 포함 여부와 결제수단은 결제 전에 확인할 수 있도록 표시합니다.</p>\n<h3>3. 요금제 변경 및 해지</h3><p>회원은 관리자 페이지 또는 고객센터를 통해 구독 해지를 신청할 수 있습니다. 해지 신청 후 다음 결제일부터 자동 결제가 중단되는 것을 원칙으로 하며, 이미 결제된 기간의 이용 종료일과 요금제 변경 적용일은 신청 화면에서 안내합니다.</p>\n<h3>3. 청약철회와 환불</h3><p>환불은 전자상거래 등에서의 소비자보호에 관한 법률 등 관계 법령과 실제 서비스 제공·이용 내역에 따라 처리합니다. 디지털 서비스의 청약철회 제한은 법령상 요건과 사전 고지·동의를 갖춘 경우에만 적용합니다. 서비스 장애로 유료 기능을 정상적으로 이용하지 못한 경우에는 장애 기간과 귀책 사유를 확인해 합리적으로 조치합니다.</p>\n<h3>4. 환불 신청</h3><p>가입 이메일과 계정명을 기재해 고객센터로 신청하시기 바랍니다. 결제 내역과 이용 여부를 확인한 뒤 처리 결과를 안내합니다. 카드사·결제대행사의 처리 일정에 따라 실제 환급 시점은 달라질 수 있습니다.</p>\n<div class=\"notice-box\"><b>정식 오픈 전 확정:</b> 결제대행사, 판매가격, 부가세 표시, 고객센터 연락처, 환불 접수 주소와 상세 처리 기준을 실제 운영 내용에 맞게 입력해야 합니다.</div>"},"signup":{"title":"회원가입 및 서비스 이용 안내","html":"<h3>1. 가입 절차</h3><p>구독신청 화면에서 요금제를 선택하고 관리자 계정명, 비밀번호, 이메일 주소를 입력합니다. 결제수단과 금액을 확인한 뒤 결제를 완료하면 계정을 생성하고 전용 견적 페이지와 관리자 페이지를 발급하는 방식으로 운영합니다.</p>\n<h3>2. 전용 주소</h3><p>계정명이 printlab이면 고객용 견적 페이지는 <b>printlab.서비스도메인</b>, 관리자 페이지는 <b>printlab.서비스도메인/admin</b> 형태로 제공합니다. 실제 도메인과 주소 형식은 서비스 오픈 시 확정합니다.</p>\n<h3>3. 가입 후 설정</h3><p>관리자 페이지에서 회사명, 로고, 연락처 등 사업장 정보를 입력하고 기본 견적 단가를 실제 장비와 재료 원가에 맞게 조정합니다. 프리미엄 기능은 해당 요금제 가입 상태에서 사용할 수 있습니다.</p>\n<h3>4. 계정 보안</h3><p>계정과 비밀번호는 회원이 안전하게 관리해야 합니다. 비밀번호를 타인과 공유하지 말고 무단 사용이 의심되면 고객센터에 알려 주시기 바랍니다. 비밀번호는 원문이 아닌 안전한 암호화·해시 방식으로 저장하도록 운영합니다.</p>\n<h3>5. 계정명과 이용 제한</h3><p>계정명은 중복될 수 없고 타인의 권리를 침해하거나 서비스 운영을 방해하는 문자열은 사용할 수 없습니다. 허위 정보, 불법 콘텐츠, 악성 파일을 등록하거나 시스템에 과도한 부하를 주는 행위는 제한할 수 있습니다.</p>"},"business":{"title":"서비스 운영 사업자 정보","html":"<p>아래 정보는 운영 사업자가 확정된 뒤 실제 정보로 입력해야 하는 공개 항목입니다. 확인되지 않은 사업자 정보를 임의로 기재하지 않았어요.</p>\n<dl class=\"business-info-list\"><dt>상호</dt><dd>[상호 입력]</dd><dt>대표자</dt><dd>[대표자 성명 입력]</dd><dt>사업자등록번호</dt><dd>[사업자등록번호 입력]</dd><dt>통신판매업 신고번호</dt><dd>[해당 시 신고번호 입력]</dd><dt>사업장 주소</dt><dd>[사업장 주소 입력]</dd><dt>대표 전화</dt><dd>[고객 문의 전화번호 입력]</dd><dt>이메일</dt><dd>[고객 문의 이메일 입력]</dd><dt>개인정보 보호책임자</dt><dd>[성명 및 연락처 입력]</dd></dl>\n<div class=\"notice-box\">정식 유료 서비스 개시 전 실제 사업자등록 정보와 일치하도록 입력하고 고객이 쉽게 확인할 수 있도록 공개해야 합니다.</div>"},"terms":{"title":"SLICER 서비스 이용약관","html":"<p><b>시행일:</b> [정식 시행일 입력]　<b>운영자:</b> [운영 사업자명 입력]</p>\n<h3>제1조 목적</h3><p>이 약관은 운영자가 제공하는 SLICER 3D 프린팅 자동견적 서비스의 이용 조건과 절차, 회원과 운영자의 권리·의무 및 책임사항을 정합니다.</p>\n<h3>제2조 용어</h3><p>① 서비스는 3D 모델 업로드, 슬라이싱 기반 견적 산출, 고객용 견적 페이지, 주문 관리와 관리자 페이지를 말합니다. ② 회원은 계정을 생성해 서비스를 이용하는 사업자 또는 개인입니다. ③ 고객은 회원의 견적 페이지에서 견적·주문을 요청하는 사람입니다. ④ 구독은 정해진 기간 동안 유료 기능을 이용하기 위해 요금을 결제하는 것을 말합니다.</p>\n<h3>제3조 약관의 게시와 변경</h3><p>운영자는 약관을 서비스 화면에 게시합니다. 법령을 위반하지 않는 범위에서 변경할 수 있으며, 회원에게 불리하거나 중요한 변경은 적용일과 사유를 명시해 사전에 공지하고 필요한 경우 개별 통지합니다. 회원은 변경에 동의하지 않으면 적용일 전까지 계약을 해지할 수 있습니다.</p>\n<h3>제4조 서비스 제공</h3><p>운영자는 계정, 전용 견적 페이지, 관리자 페이지와 선택한 요금제에 포함된 기능을 제공합니다. 기능 범위와 이용 한도는 요금제 안내에 표시합니다. 점검, 장애, 통신망 문제 등 불가피한 사유가 있으면 서비스가 일시 중단될 수 있으며 가능한 경우 사전에 안내합니다.</p>\n<h3>제5조 회원가입과 계정 관리</h3><p>회원은 정확한 정보를 입력해야 합니다. 계정과 인증정보의 관리 책임은 회원에게 있으며 도용이나 무단 이용을 알게 된 경우 지체 없이 운영자에게 알려야 합니다. 계정을 타인에게 양도·대여하거나 재판매할 수 없습니다.</p>\n<h3>제6조 구독 요금과 결제</h3><p>요금, 결제 주기, 자동결제 여부와 제공 기능은 결제 화면에 표시합니다. 회원은 결제 전에 이를 확인하고 동의해야 합니다. 요금 변경은 사전 공지하며 기존 구독에 대한 적용 시점과 해지 방법을 함께 안내합니다. 결제 실패 시 유료 기능이 제한될 수 있습니다.</p>\n<h3>제7조 해지와 환불</h3><p>회원은 안내된 절차에 따라 다음 결제의 해지를 신청할 수 있습니다. 이미 결제된 이용기간의 종료, 중도 해지 및 환불은 결제 시 고지한 정책과 관계 법령에 따릅니다. 이 약관은 법령상 보장되는 청약철회·환불 권리를 제한하지 않습니다.</p>\n<h3>제8조 견적과 주문의 성격</h3><p>산출 금액은 회원이 설정한 단가, 입력 모델, 선택 옵션과 슬라이싱 결과 등을 바탕으로 계산한 참고 견적입니다. 실제 제작 가능 여부, 후가공·배송 등 별도 비용, 최종 판매가격과 주문 수락 여부는 회원이 확인하고 결정해야 합니다. 운영자는 회원과 회원 고객 사이의 출력대행 계약 당사자가 아니며, 별도 결제 기능이 명시적으로 제공되지 않는 한 고객 결제를 대신 수납하지 않습니다.</p>\n<h3>제9조 회원의 의무</h3><p>회원은 관련 법령과 약관을 준수하고 견적 단가·사업자 정보·고객 안내를 정확하게 관리해야 합니다. 타인의 지식재산권이나 개인정보를 침해하는 파일, 불법 제작을 위한 파일을 등록해서는 안 됩니다. 업로드한 파일을 이용할 권한을 확보해야 합니다.</p>\n<h3>제10조 업로드 콘텐츠와 데이터</h3><p>회원과 고객이 올린 모델 파일·이미지·주문 정보의 권리는 원칙적으로 해당 권리자에게 있습니다. 운영자는 서비스 제공, 보안, 백업과 장애 대응에 필요한 범위에서 데이터를 처리합니다. 중요한 원본 파일은 회원도 별도로 보관해야 합니다.</p>\n<h3>제11조 지식재산권</h3><p>서비스 소프트웨어, 화면 구성, 상표와 운영 콘텐츠의 권리는 운영자 또는 정당한 권리자에게 있습니다. 회원은 서비스 이용 권한만 가지며 무단 복제·역설계·재판매·배포를 할 수 없습니다. 오픈소스 구성요소는 각 라이선스 조건을 따릅니다.</p>\n<h3>제12조 이용 제한</h3><p>보안 위협, 불법 이용, 타인 권리 침해, 요금 미납, 시스템 장애 유발 등 정당한 사유가 있으면 사전 통지 후 이용을 제한할 수 있습니다. 긴급한 보안 사유가 있으면 우선 제한한 뒤 지체 없이 사유를 안내합니다. 회원은 고객센터를 통해 이의를 제기할 수 있습니다.</p>\n<h3>제13조 서비스 변경과 종료</h3><p>운영자는 기술적·사업적 필요에 따라 기능을 개선하거나 변경할 수 있습니다. 유료 서비스의 중요한 변경 또는 종료는 합리적인 기간을 두고 공지하며 미사용 유료 기간은 관계 법령과 결제 정책에 따라 처리합니다.</p>\n<h3>제14조 책임</h3><p>운영자는 고의 또는 과실로 법령상 책임을 부담하는 경우 책임을 져요. 회원의 설정 오류, 부정확한 모델·옵션 정보, 회원과 고객 사이의 거래, 회원 장비·재료·출력 품질 등 운영자의 귀책이 아닌 사유로 발생한 손해는 운영자가 책임지지 않습니다. 천재지변과 통신사업자 장애 등 통제할 수 없는 사유에 대해서는 법령이 허용하는 범위에서 책임을 제한할 수 있습니다. 본 조항은 강행법규상 권리를 제한하지 않습니다.</p>\n<h3>제15조 개인정보 보호</h3><p>개인정보 처리의 구체적인 사항은 별도의 개인정보처리방침에 따릅니다.</p>\n<h3>제16조 통지</h3><p>서비스 공지, 가입 이메일 또는 관리자 페이지를 통해 회원에게 통지할 수 있습니다. 회원은 연락처를 최신 상태로 유지해야 합니다.</p>\n<h3>제17조 분쟁과 준거법</h3><p>분쟁은 당사자 간 협의로 해결하도록 노력합니다. 협의가 이루어지지 않으면 대한민국 법령을 적용하며 관할 법원은 민사소송법 등 관계 법령에 따라 정합니다.</p>\n<div class=\"notice-box\">정식 시행 전 운영 사업자 정보, 실제 기능·데이터 흐름, 결제·해지 절차와 제공 범위를 최종 대조해야 합니다. 법령상 무효인 면책이나 권리 제한은 적용되지 않습니다.</div>"},"privacy":{"title":"개인정보처리방침","html":"<p><b>시행일:</b> [정식 시행일 입력]　<b>개인정보처리자:</b> [운영 사업자명 입력]</p><p>운영자는 개인정보 보호법 등 관계 법령을 준수하며 SLICER 이용자의 개인정보를 다음과 같이 처리합니다.</p>\n<h3>1. 처리 목적과 항목</h3><p><b>회원 가입·관리:</b> 관리자 계정명, 비밀번호 해시값, 이메일 주소를 회원 식별, 로그인, 계정 보호와 공지 전달에 이용합니다.<br><b>구독·결제:</b> 요금제, 결제·환불 내역, 결제 식별정보를 구독 제공과 정산에 이용합니다. 카드정보는 결제대행사가 직접 처리하도록 구성하고 운영자가 전체 카드번호를 저장하지 않는 것을 원칙으로 합니다.<br><b>견적·주문:</b> 고객이 입력한 이름·연락처·이메일(실제 입력 항목에 한함), 모델 파일, 출력 옵션, 견적·주문 내용을 견적 전달과 주문 관리에 이용합니다.<br><b>문의·보안:</b> 문의 내용, 접속기록, IP 주소, 기기·브라우저와 오류 기록을 문의 응대와 부정 이용 방지에 이용합니다.</p>\n<h3>2. 보유 및 이용 기간</h3><p>회원정보는 회원 탈퇴 시까지 보유하는 것을 원칙으로 합니다. 다만 관계 법령에 따라 보존할 필요가 있으면 해당 기간 별도 보관합니다. 전자상거래법상 계약·청약철회, 대금결제·재화 공급 기록은 통상 5년, 소비자 불만·분쟁 처리 기록은 3년, 표시·광고 기록은 6개월 보존 기준을 적용합니다. 실제 서비스 유형에 따라 적용 법령과 기간을 최종 확인합니다.</p>\n<h3>3. 제3자 제공</h3><p>운영자는 원칙적으로 개인정보를 외부에 제공하지 않습니다. 법령상 근거가 있거나 별도 동의를 받은 경우에만 제공합니다. 회원이 고객에게 견적·주문 정보를 전달하는 기능을 이용하면 해당 기능에 필요한 범위에서 회원이 지정한 수신처로 전송될 수 있습니다.</p>\n<h3>4. 처리업무 위탁</h3><p>클라우드 호스팅·데이터베이스·이메일·문자 발송·결제대행 업체에 처리를 위탁할 수 있습니다. 실제 위탁업체가 확정되면 업체명, 위탁 업무와 보유기간을 공개합니다. 확정되지 않은 업체명은 임의로 기재하지 않으며 위탁 계약 시 안전조치와 감독 절차를 마련합니다.</p>\n<h3>5. 국외 이전</h3><p>해외 리전이나 국외 사업자를 통해 개인정보가 국외 처리·보관되는 경우 이전 국가·시기·방법·항목·목적·수령자·보유기간과 거부 방법 등 법령상 고지 사항을 실제 구성에 맞게 공개하고 필요한 절차를 이행합니다.</p>\n<h3>6. 정보주체 권리</h3><p>정보주체는 개인정보 열람, 정정, 삭제, 처리정지와 동의 철회를 요청할 수 있습니다. [개인정보 문의 이메일]로 접수하면 본인 확인 후 관계 법령에 따라 처리합니다. 법령상 보존 의무가 있는 정보는 해당 기간 삭제가 제한될 수 있습니다.</p>\n<h3>7. 파기</h3><p>보유기간이 지나거나 처리 목적이 달성된 개인정보는 지체 없이 파기합니다. 전자 파일은 복구할 수 없도록 삭제하고 종이 문서는 분쇄 또는 소각합니다. 법령상 별도 보관 정보는 다른 정보와 분리해 보관합니다.</p>\n<h3>8. 안전성 확보조치</h3><p>접근 권한 관리, 비밀번호의 안전한 저장, 전송 구간 암호화, 접속기록 관리, 보안 업데이트, 백업과 복구 절차 등 서비스 규모에 맞는 보호조치를 적용합니다.</p>\n<h3>9. 쿠키와 이용기록</h3><p>로그인 유지와 서비스 품질 개선을 위해 쿠키 또는 유사 기술을 사용할 수 있습니다. 브라우저 설정에서 쿠키 저장을 거부할 수 있으며 이 경우 일부 기능이 제한될 수 있습니다. 분석·광고 도구를 도입하면 목적과 거부 방법을 추가 안내합니다.</p>\n<h3>10. 개인정보 보호책임자</h3><p>성명: [성명 입력]<br>이메일: [개인정보 문의 이메일 입력]<br>전화: [연락처 입력]<br>주소: [사업장 주소 입력]</p>\n<h3>11. 권익침해 구제</h3><p>개인정보침해신고센터(privacy.kisa.or.kr, 118), 개인정보분쟁조정위원회(www.kopico.go.kr) 등 관계 기관에 상담·구제를 신청할 수 있습니다.</p>\n<h3>12. 변경</h3><p>법령, 서비스 기능 또는 개인정보 처리 방식이 변경되면 변경 내용과 시행일을 공지하고, 중요한 변경은 필요한 경우 별도 동의를 받아요.</p>\n<div class=\"notice-box\"><b>정식 오픈 전 필수 확인:</b> 실제 DB 항목, 로그 보유기간, 결제대행사, 메일·문자 발송사, 클라우드 리전, 고객 입력항목, 파일 보관·삭제 정책을 확인해 실제 처리 현황과 일치시켜야 합니다.</div>"}};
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
// Replay section reveals whenever the section enters the page scroll viewport.
const revealObserver=new IntersectionObserver(entries=>{
  entries.forEach(entry=>{
    const inner=entry.target.querySelector(".section-inner");
    if(!inner)return;
    if(entry.isIntersecting){
      inner.classList.remove("is-entering");
      void inner.offsetWidth;
      inner.classList.add("is-entering");
      const revealItems=[
        ...entry.target.querySelectorAll(".feature-list > .feature-tab, .faq-list > .faq-item")
      ];
      revealItems.forEach(item=>item.classList.remove("is-revealing"));
      void entry.target.offsetWidth;
      revealItems.forEach(item=>item.classList.add("is-revealing"));
    }else{
      inner.classList.remove("is-entering");
      entry.target.querySelectorAll(".feature-list > .feature-tab, .faq-list > .faq-item").forEach(item=>item.classList.remove("is-revealing"));
    }
  });
},{root:document.querySelector("#pageScroll"),threshold:0.01,rootMargin:"-2% 0px -2% 0px"});
document.querySelectorAll(".snap-section").forEach(section=>revealObserver.observe(section));


/* Stable one-wheel / one-step interaction for the process section. */
const processSection=document.querySelector("#process");
const processSteps=[...document.querySelectorAll("[data-process-step]")];
const processProgress=[...document.querySelectorAll(".process-progress-track i")];
const processCounter=document.querySelector(".process-progress-count");
const processHelpModal=document.querySelector("#processHelpModal");
let currentProcessStep=0;
let processWheelLocked=false;
let processWasAligned=false;
function showProcessStep(index){
  currentProcessStep=Math.max(0,Math.min(2,index));
  processSteps.forEach((step,i)=>{
    const active=i===currentProcessStep;
    step.classList.toggle("is-active",active);
    step.setAttribute("aria-hidden",String(!active));
  });
  processProgress.forEach((item,i)=>item.classList.toggle("is-active",i<=currentProcessStep));
  if(processCounter)processCounter.innerHTML="0"+(currentProcessStep+1)+' <i>/ 03</i>';
}
const processGuides=[
 {title:"STL 파일 업로드",lead:"출력할 3D 모델 파일을 등록하는 단계예요.",detail:"<p>고객은 STL 파일을 선택하거나 업로드 영역에 끌어다 놓으면 돼요.</p><ul><li>여러 STL 파일을 한 번에 올릴 수 있어요.</li><li>업로드 후 3D 미리보기에서 모델을 회전하고 크기를 확인해요.</li><li>장비의 출력 가능 크기를 벗어나는 모델은 견적 전에 확인할 수 있어요.</li></ul>"},
 {title:"출력 조건 선택",lead:"원하는 제작 조건을 간단히 설정해요.",detail:"<p>소재와 색상, 내부 밀도, 레이어 높이, 서포트 및 수량을 선택해요.</p><ul><li>기본 추천값을 그대로 사용해도 돼요.</li><li>조건을 변경하면 실제 슬라이싱 결과와 예상 비용에 반영돼요.</li><li>소재 단가와 장비 사용료는 사업주님이 설정한 값을 사용해요.</li></ul>"},
 {title:"견적 확인",lead:"모델별 금액과 전체 예상 금액을 확인해요.",detail:"<p><b>견적 확인</b>을 누르면 실제 슬라이싱 결과를 바탕으로 예상 금액을 계산해요.</p><ul><li>여러 모델의 개별 견적과 합계를 확인할 수 있어요.</li><li>필요하지 않은 모델은 견적에서 제외할 수 있어요.</li><li>고객 정보를 입력하면 주문 내용을 사업주님에게 전달할 수 있어요.</li></ul>"}
];
function openProcessHelp(index){
  const guide=processGuides[index];
  if(!guide||!processHelpModal)return;
  document.querySelector("#processHelpCounter").textContent="0"+(index+1)+" / 03";
  document.querySelector("#processHelpTitle").textContent=guide.title;
  document.querySelector("#processHelpLead").textContent=guide.lead;
  document.querySelector("#processHelpDetail").innerHTML=guide.detail;
  processHelpModal.hidden=false;
  document.body.classList.add("process-help-open");
  processHelpModal.querySelector(".howto-x")?.focus();
}
function closeProcessHelp(){
  if(!processHelpModal)return;
  processHelpModal.hidden=true;
  document.body.classList.remove("process-help-open");
}
document.querySelectorAll("[data-process-help]").forEach(button=>button.addEventListener("click",()=>openProcessHelp(Number(button.dataset.processHelp))));
document.querySelectorAll("[data-process-help-close]").forEach(button=>button.addEventListener("click",closeProcessHelp));
document.addEventListener("keydown",event=>{if(event.key==="Escape"&&processHelpModal&&!processHelpModal.hidden)closeProcessHelp();});
if(processSection&&scroller){
  const isProcessAligned=()=>{
    const sectionRect=processSection.getBoundingClientRect();
    const scrollRect=scroller.getBoundingClientRect();
    return Math.abs(sectionRect.top-scrollRect.top)<Math.max(48,scrollRect.height*.16);
  };
  scroller.addEventListener("scroll",()=>{
    const aligned=isProcessAligned();
    if(aligned&&!processWasAligned)showProcessStep(0);
    processWasAligned=aligned;
  },{passive:true});
  scroller.addEventListener("wheel",event=>{
    if(!isProcessAligned()||processHelpModal?.hidden===false||processWheelLocked||Math.abs(event.deltaY)<5)return;
    const direction=Math.sign(event.deltaY);
    if(direction>0&&currentProcessStep<2){
      event.preventDefault();
      showProcessStep(currentProcessStep+1);
    }else if(direction<0&&currentProcessStep>0){
      event.preventDefault();
      showProcessStep(currentProcessStep-1);
    }else{
      return;
    }
    processWheelLocked=true;
    window.setTimeout(()=>{processWheelLocked=false;},520);
  },{passive:false});
  // Touch swipe support for phones: consume vertical swipes while a process step can change.
  let processTouchStart=null;
  let processTouchHandled=false;
  scroller.addEventListener("touchstart",event=>{
    if(!isProcessAligned()||processHelpModal?.hidden===false||event.touches.length!==1){
      processTouchStart=null;
      return;
    }
    processTouchStart={x:event.touches[0].clientX,y:event.touches[0].clientY};
    processTouchHandled=false;
  },{passive:true});
  scroller.addEventListener("touchmove",event=>{
    if(!processTouchStart||processTouchHandled||event.touches.length!==1||!isProcessAligned()||processHelpModal?.hidden===false)return;
    const dx=event.touches[0].clientX-processTouchStart.x;
    const dy=processTouchStart.y-event.touches[0].clientY;
    if(Math.abs(dy)<36||Math.abs(dy)<Math.abs(dx)*1.2)return;
    const direction=Math.sign(dy);
    const canAdvance=direction>0&&currentProcessStep<2;
    const canGoBack=direction<0&&currentProcessStep>0;
    if(!canAdvance&&!canGoBack)return;
    event.preventDefault();
    processTouchHandled=true;
    showProcessStep(currentProcessStep+(direction>0?1:-1));
  },{passive:false});
  const resetProcessTouch=()=>{
    processTouchStart=null;
    processTouchHandled=false;
  };
  scroller.addEventListener("touchend",resetProcessTouch,{passive:true});
  scroller.addEventListener("touchcancel",resetProcessTouch,{passive:true});
}
