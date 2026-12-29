import { defineConfig } from "vite";
// Static build fallback; the deployed release metadata is resolved at runtime.
const requestedVersion = String(process.env.DANCHU_APP_VERSION || '1.00.08').replace(/^(?:3d-)?v/i, '');
const parts = requestedVersion.match(/^(\d{1,2})\.(\d{1,2})\.(\d{1,2})$/);
const appVersion = parts ? [String(Number(parts[1])), parts[2].padStart(2, '0'), parts[3].padStart(2, '0')].join('.') : '1.00.08';
import { fileURLToPath, URL } from "node:url";
// Render the fallback in HTML before the quote engine loads and refresh from the release endpoint.
const releaseVersionPlugin={
 name:"danchu-release-version",
 transformIndexHtml(html){
  if(!html.includes('id="buildVersion"'))return html;
  return html.replace('id="buildVersion">확인 중…','id="buildVersion">v'+appVersion)
   .replace('</body>', '<script>fetch("/api/tenant-admin?action=release-version",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{if(d&&d.ok&&/^v\\d{1,2}\\.\\d{2}\\.\\d{2}$/.test(d.version)){const e=document.getElementById("buildVersion");if(e)e.textContent=d.version;}}).catch(()=>{});</script></body>');
 }
};

export default defineConfig({plugins:[releaseVersionPlugin],define:{__DANCHU_APP_VERSION__:JSON.stringify(appVersion)},build:{rollupOptions:{input:{
main:fileURLToPath(new URL("./index.html",import.meta.url)),
experience:fileURLToPath(new URL("./experience/index.html",import.meta.url)),
experienceAdmin:fileURLToPath(new URL("./experience/admin/index.html",import.meta.url)),
subscribe:fileURLToPath(new URL("./subscribe/index.html",import.meta.url)),
subscribeComplete:fileURLToPath(new URL("./subscribe/complete/index.html",import.meta.url)),
subscribeFail:fileURLToPath(new URL("./subscribe/fail/index.html",import.meta.url)),
devQuote:fileURLToPath(new URL("./dev/quote/index.html",import.meta.url)),
pdfCheck:fileURLToPath(new URL("./dev/pdf-check/index.html",import.meta.url)),
operatorAdmin:fileURLToPath(new URL("./admin/index.html",import.meta.url)),
community:fileURLToPath(new URL("./community/index.html",import.meta.url)),
communityIndustry:fileURLToPath(new URL("./community/industry/index.html",import.meta.url)),
tenant:fileURLToPath(new URL("./tenant/index.html",import.meta.url)),
}}}});
