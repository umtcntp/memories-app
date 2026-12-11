const ActivityLog = require("../models/ActivityLog");

/**
 * İstekten IP ve tarayıcı bilgisini çıkarır.
 * Caddy arkasında olduğumuz için trust proxy açık; req.ip X-Forwarded-For'u yansıtır.
 */
function requestMeta(req) {
  return {
    ip: req.ip,
    userAgent: req.get("user-agent"),
    sessionId: req.get("x-session-id") || undefined,
  };
}

/**
 * Sunucu tarafı aktivite kaydı. Hata hiçbir zaman asıl isteği bozmaz.
 */
async function logActivity(req, fields = {}) {
  try {
    const user = req.user || {};
    const meta = requestMeta(req);

    await ActivityLog.create({
      user: user._id,
      userName: user.name,
      userEmail: user.email,
      role: user.role,
      ip: meta.ip,
      userAgent: meta.userAgent,
      sessionId: fields.sessionId || meta.sessionId,
      source: "server",
      ...fields,
    });
  } catch (error) {
    console.error("Activity log error:", error.message);
  }
}

module.exports = { logActivity, requestMeta };
