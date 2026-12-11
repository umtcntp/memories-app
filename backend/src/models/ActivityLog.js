const mongoose = require("mongoose");

/**
 * Bir kullanıcının sitedeki her hareketi (giriş, çıkış, sayfa görüntüleme,
 * tıklama, anı işlemleri) tek tek burada saklanır. Yalnız admin görür.
 */
const activityLogSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },

    // Kolay okunsun diye kullanıcı bilgileri kayda gömülür.
    userName: { type: String },
    userEmail: { type: String, index: true },
    role: { type: String },

    // login | logout | page_view | click | action
    type: { type: String, required: true, index: true },

    // Örn. "memory.create", "memory.delete"
    action: { type: String },

    // Sayfa yolu (/photos) ya da API yolu (/api/memories/123)
    path: { type: String },

    // Tıklanan öğenin metni ya da sayfa adı gibi okunur etiket
    label: { type: String },

    method: { type: String },
    statusCode: { type: Number },

    // Serbest ayrıntılar (öğe türü, href, sorgu vb.)
    details: { type: mongoose.Schema.Types.Mixed },

    ip: { type: String },
    userAgent: { type: String },

    // Aynı tarayıcı oturumunu gruplamak için
    sessionId: { type: String, index: true },

    // client (tarayıcıdan) | server (backend'in kendi kaydı)
    source: { type: String, default: "server" },
  },
  {
    timestamps: true,
  }
);

// Kullanıcı + zamana göre hızlı listeleme
activityLogSchema.index({ userEmail: 1, createdAt: -1 });
activityLogSchema.index({ createdAt: -1 });

const ActivityLog = mongoose.model("ActivityLog", activityLogSchema);

module.exports = ActivityLog;
