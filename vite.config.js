import { defineConfig } from "vite";
// Production sync passes the operator-selected DANCHU_APP_VERSION.
// Preview shows the current release version via its read-only runtime endpoint.
const requestedVersion = String(process.env.DANCHU_APP_VERSION || '1.00.01').replace(/^(?:3d-)?v/i, '');
const parts = requestedVersion.match(/^(\d{1,2})\.(\d{1,2})\.(\d{1,2})$/);
const appVersion = parts ? [String(Number(parts[1])), parts[2].padStart(2, '0'), parts[3].padStart(2, '0')].join('.') : '1.00.01';
import { fileURLToPath, URL } from "node:url";
export default defineConfig({define:{__DANCHU_APP_VERSION__:JSON.stringify(appVersion)},build:{rollupOptions:{input:{
main:fileURLToPath(new URL("./index.html",import.meta.url)),
experience:fileURLToPath(new URL("./experience/index.html",import.meta.url)),
experienceAdmin:fileURLToPath(new URL("./experience/admin/index.html",import.meta.url)),
subscribe:fileURLToPath(new URL("./subscribe/index.html",import.meta.url)),
subscribeComplete:fileURLToPath(new URL("./subscribe/complete/index.html",import.meta.url)),
subscribeFail:fileURLToPath(new URL("./subscribe/fail/index.html",import.meta.url)),
devQuote:fileURLToPath(new URL("./dev/quote/index.html",import.meta.url)),
operatorAdmin:fileURLToPath(new URL("./admin/index.html",import.meta.url)),
community:fileURLToPath(new URL("./community/index.html",import.meta.url)),
communityIndustry:fileURLToPath(new URL("./community/industry/index.html",import.meta.url)),
tenant:fileURLToPath(new URL("./tenant/index.html",import.meta.url)),
}}}});
