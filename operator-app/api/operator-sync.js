import { rpc, json } from "./_tenant.js";

const PROJECT_ID = "prj_CgIPThllK03HbPlARsdsQnXpB2fE";
const TEAM_ID = "team_JhwHO0hq9hBosF0c6mDphhlv";

async function authorize(req) {
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return false;
  try {
    await rpc("platform_operator_dashboard", { p_token: token });
    return true;
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  if (!["POST", "GET"].includes(req.method)) return json(res, 405, { error: "METHOD_NOT_ALLOWED" });
  if (!(await authorize(req))) return json(res, 401, { error: "OPERATOR_UNAUTHORIZED" });

  const vercelToken = process.env.VERCEL_TOKEN;
  if (!vercelToken) return json(res, 503, { error: "VERCEL_TOKEN_NOT_CONFIGURED", message: "Vercel 운영 배포 권한이 아직 연결되지 않았습니다. Vercel 프로젝트 환경변수에 VERCEL_TOKEN을 설정해야 합니다." });

  const headers = { Authorization: "Bearer " + vercelToken, "Content-Type": "application/json" };
  try {
    if (req.method === "POST") {
      const action = String(req.body?.action || "start");
      if (action !== "start") return json(res, 400, { error: "INVALID_ACTION" });
      const version = String(req.body?.version || "").trim();
      if (!/^[0-9A-Za-z][0-9A-Za-z._-]{0,31}$/.test(version)) return json(res, 400, { error: "INVALID_VERSION", message: "버전 번호를 입력해 주세요." });
      const response = await fetch("https://api.vercel.com/v13/deployments?teamId=" + TEAM_ID, {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: "slicer",
          project: PROJECT_ID,
          target: "production",
          gitSource: { type: "github", org: "some6004", repo: "slicer", ref: "danchu-dev" },
          meta: { danchuVersion: version }
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return json(res, response.status, { error: "VERCEL_DEPLOY_FAILED", message: data.error?.message || data.message || "운영 배포를 생성하지 못했습니다." });
      return json(res, 202, { ok: true, deploymentId: data.id, url: data.url, version, state: data.readyState || data.status || "INITIALIZING" });
    }

    if (req.query?.action === "history") {
      const response = await fetch("https://api.vercel.com/v6/deployments?projectId=" + PROJECT_ID + "&target=production&limit=100&teamId=" + TEAM_ID, { headers });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return json(res, response.status, { error: "VERCEL_HISTORY_FAILED", message: data.error?.message || "운영 동기화 이력을 불러오지 못했습니다." });
      const all = (data.deployments || []).filter(item => item.meta?.githubCommitRef === "danchu-dev" || item.meta?.danchuVersion).map(item => ({
        deploymentId: item.uid || item.id, createdAt: item.createdAt || item.created, state: item.readyState || item.state,
        version: item.meta?.danchuVersion || "버전 미지정", commit: String(item.meta?.githubCommitSha || "").slice(0, 8),
        url: item.url ? "https://" + item.url : ""
      }));
      const page = Math.max(1, Number.parseInt(req.query?.page || "1", 10) || 1), limit = 5, start = (page - 1) * limit;
      return json(res, 200, { ok: true, deployments: all.slice(start, start + limit), hasMore: start + limit < all.length, total: all.length, page });
    }
    if (req.query?.action === "dev-history") {
      const page = Math.max(1, Number.parseInt(req.query?.page || "1", 10) || 1);
      const response = await fetch("https://api.github.com/repos/some6004/slicer/commits?sha=danchu-dev&per_page=5&page=" + page, {
        headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }
      });
      const data = await response.json().catch(() => ([]));
      if (!response.ok || !Array.isArray(data)) return json(res, 502, { error: "GITHUB_HISTORY_FAILED", message: "개발 수정 이력을 불러오지 못했습니다." });
      const commits = data.map(item => ({ sha: String(item.sha || "").slice(0, 8), message: String(item.commit?.message || "").split("\n")[0], date: item.commit?.author?.date || item.commit?.committer?.date, author: item.commit?.author?.name || item.author?.login || "작성자 미상" }));
      return json(res, 200, { ok: true, commits, hasMore: data.length === 5, page });
    }
    if (!req.query?.deploymentId) {
      const response = await fetch("https://api.vercel.com/v9/projects/" + PROJECT_ID + "?teamId=" + TEAM_ID, { headers });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return json(res, response.status, { error: "VERCEL_POLICY_READ_FAILED", message: data.error?.message || "운영 배포 정책을 확인하지 못했습니다." });
      const rules = data.deploymentPolicy?.deploymentSources || [];
      const production = rules.find(rule => (rule.environments || []).some(env => env.type === "system" && env.target === "production"));
      const sources = production?.sources || [];
      const locked = !!production && sources.includes("rest-api") && !sources.includes("git") && !sources.includes("cli") && !sources.includes("integration") && !sources.includes("deploy-hook") && !sources.includes("v0");
      return json(res, 200, { ok: true, locked, message: locked ? "Production Git 배포가 차단된 정책입니다." : "Production 직접 배포 경로가 허용되었거나 정책을 확인할 수 없습니다." });
    }
    const deploymentId = String(req.query.deploymentId || "");
    if (!/^dpl_[A-Za-z0-9]+$/.test(deploymentId)) return json(res, 400, { error: "INVALID_DEPLOYMENT_ID" });
    const response = await fetch("https://api.vercel.com/v13/deployments/" + encodeURIComponent(deploymentId) + "?teamId=" + TEAM_ID, { headers });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return json(res, response.status, { error: "VERCEL_STATUS_FAILED", message: data.error?.message || "배포 상태를 확인하지 못했습니다." });
    return json(res, 200, { ok: true, deploymentId: data.id, url: data.url, state: data.readyState || data.status, target: data.target });
  } catch {
    return json(res, 502, { error: "VERCEL_API_UNAVAILABLE", message: "Vercel 배포 서비스에 연결하지 못했습니다." });
  }
}
