// Cryptographic helpers: unguessable session tokens, password hashing, HMAC.
const crypto = require("crypto");

function bytes(n = 32) {
  return crypto.randomBytes(n);
}
// Base58-style url-safe encoding so tokens stay compact for URLs.
function b58(buf) {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let num = BigInt("0x" + buf.toString("hex"));
  const big = BigInt("58");
  let out = "";
  while (num > 0n) {
    out = alphabet[Number(num % big)] + out;
    num = num / big;
  }
  return out || alphabet[0];
}
// 20 random bytes -> 32-char url-safe token. Entropy is enough to make guessing
// infeasible; it also lengthens the path Cloudflare tunnels route on.
function sessionToken() {
  return b58(bytes(20));
}
function secretKey() {
  return b58(bytes(24)); // 32 chars
}

// scrypt-based password hash with per-user salt.  N=16384 is a good default.
function hashPassword(pass, saltHex) {
  const salt = saltHex ? Buffer.from(saltHex, "hex") : bytes(16);
  const key = crypto.scryptSync(String(pass), salt, 32);
  return salt.toString("hex") + ":" + key.toString("hex");
}
function verifyPassword(pass, stored) {
  const [saltHex, keyHex] = String(stored).split(":");
  if (!saltHex || !keyHex) return false;
  const expected = crypto.scryptSync(String(pass), Buffer.from(saltHex, "hex"), 32);
  const actual = Buffer.from(keyHex, "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// Signed, time-bounded capability token for the dashboard session (JWE-lite:
// HMAC-SHA256 over payload + expiry, keyed by the server secret).
function sign(payload, secret, ttlMs) {
  const body = { ...payload, iat: Math.floor(Date.now() / 1000), exp: Math.floor((Date.now() + ttlMs) / 1000) };
  const data = Buffer.from(JSON.stringify(body)).toString("base64url");
  const sig = crypto.createHmac("sha256", String(secret)).update(data).digest("base64url");
  return `${data}.${sig}`;
}
function verify(token, secret) {
  const [data, sig] = String(token).split(".");
  if (!data || !sig) return null;
  const expect = crypto.createHmac("sha256", String(secret)).update(data).digest("base64url");
  if (expect.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(expect), Buffer.from(sig))) return null;
  const body = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
  if (body.exp && body.exp * 1000 < Date.now()) return null;
  return body;
}

function hmacSha256(secret, msg) {
  return crypto.createHmac("sha256", String(secret)).update(msg).digest("hex");
}

module.exports = { sessionToken, secretKey, hashPassword, verifyPassword, sign, verify, hmacSha256, bytes, b58 };
