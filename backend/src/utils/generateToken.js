const jwt = require("jsonwebtoken");

function generateToken(user) {
  return jwt.sign(
    {
      id: user._id,
      email: user.email,
      role: user.role,
    },
    process.env.JWT_SECRET,
    {
      // Oturum çereziyle birlikte üst sınır. .env'de JWT_EXPIRES_IN ayarlanır
      // (canlıda 8h). Tanımlı değilse güvenli varsayılan 8 saat.
      expiresIn: process.env.JWT_EXPIRES_IN || "8h",
    }
  );
}

module.exports = generateToken;