import { mkdir, copyFile } from "node:fs/promises";

const source = new URL("../dist/experience/admin/index.html", import.meta.url);
for (const path of ["../dist/dev/admin/index.html", "../dist/tenant/admin/index.html"]) {
  const destination = new URL(path, import.meta.url);
  await mkdir(new URL("./", destination), { recursive: true });
  await copyFile(source, destination);
}
console.log("[admin] Development, experience, and tenant admin routes now use the same built HTML.");
