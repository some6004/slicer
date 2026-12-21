export function sharedHeader(){
 const pricingHref=location.pathname.startsWith('/subscribe')?'/#pricing':'#pricing';
 return `<header class="site-header">
 <a class="site-brand" href="/" aria-label="단추연구소 홈"><span class="brand-mark">D</span><span class="brand-word"><span class="brand-name">단추연구소</span><i>danchu lab</i><small>고객과 기업을 잇는 단추</small></span></a>
 <nav class="site-nav" aria-label="주요 메뉴"><a href="${pricingHref}" ${pricingHref==='#pricing'?'data-scroll="#pricing"':''}>요금제</a><a class="nav-try" href="/experience/">체험하기</a></nav>
 </header>`;
}
export function sharedFooter(){
 return `<footer class="site-footer"><div class="footer-brand"><span class="brand-mark small-mark">D</span><b>단추연구소</b><small>danchu lab · 고객과 기업을 잇는 단추</small></div><div class="footer-links"><button type="button" data-modal="payment">결제 및 환불 안내</button><button type="button" data-modal="signup">회원가입 안내</button><button type="button" data-modal="business">사업자 정보</button><button type="button" data-modal="terms">이용약관</button><button type="button" data-modal="privacy">개인정보처리방침</button></div><div class="footer-meta"><span>© danchu lab. All rights reserved.</span><span>3D 프린팅 출력대행 사업자를 위한 자동견적 솔루션</span></div></footer>`;
}
