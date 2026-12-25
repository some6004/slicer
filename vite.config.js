import { defineConfig } from "vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        experience: fileURLToPath(new URL("./experience/index.html", import.meta.url)),
        experienceAdmin: fileURLToPath(new URL("./experience/admin/index.html", import.meta.url)),
        subscribe: fileURLToPath(new URL("./subscribe/index.html", import.meta.url)),
        subscribeComplete: fileURLToPath(new URL("./subscribe/complete/index.html", import.meta.url)),
        subscribeFail: fileURLToPath(new URL("./subscribe/fail/index.html", import.meta.url)),
        operator: fileURLToPath(new URL("./operator/index.html", import.meta.url)),
        devQuote: fileURLToPath(new URL("./dev/quote/index.html", import.meta.url)),
        devAdmin: fileURLToPath(new URL("./dev/admin/index.html", import.meta.url)),
        operatorAdmin: fileURLToPath(new URL("./admin/index.html", import.meta.url)),
        community: fileURLToPath(new URL("./community/index.html", import.meta.url)),
        communityIndustry: fileURLToPath(new URL("./community/industry/index.html", import.meta.url)),
        tenant: fileURLToPath(new URL("./tenant/index.html", import.meta.url)),
        tenantAdmin: fileURLToPath(new URL("./tenant/admin/index.html", import.meta.url)),
      },
    },
  },
});
