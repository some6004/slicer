import { json, rpc } from "./_tenant.js";

function operatorToken(req) {
  const value = String(req.headers?.authorization || "");
  const match = value.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

export default async function handler(req, res) {
  const token = operatorToken(req);
  if (!token || token.length > 512) return json(res, 401, { ok: false, error: "OPERATOR_UNAUTHORIZED" });
  const action = String(req.query?.action || req.body?.action || "list");
  try {
    if (req.method === "GET" && action === "list") {
      const tenantId = String(req.query?.tenantId || "");
      if (!/^[0-9a-f-]{36}$/i.test(tenantId)) return json(res, 400, { ok: false, error: "INVALID_TENANT" });
      const result = await rpc("platform_operator_emergency_sessions_list", {
        p_operator_token: token,
        p_tenant_id: tenantId,
      });
      return json(res, 200, result);
    }
    if (req.method !== "POST") return json(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED" });
    const body = req.body || {};
    if (action === "issue") {
      const tenantId = String(body.tenantId || "");
      const minutes = Number(body.minutes || 60);
      const reason = String(body.reason || "운영지원").trim();
      if (!/^[0-9a-f-]{36}$/i.test(tenantId)) return json(res, 400, { ok: false, error: "INVALID_TENANT" });
      if (!Number.isInteger(minutes) || minutes < 5 || minutes > 120) return json(res, 400, { ok: false, error: "INVALID_EMERGENCY_SESSION_DURATION" });
      if (reason.length > 240) return json(res, 400, { ok: false, error: "INVALID_REASON" });
      const result = await rpc("platform_operator_emergency_session_issue", {
        p_operator_token: token,
        p_tenant_id: tenantId,
        p_minutes: minutes,
        p_reason: reason || "운영지원",
      });
      return json(res, result?.ok ? 200 : 400, result);
    }
    if (action === "revoke") {
      const sessionId = String(body.sessionId || "");
      if (!/^[0-9a-f-]{36}$/i.test(sessionId)) return json(res, 400, { ok: false, error: "INVALID_SESSION" });
      const result = await rpc("platform_operator_emergency_session_revoke", {
        p_operator_token: token,
        p_session_id: sessionId,
      });
      return json(res, result?.ok ? 200 : 404, result);
    }
    return json(res, 404, { ok: false, error: "UNKNOWN_ACTION" });
  } catch (error) {
    const message = String(error?.message || "");
    const code = message.includes("OPERATOR_UNAUTHORIZED") ? "OPERATOR_UNAUTHORIZED"
      : message.includes("TENANT_NOT_FOUND") ? "TENANT_NOT_FOUND"
      : message.includes("INVALID_EMERGENCY_SESSION_DURATION") ? "INVALID_EMERGENCY_SESSION_DURATION"
      : "REQUEST_FAILED";
    return json(res, code === "OPERATOR_UNAUTHORIZED" ? 401 : 400, { ok: false, error: code });
  }
}
