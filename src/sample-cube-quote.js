// The sample uses the same material/hour/setup/minimum and 100-won rounding policy as customer quotes.
const rateIds={PLA:"ratePLA",PETG:"ratePETG",ABS:"rateABS","PLA-CF":"ratePLACF",TPU:"rateTPU"};
const rate=id=>Math.max(0,Number(document.getElementById(id)?.value)||0);
export function sampleMaterialEnabled(material){return !!document.getElementById(rateIds[material])?.closest(".material-rate-row")?.querySelector('input[type=checkbox]')?.checked;}
export function formatCubeQuote(data,material){
 if(Number(data.sizeMm)!==100)throw Error("서버에서 100mm 큐브가 아닌 모델을 반환했습니다.");
 const grams=Number(data.grams),seconds=Number(data.seconds);
 if(!(grams>0)||!(seconds>0))throw Error("슬라이싱 결과를 확인해 주세요.");
 const supportGrams=Math.max(0,Number(data.supportGrams)||0);
 const raw=grams*rate(rateIds[material])+seconds/3600*rate("machineRate")+rate("setupFee")+(supportGrams>0?rate("supportBaseFee")+supportGrams*rate("supportRate"):0);
 const total=Math.max(rate("minimumFee"),Math.ceil(raw/100)*100);
 const n=Math.round(seconds),h=Math.floor(n/3600),m=Math.floor(n%3600/60),s=n%60;
 const duration=[h?h+"시간":"",m?m+"분":"",s||(!h&&!m)?s+"초":""].filter(Boolean).join(" ");
 return "서버 실제 결과 · "+data.printer+" · 100 × 100 × 100 mm · 재료 "+grams.toFixed(2)+"g · 출력 "+duration+" · 예상 견적 "+new Intl.NumberFormat("ko-KR").format(total)+"원 · "+(data.engine||"OrcaSlicer")+" · 서버 "+((data.serverDurationMs||0)/1000).toFixed(1)+"초";
}
