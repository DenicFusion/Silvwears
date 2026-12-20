var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// server/vercelEntry.ts
var vercelEntry_exports = {};
__export(vercelEntry_exports, {
  default: () => handler,
  registerWebPushLoader: () => registerWebPushLoader
});
module.exports = __toCommonJS(vercelEntry_exports);

// server/app.ts
var import_config = require("dotenv/config");
var import_fs5 = __toESM(require("fs"), 1);
var import_path5 = __toESM(require("path"), 1);
var import_express5 = __toESM(require("express"), 1);

// server/firebaseAdmin.ts
var import_app = require("firebase-admin/app");
var import_auth = require("firebase-admin/auth");
var import_firestore = require("firebase-admin/firestore");
var import_fs = __toESM(require("fs"), 1);
var import_path = __toESM(require("path"), 1);
var import_meta = {};
function loadAppletConfig() {
  const candidates = [
    import_path.default.resolve(process.cwd(), "firebase-applet-config.json")
  ];
  try {
    if (typeof __dirname !== "undefined") {
      candidates.push(import_path.default.resolve(__dirname, "../firebase-applet-config.json"));
    }
  } catch {
  }
  try {
    const metaUrl = import_meta?.url;
    if (typeof metaUrl === "string" && metaUrl) {
      candidates.push(new URL("../firebase-applet-config.json", metaUrl).pathname);
    }
  } catch {
  }
  for (const configPath of candidates) {
    try {
      if (import_fs.default.existsSync(configPath)) {
        const raw = import_fs.default.readFileSync(configPath, "utf-8");
        return JSON.parse(raw);
      }
    } catch {
    }
  }
  return {
    projectId: process.env.VITE_FIREBASE_PROJECT_ID || "",
    firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID || "(default)"
  };
}
function unwrapOuterQuotes(value) {
  const t = value.trim();
  if (t.startsWith("'") && t.endsWith("'") || t.startsWith('"') && t.endsWith('"')) {
    return t.slice(1, -1).trim();
  }
  return t;
}
function parseServiceAccountJsonText(text) {
  try {
    return JSON.parse(text);
  } catch {
    const sanitized = text.replace(/\r?\n/g, "\\n");
    return JSON.parse(sanitized);
  }
}
function parseServiceAccount(raw) {
  const trimmed = unwrapOuterQuotes(raw);
  if (trimmed.startsWith("-----BEGIN")) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT contains only the PEM private key instead of the full service account JSON file. Paste the entire JSON file contents downloaded from Firebase Console \u2192 Project Settings \u2192 Service Accounts."
    );
  }
  if (trimmed.startsWith("{")) {
    return parseServiceAccountJsonText(trimmed);
  }
  const decoded = Buffer.from(trimmed, "base64").toString("utf8").trim();
  if (!decoded.startsWith("{")) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT is not valid JSON or base64-encoded service account JSON."
    );
  }
  return parseServiceAccountJsonText(decoded);
}
var appletConfig = loadAppletConfig();
var cachedApp = null;
var cachedDb = null;
var cachedAuth = null;
var initError = null;
function ensureAdminApp() {
  if (cachedApp) return cachedApp;
  if (initError) throw initError;
  try {
    if ((0, import_app.getApps)().length > 0) {
      cachedApp = (0, import_app.getApp)();
      return cachedApp;
    }
    const serviceAccountEnv = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
    if (serviceAccountEnv) {
      const parsed = parseServiceAccount(serviceAccountEnv);
      if (!parsed.client_email || !parsed.private_key) {
        throw new Error(
          "FIREBASE_SERVICE_ACCOUNT JSON is missing client_email or private_key."
        );
      }
      if (parsed.private_key.includes("\\n")) {
        parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
      }
      cachedApp = (0, import_app.initializeApp)({
        credential: (0, import_app.cert)(parsed),
        projectId: parsed.project_id || appletConfig.projectId
      });
      return cachedApp;
    }
    if (process.env.VERCEL) {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT environment variable is not set in Vercel. Paste the full JSON file from Firebase Console \u2192 Project Settings \u2192 Service Accounts into Vercel Environment Variables and redeploy."
      );
    }
    cachedApp = (0, import_app.initializeApp)({
      projectId: appletConfig.projectId
    });
    return cachedApp;
  } catch (err) {
    initError = err instanceof Error ? err : new Error(String(err));
    throw initError;
  }
}
function getDbInstance() {
  if (cachedDb) return cachedDb;
  const app = ensureAdminApp();
  const configuredDbId = process.env.FIRESTORE_DATABASE_ID?.trim() || appletConfig.firestoreDatabaseId?.trim();
  cachedDb = configuredDbId && configuredDbId !== "(default)" ? (0, import_firestore.getFirestore)(app, configuredDbId) : (0, import_firestore.getFirestore)(app);
  return cachedDb;
}
function getAuthInstance() {
  if (cachedAuth) return cachedAuth;
  cachedAuth = (0, import_auth.getAuth)(ensureAdminApp());
  return cachedAuth;
}
function createLazyProxy(getter) {
  return new Proxy({}, {
    get(_target, prop) {
      const instance = getter();
      const value = Reflect.get(instance, prop, instance);
      return typeof value === "function" ? value.bind(instance) : value;
    }
  });
}
var adminDb = createLazyProxy(getDbInstance);
var adminAuth = createLazyProxy(getAuthInstance);
var firebaseProjectId = appletConfig.projectId;
function getFirebaseInitError() {
  try {
    ensureAdminApp();
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}
function isVercelMissingCredentialsError(err) {
  if (!process.env.VERCEL) {
    return false;
  }
  const msg = err instanceof Error ? err.message : typeof err === "object" && err !== null ? String(err.message || "") : "";
  if (msg.includes("FIREBASE_SERVICE_ACCOUNT") || msg.includes("Could not load the default credentials") || msg.includes("Unable to detect a Project Id")) {
    return true;
  }
  if (!process.env.FIREBASE_SERVICE_ACCOUNT?.trim()) {
    return msg.includes("metadata") || msg.includes("PERMISSION_DENIED") || msg.includes("UNAUTHENTICATED");
  }
  return false;
}
function isFirestoreIamError(err) {
  if (!err || typeof err !== "object") return false;
  const e = err;
  const msg = String(e.message || "");
  return e.code === 7 || e.code === "PERMISSION_DENIED" || msg.includes("PERMISSION_DENIED") || msg.includes("Missing or insufficient permissions") || msg.includes("Could not load the default credentials");
}

// src/shared/domains.ts
var import_meta2 = {};
function readEnv(key) {
  try {
    const metaEnv = import_meta2?.env;
    const fromVite = metaEnv?.[`VITE_${key}`] || metaEnv?.[key];
    if (typeof fromVite === "string" && fromVite.trim()) {
      return fromVite.trim();
    }
  } catch {
  }
  try {
    if (typeof process !== "undefined" && process.env) {
      const fromNode = process.env[key] || process.env[`VITE_${key}`];
      if (typeof fromNode === "string" && fromNode.trim()) {
        return fromNode.trim();
      }
    }
  } catch {
  }
  return "";
}
function stripTrailingSlash(url) {
  return url.replace(/\/+$/, "");
}
function normalizeOrigin(raw, fallbackHost) {
  if (!raw || raw === "MY_APP_URL") {
    return `https://${fallbackHost}`;
  }
  const clean = stripTrailingSlash(raw);
  if (clean.startsWith("http://") || clean.startsWith("https://")) {
    return clean;
  }
  return `https://${clean}`;
}
var SITE_DOMAIN = readEnv("SITE_DOMAIN").replace(/^https?:\/\//i, "").replace(/\/+$/, "") || "silvwears.emzt.cc";
var PUBLIC_ORIGIN = normalizeOrigin(
  readEnv("PUBLIC_ORIGIN") || readEnv("SITE_URL"),
  SITE_DOMAIN
);
var ADMIN_ORIGIN = normalizeOrigin(
  readEnv("ADMIN_ORIGIN"),
  `admin.${SITE_DOMAIN}`
);
var WEBMAIL_ORIGIN = normalizeOrigin(
  readEnv("WEBMAIL_ORIGIN"),
  `webmail.${SITE_DOMAIN}`
);
var MAIL_DOMAIN = readEnv("MAIL_DOMAIN").replace(/^https?:\/\//i, "").replace(/\/+$/, "") || "silvwear.emzt.cc";
var SUPPORT_EMAIL = readEnv("SUPPORT_EMAIL") || `support@${MAIL_DOMAIN}`;
var ALLOWED_FROM_PREFIXES = [
  "support",
  "orders",
  "hello",
  "concierge",
  "silvwear"
];
function buildMailAddress(prefix = "support") {
  const cleanPrefix = prefix.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
  return `${cleanPrefix || "support"}@${MAIL_DOMAIN}`;
}
function detectHostMode(hostOrUrl) {
  if (!hostOrUrl) return "store";
  let hostname = String(hostOrUrl).trim().toLowerCase();
  if (!hostname) return "store";
  if (hostname.includes("://")) {
    try {
      hostname = new URL(hostname).hostname.toLowerCase();
    } catch {
      hostname = hostname.replace(/^https?:\/\//, "").split("/")[0] || "";
    }
  } else {
    hostname = hostname.split("/")[0] || "";
  }
  hostname = hostname.split(":")[0]?.trim() || "";
  if (!hostname) return "store";
  const firstLabel = hostname.split(".")[0] || "";
  if (firstLabel === "admin") return "admin";
  if (firstLabel === "webmail") return "webmail";
  return "store";
}

// server/middleware.ts
function getAdminAllowlist() {
  const envRaw = process.env.ADMIN_EMAILS?.trim();
  const base = envRaw ? envRaw.split(",") : ["admin@silvwears.com", "samdenic01@gmail.com"];
  return base.map((e) => e.trim().toLowerCase()).filter((e) => e.length > 3 && e.includes("@"));
}
function securityHeaders(req, res, next) {
  res.setHeader(
    "Strict-Transport-Security",
    "max-age=63072000; includeSubDomains; preload"
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.korapay.com")'
  );
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://apis.google.com https://accounts.google.com https://korablobstorage.blob.core.windows.net",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https://api.cloudinary.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://api.korapay.com https://*.firebaseapp.com https://apis.google.com",
    "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://checkout.korapay.com",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://checkout.korapay.com"
  ].join("; ");
  res.setHeader("Content-Security-Policy", csp);
  const reqHost = req.headers["x-forwarded-host"]?.split(",")[0] || req.get("host") || "";
  const hostMode = detectHostMode(reqHost);
  if (hostMode === "admin" || hostMode === "webmail" || req.path.startsWith("/admin") || req.path.startsWith("/api/admin")) {
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  next();
}
var rateBuckets = /* @__PURE__ */ new Map();
function createRateLimiter(options) {
  return (req, res, next) => {
    const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.ip || "unknown";
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const existing = rateBuckets.get(key) || { timestamps: [] };
    existing.timestamps = existing.timestamps.filter((t) => t > cutoff);
    if (existing.timestamps.length >= options.max) {
      res.status(429).json({
        error: "Too many requests. Please wait a few minutes and try again."
      });
      return;
    }
    existing.timestamps.push(now);
    rateBuckets.set(key, existing);
    if (rateBuckets.size > 5e3) {
      for (const [k, v] of rateBuckets.entries()) {
        if (v.timestamps.every((t) => t <= cutoff)) {
          rateBuckets.delete(k);
        }
      }
    }
    next();
  };
}
async function verifyBearerToken(req, res) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required." });
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: "Missing authentication token." });
    return null;
  }
  const decoded = await adminAuth.verifyIdToken(token);
  const email = (decoded.email || "").toLowerCase();
  const signInProvider = decoded.firebase?.sign_in_provider;
  if (signInProvider && signInProvider !== "password" && !decoded.email_verified) {
    res.status(401).json({
      error: "Email verification is required for access.",
      code: "EMAIL_UNVERIFIED"
    });
    return null;
  }
  return {
    email,
    uid: decoded.uid,
    name: typeof decoded.name === "string" ? decoded.name : void 0
  };
}
async function requireAdmin(req, res, next) {
  try {
    const user = await verifyBearerToken(req, res);
    if (!user) return;
    const allowlist = getAdminAllowlist();
    if (!user.email || !allowlist.includes(user.email)) {
      res.status(401).json({
        error: "Access denied. This account is not authorized as a store administrator.",
        code: "ADMIN_FORBIDDEN"
      });
      return;
    }
    req.adminEmail = user.email;
    req.adminUid = user.uid;
    req.adminName = user.name || user.email.split("@")[0];
    req.isOwner = true;
    req.userRole = "owner";
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired session. Please sign in again." });
  }
}
async function requireTeamOrAdmin(req, res, next) {
  try {
    const user = await verifyBearerToken(req, res);
    if (!user) return;
    const allowlist = getAdminAllowlist();
    if (user.email && allowlist.includes(user.email)) {
      req.adminEmail = user.email;
      req.adminUid = user.uid;
      req.adminName = user.name || user.email.split("@")[0];
      req.isOwner = true;
      req.userRole = "owner";
      next();
      return;
    }
    if (user.email) {
      const teamSnap = await adminDb.collection("mail_team_members").where("email", "==", user.email).limit(1).get();
      if (!teamSnap.empty) {
        const member = teamSnap.docs[0].data();
        if (member.active) {
          req.adminEmail = user.email;
          req.adminUid = user.uid;
          req.adminName = member.name || user.name || user.email.split("@")[0];
          req.isOwner = false;
          req.userRole = "team";
          next();
          return;
        }
      }
    }
    res.status(401).json({
      error: "Access denied. Ask the store owner to grant webmail team access.",
      code: "TEAM_FORBIDDEN"
    });
  } catch {
    res.status(401).json({ error: "Invalid or expired session. Please sign in again." });
  }
}
function handleServerError(res, err, fallbackMessage) {
  if (isVercelMissingCredentialsError(err)) {
    res.status(500).json({
      error: "FIREBASE_SERVICE_ACCOUNT environment variable is not set in Vercel. Add your Firebase service account JSON in Vercel Project Settings \u2192 Environment Variables and redeploy.",
      code: "VERCEL_CREDENTIALS_MISSING"
    });
    return;
  }
  if (isFirestoreIamError(err)) {
    res.status(500).json({
      error: "Firestore server access is waiting for IAM permission. Grant roles/datastore.user to ais-sandbox@ais-europe-west1-267b82424c7c4.iam.gserviceaccount.com in Google Cloud IAM for project desl-store, then refresh.",
      code: "IAM_PERMISSION_REQUIRED"
    });
    return;
  }
  const message = err instanceof Error ? err.message : fallbackMessage;
  res.status(500).json({ error: message || fallbackMessage });
}

// server/ogMeta.ts
var import_fs2 = __toESM(require("fs"), 1);
var import_path2 = __toESM(require("path"), 1);

// src/shared/types.ts
function getImageUrl(entry) {
  if (!entry) return "";
  return typeof entry === "string" ? entry : entry.url || "";
}
function normalizeHexColor(input) {
  const raw = String(input || "").trim();
  const sixMatch = raw.match(/^#?([0-9a-fA-F]{6})$/);
  if (sixMatch) {
    return `#${sixMatch[1].toUpperCase()}`;
  }
  const threeMatch = raw.match(/^#?([0-9a-fA-F]{3})$/);
  if (threeMatch) {
    const [r, g, b] = threeMatch[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return "#6B7280";
}
var CURRENCY_SYMBOLS = {
  NGN: "\u20A6",
  USD: "$",
  GHS: "GH\u20B5",
  KES: "KSh ",
  ZAR: "R",
  GBP: "\xA3"
};
function formatMoney(cents, currency = "USD") {
  const safeCents = Number.isFinite(cents) ? Math.round(cents) : 0;
  const negative = safeCents < 0;
  const absMajor = Math.abs(safeCents) / 100;
  const sym = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  const hasFraction = Math.abs(safeCents) % 100 !== 0;
  const formatted = absMajor.toLocaleString("en-US", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2
  });
  return `${negative ? "-" : ""}${sym}${formatted}`;
}
function centsToMajor(cents) {
  return Math.round(cents) / 100;
}
function sanitizeDigits(input) {
  return String(input || "").replace(/[^0-9]/g, "");
}
function sanitizeCategoryName(input) {
  return String(input || "").replace(/["'<>|]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
}

// src/shared/defaults.ts
var DEFAULT_CATEGORIES = ["Women", "Men", "Kids", "Accessories"];
var SIZE_TYPE_DEFAULTS = {
  clothing: ["M", "L", "XL", "XXL", "XXXL"],
  shoes: ["38", "39", "40", "41", "42", "43", "44", "45", "46"],
  none: []
};
var US_TO_NG_SHOE = {
  "5": "38",
  "5.5": "38",
  "6": "39",
  "6.5": "39",
  "7": "40",
  "7.5": "40",
  "8": "41",
  "8.5": "42",
  "9": "42",
  "9.5": "43",
  "10": "43",
  "10.5": "44",
  "11": "44",
  "11.5": "45",
  "12": "45",
  "12.5": "46",
  "13": "46",
  "13.5": "47",
  "14": "47"
};
var UK_TO_NG_SHOE = {
  "5": "38",
  "5.5": "39",
  "6": "40",
  "6.5": "40",
  "7": "41",
  "7.5": "42",
  "8": "42",
  "8.5": "43",
  "9": "43",
  "9.5": "44",
  "10": "44",
  "10.5": "45",
  "11": "45",
  "11.5": "46",
  "12": "46",
  "13": "47"
};
var US_DRESS_TO_LETTER = {
  "0": "M",
  "2": "M",
  "4": "M",
  "6": "M",
  "8": "M",
  "10": "M",
  "12": "L",
  "14": "XL",
  "16": "XXL",
  "18": "XXXL",
  "20": "XXXXL"
};
function normalizeClothingLetterSize(val) {
  const upper = val.replace(/\s+/g, "").toUpperCase();
  if (upper === "XXS" || upper === "XS" || upper === "S") {
    return "";
  }
  if (upper === "2XL") return "XXL";
  if (upper === "3XL") return "XXXL";
  if (upper === "4XL") return "XXXXL";
  if (/^(?:[5-9]XL|\d{2}XL|X{5,}L)$/.test(upper)) {
    return "XXXXL";
  }
  if (/^(?:M|L|XL|XXL|XXXL|XXXXL)$/.test(upper)) {
    return upper;
  }
  return val;
}
function convertSingleToNigerianSize(raw, sizeType) {
  const s = String(raw || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  const usMatch = s.match(/^(?:US|U\.S\.?)\s+(.+)$/i);
  if (usMatch) {
    const val = usMatch[1].trim();
    if (sizeType === "clothing" && US_DRESS_TO_LETTER[val]) {
      return US_DRESS_TO_LETTER[val];
    }
    if ((sizeType === "shoes" || sizeType !== "clothing") && US_TO_NG_SHOE[val]) {
      return US_TO_NG_SHOE[val];
    }
    const upper = val.toUpperCase();
    return sizeType === "clothing" ? normalizeClothingLetterSize(upper) : upper;
  }
  const ukMatch = s.match(/^(?:UK|U\.K\.?)\s+(.+)$/i);
  if (ukMatch) {
    const val = ukMatch[1].trim();
    if ((sizeType === "shoes" || UK_TO_NG_SHOE[val]) && UK_TO_NG_SHOE[val]) {
      return UK_TO_NG_SHOE[val];
    }
    const upper = val.toUpperCase();
    return sizeType === "clothing" ? normalizeClothingLetterSize(upper) : upper;
  }
  const euMatch = s.match(/^(?:EU|EUR|NG)\s+(\d{2}(?:\.\d)?)$/i);
  if (euMatch) {
    return euMatch[1].replace(/\.0$/, "");
  }
  if (sizeType === "clothing") {
    return normalizeClothingLetterSize(s);
  }
  return s;
}
function normalizeNigerianSizes(rawSizes, sizeType) {
  if (sizeType === "none") {
    const hadItems = Array.isArray(rawSizes) && rawSizes.length > 0;
    return { sizes: [], changed: hadItems };
  }
  if (!Array.isArray(rawSizes)) {
    return { sizes: [], changed: false };
  }
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  let changed = false;
  for (const item of rawSizes) {
    const orig = String(item || "").trim();
    if (!orig) {
      changed = true;
      continue;
    }
    const mapped = convertSingleToNigerianSize(orig, sizeType);
    if (!mapped) {
      changed = true;
      continue;
    }
    if (mapped !== orig) {
      changed = true;
    }
    const key = mapped.toLowerCase();
    if (seen.has(key)) {
      changed = true;
      continue;
    }
    seen.add(key);
    out.push(mapped);
  }
  return { sizes: out, changed };
}
function fillMissingCategoryImages(products, categories, existingCatImages) {
  const nextCatImages = { ...existingCatImages || {} };
  let changed = false;
  const allCats = new Set(categories.filter(Boolean));
  for (const p of products) {
    if (p.cat) allCats.add(p.cat);
  }
  for (const cat of allCats) {
    const currentKey = Object.keys(nextCatImages).find(
      (k) => k.toLowerCase() === cat.toLowerCase()
    );
    const existingUrl = currentKey ? nextCatImages[currentKey]?.trim() : "";
    if (existingUrl) {
      if (currentKey && currentKey !== cat && !nextCatImages[cat]) {
        nextCatImages[cat] = existingUrl;
        changed = true;
      }
      continue;
    }
    const publishedMatch = products.find(
      (p) => p.status !== "draft" && p.cat.toLowerCase() === cat.toLowerCase() && Boolean(getImageUrl(p.images?.[0]))
    );
    const anyMatch = publishedMatch || products.find(
      (p) => p.cat.toLowerCase() === cat.toLowerCase() && Boolean(getImageUrl(p.images?.[0]))
    );
    const imgUrl = anyMatch ? getImageUrl(anyMatch.images?.[0]) : "";
    if (imgUrl) {
      nextCatImages[cat] = imgUrl;
      changed = true;
    }
  }
  return { catImages: nextCatImages, changed };
}
function slugifyProductName(input) {
  return String(input || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}
function getProductSizes(product) {
  if (product.sizeType === "none") {
    return [];
  }
  if (Array.isArray(product.sizes)) {
    return normalizeNigerianSizes(product.sizes, product.sizeType).sizes;
  }
  if (product.sizeType === "shoes") {
    return SIZE_TYPE_DEFAULTS.shoes;
  }
  if (product.sizeType === "clothing") {
    return SIZE_TYPE_DEFAULTS.clothing;
  }
  return [];
}
var ORDER_STATUSES = [
  "New",
  "Paid",
  "Packed",
  "Delivered",
  "Cancelled"
];
var EXPENSE_CATEGORIES = [
  "Stock purchase",
  "Rent",
  "Delivery",
  "Marketing",
  "Other"
];
var SUPPORTED_CURRENCIES = [
  "NGN",
  "USD",
  "GHS",
  "KES",
  "ZAR",
  "GBP"
];
var EDITORIAL_IMAGES = {
  womenDress: "/src/assets/images/women_wrap_dress_1796103452503.jpg",
  womenLinen: "/src/assets/images/women_linen_look_1796103451680.jpg",
  menOxford: "/src/assets/images/men_oxford_chinos_1796103452053.jpg",
  menDenim: "/src/assets/images/men_denim_jacket_1796103451425.jpg",
  kidsPlayday: "/src/assets/images/kids_playday_wear_1796103454298.jpg",
  accessories: "/src/assets/images/accessories_flatlay_1796103451349.jpg"
};
var DEFAULT_SLIDES = [
  {
    c: "Women",
    t: "Dresses made to turn heads.",
    d: "Evening, work and weekend pieces for her.",
    btn: "Shop women",
    to: "Women",
    img: EDITORIAL_IMAGES.womenDress
  },
  {
    c: "Men",
    t: "Sharp from shirt to shoes.",
    d: "Shirts, chinos and jackets cut for every day.",
    btn: "Shop men",
    to: "Men",
    img: EDITORIAL_IMAGES.menOxford
  },
  {
    c: "Kids",
    t: "Color for every playground.",
    d: "Comfortable, hard-wearing clothes for children.",
    btn: "Shop kids",
    to: "Kids",
    img: EDITORIAL_IMAGES.kidsPlayday
  },
  {
    c: "Accessories",
    t: "The finishing touch.",
    d: "Bags, jewelry, belts and more.",
    btn: "Shop accessories",
    to: "Accessories",
    img: EDITORIAL_IMAGES.accessories
  }
];
var DEFAULT_AI_TONE = "Warm, confident and stylish. Speak to everyday shoppers; no hype or slang.";
var DEFAULT_WELCOME_MODAL = {
  enabled: true,
  title: "Welcome to Silv Wears",
  message: "Everyday clothing and accessories for women, men and kids. Browse the collection, choose your size and pay online with Korapay or order via WhatsApp.",
  buttonText: "Start shopping",
  image: ""
};
var DEFAULT_ITEM_REQUEST = {
  enabled: true,
  title: "Can't find what you're looking for?",
  message: "Didn't see the exact item, size, or color you want? Send us a message immediately and we'll help you check stock or source it.",
  buttonText: "Message us immediately",
  prefillMessage: "Hi Silv Wears, I couldn't find what I'm looking for in the store. Can you help me check?"
};
var DEFAULT_SOCIAL_LINKS = {
  facebook: "",
  instagram: "",
  tiktok: "",
  x: ""
};
var DEFAULT_SEASONAL_SCHEDULES = {
  christmas: { startDate: "12-01", endDate: "12-28" },
  new_year: { startDate: "12-29", endDate: "01-05" },
  valentine: { startDate: "02-07", endDate: "02-15" },
  easter: { startDate: "04-01", endDate: "04-12" },
  eid: { startDate: "03-20", endDate: "03-25" },
  halloween: { startDate: "10-20", endDate: "11-01" },
  black_friday: { startDate: "11-20", endDate: "11-30" },
  independence_day: { startDate: "09-25", endDate: "10-03" }
};
var DEFAULT_SEASONAL_SETTINGS = {
  mode: "off",
  theme: "christmas",
  fallingEffect: true,
  decorButtons: true,
  decorImages: true,
  decorHeaderFooter: true,
  intensity: "medium",
  schedules: DEFAULT_SEASONAL_SCHEDULES
};
var DEFAULT_STORE_ADDRESS = "Oluwole, along Saki Road,\nIseyin, Oyo State";
var DEFAULT_DELIVERY_NOTE = "Delivery nationwide";
var DEFAULT_MAP_URL = "https://www.google.com/maps/search/?api=1&query=Oluwole+Saki+Road+Iseyin+Oyo+State";
var DEFAULT_SETTINGS = {
  storeName: "Silv Wears",
  currency: "NGN",
  categories: DEFAULT_CATEGORIES,
  whatsappEnabled: true,
  whatsappNumber: "2348000000000",
  storeAddress: DEFAULT_STORE_ADDRESS,
  deliveryNote: DEFAULT_DELIVERY_NOTE,
  mapUrl: DEFAULT_MAP_URL,
  showMapLink: true,
  korapayEnabled: true,
  korapayMode: "test",
  korapayPublicKey: "",
  lowStockThreshold: 3,
  defaultMarkupPercent: 50,
  aiTone: DEFAULT_AI_TONE,
  knownBrands: [],
  aboutBgImage: "",
  welcomeModal: DEFAULT_WELCOME_MODAL,
  itemRequest: DEFAULT_ITEM_REQUEST,
  social: DEFAULT_SOCIAL_LINKS,
  slides: DEFAULT_SLIDES,
  catImages: {
    Women: EDITORIAL_IMAGES.womenLinen,
    Men: EDITORIAL_IMAGES.menDenim,
    Kids: EDITORIAL_IMAGES.kidsPlayday,
    Accessories: EDITORIAL_IMAGES.accessories
  },
  seasonal: DEFAULT_SEASONAL_SETTINGS,
  updatedAt: Date.now()
};
var SEED_RAW = [
  { id: "sw-1", name: "Wrap midi dress", cat: "Women", price: 48e3, cost: 28e3, stock: 12, sizeType: "clothing", img: EDITORIAL_IMAGES.womenDress },
  { id: "sw-2", name: "Oxford shirt", cat: "Men", price: 36e3, cost: 2e4, stock: 15, sizeType: "clothing", img: EDITORIAL_IMAGES.menOxford },
  { id: "sw-3", name: "Play-day set", cat: "Kids", price: 24e3, cost: 13e3, stock: 18, sizeType: "clothing", img: EDITORIAL_IMAGES.kidsPlayday },
  { id: "sw-4", name: "Silver chain necklace", cat: "Accessories", price: 22e3, cost: 11e3, stock: 20, sizeType: "none", img: EDITORIAL_IMAGES.accessories },
  { id: "sw-5", name: "Linen blouse", cat: "Women", price: 32e3, cost: 18e3, stock: 10, sizeType: "clothing", img: EDITORIAL_IMAGES.womenLinen },
  { id: "sw-6", name: "Tailored chinos", cat: "Men", price: 42e3, cost: 24e3, stock: 9, sizeType: "clothing", img: EDITORIAL_IMAGES.menOxford },
  { id: "sw-7", name: "Hooded sweatshirt", cat: "Kids", price: 28e3, cost: 15e3, stock: 14, sizeType: "clothing", img: EDITORIAL_IMAGES.kidsPlayday },
  { id: "sw-8", name: "Leather belt", cat: "Accessories", price: 2e4, cost: 1e4, stock: 16, sizeType: "none", img: EDITORIAL_IMAGES.accessories },
  { id: "sw-9", name: "High-waist trousers", cat: "Women", price: 4e4, cost: 22e3, stock: 11, sizeType: "clothing", img: EDITORIAL_IMAGES.womenLinen },
  { id: "sw-10", name: "Denim jacket", cat: "Men", price: 58e3, cost: 34e3, stock: 6, sizeType: "clothing", img: EDITORIAL_IMAGES.menDenim },
  { id: "sw-11", name: "School shirt", cat: "Kids", price: 14e3, cost: 7500, stock: 25, sizeType: "clothing", img: EDITORIAL_IMAGES.kidsPlayday },
  { id: "sw-12", name: "Canvas tote", cat: "Accessories", price: 16e3, cost: 8e3, stock: 22, sizeType: "none", img: EDITORIAL_IMAGES.accessories },
  { id: "sw-13", name: "Pleated skirt", cat: "Women", price: 38e3, cost: 21e3, stock: 8, sizeType: "clothing", img: EDITORIAL_IMAGES.womenDress },
  { id: "sw-14", name: "Polo shirt", cat: "Men", price: 24e3, cost: 13e3, stock: 19, sizeType: "clothing", img: EDITORIAL_IMAGES.menOxford },
  { id: "sw-15", name: "Denim dungarees", cat: "Kids", price: 3e4, cost: 16500, stock: 10, sizeType: "clothing", img: EDITORIAL_IMAGES.kidsPlayday },
  { id: "sw-16", name: "Silk scarf", cat: "Accessories", price: 19e3, cost: 9500, stock: 14, sizeType: "none", img: EDITORIAL_IMAGES.accessories },
  { id: "sw-17", name: "Satin camisole", cat: "Women", price: 26e3, cost: 14e3, stock: 12, sizeType: "clothing", img: EDITORIAL_IMAGES.womenLinen },
  { id: "sw-18", name: "Heavy cotton tee", cat: "Men", price: 18e3, cost: 9e3, stock: 30, sizeType: "clothing", img: EDITORIAL_IMAGES.menDenim },
  { id: "sw-19", name: "Knit beanie", cat: "Accessories", price: 12e3, cost: 6e3, stock: 15, sizeType: "none", img: EDITORIAL_IMAGES.accessories },
  { id: "sw-20", name: "Sunglasses", cat: "Accessories", price: 15e3, cost: 7e3, stock: 17, sizeType: "none", img: EDITORIAL_IMAGES.accessories }
];
function buildSeedProducts(now = Date.now()) {
  return SEED_RAW.map((item, idx) => ({
    id: item.id,
    name: item.name,
    cat: item.cat,
    priceCents: item.price * 100,
    costCents: item.cost * 100,
    stockQty: item.stock,
    outOfStock: false,
    images: [item.img],
    description: "",
    sizeType: item.sizeType,
    ...item.sizeType !== "none" ? { sizes: SIZE_TYPE_DEFAULTS[item.sizeType] } : {},
    sortOrder: idx,
    createdAt: now - (SEED_RAW.length - idx) * 1e3,
    updatedAt: now
  }));
}

// src/shared/promotions.ts
function isPromotionActiveNow(promo, now = Date.now()) {
  if (!promo.active) return false;
  if (Number.isFinite(promo.startAt) && promo.startAt > 0 && now < promo.startAt) {
    return false;
  }
  if (Number.isFinite(promo.endAt) && promo.endAt > 0 && now > promo.endAt) {
    return false;
  }
  return true;
}
function doesSaleApplyToProduct(promo, product) {
  if (promo.type !== "sale") return false;
  if (promo.appliesTo === "all") return true;
  if (promo.appliesTo === "categories") {
    const targetLower = (promo.targetCategories || []).map(
      (c) => c.trim().toLowerCase()
    );
    return targetLower.includes(product.cat.trim().toLowerCase());
  }
  if (promo.appliesTo === "products") {
    return (promo.targetProductIds || []).includes(product.id);
  }
  return false;
}
function evaluatePromoSavingsOnCart(promo, lines, subtotalCents) {
  const byProductId = {};
  if (subtotalCents <= 0) {
    return { savingsCents: 0, byProductId };
  }
  if (promo.type === "sale") {
    const pct2 = Math.min(95, Math.max(0, Number(promo.discountPercent) || 0));
    if (pct2 <= 0) return { savingsCents: 0, byProductId };
    let totalOff = 0;
    for (const line of lines) {
      if (!doesSaleApplyToProduct(promo, line.product)) continue;
      const lineSub = Math.max(0, Math.round(line.product.priceCents)) * line.qty;
      const off = Math.round(lineSub * pct2 / 100);
      totalOff += off;
      byProductId[line.product.id] = (byProductId[line.product.id] || 0) + off;
    }
    return {
      savingsCents: Math.min(subtotalCents, totalOff),
      byProductId
    };
  }
  const minSpend = Math.max(0, Math.round(promo.minSpendCents || 0));
  if (subtotalCents < minSpend) {
    return { savingsCents: 0, byProductId };
  }
  if (promo.discountMode === "fixed") {
    const fixedOff = Math.max(0, Math.round(promo.discountCents || 0));
    return {
      savingsCents: Math.min(subtotalCents, fixedOff),
      byProductId
    };
  }
  const pct = Math.min(95, Math.max(0, Number(promo.discountPercent) || 0));
  const pctOff = Math.round(subtotalCents * pct / 100);
  return {
    savingsCents: Math.min(subtotalCents, pctOff),
    byProductId
  };
}
function calculateOrderPricing(items, promotions, now = Date.now()) {
  const cleanItems = items.filter(
    (item) => item.qty > 0 && item.product && item.product.priceCents >= 0
  );
  const subtotalCents = cleanItems.reduce(
    (sum, item) => sum + Math.max(0, Math.round(item.product.priceCents)) * item.qty,
    0
  );
  const activePromos = promotions.filter((p) => isPromotionActiveNow(p, now));
  const nonStackable = activePromos.filter((p) => !p.stackable);
  const stackable = activePromos.filter((p) => p.stackable);
  let bestNonStackable = null;
  let bestNonStackableSavings = 0;
  let bestNonStackableByPid = {};
  for (const promo of nonStackable) {
    const res = evaluatePromoSavingsOnCart(promo, cleanItems, subtotalCents);
    if (res.savingsCents > bestNonStackableSavings) {
      bestNonStackableSavings = res.savingsCents;
      bestNonStackable = promo;
      bestNonStackableByPid = res.byProductId;
    }
  }
  let runningRemaining = Math.max(0, subtotalCents - bestNonStackableSavings);
  const appliedPromotions = [];
  const itemDiscountByProductId = { ...bestNonStackableByPid };
  if (bestNonStackable && bestNonStackableSavings > 0) {
    appliedPromotions.push(bestNonStackable);
  }
  for (const promo of stackable) {
    if (runningRemaining <= 0) break;
    const res = evaluatePromoSavingsOnCart(promo, cleanItems, runningRemaining);
    if (res.savingsCents > 0) {
      const capped = Math.min(runningRemaining, res.savingsCents);
      runningRemaining -= capped;
      appliedPromotions.push(promo);
      for (const [pid, off] of Object.entries(res.byProductId)) {
        itemDiscountByProductId[pid] = (itemDiscountByProductId[pid] || 0) + off;
      }
    }
  }
  const discountCents = Math.max(0, subtotalCents - runningRemaining);
  const finalTotalCents = Math.max(0, subtotalCents - discountCents);
  let spendOverNudge = null;
  if (subtotalCents > 0) {
    const unmetSpendPromos = activePromos.filter(
      (p) => p.type === "spend_over" && p.minSpendCents > subtotalCents && (p.discountMode === "fixed" ? p.discountCents > 0 : p.discountPercent > 0)
    ).sort((a, b) => a.minSpendCents - b.minSpendCents);
    if (unmetSpendPromos.length > 0) {
      const nextPromo = unmetSpendPromos[0];
      const remainingCents = Math.max(0, nextPromo.minSpendCents - subtotalCents);
      const progressPercent = Math.min(
        99,
        Math.max(4, Math.round(subtotalCents / nextPromo.minSpendCents * 100))
      );
      spendOverNudge = {
        promotion: nextPromo,
        remainingCents,
        progressPercent
      };
    }
  }
  return {
    subtotalCents,
    discountCents,
    finalTotalCents,
    appliedPromotions,
    primaryPromotion: appliedPromotions[0] || null,
    itemDiscountByProductId,
    spendOverNudge
  };
}

// src/shared/seasonal.ts
var ACTIVE_SEASONAL_THEMES = [
  "christmas",
  "new_year",
  "valentine",
  "easter",
  "eid",
  "halloween",
  "black_friday",
  "independence_day"
];
var LAGOS_OFFSET_MS = 60 * 60 * 1e3;
function normalizeSeasonalSettings(raw) {
  const base = DEFAULT_SEASONAL_SETTINGS;
  const schedules = { ...base.schedules };
  if (raw?.schedules && typeof raw.schedules === "object") {
    for (const id of ACTIVE_SEASONAL_THEMES) {
      const entry = raw.schedules[id];
      if (entry && typeof entry.startDate === "string" && typeof entry.endDate === "string") {
        schedules[id] = {
          startDate: entry.startDate.trim() || base.schedules[id].startDate,
          endDate: entry.endDate.trim() || base.schedules[id].endDate
        };
      }
    }
  }
  return {
    mode: raw?.mode === "manual" || raw?.mode === "auto" || raw?.mode === "off" ? raw.mode : base.mode,
    theme: raw?.theme && ACTIVE_SEASONAL_THEMES.includes(raw.theme) ? raw.theme : base.theme,
    fallingEffect: typeof raw?.fallingEffect === "boolean" ? raw.fallingEffect : base.fallingEffect,
    decorButtons: typeof raw?.decorButtons === "boolean" ? raw.decorButtons : base.decorButtons,
    decorImages: typeof raw?.decorImages === "boolean" ? raw.decorImages : base.decorImages,
    decorHeaderFooter: typeof raw?.decorHeaderFooter === "boolean" ? raw.decorHeaderFooter : base.decorHeaderFooter,
    intensity: raw?.intensity === "light" || raw?.intensity === "medium" || raw?.intensity === "heavy" ? raw.intensity : base.intensity,
    schedules
  };
}

// server/crypto.ts
var import_crypto = __toESM(require("crypto"), 1);
var ALGORITHM = "aes-256-gcm";
var ephemeralKey = null;
function getMasterKey() {
  const raw = process.env.ENCRYPTION_KEY?.trim();
  if (raw && raw.length >= 16) {
    const key = import_crypto.default.createHash("sha256").update(raw, "utf8").digest();
    return { key, isEphemeral: false };
  }
  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (saRaw && saRaw.length >= 64) {
    const key = import_crypto.default.createHmac("sha256", "silv-wears-korapay-vault-v1").update(saRaw, "utf8").digest();
    return { key, isEphemeral: false };
  }
  if (!ephemeralKey) {
    ephemeralKey = import_crypto.default.randomBytes(32);
  }
  return { key: ephemeralKey, isEphemeral: true };
}
function isUsingEphemeralEncryptionKey() {
  return getMasterKey().isEphemeral;
}
function encryptSecret(plaintext) {
  const { key } = getMasterKey();
  const iv = import_crypto.default.randomBytes(12);
  const cipher = import_crypto.default.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final()
  ]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64")
  };
}
function decryptSecret(payload) {
  const { key } = getMasterKey();
  const iv = Buffer.from(payload.iv, "base64");
  const authTag = Buffer.from(payload.authTag, "base64");
  const ciphertext = Buffer.from(payload.ciphertext, "base64");
  const decipher = import_crypto.default.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final()
  ]);
  return decrypted.toString("utf8");
}
function maskSecretKey(secretKey) {
  const trimmed = secretKey.trim();
  if (trimmed.length <= 8) return "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
  const last4 = trimmed.slice(-4);
  const prefixMatch = trimmed.match(/^(sk_(?:live|test)_|pk_(?:live|test)_|whsec_|re_|AIza)/i);
  const prefix = prefixMatch ? prefixMatch[1] : `${trimmed.slice(0, 4)}_`;
  return `${prefix}\u2022\u2022\u2022\u2022${last4}`;
}
function verifyKorapayWebhookSignature(payloadData, receivedSignature, secretKey) {
  if (!receivedSignature || !payloadData || !secretKey) {
    return false;
  }
  const computedHex = import_crypto.default.createHmac("sha256", secretKey).update(JSON.stringify(payloadData)).digest("hex");
  const expectedBuf = Buffer.from(computedHex, "utf8");
  const actualBuf = Buffer.from(receivedSignature.trim(), "utf8");
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return import_crypto.default.timingSafeEqual(expectedBuf, actualBuf);
}

// server/secretsVault.ts
var CACHE_TTL_MS = 3e4;
var cachedDoc = null;
function invalidateSecretsCache() {
  cachedDoc = null;
}
async function readSecretsDoc() {
  const now = Date.now();
  if (cachedDoc && now - cachedDoc.loadedAt < CACHE_TTL_MS) {
    return cachedDoc.data;
  }
  try {
    const snap = await adminDb.collection("settings").doc("secrets").get();
    const data = snap.exists ? snap.data() || {} : {};
    cachedDoc = { data, loadedAt: now };
    return data;
  } catch {
    return {};
  }
}
function decryptVaultEntry(entry) {
  if (!entry || !entry.ciphertext || !entry.iv || !entry.authTag) return null;
  try {
    const val = decryptSecret({
      ciphertext: entry.ciphertext,
      iv: entry.iv,
      authTag: entry.authTag
    }).trim();
    return val || null;
  } catch {
    return null;
  }
}
async function getVaultSecretOnly(field) {
  const doc = await readSecretsDoc();
  const entry = doc.vault?.[field];
  const fromVault = decryptVaultEntry(entry);
  if (fromVault) return fromVault;
  if (field === "korapaySecret" && doc.korapaySecretCiphertext && doc.korapaySecretIv && doc.korapaySecretAuthTag) {
    try {
      const legacy = decryptSecret({
        ciphertext: doc.korapaySecretCiphertext,
        iv: doc.korapaySecretIv,
        authTag: doc.korapaySecretAuthTag
      }).trim();
      return legacy || null;
    } catch {
      return null;
    }
  }
  return null;
}
async function getResolvedSecret(field, envNames) {
  const vaultVal = await getVaultSecretOnly(field);
  if (vaultVal) return vaultVal;
  for (const name of envNames) {
    const envVal = process.env[name]?.trim();
    if (envVal) return envVal;
  }
  return null;
}
async function getVaultConfigValue(key, envNames) {
  const doc = await readSecretsDoc();
  const raw = doc[key];
  if (typeof raw === "string" && raw.trim()) {
    return raw.trim();
  }
  for (const name of envNames) {
    const envVal = process.env[name]?.trim();
    if (envVal) return envVal;
  }
  return "";
}
function buildFieldState(doc, field, envNames) {
  const entry = doc.vault?.[field];
  if (entry?.ciphertext && entry?.iv && entry?.authTag) {
    return {
      configured: true,
      source: "vault",
      masked: entry.masked || "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022",
      updatedAt: typeof entry.updatedAt === "number" ? entry.updatedAt : doc.updatedAt || null
    };
  }
  if (field === "korapaySecret" && doc.korapaySecretCiphertext && doc.korapaySecretIv && doc.korapaySecretAuthTag) {
    return {
      configured: true,
      source: "vault",
      masked: doc.korapaySecretMasked || "sk_\u2022\u2022\u2022\u2022",
      updatedAt: typeof doc.updatedAt === "number" ? doc.updatedAt : null
    };
  }
  for (const name of envNames) {
    const envVal = process.env[name]?.trim();
    if (envVal) {
      return {
        configured: true,
        source: "env",
        masked: maskSecretKey(envVal),
        updatedAt: null
      };
    }
  }
  return {
    configured: false,
    source: "none",
    masked: null,
    updatedAt: null
  };
}
async function saveIntegrationsVault(params) {
  const now = Date.now();
  const existing = await readSecretsDoc();
  const nextVault = {
    ...existing.vault || {}
  };
  const maskedUpdated = {};
  const topLevelUpdates = {
    updatedAt: now,
    updatedBy: params.adminEmail
  };
  for (const fieldToClear of params.clearSecrets || []) {
    delete nextVault[fieldToClear];
    if (fieldToClear === "korapaySecret") {
      topLevelUpdates.korapaySecretCiphertext = "";
      topLevelUpdates.korapaySecretIv = "";
      topLevelUpdates.korapaySecretAuthTag = "";
      topLevelUpdates.korapaySecretMasked = "";
    }
  }
  for (const [rawKey, rawVal] of Object.entries(params.secrets || {})) {
    const field = rawKey;
    const trimmed = typeof rawVal === "string" ? rawVal.trim() : "";
    if (!trimmed) continue;
    const encrypted = encryptSecret(trimmed);
    const masked = maskSecretKey(trimmed);
    maskedUpdated[field] = masked;
    nextVault[field] = {
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      masked,
      updatedAt: now
    };
    if (field === "korapaySecret") {
      topLevelUpdates.korapaySecretCiphertext = encrypted.ciphertext;
      topLevelUpdates.korapaySecretIv = encrypted.iv;
      topLevelUpdates.korapaySecretAuthTag = encrypted.authTag;
      topLevelUpdates.korapaySecretMasked = masked;
    }
  }
  if (params.config) {
    if (params.config.geminiModel !== void 0) {
      topLevelUpdates.geminiModel = params.config.geminiModel.trim();
    }
    if (params.config.vapidPublicKey !== void 0) {
      topLevelUpdates.vapidPublicKey = params.config.vapidPublicKey.trim();
    }
    if (params.config.vapidSubject !== void 0) {
      topLevelUpdates.vapidSubject = params.config.vapidSubject.trim();
    }
  }
  await adminDb.collection("settings").doc("secrets").set(
    {
      ...topLevelUpdates,
      vault: nextVault
    },
    { merge: true }
  );
  invalidateSecretsCache();
  return { maskedUpdated };
}
async function getFullIntegrationsSummary(params) {
  const doc = await readSecretsDoc();
  const s = params.publicSettings;
  const geminiModel = typeof doc.geminiModel === "string" && doc.geminiModel.trim() || process.env.GEMINI_MODEL?.trim() || "gemini-4-hydrogen";
  const vapidPublicKey = typeof doc.vapidPublicKey === "string" && doc.vapidPublicKey.trim() || process.env.VAPID_PUBLIC_KEY?.trim() || process.env.VITE_VAPID_PUBLIC_KEY?.trim() || "";
  const vapidSubject = typeof doc.vapidSubject === "string" && doc.vapidSubject.trim() || process.env.VAPID_SUBJECT?.trim() || `mailto:${SUPPORT_EMAIL}`;
  const cloudinaryCloudName = (s.cloudinaryCloudName || "").trim() || (process.env.VITE_CLOUDINARY_CLOUD_NAME || "").trim();
  const cloudinaryUploadPreset = (s.cloudinaryUploadPreset || "").trim() || (process.env.VITE_CLOUDINARY_UPLOAD_PRESET || "").trim();
  const firebaseErr = getFirebaseInitError();
  const firebaseAuthMode = firebaseErr ? "unconfigured" : process.env.FIREBASE_SERVICE_ACCOUNT?.trim() ? "service_account" : "adc";
  return {
    usingEphemeralEncryptionKey: isUsingEphemeralEncryptionKey(),
    updatedAt: typeof doc.updatedAt === "number" ? doc.updatedAt : null,
    webhookUrls: {
      korapay: params.korapayWebhookUrl,
      resendAllEvents: params.resendWebhookUrl,
      cronCleanup: params.cronCleanupUrl
    },
    secrets: {
      korapaySecret: buildFieldState(doc, "korapaySecret", ["KORAPAY_SECRET_KEY"]),
      resendApiKey: buildFieldState(doc, "resendApiKey", ["RESEND_API_KEY"]),
      resendWebhookSecret: buildFieldState(doc, "resendWebhookSecret", [
        "RESEND_WEBHOOK_SECRET"
      ]),
      geminiApiKey: buildFieldState(doc, "geminiApiKey", ["GEMINI_API_KEY"]),
      vapidPrivateKey: buildFieldState(doc, "vapidPrivateKey", ["VAPID_PRIVATE_KEY"]),
      unsubscribeSecret: buildFieldState(doc, "unsubscribeSecret", [
        "UNSUBSCRIBE_SECRET"
      ]),
      cronSecret: buildFieldState(doc, "cronSecret", ["CRON_SECRET"])
    },
    config: {
      korapayEnabled: Boolean(s.korapayEnabled),
      korapayMode: s.korapayMode || "live",
      korapayPublicKey: s.korapayPublicKey || "",
      geminiModel,
      cloudinaryCloudName,
      cloudinaryUploadPreset,
      vapidPublicKey,
      vapidSubject,
      mailDomain: MAIL_DOMAIN,
      supportEmail: SUPPORT_EMAIL,
      siteOrigin: PUBLIC_ORIGIN,
      adminOrigin: ADMIN_ORIGIN,
      webmailOrigin: WEBMAIL_ORIGIN,
      firebaseProjectId: firebaseProjectId || "",
      firebaseDatabaseId: process.env.FIRESTORE_DATABASE_ID?.trim() || "(default)",
      firebaseAuthMode
    }
  };
}

// server/korapay.ts
var KORAPAY_API_BASE = "https://api.korapay.com";
function doesKorapayPaymentMatchOrder(order, verified) {
  const expectedRefs = [order.reference, order.korapayReference].filter(Boolean);
  if (!expectedRefs.includes(verified.reference)) {
    return { ok: false, mismatchReason: "Payment reference mismatch." };
  }
  if (verified.currency.toUpperCase() !== order.currency.toUpperCase()) {
    return { ok: false, mismatchReason: "Payment currency mismatch." };
  }
  const principalCents = Math.round(verified.amountMajor * 100);
  const customerPaidCents = Math.round(
    (verified.amountPaidMajor || verified.amountMajor) * 100
  );
  const feeCents = Math.round((verified.feeMajor || 0) * 100);
  if (customerPaidCents < order.totalCents - 1) {
    return { ok: false, mismatchReason: "Payment amount mismatch." };
  }
  const principalMatches = Math.abs(principalCents - order.totalCents) <= 1;
  const paidMatchesExactly = Math.abs(customerPaidCents - order.totalCents) <= 1;
  const netOfFeeMatches = feeCents > 0 && Math.abs(customerPaidCents - feeCents - order.totalCents) <= 1;
  if (!principalMatches && !paidMatchesExactly && !netOfFeeMatches) {
    return { ok: false, mismatchReason: "Payment amount mismatch." };
  }
  return { ok: true };
}
async function initializeKorapayCharge(params) {
  const res = await fetch(
    `${KORAPAY_API_BASE}/merchant/api/v1/charges/initialize`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.secretKey}`,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({
        amount: params.amountMajor,
        currency: params.currency,
        reference: params.reference,
        narration: params.narration,
        redirect_url: params.redirectUrl,
        notification_url: params.notificationUrl,
        customer: {
          name: params.customerName,
          email: params.customerEmail
        },
        merchant_bears_cost: false
      }),
      signal: AbortSignal.timeout(15e3)
    }
  );
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.status || !json?.data?.checkout_url) {
    throw new Error(
      json?.message || `Korapay initialization failed (HTTP ${res.status}).`
    );
  }
  return {
    reference: json.data.reference || params.reference,
    checkoutUrl: json.data.checkout_url
  };
}
async function verifyKorapayCharge(secretKey, reference) {
  const res = await fetch(
    `${KORAPAY_API_BASE}/merchant/api/v1/charges/${encodeURIComponent(reference)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        Accept: "application/json"
      },
      signal: AbortSignal.timeout(15e3)
    }
  );
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.status || !json?.data) {
    return {
      ok: false,
      status: "unknown",
      reference,
      amountMajor: 0,
      amountPaidMajor: 0,
      feeMajor: 0,
      currency: "",
      rawMessage: json?.message || `Korapay verification returned HTTP ${res.status}`
    };
  }
  const d = json.data;
  const principalVal = Number(d.amount ?? d.amount_paid ?? 0);
  const paidVal = Number(d.amount_paid ?? d.amount ?? 0);
  const feeVal = Number(d.fee ?? 0);
  return {
    ok: true,
    status: String(d.status || "").toLowerCase(),
    reference: String(d.reference || reference),
    amountMajor: Number.isFinite(principalVal) ? principalVal : 0,
    amountPaidMajor: Number.isFinite(paidVal) ? paidVal : 0,
    feeMajor: Number.isFinite(feeVal) ? feeVal : 0,
    currency: String(d.currency || "").toUpperCase(),
    paymentMethod: d.payment_method ? String(d.payment_method) : void 0,
    rawMessage: json.message
  };
}
async function testKorapayConnection(secretKey) {
  try {
    const res = await fetch(
      `${KORAPAY_API_BASE}/merchant/api/v1/charges/sw-conn-check-000000`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${secretKey.trim()}`,
          Accept: "application/json"
        },
        signal: AbortSignal.timeout(1e4)
      }
    );
    const json = await res.json().catch(() => null);
    const rawDetail = typeof json?.message === "string" ? json.message.trim() : typeof json?.error === "string" ? json.error.trim() : "";
    const detail = rawDetail ? `: ${rawDetail.slice(0, 140)}` : "";
    if (res.status === 401) {
      return {
        ok: false,
        message: `Korapay rejected this secret key (401${detail}). Re-copy your active Live Secret Key from Korapay Dashboard \u2192 Settings \u2192 API Configuration (keys can change after business approval).`
      };
    }
    if (res.status === 403) {
      return {
        ok: false,
        message: `Korapay blocked this key (403${detail}). Check IP Whitelisting or Live API permissions in your Korapay Dashboard security settings.`
      };
    }
    if (res.status === 404 || res.status === 400 || res.ok) {
      return {
        ok: true,
        message: "Connection verified with Korapay API."
      };
    }
    return {
      ok: false,
      message: `Korapay returned unexpected status (${res.status}${detail}).`
    };
  } catch {
    return {
      ok: false,
      message: "Could not reach Korapay API. Check network connectivity."
    };
  }
}

// server/mail/mailService.ts
var import_crypto5 = __toESM(require("crypto"), 1);

// src/shared/emailText.ts
var NAMED_ENTITIES = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  "#39": "'",
  "#x27": "'",
  ldquo: "\u201C",
  rdquo: "\u201D",
  lsquo: "\u2018",
  rsquo: "\u2019",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  bull: "\u2022",
  middot: "\xB7",
  copy: "\xA9",
  reg: "\xAE",
  trade: "\u2122",
  euro: "\u20AC",
  pound: "\xA3",
  yen: "\xA5"
};
function decodeHtmlEntities(input) {
  if (!input) return "";
  let current = String(input);
  for (let pass = 0; pass < 3; pass++) {
    const next = current.replace(
      /&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]{2,12});/g,
      (match, entity) => {
        const lower = entity.toLowerCase();
        if (lower in NAMED_ENTITIES) {
          return NAMED_ENTITIES[lower];
        }
        if (lower.startsWith("#x")) {
          const code = Number.parseInt(lower.slice(2), 16);
          if (Number.isFinite(code) && code > 0 && code <= 1114111) {
            return code === 160 ? " " : String.fromCodePoint(code);
          }
        } else if (lower.startsWith("#")) {
          const code = Number.parseInt(lower.slice(1), 10);
          if (Number.isFinite(code) && code > 0 && code <= 1114111) {
            return code === 160 ? " " : String.fromCodePoint(code);
          }
        }
        return match;
      }
    );
    if (next === current) break;
    current = next;
  }
  return current.replace(/\u00A0/g, " ");
}
function htmlEmailToCleanText(html) {
  if (!html) return "";
  let text = String(html);
  text = text.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|head|title|meta|link|object|iframe)[^>]*>[\s\S]*?<\/\1>/gi, " ");
  text = text.replace(
    /<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi,
    (_m, q1, q2, q3, inner) => {
      const href = decodeHtmlEntities((q1 || q2 || q3 || "").trim());
      const cleanInner = decodeHtmlEntities(inner.replace(/<[^>]+>/g, "")).trim();
      const safeHref = /^https?:\/\//i.test(href) || /^mailto:/i.test(href) ? href : "";
      if (!safeHref) return cleanInner;
      if (!cleanInner) return safeHref;
      if (cleanInner.includes(safeHref) || safeHref.includes(cleanInner)) {
        return cleanInner;
      }
      if (safeHref.toLowerCase().startsWith("mailto:")) {
        return cleanInner;
      }
      return `${cleanInner} (${safeHref})`;
    }
  );
  text = text.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|section|article|header|footer|h[1-6]|tr|blockquote)>/gi, "\n\n").replace(/<li\b[^>]*>/gi, "\n\u2022 ").replace(/<hr\b[^>]*>/gi, "\n---\n");
  text = text.replace(/<[^>]+>/g, "");
  text = decodeHtmlEntities(text);
  return normalizeEmailPlainText(text);
}
function normalizeEmailPlainText(input) {
  const decoded = decodeHtmlEntities(input || "");
  return decoded.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function extractEmailDisplayText(textBody, htmlBody) {
  const normalizedText = normalizeEmailPlainText(textBody || "");
  if (normalizedText) {
    return normalizedText;
  }
  return htmlEmailToCleanText(htmlBody || "");
}
function splitQuotedReply(text) {
  const clean = normalizeEmailPlainText(text);
  if (!clean) return { main: "", quoted: "" };
  const lines = clean.split("\n");
  let splitIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const isGmailAttribution = /^On\s.+wrote:$/i.test(line) || /^On\s.+/i.test(line) && i + 1 < lines.length && /wrote:$/i.test(lines[i + 1].trim());
    const isOutlookDivider = /^-{2,}\s*Original Message\s*-{2,}$/i.test(line) || /^_{4,}$/.test(line) || /^From:\s/i.test(line) && i + 1 < lines.length && /^(Sent|Date|To):/i.test(lines[i + 1].trim());
    if (isGmailAttribution || isOutlookDivider) {
      splitIdx = i;
      break;
    }
    if (line.startsWith(">") && i > 0) {
      const remaining = lines.slice(i).filter((l) => l.trim().length > 0);
      if (remaining.length > 0 && remaining.every((l) => l.trim().startsWith(">"))) {
        splitIdx = i;
        break;
      }
    }
  }
  if (splitIdx === -1) {
    return { main: clean, quoted: "" };
  }
  const main = lines.slice(0, splitIdx).join("\n").trim();
  const quoted = lines.slice(splitIdx).join("\n").trim();
  if (!main) {
    return { main: clean, quoted: "" };
  }
  return { main, quoted };
}
function makeEmailSnippet(textBody, htmlBody, maxLen = 140) {
  const full = extractEmailDisplayText(textBody, htmlBody);
  const { main } = splitQuotedReply(full);
  const singleLine = (main || full).replace(/\s+/g, " ").trim();
  if (singleLine.length <= maxLen) return singleLine;
  return `${singleLine.slice(0, maxLen - 1).trimEnd()}\u2026`;
}
function normalizeThreadSubject(raw) {
  return decodeHtmlEntities(raw || "").replace(/^((re|fwd?|aw|sv|vs):\s*)+/i, "").replace(/\s+/g, " ").trim();
}

// server/mail/pushService.ts
var import_crypto3 = __toESM(require("crypto"), 1);
var webPushLoader = null;
var cachedWebPush = null;
var configuredSignature = "";
function registerWebPushLoader(loader) {
  webPushLoader = loader;
}
function resetVapidConfigured() {
  configuredSignature = "";
}
async function getWebPush() {
  if (cachedWebPush) return cachedWebPush;
  const rawMod = webPushLoader ? await webPushLoader() : await new Function('return import("web-push")')();
  const maybeDefault = rawMod.default;
  const resolved = maybeDefault && typeof maybeDefault.setVapidDetails === "function" ? maybeDefault : rawMod;
  cachedWebPush = resolved;
  return resolved;
}
async function getVapidConfigAsync() {
  const [publicKey, privateKey, rawSubject] = await Promise.all([
    getVaultConfigValue("vapidPublicKey", ["VAPID_PUBLIC_KEY", "VITE_VAPID_PUBLIC_KEY"]),
    getResolvedSecret("vapidPrivateKey", ["VAPID_PRIVATE_KEY"]),
    getVaultConfigValue("vapidSubject", ["VAPID_SUBJECT"])
  ]);
  if (!publicKey || !privateKey) {
    return null;
  }
  const subject = rawSubject || `mailto:${SUPPORT_EMAIL}`;
  return { publicKey, privateKey, subject };
}
async function getPublicVapidKeyAsync() {
  const key = await getVaultConfigValue("vapidPublicKey", [
    "VAPID_PUBLIC_KEY",
    "VITE_VAPID_PUBLIC_KEY"
  ]);
  return key || null;
}
async function generateVapidKeyPair() {
  const webpush = await getWebPush();
  return webpush.generateVAPIDKeys();
}
async function testVapidConnection(override) {
  try {
    const saved = await getVapidConfigAsync();
    const publicKey = (override?.publicKey || "").trim() || saved?.publicKey || "";
    const privateKey = (override?.privateKey || "").trim() || saved?.privateKey || "";
    const subject = (override?.subject || "").trim() || saved?.subject || `mailto:${SUPPORT_EMAIL}`;
    if (!publicKey || !privateKey) {
      return {
        ok: false,
        message: "VAPID public and private keys are required. Click Generate VAPID Keys or paste yours."
      };
    }
    const webpush = await getWebPush();
    webpush.setVapidDetails(subject, publicKey, privateKey);
    configuredSignature = `${subject}|${publicKey}|${privateKey}`;
    const subsSnap = await adminDb.collection("push_subscriptions").get().catch(() => null);
    const deviceCount = subsSnap ? subsSnap.size : 0;
    return {
      ok: true,
      message: "Web Push VAPID key pair verified.",
      details: `${deviceCount} subscribed admin/team browser device(s) registered.`
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Invalid VAPID key pair or subject format."
    };
  }
}
async function savePushSubscription(params) {
  const now = Date.now();
  const id = import_crypto3.default.createHash("sha256").update(params.endpoint).digest("hex").slice(0, 32);
  const record = {
    id,
    email: params.email.trim().toLowerCase(),
    endpoint: params.endpoint,
    keys: params.keys,
    ...params.userAgent ? { userAgent: params.userAgent.slice(0, 200) } : {},
    ...params.host ? { host: params.host.slice(0, 120) } : {},
    createdAt: now,
    updatedAt: now
  };
  await adminDb.collection("push_subscriptions").doc(id).set(record, { merge: true });
  return record;
}
async function removePushSubscription(endpoint) {
  const id = import_crypto3.default.createHash("sha256").update(endpoint).digest("hex").slice(0, 32);
  await adminDb.collection("push_subscriptions").doc(id).delete().catch(() => {
  });
}
async function sendPushNotificationToEmails(targetEmails, payload) {
  const cfg = await getVapidConfigAsync();
  if (!cfg || targetEmails.length === 0) {
    return { sent: 0, failed: 0 };
  }
  const normalizedTargets = new Set(
    targetEmails.map((e) => e.trim().toLowerCase()).filter(Boolean)
  );
  if (normalizedTargets.size === 0) {
    return { sent: 0, failed: 0 };
  }
  const snap = await adminDb.collection("push_subscriptions").get();
  const matching = snap.docs.map((d) => d.data()).filter((sub) => normalizedTargets.has(sub.email?.toLowerCase()));
  if (matching.length === 0) {
    return { sent: 0, failed: 0 };
  }
  const webpush = await getWebPush();
  const nextSig = `${cfg.subject}|${cfg.publicKey}|${cfg.privateKey}`;
  if (configuredSignature !== nextSig) {
    webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
    configuredSignature = nextSig;
  }
  const messageJson = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || (payload.threadId ? `${WEBMAIL_ORIGIN}/?thread=${encodeURIComponent(payload.threadId)}` : WEBMAIL_ORIGIN),
    tag: payload.tag || (payload.threadId ? `mail-${payload.threadId}` : "silv-mail"),
    icon: "/pwa/mail-192.png",
    badge: "/pwa/mail-192.png"
  });
  let sent = 0;
  let failed = 0;
  await Promise.all(
    matching.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: sub.keys
          },
          messageJson
        );
        sent++;
      } catch (err) {
        failed++;
        const statusCode = err?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await adminDb.collection("push_subscriptions").doc(sub.id).delete().catch(() => {
          });
        }
      }
    })
  );
  return { sent, failed };
}

// server/mail/resendClient.ts
var import_crypto4 = __toESM(require("crypto"), 1);
async function getResendApiKeyAsync() {
  return getResolvedSecret("resendApiKey", ["RESEND_API_KEY"]);
}
async function isResendConfiguredAsync() {
  return Boolean(await getResendApiKeyAsync());
}
function verifySvixWebhookSignature(params) {
  const secretRaw = (params.secret || process.env.RESEND_WEBHOOK_SECRET || "").trim();
  if (!secretRaw || !params.svixId || !params.svixTimestamp || !params.svixSignature) {
    return false;
  }
  const tsNum = Number(params.svixTimestamp);
  if (!Number.isFinite(tsNum)) {
    return false;
  }
  const nowSec = Math.floor(Date.now() / 1e3);
  if (Math.abs(nowSec - tsNum) > 300) {
    return false;
  }
  const keyBase64 = secretRaw.startsWith("whsec_") ? secretRaw.slice(6) : secretRaw;
  let secretBytes;
  try {
    secretBytes = Buffer.from(keyBase64, "base64");
  } catch {
    return false;
  }
  if (secretBytes.length === 0) return false;
  const bodyStr = Buffer.isBuffer(params.rawBody) ? params.rawBody.toString("utf8") : params.rawBody;
  const signedContent = `${params.svixId}.${params.svixTimestamp}.${bodyStr}`;
  const expectedSig = import_crypto4.default.createHmac("sha256", secretBytes).update(signedContent).digest("base64");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  const candidates = params.svixSignature.trim().split(/\s+/);
  for (const entry of candidates) {
    const commaIdx = entry.indexOf(",");
    if (commaIdx === -1) continue;
    const version = entry.slice(0, commaIdx);
    const sigValue = entry.slice(commaIdx + 1);
    if (version !== "v1" || !sigValue) continue;
    const actualBuf = Buffer.from(sigValue, "utf8");
    if (actualBuf.length === expectedBuf.length && import_crypto4.default.timingSafeEqual(actualBuf, expectedBuf)) {
      return true;
    }
  }
  return false;
}
async function verifySvixWebhookSignatureAsync(params) {
  const resolved = (params.secret || "").trim() || await getResolvedSecret("resendWebhookSecret", ["RESEND_WEBHOOK_SECRET"]) || "";
  return verifySvixWebhookSignature({
    ...params,
    secret: resolved
  });
}
async function testResendConnection(overrideApiKey) {
  const apiKey = (overrideApiKey || "").trim() || await getResendApiKeyAsync();
  if (!apiKey) {
    return {
      ok: false,
      message: "No Resend API key saved yet. Enter your re_... key first."
    };
  }
  try {
    const res = await fetch("https://api.resend.com/domains", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(1e4)
    });
    const json = await res.json().catch(() => null);
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        message: json?.message || `Resend rejected this API key (HTTP ${res.status}). Check your key in Resend \u2192 API Keys.`
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        message: json?.message || `Resend returned HTTP ${res.status}.`
      };
    }
    const domains = Array.isArray(json?.data) ? json.data : [];
    const mailDomainEntry = domains.find(
      (d) => (d.name || "").toLowerCase() === MAIL_DOMAIN.toLowerCase()
    );
    let receivingNote = "";
    try {
      const rxRes = await fetch("https://api.resend.com/emails/receiving?limit=1", {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(1e4)
      });
      const rxJson = await rxRes.json().catch(() => null);
      if (rxRes.status === 401 || rxRes.status === 403) {
        return {
          ok: false,
          message: 'Your Resend API key only has "Sending access" \u2014 it cannot read incoming email bodies.',
          details: rxJson?.message ? `${rxJson.message}. Create a new Resend API key with Permission: "Full access", save it here, then tap Reload on empty inbox messages.` : 'Create a new Resend API key with Permission: "Full access", save it here, then tap Reload on empty inbox messages.'
        };
      }
      if (rxRes.ok) {
        receivingNote = "Inbound Receiving API: Full access verified.";
      }
    } catch {
    }
    if (mailDomainEntry) {
      const status = String(mailDomainEntry.status || "unknown");
      return {
        ok: true,
        message: `Resend API connected (${MAIL_DOMAIN}: ${status}).`,
        details: [
          `${domains.length} domain(s) found on account.`,
          receivingNote
        ].filter(Boolean).join(" ")
      };
    }
    return {
      ok: true,
      message: "Resend API key verified.",
      details: [
        domains.length > 0 ? `Domains found: ${domains.map((d) => d.name).filter(Boolean).join(", ")} (add ${MAIL_DOMAIN} in Resend \u2192 Domains if not added yet).` : `No domains added yet \u2014 add ${MAIL_DOMAIN} in Resend \u2192 Domains.`,
        receivingNote
      ].filter(Boolean).join(" ")
    };
  } catch {
    return {
      ok: false,
      message: "Could not reach Resend API. Check network connectivity."
    };
  }
}
async function testResendWebhookConfig(overrideSecret) {
  const secretRaw = (overrideSecret || "").trim() || await getResolvedSecret("resendWebhookSecret", ["RESEND_WEBHOOK_SECRET"]) || "";
  if (!secretRaw) {
    return {
      ok: false,
      message: "No Resend Webhook Signing Secret saved yet (whsec_...)."
    };
  }
  const keyBase64 = secretRaw.startsWith("whsec_") ? secretRaw.slice(6) : secretRaw;
  let bytes;
  try {
    bytes = Buffer.from(keyBase64, "base64");
  } catch {
    return {
      ok: false,
      message: "Invalid signing secret format (expected whsec_ followed by base64)."
    };
  }
  if (bytes.length < 16) {
    return {
      ok: false,
      message: "Signing secret looks too short. Copy the full whsec_... secret from your Resend Webhook settings."
    };
  }
  const ts = String(Math.floor(Date.now() / 1e3));
  const id = "msg_test_verify";
  const body = JSON.stringify({ type: "email.sent", data: { email_id: "test" } });
  const sig = import_crypto4.default.createHmac("sha256", bytes).update(`${id}.${ts}.${body}`).digest("base64");
  const ok = verifySvixWebhookSignature({
    rawBody: body,
    svixId: id,
    svixTimestamp: ts,
    svixSignature: `v1,${sig}`,
    secret: secretRaw
  });
  return ok ? {
    ok: true,
    message: "Resend webhook signing secret verified (HMAC-SHA256 SVIX ready).",
    details: `Decoded ${bytes.length}-byte secret key cleanly.`
  } : {
    ok: false,
    message: "Could not verify webhook signature with this secret."
  };
}
async function sendResendEmail(options) {
  const apiKey = await getResendApiKeyAsync();
  if (!apiKey) {
    throw new Error(
      "Resend API key is not configured yet. Add it in Admin \u2192 API Keys."
    );
  }
  const fromAddress = options.from?.trim() || `Silv Wears <${SUPPORT_EMAIL}>`;
  const body = {
    from: fromAddress,
    to: options.to,
    subject: options.subject,
    text: options.text
  };
  if (options.cc && options.cc.length > 0) body.cc = options.cc;
  if (options.replyTo) body.reply_to = options.replyTo;
  if (options.html) body.html = options.html;
  if (options.headers && Object.keys(options.headers).length > 0) {
    body.headers = options.headers;
  }
  if (options.attachments && options.attachments.length > 0) {
    body.attachments = options.attachments;
  }
  if (options.tags && options.tags.length > 0) {
    body.tags = options.tags.map((t) => ({
      name: t.name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64),
      value: t.value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64)
    }));
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.id) {
    throw new Error(
      data?.message || `Resend send failed (HTTP ${res.status})`
    );
  }
  return { id: data.id };
}
function decodeQuotedPrintable(input) {
  const unfolded = input.replace(/=\r?\n/g, "");
  const bytes = [];
  for (let i = 0; i < unfolded.length; i++) {
    const ch = unfolded[i];
    if (ch === "=" && i + 2 < unfolded.length && /^[0-9a-fA-F]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(Number.parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      const encoded = Buffer.from(ch, "utf8");
      for (const b of encoded) bytes.push(b);
    }
  }
  return Buffer.from(bytes).toString("utf8");
}
function decodeMimeTransferEncoding(body, encoding) {
  const enc = encoding.trim().toLowerCase();
  if (enc === "base64") {
    try {
      return Buffer.from(body.replace(/\s+/g, ""), "base64").toString("utf8");
    } catch {
      return body;
    }
  }
  if (enc === "quoted-printable") {
    return decodeQuotedPrintable(body);
  }
  return body;
}
function extractBodyFromRawMime(rawEml, depth = 0) {
  if (!rawEml || depth > 5) return {};
  const sepMatch = rawEml.match(/\r?\n\r?\n/);
  if (!sepMatch || sepMatch.index === void 0) return {};
  const rawHeaders = rawEml.slice(0, sepMatch.index);
  const rawBody = rawEml.slice(sepMatch.index + sepMatch[0].length);
  const unfoldedHeaders = rawHeaders.replace(/\r?\n[ \t]+/g, " ");
  const ctMatch = unfoldedHeaders.match(/^Content-Type:\s*([^\r\n]+)/im);
  const contentType = ctMatch ? ctMatch[1] : "text/plain";
  const cteMatch = unfoldedHeaders.match(/^Content-Transfer-Encoding:\s*([^\r\n]+)/im);
  const transferEncoding = cteMatch ? cteMatch[1].trim() : "";
  const dispMatch = unfoldedHeaders.match(/^Content-Disposition:\s*([^\r\n]+)/im);
  const disposition = dispMatch ? dispMatch[1].trim().toLowerCase() : "";
  if (disposition.startsWith("attachment")) {
    return {};
  }
  const boundaryMatch = contentType.match(/boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);
  if (boundaryMatch && /multipart\//i.test(contentType)) {
    const boundary = boundaryMatch[1] || boundaryMatch[2];
    if (!boundary) return {};
    const escaped = boundary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const parts = rawBody.split(new RegExp(`--${escaped}(?:--)?\\s*(?:\\r?\\n|$)`));
    let foundText;
    let foundHtml;
    for (const part of parts) {
      if (!part.trim()) continue;
      const sub = extractBodyFromRawMime(part, depth + 1);
      if (sub.text && !foundText) foundText = sub.text;
      if (sub.html && !foundHtml) foundHtml = sub.html;
    }
    return { text: foundText, html: foundHtml };
  }
  const decoded = decodeMimeTransferEncoding(rawBody, transferEncoding).trim();
  if (!decoded) return {};
  if (/text\/html/i.test(contentType)) {
    return { html: decoded };
  }
  if (/text\/plain/i.test(contentType) || !ctMatch) {
    return { text: decoded };
  }
  return {};
}
async function fetchResendReceivedEmailDetailed(emailId) {
  const apiKey = await getResendApiKeyAsync();
  if (!apiKey) {
    return {
      email: null,
      status: 401,
      errorMessage: "Resend API key is not configured. Save a Full access Resend API key in Admin \u2192 API Keys."
    };
  }
  const url = `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`;
  let res = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(1e4)
      });
    } catch {
      return {
        email: null,
        status: 502,
        errorMessage: "Network error while fetching inbound email body from Resend."
      };
    }
    if ((res.status === 404 || res.status === 429) && attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 650));
      continue;
    }
    break;
  }
  if (!res) {
    return {
      email: null,
      status: 502,
      errorMessage: "Could not reach Resend Receiving API."
    };
  }
  const rawJson = await res.json().catch(() => null);
  if (!res.ok) {
    const rawMsg = rawJson?.message || rawJson?.error || `HTTP ${res.status}`;
    const isRestricted = res.status === 401 || res.status === 403 || /restricted|send/i.test(rawMsg);
    return {
      email: null,
      status: res.status,
      errorMessage: isRestricted ? `Resend rejected reading inbound email (${rawMsg}). Your API key needs "Full access" permission in Resend \u2192 API Keys.` : `Resend Receiving API error (${rawMsg}).`
    };
  }
  const payload = rawJson && rawJson.data && typeof rawJson.data === "object" && rawJson.text === void 0 && rawJson.html === void 0 ? rawJson.data : rawJson;
  if (!payload) {
    return {
      email: null,
      status: 502,
      errorMessage: "Resend returned an empty response for this inbound email."
    };
  }
  if (!payload.text && !payload.html && payload.raw?.download_url && payload.raw.download_url.startsWith("https://")) {
    try {
      const rawRes = await fetch(payload.raw.download_url, {
        signal: AbortSignal.timeout(8e3)
      });
      if (rawRes.ok) {
        const rawText = await rawRes.text();
        if (rawText.length > 0 && rawText.length <= 1e6) {
          const extracted = extractBodyFromRawMime(rawText);
          if (extracted.text) payload.text = extracted.text;
          if (extracted.html) payload.html = extracted.html;
        }
      }
    } catch {
    }
  }
  return {
    email: payload,
    status: res.status
  };
}
async function fetchResendReceivedAttachments(emailId) {
  const apiKey = await getResendApiKeyAsync();
  if (!apiKey) return [];
  const res = await fetch(
    `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}/attachments`,
    {
      headers: { Authorization: `Bearer ${apiKey}` }
    }
  );
  if (!res.ok) return [];
  const data = await res.json().catch(() => null);
  return Array.isArray(data?.data) ? data.data : [];
}
function getUnsubscribeHmacSecretSync() {
  const explicit = process.env.UNSUBSCRIBE_SECRET?.trim() || process.env.ENCRYPTION_KEY?.trim() || process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (explicit && explicit.length >= 16) return explicit;
  return `sw-unsub-${MAIL_DOMAIN}-${process.env.FIREBASE_PROJECT_ID || "local"}`;
}
async function getUnsubscribeHmacSecretAsync() {
  const vaultUnsub = await getResolvedSecret("unsubscribeSecret", ["UNSUBSCRIBE_SECRET"]);
  if (vaultUnsub && vaultUnsub.length >= 16) return vaultUnsub;
  const envEnc = process.env.ENCRYPTION_KEY?.trim();
  if (envEnc && envEnc.length >= 16) return envEnc;
  const vaultWebhook = await getResolvedSecret("resendWebhookSecret", [
    "RESEND_WEBHOOK_SECRET"
  ]);
  if (vaultWebhook && vaultWebhook.length >= 16) return vaultWebhook;
  return getUnsubscribeHmacSecretSync();
}
function signUnsubscribeToken(email, secretOverride) {
  const cleanEmail = email.trim().toLowerCase();
  const payloadB64 = Buffer.from(cleanEmail, "utf8").toString("base64url");
  const sig = import_crypto4.default.createHmac("sha256", secretOverride || getUnsubscribeHmacSecretSync()).update(payloadB64).digest("base64url");
  return `${payloadB64}.${sig}`;
}
function verifyUnsubscribeToken(token, secretOverride) {
  const trimmed = String(token || "").trim();
  const dotIdx = trimmed.indexOf(".");
  if (dotIdx <= 0) return null;
  const payloadB64 = trimmed.slice(0, dotIdx);
  const sig = trimmed.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return null;
  const expected = import_crypto4.default.createHmac("sha256", secretOverride || getUnsubscribeHmacSecretSync()).update(payloadB64).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !import_crypto4.default.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const email = Buffer.from(payloadB64, "base64url").toString("utf8").trim().toLowerCase();
    if (!email || !email.includes("@") || email.length > 180) return null;
    return email;
  } catch {
    return null;
  }
}
async function verifyUnsubscribeTokenAsync(token) {
  const secret = await getUnsubscribeHmacSecretAsync();
  const primary = verifyUnsubscribeToken(token, secret);
  if (primary) return primary;
  return verifyUnsubscribeToken(token);
}
function buildUnsubscribeUrl(email, secretOverride) {
  const token = signUnsubscribeToken(email, secretOverride);
  return `${PUBLIC_ORIGIN}/api/unsubscribe?token=${encodeURIComponent(token)}`;
}
async function buildUnsubscribeUrlAsync(email) {
  const secret = await getUnsubscribeHmacSecretAsync();
  return buildUnsubscribeUrl(email, secret);
}
function signOrderReviewToken(payload, secretOverride) {
  const clean = {
    orderId: String(payload.orderId || "").trim(),
    orderNo: String(payload.orderNo || "").trim(),
    email: String(payload.email || "").trim().toLowerCase()
  };
  const payloadB64 = Buffer.from(JSON.stringify(clean), "utf8").toString("base64url");
  const sig = import_crypto4.default.createHmac("sha256", secretOverride || getUnsubscribeHmacSecretSync()).update(`rev.${payloadB64}`).digest("base64url");
  return `${payloadB64}.${sig}`;
}
function verifyOrderReviewToken(token, secretOverride) {
  const trimmed = String(token || "").trim();
  const dotIdx = trimmed.indexOf(".");
  if (dotIdx <= 0) return null;
  const payloadB64 = trimmed.slice(0, dotIdx);
  const sig = trimmed.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return null;
  const expected = import_crypto4.default.createHmac("sha256", secretOverride || getUnsubscribeHmacSecretSync()).update(`rev.${payloadB64}`).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !import_crypto4.default.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    );
    const orderId = String(parsed.orderId || "").trim();
    const orderNo = String(parsed.orderNo || "").trim();
    const email = String(parsed.email || "").trim().toLowerCase();
    if (!orderId || !orderNo || !email || !email.includes("@")) {
      return null;
    }
    return { orderId, orderNo, email };
  } catch {
    return null;
  }
}
async function verifyOrderReviewTokenAsync(token) {
  const secret = await getUnsubscribeHmacSecretAsync();
  const primary = verifyOrderReviewToken(token, secret);
  if (primary) return primary;
  return verifyOrderReviewToken(token);
}
function buildOrderReviewUrl(params, secretOverride) {
  const token = signOrderReviewToken(
    {
      orderId: params.orderId,
      orderNo: params.orderNo,
      email: params.email
    },
    secretOverride
  );
  const starsSuffix = params.stars && params.stars >= 1 && params.stars <= 5 ? `&stars=${Math.round(params.stars)}` : "";
  return `${PUBLIC_ORIGIN}/review?token=${encodeURIComponent(token)}${starsSuffix}`;
}
async function buildOrderReviewUrlAsync(params) {
  const secret = await getUnsubscribeHmacSecretAsync();
  return buildOrderReviewUrl(params, secret);
}

// server/mail/mailService.ts
var STALE_THREAD_HOURS = 48;
var STALE_THREAD_MS = STALE_THREAD_HOURS * 60 * 60 * 1e3;
function parseEmailHeaderAddress(raw) {
  const clean = decodeHtmlEntities(String(raw || "")).trim();
  const angleMatch = clean.match(/^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/);
  if (angleMatch) {
    const name = angleMatch[1].replace(/^["']|["']$/g, "").trim();
    const email2 = angleMatch[2].trim().toLowerCase();
    return { email: email2, name: name || email2.split("@")[0] || email2 };
  }
  const simpleMatch = clean.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  const email = (simpleMatch?.[1] || clean).trim().toLowerCase();
  return { email, name: email.split("@")[0] || email };
}
function normalizeMessageIdHeader(raw) {
  return String(raw || "").trim().replace(/^<+|>+$/g, "").slice(0, 240);
}
function parseReferencesHeader(raw) {
  if (!raw) return [];
  const text = Array.isArray(raw) ? raw.join(" ") : String(raw);
  const ids = [];
  for (const part of text.split(/\s+/)) {
    const norm = normalizeMessageIdHeader(part);
    if (norm && norm.includes("@") && !ids.includes(norm)) {
      ids.push(norm);
    }
  }
  return ids.slice(-20);
}
function computeIsThreadStale(thread, now = Date.now()) {
  if (thread.status !== "open") return false;
  if (thread.lastDirection !== "inbound") return false;
  return now - (thread.lastMessageAt || 0) >= STALE_THREAD_MS;
}
async function getAllNotifyTargets() {
  const targets = new Set(getAdminAllowlist());
  try {
    const snap = await adminDb.collection("mail_team_members").where("active", "==", true).get();
    for (const d of snap.docs) {
      const m = d.data();
      if (m.email) targets.add(m.email.toLowerCase());
    }
  } catch {
  }
  return Array.from(targets);
}
async function notifyInboundMailTargets(params) {
  const targets = params.assignedToEmail ? Array.from(/* @__PURE__ */ new Set([...getAdminAllowlist(), params.assignedToEmail.toLowerCase()])) : await getAllNotifyTargets();
  await sendPushNotificationToEmails(targets, {
    title: `New message from ${params.fromDisplay}`,
    body: `${params.subject} \u2014 ${params.snippet}`.slice(0, 140),
    threadId: params.threadId,
    url: `${WEBMAIL_ORIGIN}/?thread=${encodeURIComponent(params.threadId)}`,
    tag: `inbound-${params.threadId}`
  }).catch(() => {
  });
}
async function findOrCreateInboundThread(params) {
  const candidateRefs = Array.from(
    new Set(
      [
        ...params.inReplyTo ? [normalizeMessageIdHeader(params.inReplyTo)] : [],
        ...(params.references || []).map(normalizeMessageIdHeader)
      ].filter(Boolean)
    )
  ).slice(0, 10);
  if (candidateRefs.length > 0) {
    const byThreadRef = await adminDb.collection("mail_threads").where("rfcReferences", "array-contains-any", candidateRefs).limit(1).get();
    if (!byThreadRef.empty) {
      const doc = byThreadRef.docs[0];
      return {
        threadId: doc.id,
        existingThread: { ...doc.data(), id: doc.id }
      };
    }
    const byMsgRef = await adminDb.collection("mail_messages").where("rfcMessageId", "in", candidateRefs).limit(1).get();
    if (!byMsgRef.empty) {
      const msgThreadId = byMsgRef.docs[0].data().threadId;
      if (msgThreadId) {
        const tSnap = await adminDb.collection("mail_threads").doc(msgThreadId).get();
        if (tSnap.exists) {
          return {
            threadId: tSnap.id,
            existingThread: { ...tSnap.data(), id: tSnap.id }
          };
        }
      }
    }
  }
  const cleanSubjectNorm = normalizeThreadSubject(params.subject).toLowerCase();
  const byEmail = await adminDb.collection("mail_threads").where("customerEmail", "==", params.customerEmail.toLowerCase()).limit(25).get();
  const matchingDoc = byEmail.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0)).find(
    (t) => normalizeThreadSubject(t.subject).toLowerCase() === cleanSubjectNorm
  );
  if (matchingDoc) {
    return { threadId: matchingDoc.id, existingThread: matchingDoc };
  }
  const newId = `thr-${import_crypto5.default.randomBytes(6).toString("hex")}`;
  return { threadId: newId, existingThread: null };
}
function escapeHtmlForEmail(raw) {
  return String(raw || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function buildBrandEmailLogoLockup(storeName) {
  const escapedBrand = escapeHtmlForEmail(storeName || "Silv Wears");
  const logoSrc = escapeHtmlForEmail(`${PUBLIC_ORIGIN}/favicon-192x192.png`);
  const storeHref = escapeHtmlForEmail(PUBLIC_ORIGIN);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
    <tr>
      <td width="42" style="width:42px;padding-right:10px;vertical-align:middle;">
        <a href="${storeHref}" style="display:block;text-decoration:none;">
          <img src="${logoSrc}" alt="${escapedBrand}" width="32" height="32" style="display:block;width:32px;height:32px;max-width:32px;border-radius:8px;border:0;outline:none;text-decoration:none;" />
        </a>
      </td>
      <td style="vertical-align:middle;">
        <a href="${storeHref}" style="color:#FFFFFF;text-decoration:none;font-size:18px;font-weight:800;letter-spacing:-0.02em;white-space:nowrap;">
          ${escapedBrand}
        </a>
      </td>
    </tr>
  </table>`;
}
function buildBrandedEmailHtml(params) {
  const escapedBrand = escapeHtmlForEmail(params.storeName || "Silv Wears");
  const brandLockup = buildBrandEmailLogoLockup(params.storeName || "Silv Wears");
  const escapedHeading = params.heading ? escapeHtmlForEmail(params.heading) : "";
  const paragraphs = params.bodyText.replace(/\r\n/g, "\n").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map(
    (p) => `<p style="margin:0 0 14px;color:#E6EAF2;font-size:15px;line-height:1.6;">${escapeHtmlForEmail(p).replace(/\n/g, "<br />")}</p>`
  ).join("");
  const ctaBlock = params.ctaLabel && params.ctaUrl ? `<div style="margin:22px 0 8px;">
           <a href="${escapeHtmlForEmail(params.ctaUrl)}" style="display:inline-block;background:#8D9BFF;color:#111522;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
             ${escapeHtmlForEmail(params.ctaLabel)}
           </a>
         </div>` : "";
  const unsubBlock = params.unsubscribeUrl ? `<p style="margin:12px 0 0;font-size:12px;color:#8E96AB;">
         Don&rsquo;t want store updates? <a href="${escapeHtmlForEmail(params.unsubscribeUrl)}" style="color:#8D9BFF;text-decoration:underline;">Unsubscribe in one click</a>.
       </p>` : "";
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px 12px;background:#0D101B;color:#EEF0F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:580px;margin:0 auto;background:#161B2B;border:1px solid #2A3248;border-radius:18px;overflow:hidden;">
      <div style="padding:18px 24px;border-bottom:1px solid #2A3248;">
        ${brandLockup}
      </div>
      <div style="padding:24px;">
        ${escapedHeading ? `<h1 style="margin:0 0 14px;font-size:20px;line-height:1.25;color:#FFFFFF;">${escapedHeading}</h1>` : ""}
        ${paragraphs}
        ${ctaBlock}
      </div>
      <div style="padding:16px 24px;background:#111522;border-top:1px solid #2A3248;font-size:12px;color:#8E96AB;">
        <p style="margin:0;">
          Sent by ${escapedBrand} &middot; Need help? <a href="mailto:${escapeHtmlForEmail(SUPPORT_EMAIL)}" style="color:#8D9BFF;text-decoration:none;">${escapeHtmlForEmail(SUPPORT_EMAIL)}</a> &middot; <a href="${escapeHtmlForEmail(PUBLIC_ORIGIN)}" style="color:#8D9BFF;text-decoration:none;">Visit store</a>
        </p>
        ${unsubBlock}
      </div>
    </div>
  </body>
</html>`;
}
function formatDeliveryAddressForEmail(order) {
  const addr = order.deliveryAddress;
  if (addr) {
    const parts = [
      addr.street,
      addr.city,
      addr.lga ? `${addr.lga} LGA` : "",
      addr.state ? `${addr.state} State` : ""
    ].filter(Boolean);
    const base = parts.join(", ");
    return addr.landmark ? `${base} (Landmark: ${addr.landmark})` : base;
  }
  return order.note?.trim() || "";
}
function buildOrderConfirmationEmailHtml(order, storeName) {
  const brand = escapeHtmlForEmail(storeName || "Silv Wears");
  const firstName = escapeHtmlForEmail(
    order.customerName?.trim().split(/\s+/)[0] || "there"
  );
  const orderNo = escapeHtmlForEmail(order.orderNo);
  const orderDate = escapeHtmlForEmail(
    new Date(order.createdAt || Date.now()).toLocaleDateString("en-US", {
      day: "numeric",
      month: "short",
      year: "numeric"
    })
  );
  const paymentLabel = escapeHtmlForEmail(
    order.paymentMethod || "Confirmed Payment"
  );
  const subtotal = order.subtotalCents ?? order.totalCents;
  const discount = order.discountCents || 0;
  const deliveryLine = formatDeliveryAddressForEmail(order);
  const itemRowsHtml = order.items.map((item) => {
    const opts = [
      item.size ? `Size ${item.size}` : "",
      item.color ? item.color : ""
    ].filter(Boolean).join(" \xB7 ");
    const lineTotal = formatMoney(item.priceCents * item.qty, order.currency);
    return `<tr>
        <td style="padding:12px 0;border-bottom:1px solid #242B40;vertical-align:top;">
          <div style="font-size:14px;font-weight:600;color:#EEF0F5;">${escapeHtmlForEmail(item.name)}</div>
          ${opts ? `<div style="margin-top:2px;font-size:12px;color:#9AA3B8;">${escapeHtmlForEmail(opts)}</div>` : ""}
        </td>
        <td style="padding:12px 8px;border-bottom:1px solid #242B40;text-align:center;font-size:13px;color:#C7CEE0;vertical-align:top;white-space:nowrap;">
          &times;${item.qty}
        </td>
        <td style="padding:12px 0;border-bottom:1px solid #242B40;text-align:right;font-size:14px;font-weight:600;color:#EEF0F5;vertical-align:top;white-space:nowrap;font-variant-numeric:tabular-nums;">
          ${escapeHtmlForEmail(lineTotal)}
        </td>
      </tr>`;
  }).join("");
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px 12px;background:#0D101B;color:#EEF0F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:600px;margin:0 auto;background:#161B2B;border:1px solid #2A3248;border-radius:18px;overflow:hidden;">
      <table role="presentation" style="width:100%;border-collapse:collapse;border-bottom:1px solid #2A3248;">
        <tr>
          <td style="padding:18px 24px;">
            ${buildBrandEmailLogoLockup(storeName || "Silv Wears")}
          </td>
          <td style="padding:20px 24px;text-align:right;">
            <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:rgba(46,158,107,0.16);border:1px solid rgba(46,158,107,0.45);color:#4ADE80;font-size:11px;font-weight:700;letter-spacing:0.05em;">
              PAYMENT CONFIRMED
            </span>
          </td>
        </tr>
      </table>

      <div style="padding:24px;">
        <h1 style="margin:0 0 8px;font-size:22px;line-height:1.25;color:#FFFFFF;">
          Thank you, ${firstName}.
        </h1>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#B4BCD0;">
          Your payment has been received and order <strong style="color:#FFFFFF;">${orderNo}</strong> is confirmed. We&rsquo;re preparing your pieces now.
        </p>

        <table role="presentation" style="width:100%;border-collapse:collapse;background:#111522;border:1px solid #242B40;border-radius:12px;margin-bottom:20px;">
          <tr>
            <td style="padding:12px 16px;font-size:12px;color:#8E96AB;">
              Order Number<br />
              <strong style="font-size:14px;color:#FFFFFF;font-variant-numeric:tabular-nums;">${orderNo}</strong>
            </td>
            <td style="padding:12px 16px;font-size:12px;color:#8E96AB;">
              Date<br />
              <strong style="font-size:13px;color:#EEF0F5;">${orderDate}</strong>
            </td>
            <td style="padding:12px 16px;font-size:12px;color:#8E96AB;text-align:right;">
              Method<br />
              <strong style="font-size:13px;color:#EEF0F5;">${paymentLabel}</strong>
            </td>
          </tr>
        </table>

        <table role="presentation" style="width:100%;border-collapse:collapse;">
          <thead>
            <tr>
              <th align="left" style="padding:0 0 8px;border-bottom:1px solid #2A3248;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#8E96AB;">Item</th>
              <th align="center" style="padding:0 8px 8px;border-bottom:1px solid #2A3248;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#8E96AB;">Qty</th>
              <th align="right" style="padding:0 0 8px;border-bottom:1px solid #2A3248;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#8E96AB;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>

        <table role="presentation" style="width:100%;border-collapse:collapse;margin-top:12px;">
          ${discount > 0 ? `<tr>
                   <td style="padding:4px 0;font-size:13px;color:#9AA3B8;">Subtotal</td>
                   <td style="padding:4px 0;text-align:right;font-size:13px;color:#C7CEE0;font-variant-numeric:tabular-nums;">${escapeHtmlForEmail(formatMoney(subtotal, order.currency))}</td>
                 </tr>
                 <tr>
                   <td style="padding:4px 0;font-size:13px;color:#4ADE80;">Discount${order.promotionTitle ? ` (${escapeHtmlForEmail(order.promotionTitle)})` : ""}</td>
                   <td style="padding:4px 0;text-align:right;font-size:13px;color:#4ADE80;font-variant-numeric:tabular-nums;">&minus;${escapeHtmlForEmail(formatMoney(discount, order.currency))}</td>
                 </tr>` : ""}
          <tr>
            <td style="padding:10px 0 0;font-size:15px;font-weight:700;color:#FFFFFF;">Total Paid</td>
            <td style="padding:10px 0 0;text-align:right;font-size:18px;font-weight:800;color:#8D9BFF;font-variant-numeric:tabular-nums;">
              ${escapeHtmlForEmail(formatMoney(order.totalCents, order.currency))}
            </td>
          </tr>
        </table>

        ${deliveryLine ? `<div style="margin-top:20px;padding:12px 16px;background:#111522;border:1px solid #242B40;border-radius:12px;">
                 <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#8E96AB;margin-bottom:4px;">Delivery Details</div>
                 <div style="font-size:13px;line-height:1.5;color:#E6EAF2;">${escapeHtmlForEmail(deliveryLine)}</div>
               </div>` : ""}

        <div style="margin:24px 0 4px;">
          <a href="${escapeHtmlForEmail(PUBLIC_ORIGIN)}" style="display:inline-block;background:#8D9BFF;color:#111522;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
            Return to ${brand}
          </a>
        </div>
      </div>

      <div style="padding:16px 24px;background:#111522;border-top:1px solid #2A3248;font-size:12px;color:#8E96AB;line-height:1.5;">
        Questions about sizing or delivery? Simply reply to this email or write <a href="mailto:${escapeHtmlForEmail(SUPPORT_EMAIL)}" style="color:#8D9BFF;text-decoration:none;">${escapeHtmlForEmail(SUPPORT_EMAIL)}</a>.
      </div>
    </div>
  </body>
</html>`;
}
async function buildOrderReviewFollowUpHtmlAsync(order, storeName) {
  const brand = escapeHtmlForEmail(storeName || "Silv Wears");
  const firstName = escapeHtmlForEmail(
    order.customerName?.trim().split(/\s+/)[0] || "there"
  );
  const orderNo = escapeHtmlForEmail(order.orderNo);
  const email = (order.customerEmail || "").trim().toLowerCase();
  const starUrls = await Promise.all(
    [1, 2, 3, 4, 5].map(async (stars) => ({
      stars,
      url: await buildOrderReviewUrlAsync({
        orderId: order.id,
        orderNo: order.orderNo,
        email,
        stars
      })
    }))
  );
  const starButtons = starUrls.map(({ stars, url }) => {
    return `<td style="padding:0 4px;">
        <a href="${escapeHtmlForEmail(url)}" style="display:inline-block;min-width:44px;padding:10px 8px;border-radius:10px;background:#111522;border:1px solid #353E5C;color:#FBBF24;text-decoration:none;font-size:14px;font-weight:700;text-align:center;">
          ${stars} &#9733;
        </a>
      </td>`;
  }).join("");
  const mainReviewUrl = await buildOrderReviewUrlAsync({
    orderId: order.id,
    orderNo: order.orderNo,
    email
  });
  const itemList = order.items.map((item) => {
    const opts = [item.size, item.color].filter(Boolean).join(", ");
    return `<li style="margin:0 0 6px;color:#D6DCEB;font-size:13px;">${item.qty} &times; ${escapeHtmlForEmail(item.name)}${opts ? ` (${escapeHtmlForEmail(opts)})` : ""}</li>`;
  }).join("");
  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px 12px;background:#0D101B;color:#EEF0F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:580px;margin:0 auto;background:#161B2B;border:1px solid #2A3248;border-radius:18px;overflow:hidden;">
      <div style="padding:18px 24px;border-bottom:1px solid #2A3248;">
        ${buildBrandEmailLogoLockup(storeName || "Silv Wears")}
      </div>

      <div style="padding:24px;">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#8D9BFF;margin-bottom:8px;">
          Order ${orderNo} Delivered
        </div>
        <h1 style="margin:0 0 10px;font-size:21px;line-height:1.25;color:#FFFFFF;">
          How did we do, ${firstName}?
        </h1>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#C7CEE0;">
          We hope you&rsquo;re loving your new pieces from ${brand}. Tap a star below to rate your order in seconds:
        </p>

        <table role="presentation" style="margin:0 auto 20px;border-collapse:collapse;">
          <tr>${starButtons}</tr>
        </table>

        <div style="margin:0 0 20px;padding:14px 16px;background:#111522;border:1px solid #242B40;border-radius:12px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;color:#8E96AB;margin-bottom:8px;">
            Items in your order
          </div>
          <ul style="margin:0;padding-left:18px;">
            ${itemList}
          </ul>
        </div>

        <div style="margin:18px 0 6px;">
          <a href="${escapeHtmlForEmail(mainReviewUrl)}" style="display:inline-block;background:#8D9BFF;color:#111522;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
            Rate &amp; Review Order
          </a>
        </div>
      </div>

      <div style="padding:16px 24px;background:#111522;border-top:1px solid #2A3248;font-size:12px;color:#8E96AB;line-height:1.5;">
        Something not quite right? Reply directly to this email or contact <a href="mailto:${escapeHtmlForEmail(SUPPORT_EMAIL)}" style="color:#8D9BFF;text-decoration:none;">${escapeHtmlForEmail(SUPPORT_EMAIL)}</a> and we&rsquo;ll take care of you.
      </div>
    </div>
  </body>
</html>`;
}
async function recordSentEmail(entry) {
  const docRef = adminDb.collection("mail_sent").doc();
  const full = {
    id: docRef.id,
    ...entry
  };
  await docRef.set(full);
  return full;
}
async function resolveBroadcastRecipients(params) {
  const [ordersSnap, unsubSnap, subscribersSnap] = await Promise.all([
    adminDb.collection("orders").orderBy("createdAt", "desc").limit(3e3).get(),
    adminDb.collection("mail_unsubscribes").get(),
    adminDb.collection("mail_subscribers").where("active", "==", true).get().catch(() => ({ docs: [] }))
  ]);
  const unsubscribed = new Set(
    unsubSnap.docs.map((d) => String(d.data().email || d.id).trim().toLowerCase()).filter(Boolean)
  );
  const nameByEmail = /* @__PURE__ */ new Map();
  const activeOrderEmails = /* @__PURE__ */ new Set();
  const allCustomerEmails = /* @__PURE__ */ new Set();
  for (const doc of ordersSnap.docs) {
    const order = doc.data();
    const email = (order.customerEmail || "").trim().toLowerCase();
    if (!email || !email.includes("@")) continue;
    if (!nameByEmail.has(email) && order.customerName) {
      const first = order.customerName.trim().split(/\s+/)[0] || "";
      if (first) nameByEmail.set(email, first);
    }
    if (order.status !== "Cancelled") {
      allCustomerEmails.add(email);
    }
    if (order.status === "New" || order.status === "Paid" || order.status === "Packed") {
      activeOrderEmails.add(email);
    }
  }
  for (const doc of subscribersSnap.docs) {
    const sub = doc.data();
    const email = (sub.email || "").trim().toLowerCase();
    if (!email || !email.includes("@")) continue;
    allCustomerEmails.add(email);
    if (!nameByEmail.has(email) && sub.name) {
      const first = sub.name.trim().split(/\s+/)[0] || "";
      if (first) nameByEmail.set(email, first);
    }
  }
  let rawEmails = [];
  if (params.audienceType === "all") {
    rawEmails = Array.from(allCustomerEmails);
  } else if (params.audienceType === "active_orders") {
    rawEmails = Array.from(activeOrderEmails);
  } else {
    const unique = /* @__PURE__ */ new Set();
    for (const raw of params.customEmails || []) {
      const clean = String(raw || "").trim().toLowerCase();
      if (clean && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
        unique.add(clean);
      }
    }
    rawEmails = Array.from(unique);
  }
  let excludedUnsubscribed = 0;
  const recipients = [];
  for (const email of rawEmails) {
    if (unsubscribed.has(email)) {
      excludedUnsubscribed++;
      continue;
    }
    recipients.push({
      email,
      firstName: nameByEmail.get(email) || "there"
    });
  }
  return { recipients, excludedUnsubscribed };
}
async function sendOrderConfirmationEmail(order) {
  if (!await isResendConfiguredAsync()) return;
  const email = (order.customerEmail || "").trim().toLowerCase();
  if (!email || !email.includes("@")) return;
  try {
    const settings = await getPublicSettings();
    const storeName = settings.storeName || "Silv Wears";
    const firstName = order.customerName.trim().split(/\s+/)[0] || "there";
    const lines = order.items.map((item) => {
      const opts = [item.size, item.color].filter(Boolean).join(", ");
      return `\u2022 ${item.qty} \xD7 ${item.name}${opts ? ` (${opts})` : ""} \u2014 ${formatMoney(item.priceCents * item.qty, order.currency)}`;
    });
    const discountLines = (order.discountCents || 0) > 0 ? [
      `Subtotal: ${formatMoney(order.subtotalCents ?? order.totalCents, order.currency)}`,
      `Discount${order.promotionTitle ? ` (${order.promotionTitle})` : ""}: -${formatMoney(order.discountCents || 0, order.currency)}`
    ] : [];
    const deliveryLine = formatDeliveryAddressForEmail(order);
    const textBody = [
      `Hi ${firstName},`,
      "",
      `Payment confirmed! Thank you for shopping with ${storeName}. Order ${order.orderNo} is now confirmed and being prepared.`,
      "",
      "Order Summary:",
      ...lines,
      "",
      ...discountLines,
      `Total Paid: ${formatMoney(order.totalCents, order.currency)} (${order.paymentMethod})`,
      deliveryLine ? `Delivery: ${deliveryLine}` : "",
      "",
      `Need sizing or delivery help? Reply to this email or contact ${SUPPORT_EMAIL}.`,
      PUBLIC_ORIGIN
    ].filter((l) => l !== void 0).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    const ordersSender = buildMailAddress("orders");
    const subject = `${storeName} Order ${order.orderNo} Confirmed`;
    const fromHeader = `${storeName} <${ordersSender}>`;
    const html = buildOrderConfirmationEmailHtml(order, storeName);
    const sent = await sendResendEmail({
      from: fromHeader,
      to: [email],
      replyTo: SUPPORT_EMAIL,
      subject,
      text: textBody,
      html,
      tags: [
        { name: "kind", value: "order_confirmation" },
        { name: "order_no", value: order.orderNo }
      ]
    });
    const now = Date.now();
    await recordSentEmail({
      resendEmailId: sent.id,
      from: ordersSender,
      to: [email],
      subject,
      snippet: `Order ${order.orderNo} confirmed (${formatMoney(order.totalCents, order.currency)})`,
      kind: "order_confirmation",
      orderNo: order.orderNo,
      status: "sent",
      openCount: 0,
      createdAt: now,
      updatedAt: now
    });
  } catch {
  }
}
async function sendOrderReviewFollowUpEmail(order, sentByEmail) {
  const email = (order.customerEmail || "").trim().toLowerCase();
  if (!email || !email.includes("@")) {
    throw new Error("This order does not have a customer email address.");
  }
  if (!await isResendConfiguredAsync()) {
    throw new Error(
      "Resend API key is not configured yet. Add it in Admin \u2192 API Keys."
    );
  }
  const settings = await getPublicSettings();
  const storeName = settings.storeName || "Silv Wears";
  const firstName = order.customerName.trim().split(/\s+/)[0] || "there";
  const reviewUrl = await buildOrderReviewUrlAsync({
    orderId: order.id,
    orderNo: order.orderNo,
    email
  });
  const textBody = [
    `Hi ${firstName},`,
    "",
    `Your ${storeName} order ${order.orderNo} has been delivered!`,
    "",
    "We hope you love your pieces. Could you spare 10 seconds to leave a 1\u20135 star rating?",
    reviewUrl,
    "",
    `If anything needs attention, simply reply to this email (${SUPPORT_EMAIL}).`
  ].join("\n");
  const subject = `How was your ${storeName} order ${order.orderNo}? \u2605`;
  const fromHeader = `${storeName} <${SUPPORT_EMAIL}>`;
  const html = await buildOrderReviewFollowUpHtmlAsync(order, storeName);
  const sent = await sendResendEmail({
    from: fromHeader,
    to: [email],
    replyTo: SUPPORT_EMAIL,
    subject,
    text: textBody,
    html,
    tags: [
      { name: "kind", value: "review_followup" },
      { name: "order_no", value: order.orderNo }
    ]
  });
  const now = Date.now();
  await recordSentEmail({
    resendEmailId: sent.id,
    from: SUPPORT_EMAIL,
    to: [email],
    subject,
    snippet: `Delivery follow-up & star rating invite for ${order.orderNo}`,
    kind: "review_followup",
    orderNo: order.orderNo,
    status: "sent",
    openCount: 0,
    ...sentByEmail ? { sentByEmail } : {},
    createdAt: now,
    updatedAt: now
  });
  return { sentId: sent.id, to: email };
}
async function sendSubscriberWelcomeEmail(email, name) {
  if (!await isResendConfiguredAsync()) return;
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) return;
  try {
    const settings = await getPublicSettings();
    const storeName = settings.storeName || "Silv Wears";
    const firstName = name?.trim().split(/\s+/)[0] || "there";
    const helloSender = buildMailAddress("hello");
    const unsubUrl = await buildUnsubscribeUrlAsync(cleanEmail);
    const bodyText = [
      `Hi ${firstName},`,
      "",
      `You're on the ${storeName} list. Expect early alerts on new drops, restocks, and private member offers.`,
      "",
      `Need styling or sizing help anytime? Write to ${SUPPORT_EMAIL} or reply directly to this email.`
    ].join("\n");
    const html = buildBrandedEmailHtml({
      storeName,
      heading: `Welcome to ${storeName}`,
      bodyText,
      ctaLabel: "Browse Latest Drops",
      ctaUrl: PUBLIC_ORIGIN,
      unsubscribeUrl: unsubUrl
    });
    const sent = await sendResendEmail({
      from: `${storeName} <${helloSender}>`,
      to: [cleanEmail],
      replyTo: SUPPORT_EMAIL,
      subject: `Welcome to ${storeName} alerts`,
      text: `${bodyText}

Unsubscribe: ${unsubUrl}`,
      html,
      headers: {
        "List-Unsubscribe": `<${unsubUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"
      },
      tags: [{ name: "kind", value: "welcome" }]
    });
    const now = Date.now();
    await recordSentEmail({
      resendEmailId: sent.id,
      from: helloSender,
      to: [cleanEmail],
      subject: `Welcome to ${storeName} alerts`,
      snippet: "Footer notification subscription welcome email",
      kind: "welcome",
      status: "sent",
      openCount: 0,
      createdAt: now,
      updatedAt: now
    });
  } catch {
  }
}

// server/storeService.ts
var THIRTY_MINUTES_MS = 30 * 60 * 1e3;
var seedChecked = false;
async function ensureSeeded() {
  if (seedChecked) return;
  const metaRef = adminDb.collection("settings").doc("seed_meta");
  const metaSnap = await metaRef.get();
  if (metaSnap.exists) {
    seedChecked = true;
    return;
  }
  const batch = adminDb.batch();
  const now = Date.now();
  const pubRef = adminDb.collection("settings").doc("public");
  const pubSnap = await pubRef.get();
  if (!pubSnap.exists) {
    batch.set(pubRef, { ...DEFAULT_SETTINGS, updatedAt: now });
  }
  const existingProducts = await adminDb.collection("products").limit(1).get();
  if (existingProducts.empty) {
    const seedProducts = buildSeedProducts(now);
    for (const p of seedProducts) {
      batch.set(adminDb.collection("products").doc(p.id), p);
    }
  }
  const counterRef = adminDb.collection("counters").doc("orders");
  const counterSnap = await counterRef.get();
  if (!counterSnap.exists) {
    batch.set(counterRef, { value: 0, updatedAt: now });
  }
  batch.set(metaRef, { seededAt: now, version: 1 });
  await batch.commit();
  seedChecked = true;
}
var catalogSyncPromise = null;
async function syncCatalogCategoriesAndSizes(products, settings) {
  const { catImages: filledCatImages, changed: catChanged } = fillMissingCategoryImages(products, settings.categories, settings.catImages);
  const sizeFixes = [];
  const normalizedProducts = products.map((p) => {
    const { sizes: nextSizes, changed } = normalizeNigerianSizes(
      p.sizes,
      p.sizeType
    );
    if (changed) {
      sizeFixes.push({ id: p.id, sizes: nextSizes });
      return { ...p, sizes: nextSizes };
    }
    return p;
  });
  const nextSettings = catChanged ? { ...settings, catImages: filledCatImages } : settings;
  if (!catalogSyncPromise && (catChanged || sizeFixes.length > 0)) {
    catalogSyncPromise = (async () => {
      const now = Date.now();
      const batch = adminDb.batch();
      let writes = 0;
      if (catChanged) {
        batch.set(
          adminDb.collection("settings").doc("public"),
          { catImages: filledCatImages, updatedAt: now },
          { merge: true }
        );
        writes++;
      }
      for (const fix of sizeFixes.slice(0, 450)) {
        batch.update(adminDb.collection("products").doc(fix.id), {
          sizes: fix.sizes,
          updatedAt: now
        });
        writes++;
      }
      if (writes > 0) {
        await batch.commit();
      }
      return {
        catImages: filledCatImages,
        fixedProductIds: sizeFixes.map((f) => f.id)
      };
    })().catch((err) => {
      catalogSyncPromise = null;
      throw err;
    });
    await catalogSyncPromise.catch(() => {
    });
  } else if (!catalogSyncPromise) {
    catalogSyncPromise = Promise.resolve({
      catImages: filledCatImages,
      fixedProductIds: []
    });
  }
  return {
    settings: nextSettings,
    products: normalizedProducts
  };
}
async function autoAssignCategoryImage(category, images, currentSettings) {
  const cleanCat = sanitizeCategoryName(category);
  const firstImg = getImageUrl(images?.[0]);
  if (!cleanCat || !firstImg) return;
  const settings = currentSettings || await getPublicSettings();
  const existingKey = Object.keys(settings.catImages || {}).find(
    (k) => k.toLowerCase() === cleanCat.toLowerCase()
  );
  const existingUrl = existingKey ? settings.catImages[existingKey]?.trim() : "";
  if (existingUrl) return;
  const nextCatImages = {
    ...settings.catImages || {},
    [cleanCat]: firstImg
  };
  await adminDb.collection("settings").doc("public").set(
    {
      catImages: nextCatImages,
      updatedAt: Date.now()
    },
    { merge: true }
  );
}
function normalizeCategoryList(raw) {
  if (!Array.isArray(raw)) return [...DEFAULT_CATEGORIES];
  const seen = /* @__PURE__ */ new Set();
  const clean = [];
  for (const item of raw) {
    const c = sanitizeCategoryName(String(item || ""));
    if (!c) continue;
    const key = c.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      clean.push(c);
    }
  }
  return clean.length > 0 ? clean : [...DEFAULT_CATEGORIES];
}
function normalizeSlides(raw, fallback) {
  if (!Array.isArray(raw) || raw.length === 0) return fallback;
  return raw.filter((s) => Boolean(s && typeof s === "object")).map((s) => {
    const cat = sanitizeCategoryName(String(s.c || "")) || "Women";
    const toVal = String(s.to || "").trim();
    const btnVal = String(s.btn || "").trim();
    return {
      c: cat,
      t: String(s.t || "").trim() || cat,
      d: String(s.d || "").trim(),
      btn: btnVal || `Shop ${cat.toLowerCase()}`,
      to: toVal || cat,
      ...s.img ? { img: String(s.img) } : {}
    };
  });
}
async function getPublicSettings() {
  await ensureSeeded();
  const snap = await adminDb.collection("settings").doc("public").get();
  if (!snap.exists) {
    return { ...DEFAULT_SETTINGS };
  }
  const data = snap.data();
  return {
    ...DEFAULT_SETTINGS,
    ...data,
    storeAddress: typeof data.storeAddress === "string" ? data.storeAddress : DEFAULT_SETTINGS.storeAddress,
    deliveryNote: typeof data.deliveryNote === "string" ? data.deliveryNote : DEFAULT_SETTINGS.deliveryNote,
    mapUrl: typeof data.mapUrl === "string" ? data.mapUrl : DEFAULT_SETTINGS.mapUrl,
    showMapLink: typeof data.showMapLink === "boolean" ? data.showMapLink : DEFAULT_SETTINGS.showMapLink,
    categories: normalizeCategoryList(data.categories),
    aboutBgImage: typeof data.aboutBgImage === "string" ? data.aboutBgImage : "",
    cloudinaryCloudName: typeof data.cloudinaryCloudName === "string" ? data.cloudinaryCloudName : "",
    cloudinaryUploadPreset: typeof data.cloudinaryUploadPreset === "string" ? data.cloudinaryUploadPreset : "",
    welcomeModal: {
      ...DEFAULT_WELCOME_MODAL,
      ...data.welcomeModal && typeof data.welcomeModal === "object" ? data.welcomeModal : {}
    },
    itemRequest: {
      ...DEFAULT_ITEM_REQUEST,
      ...data.itemRequest && typeof data.itemRequest === "object" ? data.itemRequest : {}
    },
    social: {
      ...DEFAULT_SOCIAL_LINKS,
      ...data.social && typeof data.social === "object" ? data.social : {}
    },
    slides: normalizeSlides(data.slides, DEFAULT_SETTINGS.slides),
    catImages: data.catImages && typeof data.catImages === "object" ? data.catImages : {},
    seasonal: normalizeSeasonalSettings(data.seasonal)
  };
}
async function getSecretSummary(webhookUrl) {
  const snap = await adminDb.collection("settings").doc("secrets").get();
  const data = snap.exists ? snap.data() : null;
  const vault = data?.vault || void 0;
  const hasVaultKey = Boolean(
    data?.korapaySecretCiphertext || vault?.korapaySecret?.masked
  );
  const masked = typeof vault?.korapaySecret?.masked === "string" && vault.korapaySecret.masked ? vault.korapaySecret.masked : typeof data?.korapaySecretMasked === "string" && data.korapaySecretMasked ? data.korapaySecretMasked : null;
  return {
    hasSecretKey: hasVaultKey,
    secretKeyMasked: masked,
    updatedAt: typeof data?.updatedAt === "number" ? data.updatedAt : null,
    usingEphemeralEncryptionKey: isUsingEphemeralEncryptionKey(),
    webhookUrl
  };
}
async function saveKorapaySecretKey(rawSecretKey, adminEmail) {
  const { maskedUpdated } = await saveIntegrationsVault({
    adminEmail,
    secrets: { korapaySecret: rawSecretKey.trim() }
  });
  const masked = maskedUpdated.korapaySecret || "sk_\u2022\u2022\u2022\u2022";
  await recordActivity(
    adminEmail,
    "settings.korapay_key",
    `Updated Korapay secret key (${masked})`
  );
  return masked;
}
async function getDecryptedKorapaySecret() {
  return getResolvedSecret("korapaySecret", ["KORAPAY_SECRET_KEY"]);
}
async function recordActivity(who, action, text) {
  try {
    await adminDb.collection("activity_logs").add({
      ts: Date.now(),
      who: who.slice(0, 160),
      action: action.slice(0, 80),
      text: text.slice(0, 500)
    });
  } catch {
  }
}
async function listProducts() {
  await ensureSeeded();
  const snap = await adminDb.collection("products").get();
  const products = snap.docs.map((d) => ({
    ...d.data(),
    id: d.id
  }));
  products.sort(
    (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || b.createdAt - a.createdAt
  );
  return products;
}
async function listPromotions() {
  const snap = await adminDb.collection("promotions").get();
  const promos = snap.docs.map((d) => ({
    ...d.data(),
    id: d.id
  }));
  promos.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  return promos;
}
async function listActivePromotions(now = Date.now()) {
  const all = await listPromotions();
  return all.filter((p) => isPromotionActiveNow(p, now));
}
async function listOrders(limitCount = 500) {
  const snap = await adminDb.collection("orders").orderBy("createdAt", "desc").limit(limitCount).get();
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
}
async function listExpenses(limitCount = 500) {
  const snap = await adminDb.collection("expenses").orderBy("ts", "desc").limit(limitCount).get();
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
}
async function listActivityLogs(limitCount = 200) {
  const snap = await adminDb.collection("activity_logs").orderBy("ts", "desc").limit(limitCount).get();
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
}
async function listItemRequests(limitCount = 200) {
  const snap = await adminDb.collection("item_requests").orderBy("createdAt", "desc").limit(limitCount).get();
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
}
async function markOrderVerifiedPaid(orderRef, verified, source) {
  const result = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) {
      return { ok: false, mismatchReason: "Order not found." };
    }
    const order = { ...snap.data(), id: snap.id };
    if (order.paymentVerified && order.status !== "Cancelled") {
      return { ok: true, order, newlyPaid: false };
    }
    if (order.status === "Cancelled" && (order.paymentVerified || Array.isArray(order.refunds) && order.refunds.length > 0)) {
      return { ok: false, mismatchReason: "Order was already cancelled or refunded." };
    }
    const match = doesKorapayPaymentMatchOrder(order, verified);
    if (!match.ok) {
      return { ok: false, mismatchReason: match.mismatchReason };
    }
    const now = Date.now();
    let stockReleased = order.stockReleased;
    if (order.status === "Cancelled" && order.stockReleased && order.items.length > 0) {
      const qtyMap = /* @__PURE__ */ new Map();
      for (const item of order.items) {
        qtyMap.set(item.productId, (qtyMap.get(item.productId) || 0) + item.qty);
      }
      const pids = Array.from(qtyMap.keys());
      const pRefs = pids.map((pid) => adminDb.collection("products").doc(pid));
      const pSnaps = await Promise.all(pRefs.map((r) => tx.get(r)));
      pSnaps.forEach((ps, idx) => {
        if (!ps.exists) return;
        const pData = ps.data();
        if (typeof pData.stockQty === "number") {
          const nextStock = Math.max(0, pData.stockQty - (qtyMap.get(pids[idx]) || 0));
          tx.update(ps.ref, {
            stockQty: nextStock,
            outOfStock: nextStock <= 0 ? true : pData.outOfStock,
            updatedAt: now
          });
        }
      });
      stockReleased = false;
    }
    const cleanedNote = (order.note || "").replace(/\s*·\s*Auto-cancelled \(payment expired\)/g, "").replace(/^Auto-cancelled after 30-minute unpaid checkout window$/g, "").trim();
    const nextStatus = order.status === "New" || order.status === "Cancelled" ? "Paid" : order.status;
    const updated = {
      status: nextStatus,
      paymentVerified: true,
      paymentMethod: verified.paymentMethod ? `Korapay (${verified.paymentMethod})` : "Korapay",
      korapayReference: verified.reference,
      korapayChannel: verified.paymentMethod || "korapay",
      stockReleased,
      note: cleanedNote,
      expiresAt: null,
      updatedAt: now
    };
    tx.update(orderRef, updated);
    return {
      ok: true,
      order: { ...order, ...updated },
      newlyPaid: true
    };
  });
  if (result.ok && result.newlyPaid && result.order) {
    await recordActivity(
      "korapay",
      `payment.verified.${source}`,
      `${result.order.orderNo} verified PAID via Korapay (${formatMoney(result.order.totalCents, result.order.currency)}, ref: ${verified.reference})`
    );
    sendOrderConfirmationEmail(result.order).catch(() => {
    });
  }
  return result;
}
async function releaseExpiredOrders() {
  const now = Date.now();
  const snap = await adminDb.collection("orders").where("status", "==", "New").limit(50).get();
  const expiredDocs = snap.docs.filter((docSnap) => {
    const order = docSnap.data();
    return Boolean(
      order.expiresAt && order.expiresAt <= now && order.stockReserved && !order.stockReleased && !order.paymentVerified
    );
  });
  if (expiredDocs.length === 0) return 0;
  const hasKorapayCandidate = expiredDocs.some((docSnap) => {
    const order = docSnap.data();
    return Boolean(order.korapayReference || order.paymentMethod?.startsWith("Korapay"));
  });
  const korapaySecret = hasKorapayCandidate ? await getDecryptedKorapaySecret().catch(() => null) : null;
  let releasedCount = 0;
  for (const docSnap of expiredDocs) {
    const order = docSnap.data();
    const isKorapay = Boolean(
      order.korapayReference || order.paymentMethod?.startsWith("Korapay")
    );
    if (korapaySecret && isKorapay) {
      const refToVerify = order.korapayReference || order.reference;
      if (refToVerify) {
        const verified = await verifyKorapayCharge(korapaySecret, refToVerify).catch(
          () => null
        );
        if (verified?.ok && verified.status === "success") {
          const outcome = await markOrderVerifiedPaid(
            docSnap.ref,
            verified,
            "expiry_guard"
          ).catch(() => null);
          if (outcome?.ok) {
            continue;
          }
        }
      }
    }
    const released = await adminDb.runTransaction(async (tx) => {
      const freshOrderSnap = await tx.get(docSnap.ref);
      if (!freshOrderSnap.exists) return false;
      const fresh = freshOrderSnap.data();
      if (fresh.status !== "New" || fresh.paymentVerified || !fresh.stockReserved || fresh.stockReleased || !fresh.expiresAt || fresh.expiresAt > Date.now()) {
        return false;
      }
      const restoreMap = /* @__PURE__ */ new Map();
      for (const item of fresh.items) {
        restoreMap.set(
          item.productId,
          (restoreMap.get(item.productId) || 0) + item.qty
        );
      }
      const pids = Array.from(restoreMap.keys());
      const productRefs = pids.map(
        (pid) => adminDb.collection("products").doc(pid)
      );
      const productSnaps = await Promise.all(productRefs.map((ref) => tx.get(ref)));
      productSnaps.forEach((pSnap, idx) => {
        if (!pSnap.exists) return;
        const pData = pSnap.data();
        if (typeof pData.stockQty === "number") {
          const restored = pData.stockQty + (restoreMap.get(pids[idx]) || 0);
          tx.update(pSnap.ref, {
            stockQty: restored,
            outOfStock: restored <= 0 ? true : false,
            updatedAt: Date.now()
          });
        }
      });
      tx.update(docSnap.ref, {
        status: "Cancelled",
        stockReleased: true,
        note: fresh.note ? `${fresh.note} \xB7 Auto-cancelled (payment expired)` : "Auto-cancelled after 30-minute unpaid checkout window",
        updatedAt: Date.now()
      });
      return true;
    });
    if (released) {
      releasedCount++;
      await recordActivity(
        "system",
        "order.expired",
        `${order.orderNo} expired unpaid after 30m \u2014 cancelled and stock restored`
      );
    }
  }
  return releasedCount;
}
function getReservationExpiry() {
  return Date.now() + THIRTY_MINUTES_MS;
}
function getSiteUrl(reqOrigin) {
  const envUrl = process.env.PUBLIC_ORIGIN?.trim() || process.env.SITE_URL?.trim() || process.env.VITE_SITE_URL?.trim() || process.env.APP_URL?.trim();
  if (envUrl && envUrl !== "MY_APP_URL") {
    return envUrl.replace(/\/+$/, "");
  }
  if (reqOrigin && detectHostMode(reqOrigin) === "store") {
    return reqOrigin.replace(/\/+$/, "");
  }
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim();
  if (vercelHost && detectHostMode(vercelHost) === "store") {
    return `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return PUBLIC_ORIGIN;
}

// server/ogMeta.ts
function getPublicOrigin(req) {
  const protoHeader = req.headers["x-forwarded-proto"]?.split(",")[0]?.trim();
  const proto = protoHeader || req.protocol || "https";
  const hostHeader = req.headers["x-forwarded-host"]?.split(",")[0]?.trim();
  const host = hostHeader || req.get("host");
  const reqOrigin = host ? `${proto}://${host}` : "";
  return getSiteUrl(reqOrigin);
}
function escapeAttr(raw) {
  return raw.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escapeHtml(raw) {
  return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function safeJsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, "\\u003c");
}
async function findPublishedProductBySlugOrId(slugOrId) {
  const clean = slugOrId.trim().slice(0, 120);
  if (!clean || !/^[a-zA-Z0-9_-]{1,120}$/.test(clean)) {
    return null;
  }
  try {
    const directSnap = await adminDb.collection("products").doc(clean).get();
    if (directSnap.exists) {
      const data = { ...directSnap.data(), id: directSnap.id };
      if (data.status !== "draft") {
        return data;
      }
      return null;
    }
    const bySlug = await adminDb.collection("products").where("slug", "==", clean).limit(1).get();
    if (!bySlug.empty) {
      const doc = bySlug.docs[0];
      const data = { ...doc.data(), id: doc.id };
      if (data.status !== "draft") {
        return data;
      }
    }
  } catch {
  }
  return null;
}
function pickProductPreviewImage(product, origin) {
  const candidates = [];
  for (const entry of product.images || []) {
    const u = getImageUrl(entry);
    if (u) candidates.push(u);
  }
  for (const col of product.colors || []) {
    const u = col.imageUrl?.trim();
    if (u) candidates.push(u);
  }
  for (const raw of candidates) {
    if (raw.startsWith("https://") || raw.startsWith("http://")) {
      return raw;
    }
    if (raw.startsWith("/")) {
      return `${origin}${raw}`;
    }
  }
  return `${origin}/og-brand.png`;
}
async function buildProductOgMeta(slugOrId, origin) {
  const [product, settings] = await Promise.all([
    findPublishedProductBySlugOrId(slugOrId),
    getPublicSettings().catch(() => null)
  ]);
  const storeName = settings?.storeName || "Silv Wears";
  const currency = settings?.currency || "NGN";
  const brandImage = `${origin}/og-brand.png`;
  if (!product) {
    return {
      title: `${storeName} \u2014 Clothing & accessories for the whole family`,
      description: "Clothing and accessories for women, men, and kids. Shop online with Korapay or order via WhatsApp.",
      imageUrl: brandImage,
      imageAlt: `${storeName} storefront logo`,
      canonicalUrl: `${origin}/`,
      siteName: storeName,
      type: "website",
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "Store",
        name: storeName,
        url: `${origin}/`,
        image: brandImage
      }
    };
  }
  const priceFormatted = formatMoney(product.priceCents, currency);
  const imageUrl = pickProductPreviewImage(product, origin);
  const slugPath = encodeURIComponent(product.slug || product.id);
  const canonicalUrl = `${origin}/product/${slugPath}`;
  const isAvailable = !product.outOfStock && (typeof product.stockQty !== "number" || product.stockQty > 0);
  const metaBits = [
    priceFormatted,
    product.brand ? `${product.brand}` : "",
    product.cat ? `${product.cat}` : "",
    isAvailable ? `Shop online on ${storeName}` : `Currently out of stock`
  ].filter(Boolean);
  return {
    title: `${product.name} (${priceFormatted}) \u2014 ${storeName}`,
    description: metaBits.join(" \xB7 ").slice(0, 160),
    imageUrl,
    imageAlt: product.name,
    canonicalUrl,
    siteName: storeName,
    type: "product",
    priceAmount: centsToMajor(product.priceCents),
    priceCurrency: currency,
    availability: isAvailable ? "in stock" : "out of stock",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.name,
      image: [imageUrl],
      category: product.cat,
      ...product.brand ? { brand: { "@type": "Brand", name: product.brand } } : {},
      offers: {
        "@type": "Offer",
        price: centsToMajor(product.priceCents),
        priceCurrency: currency,
        availability: isAvailable ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        url: canonicalUrl
      }
    }
  };
}
function injectOgMetaIntoHtml(baseHtml, meta) {
  const tags = [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeAttr(meta.description)}" />`,
    `<link rel="canonical" href="${escapeAttr(meta.canonicalUrl)}" />`,
    `<meta property="og:site_name" content="${escapeAttr(meta.siteName)}" />`,
    `<meta property="og:type" content="${meta.type}" />`,
    `<meta property="og:url" content="${escapeAttr(meta.canonicalUrl)}" />`,
    `<meta property="og:title" content="${escapeAttr(meta.title)}" />`,
    `<meta property="og:description" content="${escapeAttr(meta.description)}" />`,
    `<meta property="og:image" content="${escapeAttr(meta.imageUrl)}" />`,
    `<meta property="og:image:secure_url" content="${escapeAttr(meta.imageUrl)}" />`,
    `<meta property="og:image:alt" content="${escapeAttr(meta.imageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeAttr(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeAttr(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeAttr(meta.imageUrl)}" />`,
    ...meta.priceAmount !== void 0 && meta.priceCurrency ? [
      `<meta property="product:price:amount" content="${meta.priceAmount}" />`,
      `<meta property="product:price:currency" content="${escapeAttr(meta.priceCurrency)}" />`
    ] : [],
    ...meta.availability ? [
      `<meta property="product:availability" content="${escapeAttr(meta.availability)}" />`
    ] : [],
    `<script type="application/ld+json">${safeJsonLd(meta.jsonLd)}</script>`
  ].join("\n    ");
  const cleaned = baseHtml.replace(/<title>[\s\S]*?<\/title>/i, "").replace(/<meta[^>]+name=["']description["'][^>]*>\s*/gi, "").replace(/<meta[^>]+property=["']og:[^"']+["'][^>]*>\s*/gi, "").replace(/<meta[^>]+property=["']product:[^"']+["'][^>]*>\s*/gi, "").replace(/<meta[^>]+name=["']twitter:[^"']+["'][^>]*>\s*/gi, "").replace(/<link[^>]+rel=["']canonical["'][^>]*>\s*/gi, "").replace(/<script[^>]+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, "");
  if (cleaned.includes("</head>")) {
    return cleaned.replace("</head>", `    ${tags}
  </head>`);
  }
  return cleaned;
}
function readBaseHtmlTemplate() {
  const candidates = [
    import_path2.default.resolve(process.cwd(), "dist/index.html"),
    import_path2.default.resolve(process.cwd(), "../dist/index.html"),
    import_path2.default.resolve(process.cwd(), "index.html")
  ];
  for (const p of candidates) {
    try {
      if (import_fs2.default.existsSync(p)) {
        return import_fs2.default.readFileSync(p, "utf8");
      }
    } catch {
    }
  }
  return null;
}
function renderFallbackOgHtml(meta) {
  return injectOgMetaIntoHtml(
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body>
    <p><a href="${escapeAttr(meta.canonicalUrl)}">${escapeHtml(meta.title)}</a></p>
  </body>
</html>`,
    meta
  );
}

// server/pwaManifest.ts
function resolveRequestHost(req) {
  const forwarded = req.headers["x-forwarded-host"]?.split(",")[0]?.trim();
  return forwarded || req.get("host") || "";
}
function getHostPwaConfig(hostOrMode) {
  const mode = hostOrMode === "admin" || hostOrMode === "webmail" || hostOrMode === "store" ? hostOrMode : detectHostMode(hostOrMode);
  if (mode === "admin") {
    return {
      mode: "admin",
      id: "/?pwa=admin",
      name: "Silv Wears Admin",
      shortName: "SW Admin",
      description: "Orders, catalog, expenses, analytics, and team management for Silv Wears.",
      themeColor: "#0E1017",
      backgroundColor: "#0E1017",
      appleTouchIcon: "/pwa/admin-apple-touch-icon.png?v=1",
      icon192: "/pwa/admin-192.png?v=1",
      icon512: "/pwa/admin-512.png?v=1",
      iconMaskable512: "/pwa/admin-maskable-512.png?v=1",
      origin: ADMIN_ORIGIN
    };
  }
  if (mode === "webmail") {
    return {
      mode: "webmail",
      id: "/?pwa=webmail",
      name: "Silv Wears Mail",
      shortName: "SW Mail",
      description: "Support inbox, threaded replies, team assignments, and broadcasts for Silv Wears.",
      themeColor: "#0B1120",
      backgroundColor: "#0B1120",
      appleTouchIcon: "/pwa/mail-apple-touch-icon.png?v=1",
      icon192: "/pwa/mail-192.png?v=1",
      icon512: "/pwa/mail-512.png?v=1",
      iconMaskable512: "/pwa/mail-maskable-512.png?v=1",
      origin: WEBMAIL_ORIGIN
    };
  }
  return {
    mode: "store",
    id: "/",
    name: "Silv Wears",
    shortName: "Silv Wears",
    description: "Clothing and accessories for women, men, and kids. Shop online with Korapay or order via WhatsApp.",
    themeColor: "#111522",
    backgroundColor: "#111522",
    appleTouchIcon: "/pwa/store-apple-touch-icon.png?v=1",
    icon192: "/pwa/store-192.png?v=1",
    icon512: "/pwa/store-512.png?v=1",
    iconMaskable512: "/pwa/store-maskable-512.png?v=1",
    origin: PUBLIC_ORIGIN
  };
}
function buildManifestJson(host) {
  const cfg = getHostPwaConfig(host);
  return {
    id: cfg.id,
    name: cfg.name,
    short_name: cfg.shortName,
    description: cfg.description,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: cfg.backgroundColor,
    theme_color: cfg.themeColor,
    categories: cfg.mode === "store" ? ["shopping", "lifestyle"] : ["business", "productivity"],
    icons: [
      {
        src: cfg.icon192,
        sizes: "192x192",
        type: "image/png",
        purpose: "any"
      },
      {
        src: cfg.icon512,
        sizes: "512x512",
        type: "image/png",
        purpose: "any"
      },
      {
        src: cfg.iconMaskable512,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable"
      }
    ]
  };
}
function injectHostPwaTagsIntoHtml(html, host) {
  const cfg = getHostPwaConfig(host);
  const pwaMeta = [
    `<link rel="manifest" href="/manifest.webmanifest" />`,
    `<meta name="theme-color" content="${cfg.themeColor}" />`,
    `<meta name="apple-mobile-web-app-capable" content="yes" />`,
    `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />`,
    `<meta name="apple-mobile-web-app-title" content="${cfg.shortName}" />`,
    `<meta name="mobile-web-app-capable" content="yes" />`,
    `<link rel="apple-touch-icon" sizes="180x180" href="${cfg.appleTouchIcon}" />`,
    ...cfg.mode !== "store" ? [`<meta name="robots" content="noindex, nofollow, noarchive" />`] : []
  ].join("\n    ");
  let out = html.replace(/<link[^>]+rel=["']manifest["'][^>]*>\s*/gi, "").replace(/<meta[^>]+name=["']theme-color["'][^>]*>\s*/gi, "").replace(/<meta[^>]+name=["']apple-mobile-web-app-[^"']+["'][^>]*>\s*/gi, "").replace(/<meta[^>]+name=["']mobile-web-app-capable["'][^>]*>\s*/gi, "").replace(/<link[^>]+rel=["']apple-touch-icon["'][^>]*>\s*/gi, "");
  if (cfg.mode !== "store") {
    out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${cfg.name}</title>`).replace(/<meta[^>]+name=["']robots["'][^>]*>\s*/gi, "");
  }
  if (out.includes("</head>")) {
    out = out.replace("</head>", `    ${pwaMeta}
  </head>`);
  }
  return out;
}

// server/routes/adminRoutes.ts
var import_crypto7 = __toESM(require("crypto"), 1);
var import_fs3 = __toESM(require("fs"), 1);
var import_path3 = __toESM(require("path"), 1);
var import_express = require("express");
var import_zod = require("zod");
var import_firestore2 = require("firebase-admin/firestore");

// server/gemini.ts
var import_genai = require("@google/genai");
var VALID_FALLBACK_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite"
];
var DEPRECATED_MODEL_RE = /(gemini-1\.|gemini-2\.|gemini-pro$)/i;
var BLOCKED_WATERMARK_HOSTS = [
  "shutterstock.com",
  "gettyimages.com",
  "gettyimages.co.uk",
  "alamy.com",
  "istockphoto.com",
  "dreamstime.com",
  "123rf.com",
  "depositphotos.com",
  "vecteezy.com",
  "canstockphoto.com",
  "pond5.com",
  "agefotostock.com",
  "bigstockphoto.com",
  "vectorstock.com",
  "megapixl.com",
  "colourbox.com",
  "panthermedia.net"
];
var BAD_IMAGE_URL_RE = /(shutterstock|gettyimages|alamy|istockphoto|dreamstime|123rf|depositphotos|vecteezy|placeholder|no[-_]?image|avatar|favicon|sprite|spacer|1x1|blank\.|\.svg(\?|$)|\.gif(\?|$))/i;
async function getModelQueue(preferFast = false, overrideModel) {
  const configuredModel = (overrideModel || "").trim() || await getVaultConfigValue("geminiModel", ["GEMINI_MODEL"]);
  const safePreferred = configuredModel && !DEPRECATED_MODEL_RE.test(configuredModel) ? configuredModel : preferFast ? "gemini-3.5-flash-lite" : "gemini-4-hydrogen";
  const ordered = preferFast ? [safePreferred, "gemini-3.5-flash-lite", "gemini-4-hydrogen"] : [safePreferred, ...VALID_FALLBACK_MODELS];
  return Array.from(new Set(ordered));
}
function getThinkingConfig(model) {
  if (model === "gemini-4-hydrogen") {
    return { thinkingLevel: import_genai.ThinkingLevel.LOW };
  }
  if (model === "gemini-3.5-flash-lite") {
    return { thinkingLevel: import_genai.ThinkingLevel.MINIMAL };
  }
  return void 0;
}
async function getGeminiClient(overrideApiKey) {
  const apiKey = (overrideApiKey || "").trim() || await getResolvedSecret("geminiApiKey", ["GEMINI_API_KEY"]);
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set. Add your Gemini API key in Admin \u2192 API Keys.");
  }
  return new import_genai.GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}
async function testGeminiConnection(options) {
  try {
    const ai = await getGeminiClient(options?.apiKey);
    const queue = await getModelQueue(true, options?.model);
    let lastErr = null;
    for (const model of queue) {
      try {
        const thinkingConfig = getThinkingConfig(model);
        const res = await ai.models.generateContent({
          model,
          contents: "Reply with OK",
          config: {
            maxOutputTokens: 8,
            ...thinkingConfig ? { thinkingConfig } : {}
          }
        });
        const text = res.text?.trim() || "OK";
        return {
          ok: true,
          message: `Gemini API connected cleanly (${model}).`,
          details: `Model responded: "${text.slice(0, 40)}"`
        };
      } catch (err) {
        lastErr = err;
        if (!isRetryableModelError(err)) {
          throw err;
        }
      }
    }
    throw lastErr || new Error("No Gemini model succeeded.");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err || "");
    if (msg.includes("GEMINI_API_KEY is not set")) {
      return { ok: false, message: "No Gemini API key saved yet. Enter an AIza... key first." };
    }
    if (msg.includes("API_KEY_INVALID") || msg.includes("API key not valid") || msg.includes("401")) {
      return {
        ok: false,
        message: "Gemini rejected this API key. Check your key from Google AI Studio."
      };
    }
    if (msg.includes("PERMISSION_DENIED") || msg.includes("403")) {
      return {
        ok: false,
        message: "Gemini API access denied (403). Check API restrictions on this key."
      };
    }
    return {
      ok: false,
      message: msg.slice(0, 180) || "Gemini connection test failed."
    };
  }
}
function getErrorStatus(err) {
  if (!err || typeof err !== "object") return void 0;
  const e = err;
  if (typeof e.status === "number") return e.status;
  if (typeof e.code === "number") return e.code;
  return void 0;
}
function isRetryableModelError(err) {
  const status = getErrorStatus(err);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 404) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err || "");
  return msg.includes("503") || msg.includes("UNAVAILABLE") || msg.includes("high demand") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("429") || msg.includes("NOT_FOUND") || msg.includes("overloaded") || msg.includes("try again");
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function toTitleCaseCategory(raw) {
  const clean = sanitizeCategoryName(raw);
  if (!clean) return "";
  return clean.split(/\s+/).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ").slice(0, 40);
}
function sanitizeDetectedColors(rawColors, imageCount) {
  if (!Array.isArray(rawColors)) return [];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of rawColors) {
    if (!item || typeof item !== "object") continue;
    const obj = item;
    const cleanName = String(obj.name || "").replace(/["'<>|]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const rawIdx = typeof obj.imageIndex === "number" && Number.isFinite(obj.imageIndex) ? Math.round(obj.imageIndex) : null;
    const validIdx = rawIdx !== null && rawIdx >= 0 && rawIdx < imageCount ? rawIdx : null;
    out.push({
      name: cleanName,
      hex: normalizeHexColor(typeof obj.hex === "string" ? obj.hex : ""),
      imageIndex: validIdx
    });
    if (out.length >= 20) break;
  }
  return out;
}
async function generateStructuredJson(parts, responseSchema, options) {
  const ai = await getGeminiClient();
  const modelQueue = await getModelQueue(Boolean(options?.preferFast));
  let responseText = "";
  let lastError = null;
  for (let i = 0; i < modelQueue.length; i++) {
    const model = modelQueue[i];
    const thinkingConfig = getThinkingConfig(model);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: { parts },
          config: {
            responseMimeType: "application/json",
            responseSchema,
            ...thinkingConfig ? { thinkingConfig } : {}
          }
        });
        const text = response.text?.trim() || "";
        if (!text) {
          throw new Error("Empty response from Gemini.");
        }
        responseText = text;
        break;
      } catch (err) {
        lastError = err;
        if (!isRetryableModelError(err)) {
          throw err;
        }
        if (attempt === 0) {
          await sleep(400);
        }
      }
    }
    if (responseText) break;
  }
  if (!responseText) {
    throw lastError || new Error("Empty response from Gemini. Please try again.");
  }
  return responseText;
}
function buildNumberedImageParts(prompt, images) {
  const parts = [{ text: prompt }];
  images.forEach((img, idx) => {
    parts.push({ text: `Image ${idx}:` });
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.imageBase64
      }
    });
  });
  return parts;
}
async function synthesizeProductFromImage(input) {
  const normalizedImages = Array.isArray(input.images) && input.images.length > 0 ? input.images.slice(0, 8) : input.imageBase64 ? [
    {
      imageBase64: input.imageBase64,
      mimeType: input.mimeType || "image/jpeg"
    }
  ] : [];
  if (normalizedImages.length === 0) {
    throw new Error("No product images supplied for analysis.");
  }
  const cats = input.categories.slice(0, 50).map((c) => sanitizeCategoryName(c)).filter(Boolean);
  const known = input.brands.slice(0, 100).map(String).filter(Boolean);
  const prompt = `You are a product copywriter and fashion merchandiser for a clothing and accessories store. You are given ${normalizedImages.length} photo(s) of this product, labeled Image 0 through Image ${normalizedImages.length - 1}. Image 0 is the main cover photo.
Analyze ALL uploaded photos and fill in the listing:
Rules:
- name: a refined, appealing product title (max 8 words). No brand in the title unless it is clearly visible on the item. Do not lock the title to a single color if multiple color variants are shown across the photos.
- short_name: a crisp short label for product cards, 2 to 4 words and at most 28 characters (no brand unless essential).
- brand: only if a logo or label is clearly visible; otherwise an empty string. If it matches one of these known brands, use that exact spelling: ${known.join(", ") || "(none)"}.
- category: pick the best fit from the store's current categories (${cats.join(", ") || "Women, Men, Kids, Accessories"}). If nothing in that list fits the item well, return a new short category name (1 to 2 words, singular, Title Case, like "Hoodie" or "Wrist Watch").
- description: a crisp promotional blurb of 10 to 20 words, in this tone: ${input.tone || "warm and confident"}. Plain text, no emojis, no hype claims you cannot see in the photos.
- base_price: your estimate of the raw cost / market value as a number in ${input.currency || "NGN"}. It is only a starting point for the owner to review.
- size_type: "clothing", "shoes" or "none".
- sizes: ALWAYS use standard Nigerian retail sizes \u2014 NEVER use "US" or "UK" labels (do not write "US 7" or "UK 8"). For "shoes", use Nigerian/EU numbers like ["38", "39", "40", "41", "42", "43", "44", "45", "46"] (choose the realistic range for that footwear). For "clothing", ALWAYS use sizes from M up to XXXL (or XXXXL at most): e.g. ["M", "L", "XL", "XXL", "XXXL"] (never return "XS", "S", or anything above "XXXXL"), or standard waist numbers like ["30", "32", "34", "36", "38"] for trousers/jeans. For "none", return [].
- colors: inspect EVERY image (Image 0 to Image ${normalizedImages.length - 1}) and list every distinct available color of the garment/accessory shown (ignore background props/walls/skin tones). For each color return:
  - name: concise retail color name in Title Case (e.g. "Midnight Black", "Royal Blue", "Cream", "Olive Green").
  - hex: accurate 6-digit hex color code (e.g. "#1E3A8A").
  - imageIndex: integer index (0 to ${normalizedImages.length - 1}) of the photo that best showcases that color (multiple colors may point to the same imageIndex if shown side-by-side in one collage photo). Deduplicate identical colors across photos.`;
  const responseSchema = {
    type: import_genai.Type.OBJECT,
    properties: {
      name: { type: import_genai.Type.STRING },
      short_name: { type: import_genai.Type.STRING },
      brand: { type: import_genai.Type.STRING },
      category: { type: import_genai.Type.STRING },
      description: { type: import_genai.Type.STRING },
      base_price: { type: import_genai.Type.NUMBER },
      size_type: {
        type: import_genai.Type.STRING,
        enum: ["clothing", "shoes", "none"]
      },
      sizes: {
        type: import_genai.Type.ARRAY,
        items: { type: import_genai.Type.STRING }
      },
      colors: {
        type: import_genai.Type.ARRAY,
        items: {
          type: import_genai.Type.OBJECT,
          properties: {
            name: { type: import_genai.Type.STRING },
            hex: { type: import_genai.Type.STRING },
            imageIndex: { type: import_genai.Type.INTEGER }
          },
          required: ["name", "hex", "imageIndex"]
        }
      }
    },
    required: [
      "name",
      "short_name",
      "brand",
      "category",
      "description",
      "base_price",
      "size_type",
      "sizes",
      "colors"
    ]
  };
  const parts = buildNumberedImageParts(prompt, normalizedImages);
  const responseText = await generateStructuredJson(parts, responseSchema, {
    preferFast: Boolean(input.fastMode)
  });
  const parsed = JSON.parse(responseText);
  const sizeType = parsed.size_type === "clothing" || parsed.size_type === "shoes" || parsed.size_type === "none" ? parsed.size_type : "none";
  const rawName = String(parsed.name || "").trim().slice(0, 120);
  const rawShortName = String(parsed.short_name || "").replace(/[<>|]/g, "").trim().slice(0, 28);
  const rawCategory = toTitleCaseCategory(String(parsed.category || ""));
  const matchedExisting = cats.find(
    (c) => c.toLowerCase() === rawCategory.toLowerCase()
  );
  const rawSizes = Array.isArray(parsed.sizes) ? parsed.sizes.map((s) => String(s).trim()).filter(Boolean).slice(0, 20) : [];
  const normalizedSizesRaw = normalizeNigerianSizes(rawSizes, sizeType).sizes;
  const normalizedSizes = normalizedSizesRaw.length > 0 ? normalizedSizesRaw : sizeType === "clothing" ? SIZE_TYPE_DEFAULTS.clothing : sizeType === "shoes" ? SIZE_TYPE_DEFAULTS.shoes : [];
  return {
    name: rawName,
    short_name: rawShortName,
    brand: String(parsed.brand || "").trim().slice(0, 80),
    category: matchedExisting || rawCategory || cats[0] || "Women",
    description: String(parsed.description || "").trim().slice(0, 2e3),
    base_price: typeof parsed.base_price === "number" && Number.isFinite(parsed.base_price) ? Math.max(0, parsed.base_price) : 0,
    size_type: sizeType,
    sizes: normalizedSizes,
    colors: sanitizeDetectedColors(parsed.colors, normalizedImages.length)
  };
}
async function analyzeProductColorsFromImages(images, context) {
  const limited = images.slice(0, 8);
  if (limited.length === 0) {
    throw new Error("No product images supplied for color analysis.");
  }
  const label = [context?.name, context?.cat].filter(Boolean).join(" \xB7 ");
  const prompt = `You are a fashion merchandiser analyzing ${limited.length} product photo(s)${label ? ` for "${label}"` : ""}, labeled Image 0 through Image ${limited.length - 1}.
Inspect EVERY uploaded image carefully and identify all distinct product colors available for this item (focus ONLY on the garment, footwear, or accessory being sold \u2014 ignore backgrounds, walls, mannequins, or skin tones).
Rules:
- Return one entry per distinct color found across the images (deduplicate if multiple photos show the exact same color variant).
- name: clear, shopper-friendly Title Case color name (max 3 words, e.g. "Midnight Black", "Royal Blue", "Sage Green", "Burgundy", "Off White").
- hex: accurate 6-digit hex color code representing that fabric/material shade (e.g. "#1F2937").
- imageIndex: integer (0 to ${limited.length - 1}) of the photo that best displays that color. If multiple colors are shown together in one collage/multi-item photo, map each of those colors to that photo's imageIndex.`;
  const responseSchema = {
    type: import_genai.Type.OBJECT,
    properties: {
      colors: {
        type: import_genai.Type.ARRAY,
        items: {
          type: import_genai.Type.OBJECT,
          properties: {
            name: { type: import_genai.Type.STRING },
            hex: { type: import_genai.Type.STRING },
            imageIndex: { type: import_genai.Type.INTEGER }
          },
          required: ["name", "hex", "imageIndex"]
        }
      }
    },
    required: ["colors"]
  };
  const parts = buildNumberedImageParts(prompt, limited);
  const responseText = await generateStructuredJson(parts, responseSchema);
  const parsed = JSON.parse(responseText);
  return sanitizeDetectedColors(parsed.colors, limited.length);
}
async function groupBulkProductImages(images) {
  const limited = images.slice(0, 50);
  if (limited.length === 0) {
    return [];
  }
  if (limited.length === 1) {
    return [{ imageIndices: [0], hintTitle: "Product 1" }];
  }
  const prompt = `You are a visual fashion merchandiser organizing ${limited.length} uploaded product photos (labeled Image 0 through Image ${limited.length - 1}) for bulk store listing.
Your job is to group photos that belong to the EXACT SAME product into one group:
Rules:
1. PAIR INTO THE SAME GROUP whenever two or more photos show:
   - Different colorways / colors of the EXACT SAME item design (matching silhouette, cut, collar/neckline, pockets, stitching, embroidery/print motif, pattern layout, or shoe paneling/sole \u2014 only the color differs).
   - Different angles, close-ups, front/back views, or hanger vs model shots of the EXACT SAME item.
2. KEEP IN SEPARATE GROUPS whenever photos show genuinely different products/designs (even if they are the same category like two different shirts or two different sneakers).
3. Every image index from 0 to ${limited.length - 1} MUST appear in EXACTLY ONE group (do not omit any index and do not duplicate any index).
4. For each group, provide:
   - imageIndices: array of integer indices belonging to that product (ordered with the best cover shot first).
   - hintTitle: short 2\u20135 word product label (e.g. "Embroidered Camp Collar Shirt").`;
  const responseSchema = {
    type: import_genai.Type.OBJECT,
    properties: {
      groups: {
        type: import_genai.Type.ARRAY,
        items: {
          type: import_genai.Type.OBJECT,
          properties: {
            imageIndices: {
              type: import_genai.Type.ARRAY,
              items: { type: import_genai.Type.INTEGER }
            },
            hintTitle: { type: import_genai.Type.STRING }
          },
          required: ["imageIndices", "hintTitle"]
        }
      }
    },
    required: ["groups"]
  };
  const parts = buildNumberedImageParts(prompt, limited);
  const responseText = await generateStructuredJson(parts, responseSchema, {
    preferFast: true
  });
  const parsed = JSON.parse(responseText);
  const assigned = /* @__PURE__ */ new Set();
  const sanitizedGroups = [];
  for (const rawGroup of parsed.groups || []) {
    if (!Array.isArray(rawGroup?.imageIndices)) continue;
    const validIndices = [];
    for (const rawIdx of rawGroup.imageIndices) {
      if (typeof rawIdx !== "number" || !Number.isFinite(rawIdx)) continue;
      const idx = Math.round(rawIdx);
      if (idx < 0 || idx >= limited.length || assigned.has(idx)) continue;
      assigned.add(idx);
      validIndices.push(idx);
    }
    if (validIndices.length === 0) continue;
    const cleanHint = String(rawGroup.hintTitle || "").replace(/["'<>|]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
    for (let offset = 0; offset < validIndices.length; offset += 8) {
      const slice = validIndices.slice(offset, offset + 8);
      sanitizedGroups.push({
        imageIndices: slice,
        hintTitle: cleanHint || `Product ${sanitizedGroups.length + 1}`
      });
    }
  }
  for (let idx = 0; idx < limited.length; idx++) {
    if (!assigned.has(idx)) {
      sanitizedGroups.push({
        imageIndices: [idx],
        hintTitle: `Product ${sanitizedGroups.length + 1}`
      });
    }
  }
  return sanitizedGroups;
}
function isPublicWebHost(hostname) {
  const h = hostname.toLowerCase();
  if (!h || h === "localhost" || h === "0.0.0.0" || h === "::1" || h === "[::1]") {
    return false;
  }
  if (h === "metadata.google.internal" || h.endsWith(".local") || h.endsWith(".internal")) {
    return false;
  }
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) {
    return false;
  }
  const match172 = h.match(/^172\.(\d+)\./);
  if (match172) {
    const oct = Number(match172[1]);
    if (oct >= 16 && oct <= 31) return false;
  }
  if (h.startsWith("[")) {
    return false;
  }
  return true;
}
function isWatermarkOrStockUrl(rawUrl) {
  const lower = rawUrl.toLowerCase();
  if (BAD_IMAGE_URL_RE.test(lower)) return true;
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    return BLOCKED_WATERMARK_HOSTS.some(
      (blocked) => host === blocked || host.endsWith(`.${blocked}`)
    );
  } catch {
    return true;
  }
}
function normalizeCandidateUrl(raw, baseUrl) {
  const trimmed = raw.trim().replace(/&amp;/g, "&").replace(/\\u002F/g, "/").replace(/\\"/g, "");
  if (!trimmed || trimmed.startsWith("data:")) return null;
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== "https:") return null;
    if (!isPublicWebHost(resolved.hostname)) return null;
    const str = resolved.toString();
    if (str.length > 1200 || isWatermarkOrStockUrl(str)) return null;
    return str;
  } catch {
    return null;
  }
}
var BROWSER_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
function extractImageUrlsFromHtml(html, pageUrl) {
  const found = [];
  const seen = /* @__PURE__ */ new Set();
  const push = (raw) => {
    const clean = normalizeCandidateUrl(raw, pageUrl);
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    found.push(clean);
  };
  const metaMatches = html.matchAll(
    /<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*content=["']([^"']+)["'][^>]*>/gi
  );
  for (const m of metaMatches) {
    if (m[1]) push(m[1]);
  }
  const metaRevMatches = html.matchAll(
    /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*>/gi
  );
  for (const m of metaRevMatches) {
    if (m[1]) push(m[1]);
  }
  const ldMatches = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const m of ldMatches) {
    const rawJson = m[1]?.trim();
    if (!rawJson || rawJson.length > 1e5) continue;
    try {
      const parsed = JSON.parse(rawJson);
      const collectLdImages = (node, depth = 0) => {
        if (!node || depth > 5) return;
        if (typeof node === "string" && /^https?:\/\//i.test(node)) {
          push(node);
          return;
        }
        if (Array.isArray(node)) {
          for (const item of node.slice(0, 10)) collectLdImages(item, depth + 1);
          return;
        }
        if (typeof node === "object") {
          const rec = node;
          if (rec.image !== void 0) collectLdImages(rec.image, depth + 1);
          if (rec.contentUrl !== void 0) collectLdImages(rec.contentUrl, depth + 1);
          if (rec.hasVariant !== void 0) collectLdImages(rec.hasVariant, depth + 1);
          if (rec["@graph"] !== void 0) collectLdImages(rec["@graph"], depth + 1);
        }
      };
      collectLdImages(parsed);
    } catch {
    }
  }
  const embeddedImgMatches = html.matchAll(
    /https?:\\?\/\\?\/[^"'\s<>\\]+\.(?:jpe?g|png|webp)(?:\?[^"'\s<>\\]*)?/gi
  );
  for (const m of embeddedImgMatches) {
    if (m[0]) push(m[0]);
    if (found.length >= 16) break;
  }
  const srcsetMatches = html.matchAll(
    /(?:data-srcset|srcset)=["']([^"']+)["']/gi
  );
  for (const m of srcsetMatches) {
    const entries = String(m[1] || "").split(",").map((s) => s.trim().split(/\s+/)[0]).filter(Boolean);
    if (entries.length > 0) {
      push(entries[entries.length - 1]);
    }
    if (found.length >= 18) break;
  }
  const imgMatches = html.matchAll(
    /<img[^>]+(?:src|data-src|data-original|data-lazy-src)=["']([^"']+\.(?:jpe?g|png|webp)[^"']*)["'][^>]*>/gi
  );
  for (const m of imgMatches) {
    if (m[1]) push(m[1]);
    if (found.length >= 20) break;
  }
  return found.slice(0, 14);
}
async function fetchCandidateImage(imageUrl, sourcePageUrl) {
  if (isWatermarkOrStockUrl(imageUrl)) return null;
  try {
    const res = await fetch(imageUrl, {
      redirect: "follow",
      signal: AbortSignal.timeout(3200),
      headers: {
        "User-Agent": BROWSER_USER_AGENT,
        Accept: "image/jpeg,image/png,image/webp;q=0.9"
      }
    });
    if (!res.ok) return null;
    const finalUrl = res.url || imageUrl;
    const parsedFinal = new URL(finalUrl);
    if (parsedFinal.protocol !== "https:" || !isPublicWebHost(parsedFinal.hostname) || isWatermarkOrStockUrl(finalUrl)) {
      return null;
    }
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    let mimeType = null;
    if (ct.includes("image/jpeg") || ct.includes("image/jpg")) {
      mimeType = "image/jpeg";
    } else if (ct.includes("image/png")) {
      mimeType = "image/png";
    } else if (ct.includes("image/webp")) {
      mimeType = "image/webp";
    }
    if (!mimeType) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 3e3 || buf.length > 2 * 1024 * 1024) {
      return null;
    }
    return {
      imageBase64: buf.toString("base64"),
      mimeType,
      imageUrl: finalUrl,
      sourcePageUrl
    };
  } catch {
    return null;
  }
}
async function searchBingImages(query) {
  try {
    const url = `https://www.bing.com/images/search?q=${encodeURIComponent(query)}&form=HDRSC3&first=1`;
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(4500),
      headers: {
        "User-Agent": BROWSER_USER_AGENT,
        "Accept-Language": "en-US,en;q=0.9",
        Accept: "text/html,application/xhtml+xml"
      }
    });
    if (!res.ok) return [];
    const html = (await res.text()).slice(0, 12e5);
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    const metaAttrMatches = html.matchAll(/class=["']iusc["'][^>]*\bm=["']([^"']+)["']/gi);
    for (const match of metaAttrMatches) {
      const decoded = match[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'");
      try {
        const meta = JSON.parse(decoded);
        const rawImg = typeof meta.murl === "string" ? meta.murl : "";
        const rawPage = typeof meta.purl === "string" ? meta.purl : "";
        const cleanImg = normalizeCandidateUrl(rawImg, "https://www.bing.com");
        if (!cleanImg || seen.has(cleanImg)) continue;
        const cleanPage = rawPage && /^https:\/\//i.test(rawPage) && !isWatermarkOrStockUrl(rawPage) ? rawPage : cleanImg;
        seen.add(cleanImg);
        out.push({ imageUrl: cleanImg, sourcePageUrl: cleanPage });
        if (out.length >= 12) break;
      } catch {
      }
    }
    if (out.length === 0) {
      const murlMatches = html.matchAll(/murl&quot;:&quot;(https?:\/\/[^&]+)&quot;/gi);
      for (const m of murlMatches) {
        const cleanImg = normalizeCandidateUrl(m[1], "https://www.bing.com");
        if (!cleanImg || seen.has(cleanImg)) continue;
        seen.add(cleanImg);
        out.push({ imageUrl: cleanImg, sourcePageUrl: cleanImg });
        if (out.length >= 12) break;
      }
    }
    return out;
  } catch {
    return [];
  }
}
async function searchDuckDuckGoImages(query) {
  try {
    const pageRes = await fetch(
      `https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`,
      {
        redirect: "follow",
        signal: AbortSignal.timeout(4500),
        headers: { "User-Agent": BROWSER_USER_AGENT }
      }
    );
    if (!pageRes.ok) return [];
    const html = await pageRes.text();
    const vqd = html.match(/vqd=(["']?)([0-9-]+)\1/)?.[2] || html.match(/vqd=([0-9-]+)/)?.[1];
    if (!vqd) return [];
    const jsonRes = await fetch(
      `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(query)}&vqd=${encodeURIComponent(vqd)}&f=,,,&p=1`,
      {
        redirect: "follow",
        signal: AbortSignal.timeout(4500),
        headers: {
          "User-Agent": BROWSER_USER_AGENT,
          Referer: "https://duckduckgo.com/",
          Accept: "application/json"
        }
      }
    );
    if (!jsonRes.ok) return [];
    const data = await jsonRes.json();
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    for (const item of data.results || []) {
      const rawImg = typeof item.image === "string" ? item.image : "";
      const cleanImg = normalizeCandidateUrl(rawImg, "https://duckduckgo.com");
      if (!cleanImg || seen.has(cleanImg)) continue;
      const rawPage = typeof item.url === "string" ? item.url : "";
      const cleanPage = rawPage && /^https:\/\//i.test(rawPage) && !isWatermarkOrStockUrl(rawPage) ? rawPage : cleanImg;
      seen.add(cleanImg);
      out.push({ imageUrl: cleanImg, sourcePageUrl: cleanPage });
      if (out.length >= 12) break;
    }
    return out;
  } catch {
    return [];
  }
}
function decodeHtmlEntities2(raw) {
  return String(raw || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
}
function isUsableCoverUrl(rawUrl) {
  const clean = String(rawUrl || "").trim();
  if (!clean) return null;
  try {
    const u = new URL(clean);
    if (u.protocol !== "https:") return null;
    if (!isPublicWebHost(u.hostname)) return null;
    if (isWatermarkOrStockUrl(clean)) return null;
    return u.toString();
  } catch {
    return null;
  }
}
async function searchYandexReverseImages(coverImageUrl) {
  const empty = {
    visualLeads: [],
    exactSitePages: [],
    recognizedTitles: []
  };
  const validCover = isUsableCoverUrl(coverImageUrl);
  if (!validCover) return empty;
  try {
    const url = `https://yandex.com/images/search?rpt=imageview&url=${encodeURIComponent(validCover)}`;
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(5500),
      headers: {
        "User-Agent": BROWSER_USER_AGENT,
        "Accept-Language": "en-US,en;q=0.9",
        Accept: "text/html,application/xhtml+xml"
      }
    });
    if (!res.ok) return empty;
    const html = (await res.text()).slice(0, 14e5);
    const visualLeads = [];
    const seenImg = /* @__PURE__ */ new Set([validCover]);
    const exactSitePages = [];
    const seenPages = /* @__PURE__ */ new Set();
    const recognizedTitles = [];
    const seenTitles = /* @__PURE__ */ new Set();
    const pushTitle = (raw) => {
      if (!raw) return;
      const clean = decodeHtmlEntities2(raw).slice(0, 120);
      if (clean.length < 4) return;
      const key = clean.toLowerCase();
      if (!seenTitles.has(key)) {
        seenTitles.add(key);
        recognizedTitles.push(clean);
      }
    };
    const siteBlocks = html.matchAll(/<li class="CbirSites-Item">([\s\S]*?)<\/li>/gi);
    for (const m of siteBlocks) {
      const block = m[1];
      const rawThumb = block.match(
        /CbirSites-ItemThumb[\s\S]*?<a[^>]+href="([^"]+)"/i
      )?.[1];
      const rawPage = block.match(
        /CbirSites-ItemTitle[\s\S]*?<a[^>]+href="([^"]+)"/i
      )?.[1];
      const rawTitle = block.match(
        /CbirSites-ItemTitle[\s\S]*?<a[^>]*>([^<]+)<\/a>/i
      )?.[1];
      pushTitle(rawTitle);
      let cleanPage = "";
      if (rawPage) {
        const normalizedPage = normalizeCandidateUrl(rawPage, "https://yandex.com");
        if (normalizedPage && !seenPages.has(normalizedPage)) {
          seenPages.add(normalizedPage);
          exactSitePages.push(normalizedPage);
          cleanPage = normalizedPage;
        }
      }
      if (rawThumb) {
        const cleanImg = normalizeCandidateUrl(rawThumb, "https://yandex.com");
        if (cleanImg && !seenImg.has(cleanImg)) {
          seenImg.add(cleanImg);
          visualLeads.push({
            imageUrl: cleanImg,
            sourcePageUrl: cleanPage || cleanImg
          });
        }
      }
      if (exactSitePages.length >= 6 && visualLeads.length >= 8) break;
    }
    const simItems = html.matchAll(
      /<a\s+href="([^"]*img_url=[^"]+)"[^>]*class="[^"]*CbirSimilarList-ThumbImage[^"]*"[^>]*>[\s\S]{0,400}?aria-label="([^"]*)"/gi
    );
    for (const m of simItems) {
      const decodedHref = m[1].replace(/&amp;/g, "&");
      pushTitle(m[2]);
      try {
        const linkUrl = new URL(decodedHref, "https://yandex.com");
        const rawImg = linkUrl.searchParams.get("img_url") || "";
        const cleanImg = normalizeCandidateUrl(rawImg, "https://yandex.com");
        if (cleanImg && !seenImg.has(cleanImg)) {
          seenImg.add(cleanImg);
          visualLeads.push({
            imageUrl: cleanImg,
            sourcePageUrl: cleanImg
          });
        }
      } catch {
      }
      if (visualLeads.length >= 24) break;
    }
    return {
      visualLeads,
      exactSitePages,
      recognizedTitles: recognizedTitles.slice(0, 8)
    };
  } catch {
    return empty;
  }
}
async function generateColorwaySearchQueries(input) {
  const fallbackBase = [input.productLabel, input.cat].filter(Boolean).join(" ").trim();
  const fallbackQueries = fallbackBase ? [
    `${fallbackBase} product`,
    `${fallbackBase} black white navy`
  ] : [];
  try {
    const titleHint = input.recognizedTitles && input.recognizedTitles.length > 0 ? `Reverse-image web matches found these possible exact listing titles:
${input.recognizedTitles.map((t) => `- ${t}`).join("\n")}
Use any title that genuinely matches the garment/shoe shown in the photo (especially brand & model name).` : "";
    const prompt = `You are a visual product sourcer (like Google Lens) finding OTHER COLORWAYS of the EXACT SAME item shown in the attached photo.
Product title/category: "${input.productLabel || input.cat || "fashion item"}"
Already uploaded color(s): ${input.existingDesc || "none"}
${titleHint}
${input.coverImage ? "Inspect the attached photo closely: identify brand/logo if visible, exact silhouette/cut, collar/lapel/neck shape, buttons/zip/placket, pocket placement, exact embroidery/print motifs & positions, trim/stripes, or exact shoe silhouette/paneling/sole." : ""}

Generate 4 precise e-commerce search queries (5 to 10 words each) to locate photos of this EXACT SAME product design in other available colorways (for example: black, white, cream, navy, olive, brown, burgundy \u2014 avoid colors already uploaded).
Rules:
- Be specific to THIS exact item's brand, model name, or distinctive visual motif/construction \u2014 never write vague generic category queries.
- Query 1 should search for the exact product model/design without a color word.
- Queries 2, 3, and 4 should pair the exact product model/design with contrasting colorway names (e.g. black, white, navy/olive).
- Do NOT include words like "watermark", "shutterstock", or "stock".
Return JSON { "queries": string[] }.`;
    const parts = [{ text: prompt }];
    if (input.coverImage) {
      parts.push({
        inlineData: {
          mimeType: input.coverImage.mimeType,
          data: input.coverImage.imageBase64
        }
      });
    }
    const raw = await generateStructuredJson(
      parts,
      {
        type: import_genai.Type.OBJECT,
        properties: {
          queries: {
            type: import_genai.Type.ARRAY,
            items: { type: import_genai.Type.STRING }
          }
        },
        required: ["queries"]
      },
      { preferFast: true }
    );
    const parsed = JSON.parse(raw);
    const clean = Array.isArray(parsed.queries) ? parsed.queries.map((q) => String(q || "").replace(/["<>]/g, "").trim()).filter((q) => q.length >= 3).slice(0, 4) : [];
    return clean.length > 0 ? clean : fallbackQueries;
  } catch {
    return fallbackQueries;
  }
}
async function fetchProductPageLeads(pageUrl) {
  const direct = [];
  const leads = [];
  try {
    const res = await fetch(pageUrl, {
      redirect: "follow",
      signal: AbortSignal.timeout(4500),
      headers: {
        "User-Agent": BROWSER_USER_AGENT,
        Accept: "text/html,application/xhtml+xml,image/jpeg,image/png,image/webp"
      }
    });
    if (!res.ok) return { direct, leads };
    const finalPageUrl = res.url || pageUrl;
    const parsedFinal = new URL(finalPageUrl);
    if (parsedFinal.protocol !== "https:" || !isPublicWebHost(parsedFinal.hostname) || isWatermarkOrStockUrl(finalPageUrl)) {
      return { direct, leads };
    }
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (ct.startsWith("image/")) {
      const mimeType = ct.includes("png") ? "image/png" : ct.includes("webp") ? "image/webp" : ct.includes("jpeg") || ct.includes("jpg") ? "image/jpeg" : null;
      if (mimeType && !isWatermarkOrStockUrl(finalPageUrl)) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length >= 3e3 && buf.length <= 2 * 1024 * 1024) {
          direct.push({
            imageBase64: buf.toString("base64"),
            mimeType,
            imageUrl: finalPageUrl,
            sourcePageUrl: finalPageUrl
          });
        }
      }
      return { direct, leads };
    }
    if (!ct.includes("html")) return { direct, leads };
    const html = (await res.text()).slice(0, 42e4);
    const extracted = extractImageUrlsFromHtml(html, finalPageUrl);
    for (const imgUrl of extracted) {
      leads.push({ imageUrl: imgUrl, sourcePageUrl: finalPageUrl });
    }
  } catch {
  }
  return { direct, leads };
}
async function findWebColorImagesForProduct(input) {
  const ai = await getGeminiClient();
  const productLabel = [input.brand, input.name, input.cat].map((s) => (s || "").trim()).filter(Boolean).join(" ");
  if (!productLabel && !input.coverImage && !input.coverImageUrl) {
    return [];
  }
  const existingColorNames = new Set(
    (input.existingColors || []).map((c) => c.name.trim().toLowerCase()).filter(Boolean)
  );
  const existingDesc = (input.existingColors || []).map((c) => c.name.trim()).filter(Boolean).join(", ");
  const reverseResult = input.coverImageUrl ? await searchYandexReverseImages(input.coverImageUrl) : { visualLeads: [], exactSitePages: [], recognizedTitles: [] };
  const queries = await generateColorwaySearchQueries({
    productLabel,
    cat: input.cat,
    existingDesc,
    recognizedTitles: reverseResult.recognizedTitles,
    coverImage: input.coverImage
  });
  const [pageExtractions, queryBatches] = await Promise.all([
    Promise.all(
      reverseResult.exactSitePages.slice(0, 3).map((pUrl) => fetchProductPageLeads(pUrl))
    ),
    queries.length > 0 ? Promise.all([
      ...queries.slice(0, 3).map((q) => searchBingImages(q)),
      searchDuckDuckGoImages(queries[0])
    ]) : Promise.resolve([])
  ]);
  const directCandidates = [];
  const imageLeads = [];
  const seenImageUrls = /* @__PURE__ */ new Set();
  const validCoverUrl = isUsableCoverUrl(input.coverImageUrl);
  if (validCoverUrl) seenImageUrls.add(validCoverUrl);
  const pushLead = (lead) => {
    if (!lead.imageUrl || seenImageUrls.has(lead.imageUrl)) return;
    seenImageUrls.add(lead.imageUrl);
    imageLeads.push(lead);
  };
  for (const res of pageExtractions) {
    for (const d of res.direct) directCandidates.push(d);
    for (const lead of res.leads.slice(0, 6)) pushLead(lead);
  }
  for (const vLead of reverseResult.visualLeads.slice(0, 12)) {
    pushLead(vLead);
  }
  const maxLen = Math.max(0, ...queryBatches.map((b) => b.length));
  for (let idx = 0; idx < maxLen; idx++) {
    for (const batch of queryBatches) {
      const lead = batch[idx];
      if (lead) pushLead(lead);
      if (imageLeads.length >= 22) break;
    }
    if (imageLeads.length >= 22) break;
  }
  if (imageLeads.length < 5) {
    const searchPrompt = `Search the web for retail, brand, fashion store, or catalog product pages showing this EXACT product design and its available colorways:
Item: "${queries[0] || productLabel || "fashion item shown in attached photo"}"
Already uploaded color(s): ${existingDesc || "not specified"}
Include direct product/colorway page URLs.`;
    const searchParts = [{ text: searchPrompt }];
    if (input.coverImage) {
      searchParts.push({
        inlineData: {
          mimeType: input.coverImage.mimeType,
          data: input.coverImage.imageBase64
        }
      });
    }
    const candidatePageUrls = [];
    const seenPageUrls = new Set(reverseResult.exactSitePages);
    const addPageUrl = (raw) => {
      const clean = raw.trim().replace(/[),.;]+$/, "");
      if (!clean) return;
      try {
        const u = new URL(clean);
        if (u.protocol !== "https:") return;
        if (!isPublicWebHost(u.hostname)) return;
        if (isWatermarkOrStockUrl(clean)) return;
        if (seenPageUrls.has(clean)) return;
        seenPageUrls.add(clean);
        candidatePageUrls.push(clean);
      } catch {
      }
    };
    const fallbackModels = await getModelQueue();
    for (const model of fallbackModels) {
      try {
        const thinkingConfig = getThinkingConfig(model);
        const searchRes = await ai.models.generateContent({
          model,
          contents: { parts: searchParts },
          config: {
            tools: [{ googleSearch: {} }],
            ...thinkingConfig ? { thinkingConfig } : {}
          }
        });
        const chunks = searchRes.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(chunks)) {
          for (const chunk of chunks) {
            if (typeof chunk?.web?.uri === "string") addPageUrl(chunk.web.uri);
          }
        }
        const inlineUrls = (searchRes.text || "").match(/https:\/\/[^\s"'<>]+/g) || [];
        for (const u of inlineUrls) addPageUrl(u);
        break;
      } catch (err) {
        if (!isRetryableModelError(err)) break;
      }
    }
    if (candidatePageUrls.length > 0) {
      const extraPages = await Promise.all(
        candidatePageUrls.slice(0, 5).map((pageUrl) => fetchProductPageLeads(pageUrl))
      );
      for (const res of extraPages) {
        for (const d of res.direct) directCandidates.push(d);
        for (const lead of res.leads.slice(0, 6)) pushLead(lead);
      }
    }
  }
  if (imageLeads.length === 0 && directCandidates.length === 0) {
    return [];
  }
  const fetchedLeads = await Promise.all(
    imageLeads.slice(0, 15).map((lead) => fetchCandidateImage(lead.imageUrl, lead.sourcePageUrl))
  );
  const coverBase64Prefix = input.coverImage?.imageBase64.slice(0, 180) || "";
  const candidates = [];
  const usedFinalUrls = /* @__PURE__ */ new Set();
  for (const item of [...directCandidates, ...fetchedLeads]) {
    if (!item || usedFinalUrls.has(item.imageUrl)) continue;
    if (coverBase64Prefix && item.imageBase64.slice(0, 180) === coverBase64Prefix && item.imageBase64 === input.coverImage?.imageBase64) {
      continue;
    }
    usedFinalUrls.add(item.imageUrl);
    candidates.push(item);
    if (candidates.length >= 10) break;
  }
  if (candidates.length === 0) {
    return [];
  }
  const auditPrompt = `You are a strict fashion product authenticator & visual matcher (like Google Lens exact-product search).
${input.coverImage ? "Reference Product photo is shown first. " : ""}Product title: "${productLabel || "fashion item"}"${input.cat ? ` (category: ${input.cat})` : ""}.
Already uploaded color(s): ${existingDesc || "none"}.
Below are ${candidates.length} candidate web photo(s) labeled Candidate 0 through Candidate ${candidates.length - 1}.

For EACH candidate (0 to ${candidates.length - 1}), inspect closely against the Reference Product photo and judge:
1. matchesProduct:
   - Return TRUE ONLY if this candidate shows the EXACT SAME product design/model (matching silhouette/cut, collar/neckline, button/zip placket, pockets, exact embroidery/print/pattern motifs & positions, trim, logos, or exact footwear paneling & sole geometry) \u2014 in a different colorway OR a clean studio/hanger view of that exact same item.
   - Return FALSE for generic lookalikes, different designs/brands, different prints/graphics/embroidery, different collar or pocket construction, multi-item banners/collages, website screenshots, blank icons, or size charts \u2014 even if they belong to the same garment category.
2. isNewColorway: true if the item in this candidate is a noticeably DIFFERENT colorway than the Reference Product and the already uploaded color(s); false if it is the exact same colorway.
3. watermarkSeverity:
   - "clean": No visible watermark or stamp anywhere.
   - "minor": Acceptable light corner store/brand watermark, small price badge, or faint mark leaving the product clearly visible for admin review.
   - "heavy": Dense tiled/diagonal stock-agency watermarks across the product itself.
4. colorName: Title Case colorway name shown on the item (1-3 words, e.g. "Midnight Black", "Royal Blue", "Burgundy", "Cream White").
5. hex: accurate 6-digit hex color code for the item's main colorway in that candidate photo.`;
  const auditParts = [{ text: auditPrompt }];
  if (input.coverImage) {
    auditParts.push({ text: "Reference Product:" });
    auditParts.push({
      inlineData: {
        mimeType: input.coverImage.mimeType,
        data: input.coverImage.imageBase64
      }
    });
  }
  candidates.forEach((cand, idx) => {
    auditParts.push({ text: `Candidate ${idx}:` });
    auditParts.push({
      inlineData: {
        mimeType: cand.mimeType,
        data: cand.imageBase64
      }
    });
  });
  const auditSchema = {
    type: import_genai.Type.OBJECT,
    properties: {
      candidates: {
        type: import_genai.Type.ARRAY,
        items: {
          type: import_genai.Type.OBJECT,
          properties: {
            candidateIndex: { type: import_genai.Type.INTEGER },
            matchesProduct: { type: import_genai.Type.BOOLEAN },
            isNewColorway: { type: import_genai.Type.BOOLEAN },
            watermarkSeverity: {
              type: import_genai.Type.STRING,
              enum: ["clean", "minor", "heavy"]
            },
            colorName: { type: import_genai.Type.STRING },
            hex: { type: import_genai.Type.STRING }
          },
          required: [
            "candidateIndex",
            "matchesProduct",
            "isNewColorway",
            "watermarkSeverity",
            "colorName",
            "hex"
          ]
        }
      }
    },
    required: ["candidates"]
  };
  const auditText = await generateStructuredJson(auditParts, auditSchema, {
    preferFast: true
  });
  const parsedAudit = JSON.parse(auditText);
  const scored = [];
  for (const verdict of parsedAudit.candidates || []) {
    if (!verdict.matchesProduct || verdict.watermarkSeverity === "heavy") continue;
    const idx = typeof verdict.candidateIndex === "number" ? Math.round(verdict.candidateIndex) : -1;
    if (idx < 0 || idx >= candidates.length) continue;
    const cleanName = String(verdict.colorName || "").replace(/["'<>|]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!cleanName) continue;
    const cand = candidates[idx];
    const isNew = Boolean(verdict.isNewColorway) && !existingColorNames.has(cleanName.toLowerCase());
    const cleanScore = verdict.watermarkSeverity === "clean" ? 2 : 0;
    const newScore = isNew ? 1 : 0;
    scored.push({
      name: cleanName,
      hex: normalizeHexColor(verdict.hex),
      imageUrl: cand.imageUrl,
      sourcePageUrl: cand.sourcePageUrl,
      watermarkStatus: verdict.watermarkSeverity === "minor" ? "minor" : "clean",
      priority: cleanScore + newScore
    });
  }
  scored.sort((a, b) => b.priority - a.priority);
  const out = [];
  const seenColorNames = /* @__PURE__ */ new Set();
  for (const item of scored) {
    const key = item.name.toLowerCase();
    if (seenColorNames.has(key)) continue;
    seenColorNames.add(key);
    out.push({
      name: item.name,
      hex: item.hex,
      imageUrl: item.imageUrl,
      sourcePageUrl: item.sourcePageUrl,
      watermarkStatus: item.watermarkStatus
    });
    if (out.length >= 6) break;
  }
  return out;
}
async function removeWatermarkWithAi(image) {
  const ai = await getGeminiClient();
  const prompt = "Remove any watermarks, corner logos, text stamps, and promotional badges from this product photo while preserving the exact product design, colors, textures, background, and lighting naturally.";
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.1-flash-lite-image",
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: image.mimeType,
              data: image.imageBase64
            }
          },
          { text: prompt }
        ]
      }
    });
    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.thought) continue;
      if (part.inlineData?.data) {
        const mimeRaw = (part.inlineData.mimeType || "image/png").toLowerCase();
        const mimeType = mimeRaw.includes("webp") ? "image/webp" : mimeRaw.includes("jpeg") || mimeRaw.includes("jpg") ? "image/jpeg" : "image/png";
        return {
          imageBase64: part.inlineData.data,
          mimeType
        };
      }
    }
    throw new Error("AI image editor did not return a cleaned image.");
  } catch (err) {
    const status = getErrorStatus(err);
    const msg = err instanceof Error ? err.message : String(err || "");
    if (status === 400 || status === 403 || status === 404 || status === 429 || msg.includes("PERMISSION_DENIED") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("API_KEY_INVALID") || msg.includes("NOT_FOUND")) {
      throw new Error(
        "AI watermark removal requires a paid GEMINI_API_KEY in Settings -> Secrets. You can still approve this photo as-is or upload another."
      );
    }
    throw err;
  }
}

// server/routes/adminRoutes.ts
var adminRouter = (0, import_express.Router)();
adminRouter.use(requireAdmin);
function getRequestOrigin(req) {
  const proto = req.headers["x-forwarded-proto"]?.split(",")[0] || req.protocol;
  const host = req.headers["x-forwarded-host"]?.split(",")[0] || req.get("host");
  return host ? `${proto}://${host}` : "http://localhost:3000";
}
var categoryNameSchema = import_zod.z.string().trim().min(1, "Category name is required").max(40, "Category name must be 40 characters or fewer").refine(
  (s) => !/["'<>|]/.test(s),
  "Category name cannot contain quotes or angle brackets"
);
adminRouter.get("/me", (req, res) => {
  res.json({
    authenticated: true,
    email: req.adminEmail,
    uid: req.adminUid
  });
});
adminRouter.get("/bootstrap", async (req, res) => {
  try {
    await releaseExpiredOrders().catch(() => {
    });
    const webhookUrl = `${getSiteUrl(getRequestOrigin(req))}/api/webhooks/korapay`;
    const [
      rawSettings,
      secretSummary,
      rawProducts,
      orders,
      expenses,
      logs,
      promotions,
      itemRequests
    ] = await Promise.all([
      getPublicSettings(),
      getSecretSummary(webhookUrl),
      listProducts(),
      listOrders(1e3),
      listExpenses(500),
      listActivityLogs(200),
      listPromotions(),
      listItemRequests(200)
    ]);
    const { settings, products } = await syncCatalogCategoriesAndSizes(
      rawProducts,
      rawSettings
    );
    res.json({
      adminEmail: req.adminEmail,
      settings,
      secretSummary,
      products,
      orders,
      expenses,
      logs,
      promotions,
      itemRequests
    });
  } catch (err) {
    handleServerError(res, err, "Could not load admin dashboard data.");
  }
});
var httpUrlSchema = import_zod.z.string().trim().max(1500).refine(
  (u) => u.startsWith("https://") || u.startsWith("http://") || /^\/src\/assets\/images\/[a-zA-Z0-9_\-.]+$/.test(u),
  "Only http://, https://, or built-in asset image paths are allowed"
);
var productImageSchema = import_zod.z.union([
  httpUrlSchema,
  import_zod.z.object({
    url: httpUrlSchema,
    publicId: import_zod.z.string().trim().max(300).optional()
  })
]);
var productColorSchema = import_zod.z.object({
  name: import_zod.z.string().trim().min(1, "Color name is required").max(40),
  hex: import_zod.z.string().trim().max(16).optional().default("#6B7280"),
  imageUrl: httpUrlSchema.optional().or(import_zod.z.literal("")),
  source: import_zod.z.enum(["uploaded", "web"]).optional(),
  sourcePageUrl: httpUrlSchema.optional().or(import_zod.z.literal("")),
  watermarkStatus: import_zod.z.enum(["clean", "minor", "cleaned"]).optional()
});
function sanitizeProductColors(raw, options) {
  if (!Array.isArray(raw)) return [];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of raw) {
    const cleanName = String(item.name || "").replace(/["'<>|]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const cleanImg = typeof item.imageUrl === "string" ? item.imageUrl.trim() : "";
    const cleanSourcePage = options?.preserveSource && typeof item.sourcePageUrl === "string" ? item.sourcePageUrl.trim() : "";
    out.push({
      name: cleanName,
      hex: normalizeHexColor(item.hex),
      ...cleanImg ? { imageUrl: cleanImg } : {},
      ...options?.preserveSource && item.source ? { source: item.source } : {},
      ...cleanSourcePage ? { sourcePageUrl: cleanSourcePage } : {},
      ...options?.preserveSource && item.watermarkStatus ? { watermarkStatus: item.watermarkStatus } : {}
    });
    if (out.length >= 20) break;
  }
  return out;
}
var productSchema = import_zod.z.object({
  name: import_zod.z.string().trim().min(1, "Product name is required").max(160),
  shortName: import_zod.z.string().trim().max(60).optional().default(""),
  brand: import_zod.z.string().trim().max(80).optional().default(""),
  slug: import_zod.z.string().trim().max(80).optional(),
  status: import_zod.z.enum(["draft", "published"]).optional().default("published"),
  cat: categoryNameSchema,
  priceCents: import_zod.z.number().int().min(0).max(1e9),
  costCents: import_zod.z.number().int().min(0).max(1e9).nullable().optional(),
  markupPercent: import_zod.z.number().min(0).max(1e4).nullable().optional(),
  stockQty: import_zod.z.number().int().min(0).max(1e6).nullable().optional(),
  outOfStock: import_zod.z.boolean().optional().default(false),
  images: import_zod.z.array(productImageSchema).max(8).optional().default([]),
  description: import_zod.z.string().trim().max(2e3).optional().default(""),
  sizeType: import_zod.z.enum(["clothing", "shoes", "none"]).optional(),
  sizes: import_zod.z.array(import_zod.z.string().trim().min(1).max(32)).max(20).nullable().optional(),
  colors: import_zod.z.array(productColorSchema).max(20).nullable().optional(),
  pendingColors: import_zod.z.array(productColorSchema).max(20).nullable().optional()
});
function buildUniqueSlug(rawSlug, name, existing, selfId) {
  const base = slugifyProductName(rawSlug || name) || "product";
  let candidate = base;
  let counter = 2;
  while (existing.some((p) => p.slug === candidate && (!selfId || p.id !== selfId))) {
    candidate = `${base}-${counter++}`;
  }
  return candidate;
}
adminRouter.post("/products", async (req, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid product data." });
    return;
  }
  try {
    const now = Date.now();
    const id = `sw-${import_crypto7.default.randomBytes(5).toString("hex")}`;
    const [existing, settings] = await Promise.all([
      listProducts(),
      getPublicSettings()
    ]);
    const minSort = existing.reduce((m, p) => Math.min(m, p.sortOrder ?? 0), 0);
    const normalizedSizes = normalizeNigerianSizes(
      parsed.data.sizes,
      parsed.data.sizeType
    ).sizes;
    const cleanSizes = normalizedSizes.length > 0 ? normalizedSizes : void 0;
    const slug = buildUniqueSlug(parsed.data.slug, parsed.data.name, existing, id);
    const cleanCat = sanitizeCategoryName(parsed.data.cat);
    const matchedCat = settings.categories.find(
      (c) => c.toLowerCase() === cleanCat.toLowerCase()
    );
    const finalCat = matchedCat || cleanCat;
    let currentSettings = settings;
    if (!matchedCat && finalCat) {
      const nextCategories = [...settings.categories, finalCat];
      await adminDb.collection("settings").doc("public").set(
        {
          categories: nextCategories,
          updatedAt: now
        },
        { merge: true }
      );
      currentSettings = { ...settings, categories: nextCategories };
    }
    const cleanColors = sanitizeProductColors(parsed.data.colors);
    const product = {
      id,
      name: parsed.data.name,
      ...parsed.data.shortName ? { shortName: parsed.data.shortName } : {},
      ...parsed.data.brand ? { brand: parsed.data.brand } : {},
      slug,
      status: parsed.data.status,
      cat: finalCat,
      priceCents: parsed.data.priceCents,
      costCents: parsed.data.costCents ?? null,
      ...parsed.data.markupPercent !== void 0 ? { markupPercent: parsed.data.markupPercent } : {},
      stockQty: parsed.data.stockQty ?? null,
      outOfStock: parsed.data.outOfStock,
      images: parsed.data.images,
      description: parsed.data.description,
      ...parsed.data.sizeType ? { sizeType: parsed.data.sizeType } : {},
      ...cleanSizes ? { sizes: cleanSizes } : {},
      ...cleanColors.length > 0 ? { colors: cleanColors } : {},
      sortOrder: minSort - 1,
      createdAt: now,
      updatedAt: now
    };
    await adminDb.collection("products").doc(id).set(product);
    await autoAssignCategoryImage(finalCat, product.images, currentSettings).catch(
      () => {
      }
    );
    await recordActivity(
      req.adminEmail,
      "product.created",
      `Added product "${product.name}" (${product.cat}, ${product.status || "published"})`
    );
    res.status(201).json({ product });
  } catch (err) {
    handleServerError(res, err, "Could not create product.");
  }
});
var bulkCreateProductsSchema = import_zod.z.object({
  products: import_zod.z.array(productSchema).min(1, "Select at least one product to save.").max(50, "Up to 50 products can be created per batch.")
});
adminRouter.post("/products/bulk", async (req, res) => {
  const parsed = bulkCreateProductsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "Invalid bulk product payload."
    });
    return;
  }
  try {
    const now = Date.now();
    const [existing, settings] = await Promise.all([
      listProducts(),
      getPublicSettings()
    ]);
    let nextSort = existing.reduce((m, p) => Math.min(m, p.sortOrder ?? 0), 0);
    const catalogForSlug = [...existing];
    const nextCategories = [...settings.categories];
    const addedCategories = [];
    const createdProducts = [];
    const batch = adminDb.batch();
    for (const item of parsed.data.products) {
      const id = `sw-${import_crypto7.default.randomBytes(5).toString("hex")}`;
      const normalizedSizes = normalizeNigerianSizes(
        item.sizes,
        item.sizeType
      ).sizes;
      const cleanSizes = normalizedSizes.length > 0 ? normalizedSizes : void 0;
      const slug = buildUniqueSlug(item.slug, item.name, catalogForSlug, id);
      const cleanCat = sanitizeCategoryName(item.cat);
      const matchedCat = nextCategories.find(
        (c) => c.toLowerCase() === cleanCat.toLowerCase()
      );
      const finalCat = matchedCat || cleanCat || nextCategories[0] || "Women";
      if (!matchedCat && finalCat) {
        nextCategories.push(finalCat);
        addedCategories.push(finalCat);
      }
      const cleanColors = sanitizeProductColors(item.colors);
      nextSort -= 1;
      const product = {
        id,
        name: item.name,
        ...item.shortName ? { shortName: item.shortName } : {},
        ...item.brand ? { brand: item.brand } : {},
        slug,
        status: item.status,
        cat: finalCat,
        priceCents: item.priceCents,
        costCents: item.costCents ?? null,
        ...item.markupPercent !== void 0 ? { markupPercent: item.markupPercent } : {},
        stockQty: item.stockQty ?? null,
        outOfStock: item.outOfStock,
        images: item.images,
        description: item.description,
        ...item.sizeType ? { sizeType: item.sizeType } : {},
        ...cleanSizes ? { sizes: cleanSizes } : {},
        ...cleanColors.length > 0 ? { colors: cleanColors } : {},
        sortOrder: nextSort,
        createdAt: now,
        updatedAt: now
      };
      batch.set(adminDb.collection("products").doc(id), product);
      createdProducts.push(product);
      catalogForSlug.push(product);
    }
    const { catImages: nextCatImages, changed: catImagesChanged } = fillMissingCategoryImages(
      [...existing, ...createdProducts],
      nextCategories,
      settings.catImages
    );
    if (addedCategories.length > 0 || catImagesChanged) {
      batch.set(
        adminDb.collection("settings").doc("public"),
        {
          ...addedCategories.length > 0 ? { categories: nextCategories } : {},
          ...catImagesChanged ? { catImages: nextCatImages } : {},
          updatedAt: now
        },
        { merge: true }
      );
    }
    await batch.commit();
    const publishedCount = createdProducts.filter(
      (p) => p.status !== "draft"
    ).length;
    const draftCount = createdProducts.length - publishedCount;
    await recordActivity(
      req.adminEmail,
      "product.bulk_created",
      `Bulk uploaded ${createdProducts.length} product(s) (${publishedCount} published, ${draftCount} draft)${addedCategories.length > 0 ? `; added categories: ${addedCategories.join(", ")}` : ""}`
    );
    res.status(201).json({
      products: createdProducts,
      addedCategories
    });
  } catch (err) {
    handleServerError(res, err, "Could not save bulk products.");
  }
});
adminRouter.put("/products/:id", async (req, res) => {
  const productId = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(productId)) {
    res.status(400).json({ error: "Invalid product ID." });
    return;
  }
  const parsed = productSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid product update." });
    return;
  }
  try {
    const docRef = adminDb.collection("products").doc(productId);
    const snap = await docRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Product not found." });
      return;
    }
    const prev = snap.data();
    const {
      sizes: incomingSizes,
      colors: incomingColors,
      pendingColors: incomingPendingColors,
      slug: incomingSlug,
      brand: incomingBrand,
      shortName: incomingShortName,
      cat: incomingCat,
      ...restData
    } = parsed.data;
    let finalCat = prev.cat;
    if (incomingCat) {
      const settings = await getPublicSettings();
      const cleanCat = sanitizeCategoryName(incomingCat);
      const matched = settings.categories.find(
        (c) => c.toLowerCase() === cleanCat.toLowerCase()
      );
      finalCat = matched || cleanCat;
      if (!matched && finalCat) {
        await adminDb.collection("settings").doc("public").set(
          {
            categories: [...settings.categories, finalCat],
            updatedAt: Date.now()
          },
          { merge: true }
        );
      }
    }
    const updated = {
      ...prev,
      ...restData,
      cat: finalCat,
      id: productId,
      updatedAt: Date.now()
    };
    if (incomingShortName !== void 0) {
      if (incomingShortName) {
        updated.shortName = incomingShortName;
      } else {
        delete updated.shortName;
      }
    }
    if (incomingBrand !== void 0) {
      if (incomingBrand) {
        updated.brand = incomingBrand;
      } else {
        delete updated.brand;
      }
    }
    if (incomingSlug !== void 0) {
      const existing = await listProducts();
      updated.slug = buildUniqueSlug(
        incomingSlug,
        updated.name,
        existing,
        productId
      );
    }
    if (incomingSizes !== void 0) {
      const normalized = normalizeNigerianSizes(
        incomingSizes,
        parsed.data.sizeType ?? prev.sizeType
      ).sizes;
      if (normalized.length > 0) {
        updated.sizes = normalized;
      } else {
        delete updated.sizes;
      }
    }
    if (incomingColors !== void 0) {
      const cleanColors = sanitizeProductColors(incomingColors);
      if (cleanColors.length > 0) {
        updated.colors = cleanColors;
      } else {
        delete updated.colors;
      }
    }
    if (incomingPendingColors !== void 0) {
      const cleanPending = sanitizeProductColors(incomingPendingColors);
      if (cleanPending.length > 0) {
        updated.pendingColors = cleanPending;
      } else {
        delete updated.pendingColors;
      }
    }
    await docRef.set(updated);
    await autoAssignCategoryImage(finalCat, updated.images).catch(() => {
    });
    await recordActivity(
      req.adminEmail,
      "product.updated",
      `Updated "${updated.name}" (${updated.status || "published"}, stock: ${updated.stockQty ?? "untracked"})`
    );
    res.json({ product: updated });
  } catch (err) {
    handleServerError(res, err, "Could not update product.");
  }
});
adminRouter.delete("/products/:id", async (req, res) => {
  const productId = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(productId)) {
    res.status(400).json({ error: "Invalid product ID." });
    return;
  }
  try {
    const docRef = adminDb.collection("products").doc(productId);
    const snap = await docRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Product not found." });
      return;
    }
    const prev = snap.data();
    await docRef.delete();
    await recordActivity(
      req.adminEmail,
      "product.deleted",
      `Deleted product "${prev.name}"`
    );
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Could not delete product.");
  }
});
adminRouter.post("/categories", async (req, res) => {
  const parsed = import_zod.z.object({ name: categoryNameSchema }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Type a category name." });
    return;
  }
  try {
    const clean = sanitizeCategoryName(parsed.data.name);
    if (!clean) {
      res.status(400).json({ error: "Type a category name." });
      return;
    }
    const settings = await getPublicSettings();
    if (settings.categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      res.status(409).json({ error: "That category already exists." });
      return;
    }
    const nextCategories = [...settings.categories, clean];
    await adminDb.collection("settings").doc("public").set({ categories: nextCategories, updatedAt: Date.now() }, { merge: true });
    await recordActivity(
      req.adminEmail,
      "category.created",
      `Added category "${clean}"`
    );
    res.status(201).json({ categories: nextCategories, category: clean });
  } catch (err) {
    handleServerError(res, err, "Could not add category.");
  }
});
adminRouter.put("/categories/rename", async (req, res) => {
  const parsed = import_zod.z.object({
    oldName: categoryNameSchema,
    newName: categoryNameSchema
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid category name." });
    return;
  }
  try {
    const oldName = sanitizeCategoryName(parsed.data.oldName);
    const newName = sanitizeCategoryName(parsed.data.newName);
    if (!newName || newName === oldName) {
      res.status(400).json({ error: "Enter a new category name." });
      return;
    }
    const [settings, products, promos] = await Promise.all([
      getPublicSettings(),
      listProducts(),
      listPromotions()
    ]);
    const idx = settings.categories.findIndex((c) => c === oldName);
    if (idx === -1) {
      res.status(404).json({ error: `Category "${oldName}" was not found.` });
      return;
    }
    if (settings.categories.some(
      (c, i) => i !== idx && c.toLowerCase() === newName.toLowerCase()
    )) {
      res.status(409).json({ error: "That category already exists." });
      return;
    }
    const now = Date.now();
    const nextCategories = settings.categories.map(
      (c, i) => i === idx ? newName : c
    );
    const nextSlides = settings.slides.map((s) => ({
      ...s,
      c: s.c === oldName ? newName : s.c,
      to: s.to === oldName ? newName : s.to
    }));
    const nextCatImages = { ...settings.catImages };
    if (nextCatImages[oldName]) {
      nextCatImages[newName] = nextCatImages[oldName];
      delete nextCatImages[oldName];
    }
    const batch = adminDb.batch();
    batch.set(
      adminDb.collection("settings").doc("public"),
      {
        categories: nextCategories,
        slides: nextSlides,
        catImages: nextCatImages,
        updatedAt: now
      },
      { merge: true }
    );
    let updatedProducts = 0;
    for (const p of products) {
      if (p.cat === oldName) {
        batch.update(adminDb.collection("products").doc(p.id), {
          cat: newName,
          updatedAt: now
        });
        updatedProducts++;
      }
    }
    for (const promo of promos) {
      const hasTargetCat = (promo.targetCategories || []).includes(oldName);
      const hasDest = promo.buttonDestination === oldName;
      if (hasTargetCat || hasDest) {
        batch.update(adminDb.collection("promotions").doc(promo.id), {
          targetCategories: (promo.targetCategories || []).map(
            (c) => c === oldName ? newName : c
          ),
          buttonDestination: hasDest ? newName : promo.buttonDestination,
          updatedAt: now
        });
      }
    }
    await batch.commit();
    await recordActivity(
      req.adminEmail,
      "category.renamed",
      `Renamed category "${oldName}" \u2192 "${newName}" (${updatedProducts} product(s) updated)`
    );
    res.json({
      categories: nextCategories,
      slides: nextSlides,
      catImages: nextCatImages,
      updatedProducts
    });
  } catch (err) {
    handleServerError(res, err, "Could not rename category.");
  }
});
adminRouter.delete("/categories/:name", async (req, res) => {
  const target = sanitizeCategoryName(decodeURIComponent(String(req.params.name || "")));
  if (!target) {
    res.status(400).json({ error: "Invalid category name." });
    return;
  }
  try {
    const [settings, products, promos] = await Promise.all([
      getPublicSettings(),
      listProducts(),
      listPromotions()
    ]);
    if (settings.categories.length <= 1) {
      res.status(409).json({ error: "Keep at least one category." });
      return;
    }
    const usedCount = products.filter((p) => p.cat === target).length;
    if (usedCount > 0) {
      res.status(409).json({
        error: `Move the ${usedCount} product(s) in ${target} to another category first.`
      });
      return;
    }
    const nextCategories = settings.categories.filter((c) => c !== target);
    const fallbackCat = nextCategories[0] || DEFAULT_CATEGORIES[0];
    const nextCatImages = { ...settings.catImages };
    delete nextCatImages[target];
    const nextSlides = settings.slides.map((s) => ({
      ...s,
      c: s.c === target ? fallbackCat : s.c,
      to: s.to === target ? "All" : s.to
    }));
    const now = Date.now();
    const batch = adminDb.batch();
    batch.set(
      adminDb.collection("settings").doc("public"),
      {
        categories: nextCategories,
        catImages: nextCatImages,
        slides: nextSlides,
        updatedAt: now
      },
      { merge: true }
    );
    for (const promo of promos) {
      if ((promo.targetCategories || []).includes(target) || promo.buttonDestination === target) {
        batch.update(adminDb.collection("promotions").doc(promo.id), {
          targetCategories: (promo.targetCategories || []).filter(
            (c) => c !== target
          ),
          buttonDestination: promo.buttonDestination === target ? "All" : promo.buttonDestination,
          updatedAt: now
        });
      }
    }
    await batch.commit();
    await recordActivity(
      req.adminEmail,
      "category.deleted",
      `Deleted unused category "${target}"`
    );
    res.json({ categories: nextCategories, catImages: nextCatImages, slides: nextSlides });
  } catch (err) {
    handleServerError(res, err, "Could not delete category.");
  }
});
var promotionSchema = import_zod.z.object({
  title: import_zod.z.string().trim().min(1, "Promotion title is required").max(120),
  message: import_zod.z.string().trim().max(240).optional().default(""),
  type: import_zod.z.enum(["spend_over", "sale"]),
  discountMode: import_zod.z.enum(["percent", "fixed"]).default("percent"),
  discountPercent: import_zod.z.number().min(0).max(95).default(0),
  discountCents: import_zod.z.number().int().min(0).max(1e9).default(0),
  minSpendCents: import_zod.z.number().int().min(0).max(1e9).default(0),
  appliesTo: import_zod.z.enum(["all", "categories", "products"]).default("all"),
  targetCategories: import_zod.z.array(categoryNameSchema).max(50).optional().default([]),
  targetProductIds: import_zod.z.array(import_zod.z.string().trim().max(64)).max(200).optional().default([]),
  startAt: import_zod.z.number().int().min(0),
  endAt: import_zod.z.number().int().min(0),
  active: import_zod.z.boolean().default(true),
  stackable: import_zod.z.boolean().optional().default(false),
  showInTopBar: import_zod.z.boolean().default(false),
  showAsBannerSlide: import_zod.z.boolean().default(false),
  buttonLabel: import_zod.z.string().trim().max(60).optional().default("Shop now"),
  buttonDestination: import_zod.z.string().trim().max(60).optional().default("All"),
  linkedTheme: import_zod.z.enum(["off", ...ACTIVE_SEASONAL_THEMES]).optional().default("off")
});
adminRouter.get("/promotions", async (_req, res) => {
  try {
    const promotions = await listPromotions();
    res.json({ promotions });
  } catch (err) {
    handleServerError(res, err, "Could not load promotions.");
  }
});
adminRouter.post("/promotions", async (req, res) => {
  const parsed = promotionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid promotion data." });
    return;
  }
  const d = parsed.data;
  if (d.endAt > 0 && d.startAt > 0 && d.endAt <= d.startAt) {
    res.status(400).json({ error: "End date & time must be after the start date & time." });
    return;
  }
  if (d.discountMode === "percent" && d.discountPercent <= 0) {
    res.status(400).json({ error: "Discount percentage must be greater than 0%." });
    return;
  }
  if (d.type === "spend_over" && d.discountMode === "fixed" && d.discountCents <= 0) {
    res.status(400).json({ error: "Discount amount must be greater than zero." });
    return;
  }
  if (d.type === "sale" && d.discountMode !== "percent") {
    res.status(400).json({ error: "Sale discounts use percentage off." });
    return;
  }
  try {
    const now = Date.now();
    const id = `promo-${import_crypto7.default.randomBytes(5).toString("hex")}`;
    const promo = {
      id,
      title: d.title,
      message: d.message,
      type: d.type,
      discountMode: d.type === "sale" ? "percent" : d.discountMode,
      discountPercent: d.discountMode === "percent" || d.type === "sale" ? d.discountPercent : 0,
      discountCents: d.type === "spend_over" && d.discountMode === "fixed" ? d.discountCents : 0,
      minSpendCents: d.type === "spend_over" ? d.minSpendCents : 0,
      appliesTo: d.type === "sale" ? d.appliesTo : "all",
      targetCategories: d.type === "sale" && d.appliesTo === "categories" ? d.targetCategories : [],
      targetProductIds: d.type === "sale" && d.appliesTo === "products" ? d.targetProductIds : [],
      startAt: d.startAt,
      endAt: d.endAt,
      active: d.active,
      stackable: d.stackable,
      showInTopBar: d.showInTopBar,
      showAsBannerSlide: d.showAsBannerSlide,
      buttonLabel: d.buttonLabel || "Shop now",
      buttonDestination: d.buttonDestination || "All",
      linkedTheme: d.linkedTheme || "off",
      createdAt: now,
      updatedAt: now
    };
    await adminDb.collection("promotions").doc(id).set(promo);
    await recordActivity(
      req.adminEmail,
      "promotion.created",
      `Created promotion "${promo.title}" (${promo.type}, ${promo.active ? "active" : "paused"})`
    );
    res.status(201).json({ promotion: promo });
  } catch (err) {
    handleServerError(res, err, "Could not create promotion.");
  }
});
adminRouter.put("/promotions/:id", async (req, res) => {
  const promoId = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(promoId)) {
    res.status(400).json({ error: "Invalid promotion ID." });
    return;
  }
  const parsed = promotionSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid promotion data." });
    return;
  }
  try {
    const docRef = adminDb.collection("promotions").doc(promoId);
    const snap = await docRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Promotion not found." });
      return;
    }
    const prev = snap.data();
    const next = {
      ...prev,
      ...parsed.data,
      id: promoId,
      updatedAt: Date.now()
    };
    if (next.endAt > 0 && next.startAt > 0 && next.endAt <= next.startAt) {
      res.status(400).json({ error: "End date & time must be after start date & time." });
      return;
    }
    await docRef.set(next);
    await recordActivity(
      req.adminEmail,
      "promotion.updated",
      `Updated promotion "${next.title}" (${next.active ? "active" : "paused"})`
    );
    res.json({ promotion: next });
  } catch (err) {
    handleServerError(res, err, "Could not update promotion.");
  }
});
adminRouter.delete("/promotions/:id", async (req, res) => {
  const promoId = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(promoId)) {
    res.status(400).json({ error: "Invalid promotion ID." });
    return;
  }
  try {
    const docRef = adminDb.collection("promotions").doc(promoId);
    const snap = await docRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Promotion not found." });
      return;
    }
    const prev = snap.data();
    await docRef.delete();
    await recordActivity(
      req.adminEmail,
      "promotion.deleted",
      `Deleted promotion "${prev.title}"`
    );
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Could not delete promotion.");
  }
});
var manualOrderSchema = import_zod.z.object({
  customerName: import_zod.z.string().trim().min(1, "Customer name is required").max(120),
  customerEmail: import_zod.z.string().trim().email().max(160).optional().or(import_zod.z.literal("")).default(""),
  customerPhone: import_zod.z.string().trim().max(32).optional().default(""),
  paymentMethod: import_zod.z.string().trim().min(1).max(60),
  note: import_zod.z.string().trim().max(500).optional().default(""),
  items: import_zod.z.array(
    import_zod.z.object({
      productId: import_zod.z.string().trim().min(1).max(64),
      size: import_zod.z.string().trim().max(32).optional(),
      color: import_zod.z.string().trim().max(40).optional(),
      qty: import_zod.z.number().int().min(1).max(100)
    })
  ).min(1, "Add at least one item")
});
adminRouter.post("/orders", async (req, res) => {
  const parsed = manualOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid order data." });
    return;
  }
  try {
    const [settings, activePromos] = await Promise.all([
      getPublicSettings(),
      listActivePromotions()
    ]);
    const input = parsed.data;
    const now = Date.now();
    const orderRef = adminDb.collection("orders").doc();
    const order = await adminDb.runTransaction(async (tx) => {
      const counterRef = adminDb.collection("counters").doc("orders");
      const counterSnap = await tx.get(counterRef);
      const nextNum = (counterSnap.data()?.value || 0) + 1;
      const orderNo = `SW-${String(nextNum).padStart(4, "0")}`;
      const reference = `${orderNo}-MAN-${import_crypto7.default.randomBytes(3).toString("hex").toUpperCase()}`;
      const qtyByPid = /* @__PURE__ */ new Map();
      for (const it of input.items) {
        qtyByPid.set(it.productId, (qtyByPid.get(it.productId) || 0) + it.qty);
      }
      const uniquePids = Array.from(qtyByPid.keys());
      const pRefs = uniquePids.map((pid) => adminDb.collection("products").doc(pid));
      const pSnaps = await Promise.all(pRefs.map((r) => tx.get(r)));
      const snapByPid = /* @__PURE__ */ new Map();
      uniquePids.forEach((pid, idx) => snapByPid.set(pid, pSnaps[idx]));
      const orderItems = [];
      const pricingLines = [];
      for (const item of input.items) {
        const pSnap = snapByPid.get(item.productId);
        if (!pSnap || !pSnap.exists) {
          throw new Error("Selected product no longer exists.");
        }
        const prod = { ...pSnap.data(), id: pSnap.id };
        const priceCents = Math.max(0, Math.round(prod.priceCents));
        const costCents = Math.max(0, Math.round(prod.costCents || 0));
        const cleanSize = item.size?.trim() || void 0;
        const cleanColor = item.color?.trim() || void 0;
        orderItems.push({
          productId: pSnap.id,
          name: prod.name,
          ...cleanSize ? { size: cleanSize } : {},
          ...cleanColor ? { color: cleanColor } : {},
          qty: item.qty,
          priceCents,
          costCents
        });
        pricingLines.push({ product: prod, qty: item.qty });
      }
      const pricing = calculateOrderPricing(pricingLines, activePromos, now);
      for (const pid of uniquePids) {
        const pSnap = snapByPid.get(pid);
        const prod = pSnap.data();
        if (typeof prod.stockQty === "number") {
          const nextStock = Math.max(0, prod.stockQty - (qtyByPid.get(pid) || 0));
          tx.update(pSnap.ref, {
            stockQty: nextStock,
            outOfStock: nextStock <= 0 ? true : prod.outOfStock,
            updatedAt: now
          });
        }
      }
      tx.set(counterRef, { value: nextNum, updatedAt: now }, { merge: true });
      const data = {
        orderNo,
        reference,
        status: "New",
        paymentMethod: input.paymentMethod,
        paymentVerified: false,
        customerName: input.customerName,
        customerEmail: input.customerEmail.toLowerCase(),
        customerPhone: sanitizeDigits(input.customerPhone),
        currency: settings.currency,
        subtotalCents: pricing.subtotalCents,
        discountCents: pricing.discountCents,
        promotionId: pricing.primaryPromotion?.id || null,
        promotionTitle: pricing.appliedPromotions.map((p) => p.title).join(" + ") || null,
        totalCents: pricing.finalTotalCents,
        items: orderItems,
        note: input.note,
        refunds: [],
        stockReserved: true,
        stockReleased: false,
        expiresAt: null,
        createdAt: now,
        updatedAt: now
      };
      tx.set(orderRef, data);
      return { id: orderRef.id, ...data };
    });
    await recordActivity(
      req.adminEmail,
      "order.manual_created",
      `Logged manual order ${order.orderNo} for ${order.customerName} (${formatMoney(order.totalCents, order.currency)})`
    );
    res.status(201).json({ order });
  } catch (err) {
    handleServerError(res, err, "Could not create order.");
  }
});
var statusSchema = import_zod.z.object({
  status: import_zod.z.enum(ORDER_STATUSES)
});
adminRouter.patch("/orders/:id/status", async (req, res) => {
  const orderId = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(orderId)) {
    res.status(400).json({ error: "Invalid order ID." });
    return;
  }
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid order status." });
    return;
  }
  try {
    const newStatus = parsed.data.status;
    const orderRef = adminDb.collection("orders").doc(orderId);
    const { updatedOrder, prevStatus } = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) {
        throw new Error("Order not found.");
      }
      const order = { ...snap.data(), id: snap.id };
      const oldStatus = order.status;
      if (oldStatus === newStatus) {
        return { updatedOrder: order, prevStatus: oldStatus };
      }
      const now = Date.now();
      let stockReleased = order.stockReleased;
      if (newStatus === "Cancelled" && order.stockReserved && !order.stockReleased) {
        const qtyMap = /* @__PURE__ */ new Map();
        for (const item of order.items) {
          qtyMap.set(item.productId, (qtyMap.get(item.productId) || 0) + item.qty);
        }
        const pids = Array.from(qtyMap.keys());
        const pRefs = pids.map((pid) => adminDb.collection("products").doc(pid));
        const pSnaps = await Promise.all(pRefs.map((r) => tx.get(r)));
        pSnaps.forEach((ps, idx) => {
          if (!ps.exists) return;
          const pData = ps.data();
          if (typeof pData.stockQty === "number") {
            const restored = pData.stockQty + (qtyMap.get(pids[idx]) || 0);
            tx.update(ps.ref, {
              stockQty: restored,
              outOfStock: restored <= 0,
              updatedAt: now
            });
          }
        });
        stockReleased = true;
      } else if (oldStatus === "Cancelled" && newStatus !== "Cancelled" && order.stockReleased) {
        const qtyMap = /* @__PURE__ */ new Map();
        for (const item of order.items) {
          qtyMap.set(item.productId, (qtyMap.get(item.productId) || 0) + item.qty);
        }
        const pids = Array.from(qtyMap.keys());
        const pRefs = pids.map((pid) => adminDb.collection("products").doc(pid));
        const pSnaps = await Promise.all(pRefs.map((r) => tx.get(r)));
        pSnaps.forEach((ps, idx) => {
          if (!ps.exists) return;
          const pData = ps.data();
          if (typeof pData.stockQty === "number") {
            const nextStock = Math.max(0, pData.stockQty - (qtyMap.get(pids[idx]) || 0));
            tx.update(ps.ref, {
              stockQty: nextStock,
              outOfStock: nextStock <= 0 ? true : pData.outOfStock,
              updatedAt: now
            });
          }
        });
        stockReleased = false;
      }
      const nextData = {
        status: newStatus,
        stockReleased,
        expiresAt: newStatus === "Paid" || newStatus === "Packed" || newStatus === "Delivered" ? null : order.expiresAt,
        updatedAt: now
      };
      tx.update(orderRef, nextData);
      return {
        updatedOrder: { ...order, ...nextData },
        prevStatus: oldStatus
      };
    });
    if (prevStatus !== newStatus) {
      await recordActivity(
        req.adminEmail,
        "order.status_changed",
        `${updatedOrder.orderNo}: ${prevStatus} \u2192 ${newStatus}${newStatus === "Cancelled" ? " (stock restocked)" : ""}`
      );
      if (prevStatus === "New" && newStatus === "Paid" && !updatedOrder.paymentVerified && updatedOrder.customerEmail) {
        sendOrderConfirmationEmail(updatedOrder).catch(() => {
        });
      }
    }
    res.json({ order: updatedOrder });
  } catch (err) {
    if (err instanceof Error && err.message === "Order not found.") {
      res.status(404).json({ error: err.message });
      return;
    }
    handleServerError(res, err, "Could not update order status.");
  }
});
var refundSchema = import_zod.z.object({
  amountCents: import_zod.z.number().int().min(1).max(1e9),
  reason: import_zod.z.string().trim().min(2, "Enter a refund reason").max(300)
});
adminRouter.post("/orders/:id/refund", async (req, res) => {
  const orderId = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(orderId)) {
    res.status(400).json({ error: "Invalid order ID." });
    return;
  }
  const parsed = refundSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid refund data." });
    return;
  }
  try {
    const orderRef = adminDb.collection("orders").doc(orderId);
    const updatedOrder = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(orderRef);
      if (!snap.exists) throw new Error("Order not found.");
      const order = { ...snap.data(), id: snap.id };
      const existingRefunds = Array.isArray(order.refunds) ? order.refunds : [];
      const alreadyRefunded = existingRefunds.reduce((s, r) => s + r.amountCents, 0);
      if (alreadyRefunded + parsed.data.amountCents > order.totalCents) {
        throw new Error("Refund amount exceeds remaining order total.");
      }
      const refund = {
        id: `ref-${import_crypto7.default.randomBytes(4).toString("hex")}`,
        amountCents: parsed.data.amountCents,
        reason: parsed.data.reason,
        ts: Date.now(),
        who: req.adminEmail
      };
      const nextRefunds = [...existingRefunds, refund];
      const now = Date.now();
      tx.update(orderRef, { refunds: nextRefunds, updatedAt: now });
      return { ...order, refunds: nextRefunds, updatedAt: now };
    });
    await recordActivity(
      req.adminEmail,
      "order.refund_recorded",
      `Recorded refund of ${formatMoney(parsed.data.amountCents, updatedOrder.currency)} on ${updatedOrder.orderNo} (${parsed.data.reason})`
    );
    res.json({ order: updatedOrder });
  } catch (err) {
    if (err instanceof Error && (err.message === "Order not found." || err.message.includes("exceeds"))) {
      res.status(400).json({ error: err.message });
      return;
    }
    handleServerError(res, err, "Could not record refund.");
  }
});
adminRouter.post("/orders/:id/follow-up", async (req, res) => {
  const orderId = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(orderId)) {
    res.status(400).json({ error: "Invalid order ID." });
    return;
  }
  try {
    const orderRef = adminDb.collection("orders").doc(orderId);
    const snap = await orderRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    const order = { ...snap.data(), id: snap.id };
    if (!order.customerEmail || !order.customerEmail.includes("@")) {
      res.status(400).json({
        error: "This order does not have a customer email address."
      });
      return;
    }
    await sendOrderReviewFollowUpEmail(order, req.adminEmail);
    const now = Date.now();
    await orderRef.update({
      reviewFollowUpSentAt: now,
      updatedAt: now
    });
    const updatedOrder = {
      ...order,
      reviewFollowUpSentAt: now,
      updatedAt: now
    };
    await recordActivity(
      req.adminEmail,
      "order.review_followup_sent",
      `Sent delivery follow-up & star rating invite for ${order.orderNo} to ${order.customerEmail}`
    );
    res.json({
      ok: true,
      order: updatedOrder,
      message: `Review follow-up email sent to ${order.customerEmail}.`
    });
  } catch (err) {
    handleServerError(
      res,
      err,
      "Could not send delivery follow-up email."
    );
  }
});
adminRouter.post("/orders/release-expired", async (req, res) => {
  try {
    const released = await releaseExpiredOrders();
    await recordActivity(
      req.adminEmail,
      "order.cleanup_manual",
      `Ran expired reservation cleanup (${released} orders released)`
    );
    res.json({ ok: true, released });
  } catch (err) {
    handleServerError(res, err, "Could not run reservation cleanup.");
  }
});
adminRouter.post("/orders/:id/verify-korapay", async (req, res) => {
  const orderId = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(orderId)) {
    res.status(400).json({ error: "Invalid order ID." });
    return;
  }
  try {
    const orderRef = adminDb.collection("orders").doc(orderId);
    const snap = await orderRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Order not found." });
      return;
    }
    const order = { ...snap.data(), id: snap.id };
    const refToVerify = order.korapayReference || order.reference;
    if (!refToVerify) {
      res.status(400).json({ error: "This order does not have a Korapay reference." });
      return;
    }
    const secretKey = await getDecryptedKorapaySecret();
    if (!secretKey) {
      res.status(400).json({ error: "Korapay secret key is not configured." });
      return;
    }
    const verified = await verifyKorapayCharge(secretKey, refToVerify);
    if (!verified.ok) {
      res.json({
        ok: false,
        verified: false,
        status: verified.status,
        order,
        message: verified.rawMessage || "Korapay could not verify this reference yet."
      });
      return;
    }
    if (verified.status === "success") {
      const outcome = await markOrderVerifiedPaid(orderRef, verified, "admin_verify");
      if (!outcome.ok || !outcome.order) {
        res.status(409).json({
          error: outcome.mismatchReason || "Korapay amount or currency did not match this order."
        });
        return;
      }
      res.json({
        ok: true,
        verified: true,
        status: outcome.order.status,
        order: outcome.order,
        message: `${outcome.order.orderNo} confirmed PAID with Korapay.`
      });
      return;
    }
    res.json({
      ok: true,
      verified: false,
      status: verified.status,
      order,
      message: `Korapay reports transaction status: ${verified.status}.`
    });
  } catch (err) {
    handleServerError(res, err, "Could not verify Korapay transaction.");
  }
});
var expenseSchema = import_zod.z.object({
  cat: import_zod.z.enum(EXPENSE_CATEGORIES),
  amountCents: import_zod.z.number().int().min(1, "Amount must be greater than zero").max(1e9),
  note: import_zod.z.string().trim().max(300).optional().default("")
});
adminRouter.post("/expenses", async (req, res) => {
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid expense data." });
    return;
  }
  try {
    const settings = await getPublicSettings();
    const docRef = adminDb.collection("expenses").doc();
    const expense = {
      cat: parsed.data.cat,
      amountCents: parsed.data.amountCents,
      note: parsed.data.note,
      ts: Date.now(),
      createdBy: req.adminEmail
    };
    await docRef.set(expense);
    await recordActivity(
      req.adminEmail,
      "expense.created",
      `Recorded expense ${formatMoney(expense.amountCents, settings.currency)} (${expense.cat})`
    );
    res.status(201).json({ expense: { id: docRef.id, ...expense } });
  } catch (err) {
    handleServerError(res, err, "Could not record expense.");
  }
});
adminRouter.delete("/expenses/:id", async (req, res) => {
  const expenseId = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(expenseId)) {
    res.status(400).json({ error: "Invalid expense ID." });
    return;
  }
  try {
    const docRef = adminDb.collection("expenses").doc(expenseId);
    const snap = await docRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Expense not found." });
      return;
    }
    await docRef.delete();
    await recordActivity(req.adminEmail, "expense.deleted", `Deleted expense ${expenseId}`);
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Could not delete expense.");
  }
});
var slideSchema = import_zod.z.object({
  c: categoryNameSchema,
  t: import_zod.z.string().trim().min(1).max(160),
  d: import_zod.z.string().trim().max(300),
  btn: import_zod.z.string().trim().max(60).optional(),
  to: import_zod.z.string().trim().max(40).optional(),
  img: httpUrlSchema.optional().or(import_zod.z.literal(""))
});
var welcomeModalSchema = import_zod.z.object({
  enabled: import_zod.z.boolean(),
  title: import_zod.z.string().trim().max(120).optional().default(""),
  message: import_zod.z.string().trim().max(800).optional().default(""),
  buttonText: import_zod.z.string().trim().max(60).optional().default("Start shopping"),
  image: httpUrlSchema.optional().or(import_zod.z.literal(""))
});
var itemRequestSchema = import_zod.z.object({
  enabled: import_zod.z.boolean(),
  title: import_zod.z.string().trim().max(120).optional().default(""),
  message: import_zod.z.string().trim().max(400).optional().default(""),
  buttonText: import_zod.z.string().trim().max(60).optional().default("Message us immediately"),
  prefillMessage: import_zod.z.string().trim().max(300).optional().default("")
});
var socialUrlSchema = import_zod.z.string().trim().max(400).refine((u) => {
  if (!u) return true;
  try {
    const parsed = new URL(u);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}, "Social links must start with http:// or https://");
var socialLinksSchema = import_zod.z.object({
  facebook: socialUrlSchema.optional().default(""),
  instagram: socialUrlSchema.optional().default(""),
  tiktok: socialUrlSchema.optional().default(""),
  x: socialUrlSchema.optional().default("")
});
var seasonalScheduleSchema = import_zod.z.object({
  startDate: import_zod.z.string().trim().max(20),
  endDate: import_zod.z.string().trim().max(20)
});
var seasonalSettingsSchema = import_zod.z.object({
  mode: import_zod.z.enum(["off", "manual", "auto"]),
  theme: import_zod.z.enum(ACTIVE_SEASONAL_THEMES),
  fallingEffect: import_zod.z.boolean(),
  decorButtons: import_zod.z.boolean(),
  decorImages: import_zod.z.boolean(),
  decorHeaderFooter: import_zod.z.boolean(),
  intensity: import_zod.z.enum(["light", "medium", "heavy"]),
  schedules: import_zod.z.record(import_zod.z.string(), seasonalScheduleSchema).optional()
});
var mapUrlSchema = import_zod.z.string().trim().max(800).refine((u) => {
  if (!u) return true;
  try {
    const parsed = new URL(u);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}, "Map link must start with http:// or https://");
var publicSettingsSchema = import_zod.z.object({
  storeName: import_zod.z.string().trim().min(1).max(80).optional(),
  currency: import_zod.z.enum(SUPPORTED_CURRENCIES).optional(),
  categories: import_zod.z.array(categoryNameSchema).min(1).max(60).optional(),
  whatsappEnabled: import_zod.z.boolean().optional(),
  whatsappNumber: import_zod.z.string().trim().max(32).optional(),
  storeAddress: import_zod.z.string().trim().max(300).optional(),
  deliveryNote: import_zod.z.string().trim().max(160).optional(),
  mapUrl: mapUrlSchema.optional().or(import_zod.z.literal("")),
  showMapLink: import_zod.z.boolean().optional(),
  korapayEnabled: import_zod.z.boolean().optional(),
  korapayMode: import_zod.z.enum(["test", "live"]).optional(),
  korapayPublicKey: import_zod.z.string().trim().max(200).optional(),
  cloudinaryCloudName: import_zod.z.string().trim().max(80).refine(
    (v) => !v || /^[a-zA-Z0-9_-]{1,80}$/.test(v),
    "Cloudinary cloud name can only contain letters, numbers, hyphens, and underscores"
  ).optional(),
  cloudinaryUploadPreset: import_zod.z.string().trim().max(120).optional(),
  lowStockThreshold: import_zod.z.number().int().min(0).max(500).optional(),
  defaultMarkupPercent: import_zod.z.number().min(0).max(1e4).optional(),
  aiTone: import_zod.z.string().trim().max(400).optional(),
  knownBrands: import_zod.z.array(import_zod.z.string().trim().min(1).max(60)).max(100).optional(),
  aboutBgImage: httpUrlSchema.optional().or(import_zod.z.literal("")),
  welcomeModal: welcomeModalSchema.optional(),
  itemRequest: itemRequestSchema.optional(),
  social: socialLinksSchema.optional(),
  slides: import_zod.z.array(slideSchema).min(1).max(12).optional(),
  catImages: import_zod.z.record(import_zod.z.string(), httpUrlSchema.or(import_zod.z.literal(""))).optional(),
  seasonal: seasonalSettingsSchema.optional()
});
adminRouter.put("/settings", async (req, res) => {
  const parsed = publicSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid settings." });
    return;
  }
  try {
    const current = await getPublicSettings();
    const d = parsed.data;
    const nextCategories = d.categories !== void 0 ? normalizeCategoryList(d.categories) : current.categories;
    const cleanCatImages = {};
    if (d.catImages) {
      for (const [rawKey, val] of Object.entries(d.catImages)) {
        const cleanKey = sanitizeCategoryName(rawKey);
        if (cleanKey && val) {
          cleanCatImages[cleanKey] = val;
        }
      }
    }
    const next = {
      ...current,
      ...d,
      categories: nextCategories,
      whatsappNumber: d.whatsappNumber !== void 0 ? sanitizeDigits(d.whatsappNumber) : current.whatsappNumber,
      storeAddress: d.storeAddress !== void 0 ? d.storeAddress : current.storeAddress ?? DEFAULT_STORE_ADDRESS,
      deliveryNote: d.deliveryNote !== void 0 ? d.deliveryNote : current.deliveryNote ?? DEFAULT_DELIVERY_NOTE,
      mapUrl: d.mapUrl !== void 0 ? d.mapUrl : current.mapUrl ?? DEFAULT_MAP_URL,
      showMapLink: d.showMapLink !== void 0 ? d.showMapLink : current.showMapLink ?? true,
      aboutBgImage: d.aboutBgImage !== void 0 ? d.aboutBgImage : current.aboutBgImage || "",
      welcomeModal: d.welcomeModal !== void 0 ? {
        enabled: d.welcomeModal.enabled,
        title: d.welcomeModal.title,
        message: d.welcomeModal.message,
        buttonText: d.welcomeModal.buttonText || "Start shopping",
        image: d.welcomeModal.image || ""
      } : current.welcomeModal,
      itemRequest: d.itemRequest !== void 0 ? {
        enabled: d.itemRequest.enabled,
        title: d.itemRequest.title,
        message: d.itemRequest.message,
        buttonText: d.itemRequest.buttonText || "Message us immediately",
        prefillMessage: d.itemRequest.prefillMessage
      } : current.itemRequest || DEFAULT_ITEM_REQUEST,
      social: d.social !== void 0 ? {
        facebook: d.social.facebook || "",
        instagram: d.social.instagram || "",
        tiktok: d.social.tiktok || "",
        x: d.social.x || ""
      } : current.social || { facebook: "", instagram: "", tiktok: "", x: "" },
      slides: d.slides ? d.slides.map((s) => ({
        c: sanitizeCategoryName(s.c) || nextCategories[0] || "Women",
        t: s.t,
        d: s.d,
        btn: s.btn?.trim() || `Shop ${s.c.toLowerCase()}`,
        to: s.to?.trim() || s.c,
        ...s.img ? { img: s.img } : {}
      })) : current.slides,
      catImages: d.catImages !== void 0 ? cleanCatImages : current.catImages,
      seasonal: d.seasonal !== void 0 ? normalizeSeasonalSettings({
        ...d.seasonal,
        theme: d.seasonal.theme
      }) : current.seasonal,
      updatedAt: Date.now()
    };
    await adminDb.collection("settings").doc("public").set(next);
    await recordActivity(
      req.adminEmail,
      "settings.updated",
      d.seasonal && Object.keys(d).length === 1 ? `Updated seasonal appearance (${next.seasonal.mode}: ${next.seasonal.theme})` : `Updated store settings (currency: ${next.currency}, Korapay: ${next.korapayEnabled ? next.korapayMode : "disabled"})`
    );
    res.json({ settings: next });
  } catch (err) {
    handleServerError(res, err, "Could not save settings.");
  }
});
var korapaySecretSchema = import_zod.z.object({
  secretKey: import_zod.z.string().trim().min(12, "Enter a valid Korapay secret key").max(250).refine(
    (k) => k.startsWith("sk_test_") || k.startsWith("sk_live_"),
    "Korapay secret keys must start with sk_test_ or sk_live_"
  )
});
adminRouter.put("/settings/korapay-secret", async (req, res) => {
  const parsed = korapaySecretSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid secret key." });
    return;
  }
  try {
    const masked = await saveKorapaySecretKey(parsed.data.secretKey, req.adminEmail);
    const webhookUrl = `${getSiteUrl(getRequestOrigin(req))}/api/webhooks/korapay`;
    const secretSummary = await getSecretSummary(webhookUrl);
    res.json({ ok: true, secretKeyMasked: masked, secretSummary });
  } catch (err) {
    handleServerError(res, err, "Could not encrypt and store secret key.");
  }
});
adminRouter.post("/settings/test-korapay", async (req, res) => {
  try {
    const secretKey = await getDecryptedKorapaySecret();
    if (!secretKey) {
      res.status(400).json({
        ok: false,
        message: "No Korapay secret key saved yet. Save a secret key first."
      });
      return;
    }
    const result = await testKorapayConnection(secretKey);
    await recordActivity(
      req.adminEmail,
      "settings.korapay_test",
      `Tested Korapay API connection: ${result.ok ? "Success" : "Failed"}`
    );
    res.json(result);
  } catch (err) {
    handleServerError(res, err, "Connection test failed.");
  }
});
var SECRET_FIELD_KEYS = [
  "korapaySecret",
  "resendApiKey",
  "resendWebhookSecret",
  "geminiApiKey",
  "vapidPrivateKey",
  "unsubscribeSecret",
  "cronSecret"
];
var saveIntegrationsSchema = import_zod.z.object({
  secrets: import_zod.z.object({
    korapaySecret: import_zod.z.string().trim().max(300).refine(
      (k) => !k || (k.startsWith("sk_test_") || k.startsWith("sk_live_")) && k.length >= 12,
      "Korapay secret key must start with sk_test_ or sk_live_"
    ).optional(),
    resendApiKey: import_zod.z.string().trim().max(300).refine(
      (k) => !k || k.startsWith("re_") && k.length >= 10,
      "Resend API key must start with re_"
    ).optional(),
    resendWebhookSecret: import_zod.z.string().trim().max(300).refine(
      (k) => !k || k.startsWith("whsec_") && k.length >= 16,
      "Resend webhook signing secret must start with whsec_"
    ).optional(),
    geminiApiKey: import_zod.z.string().trim().max(300).refine(
      (k) => !k || k.length >= 20,
      "Gemini API key looks too short"
    ).optional(),
    vapidPrivateKey: import_zod.z.string().trim().max(300).refine(
      (k) => !k || k.length >= 20,
      "VAPID private key looks too short"
    ).optional(),
    unsubscribeSecret: import_zod.z.string().trim().max(300).refine(
      (k) => !k || k.length >= 16,
      "Unsubscribe HMAC secret must be at least 16 characters"
    ).optional(),
    cronSecret: import_zod.z.string().trim().max(300).refine(
      (k) => !k || k.length >= 12,
      "Cron secret must be at least 12 characters"
    ).optional()
  }).optional(),
  clearSecrets: import_zod.z.array(import_zod.z.enum(SECRET_FIELD_KEYS)).max(10).optional(),
  config: import_zod.z.object({
    korapayEnabled: import_zod.z.boolean().optional(),
    korapayMode: import_zod.z.enum(["test", "live"]).optional(),
    korapayPublicKey: import_zod.z.string().trim().max(200).optional(),
    cloudinaryCloudName: import_zod.z.string().trim().max(80).refine(
      (v) => !v || /^[a-zA-Z0-9_-]{1,80}$/.test(v),
      "Cloudinary cloud name can only contain letters, numbers, hyphens, and underscores"
    ).optional(),
    cloudinaryUploadPreset: import_zod.z.string().trim().max(120).optional(),
    geminiModel: import_zod.z.string().trim().max(80).optional(),
    vapidPublicKey: import_zod.z.string().trim().max(300).optional(),
    vapidSubject: import_zod.z.string().trim().max(200).refine(
      (v) => !v || v.startsWith("mailto:") || v.startsWith("https://"),
      "VAPID subject must start with mailto: or https://"
    ).optional()
  }).optional()
});
async function buildIntegrationsResponse(req) {
  const baseUrl = getSiteUrl(getRequestOrigin(req));
  const publicSettings = await getPublicSettings();
  const integrations = await getFullIntegrationsSummary({
    publicSettings,
    korapayWebhookUrl: `${baseUrl}/api/webhooks/korapay`,
    resendWebhookUrl: `${baseUrl}/api/inbound-email`,
    cronCleanupUrl: `${baseUrl}/api/cron/cleanup`
  });
  return { integrations, publicSettings };
}
adminRouter.get("/integrations", async (req, res) => {
  try {
    const { integrations } = await buildIntegrationsResponse(req);
    res.json({ integrations });
  } catch (err) {
    handleServerError(res, err, "Could not load API integrations.");
  }
});
adminRouter.put("/integrations", async (req, res) => {
  const parsed = saveIntegrationsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "Invalid integration configuration."
    });
    return;
  }
  try {
    const d = parsed.data;
    const cfg = d.config || {};
    const hasPublicChanges = cfg.korapayEnabled !== void 0 || cfg.korapayMode !== void 0 || cfg.korapayPublicKey !== void 0 || cfg.cloudinaryCloudName !== void 0 || cfg.cloudinaryUploadPreset !== void 0;
    if (hasPublicChanges) {
      const current = await getPublicSettings();
      const nextPublic = {
        ...current,
        ...cfg.korapayEnabled !== void 0 ? { korapayEnabled: cfg.korapayEnabled } : {},
        ...cfg.korapayMode !== void 0 ? { korapayMode: cfg.korapayMode } : {},
        ...cfg.korapayPublicKey !== void 0 ? { korapayPublicKey: cfg.korapayPublicKey } : {},
        ...cfg.cloudinaryCloudName !== void 0 ? { cloudinaryCloudName: cfg.cloudinaryCloudName } : {},
        ...cfg.cloudinaryUploadPreset !== void 0 ? { cloudinaryUploadPreset: cfg.cloudinaryUploadPreset } : {},
        updatedAt: Date.now()
      };
      await adminDb.collection("settings").doc("public").set(nextPublic);
    }
    const vaultSecrets = {};
    for (const key of SECRET_FIELD_KEYS) {
      const val = d.secrets?.[key];
      if (typeof val === "string" && val.trim()) {
        vaultSecrets[key] = val.trim();
      }
    }
    const { maskedUpdated } = await saveIntegrationsVault({
      adminEmail: req.adminEmail,
      secrets: vaultSecrets,
      clearSecrets: d.clearSecrets,
      config: {
        ...cfg.geminiModel !== void 0 ? { geminiModel: cfg.geminiModel } : {},
        ...cfg.vapidPublicKey !== void 0 ? { vapidPublicKey: cfg.vapidPublicKey } : {},
        ...cfg.vapidSubject !== void 0 ? { vapidSubject: cfg.vapidSubject } : {}
      }
    });
    if (vaultSecrets.vapidPrivateKey || d.clearSecrets?.includes("vapidPrivateKey") || cfg.vapidPublicKey !== void 0 || cfg.vapidSubject !== void 0) {
      resetVapidConfigured();
    }
    const changedLabels = [
      ...Object.keys(maskedUpdated),
      ...(d.clearSecrets || []).map((k) => `${k} (cleared)`),
      ...hasPublicChanges ? ["storefront_keys"] : [],
      ...cfg.geminiModel !== void 0 ? ["geminiModel"] : [],
      ...cfg.vapidPublicKey !== void 0 ? ["vapidPublicKey"] : []
    ];
    if (changedLabels.length > 0) {
      await recordActivity(
        req.adminEmail,
        "settings.integrations",
        `Updated API configuration: ${changedLabels.join(", ")}`
      );
    }
    const { integrations, publicSettings } = await buildIntegrationsResponse(req);
    res.json({ ok: true, integrations, settings: publicSettings });
  } catch (err) {
    handleServerError(res, err, "Could not save API configuration.");
  }
});
adminRouter.post(
  "/integrations/generate-vapid",
  async (req, res) => {
    try {
      const pair = await generateVapidKeyPair();
      const { integrations: current } = await buildIntegrationsResponse(req);
      await saveIntegrationsVault({
        adminEmail: req.adminEmail,
        secrets: { vapidPrivateKey: pair.privateKey },
        config: {
          vapidPublicKey: pair.publicKey,
          vapidSubject: current.config.vapidSubject || `mailto:${current.config.supportEmail}`
        }
      });
      resetVapidConfigured();
      await recordActivity(
        req.adminEmail,
        "settings.vapid_generated",
        "Generated new Web Push VAPID key pair"
      );
      const { integrations } = await buildIntegrationsResponse(req);
      res.json({
        ok: true,
        vapidPublicKey: pair.publicKey,
        integrations
      });
    } catch (err) {
      handleServerError(res, err, "Could not generate VAPID keys.");
    }
  }
);
var generateSecretSchema = import_zod.z.object({
  target: import_zod.z.enum(["unsubscribeSecret", "cronSecret"])
});
adminRouter.post(
  "/integrations/generate-secret",
  async (req, res) => {
    const parsed = generateSecretSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid secret target." });
      return;
    }
    try {
      const generated = import_crypto7.default.randomBytes(32).toString("hex");
      const { maskedUpdated } = await saveIntegrationsVault({
        adminEmail: req.adminEmail,
        secrets: { [parsed.data.target]: generated }
      });
      await recordActivity(
        req.adminEmail,
        "settings.secret_generated",
        `Generated ${parsed.data.target} (${maskedUpdated[parsed.data.target] || "\u2022\u2022\u2022\u2022"})`
      );
      const { integrations } = await buildIntegrationsResponse(req);
      res.json({ ok: true, integrations });
    } catch (err) {
      handleServerError(res, err, "Could not generate signing secret.");
    }
  }
);
var testProviderSchema = import_zod.z.object({
  secretKey: import_zod.z.string().trim().max(300).optional(),
  apiKey: import_zod.z.string().trim().max(300).optional(),
  webhookSecret: import_zod.z.string().trim().max(300).optional(),
  model: import_zod.z.string().trim().max(80).optional(),
  cloudName: import_zod.z.string().trim().max(80).optional(),
  uploadPreset: import_zod.z.string().trim().max(120).optional(),
  publicKey: import_zod.z.string().trim().max(300).optional(),
  privateKey: import_zod.z.string().trim().max(300).optional(),
  subject: import_zod.z.string().trim().max(200).optional()
});
var TINY_PNG_DATA_URI = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
adminRouter.post(
  "/integrations/test/:provider",
  async (req, res) => {
    const provider = String(req.params.provider || "").trim();
    const allowedProviders = [
      "korapay",
      "resend",
      "resend_webhook",
      "gemini",
      "cloudinary",
      "vapid",
      "firebase"
    ];
    if (!allowedProviders.includes(provider)) {
      res.status(400).json({ error: "Unknown integration provider." });
      return;
    }
    const parsed = testProviderSchema.safeParse(req.body || {});
    const input = parsed.success ? parsed.data : {};
    try {
      let result;
      if (provider === "korapay") {
        const keyToTest = input.secretKey || await getDecryptedKorapaySecret() || "";
        if (!keyToTest) {
          result = {
            ok: false,
            message: "No Korapay secret key saved yet. Enter sk_test_... or sk_live_... first."
          };
        } else {
          result = await testKorapayConnection(keyToTest);
        }
      } else if (provider === "resend") {
        result = await testResendConnection(input.apiKey);
      } else if (provider === "resend_webhook") {
        result = await testResendWebhookConfig(input.webhookSecret);
      } else if (provider === "gemini") {
        result = await testGeminiConnection({
          apiKey: input.apiKey,
          model: input.model
        });
      } else if (provider === "cloudinary") {
        const settings = await getPublicSettings();
        const cloudName = (input.cloudName || "").trim() || (settings.cloudinaryCloudName || "").trim() || (process.env.VITE_CLOUDINARY_CLOUD_NAME || "").trim();
        const uploadPreset = (input.uploadPreset || "").trim() || (settings.cloudinaryUploadPreset || "").trim() || (process.env.VITE_CLOUDINARY_UPLOAD_PRESET || "").trim();
        if (!cloudName || !uploadPreset) {
          result = {
            ok: false,
            message: "Enter both your Cloudinary Cloud Name and Unsigned Upload Preset."
          };
        } else if (!/^[a-zA-Z0-9_-]{1,80}$/.test(cloudName)) {
          result = {
            ok: false,
            message: "Cloudinary Cloud Name contains invalid characters."
          };
        } else {
          try {
            const body = new URLSearchParams({
              file: TINY_PNG_DATA_URI,
              upload_preset: uploadPreset,
              folder: "silvwears/conn-test"
            });
            const cldRes = await fetch(
              `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
              {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded" },
                body: body.toString(),
                signal: AbortSignal.timeout(1e4)
              }
            );
            const cldJson = await cldRes.json().catch(() => null);
            if (cldRes.ok && cldJson?.secure_url) {
              result = {
                ok: true,
                message: `Cloudinary connected (${cloudName} / ${uploadPreset}).`,
                details: "Unsigned browser uploads verified and ready."
              };
            } else {
              const errMsg = cldJson?.error?.message || `HTTP ${cldRes.status}`;
              result = {
                ok: false,
                message: `Cloudinary error: ${errMsg}`,
                details: errMsg.toLowerCase().includes("whitelisted") || errMsg.toLowerCase().includes("signed") ? 'In Cloudinary \u2192 Settings \u2192 Upload \u2192 Upload presets, set Signing Mode to "Unsigned".' : void 0
              };
            }
          } catch {
            result = {
              ok: false,
              message: "Could not reach Cloudinary API. Check network connectivity."
            };
          }
        }
      } else if (provider === "vapid") {
        result = await testVapidConnection({
          publicKey: input.publicKey,
          privateKey: input.privateKey,
          subject: input.subject
        });
      } else {
        const [pubSnap, userList] = await Promise.all([
          adminDb.collection("settings").doc("public").get(),
          adminAuth.listUsers(1)
        ]);
        const project = firebaseProjectId || "connected";
        result = {
          ok: true,
          message: `Firebase Firestore & Auth Admin SDK connected (${project}).`,
          details: `Settings doc ${pubSnap.exists ? "present" : "ready"}; Auth directory accessible (${userList.users.length >= 0 ? "verified" : "ok"}).`
        };
      }
      await recordActivity(
        req.adminEmail,
        "settings.integration_test",
        `Tested ${provider} connection: ${result.ok ? "Passed" : "Failed"}`
      );
      res.json({
        provider,
        ...result
      });
    } catch (err) {
      res.status(200).json({
        ok: false,
        provider,
        message: err instanceof Error ? err.message : `Connection test failed for ${provider}.`
      });
    }
  }
);
var synthesizeRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1e3,
  max: 240,
  keyPrefix: "ai-synthesize"
});
var imageSourceSchema = import_zod.z.object({
  image: import_zod.z.string().max(65e5).optional(),
  imageUrl: import_zod.z.string().trim().max(1500).optional(),
  mime: import_zod.z.enum(["image/jpeg", "image/png", "image/webp"]).optional().default("image/jpeg")
});
var synthesizeSchema = import_zod.z.object({
  image: import_zod.z.string().max(65e5).optional(),
  imageUrl: import_zod.z.string().trim().max(1500).optional(),
  mime: import_zod.z.enum(["image/jpeg", "image/png", "image/webp"]).optional().default("image/jpeg"),
  images: import_zod.z.array(imageSourceSchema).max(8).optional(),
  brands: import_zod.z.array(import_zod.z.string().trim().max(80)).max(100).optional(),
  categories: import_zod.z.array(import_zod.z.string().trim().max(60)).max(60).optional(),
  tone: import_zod.z.string().trim().max(400).optional(),
  currency: import_zod.z.string().trim().max(12).optional()
});
var analyzeColorsSchema = import_zod.z.object({
  images: import_zod.z.array(imageSourceSchema).min(1, "Upload at least one image first.").max(8),
  name: import_zod.z.string().trim().max(160).optional(),
  brand: import_zod.z.string().trim().max(80).optional(),
  cat: import_zod.z.string().trim().max(40).optional(),
  includeWebSearch: import_zod.z.boolean().optional().default(false),
  webOnly: import_zod.z.boolean().optional().default(false),
  existingColors: import_zod.z.array(
    import_zod.z.object({
      name: import_zod.z.string().trim().max(40),
      hex: import_zod.z.string().trim().max(16).optional().default("#6B7280")
    })
  ).max(20).optional()
});
function isDisallowedImageHost(hostname) {
  const h = hostname.toLowerCase();
  if (h === "localhost" || h === "0.0.0.0" || h === "::1" || h === "[::1]" || h === "metadata.google.internal" || h.endsWith(".local") || h.endsWith(".internal")) {
    return true;
  }
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) {
    return true;
  }
  const match172 = h.match(/^172\.(\d+)\./);
  if (match172) {
    const oct = Number(match172[1]);
    if (oct >= 16 && oct <= 31) return true;
  }
  if (h.startsWith("[")) {
    return true;
  }
  return false;
}
function toFastVisionUrl(rawUrl, maxWidth = 768) {
  if (!rawUrl.startsWith("https://res.cloudinary.com/")) {
    return rawUrl;
  }
  const marker = "/image/upload/";
  const idx = rawUrl.indexOf(marker);
  if (idx === -1) return rawUrl;
  const after = rawUrl.slice(idx + marker.length);
  if (/^(?:v\d+\/|silvwears\/)/.test(after)) {
    return `${rawUrl.slice(0, idx + marker.length)}w_${maxWidth},c_limit,q_auto:good,f_jpg/${after}`;
  }
  return rawUrl;
}
async function resolveImageForGemini(input, visionWidth = 768) {
  let mimeType = input.mime || "image/jpeg";
  if (input.image && input.image.trim().length > 20) {
    const raw = input.image.trim();
    const dataUrlMatch = raw.match(
      /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/
    );
    const imageBase64 = dataUrlMatch ? dataUrlMatch[2].replace(/\s+/g, "") : raw.replace(/\s+/g, "");
    if (dataUrlMatch) {
      mimeType = dataUrlMatch[1];
    }
    return {
      imageBase64,
      mimeType,
      sourceUrl: input.imageUrl?.trim() || ""
    };
  }
  const url = input.imageUrl?.trim() || "";
  if (!url) return null;
  const localAssetMatch = url.match(
    /^\/src\/assets\/images\/([a-zA-Z0-9_\-.]+)$/
  );
  if (localAssetMatch) {
    const fileName = localAssetMatch[1];
    const candidates2 = [
      import_path3.default.resolve(process.cwd(), "src/assets/images", fileName),
      import_path3.default.resolve(process.cwd(), "dist/src/assets/images", fileName)
    ];
    const found = candidates2.find((p) => import_fs3.default.existsSync(p));
    if (!found) {
      throw new Error("Could not locate product image on server.");
    }
    const buf2 = import_fs3.default.readFileSync(found);
    mimeType = fileName.endsWith(".png") ? "image/png" : fileName.endsWith(".webp") ? "image/webp" : "image/jpeg";
    return {
      imageBase64: buf2.toString("base64"),
      mimeType,
      sourceUrl: url
    };
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error("Invalid product image URL.");
  }
  if (parsedUrl.protocol !== "https:" || isDisallowedImageHost(parsedUrl.hostname)) {
    throw new Error("Product image URL must be a public https:// image.");
  }
  const originalTarget = parsedUrl.toString();
  const fastTarget = toFastVisionUrl(originalTarget, visionWidth);
  const candidates = fastTarget !== originalTarget ? [fastTarget, originalTarget] : [originalTarget];
  let imgRes = null;
  for (const target of candidates) {
    try {
      const attempt = await fetch(target, {
        signal: AbortSignal.timeout(7e3),
        headers: {
          Accept: "image/jpeg,image/png,image/webp,image/*;q=0.8",
          "User-Agent": "silvwears-store/1.0"
        }
      });
      if (attempt.ok) {
        imgRes = attempt;
        break;
      }
    } catch {
    }
  }
  if (!imgRes || !imgRes.ok) {
    throw new Error("Could not load stored product photo for analysis.");
  }
  const ct = (imgRes.headers.get("content-type") || "").toLowerCase();
  if (!ct.startsWith("image/")) {
    throw new Error("Product image URL did not return an image.");
  }
  if (ct.includes("png")) mimeType = "image/png";
  else if (ct.includes("webp")) mimeType = "image/webp";
  else mimeType = "image/jpeg";
  const buf = Buffer.from(await imgRes.arrayBuffer());
  if (buf.length > 5 * 1024 * 1024) {
    throw new Error("Image is too large for AI analysis.");
  }
  return {
    imageBase64: buf.toString("base64"),
    mimeType,
    sourceUrl: url
  };
}
function sendGeminiError(res, err, fallback) {
  let msg = err instanceof Error ? err.message : "";
  if (msg.trim().startsWith("{")) {
    try {
      const parsedErr = JSON.parse(msg);
      if (parsedErr.error?.message) {
        msg = `${parsedErr.error.status || ""} ${parsedErr.error.message}`.trim();
      }
    } catch {
    }
  }
  if (msg.includes("GEMINI_API_KEY")) {
    res.status(500).json({
      error: "Gemini API key is not configured yet. Add it in Admin \u2192 API Keys."
    });
    return;
  }
  if (msg.includes("RESOURCE_EXHAUSTED") || msg.includes("429")) {
    res.status(429).json({
      error: "AI quota limit reached. Please try again in a moment."
    });
    return;
  }
  if (msg.includes("UNAVAILABLE") || msg.includes("high demand") || msg.includes("503")) {
    res.status(503).json({
      error: "AI service is temporarily busy. Please try again in a few seconds."
    });
    return;
  }
  if (msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED")) {
    res.status(502).json({
      error: "Gemini API key was rejected. Check your Gemini key in Admin \u2192 API Keys."
    });
    return;
  }
  res.status(502).json({
    error: msg || fallback
  });
}
function mapDetectedColorsToUrls(detected, resolvedImages) {
  return detected.map((c) => {
    const linkedUrl = c.imageIndex !== null && resolvedImages[c.imageIndex]?.sourceUrl ? resolvedImages[c.imageIndex].sourceUrl : void 0;
    return {
      name: c.name,
      hex: normalizeHexColor(c.hex),
      ...linkedUrl ? { imageUrl: linkedUrl } : {},
      source: "uploaded"
    };
  });
}
function mergeColorCandidates(existingApproved, uploadedDetected, webFound) {
  const byKey = /* @__PURE__ */ new Map();
  for (const c of existingApproved) {
    const key = c.name.trim().toLowerCase();
    if (!key) continue;
    byKey.set(key, {
      name: c.name.trim(),
      hex: normalizeHexColor(c.hex),
      ...c.imageUrl?.trim() ? { imageUrl: c.imageUrl.trim() } : {},
      source: "uploaded"
    });
  }
  for (const c of uploadedDetected) {
    const key = c.name.trim().toLowerCase();
    if (!key) continue;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, c);
    } else if (!prev.imageUrl && c.imageUrl) {
      byKey.set(key, { ...prev, imageUrl: c.imageUrl });
    }
  }
  for (const w of webFound) {
    const key = w.name.trim().toLowerCase();
    if (!key) continue;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, {
        name: w.name,
        hex: normalizeHexColor(w.hex),
        imageUrl: w.imageUrl,
        source: "web",
        ...w.sourcePageUrl ? { sourcePageUrl: w.sourcePageUrl } : {},
        ...w.watermarkStatus ? { watermarkStatus: w.watermarkStatus } : {}
      });
    } else if (!prev.imageUrl && w.imageUrl) {
      byKey.set(key, {
        ...prev,
        imageUrl: w.imageUrl,
        source: "web",
        ...w.sourcePageUrl ? { sourcePageUrl: w.sourcePageUrl } : {},
        ...w.watermarkStatus ? { watermarkStatus: w.watermarkStatus } : {}
      });
    }
  }
  return Array.from(byKey.values()).slice(0, 20);
}
function isFatalAiError(err) {
  const msg = err instanceof Error ? err.message : String(err || "");
  return msg.includes("GEMINI_API_KEY") || msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("429");
}
adminRouter.post(
  "/synthesize",
  synthesizeRateLimit,
  async (req, res) => {
    const parsed = synthesizeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid synthesis request."
      });
      return;
    }
    const input = parsed.data;
    const rawInputs = Array.isArray(input.images) && input.images.length > 0 ? input.images : input.image || input.imageUrl ? [{ image: input.image, imageUrl: input.imageUrl, mime: input.mime }] : [];
    if (rawInputs.length === 0) {
      res.status(400).json({
        error: "Upload a product image first, then tap AI Synthesize."
      });
      return;
    }
    try {
      const resolved = (await Promise.all(rawInputs.slice(0, 8).map(resolveImageForGemini))).filter((x) => x !== null);
      if (resolved.length === 0) {
        res.status(400).json({
          error: "Upload a product image first, then tap AI Synthesize."
        });
        return;
      }
      const settings = await getPublicSettings();
      const result = await synthesizeProductFromImage({
        images: resolved.map(({ imageBase64, mimeType }) => ({
          imageBase64,
          mimeType
        })),
        brands: input.brands ?? settings.knownBrands ?? [],
        categories: input.categories && input.categories.length > 0 ? input.categories : settings.categories,
        tone: input.tone || settings.aiTone || DEFAULT_AI_TONE,
        currency: input.currency || settings.currency || "NGN"
      });
      const mappedColors = mapDetectedColorsToUrls(result.colors, resolved);
      await recordActivity(
        req.adminEmail,
        "product.ai_synthesized",
        `AI synthesized listing details for "${result.name || "product"}" (${result.category}, ${mappedColors.length} color(s))`
      );
      res.json({
        ...result,
        colors: mappedColors
      });
    } catch (err) {
      sendGeminiError(res, err, "Could not analyze the product image. Try again.");
    }
  }
);
var bulkGroupSchema = import_zod.z.object({
  images: import_zod.z.array(imageSourceSchema).min(1, "Upload at least 1 image.").max(50, "Bulk scan supports up to 50 images per batch.")
});
adminRouter.post(
  "/bulk-group",
  synthesizeRateLimit,
  async (req, res) => {
    const parsed = bulkGroupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid bulk image batch."
      });
      return;
    }
    try {
      const inputs = parsed.data.images;
      const settled = new Array(inputs.length).fill(null);
      for (let i = 0; i < inputs.length; i += 10) {
        const slice = inputs.slice(i, i + 10);
        const batchOutcomes = await Promise.allSettled(
          slice.map((item) => resolveImageForGemini(item, 384))
        );
        batchOutcomes.forEach((outcome, offset) => {
          settled[i + offset] = outcome.status === "fulfilled" ? outcome.value : null;
        });
      }
      const resolvedWithOrigIdx = [];
      const failedIndices = [];
      settled.forEach((part, idx) => {
        if (part) {
          resolvedWithOrigIdx.push({ origIdx: idx, part });
        } else {
          failedIndices.push(idx);
        }
      });
      if (resolvedWithOrigIdx.length === 0) {
        res.status(400).json({
          error: "Could not read any of the uploaded product photos."
        });
        return;
      }
      const rawGroups = await groupBulkProductImages(
        resolvedWithOrigIdx.map(({ part }) => ({
          imageBase64: part.imageBase64,
          mimeType: part.mimeType
        }))
      );
      const groups = rawGroups.map((g) => ({
        imageIndices: g.imageIndices.map((compactIdx) => resolvedWithOrigIdx[compactIdx]?.origIdx).filter((idx) => typeof idx === "number"),
        hintTitle: g.hintTitle
      })).filter((g) => g.imageIndices.length > 0);
      for (const fIdx of failedIndices) {
        groups.push({ imageIndices: [fIdx], hintTitle: "Product" });
      }
      res.json({ groups });
    } catch (err) {
      sendGeminiError(res, err, "Could not group bulk product photos. Try again.");
    }
  }
);
var bulkSynthesizeSchema = import_zod.z.object({
  groups: import_zod.z.array(
    import_zod.z.object({
      images: import_zod.z.array(imageSourceSchema).min(1).max(8),
      hintTitle: import_zod.z.string().trim().max(100).optional()
    })
  ).min(1).max(5),
  brands: import_zod.z.array(import_zod.z.string().trim().max(80)).max(100).optional(),
  categories: import_zod.z.array(import_zod.z.string().trim().max(60)).max(60).optional(),
  tone: import_zod.z.string().trim().max(400).optional(),
  currency: import_zod.z.string().trim().max(12).optional()
});
adminRouter.post(
  "/bulk-synthesize",
  synthesizeRateLimit,
  async (req, res) => {
    const parsed = bulkSynthesizeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid bulk synthesis request."
      });
      return;
    }
    try {
      const settings = await getPublicSettings();
      const brands = parsed.data.brands ?? settings.knownBrands ?? [];
      const categories = parsed.data.categories && parsed.data.categories.length > 0 ? parsed.data.categories : settings.categories;
      const tone = parsed.data.tone || settings.aiTone || DEFAULT_AI_TONE;
      const currency = parsed.data.currency || settings.currency || "NGN";
      const items = await Promise.all(
        parsed.data.groups.map(async (group, index) => {
          try {
            const resolved = (await Promise.all(
              group.images.slice(0, 8).map((img) => resolveImageForGemini(img, 768))
            )).filter(
              (x) => x !== null
            );
            if (resolved.length === 0) {
              return { index, error: "Could not read group images." };
            }
            const result = await synthesizeProductFromImage({
              images: resolved.map(({ imageBase64, mimeType }) => ({
                imageBase64,
                mimeType
              })),
              brands,
              categories,
              tone,
              currency,
              fastMode: true
            });
            const mappedColors = mapDetectedColorsToUrls(result.colors, resolved);
            return {
              index,
              result: {
                ...result,
                colors: mappedColors
              }
            };
          } catch (err) {
            if (isFatalAiError(err)) throw err;
            return {
              index,
              error: err instanceof Error ? err.message : "Could not analyze product."
            };
          }
        })
      );
      res.json({ items });
    } catch (err) {
      sendGeminiError(
        res,
        err,
        "Could not analyze bulk product details. Try again."
      );
    }
  }
);
adminRouter.post(
  "/analyze-colors",
  synthesizeRateLimit,
  async (req, res) => {
    const parsed = analyzeColorsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Upload at least one image first."
      });
      return;
    }
    try {
      const resolved = (await Promise.all(parsed.data.images.slice(0, 8).map(resolveImageForGemini))).filter((x) => x !== null);
      if (resolved.length === 0) {
        res.status(400).json({ error: "No readable images were found." });
        return;
      }
      const uploadedPromise = parsed.data.webOnly ? Promise.resolve([]) : analyzeProductColorsFromImages(
        resolved.map(({ imageBase64, mimeType }) => ({ imageBase64, mimeType })),
        { name: parsed.data.name, cat: parsed.data.cat }
      ).then((det) => mapDetectedColorsToUrls(det, resolved));
      const webPromise = parsed.data.includeWebSearch || parsed.data.webOnly ? findWebColorImagesForProduct({
        name: parsed.data.name,
        brand: parsed.data.brand,
        cat: parsed.data.cat,
        coverImage: {
          imageBase64: resolved[0].imageBase64,
          mimeType: resolved[0].mimeType
        },
        coverImageUrl: resolved[0].sourceUrl,
        existingColors: parsed.data.existingColors || []
      }) : Promise.resolve([]);
      const [uploadedColors, webColors] = await Promise.all([
        uploadedPromise,
        webPromise.catch((err) => {
          if (parsed.data.webOnly || isFatalAiError(err)) throw err;
          return [];
        })
      ]);
      const colors = parsed.data.webOnly ? mergeColorCandidates([], [], webColors) : mergeColorCandidates([], uploadedColors, webColors);
      res.json({ colors });
    } catch (err) {
      sendGeminiError(res, err, "Could not detect product colors right now.");
    }
  }
);
var scanStoreColorsSchema = import_zod.z.object({
  productIds: import_zod.z.array(import_zod.z.string().trim().min(1).max(64)).min(1).max(2),
  includeWebSearch: import_zod.z.boolean().optional().default(true)
});
adminRouter.post(
  "/colors/scan",
  synthesizeRateLimit,
  async (req, res) => {
    const parsed = scanStoreColorsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Select up to 2 products per scan batch."
      });
      return;
    }
    try {
      const results = [];
      for (const productId of parsed.data.productIds) {
        const docRef = adminDb.collection("products").doc(productId);
        const snap = await docRef.get();
        if (!snap.exists) {
          results.push({ productId, pendingColors: [], error: "Product not found." });
          continue;
        }
        const prod = { ...snap.data(), id: snap.id };
        const imgUrls = (prod.images || []).map(getImageUrl).filter(Boolean).slice(0, 8);
        if (imgUrls.length === 0) {
          results.push({ productId, pendingColors: [], error: "No uploaded photos." });
          continue;
        }
        const settledImages = await Promise.allSettled(
          imgUrls.map((url) => resolveImageForGemini({ imageUrl: url }))
        );
        const resolved = [];
        let loadErr = null;
        for (const outcome of settledImages) {
          if (outcome.status === "fulfilled" && outcome.value) {
            resolved.push(outcome.value);
          } else if (outcome.status === "rejected") {
            loadErr = outcome.reason instanceof Error ? outcome.reason.message : "Could not load image";
          }
        }
        if (resolved.length === 0) {
          results.push({
            productId,
            pendingColors: [],
            error: loadErr || "Could not load product photos."
          });
          continue;
        }
        const visionPromise = analyzeProductColorsFromImages(
          resolved.map(({ imageBase64, mimeType }) => ({ imageBase64, mimeType })),
          { name: prod.name, cat: prod.cat }
        ).then((det) => mapDetectedColorsToUrls(det, resolved));
        const webPromise = parsed.data.includeWebSearch ? findWebColorImagesForProduct({
          name: prod.name,
          brand: prod.brand,
          cat: prod.cat,
          coverImage: {
            imageBase64: resolved[0].imageBase64,
            mimeType: resolved[0].mimeType
          },
          coverImageUrl: resolved[0].sourceUrl,
          existingColors: Array.isArray(prod.colors) ? prod.colors : []
        }).catch((err) => {
          if (isFatalAiError(err)) throw err;
          return [];
        }) : Promise.resolve([]);
        const [uploadedColors, webColors] = await Promise.all([
          visionPromise,
          webPromise
        ]);
        const pendingColors = sanitizeProductColors(
          mergeColorCandidates(
            Array.isArray(prod.colors) ? prod.colors : [],
            uploadedColors,
            webColors
          ),
          { preserveSource: true }
        );
        await docRef.update({
          pendingColors,
          updatedAt: Date.now()
        });
        results.push({ productId, pendingColors });
      }
      res.json({ results });
    } catch (err) {
      sendGeminiError(res, err, "Could not scan store colors right now.");
    }
  }
);
var fetchImageDataSchema = import_zod.z.object({
  url: httpUrlSchema
});
adminRouter.post("/fetch-image-data", async (req, res) => {
  const parsed = fetchImageDataSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid image URL." });
    return;
  }
  let parsedUrl;
  try {
    parsedUrl = new URL(parsed.data.url);
  } catch {
    res.status(400).json({ error: "Invalid image URL." });
    return;
  }
  if (parsedUrl.protocol !== "https:" || isDisallowedImageHost(parsedUrl.hostname)) {
    res.status(400).json({ error: "Only public https:// image URLs are allowed." });
    return;
  }
  try {
    const imgRes = await fetch(parsedUrl.toString(), {
      redirect: "follow",
      signal: AbortSignal.timeout(6e3),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; SilvWearsCatalogBot/1.0)",
        Accept: "image/jpeg,image/png,image/webp,image/*;q=0.8"
      }
    });
    if (!imgRes.ok) {
      res.status(400).json({ error: "Could not download remote image." });
      return;
    }
    const finalParsed = new URL(imgRes.url || parsedUrl.toString());
    if (finalParsed.protocol !== "https:" || isDisallowedImageHost(finalParsed.hostname)) {
      res.status(400).json({ error: "Blocked redirect image host." });
      return;
    }
    const ct = (imgRes.headers.get("content-type") || "").toLowerCase();
    const mimeType = ct.includes("png") ? "image/png" : ct.includes("webp") ? "image/webp" : ct.includes("jpeg") || ct.includes("jpg") ? "image/jpeg" : null;
    if (!mimeType) {
      res.status(400).json({ error: "URL did not return a JPEG, PNG, or WebP image." });
      return;
    }
    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (buf.length > 4 * 1024 * 1024) {
      res.status(400).json({ error: "Remote image exceeds 4 MB." });
      return;
    }
    res.json({
      dataUrl: `data:${mimeType};base64,${buf.toString("base64")}`,
      mimeType
    });
  } catch {
    res.status(502).json({ error: "Could not fetch remote image." });
  }
});
var removeWatermarkSchema = import_zod.z.object({
  image: import_zod.z.string().max(65e5).optional(),
  imageUrl: import_zod.z.string().trim().max(1500).optional(),
  mime: import_zod.z.enum(["image/jpeg", "image/png", "image/webp"]).optional().default("image/jpeg")
});
adminRouter.post(
  "/remove-watermark",
  synthesizeRateLimit,
  async (req, res) => {
    const parsed = removeWatermarkSchema.safeParse(req.body);
    if (!parsed.success || !parsed.data.image && !parsed.data.imageUrl) {
      res.status(400).json({ error: "Provide a photo URL or image data to clean." });
      return;
    }
    try {
      const resolved = await resolveImageForGemini(parsed.data);
      if (!resolved) {
        res.status(400).json({ error: "Could not read image for watermark cleanup." });
        return;
      }
      const cleaned = await removeWatermarkWithAi({
        imageBase64: resolved.imageBase64,
        mimeType: resolved.mimeType
      });
      res.json({
        dataUrl: `data:${cleaned.mimeType};base64,${cleaned.imageBase64}`,
        mimeType: cleaned.mimeType
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("paid GEMINI_API_KEY")) {
        res.status(402).json({ error: msg });
        return;
      }
      sendGeminiError(res, err, "Could not clean watermark from this image right now.");
    }
  }
);
var approveColorsSchema = import_zod.z.object({
  items: import_zod.z.array(
    import_zod.z.object({
      productId: import_zod.z.string().trim().min(1).max(64),
      colors: import_zod.z.array(productColorSchema).max(20),
      images: import_zod.z.array(productImageSchema).max(8).optional()
    })
  ).min(1).max(100)
});
adminRouter.post("/colors/approve", async (req, res) => {
  const parsed = approveColorsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "Invalid color approval payload."
    });
    return;
  }
  try {
    const now = Date.now();
    const batch = adminDb.batch();
    let updatedCount = 0;
    for (const item of parsed.data.items) {
      const ref = adminDb.collection("products").doc(item.productId);
      const snap = await ref.get();
      if (!snap.exists) continue;
      const cleanColors = sanitizeProductColors(item.colors);
      const patch = {
        colors: cleanColors.length > 0 ? cleanColors : import_firestore2.FieldValue.delete(),
        pendingColors: import_firestore2.FieldValue.delete(),
        updatedAt: now
      };
      if (Array.isArray(item.images)) {
        patch.images = item.images;
      }
      batch.update(ref, patch);
      updatedCount++;
    }
    if (updatedCount > 0) {
      await batch.commit();
      await recordActivity(
        req.adminEmail,
        "product.colors_approved",
        `Reviewed and saved color options for ${updatedCount} product(s)`
      );
    }
    res.json({ ok: true, updatedCount });
  } catch (err) {
    handleServerError(res, err, "Could not save approved colors.");
  }
});
var dismissColorsSchema = import_zod.z.object({
  productIds: import_zod.z.array(import_zod.z.string().trim().min(1).max(64)).min(1).max(100)
});
adminRouter.post("/colors/dismiss", async (req, res) => {
  const parsed = dismissColorsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid product IDs." });
    return;
  }
  try {
    const now = Date.now();
    const batch = adminDb.batch();
    for (const pid of parsed.data.productIds) {
      batch.update(adminDb.collection("products").doc(pid), {
        pendingColors: import_firestore2.FieldValue.delete(),
        updatedAt: now
      });
    }
    await batch.commit();
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Could not dismiss color suggestions.");
  }
});
function toCsv(rows) {
  return rows.map(
    (row) => row.map((cell) => {
      const str = String(cell ?? "");
      const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    }).join(",")
  ).join("\n");
}
adminRouter.get("/export/:type", async (req, res) => {
  const type = String(req.params.type || "").toLowerCase();
  const dateTag = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  try {
    const [settings, products, orders, expenses, logs, promotions] = await Promise.all([
      getPublicSettings(),
      listProducts(),
      listOrders(5e3),
      listExpenses(2e3),
      listActivityLogs(1e3),
      listPromotions()
    ]);
    if (type === "orders") {
      const rows = [
        [
          "Order No",
          "Date",
          "Customer",
          "Email",
          "Phone",
          "Items",
          "Subtotal",
          "Discount",
          "Promotion",
          "Total",
          "Currency",
          "Payment Method",
          "Verified Paid",
          "Korapay Ref",
          "Status",
          "Refunded",
          "Note"
        ],
        ...orders.map((o) => [
          o.orderNo,
          new Date(o.createdAt).toISOString().slice(0, 10),
          o.customerName,
          o.customerEmail,
          o.customerPhone,
          o.items.map((i) => {
            const opts = [
              i.size ? `Size: ${i.size}` : "",
              i.color ? `Color: ${i.color}` : ""
            ].filter(Boolean);
            return `${i.qty} x ${i.name}${opts.length ? ` (${opts.join(", ")})` : ""}`;
          }).join("; "),
          ((o.subtotalCents ?? o.totalCents) / 100).toFixed(2),
          ((o.discountCents ?? 0) / 100).toFixed(2),
          o.promotionTitle || "",
          (o.totalCents / 100).toFixed(2),
          o.currency,
          o.paymentMethod,
          o.paymentVerified ? "Yes" : "No",
          o.korapayReference || "",
          o.status,
          ((o.refunds || []).reduce((s, r) => s + r.amountCents, 0) / 100).toFixed(2),
          o.note
        ])
      ];
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="orders-${dateTag}.csv"`);
      res.send(toCsv(rows));
      return;
    }
    if (type === "customers") {
      const map = /* @__PURE__ */ new Map();
      orders.filter((o) => o.status !== "Cancelled").forEach((o) => {
        const key = o.customerEmail || o.customerPhone || o.customerName;
        const prev = map.get(key) || {
          name: o.customerName,
          email: o.customerEmail,
          phone: o.customerPhone,
          count: 0,
          spentCents: 0,
          last: 0
        };
        prev.count += 1;
        prev.spentCents += o.totalCents;
        prev.last = Math.max(prev.last, o.createdAt);
        map.set(key, prev);
      });
      const rows = [
        ["Name", "Email", "Phone", "Orders", "Total Spent", "Last Order"],
        ...Array.from(map.values()).map((c) => [
          c.name,
          c.email,
          c.phone,
          c.count,
          (c.spentCents / 100).toFixed(2),
          new Date(c.last).toISOString().slice(0, 10)
        ])
      ];
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="customers-${dateTag}.csv"`);
      res.send(toCsv(rows));
      return;
    }
    if (type === "expenses") {
      const rows = [
        ["Date", "Category", "Amount", "Note", "Recorded By"],
        ...expenses.map((x) => [
          new Date(x.ts).toISOString().slice(0, 10),
          x.cat,
          (x.amountCents / 100).toFixed(2),
          x.note,
          x.createdBy
        ])
      ];
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="expenses-${dateTag}.csv"`);
      res.send(toCsv(rows));
      return;
    }
    if (type === "products") {
      const rows = [
        ["ID", "Name", "Category", "Sizes", "Colors", "Price", "Cost", "Stock", "Sold Out", "Photos"],
        ...products.map((p) => [
          p.id,
          p.name,
          p.cat,
          Array.isArray(p.sizes) && p.sizes.length > 0 ? p.sizes.join(" ") : "None",
          Array.isArray(p.colors) && p.colors.length > 0 ? p.colors.map((c) => c.name).join(", ") : "None",
          (p.priceCents / 100).toFixed(2),
          p.costCents != null ? (p.costCents / 100).toFixed(2) : "",
          p.stockQty != null ? p.stockQty : "",
          p.outOfStock ? "Yes" : "No",
          (p.images || []).length
        ])
      ];
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="products-${dateTag}.csv"`);
      res.send(toCsv(rows));
      return;
    }
    if (type === "backup") {
      const itemRequests = await listItemRequests(1e3);
      const backup = {
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
        exportedBy: req.adminEmail,
        settings,
        promotions,
        products,
        orders,
        expenses,
        itemRequests,
        activityLogs: logs
      };
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="silv-wears-backup-${dateTag}.json"`);
      res.send(JSON.stringify(backup, null, 2));
      return;
    }
    res.status(400).json({ error: "Unknown export type." });
  } catch (err) {
    handleServerError(res, err, "Could not generate export.");
  }
});
var itemRequestStatusSchema = import_zod.z.object({
  status: import_zod.z.enum(["new", "reviewed", "resolved"])
});
adminRouter.patch("/item-requests/:id", async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(id)) {
    res.status(400).json({ error: "Invalid request ID." });
    return;
  }
  const parsed = itemRequestStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid status." });
    return;
  }
  try {
    const ref = adminDb.collection("item_requests").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Item request not found." });
      return;
    }
    const now = Date.now();
    await ref.update({ status: parsed.data.status, updatedAt: now });
    await recordActivity(
      req.adminEmail,
      "item_request.status",
      `Marked item request ${id} as ${parsed.data.status}`
    );
    res.json({ ok: true, status: parsed.data.status, updatedAt: now });
  } catch (err) {
    handleServerError(res, err, "Could not update item request.");
  }
});
adminRouter.delete("/item-requests/:id", async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(id)) {
    res.status(400).json({ error: "Invalid request ID." });
    return;
  }
  try {
    const ref = adminDb.collection("item_requests").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Item request not found." });
      return;
    }
    await ref.delete();
    await recordActivity(
      req.adminEmail,
      "item_request.deleted",
      `Deleted item request ${id}`
    );
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Could not delete item request.");
  }
});

// server/routes/mailAdminRoutes.ts
var import_crypto9 = __toESM(require("crypto"), 1);
var import_express2 = require("express");
var import_zod2 = require("zod");

// server/mail/mimeMagic.ts
var MIME_TO_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
  "image/tiff": "tiff",
  "image/avif": "avif",
  "image/heic": "heic",
  "application/pdf": "pdf",
  "application/zip": "zip",
  "application/x-zip-compressed": "zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/msword": "doc",
  "application/vnd.ms-excel": "xls",
  "application/json": "json",
  "text/plain": "txt",
  "text/csv": "csv",
  "text/html": "html",
  "text/calendar": "ics",
  "audio/mpeg": "mp3",
  "video/mp4": "mp4",
  "application/gzip": "gz"
};
function matchesPrefix(buf, bytes, offset = 0) {
  if (buf.length < offset + bytes.length) return false;
  for (let i = 0; i < bytes.length; i++) {
    if (buf[offset + i] !== bytes[i]) return false;
  }
  return true;
}
function matchesAscii(buf, str, offset = 0) {
  if (buf.length < offset + str.length) return false;
  return buf.subarray(offset, offset + str.length).toString("ascii") === str;
}
function detectMagicFileType(buffer, declaredMime, filename) {
  if (matchesPrefix(buffer, [137, 80, 78, 71, 13, 10, 26, 10])) {
    return { mimeType: "image/png", extension: "png", isImage: true };
  }
  if (matchesPrefix(buffer, [255, 216, 255])) {
    return { mimeType: "image/jpeg", extension: "jpg", isImage: true };
  }
  if (matchesAscii(buffer, "GIF87a") || matchesAscii(buffer, "GIF89a")) {
    return { mimeType: "image/gif", extension: "gif", isImage: true };
  }
  if (matchesAscii(buffer, "RIFF", 0) && matchesAscii(buffer, "WEBP", 8)) {
    return { mimeType: "image/webp", extension: "webp", isImage: true };
  }
  if (matchesAscii(buffer, "BM", 0)) {
    return { mimeType: "image/bmp", extension: "bmp", isImage: true };
  }
  if (matchesAscii(buffer, "%PDF-", 0)) {
    return { mimeType: "application/pdf", extension: "pdf", isImage: false };
  }
  if (matchesPrefix(buffer, [31, 139])) {
    return { mimeType: "application/gzip", extension: "gz", isImage: false };
  }
  if (matchesPrefix(buffer, [80, 75, 3, 4])) {
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096)).toString("latin1");
    const lowerName = (filename || "").toLowerCase();
    if (sample.includes("word/") || lowerName.endsWith(".docx")) {
      return {
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        extension: "docx",
        isImage: false
      };
    }
    if (sample.includes("xl/") || lowerName.endsWith(".xlsx")) {
      return {
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        extension: "xlsx",
        isImage: false
      };
    }
    if (sample.includes("ppt/") || lowerName.endsWith(".pptx")) {
      return {
        mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        extension: "pptx",
        isImage: false
      };
    }
    return { mimeType: "application/zip", extension: "zip", isImage: false };
  }
  if (matchesAscii(buffer, "ftyp", 4)) {
    const brand = buffer.subarray(8, 12).toString("ascii").toLowerCase();
    if (["heic", "heix", "hevc", "mif1"].includes(brand)) {
      return { mimeType: "image/heic", extension: "heic", isImage: true };
    }
    if (brand === "avif") {
      return { mimeType: "image/avif", extension: "avif", isImage: true };
    }
    return { mimeType: "video/mp4", extension: "mp4", isImage: false };
  }
  if (matchesAscii(buffer, "ID3", 0) || matchesPrefix(buffer, [255, 251])) {
    return { mimeType: "audio/mpeg", extension: "mp3", isImage: false };
  }
  const headText = buffer.subarray(0, Math.min(buffer.length, 512)).toString("utf8").trimStart();
  if (headText.startsWith("BEGIN:VCALENDAR")) {
    return { mimeType: "text/calendar", extension: "ics", isImage: false };
  }
  if (/^<\?xml/i.test(headText) && /<svg\b/i.test(headText)) {
    return { mimeType: "image/svg+xml", extension: "svg", isImage: true };
  }
  if (/^<svg\b/i.test(headText)) {
    return { mimeType: "image/svg+xml", extension: "svg", isImage: true };
  }
  const cleanDeclared = (declaredMime || "").split(";")[0]?.trim().toLowerCase() || "";
  if (cleanDeclared && cleanDeclared !== "application/octet-stream") {
    const ext = MIME_TO_EXT[cleanDeclared] || extensionFromFilename(filename) || "bin";
    return {
      mimeType: cleanDeclared,
      extension: ext,
      isImage: cleanDeclared.startsWith("image/")
    };
  }
  const fnExt = extensionFromFilename(filename);
  if (fnExt) {
    const matchedMime = Object.entries(MIME_TO_EXT).find(([, e]) => e === fnExt)?.[0] || "application/octet-stream";
    return {
      mimeType: matchedMime,
      extension: fnExt,
      isImage: matchedMime.startsWith("image/")
    };
  }
  if (buffer.length > 0 && isLikelyPrintableText(buffer.subarray(0, 512))) {
    return { mimeType: "text/plain", extension: "txt", isImage: false };
  }
  return { mimeType: "application/octet-stream", extension: "bin", isImage: false };
}
function isLikelyPrintableText(slice) {
  for (let i = 0; i < slice.length; i++) {
    const b = slice[i];
    if (b === 0) return false;
    if (b < 9) return false;
    if (b > 13 && b < 32) return false;
  }
  return true;
}
function extensionFromFilename(filename) {
  if (!filename) return "";
  const clean = filename.trim().split("/").pop()?.split("\\").pop() || "";
  const dot = clean.lastIndexOf(".");
  if (dot <= 0 || dot === clean.length - 1) return "";
  return clean.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
}
function resolveSafeAttachmentFilename(rawFilename, detected, fallbackIndex = 1) {
  const sanitized = String(rawFilename || "").replace(/[\r\n/\\<>:"|?*]+/g, "_").trim().slice(0, 120);
  const ext = detected.extension || "bin";
  if (!sanitized || /^attachment(\.bin)?$/i.test(sanitized)) {
    const label = detected.isImage ? `image-${fallbackIndex}` : ext === "pdf" ? `document-${fallbackIndex}` : `file-${fallbackIndex}`;
    return `${label}.${ext}`;
  }
  const currentExt = extensionFromFilename(sanitized);
  if (!currentExt || currentExt === "bin" && ext !== "bin") {
    const base = sanitized.replace(/\.bin$/i, "");
    return `${base}.${ext}`;
  }
  return sanitized;
}

// server/mail/inboundHydrator.ts
var import_crypto8 = __toESM(require("crypto"), 1);
var import_firestore3 = require("firebase-admin/firestore");
async function resolveInboundAttachments(emailId, metaList) {
  if (!Array.isArray(metaList) || metaList.length === 0) return [];
  const detailed = await fetchResendReceivedAttachments(emailId).catch(() => []);
  const byId = new Map(detailed.map((d) => [d.id, d]));
  const out = [];
  for (let i = 0; i < metaList.length; i++) {
    const item = metaList[i];
    const info = byId.get(item.id);
    const rawFilename = info?.filename || item.filename || "";
    const declaredMime = info?.content_type || item.content_type || "application/octet-stream";
    const downloadUrl = info?.download_url;
    let sizeBytes = Number(info?.size || item.size || 0);
    let bufferForMagic = null;
    let inlineDataUrl;
    if (downloadUrl && downloadUrl.startsWith("https://")) {
      try {
        const res = await fetch(downloadUrl);
        if (res.ok) {
          const arr = new Uint8Array(await res.arrayBuffer());
          const buf = Buffer.from(arr);
          sizeBytes = buf.length;
          bufferForMagic = buf.subarray(0, 8192);
          if (buf.length > 0 && buf.length <= 220 * 1024) {
            const detectedSmall = detectMagicFileType(buf, declaredMime, rawFilename);
            inlineDataUrl = `data:${detectedSmall.mimeType};base64,${buf.toString("base64")}`;
          }
        }
      } catch {
      }
    }
    const detected = bufferForMagic ? detectMagicFileType(bufferForMagic, declaredMime, rawFilename) : detectMagicFileType(Buffer.alloc(0), declaredMime, rawFilename);
    const filename = resolveSafeAttachmentFilename(rawFilename, detected, i + 1);
    out.push({
      id: item.id || `att-${import_crypto8.default.randomBytes(4).toString("hex")}`,
      filename,
      contentType: detected.mimeType,
      sizeBytes: Math.max(0, sizeBytes),
      resendAttachmentId: item.id,
      ...downloadUrl ? { downloadUrl } : {},
      ...item.content_id || info?.content_id ? { contentId: item.content_id || info?.content_id } : {},
      ...inlineDataUrl ? { inlineDataUrl } : {},
      isImage: detected.isImage
    });
  }
  return out;
}
async function hydrateInboundMessageFromResend(msg) {
  if (msg.direction !== "inbound" || !msg.resendEmailId) {
    return {
      ok: false,
      status: 400,
      message: msg,
      errorMessage: "Only inbound Resend messages can be reloaded from Resend."
    };
  }
  const fetchResult = await fetchResendReceivedEmailDetailed(msg.resendEmailId);
  if (!fetchResult.email) {
    const errText = fetchResult.errorMessage || `Could not fetch inbound message body (HTTP ${fetchResult.status}).`;
    await adminDb.collection("mail_messages").doc(msg.id).update({ bodyFetchError: errText }).catch(() => {
    });
    return {
      ok: false,
      status: fetchResult.status,
      message: { ...msg, bodyFetchError: errText },
      errorMessage: errText
    };
  }
  const fullEmail = fetchResult.email;
  const textBody = extractEmailDisplayText(fullEmail.text, fullEmail.html);
  const htmlBody = fullEmail.html || void 0;
  const attachments = Array.isArray(msg.attachments) && msg.attachments.length > 0 ? msg.attachments : await resolveInboundAttachments(
    msg.resendEmailId,
    fullEmail.attachments || []
  );
  const snippet = makeEmailSnippet(fullEmail.text, fullEmail.html) || "(No preview)";
  const msgUpdate = {
    textBody,
    attachments,
    bodyFetchError: import_firestore3.FieldValue.delete()
  };
  if (htmlBody) {
    msgUpdate.htmlBody = htmlBody;
  }
  await adminDb.collection("mail_messages").doc(msg.id).update(msgUpdate);
  const nextMsg = {
    ...msg,
    textBody,
    ...htmlBody ? { htmlBody } : {},
    attachments
  };
  delete nextMsg.bodyFetchError;
  let updatedThread = null;
  if (msg.threadId) {
    const threadRef = adminDb.collection("mail_threads").doc(msg.threadId);
    const threadSnap = await threadRef.get();
    if (threadSnap.exists) {
      const thread = { ...threadSnap.data(), id: threadSnap.id };
      if (thread.snippet === "(No preview)" || msg.createdAt >= (thread.lastMessageAt || 0) - 1e3) {
        const now = Date.now();
        await threadRef.update({ snippet, updatedAt: now }).catch(() => {
        });
        updatedThread = { ...thread, snippet, updatedAt: now };
      } else {
        updatedThread = thread;
      }
    }
  }
  return {
    ok: true,
    status: 200,
    message: nextMsg,
    thread: updatedThread
  };
}

// server/routes/mailAdminRoutes.ts
var mailAdminRouter = (0, import_express2.Router)();
mailAdminRouter.use(requireTeamOrAdmin);
var attachmentUploadSchema = import_zod2.z.object({
  filename: import_zod2.z.string().trim().min(1).max(160),
  contentType: import_zod2.z.string().trim().max(120).optional().default("application/octet-stream"),
  base64: import_zod2.z.string().trim().min(1).max(65e5, "Attachment is too large (max ~4.5 MB encoded).")
});
function buildFromHeader(storeName, prefix) {
  const safePrefix = ALLOWED_FROM_PREFIXES.includes(
    (prefix || "").toLowerCase()
  ) ? (prefix || "support").toLowerCase() : "support";
  const address = buildMailAddress(safePrefix);
  const cleanBrand = (storeName || "Silv Wears").replace(/[<>"]/g, "").trim() || "Silv Wears";
  return {
    header: `${cleanBrand} <${address}>`,
    address
  };
}
function parseOutboundAttachments(rawList) {
  const resendAttachments = [];
  const metaList = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    const cleanB64 = item.base64.replace(/^data:[^;]+;base64,/, "").trim();
    const buf = Buffer.from(cleanB64, "base64");
    const detected = detectMagicFileType(buf, item.contentType, item.filename);
    const safeFilename = resolveSafeAttachmentFilename(item.filename, detected, i + 1);
    resendAttachments.push({
      filename: safeFilename,
      content: buf.toString("base64"),
      content_type: detected.mimeType
    });
    metaList.push({
      id: `att-${import_crypto9.default.randomBytes(4).toString("hex")}`,
      filename: safeFilename,
      contentType: detected.mimeType,
      sizeBytes: buf.length,
      ...buf.length <= 220 * 1024 ? {
        inlineDataUrl: `data:${detected.mimeType};base64,${buf.toString("base64")}`
      } : {},
      isImage: detected.isImage
    });
  }
  return { resendAttachments, metaList };
}
function sleep2(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
mailAdminRouter.get("/me", async (req, res) => {
  try {
    const [teamSnap, settings, vapidPublicKey] = await Promise.all([
      adminDb.collection("mail_team_members").get(),
      getPublicSettings().catch(() => null),
      getPublicVapidKeyAsync()
    ]);
    const teamMembers = teamSnap.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => a.email.localeCompare(b.email));
    res.json({
      authenticated: true,
      email: req.adminEmail,
      uid: req.adminUid,
      name: req.adminName || req.adminEmail,
      isOwner: Boolean(req.isOwner),
      role: req.userRole || "team",
      storeName: settings?.storeName || "Silv Wears",
      mailDomain: MAIL_DOMAIN,
      supportEmail: SUPPORT_EMAIL,
      fromPrefixes: [...ALLOWED_FROM_PREFIXES],
      vapidPublicKey,
      teamMembers
    });
  } catch (err) {
    handleServerError(res, err, "Could not load webmail session.");
  }
});
mailAdminRouter.get("/threads", async (req, res) => {
  try {
    const filter = String(req.query.filter || "all").trim().toLowerCase() || "all";
    const q = String(req.query.q || "").trim().toLowerCase();
    const myEmail = (req.adminEmail || "").toLowerCase();
    const now = Date.now();
    const [threadSnap, teamSnap, cannedSnap] = await Promise.all([
      adminDb.collection("mail_threads").orderBy("lastMessageAt", "desc").limit(300).get(),
      adminDb.collection("mail_team_members").get(),
      adminDb.collection("mail_canned_replies").orderBy("updatedAt", "desc").get()
    ]);
    let threads = threadSnap.docs.map((d) => {
      const t = { ...d.data(), id: d.id };
      return {
        ...t,
        stale: computeIsThreadStale(t, now)
      };
    });
    if (!req.isOwner) {
      threads = threads.filter(
        (t) => t.assignedToEmail && t.assignedToEmail.toLowerCase() === myEmail || !t.assignedToEmail && t.status === "open"
      );
    }
    const totalOpenCount = threads.filter((t) => t.status === "open").length;
    const unreadCount = threads.filter((t) => t.unread).length;
    const staleCount = threads.filter((t) => t.stale).length;
    if (filter === "open") {
      threads = threads.filter((t) => t.status === "open");
    } else if (filter === "closed") {
      threads = threads.filter((t) => t.status === "closed");
    } else if (filter === "assigned_to_me") {
      threads = threads.filter(
        (t) => (t.assignedToEmail || "").toLowerCase() === myEmail
      );
    } else if (filter === "starred") {
      threads = threads.filter((t) => t.starred);
    }
    if (q) {
      threads = threads.filter(
        (t) => `${t.subject} ${t.customerName || ""} ${t.customerEmail} ${t.snippet}`.toLowerCase().includes(q)
      );
    }
    const teamMembers = teamSnap.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => a.email.localeCompare(b.email));
    const cannedReplies = cannedSnap.docs.map((d) => ({
      ...d.data(),
      id: d.id
    }));
    res.json({
      threads,
      counts: {
        totalOpen: totalOpenCount,
        unread: unreadCount,
        stale: staleCount
      },
      teamMembers,
      cannedReplies
    });
  } catch (err) {
    handleServerError(res, err, "Could not load inbox threads.");
  }
});
mailAdminRouter.get("/threads/:id", async (req, res) => {
  const threadId = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(threadId)) {
    res.status(400).json({ error: "Invalid thread ID." });
    return;
  }
  try {
    const threadRef = adminDb.collection("mail_threads").doc(threadId);
    const threadSnap = await threadRef.get();
    if (!threadSnap.exists) {
      res.status(404).json({ error: "Thread not found." });
      return;
    }
    const thread = { ...threadSnap.data(), id: threadSnap.id };
    const myEmail = (req.adminEmail || "").toLowerCase();
    if (!req.isOwner && thread.assignedToEmail && thread.assignedToEmail.toLowerCase() !== myEmail) {
      res.status(403).json({ error: "This thread is assigned to another team member." });
      return;
    }
    const [msgsSnap, draftSnap] = await Promise.all([
      adminDb.collection("mail_messages").where("threadId", "==", threadId).get(),
      adminDb.collection("mail_drafts").doc(threadId).get()
    ]);
    let messages = msgsSnap.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => a.createdAt - b.createdAt);
    const emptyInbound = messages.filter((m) => m.direction === "inbound" && m.resendEmailId && !m.textBody && !m.htmlBody).slice(0, 3);
    if (emptyInbound.length > 0 && await isResendConfiguredAsync()) {
      const hydratedMap = /* @__PURE__ */ new Map();
      for (const m of emptyInbound) {
        const resHydrate = await hydrateInboundMessageFromResend(m).catch(() => null);
        if (resHydrate?.message) {
          hydratedMap.set(m.id, resHydrate.message);
          if (resHydrate.thread?.snippet) {
            thread.snippet = resHydrate.thread.snippet;
          }
        }
      }
      if (hydratedMap.size > 0) {
        messages = messages.map((m) => hydratedMap.get(m.id) || m);
      }
    }
    if (thread.unread) {
      await threadRef.update({ unread: false, updatedAt: Date.now() }).catch(() => {
      });
      thread.unread = false;
    }
    thread.stale = computeIsThreadStale(thread);
    const draft = draftSnap.exists ? { ...draftSnap.data(), id: draftSnap.id } : null;
    res.json({ thread, messages, draft });
  } catch (err) {
    handleServerError(res, err, "Could not load conversation.");
  }
});
mailAdminRouter.post("/messages/:id/sync", async (req, res) => {
  const msgId = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(msgId)) {
    res.status(400).json({ error: "Invalid message ID." });
    return;
  }
  try {
    const msgRef = adminDb.collection("mail_messages").doc(msgId);
    const msgSnap = await msgRef.get();
    if (!msgSnap.exists) {
      res.status(404).json({ error: "Message not found." });
      return;
    }
    const msg = { ...msgSnap.data(), id: msgSnap.id };
    if (msg.threadId) {
      const threadSnap = await adminDb.collection("mail_threads").doc(msg.threadId).get();
      if (threadSnap.exists) {
        const thread = threadSnap.data();
        const myEmail = (req.adminEmail || "").toLowerCase();
        if (!req.isOwner && thread.assignedToEmail && thread.assignedToEmail.toLowerCase() !== myEmail) {
          res.status(403).json({ error: "This thread is assigned to another team member." });
          return;
        }
      }
    }
    const hydrated = await hydrateInboundMessageFromResend(msg);
    if (!hydrated.ok) {
      res.status(hydrated.status >= 400 && hydrated.status < 500 ? hydrated.status : 502).json({
        error: hydrated.errorMessage || "Could not fetch inbound email body from Resend.",
        message: hydrated.message
      });
      return;
    }
    res.json({
      message: hydrated.message,
      thread: hydrated.thread || null
    });
  } catch (err) {
    handleServerError(res, err, "Could not reload message from Resend.");
  }
});
var patchThreadSchema = import_zod2.z.object({
  status: import_zod2.z.enum(["open", "closed"]).optional(),
  unread: import_zod2.z.boolean().optional(),
  starred: import_zod2.z.boolean().optional(),
  assignedToEmail: import_zod2.z.string().trim().max(160).nullable().optional()
});
mailAdminRouter.patch("/threads/:id", async (req, res) => {
  const threadId = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(threadId)) {
    res.status(400).json({ error: "Invalid thread ID." });
    return;
  }
  const parsed = patchThreadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid thread update." });
    return;
  }
  try {
    const threadRef = adminDb.collection("mail_threads").doc(threadId);
    const snap = await threadRef.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Thread not found." });
      return;
    }
    const prev = { ...snap.data(), id: snap.id };
    const now = Date.now();
    const updates = { updatedAt: now };
    if (parsed.data.status !== void 0) {
      updates.status = parsed.data.status;
    }
    if (parsed.data.unread !== void 0) {
      updates.unread = parsed.data.unread;
    }
    if (parsed.data.starred !== void 0) {
      updates.starred = parsed.data.starred;
    }
    let newlyAssignedEmail = null;
    if (parsed.data.assignedToEmail !== void 0) {
      const nextEmail = parsed.data.assignedToEmail ? parsed.data.assignedToEmail.toLowerCase() : null;
      if (!nextEmail) {
        updates.assignedToEmail = null;
        updates.assignedToName = null;
      } else {
        let assignedName = nextEmail.split("@")[0];
        if (!getAdminAllowlist().includes(nextEmail)) {
          const teamQ = await adminDb.collection("mail_team_members").where("email", "==", nextEmail).where("active", "==", true).limit(1).get();
          if (teamQ.empty) {
            res.status(400).json({ error: "Assignee must be an active team member or owner." });
            return;
          }
          assignedName = teamQ.docs[0].data().name || assignedName;
        }
        updates.assignedToEmail = nextEmail;
        updates.assignedToName = assignedName;
        if (prev.assignedToEmail?.toLowerCase() !== nextEmail) {
          newlyAssignedEmail = nextEmail;
        }
      }
    }
    await threadRef.update(updates);
    const updated = {
      ...prev,
      ...updates,
      stale: computeIsThreadStale({ ...prev, ...updates })
    };
    if (newlyAssignedEmail && newlyAssignedEmail !== req.adminEmail?.toLowerCase()) {
      await sendPushNotificationToEmails([newlyAssignedEmail], {
        title: `Thread assigned to you`,
        body: `${updated.subject} (${updated.customerName || updated.customerEmail})`,
        threadId,
        url: `${WEBMAIL_ORIGIN}/?thread=${encodeURIComponent(threadId)}`,
        tag: `assign-${threadId}`
      }).catch(() => {
      });
    }
    res.json({ thread: updated });
  } catch (err) {
    handleServerError(res, err, "Could not update thread.");
  }
});
var replySchema = import_zod2.z.object({
  body: import_zod2.z.string().trim().min(1, "Write a reply message.").max(4e4),
  fromPrefix: import_zod2.z.string().trim().max(32).optional(),
  attachments: import_zod2.z.array(attachmentUploadSchema).max(6).optional().default([])
});
mailAdminRouter.post("/threads/:id/reply", async (req, res) => {
  const threadId = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(threadId)) {
    res.status(400).json({ error: "Invalid thread ID." });
    return;
  }
  const parsed = replySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid reply." });
    return;
  }
  try {
    const threadRef = adminDb.collection("mail_threads").doc(threadId);
    const [threadSnap, settings] = await Promise.all([
      threadRef.get(),
      getPublicSettings()
    ]);
    if (!threadSnap.exists) {
      res.status(404).json({ error: "Thread not found." });
      return;
    }
    const thread = { ...threadSnap.data(), id: threadSnap.id };
    const cleanBody = normalizeEmailPlainText(parsed.data.body);
    const replySubject = /^re:/i.test(thread.subject) ? thread.subject : `Re: ${thread.subject}`;
    const from = buildFromHeader(settings.storeName, parsed.data.fromPrefix || "support");
    const { resendAttachments, metaList } = parseOutboundAttachments(
      parsed.data.attachments
    );
    const existingRefs = Array.isArray(thread.rfcReferences) ? thread.rfcReferences : [];
    const inReplyToId = thread.lastRfcMessageId || existingRefs[existingRefs.length - 1];
    const headers = {};
    if (inReplyToId) {
      headers["In-Reply-To"] = `<${inReplyToId.replace(/^<|>$/g, "")}>`;
      const refChain = Array.from(/* @__PURE__ */ new Set([...existingRefs, inReplyToId])).map((r) => `<${r.replace(/^<|>$/g, "")}>`).join(" ");
      if (refChain) headers["References"] = refChain;
    }
    const html = buildBrandedEmailHtml({
      storeName: settings.storeName,
      bodyText: cleanBody
    });
    const sent = await sendResendEmail({
      from: from.header,
      to: [thread.customerEmail],
      replyTo: from.address,
      subject: replySubject,
      text: cleanBody,
      html,
      headers,
      attachments: resendAttachments,
      tags: [
        { name: "kind", value: "reply" },
        { name: "thread_id", value: threadId }
      ]
    });
    const now = Date.now();
    const msgId = `msg-${import_crypto9.default.randomBytes(6).toString("hex")}`;
    const snippet = makeEmailSnippet(cleanBody);
    const outRfcId = `${sent.id}@${MAIL_DOMAIN}`;
    const newMsg = {
      id: msgId,
      threadId,
      direction: "outbound",
      from: from.address,
      fromName: settings.storeName,
      to: [thread.customerEmail],
      subject: replySubject,
      textBody: cleanBody,
      rfcMessageId: outRfcId,
      ...inReplyToId ? { inReplyTo: inReplyToId } : {},
      references: [...existingRefs, ...inReplyToId ? [inReplyToId] : []],
      resendEmailId: sent.id,
      attachments: metaList,
      sentByEmail: req.adminEmail,
      createdAt: now
    };
    const nextRefs = Array.from(/* @__PURE__ */ new Set([...existingRefs, outRfcId])).slice(-30);
    const updatedThread = {
      snippet,
      unread: false,
      stale: false,
      messageCount: (thread.messageCount || 1) + 1,
      lastDirection: "outbound",
      lastMessageAt: now,
      lastRfcMessageId: outRfcId,
      rfcReferences: nextRefs,
      updatedAt: now
    };
    const batch = adminDb.batch();
    batch.set(adminDb.collection("mail_messages").doc(msgId), newMsg);
    batch.update(threadRef, updatedThread);
    batch.delete(adminDb.collection("mail_drafts").doc(threadId));
    await batch.commit();
    await recordSentEmail({
      resendEmailId: sent.id,
      from: from.address,
      to: [thread.customerEmail],
      subject: replySubject,
      snippet,
      kind: "reply",
      threadId,
      status: "sent",
      openCount: 0,
      sentByEmail: req.adminEmail,
      createdAt: now,
      updatedAt: now
    });
    await recordActivity(
      req.adminEmail,
      "mail.reply",
      `Replied to ${thread.customerEmail} (${replySubject})`
    );
    res.status(201).json({
      message: newMsg,
      thread: { ...thread, ...updatedThread }
    });
  } catch (err) {
    handleServerError(res, err, "Could not send reply.");
  }
});
var composeSchema = import_zod2.z.object({
  to: import_zod2.z.string().trim().email("Enter a valid recipient email.").max(160),
  subject: import_zod2.z.string().trim().min(1, "Subject is required.").max(200),
  body: import_zod2.z.string().trim().min(1, "Write a message body.").max(4e4),
  fromPrefix: import_zod2.z.string().trim().max(32).optional(),
  attachments: import_zod2.z.array(attachmentUploadSchema).max(6).optional().default([])
});
mailAdminRouter.post("/compose", async (req, res) => {
  const parsed = composeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid message." });
    return;
  }
  try {
    const settings = await getPublicSettings();
    const toEmail = parsed.data.to.trim().toLowerCase();
    const subject = parsed.data.subject.trim();
    const cleanBody = normalizeEmailPlainText(parsed.data.body);
    const from = buildFromHeader(settings.storeName, parsed.data.fromPrefix || "support");
    const { resendAttachments, metaList } = parseOutboundAttachments(
      parsed.data.attachments
    );
    const html = buildBrandedEmailHtml({
      storeName: settings.storeName,
      heading: subject,
      bodyText: cleanBody
    });
    const sent = await sendResendEmail({
      from: from.header,
      to: [toEmail],
      replyTo: from.address,
      subject,
      text: cleanBody,
      html,
      attachments: resendAttachments,
      tags: [{ name: "kind", value: "compose" }]
    });
    const now = Date.now();
    const threadId = `thr-${import_crypto9.default.randomBytes(6).toString("hex")}`;
    const msgId = `msg-${import_crypto9.default.randomBytes(6).toString("hex")}`;
    const outRfcId = `${sent.id}@${MAIL_DOMAIN}`;
    const snippet = makeEmailSnippet(cleanBody);
    const newThread = {
      id: threadId,
      subject,
      snippet,
      customerEmail: toEmail,
      customerName: toEmail.split("@")[0],
      status: "open",
      unread: false,
      starred: false,
      assignedToEmail: req.isOwner ? null : req.adminEmail || null,
      assignedToName: req.isOwner ? null : req.adminName || null,
      messageCount: 1,
      lastDirection: "outbound",
      lastMessageAt: now,
      lastRfcMessageId: outRfcId,
      rfcReferences: [outRfcId],
      stale: false,
      createdAt: now,
      updatedAt: now
    };
    const newMsg = {
      id: msgId,
      threadId,
      direction: "outbound",
      from: from.address,
      fromName: settings.storeName,
      to: [toEmail],
      subject,
      textBody: cleanBody,
      rfcMessageId: outRfcId,
      references: [outRfcId],
      resendEmailId: sent.id,
      attachments: metaList,
      sentByEmail: req.adminEmail,
      createdAt: now
    };
    const batch = adminDb.batch();
    batch.set(adminDb.collection("mail_threads").doc(threadId), newThread);
    batch.set(adminDb.collection("mail_messages").doc(msgId), newMsg);
    batch.delete(adminDb.collection("mail_drafts").doc("__compose__"));
    await batch.commit();
    await recordSentEmail({
      resendEmailId: sent.id,
      from: from.address,
      to: [toEmail],
      subject,
      snippet,
      kind: "compose",
      threadId,
      status: "sent",
      openCount: 0,
      sentByEmail: req.adminEmail,
      createdAt: now,
      updatedAt: now
    });
    await recordActivity(
      req.adminEmail,
      "mail.compose",
      `Sent email to ${toEmail}: "${subject}"`
    );
    res.status(201).json({ thread: newThread, message: newMsg });
  } catch (err) {
    handleServerError(res, err, "Could not send email.");
  }
});
var draftSchema = import_zod2.z.object({
  to: import_zod2.z.string().trim().max(160).optional().default(""),
  subject: import_zod2.z.string().trim().max(200).optional().default(""),
  fromPrefix: import_zod2.z.string().trim().max(32).optional().default("support"),
  body: import_zod2.z.string().max(4e4)
});
mailAdminRouter.get("/drafts/:key", async (req, res) => {
  const key = String(req.params.key || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(key)) {
    res.status(400).json({ error: "Invalid draft key." });
    return;
  }
  const snap = await adminDb.collection("mail_drafts").doc(key).get();
  res.json({ draft: snap.exists ? snap.data() : null });
});
mailAdminRouter.put("/drafts/:key", async (req, res) => {
  const key = String(req.params.key || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(key)) {
    res.status(400).json({ error: "Invalid draft key." });
    return;
  }
  const parsed = draftSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid draft payload." });
    return;
  }
  try {
    const draft = {
      id: key,
      threadId: key,
      to: parsed.data.to,
      subject: parsed.data.subject,
      fromPrefix: parsed.data.fromPrefix,
      body: parsed.data.body,
      updatedBy: req.adminEmail || "team",
      updatedAt: Date.now()
    };
    await adminDb.collection("mail_drafts").doc(key).set(draft);
    res.json({ draft });
  } catch (err) {
    handleServerError(res, err, "Could not save draft.");
  }
});
mailAdminRouter.delete("/drafts/:key", async (req, res) => {
  const key = String(req.params.key || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(key)) {
    res.status(400).json({ error: "Invalid draft key." });
    return;
  }
  await adminDb.collection("mail_drafts").doc(key).delete().catch(() => {
  });
  res.json({ ok: true });
});
mailAdminRouter.get(
  "/attachments/:msgId/:attId",
  async (req, res) => {
    const msgId = String(req.params.msgId || "").trim();
    const attId = String(req.params.attId || "").trim();
    const disposition = String(req.query.disposition || "inline").toLowerCase() === "attachment" ? "attachment" : "inline";
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(msgId) || !/^[a-zA-Z0-9_-]{1,120}$/.test(attId)) {
      res.status(400).json({ error: "Invalid attachment reference." });
      return;
    }
    try {
      const msgSnap = await adminDb.collection("mail_messages").doc(msgId).get();
      if (!msgSnap.exists) {
        res.status(404).json({ error: "Message not found." });
        return;
      }
      const msg = msgSnap.data();
      const att = (msg.attachments || []).find((a) => a.id === attId);
      if (!att) {
        res.status(404).json({ error: "Attachment not found." });
        return;
      }
      let fileBuf = null;
      if (att.inlineDataUrl && att.inlineDataUrl.startsWith("data:")) {
        const b64 = att.inlineDataUrl.split(",")[1] || "";
        fileBuf = Buffer.from(b64, "base64");
      } else if (msg.resendEmailId && att.resendAttachmentId) {
        const list = await fetchResendReceivedAttachments(msg.resendEmailId);
        const match = list.find((a) => a.id === att.resendAttachmentId);
        const url = match?.download_url || att.downloadUrl;
        if (url && url.startsWith("https://")) {
          const fetched = await fetch(url);
          if (fetched.ok) {
            fileBuf = Buffer.from(new Uint8Array(await fetched.arrayBuffer()));
          }
        }
      } else if (att.downloadUrl && att.downloadUrl.startsWith("https://")) {
        const fetched = await fetch(att.downloadUrl);
        if (fetched.ok) {
          fileBuf = Buffer.from(new Uint8Array(await fetched.arrayBuffer()));
        }
      }
      if (!fileBuf) {
        res.status(404).json({ error: "Attachment file could not be retrieved." });
        return;
      }
      const detected = detectMagicFileType(fileBuf, att.contentType, att.filename);
      const safeName = resolveSafeAttachmentFilename(att.filename, detected, 1);
      const safeDisposition = detected.mimeType === "image/svg+xml" || detected.mimeType === "text/html" ? "attachment" : disposition;
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Type", detected.mimeType);
      res.setHeader("Content-Length", String(fileBuf.length));
      res.setHeader(
        "Content-Disposition",
        `${safeDisposition}; filename="${safeName.replace(/"/g, "")}"`
      );
      res.send(fileBuf);
    } catch (err) {
      handleServerError(res, err, "Could not load attachment.");
    }
  }
);
var cannedSchema = import_zod2.z.object({
  title: import_zod2.z.string().trim().min(1, "Title is required").max(80),
  shortcut: import_zod2.z.string().trim().max(24).optional().default(""),
  body: import_zod2.z.string().trim().min(1, "Reply body is required").max(1e4)
});
mailAdminRouter.get("/canned", async (_req, res) => {
  try {
    const snap = await adminDb.collection("mail_canned_replies").orderBy("updatedAt", "desc").get();
    res.json({
      cannedReplies: snap.docs.map((d) => ({ ...d.data(), id: d.id }))
    });
  } catch (err) {
    handleServerError(res, err, "Could not load canned replies.");
  }
});
mailAdminRouter.post("/canned", async (req, res) => {
  const parsed = cannedSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid canned reply." });
    return;
  }
  try {
    const now = Date.now();
    const id = `can-${import_crypto9.default.randomBytes(4).toString("hex")}`;
    const item = {
      id,
      title: parsed.data.title,
      ...parsed.data.shortcut ? { shortcut: parsed.data.shortcut } : {},
      body: parsed.data.body,
      createdBy: req.adminEmail || "team",
      createdAt: now,
      updatedAt: now
    };
    await adminDb.collection("mail_canned_replies").doc(id).set(item);
    res.status(201).json({ cannedReply: item });
  } catch (err) {
    handleServerError(res, err, "Could not save canned reply.");
  }
});
mailAdminRouter.put("/canned/:id", async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    res.status(400).json({ error: "Invalid canned reply ID." });
    return;
  }
  const parsed = cannedSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid canned reply." });
    return;
  }
  try {
    const ref = adminDb.collection("mail_canned_replies").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Canned reply not found." });
      return;
    }
    const prev = snap.data();
    const next = {
      ...prev,
      title: parsed.data.title,
      shortcut: parsed.data.shortcut || void 0,
      body: parsed.data.body,
      updatedAt: Date.now()
    };
    await ref.set(next);
    res.json({ cannedReply: next });
  } catch (err) {
    handleServerError(res, err, "Could not update canned reply.");
  }
});
mailAdminRouter.delete("/canned/:id", async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    res.status(400).json({ error: "Invalid canned reply ID." });
    return;
  }
  await adminDb.collection("mail_canned_replies").doc(id).delete();
  res.json({ ok: true });
});
mailAdminRouter.get("/sent", async (req, res) => {
  try {
    const snap = await adminDb.collection("mail_sent").orderBy("createdAt", "desc").limit(200).get();
    let items = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
    if (!req.isOwner) {
      items = items.filter((item) => item.sentByEmail === req.adminEmail);
    }
    res.json({ sent: items });
  } catch (err) {
    handleServerError(res, err, "Could not load sent emails.");
  }
});
mailAdminRouter.delete("/sent/:id", async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    res.status(400).json({ error: "Invalid sent item ID." });
    return;
  }
  try {
    const ref = adminDb.collection("mail_sent").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Sent entry not found." });
      return;
    }
    const item = snap.data();
    if (!req.isOwner && item.sentByEmail !== req.adminEmail) {
      res.status(403).json({ error: "Only owners or the sender can remove this entry." });
      return;
    }
    await ref.delete();
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Could not remove sent entry.");
  }
});
var pushSubSchema = import_zod2.z.object({
  endpoint: import_zod2.z.string().trim().url().max(1e3),
  keys: import_zod2.z.object({
    p256dh: import_zod2.z.string().trim().min(10).max(500),
    auth: import_zod2.z.string().trim().min(6).max(200)
  })
});
mailAdminRouter.post("/push/subscribe", async (req, res) => {
  const parsed = pushSubSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid push subscription payload." });
    return;
  }
  try {
    const record = await savePushSubscription({
      email: req.adminEmail,
      endpoint: parsed.data.endpoint,
      keys: parsed.data.keys,
      userAgent: req.get("user-agent"),
      host: req.get("host")
    });
    res.status(201).json({ ok: true, id: record.id });
  } catch (err) {
    handleServerError(res, err, "Could not save push notification subscription.");
  }
});
mailAdminRouter.post("/push/unsubscribe", async (req, res) => {
  const endpoint = String(req.body?.endpoint || "").trim();
  if (endpoint) {
    await removePushSubscription(endpoint);
  }
  res.json({ ok: true });
});
var inviteTeamSchema = import_zod2.z.object({
  email: import_zod2.z.string().trim().email("Enter a valid email address.").max(160),
  name: import_zod2.z.string().trim().min(1, "Enter team member name.").max(80)
});
mailAdminRouter.get("/team", requireAdmin, async (_req, res) => {
  try {
    const snap = await adminDb.collection("mail_team_members").get();
    const team = snap.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => a.email.localeCompare(b.email));
    res.json({ team });
  } catch (err) {
    handleServerError(res, err, "Could not load team members.");
  }
});
mailAdminRouter.post("/team/invite", requireAdmin, async (req, res) => {
  const parsed = inviteTeamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid team member." });
    return;
  }
  try {
    const email = parsed.data.email.toLowerCase();
    if (getAdminAllowlist().includes(email)) {
      res.status(409).json({ error: "This email is already a store owner." });
      return;
    }
    const existing = await adminDb.collection("mail_team_members").where("email", "==", email).limit(1).get();
    const now = Date.now();
    if (!existing.empty) {
      const ref = existing.docs[0].ref;
      await ref.update({
        name: parsed.data.name,
        active: true,
        updatedAt: now
      });
      const updated = { ...existing.docs[0].data(), id: ref.id, name: parsed.data.name, active: true, updatedAt: now };
      res.json({ member: updated });
      return;
    }
    const id = `tm-${import_crypto9.default.randomBytes(4).toString("hex")}`;
    const member = {
      id,
      email,
      name: parsed.data.name,
      role: "team",
      active: true,
      invitedBy: req.adminEmail,
      createdAt: now,
      updatedAt: now
    };
    await adminDb.collection("mail_team_members").doc(id).set(member);
    await recordActivity(req.adminEmail, "mail.team_invite", `Granted webmail access to ${email}`);
    res.status(201).json({ member });
  } catch (err) {
    handleServerError(res, err, "Could not invite team member.");
  }
});
mailAdminRouter.patch("/team/:id", requireAdmin, async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    res.status(400).json({ error: "Invalid team member ID." });
    return;
  }
  const active = typeof req.body?.active === "boolean" ? req.body.active : void 0;
  if (active === void 0) {
    res.status(400).json({ error: "Specify active status." });
    return;
  }
  try {
    const ref = adminDb.collection("mail_team_members").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Team member not found." });
      return;
    }
    const prev = snap.data();
    const now = Date.now();
    await ref.update({ active, updatedAt: now });
    await recordActivity(
      req.adminEmail,
      "mail.team_toggle",
      `${active ? "Activated" : "Paused"} webmail access for ${prev.email}`
    );
    res.json({ member: { ...prev, id, active, updatedAt: now } });
  } catch (err) {
    handleServerError(res, err, "Could not update team member.");
  }
});
mailAdminRouter.delete("/team/:id", requireAdmin, async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    res.status(400).json({ error: "Invalid team member ID." });
    return;
  }
  try {
    const ref = adminDb.collection("mail_team_members").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      res.status(404).json({ error: "Team member not found." });
      return;
    }
    const prev = snap.data();
    await ref.delete();
    await recordActivity(req.adminEmail, "mail.team_revoke", `Revoked webmail access for ${prev.email}`);
    res.json({ ok: true });
  } catch (err) {
    handleServerError(res, err, "Could not revoke team member.");
  }
});
var broadcastCountSchema = import_zod2.z.object({
  audienceType: import_zod2.z.enum(["all", "active_orders", "custom"]),
  customEmails: import_zod2.z.array(import_zod2.z.string().trim().max(160)).max(2e3).optional().default([])
});
mailAdminRouter.post(
  "/broadcast/count",
  requireAdmin,
  async (req, res) => {
    const parsed = broadcastCountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid audience selection." });
      return;
    }
    try {
      const result = await resolveBroadcastRecipients(parsed.data);
      res.json({
        count: result.recipients.length,
        excludedUnsubscribed: result.excludedUnsubscribed,
        sample: result.recipients.slice(0, 5)
      });
    } catch (err) {
      handleServerError(res, err, "Could not calculate audience count.");
    }
  }
);
var broadcastSendSchema = import_zod2.z.object({
  subject: import_zod2.z.string().trim().min(1, "Subject is required.").max(200),
  bodyText: import_zod2.z.string().trim().min(1, "Email body is required.").max(4e4),
  fromPrefix: import_zod2.z.string().trim().max(32).optional().default("hello"),
  audienceType: import_zod2.z.enum(["all", "active_orders", "custom"]).optional().default("all"),
  customEmails: import_zod2.z.array(import_zod2.z.string().trim().max(160)).max(2e3).optional().default([]),
  attachments: import_zod2.z.array(attachmentUploadSchema).max(4).optional().default([])
});
function personalizeBody(template, firstName) {
  const cleanName = firstName && firstName !== "there" ? firstName : "there";
  if (/\{\{\s*firstName\s*\}\}|\{\s*firstName\s*\}/i.test(template)) {
    return template.replace(/\{\{\s*firstName\s*\}\}|\{\s*firstName\s*\}/gi, cleanName);
  }
  return `Hi ${cleanName},

${template}`;
}
mailAdminRouter.post(
  "/broadcast/test",
  requireAdmin,
  async (req, res) => {
    const parsed = broadcastSendSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid broadcast." });
      return;
    }
    try {
      const settings = await getPublicSettings();
      const targetEmail = req.adminEmail;
      const from = buildFromHeader(settings.storeName, parsed.data.fromPrefix);
      const { resendAttachments } = parseOutboundAttachments(parsed.data.attachments);
      const firstName = req.adminName?.split(/\s+/)[0] || "there";
      const personalized = personalizeBody(parsed.data.bodyText, firstName);
      const unsubUrl = await buildUnsubscribeUrlAsync(targetEmail);
      const textWithFooter = `${personalized}

---
Unsubscribe: ${unsubUrl}`;
      const html = buildBrandedEmailHtml({
        storeName: settings.storeName,
        heading: parsed.data.subject,
        bodyText: personalized,
        unsubscribeUrl: unsubUrl
      });
      const sent = await sendResendEmail({
        from: from.header,
        to: [targetEmail],
        replyTo: SUPPORT_EMAIL,
        subject: `[TEST] ${parsed.data.subject}`,
        text: textWithFooter,
        html,
        headers: {
          "List-Unsubscribe": `<${unsubUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"
        },
        attachments: resendAttachments,
        tags: [{ name: "kind", value: "broadcast_test" }]
      });
      res.json({ ok: true, sentTo: targetEmail, resendId: sent.id });
    } catch (err) {
      handleServerError(res, err, "Could not send test broadcast.");
    }
  }
);
mailAdminRouter.post(
  "/broadcast/send",
  requireAdmin,
  async (req, res) => {
    const parsed = broadcastSendSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid broadcast." });
      return;
    }
    try {
      const [{ recipients }, settings] = await Promise.all([
        resolveBroadcastRecipients({
          audienceType: parsed.data.audienceType,
          customEmails: parsed.data.customEmails
        }),
        getPublicSettings()
      ]);
      if (recipients.length === 0) {
        res.status(400).json({ error: "No eligible subscribed recipients in this audience." });
        return;
      }
      const broadcastId = `bc-${import_crypto9.default.randomBytes(5).toString("hex")}`;
      const from = buildFromHeader(settings.storeName, parsed.data.fromPrefix);
      const { resendAttachments, metaList } = parseOutboundAttachments(
        parsed.data.attachments
      );
      let sentCount = 0;
      let failedCount = 0;
      const batchSize = 5;
      for (let i = 0; i < recipients.length; i += batchSize) {
        const chunk = recipients.slice(i, i + batchSize);
        await Promise.all(
          chunk.map(async (recipient) => {
            try {
              const personalized = personalizeBody(
                parsed.data.bodyText,
                recipient.firstName
              );
              const unsubUrl = await buildUnsubscribeUrlAsync(recipient.email);
              const html = buildBrandedEmailHtml({
                storeName: settings.storeName,
                heading: parsed.data.subject,
                bodyText: personalized,
                unsubscribeUrl: unsubUrl
              });
              const sent = await sendResendEmail({
                from: from.header,
                to: [recipient.email],
                replyTo: SUPPORT_EMAIL,
                subject: parsed.data.subject,
                text: `${personalized}

---
Unsubscribe: ${unsubUrl}`,
                html,
                headers: {
                  "List-Unsubscribe": `<${unsubUrl}>`,
                  "List-Unsubscribe-Post": "List-Unsubscribe=One-Click"
                },
                attachments: resendAttachments,
                tags: [
                  { name: "kind", value: "broadcast" },
                  { name: "broadcast_id", value: broadcastId }
                ]
              });
              sentCount++;
              const ts = Date.now();
              await recordSentEmail({
                resendEmailId: sent.id,
                from: from.address,
                to: [recipient.email],
                subject: parsed.data.subject,
                snippet: makeEmailSnippet(personalized),
                kind: "broadcast",
                broadcastId,
                status: "sent",
                openCount: 0,
                sentByEmail: req.adminEmail,
                createdAt: ts,
                updatedAt: ts
              });
            } catch {
              failedCount++;
            }
          })
        );
        if (i + batchSize < recipients.length) {
          await sleep2(450);
        }
      }
      const now = Date.now();
      const broadcastDoc = {
        id: broadcastId,
        subject: parsed.data.subject,
        bodyText: parsed.data.bodyText,
        audienceType: parsed.data.audienceType,
        fromAddress: from.address,
        attachmentNames: metaList.map((m) => m.filename),
        recipientCount: recipients.length,
        sentCount,
        failedCount,
        openedCount: 0,
        status: sentCount === 0 ? "failed" : failedCount > 0 ? "partial" : "completed",
        createdBy: req.adminEmail,
        createdAt: now,
        updatedAt: now
      };
      await adminDb.collection("mail_broadcasts").doc(broadcastId).set(broadcastDoc);
      await recordActivity(
        req.adminEmail,
        "mail.broadcast",
        `Sent broadcast "${parsed.data.subject}" to ${sentCount}/${recipients.length} recipient(s)`
      );
      res.status(201).json({ broadcast: broadcastDoc });
    } catch (err) {
      handleServerError(res, err, "Could not send broadcast.");
    }
  }
);
mailAdminRouter.get(
  "/broadcast/history",
  requireAdmin,
  async (_req, res) => {
    try {
      const snap = await adminDb.collection("mail_broadcasts").orderBy("createdAt", "desc").limit(100).get();
      const broadcasts = snap.docs.map((d) => ({
        ...d.data(),
        id: d.id
      }));
      res.json({ broadcasts });
    } catch (err) {
      handleServerError(res, err, "Could not load broadcast history.");
    }
  }
);

// server/routes/mailWebhookRoutes.ts
var import_crypto10 = __toESM(require("crypto"), 1);
var import_firestore4 = require("firebase-admin/firestore");
var import_express3 = require("express");
var mailWebhookRouter = (0, import_express3.Router)();
var unsubscribeLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1e3,
  max: 30,
  keyPrefix: "mail-unsub"
});
function getRawBodyText(req) {
  const raw = req.rawBody;
  if (raw) return raw.toString("utf8");
  return JSON.stringify(req.body || {});
}
async function processInboundReceivedEvent(payload, svixId) {
  const emailId = String(payload.data?.email_id || "").trim();
  if (!emailId) {
    return { status: 200, body: { received: true, ignored: "missing_email_id" } };
  }
  const dedupeKey = `inbound_${svixId || emailId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  const dedupeRef = adminDb.collection("mail_webhook_events").doc(dedupeKey);
  const emailDedupeRef = adminDb.collection("mail_webhook_events").doc(`email_${emailId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 100)}`);
  const [svixDup, emailDup] = await Promise.all([
    dedupeRef.get(),
    emailDedupeRef.get()
  ]);
  if (svixDup.exists || emailDup.exists) {
    return { status: 200, body: { received: true, duplicate: true } };
  }
  const fetchResult = await fetchResendReceivedEmailDetailed(emailId);
  const fullEmail = fetchResult.email;
  const rawFrom = fullEmail?.from || payload.data?.from || "";
  const sender = parseEmailHeaderAddress(rawFrom);
  if (sender.email === SUPPORT_EMAIL.toLowerCase()) {
    await emailDedupeRef.set({ emailId, processedAt: Date.now(), type: "self_ignored" });
    return { status: 200, body: { received: true, ignored: "self_sender" } };
  }
  const headersLower = {};
  for (const [k, v] of Object.entries(fullEmail?.headers || {})) {
    headersLower[k.toLowerCase()] = String(v);
  }
  const rfcMessageId = normalizeMessageIdHeader(
    fullEmail?.message_id || payload.data?.message_id || headersLower["message-id"]
  );
  if (rfcMessageId) {
    const existingRfc = await adminDb.collection("mail_messages").where("rfcMessageId", "==", rfcMessageId).limit(1).get();
    if (!existingRfc.empty) {
      await emailDedupeRef.set({ emailId, processedAt: Date.now(), type: "rfc_dup" });
      return { status: 200, body: { received: true, duplicate: true } };
    }
  }
  const inReplyTo = normalizeMessageIdHeader(headersLower["in-reply-to"]);
  const references = parseReferencesHeader(headersLower["references"]);
  const subject = decodeHtmlEntities(fullEmail?.subject || payload.data?.subject || "").trim() || "(No subject)";
  const rawText = fullEmail?.text || payload.data?.text || void 0;
  const rawHtml = fullEmail?.html || payload.data?.html || void 0;
  const textBody = extractEmailDisplayText(rawText, rawHtml);
  const bodyFetchError = !fullEmail ? fetchResult.errorMessage || `Could not load message body from Resend (HTTP ${fetchResult.status}).` : void 0;
  const snippet = makeEmailSnippet(rawText, rawHtml) || "(No preview)";
  const createdAt = payload.created_at ? Date.parse(payload.created_at) || Date.now() : Date.now();
  const attachments = await resolveInboundAttachments(
    emailId,
    fullEmail?.attachments || payload.data?.attachments || []
  );
  const { threadId, existingThread } = await findOrCreateInboundThread({
    customerEmail: sender.email,
    customerName: sender.name,
    subject,
    snippet,
    inReplyTo,
    references,
    rfcMessageId,
    createdAt
  });
  const msgId = `msg-${import_crypto10.default.randomBytes(6).toString("hex")}`;
  const toList = Array.isArray(fullEmail?.to) ? fullEmail.to : Array.isArray(payload.data?.to) ? payload.data.to : [SUPPORT_EMAIL];
  const messageDoc = {
    id: msgId,
    threadId,
    direction: "inbound",
    from: sender.email,
    fromName: sender.name,
    to: toList.map((a) => parseEmailHeaderAddress(a).email),
    ...Array.isArray(fullEmail?.cc) && fullEmail.cc.length > 0 ? { cc: fullEmail.cc.map((a) => parseEmailHeaderAddress(a).email) } : {},
    subject,
    textBody,
    ...rawHtml ? { htmlBody: rawHtml } : {},
    ...bodyFetchError ? { bodyFetchError } : {},
    ...rfcMessageId ? { rfcMessageId } : {},
    ...inReplyTo ? { inReplyTo } : {},
    ...references.length > 0 ? { references } : {},
    resendEmailId: emailId,
    attachments,
    createdAt
  };
  const nextRefs = Array.from(
    /* @__PURE__ */ new Set([
      ...existingThread?.rfcReferences || [],
      ...references,
      ...inReplyTo ? [inReplyTo] : [],
      ...rfcMessageId ? [rfcMessageId] : []
    ])
  ).slice(-30);
  const now = Date.now();
  const threadDoc = existingThread ? {
    ...existingThread,
    snippet,
    status: "open",
    unread: true,
    messageCount: (existingThread.messageCount || 1) + 1,
    lastDirection: "inbound",
    lastCustomerMessageAt: createdAt,
    lastMessageAt: Math.max(existingThread.lastMessageAt || 0, createdAt),
    ...rfcMessageId ? { lastRfcMessageId: rfcMessageId } : {},
    rfcReferences: nextRefs,
    stale: false,
    updatedAt: now
  } : {
    id: threadId,
    subject,
    snippet,
    customerEmail: sender.email,
    customerName: sender.name,
    status: "open",
    unread: true,
    starred: false,
    assignedToEmail: null,
    assignedToName: null,
    messageCount: 1,
    lastDirection: "inbound",
    lastCustomerMessageAt: createdAt,
    lastMessageAt: createdAt,
    ...rfcMessageId ? { lastRfcMessageId: rfcMessageId } : {},
    rfcReferences: nextRefs,
    stale: false,
    createdAt,
    updatedAt: now
  };
  const batch = adminDb.batch();
  batch.set(adminDb.collection("mail_threads").doc(threadId), threadDoc);
  batch.set(adminDb.collection("mail_messages").doc(msgId), messageDoc);
  batch.set(dedupeRef, { emailId, threadId, processedAt: now, type: "inbound" });
  batch.set(emailDedupeRef, { emailId, threadId, processedAt: now, type: "inbound" });
  await batch.commit();
  await notifyInboundMailTargets({
    threadId,
    assignedToEmail: threadDoc.assignedToEmail,
    fromDisplay: sender.name || sender.email,
    subject,
    snippet
  });
  await recordActivity(
    sender.email,
    bodyFetchError ? "mail.inbound_body_error" : "mail.inbound",
    bodyFetchError ? `Received "${subject}", but body fetch failed: ${bodyFetchError}` : `Received email "${subject}" (${attachments.length} attachment(s))`
  );
  return {
    status: 200,
    body: {
      received: true,
      event: "email.received",
      threadId,
      messageId: msgId,
      ...bodyFetchError ? { warning: bodyFetchError } : {}
    }
  };
}
var TRACKED_OUTBOUND_EVENTS = /* @__PURE__ */ new Set([
  "email.sent",
  "email.delivered",
  "email.opened",
  "email.bounced",
  "email.complained"
]);
async function processOutboundStatusEvent(payload, svixId) {
  const eventType = String(payload.type || "").trim();
  const emailId = String(payload.data?.email_id || "").trim();
  if (!eventType || !TRACKED_OUTBOUND_EVENTS.has(eventType) || !emailId) {
    return { status: 200, body: { received: true, ignored: eventType || true } };
  }
  const dedupeId = `ev_${svixId || `${eventType}_${emailId}`}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  const dedupeRef = adminDb.collection("mail_webhook_events").doc(dedupeId);
  if ((await dedupeRef.get()).exists) {
    return { status: 200, body: { received: true, duplicate: true } };
  }
  const sentSnap = await adminDb.collection("mail_sent").where("resendEmailId", "==", emailId).limit(1).get();
  const now = Date.now();
  const eventTs = payload.created_at ? Date.parse(payload.created_at) || now : now;
  if (!sentSnap.empty) {
    const sentDoc = sentSnap.docs[0];
    const sentData = sentDoc.data();
    const update = { updatedAt: now };
    if (eventType === "email.sent" && sentData.status !== "delivered" && sentData.status !== "opened") {
      update.status = "sent";
    } else if (eventType === "email.delivered") {
      update.deliveredAt = sentData.deliveredAt || eventTs;
      if (sentData.status !== "opened") {
        update.status = "delivered";
      }
    } else if (eventType === "email.opened") {
      const isFirstOpen = (sentData.openCount || 0) === 0;
      update.status = "opened";
      update.openedAt = sentData.openedAt || eventTs;
      await sentDoc.ref.update({
        ...update,
        openCount: import_firestore4.FieldValue.increment(1)
      });
      if (isFirstOpen && sentData.broadcastId) {
        await adminDb.collection("mail_broadcasts").doc(sentData.broadcastId).update({
          openedCount: import_firestore4.FieldValue.increment(1),
          updatedAt: now
        }).catch(() => {
        });
      }
      await dedupeRef.set({ emailId, eventType, processedAt: now });
      return {
        status: 200,
        body: { received: true, event: eventType, updated: true }
      };
    } else if (eventType === "email.bounced") {
      update.status = "bounced";
    } else if (eventType === "email.complained") {
      update.status = "complained";
    }
    await sentDoc.ref.update(update);
  }
  await dedupeRef.set({ emailId, eventType, processedAt: now });
  return { status: 200, body: { received: true, event: eventType } };
}
async function handleUnifiedResendWebhook(req, res) {
  try {
    const rawBody = getRawBodyText(req);
    const svixId = req.headers["svix-id"];
    const svixTimestamp = req.headers["svix-timestamp"];
    const svixSignature = req.headers["svix-signature"];
    if (!await verifySvixWebhookSignatureAsync({
      rawBody,
      svixId,
      svixTimestamp,
      svixSignature
    })) {
      res.status(401).json({ error: "Invalid Resend webhook signature." });
      return;
    }
    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      res.status(400).json({ error: "Invalid webhook JSON." });
      return;
    }
    const eventType = String(payload?.type || "").trim();
    const result = eventType === "email.received" ? await processInboundReceivedEvent(payload, svixId) : await processOutboundStatusEvent(payload, svixId);
    res.status(result.status).json(result.body);
  } catch (err) {
    handleServerError(res, err, "Could not process Resend webhook event.");
  }
}
mailWebhookRouter.post(["/inbound-email", "/webhooks/resend"], handleUnifiedResendWebhook);
function renderUnsubscribeHtml(title, message, ok) {
  const safeTitle = title.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const safeMsg = message.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#111522" />
    <title>${safeTitle} \u2014 Silv Wears</title>
  </head>
  <body style="margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#111522;color:#EEF0F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <main style="max-width:440px;width:100%;background:#1B2133;border:1px solid #2E364C;border-radius:20px;padding:28px;text-align:center;">
      <div style="display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:12px;background:${ok ? "rgba(46,158,107,0.16)" : "rgba(214,69,61,0.16)"};color:${ok ? "#2E9E6B" : "#E05D56"};font-weight:800;font-size:20px;margin-bottom:14px;">
        ${ok ? "\u2713" : "!"}
      </div>
      <h1 style="margin:0 0 10px;font-size:22px;line-height:1.2;">${safeTitle}</h1>
      <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#A3ABBE;">${safeMsg}</p>
      <a href="${PUBLIC_ORIGIN}" style="display:inline-block;padding:11px 22px;border-radius:10px;background:#8D9BFF;color:#111522;font-weight:700;font-size:14px;text-decoration:none;">
        Return to Silv Wears
      </a>
    </main>
  </body>
</html>`;
}
mailWebhookRouter.get("/unsubscribe", unsubscribeLimiter, async (req, res) => {
  const token = String(req.query.token || "").trim();
  const email = await verifyUnsubscribeTokenAsync(token);
  if (!email) {
    res.status(400).setHeader("Content-Type", "text/html; charset=utf-8").send(
      renderUnsubscribeHtml(
        "Invalid unsubscribe link",
        "This unsubscribe link is expired or invalid.",
        false
      )
    );
    return;
  }
  try {
    const docId = email.replace(/[^a-zA-Z0-9._@-]/g, "_").slice(0, 120);
    await adminDb.collection("mail_unsubscribes").doc(docId).set(
      {
        email,
        unsubscribedAt: Date.now(),
        source: "one_click_link"
      },
      { merge: true }
    );
    res.status(200).setHeader("Content-Type", "text/html; charset=utf-8").send(
      renderUnsubscribeHtml(
        "You are unsubscribed",
        `${email} has been removed from broadcast emails. You will still receive essential order receipts.`,
        true
      )
    );
  } catch {
    res.status(500).setHeader("Content-Type", "text/html; charset=utf-8").send(
      renderUnsubscribeHtml(
        "Could not process request",
        "Please try the link again in a moment.",
        false
      )
    );
  }
});
mailWebhookRouter.post("/unsubscribe", unsubscribeLimiter, async (req, res) => {
  const token = String(req.query.token || req.body?.token || "").trim();
  const email = await verifyUnsubscribeTokenAsync(token);
  if (!email) {
    res.status(400).json({ error: "Invalid unsubscribe token." });
    return;
  }
  const docId = email.replace(/[^a-zA-Z0-9._@-]/g, "_").slice(0, 120);
  await adminDb.collection("mail_unsubscribes").doc(docId).set(
    {
      email,
      unsubscribedAt: Date.now(),
      source: "rfc8058_one_click"
    },
    { merge: true }
  );
  res.status(200).json({ ok: true, unsubscribed: true });
});

// server/routes/publicRoutes.ts
var import_crypto11 = __toESM(require("crypto"), 1);
var import_fs4 = __toESM(require("fs"), 1);
var import_path4 = __toESM(require("path"), 1);
var import_express4 = require("express");
var import_zod3 = require("zod");
var publicRouter = (0, import_express4.Router)();
var orderRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1e3,
  max: 15,
  keyPrefix: "orders"
});
var verifyRateLimit = createRateLimiter({
  windowMs: 5 * 60 * 1e3,
  max: 30,
  keyPrefix: "verify"
});
var itemRequestRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1e3,
  max: 25,
  keyPrefix: "item-requests"
});
var requestImageSchema = import_zod3.z.string().trim().min(10).max(28e4, "Image is too large").refine(
  (u) => u.startsWith("https://") || u.startsWith("http://") || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u),
  "Invalid image format"
);
var createItemRequestSchema = import_zod3.z.object({
  id: import_zod3.z.string().trim().regex(/^req-[a-f0-9]{8}$/, "Invalid request ID format").optional(),
  message: import_zod3.z.string().trim().max(1e3).optional().default(""),
  searchQuery: import_zod3.z.string().trim().max(160).optional().default(""),
  images: import_zod3.z.array(requestImageSchema).max(4, "Maximum 4 images allowed").optional().default([])
});
var deliveryAddressSchema = import_zod3.z.object({
  state: import_zod3.z.string().trim().min(2, "Please select your delivery state").max(60),
  lga: import_zod3.z.string().trim().min(2, "Please select or enter your LGA").max(80),
  city: import_zod3.z.string().trim().min(2, "Please enter your town or city").max(80),
  street: import_zod3.z.string().trim().min(4, "Please enter your street address").max(200),
  landmark: import_zod3.z.string().trim().max(160).optional().default("")
});
var createOrderSchema = import_zod3.z.object({
  channel: import_zod3.z.enum(["korapay", "whatsapp"]),
  customerName: import_zod3.z.string().trim().min(2, "Please enter your name").max(120),
  customerEmail: import_zod3.z.string().trim().email("Please enter a valid email address").max(160),
  customerPhone: import_zod3.z.string().trim().min(7, "Please enter a valid phone number").max(32),
  deliveryAddress: deliveryAddressSchema.optional(),
  note: import_zod3.z.string().trim().max(500).optional().default(""),
  items: import_zod3.z.array(
    import_zod3.z.object({
      productId: import_zod3.z.string().trim().min(1).max(64),
      size: import_zod3.z.string().trim().max(32).optional(),
      color: import_zod3.z.string().trim().max(40).optional(),
      qty: import_zod3.z.number().int().min(1).max(50)
    })
  ).min(1, "Your cart is empty").max(50)
});
function formatDeliveryAddressLine(order) {
  const addr = order.deliveryAddress;
  if (!addr) return "";
  const base = `${addr.street}, ${addr.city}, ${addr.lga} LGA, ${addr.state} State`;
  return addr.landmark ? `${base} (Landmark: ${addr.landmark})` : base;
}
function buildWhatsAppReceipt(storeName, order) {
  const lines = order.items.map((item) => {
    const opts = [
      item.size ? `Size: ${item.size}` : "",
      item.color ? `Color: ${item.color}` : ""
    ].filter(Boolean);
    const optSuffix = opts.length > 0 ? ` (${opts.join(", ")})` : "";
    return `${item.qty} x ${item.name}${optSuffix} (${formatMoney(item.priceCents * item.qty, order.currency)})`;
  });
  const parts = [
    `Hi ${storeName}, I just placed order ${order.orderNo}:`,
    ...lines
  ];
  if (order.discountCents && order.discountCents > 0) {
    parts.push(
      `Subtotal: ${formatMoney(order.subtotalCents ?? order.totalCents + order.discountCents, order.currency)}`
    );
    parts.push(
      `Discount${order.promotionTitle ? ` (${order.promotionTitle})` : ""}: -${formatMoney(order.discountCents, order.currency)}`
    );
  }
  parts.push(
    `Total: ${formatMoney(order.totalCents, order.currency)}`,
    `Name: ${order.customerName}`,
    `Phone: ${order.customerPhone}`,
    `Email: ${order.customerEmail}`
  );
  const addrLine = formatDeliveryAddressLine(order);
  if (addrLine) {
    parts.push(`Delivery: ${addrLine}`);
  } else if (order.note) {
    parts.push(`Note: ${order.note}`);
  }
  return parts.join("\n");
}
function getRequestOrigin2(req) {
  const proto = req.headers["x-forwarded-proto"]?.split(",")[0] || req.protocol;
  const host = req.headers["x-forwarded-host"]?.split(",")[0] || req.get("host");
  return host ? `${proto}://${host}` : "http://localhost:3000";
}
publicRouter.get("/storefront", async (_req, res) => {
  try {
    await releaseExpiredOrders().catch(() => {
    });
    const [rawSettings, rawProducts, promotions] = await Promise.all([
      getPublicSettings(),
      listProducts(),
      listActivePromotions()
    ]);
    const { settings, products } = await syncCatalogCategoriesAndSizes(
      rawProducts,
      rawSettings
    );
    const publicProducts = products.filter((p) => p.status !== "draft").map((p) => ({
      id: p.id,
      name: p.name,
      ...p.shortName ? { shortName: p.shortName } : {},
      ...p.brand ? { brand: p.brand } : {},
      ...p.slug ? { slug: p.slug } : {},
      cat: p.cat,
      priceCents: p.priceCents,
      stockQty: p.stockQty,
      outOfStock: p.outOfStock || typeof p.stockQty === "number" && p.stockQty <= 0,
      images: (p.images || []).map(getImageUrl).filter(Boolean),
      description: p.description || "",
      ...p.sizeType ? { sizeType: p.sizeType } : {},
      ...Array.isArray(p.sizes) ? { sizes: p.sizes } : {},
      ...Array.isArray(p.colors) && p.colors.length > 0 ? { colors: p.colors } : {},
      sortOrder: p.sortOrder
    }));
    res.json({ settings, products: publicProducts, promotions, dbStatus: "connected" });
  } catch (err) {
    if (isVercelMissingCredentialsError(err)) {
      const seedProducts = buildSeedProducts().map((p) => ({
        id: p.id,
        name: p.name,
        cat: p.cat,
        priceCents: p.priceCents,
        stockQty: p.stockQty,
        outOfStock: p.outOfStock,
        images: (p.images || []).map(getImageUrl).filter(Boolean),
        description: p.description || "",
        ...p.sizeType ? { sizeType: p.sizeType } : {},
        ...Array.isArray(p.sizes) ? { sizes: p.sizes } : {},
        sortOrder: p.sortOrder
      }));
      res.json({
        settings: DEFAULT_SETTINGS,
        products: seedProducts,
        promotions: [],
        dbStatus: "iam_pending",
        dbNotice: "Preview catalog shown because FIREBASE_SERVICE_ACCOUNT is not set in Vercel yet. Add your Firebase service account JSON in Vercel Project Settings \u2192 Environment Variables and redeploy to connect live inventory, checkout, and admin updates."
      });
      return;
    }
    if (isFirestoreIamError(err)) {
      const seedProducts = buildSeedProducts().map((p) => ({
        id: p.id,
        name: p.name,
        cat: p.cat,
        priceCents: p.priceCents,
        stockQty: p.stockQty,
        outOfStock: p.outOfStock,
        images: (p.images || []).map(getImageUrl).filter(Boolean),
        description: p.description || "",
        ...p.sizeType ? { sizeType: p.sizeType } : {},
        ...Array.isArray(p.sizes) ? { sizes: p.sizes } : {},
        sortOrder: p.sortOrder
      }));
      res.json({
        settings: DEFAULT_SETTINGS,
        products: seedProducts,
        promotions: [],
        dbStatus: "iam_pending",
        dbNotice: "Preview catalog shown while Firestore IAM is pending. Grant roles/datastore.user to ais-sandbox@ais-europe-west1-267b82424c7c4.iam.gserviceaccount.com in Google Cloud IAM for desl-store to connect live inventory, checkout, and admin updates."
      });
      return;
    }
    handleServerError(res, err, "Could not load storefront catalog.");
  }
});
publicRouter.post("/orders", orderRateLimit, async (req, res) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "Invalid checkout information."
    });
    return;
  }
  const input = parsed.data;
  const cleanPhone = sanitizeDigits(input.customerPhone);
  if (cleanPhone.length < 7) {
    res.status(400).json({ error: "Please enter a valid phone number with country code." });
    return;
  }
  try {
    const now = Date.now();
    const [settings, activePromos] = await Promise.all([
      getPublicSettings(),
      listActivePromotions(now)
    ]);
    if (input.channel === "korapay" && !settings.korapayEnabled) {
      res.status(400).json({ error: "Online card/bank payment is currently disabled." });
      return;
    }
    if (input.channel === "whatsapp" && !settings.whatsappEnabled) {
      res.status(400).json({ error: "WhatsApp ordering is currently disabled." });
      return;
    }
    let korapaySecret = null;
    if (input.channel === "korapay") {
      korapaySecret = await getDecryptedKorapaySecret();
      if (!korapaySecret) {
        res.status(400).json({
          error: "Korapay checkout is not configured yet. Store admin must add a Korapay secret key in Admin \u2192 Settings \u2192 Payments."
        });
        return;
      }
    }
    const lineMap = /* @__PURE__ */ new Map();
    for (const item of input.items) {
      const cleanSize = item.size?.trim() || void 0;
      const cleanColor = item.color?.trim() || void 0;
      const key = `${item.productId}::${cleanSize || ""}::${cleanColor || ""}`;
      const existing = lineMap.get(key);
      if (existing) {
        existing.qty += item.qty;
      } else {
        lineMap.set(key, {
          productId: item.productId,
          ...cleanSize ? { size: cleanSize } : {},
          ...cleanColor ? { color: cleanColor } : {},
          qty: item.qty
        });
      }
    }
    const mergedItems = Array.from(lineMap.values());
    const qtyByProductId = /* @__PURE__ */ new Map();
    for (const item of mergedItems) {
      qtyByProductId.set(
        item.productId,
        (qtyByProductId.get(item.productId) || 0) + item.qty
      );
    }
    const uniqueProductIds = Array.from(qtyByProductId.keys());
    const orderDocRef = adminDb.collection("orders").doc();
    const createdOrder = await adminDb.runTransaction(async (tx) => {
      const counterRef = adminDb.collection("counters").doc("orders");
      const counterSnap = await tx.get(counterRef);
      const nextNum = (counterSnap.data()?.value || 0) + 1;
      const orderNo = `SW-${String(nextNum).padStart(4, "0")}`;
      const reference = `${orderNo}-${import_crypto11.default.randomBytes(4).toString("hex").toUpperCase()}`;
      const productRefs = uniqueProductIds.map(
        (pid) => adminDb.collection("products").doc(pid)
      );
      const productSnaps = await Promise.all(productRefs.map((r) => tx.get(r)));
      const productSnapById = /* @__PURE__ */ new Map();
      uniqueProductIds.forEach((pid, idx) => {
        productSnapById.set(pid, productSnaps[idx]);
      });
      for (const pid of uniqueProductIds) {
        const pSnap = productSnapById.get(pid);
        if (!pSnap || !pSnap.exists) {
          throw new Error("One of the items in your cart is no longer available.");
        }
        const prod = pSnap.data();
        const neededQty = qtyByProductId.get(pid) || 0;
        if (prod.outOfStock) {
          throw new Error(`"${prod.name}" is currently sold out.`);
        }
        if (typeof prod.stockQty === "number" && prod.stockQty < neededQty) {
          throw new Error(
            prod.stockQty <= 0 ? `"${prod.name}" is currently out of stock.` : `Only ${prod.stockQty} left of "${prod.name}".`
          );
        }
      }
      const orderItems = [];
      const pricingLines = [];
      for (const reqItem of mergedItems) {
        const pSnap = productSnapById.get(reqItem.productId);
        const prod = { ...pSnap.data(), id: pSnap.id };
        const allowedSizes = getProductSizes(prod);
        if (allowedSizes.length > 0 && !reqItem.size) {
          throw new Error(`Please choose a size for "${prod.name}".`);
        }
        const availableColors = Array.isArray(prod.colors) ? prod.colors : [];
        let resolvedColor = reqItem.color;
        if (availableColors.length > 0 && !resolvedColor) {
          if (availableColors.length === 1) {
            resolvedColor = availableColors[0].name;
          } else {
            throw new Error(`Please choose a color for "${prod.name}".`);
          }
        }
        const priceCents = Math.max(0, Math.round(prod.priceCents));
        const costCents = Math.max(0, Math.round(prod.costCents || 0));
        orderItems.push({
          productId: pSnap.id,
          name: prod.name,
          ...reqItem.size ? { size: reqItem.size } : {},
          ...resolvedColor ? { color: resolvedColor } : {},
          qty: reqItem.qty,
          priceCents,
          costCents
        });
        pricingLines.push({ product: prod, qty: reqItem.qty });
      }
      const pricing = calculateOrderPricing(pricingLines, activePromos, now);
      if (pricing.finalTotalCents <= 0) {
        throw new Error("Order total must be greater than zero.");
      }
      for (const pid of uniqueProductIds) {
        const pSnap = productSnapById.get(pid);
        const prod = pSnap.data();
        if (typeof prod.stockQty === "number") {
          const remaining = prod.stockQty - (qtyByProductId.get(pid) || 0);
          tx.update(pSnap.ref, {
            stockQty: remaining,
            outOfStock: remaining <= 0 ? true : prod.outOfStock,
            updatedAt: now
          });
        }
      }
      tx.set(counterRef, { value: nextNum, updatedAt: now }, { merge: true });
      const formattedAddr = input.deliveryAddress ? `${input.deliveryAddress.street}, ${input.deliveryAddress.city}, ${input.deliveryAddress.lga} LGA, ${input.deliveryAddress.state}${input.deliveryAddress.landmark ? ` (Landmark: ${input.deliveryAddress.landmark})` : ""}` : "";
      const combinedNote = [formattedAddr, input.note].filter(Boolean).join(" \xB7 ").slice(0, 500);
      const orderData = {
        orderNo,
        reference,
        status: "New",
        paymentMethod: input.channel === "korapay" ? "Korapay (Pending)" : "Pending (WhatsApp)",
        paymentVerified: false,
        korapayReference: input.channel === "korapay" ? reference : "",
        customerName: input.customerName,
        customerEmail: input.customerEmail.toLowerCase(),
        customerPhone: cleanPhone,
        ...input.deliveryAddress ? { deliveryAddress: input.deliveryAddress } : {},
        currency: settings.currency,
        subtotalCents: pricing.subtotalCents,
        discountCents: pricing.discountCents,
        promotionId: pricing.primaryPromotion?.id || null,
        promotionTitle: pricing.appliedPromotions.map((p) => p.title).join(" + ") || null,
        totalCents: pricing.finalTotalCents,
        items: orderItems,
        note: combinedNote,
        refunds: [],
        stockReserved: true,
        stockReleased: false,
        expiresAt: input.channel === "korapay" ? getReservationExpiry() : null,
        createdAt: now,
        updatedAt: now
      };
      tx.set(orderDocRef, orderData);
      return { id: orderDocRef.id, ...orderData };
    });
    await recordActivity(
      createdOrder.customerName,
      "order.created",
      `Order ${createdOrder.orderNo} placed via ${input.channel === "korapay" ? "Korapay" : "WhatsApp"} (${formatMoney(createdOrder.totalCents, createdOrder.currency)}${createdOrder.discountCents ? `, saved ${formatMoney(createdOrder.discountCents, createdOrder.currency)}` : ""})`
    );
    if (input.channel === "whatsapp") {
      const waTarget = sanitizeDigits(settings.whatsappNumber);
      const receipt = buildWhatsAppReceipt(settings.storeName, createdOrder);
      const whatsappUrl = `https://wa.me/${waTarget}?text=${encodeURIComponent(receipt)}`;
      res.status(201).json({
        order: {
          orderNo: createdOrder.orderNo,
          reference: createdOrder.reference,
          subtotalCents: createdOrder.subtotalCents,
          discountCents: createdOrder.discountCents,
          promotionTitle: createdOrder.promotionTitle,
          totalCents: createdOrder.totalCents,
          currency: createdOrder.currency,
          status: createdOrder.status,
          paymentMethod: createdOrder.paymentMethod
        },
        whatsappUrl
      });
      return;
    }
    const siteUrl = getSiteUrl(getRequestOrigin2(req));
    try {
      const charge = await initializeKorapayCharge({
        secretKey: korapaySecret,
        amountMajor: createdOrder.totalCents / 100,
        currency: createdOrder.currency,
        reference: createdOrder.reference,
        narration: `${settings.storeName} Order ${createdOrder.orderNo}`,
        redirectUrl: `${siteUrl}/checkout/success?reference=${encodeURIComponent(createdOrder.reference)}`,
        notificationUrl: `${siteUrl}/api/webhooks/korapay`,
        customerName: createdOrder.customerName,
        customerEmail: createdOrder.customerEmail
      });
      res.status(201).json({
        order: {
          orderNo: createdOrder.orderNo,
          reference: charge.reference,
          subtotalCents: createdOrder.subtotalCents,
          discountCents: createdOrder.discountCents,
          promotionTitle: createdOrder.promotionTitle,
          totalCents: createdOrder.totalCents,
          currency: createdOrder.currency,
          status: createdOrder.status
        },
        checkoutUrl: charge.checkoutUrl
      });
    } catch (koraErr) {
      await adminDb.runTransaction(async (tx) => {
        const oSnap = await tx.get(orderDocRef);
        if (!oSnap.exists) return;
        const fresh = oSnap.data();
        if (fresh.stockReleased) return;
        const restoreMap = /* @__PURE__ */ new Map();
        for (const item of fresh.items) {
          restoreMap.set(item.productId, (restoreMap.get(item.productId) || 0) + item.qty);
        }
        const restoreIds = Array.from(restoreMap.keys());
        const pRefs = restoreIds.map((pid) => adminDb.collection("products").doc(pid));
        const pSnaps = await Promise.all(pRefs.map((r) => tx.get(r)));
        pSnaps.forEach((ps, idx) => {
          if (!ps.exists) return;
          const pData = ps.data();
          if (typeof pData.stockQty === "number") {
            const restored = pData.stockQty + (restoreMap.get(restoreIds[idx]) || 0);
            tx.update(ps.ref, {
              stockQty: restored,
              outOfStock: restored <= 0,
              updatedAt: Date.now()
            });
          }
        });
        tx.update(orderDocRef, {
          status: "Cancelled",
          stockReleased: true,
          note: `${fresh.note ? `${fresh.note} \xB7 ` : ""}Korapay initialization failed`,
          updatedAt: Date.now()
        });
      });
      await recordActivity(
        "system",
        "korapay.init_failed",
        `${createdOrder.orderNo} cancelled and stock restored after Korapay init error`
      );
      res.status(500).json({
        error: koraErr instanceof Error ? koraErr.message : "Could not initialize payment with Korapay. Please try again."
      });
    }
  } catch (err) {
    if (err instanceof Error && (err.message.includes("Please choose a size") || err.message.includes("Please choose a color"))) {
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof Error && (err.message.includes("sold out") || err.message.includes("out of stock") || err.message.includes("Only ") || err.message.includes("no longer available"))) {
      res.status(409).json({ error: err.message });
      return;
    }
    handleServerError(res, err, "Could not place your order. Please try again.");
  }
});
async function findOrderDocByReference(reference) {
  const byRef = await adminDb.collection("orders").where("reference", "==", reference).limit(1).get();
  if (!byRef.empty) return byRef.docs[0];
  const byKoraRef = await adminDb.collection("orders").where("korapayReference", "==", reference).limit(1).get();
  return byKoraRef.empty ? null : byKoraRef.docs[0];
}
async function cancelOrderFromFailedPayment(orderRef, reason) {
  const cancelledOrder = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) return null;
    const order = { ...snap.data(), id: snap.id };
    if (order.paymentVerified || order.status === "Paid" || order.status === "Packed" || order.status === "Delivered") {
      return null;
    }
    if (order.status === "Cancelled" && order.stockReleased) {
      return null;
    }
    if (order.stockReserved && !order.stockReleased) {
      const restoreMap = /* @__PURE__ */ new Map();
      for (const item of order.items) {
        restoreMap.set(
          item.productId,
          (restoreMap.get(item.productId) || 0) + item.qty
        );
      }
      const restoreIds = Array.from(restoreMap.keys());
      const pRefs = restoreIds.map((pid) => adminDb.collection("products").doc(pid));
      const pSnaps = await Promise.all(pRefs.map((r) => tx.get(r)));
      pSnaps.forEach((ps, idx) => {
        if (!ps.exists) return;
        const pData = ps.data();
        if (typeof pData.stockQty === "number") {
          const restored = pData.stockQty + (restoreMap.get(restoreIds[idx]) || 0);
          tx.update(ps.ref, {
            stockQty: restored,
            outOfStock: restored <= 0,
            updatedAt: Date.now()
          });
        }
      });
    }
    tx.update(orderRef, {
      status: "Cancelled",
      stockReleased: true,
      note: order.note ? `${order.note} \xB7 ${reason}` : reason,
      updatedAt: Date.now()
    });
    return order;
  });
  if (cancelledOrder) {
    await recordActivity(
      "korapay",
      "payment.failed",
      `${cancelledOrder.orderNo} marked Cancelled (${reason}) \u2014 reserved stock restored`
    );
  }
  return cancelledOrder;
}
publicRouter.post("/webhooks/korapay", async (req, res) => {
  try {
    const signature = req.headers["x-korapay-signature"] || req.headers["x-kora-signature"];
    const rawBody = req.rawBody;
    let payload;
    try {
      const rawText = rawBody ? rawBody.toString("utf8") : JSON.stringify(req.body || {});
      payload = JSON.parse(rawText);
    } catch {
      res.status(400).json({ error: "Invalid webhook JSON." });
      return;
    }
    if (!payload?.event || !payload?.data || typeof payload.data !== "object") {
      res.status(400).json({ error: "Malformed webhook payload." });
      return;
    }
    const secretKey = await getDecryptedKorapaySecret();
    if (!secretKey) {
      res.status(500).json({ error: "Gateway secret key is not configured." });
      return;
    }
    const isValidSig = verifyKorapayWebhookSignature(
      payload.data,
      signature,
      secretKey
    );
    if (!isValidSig) {
      await recordActivity(
        "security",
        "webhook.rejected",
        `Rejected Korapay webhook with invalid signature (event: ${String(payload.event).slice(0, 40)})`
      );
      res.status(401).json({ error: "Invalid webhook signature." });
      return;
    }
    const eventType = String(payload.event);
    const reference = String(
      payload.data.reference || payload.data.payment_reference || ""
    ).trim();
    if (!reference) {
      res.status(200).json({ received: true });
      return;
    }
    const eventDocId = `${eventType}_${reference}`.replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 120);
    const eventRef = adminDb.collection("webhook_events").doc(eventDocId);
    const alreadyProcessed = await eventRef.get();
    if (alreadyProcessed.exists) {
      res.status(200).json({ received: true, duplicate: true });
      return;
    }
    const orderDoc = await findOrderDocByReference(reference);
    if (!orderDoc) {
      res.status(200).json({ received: true, ignored: "order_not_found" });
      return;
    }
    if (eventType === "charge.success") {
      const verified = await verifyKorapayCharge(secretKey, reference);
      if (!verified.ok || verified.status !== "success") {
        await recordActivity(
          "security",
          "webhook.verify_mismatch",
          `Korapay charge.success webhook failed API re-verification for ${reference} (status: ${verified.status})`
        );
        res.status(200).json({ received: true, verified: false });
        return;
      }
      const outcome = await markOrderVerifiedPaid(orderDoc.ref, verified, "webhook");
      if (!outcome.ok) {
        await recordActivity(
          "security",
          "webhook.amount_mismatch",
          `Korapay webhook mismatch for ${reference}: ${outcome.mismatchReason}`
        );
        res.status(200).json({ received: true, verified: false });
        return;
      }
      await eventRef.set({
        reference,
        event: eventType,
        processedAt: Date.now()
      });
      res.status(200).json({ received: true, status: "paid" });
      return;
    }
    if (eventType === "charge.failed") {
      await cancelOrderFromFailedPayment(orderDoc.ref, "Korapay payment failed");
      await eventRef.set({
        reference,
        event: eventType,
        processedAt: Date.now()
      });
      res.status(200).json({ received: true, status: "cancelled" });
      return;
    }
    res.status(200).json({ received: true });
  } catch (err) {
    handleServerError(res, err, "Webhook processing error.");
  }
});
publicRouter.get("/checkout/verify", verifyRateLimit, async (req, res) => {
  const reference = String(req.query.reference || "").trim();
  if (!reference || reference.length > 120) {
    res.status(400).json({ error: "Missing or invalid payment reference." });
    return;
  }
  try {
    const orderDoc = await findOrderDocByReference(reference);
    if (!orderDoc) {
      res.status(404).json({ error: "Order not found for this reference." });
      return;
    }
    let order = { ...orderDoc.data(), id: orderDoc.id };
    const isKorapayOrder = Boolean(
      order.korapayReference || order.paymentMethod?.startsWith("Korapay")
    );
    const hasRefunds = Array.isArray(order.refunds) && order.refunds.length > 0;
    if (!order.paymentVerified && !hasRefunds && (order.status !== "Cancelled" || isKorapayOrder)) {
      const secretKey = await getDecryptedKorapaySecret();
      if (secretKey) {
        const refToVerify = order.korapayReference || order.reference || reference;
        const verified = await verifyKorapayCharge(secretKey, refToVerify);
        if (verified.ok && verified.status === "success") {
          const outcome = await markOrderVerifiedPaid(
            orderDoc.ref,
            verified,
            "redirect_verify"
          );
          if (outcome.ok && outcome.order) {
            order = outcome.order;
          } else if (!outcome.ok && outcome.mismatchReason) {
            await recordActivity(
              "security",
              "redirect.amount_mismatch",
              `Korapay redirect verification mismatch for ${reference}: ${outcome.mismatchReason}`
            );
          }
        } else if (verified.ok && (verified.status === "failed" || verified.status === "expired") && order.status !== "Cancelled") {
          await cancelOrderFromFailedPayment(
            orderDoc.ref,
            `Korapay payment ${verified.status}`
          );
          const refreshed = await orderDoc.ref.get();
          if (refreshed.exists) {
            order = { ...refreshed.data(), id: refreshed.id };
          }
        }
      }
    }
    const settings = await getPublicSettings();
    const waTarget = sanitizeDigits(settings.whatsappNumber);
    const waText = `Hi ${settings.storeName}, confirming my paid order ${order.orderNo} (${formatMoney(order.totalCents, order.currency)}).`;
    res.json({
      verified: order.paymentVerified,
      status: order.status,
      order: {
        orderNo: order.orderNo,
        reference: order.reference,
        status: order.status,
        paymentVerified: order.paymentVerified,
        paymentMethod: order.paymentMethod,
        currency: order.currency,
        subtotalCents: order.subtotalCents,
        discountCents: order.discountCents,
        promotionTitle: order.promotionTitle,
        totalCents: order.totalCents,
        customerName: order.customerName,
        ...order.deliveryAddress ? { deliveryAddress: order.deliveryAddress } : {},
        ...order.note ? { note: order.note } : {},
        items: order.items.map((i) => ({
          name: i.name,
          ...i.size ? { size: i.size } : {},
          ...i.color ? { color: i.color } : {},
          qty: i.qty,
          priceCents: i.priceCents
        })),
        createdAt: order.createdAt
      },
      whatsappUrl: waTarget ? `https://wa.me/${waTarget}?text=${encodeURIComponent(waText)}` : null
    });
  } catch (err) {
    handleServerError(res, err, "Could not verify payment status.");
  }
});
publicRouter.post("/cron/cleanup", async (req, res) => {
  const cronSecret = await getResolvedSecret("cronSecret", ["CRON_SECRET"]);
  if (cronSecret) {
    const auth = req.headers.authorization;
    if (auth !== `Bearer ${cronSecret}`) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
  }
  try {
    const released = await releaseExpiredOrders();
    res.json({ ok: true, released });
  } catch (err) {
    handleServerError(res, err, "Cleanup failed.");
  }
});
var adminClaimRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1e3,
  max: 5,
  keyPrefix: "admin-claim"
});
var adminClaimSchema = import_zod3.z.object({
  email: import_zod3.z.string().trim().email("Enter a valid admin email address.").max(160),
  password: import_zod3.z.string().min(6, "Password must be at least 6 characters.").max(128, "Password is too long.")
});
publicRouter.get("/admin-setup/status", async (_req, res) => {
  try {
    const bootstrapSnap = await adminDb.collection("settings").doc("admin_bootstrap").get();
    if (bootstrapSnap.exists && bootstrapSnap.data()?.claimed) {
      res.json({ canClaim: false, claimed: true });
      return;
    }
    const allowlist = getAdminAllowlist();
    const primaryEmail = allowlist.find((e) => e === "admin@silvwears.com") || allowlist[0] || "";
    if (!primaryEmail) {
      res.json({ canClaim: false, claimed: false });
      return;
    }
    try {
      await adminAuth.getUserByEmail(primaryEmail);
      await adminDb.collection("settings").doc("admin_bootstrap").set({
        claimed: true,
        email: primaryEmail,
        claimedAt: Date.now()
      });
      res.json({ canClaim: false, claimed: true });
    } catch (authErr) {
      const code = authErr?.code || "";
      if (code === "auth/user-not-found") {
        res.json({
          canClaim: true,
          claimed: false,
          defaultEmail: primaryEmail
        });
        return;
      }
      res.json({ canClaim: false, claimed: false });
    }
  } catch {
    res.json({ canClaim: false, claimed: false });
  }
});
publicRouter.post(
  "/admin-setup/claim",
  adminClaimRateLimit,
  async (req, res) => {
    const parsed = adminClaimSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid admin credentials."
      });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const allowlist = getAdminAllowlist();
    if (!allowlist.includes(email)) {
      res.status(401).json({
        error: "Only allowlisted administrator emails can be created here."
      });
      return;
    }
    try {
      const bootstrapRef = adminDb.collection("settings").doc("admin_bootstrap");
      const bootstrapSnap = await bootstrapRef.get();
      if (bootstrapSnap.exists && bootstrapSnap.data()?.claimed) {
        res.status(409).json({
          error: "Admin setup is already complete. Sign in with your password."
        });
        return;
      }
      try {
        await adminAuth.getUserByEmail(email);
        await bootstrapRef.set({
          claimed: true,
          email,
          claimedAt: Date.now()
        });
        res.status(409).json({
          error: "This admin account already exists in Firebase Authentication. Sign in with your password."
        });
        return;
      } catch (lookupErr) {
        const code = lookupErr?.code || "";
        if (code !== "auth/user-not-found") {
          throw lookupErr;
        }
      }
      await adminAuth.createUser({
        email,
        password: parsed.data.password,
        emailVerified: true,
        displayName: "Silv Wears Admin"
      });
      await bootstrapRef.set({
        claimed: true,
        email,
        claimedAt: Date.now()
      });
      await recordActivity(
        email,
        "admin.account_created",
        `Created primary Firebase Auth admin account (${email}) via first-run setup`
      );
      res.status(201).json({ ok: true, email });
    } catch (err) {
      handleServerError(
        res,
        err,
        "Could not create the admin account automatically."
      );
    }
  }
);
publicRouter.post(
  "/item-requests",
  itemRequestRateLimit,
  async (req, res) => {
    const parsed = createItemRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid item request."
      });
      return;
    }
    const { message, searchQuery, images } = parsed.data;
    if (!message && !searchQuery && images.length === 0) {
      res.status(400).json({
        error: "Please enter a short message or attach at least one photo."
      });
      return;
    }
    try {
      const now = Date.now();
      let id = parsed.data.id || `req-${import_crypto11.default.randomBytes(4).toString("hex")}`;
      const existingSnap = await adminDb.collection("item_requests").doc(id).get();
      if (existingSnap.exists) {
        id = `req-${import_crypto11.default.randomBytes(4).toString("hex")}`;
      }
      const docData = {
        message: message || (searchQuery ? `Looking for "${searchQuery}"` : "Looking for this item"),
        ...searchQuery ? { searchQuery } : {},
        images,
        status: "new",
        createdAt: now,
        updatedAt: now
      };
      await adminDb.collection("item_requests").doc(id).create(docData);
      const settings = await getPublicSettings();
      const siteUrl = getSiteUrl(getRequestOrigin2(req));
      const viewPath = `/request/${id}`;
      const viewUrl = `${siteUrl}${viewPath}`;
      const waTarget = sanitizeDigits(settings.whatsappNumber);
      const lines = [
        `Hi ${settings.storeName}, I couldn't find this in your store:`,
        docData.message
      ];
      if (images.length > 0) {
        lines.push(`View uploaded photos (${images.length}): ${viewUrl}`);
      } else {
        lines.push(`View request link: ${viewUrl}`);
      }
      const whatsappUrl = waTarget ? `https://wa.me/${waTarget}?text=${encodeURIComponent(lines.join("\n\n"))}` : viewUrl;
      await recordActivity(
        "shopper",
        "item_request.created",
        `New item request ${id}${images.length > 0 ? ` (${images.length} photo(s))` : ""}: "${docData.message.slice(0, 80)}"`
      );
      res.status(201).json({
        request: { id, ...docData },
        viewPath,
        viewUrl,
        whatsappUrl
      });
    } catch (err) {
      handleServerError(res, err, "Could not submit your item request.");
    }
  }
);
publicRouter.get("/item-requests/:id", async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_\-]{1,64}$/.test(id)) {
    res.status(400).json({ error: "Invalid request link." });
    return;
  }
  try {
    const snap = await adminDb.collection("item_requests").doc(id).get();
    if (!snap.exists) {
      res.status(404).json({ error: "This item request was not found or was removed." });
      return;
    }
    const data = snap.data();
    res.json({
      request: {
        id: snap.id,
        message: data.message || "",
        ...data.searchQuery ? { searchQuery: data.searchQuery } : {},
        images: Array.isArray(data.images) ? data.images : [],
        status: data.status || "new",
        createdAt: data.createdAt,
        updatedAt: data.updatedAt
      }
    });
  } catch (err) {
    handleServerError(res, err, "Could not load item request.");
  }
});
var subscribeRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1e3,
  max: 15,
  keyPrefix: "subscribe"
});
var subscribeSchema = import_zod3.z.object({
  email: import_zod3.z.string().trim().email("Please enter a valid email address.").max(160),
  name: import_zod3.z.string().trim().max(80).optional().default("")
});
publicRouter.post(
  "/subscribe",
  subscribeRateLimit,
  async (req, res) => {
    const parsed = subscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Please enter a valid email address."
      });
      return;
    }
    try {
      const email = parsed.data.email.toLowerCase();
      const name = parsed.data.name || "";
      const docId = email.replace(/[^a-zA-Z0-9._@-]/g, "_").slice(0, 120);
      const now = Date.now();
      const subRef = adminDb.collection("mail_subscribers").doc(docId);
      const existing = await subRef.get();
      const prev = existing.exists ? existing.data() : null;
      const record = {
        id: docId,
        email,
        ...name ? { name } : prev?.name ? { name: prev.name } : {},
        active: true,
        source: prev?.source || "footer",
        createdAt: prev?.createdAt || now,
        updatedAt: now
      };
      await Promise.all([
        subRef.set(record, { merge: true }),
        adminDb.collection("mail_unsubscribes").doc(docId).delete().catch(() => {
        })
      ]);
      await recordActivity(
        email,
        "mail.subscribed",
        `Customer subscribed for drop & restock notifications (${email})`
      );
      if (!prev?.active) {
        sendSubscriberWelcomeEmail(email, name).catch(() => {
        });
      }
      res.status(201).json({
        ok: true,
        subscribed: true,
        email,
        message: "You're subscribed for drops, restocks & offers."
      });
    } catch (err) {
      handleServerError(res, err, "Could not subscribe email address.");
    }
  }
);
var reviewRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1e3,
  max: 30,
  keyPrefix: "order-review"
});
var submitReviewSchema = import_zod3.z.object({
  token: import_zod3.z.string().trim().min(10).max(600),
  rating: import_zod3.z.number().int().min(1).max(5),
  comment: import_zod3.z.string().trim().max(1e3).optional().default("")
});
publicRouter.get(
  "/orders/review",
  reviewRateLimit,
  async (req, res) => {
    const token = String(req.query.token || "").trim();
    const verified = await verifyOrderReviewTokenAsync(token);
    if (!verified) {
      res.status(400).json({ error: "This review link is invalid or expired." });
      return;
    }
    try {
      const snap = await adminDb.collection("orders").doc(verified.orderId).get();
      if (!snap.exists) {
        res.status(404).json({ error: "Order not found." });
        return;
      }
      const order = snap.data();
      if (order.orderNo !== verified.orderNo) {
        res.status(400).json({ error: "This review link does not match this order." });
        return;
      }
      const firstName = (order.customerName || "").trim().split(/\s+/)[0] || "there";
      const settings = await getPublicSettings().catch(() => null);
      res.json({
        storeName: settings?.storeName || "Silv Wears",
        orderNo: order.orderNo,
        customerFirstName: firstName,
        items: (order.items || []).map((i) => ({
          name: i.name,
          ...i.size ? { size: i.size } : {},
          ...i.color ? { color: i.color } : {},
          qty: i.qty
        })),
        createdAt: order.createdAt,
        rating: typeof order.rating === "number" ? order.rating : null,
        reviewComment: order.reviewComment || "",
        reviewedAt: order.reviewedAt || null
      });
    } catch (err) {
      handleServerError(res, err, "Could not load order review details.");
    }
  }
);
publicRouter.post(
  "/orders/review",
  reviewRateLimit,
  async (req, res) => {
    const parsed = submitReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid rating submission."
      });
      return;
    }
    const verified = await verifyOrderReviewTokenAsync(parsed.data.token);
    if (!verified) {
      res.status(400).json({ error: "This review link is invalid or expired." });
      return;
    }
    try {
      const orderRef = adminDb.collection("orders").doc(verified.orderId);
      const snap = await orderRef.get();
      if (!snap.exists) {
        res.status(404).json({ error: "Order not found." });
        return;
      }
      const order = snap.data();
      if (order.orderNo !== verified.orderNo) {
        res.status(400).json({ error: "Review link mismatch." });
        return;
      }
      const now = Date.now();
      const reviewComment = parsed.data.comment.trim();
      await orderRef.update({
        rating: parsed.data.rating,
        reviewComment,
        reviewedAt: now,
        updatedAt: now
      });
      await recordActivity(
        order.customerName || verified.email,
        "order.reviewed",
        `${order.orderNo} rated ${parsed.data.rating}/5 \u2605${reviewComment ? ` \u2014 "${reviewComment.slice(0, 120)}"` : ""}`
      );
      res.json({
        ok: true,
        orderNo: order.orderNo,
        rating: parsed.data.rating,
        reviewComment,
        reviewedAt: now
      });
    } catch (err) {
      handleServerError(res, err, "Could not save your rating.");
    }
  }
);
function foldVcardLine(line) {
  if (line.length <= 75) return line;
  const parts = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) {
    parts.push(` ${line.slice(i, i + 74)}`);
  }
  return parts.join("\r\n");
}
function readBrandLogoBase64() {
  const candidates = [
    import_path4.default.resolve(process.cwd(), "public", "pwa", "store-192.png"),
    import_path4.default.resolve(process.cwd(), "dist", "pwa", "store-192.png"),
    import_path4.default.resolve(process.cwd(), "public", "favicon-192x192.png"),
    import_path4.default.resolve(process.cwd(), "dist", "favicon-192x192.png")
  ];
  for (const filePath of candidates) {
    try {
      if (import_fs4.default.existsSync(filePath)) {
        return import_fs4.default.readFileSync(filePath).toString("base64");
      }
    } catch {
    }
  }
  return null;
}
publicRouter.get("/contact.vcf", async (_req, res) => {
  try {
    const settings = await getPublicSettings().catch(() => DEFAULT_SETTINGS);
    const storeName = (settings.storeName || "Silv Wears").replace(/[\r\n;]/g, " ").trim();
    const waDigits = sanitizeDigits(settings.whatsappNumber || "");
    const logoB64 = readBrandLogoBase64();
    const lines = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      `FN:${storeName} Support`,
      `N:${storeName};Support;;;`,
      `ORG:${storeName}`,
      "TITLE:Customer Support",
      `EMAIL;TYPE=INTERNET,WORK:${SUPPORT_EMAIL}`,
      `URL:${PUBLIC_ORIGIN}`
    ];
    if (waDigits.length >= 7) {
      lines.push(`TEL;TYPE=CELL:+${waDigits}`);
    }
    if (logoB64) {
      lines.push(foldVcardLine(`PHOTO;ENCODING=b;TYPE=PNG:${logoB64}`));
    }
    lines.push(
      `NOTE:Official ${storeName} customer support (${SUPPORT_EMAIL})`,
      "END:VCARD"
    );
    const vcard = `${lines.join("\r\n")}\r
`;
    res.status(200).setHeader("Content-Type", "text/vcard; charset=utf-8").setHeader(
      "Content-Disposition",
      'attachment; filename="silv-wears-support.vcf"'
    ).setHeader("Cache-Control", "public, max-age=300").send(vcard);
  } catch (err) {
    handleServerError(res, err, "Could not generate contact card.");
  }
});

// server/app.ts
var FALLBACK_BIMI_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg version="1.2" baseProfile="tiny-ps" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <title>Silv Wears</title>
  <rect width="64" height="64" fill="#1B2140"/>
  <path d="M25 24V19a7 7 0 0 1 14 0V24" fill="none" stroke="#E6EAF5" stroke-width="4" stroke-linecap="round"/>
  <path d="M14 23H50L53 54H11Z" fill="#F4F6FB" stroke="#F4F6FB" stroke-width="2" stroke-linejoin="round"/>
  <g fill="none" stroke="#1B2140" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">
    <path d="M29 33C29 29.500 19 29.500 19 34.500C19 39.500 29 38.500 29 43.500C29 48 19 48 19 44.500"/>
    <path d="M32 31L36 47L39.500 36L43 47L47 31"/>
  </g>
</svg>
`;
function createApiApp() {
  const app = (0, import_express5.default)();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(securityHeaders);
  const captureRawBodyVerify = (req, _res, buf) => {
    req.rawBody = buf;
  };
  app.use(
    ["/api/webhooks/korapay", "/api/inbound-email", "/api/webhooks/resend"],
    import_express5.default.json({
      limit: "2mb",
      verify: captureRawBodyVerify
    })
  );
  app.use(
    ["/api/admin/synthesize", "/api/admin/mail"],
    import_express5.default.json({ limit: "8mb" })
  );
  app.use(import_express5.default.json({ limit: "1mb" }));
  app.get("/bimi-logo.svg", (_req, res) => {
    const candidates = [
      import_path5.default.resolve(process.cwd(), "public", "bimi-logo.svg"),
      import_path5.default.resolve(process.cwd(), "dist", "bimi-logo.svg")
    ];
    let svgContent = FALLBACK_BIMI_SVG;
    for (const filePath of candidates) {
      try {
        if (import_fs5.default.existsSync(filePath)) {
          svgContent = import_fs5.default.readFileSync(filePath, "utf8");
          break;
        }
      } catch {
      }
    }
    res.status(200).setHeader("Content-Type", "image/svg+xml; charset=utf-8").setHeader("Access-Control-Allow-Origin", "*").setHeader("Cache-Control", "public, max-age=86400").send(svgContent);
  });
  app.get(["/manifest.webmanifest", "/api/manifest"], (req, res) => {
    const host = resolveRequestHost(req);
    const manifest = buildManifestJson(host);
    res.status(200).setHeader("Content-Type", "application/manifest+json; charset=utf-8").setHeader("Cache-Control", "public, max-age=120").send(JSON.stringify(manifest, null, 2));
  });
  app.get(
    ["/product/:slug", "/api/index", "/api/product-og"],
    async (req, res, next) => {
      const isVercelOrProd = Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";
      const slug = String(
        req.params.slug || req.query.ogProduct || req.query.slug || ""
      ).trim();
      if (!slug) {
        next();
        return;
      }
      if (!isVercelOrProd && req.path.startsWith("/product/")) {
        next();
        return;
      }
      try {
        const host = resolveRequestHost(req);
        const origin = getPublicOrigin(req);
        const meta = await buildProductOgMeta(slug, origin);
        const template = readBaseHtmlTemplate();
        const withOg = template ? injectOgMetaIntoHtml(template, meta) : renderFallbackOgHtml(meta);
        const html = injectHostPwaTagsIntoHtml(withOg, host);
        res.status(200).setHeader("Content-Type", "text/html; charset=utf-8").setHeader(
          "Cache-Control",
          "public, max-age=60, s-maxage=300, stale-while-revalidate=600"
        ).send(html);
      } catch {
        next();
      }
    }
  );
  app.get("/api/health", (_req, res) => {
    const firebaseError = getFirebaseInitError();
    res.json({
      ok: true,
      service: "silv-wears",
      firebaseConfigured: !firebaseError,
      ...firebaseError ? { firebaseError } : {}
    });
  });
  app.use("/api", mailWebhookRouter);
  app.use("/api/admin/mail", mailAdminRouter);
  app.use("/api", publicRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });
  app.get("*", (req, res, next) => {
    const isVercelOrProd = Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";
    if (!isVercelOrProd) {
      next();
      return;
    }
    const template = readBaseHtmlTemplate();
    if (!template) {
      next();
      return;
    }
    const host = resolveRequestHost(req);
    const html = injectHostPwaTagsIntoHtml(template, host);
    res.status(200).setHeader("Content-Type", "text/html; charset=utf-8").setHeader("Cache-Control", "no-cache, must-revalidate").send(html);
  });
  return app;
}

// server/vercelEntry.ts
var cachedApp2 = null;
function handler(req, res) {
  if (!cachedApp2) {
    cachedApp2 = createApiApp();
  }
  return cachedApp2(req, res);
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  registerWebPushLoader
});
