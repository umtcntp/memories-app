const mongoose = require("mongoose");

/**
 * Tarayıcı oturumu başına toplam aktif süre. İstemci düzenli "nabız"
 * gönderir; biriken aktif süre (durationMs) burada tutulur.
 */
const userSessionSchema = new mongoose.Schema(
  {
    sessionId: { type: String, required: true, unique: true },

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },
    userName: { type: String },
    userEmail: { type: String, index: true },
    role: { type: String },

    startedAt: { type: Date },
    lastSeenAt: { type: Date },

    // Sekme açık ve görünürken biriken aktif süre (ms)
    durationMs: { type: Number, default: 0 },

    pageViews: { type: Number, default: 0 },

    ip: { type: String },
    userAgent: { type: String },
  },
  {
    timestamps: true,
  }
);

userSessionSchema.index({ userEmail: 1, lastSeenAt: -1 });

const UserSession = mongoose.model("UserSession", userSessionSchema);

module.exports = UserSession;
