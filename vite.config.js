import { defineConfig } from "vite";
import { execFileSync } from "node:child_process";
import packageJson from "./package.json" with { type: "json" };

const commitId = process.env.VERCEL_GIT_COMMIT_SHA || (() => { try { return execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(); } catch { return "local"; } })();
const appVersion = (process.env.DANCHU_APP_VERSION || `${packageJson.version}+${commitId.slice(0, 7)}`).replace(/^v/i, "");
import { fileURLToPath, URL } from "node:url";
export default defineConfig({define:{__DANCHU_APP_VERSION__:JSON.stringify(appVersion)},build:{rollupOptions:{input:{
main:fileURLToPath(new URL("./index.html",import.meta.url)),
experience:fileURLToPath(new URL("./experience/index.html",import.meta.url)),
experienceAdmin:fileURLToPath(new URL("./experience/admin/index.html",import.meta.url)),
subscribe:fileURLToPath(new URL("./subscribe/index.html",import.meta.url)),
subscribeComplete:fileURLToPath(new URL("./subscribe/complete/index.html",import.meta.url)),
subscribeFail:fileURLToPath(new URL("./subscribe/fail/index.html",import.meta.url)),
devQuote:fileURLToPath(new URL("./dev/quote/index.html",import.meta.url)),
devAdmin:fileURLToPath(new URL("./dev/admin/index.html",import.meta.url)),
operatorAdmin:fileURLToPath(new URL("./admin/index.html",import.meta.url)),
community:fileURLToPath(new URL("./community/index.html",import.meta.url)),
communityIndustry:fileURLToPath(new URL("./community/industry/index.html",import.meta.url)),
tenant:fileURLToPath(new URL("./tenant/index.html",import.meta.url)),
tenantAdmin:fileURLToPath(new URL("./tenant/admin/index.html",import.meta.url))
}}}});
