const express = require("express");
const User = require("../models/User");
const generateToken = require("../utils/generateToken");
const { protect } = require("../middlewares/authMiddleware");
const sendLoginNotification = require("../utils/sendLoginNotification");
const { logActivity } = require("../utils/activityLogger");

const router = express.Router();

function getCookieOptions() {
  const isProduction = process.env.NODE_ENV === "production";

  // maxAge YOK → oturum çerezi. Tarayıcı kapanınca çerez silinir ve
  // kullanıcı yeniden giriş yapmak zorunda kalır. JWT süresi (JWT_EXPIRES_IN)
  // ayrıca üst sınırdır: çerez bir şekilde geri yüklense de süre dolunca çıkış olur.
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
  };
}

/**
 * POST /api/auth/login
 */
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: "Email ve şifre zorunludur.",
      });
    }

    const user = await User.findOne({ email: email.toLowerCase() });

    if (!user) {
      return res.status(401).json({
        message: "Email veya şifre hatalı.",
      });
    }

    const isPasswordValid = await user.comparePassword(password);

    if (!isPasswordValid) {
      return res.status(401).json({
        message: "Email veya şifre hatalı.",
      });
    }

    const token = generateToken(user);

    res.cookie("token", token, getCookieOptions());

    sendLoginNotification(user).catch((error) => {
      console.error("Login notification mail error:", error.message);
    });

    logActivity(req, {
      user: user._id,
      userName: user.name,
      userEmail: user.email,
      role: user.role,
      type: "login",
      action: "auth.login",
      path: "/api/auth/login",
      method: "POST",
      statusCode: 200,
    });

    res.json({
      message: "Giriş başarılı.",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login error:", error.message);

    res.status(500).json({
      message: "Giriş yapılırken hata oluştu.",
      error: error.message,
    });
  }
});

/**
 * POST /api/auth/logout
 */
router.post("/logout", async (req, res) => {
  // Kimliği çerezden en iyi çabayla çöz (geçersizse yine çıkış yapılır).
  try {
    const jwt = require("jsonwebtoken");
    const token = req.cookies?.token;
    if (token) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.id).select("name email role");
      if (user) {
        await logActivity(req, {
          user: user._id,
          userName: user.name,
          userEmail: user.email,
          role: user.role,
          type: "logout",
          action: "auth.logout",
          path: "/api/auth/logout",
          method: "POST",
          statusCode: 200,
        });
      }
    }
  } catch (error) {
    // kimlik çözülemedi; sessizce geç
  }

  res.clearCookie("token", getCookieOptions());

  res.json({
    message: "Çıkış yapıldı.",
  });
});

/**
 * GET /api/auth/me
 */
router.get("/me", protect, (req, res) => {
  res.json({
    user: req.user,
  });
});

module.exports = router;