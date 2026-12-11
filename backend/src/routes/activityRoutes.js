const express = require("express");
const ActivityLog = require("../models/ActivityLog");
const UserSession = require("../models/UserSession");
const { protect, allowRoles } = require("../middlewares/authMiddleware");
const { requestMeta } = require("../utils/activityLogger");

const router = express.Router();

const CLIENT_TYPES = new Set(["page_view", "click"]);
const MAX_BATCH = 50;
const MAX_STR = 300;

function clip(value) {
  if (value == null) return undefined;
  const s = String(value);
  return s.length > MAX_STR ? s.slice(0, MAX_STR) : s;
}

/**
 * POST /api/activity
 * Tarayıcıdan toplu sayfa görüntüleme / tıklama olayları.
 */
router.post("/", protect, async (req, res) => {
  try {
    const meta = requestMeta(req);
    const sessionId = req.body?.sessionId || meta.sessionId;
    const events = Array.isArray(req.body?.events) ? req.body.events : [];

    const docs = events
      .filter((e) => e && CLIENT_TYPES.has(e.type))
      .slice(0, MAX_BATCH)
      .map((e) => ({
        user: req.user._id,
        userName: req.user.name,
        userEmail: req.user.email,
        role: req.user.role,
        type: e.type,
        path: clip(e.path),
        label: clip(e.label),
        details: e.details && typeof e.details === "object" ? e.details : undefined,
        ip: meta.ip,
        userAgent: meta.userAgent,
        sessionId,
        source: "client",
        createdAt: e.ts ? new Date(e.ts) : undefined,
      }));

    if (docs.length) {
      await ActivityLog.insertMany(docs, { ordered: false });
    }

    res.json({ stored: docs.length });
  } catch (error) {
    console.error("Activity ingest error:", error.message);
    res.status(200).json({ stored: 0 });
  }
});

/**
 * POST /api/activity/heartbeat
 * Oturumun aktif süresini günceller. İstemci biriken toplam aktif süreyi (activeMs)
 * yollar; en büyük değer saklanır (sayfa yenilense de süre geri gitmez).
 */
router.post("/heartbeat", protect, async (req, res) => {
  try {
    const meta = requestMeta(req);
    const sessionId = req.body?.sessionId || meta.sessionId;

    if (!sessionId) {
      return res.status(400).json({ message: "sessionId gerekli." });
    }

    const activeMs = Math.max(0, Math.min(Number(req.body?.activeMs) || 0, 24 * 60 * 60 * 1000));
    const pageViews = Math.max(0, Number(req.body?.pageViews) || 0);
    const now = new Date();

    const existing = await UserSession.findOne({ sessionId });

    if (!existing) {
      await UserSession.create({
        sessionId,
        user: req.user._id,
        userName: req.user.name,
        userEmail: req.user.email,
        role: req.user.role,
        startedAt: now,
        lastSeenAt: now,
        durationMs: activeMs,
        pageViews,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    } else {
      existing.lastSeenAt = now;
      existing.durationMs = Math.max(existing.durationMs || 0, activeMs);
      existing.pageViews = Math.max(existing.pageViews || 0, pageViews);
      await existing.save();
    }

    res.json({ ok: true });
  } catch (error) {
    console.error("Heartbeat error:", error.message);
    res.status(200).json({ ok: false });
  }
});

/* ----------------------- Yalnız admin okuma uçları ----------------------- */

/**
 * GET /api/activity/logs
 * Filtreler: user (e-posta), type, action, from, to, page, limit
 */
router.get("/logs", protect, allowRoles("admin"), async (req, res) => {
  try {
    const { user, type, action, from, to } = req.query;
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);

    const filter = {};
    if (user) filter.userEmail = String(user).toLowerCase();
    if (type) filter.type = type;
    if (action) filter.action = action;
    if (from || to) {
      filter.createdAt = {};
      if (from) filter.createdAt.$gte = new Date(from);
      if (to) filter.createdAt.$lte = new Date(to);
    }

    const total = await ActivityLog.countDocuments(filter);
    const logs = await ActivityLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    res.json({
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      data: logs,
    });
  } catch (error) {
    console.error("Logs read error:", error.message);
    res.status(500).json({ message: "Loglar alınırken hata oluştu." });
  }
});

/**
 * GET /api/activity/sessions
 * Oturumlar (toplam süre dahil). Filtre: user (e-posta).
 */
router.get("/sessions", protect, allowRoles("admin"), async (req, res) => {
  try {
    const filter = {};
    if (req.query.user) filter.userEmail = String(req.query.user).toLowerCase();

    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);

    const sessions = await UserSession.find(filter)
      .sort({ lastSeenAt: -1 })
      .limit(limit)
      .lean();

    res.json({ data: sessions });
  } catch (error) {
    console.error("Sessions read error:", error.message);
    res.status(500).json({ message: "Oturumlar alınırken hata oluştu." });
  }
});

/**
 * GET /api/activity/summary
 * Kullanıcı başına: toplam aktif dakika, oturum sayısı, olay sayıları, son hareket.
 */
router.get("/summary", protect, allowRoles("admin"), async (req, res) => {
  try {
    const [sessionAgg, typeAgg, lastSeen] = await Promise.all([
      UserSession.aggregate([
        {
          $group: {
            _id: "$userEmail",
            userName: { $first: "$userName" },
            totalMs: { $sum: "$durationMs" },
            sessions: { $sum: 1 },
            pageViews: { $sum: "$pageViews" },
          },
        },
      ]),
      ActivityLog.aggregate([
        {
          $group: {
            _id: { userEmail: "$userEmail", type: "$type" },
            count: { $sum: 1 },
          },
        },
      ]),
      ActivityLog.aggregate([
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: "$userEmail",
            lastActivityAt: { $first: "$createdAt" },
          },
        },
      ]),
    ]);

    const byUser = {};
    const ensure = (email) => {
      if (!byUser[email]) {
        byUser[email] = {
          userEmail: email,
          userName: null,
          totalActiveMinutes: 0,
          sessions: 0,
          pageViews: 0,
          counts: {},
          lastActivityAt: null,
        };
      }
      return byUser[email];
    };

    for (const s of sessionAgg) {
      const u = ensure(s._id);
      u.userName = s.userName;
      u.totalActiveMinutes = Math.round((s.totalMs || 0) / 60000);
      u.sessions = s.sessions;
      u.pageViews = s.pageViews;
    }
    for (const t of typeAgg) {
      const u = ensure(t._id.userEmail);
      u.counts[t._id.type] = t.count;
    }
    for (const l of lastSeen) {
      const u = ensure(l._id);
      u.lastActivityAt = l.lastActivityAt;
    }

    res.json({ data: Object.values(byUser) });
  } catch (error) {
    console.error("Summary error:", error.message);
    res.status(500).json({ message: "Özet alınırken hata oluştu." });
  }
});

/**
 * DELETE /api/activity
 * Tüm aktivite loglarını ve oturum (süre) kayıtlarını siler. Yalnız admin.
 * İsteğe bağlı ?user=<e-posta> ile yalnız o kullanıcının kayıtları silinir.
 */
router.delete("/", protect, allowRoles("admin"), async (req, res) => {
  try {
    const filter = {};
    if (req.query.user) filter.userEmail = String(req.query.user).toLowerCase();

    const [logs, sessions] = await Promise.all([
      ActivityLog.deleteMany(filter),
      UserSession.deleteMany(filter),
    ]);

    res.json({
      ok: true,
      deletedLogs: logs.deletedCount || 0,
      deletedSessions: sessions.deletedCount || 0,
    });
  } catch (error) {
    console.error("Activity clear error:", error.message);
    res.status(500).json({ message: "Loglar silinirken hata oluştu." });
  }
});

module.exports = router;
