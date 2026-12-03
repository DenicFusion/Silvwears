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
  default: () => handler
});
module.exports = __toCommonJS(vercelEntry_exports);

// server/app.ts
var import_config = require("dotenv/config");
var import_express3 = __toESM(require("express"), 1);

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
    "img-src 'self' data: blob: https://res.cloudinary.com https://firebasestorage.googleapis.com https://*.googleusercontent.com https://storage.googleapis.com",
    "connect-src 'self' https://api.cloudinary.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://api.korapay.com https://*.firebaseapp.com https://apis.google.com",
    "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://checkout.korapay.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://checkout.korapay.com"
  ].join("; ");
  res.setHeader("Content-Security-Policy", csp);
  if (req.path.startsWith("/admin") || req.path.startsWith("/api/admin")) {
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
async function requireAdmin(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: "Missing authentication token." });
      return;
    }
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || "").toLowerCase();
    const allowlist = getAdminAllowlist();
    if (!email || !allowlist.includes(email)) {
      res.status(401).json({
        error: "Access denied. This account is not authorized as a store administrator.",
        code: "ADMIN_FORBIDDEN"
      });
      return;
    }
    const signInProvider = decoded.firebase?.sign_in_provider;
    if (signInProvider && signInProvider !== "password" && !decoded.email_verified) {
      res.status(401).json({
        error: "Email verification is required for administrator access.",
        code: "EMAIL_UNVERIFIED"
      });
      return;
    }
    req.adminEmail = email;
    req.adminUid = decoded.uid;
    next();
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

// server/routes/adminRoutes.ts
var import_crypto3 = __toESM(require("crypto"), 1);
var import_fs2 = __toESM(require("fs"), 1);
var import_path2 = __toESM(require("path"), 1);
var import_express = require("express");
var import_zod = require("zod");

// src/shared/defaults.ts
var DEFAULT_CATEGORIES = ["Women", "Men", "Kids", "Accessories"];
var SIZE_TYPE_DEFAULTS = {
  clothing: ["XS", "S", "M", "L", "XL"],
  shoes: ["36", "37", "38", "39", "40", "41", "42", "43", "44", "45"],
  none: []
};
function slugifyProductName(input) {
  return String(input || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}
function getProductSizes(product) {
  if (product.sizeType === "none") {
    return [];
  }
  if (Array.isArray(product.sizes)) {
    return product.sizes.map((s) => s.trim()).filter(Boolean);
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
var DEFAULT_SETTINGS = {
  storeName: "Silv Wears",
  currency: "NGN",
  categories: DEFAULT_CATEGORIES,
  whatsappEnabled: true,
  whatsappNumber: "2348000000000",
  korapayEnabled: true,
  korapayMode: "test",
  korapayPublicKey: "",
  lowStockThreshold: 3,
  defaultMarkupPercent: 50,
  aiTone: DEFAULT_AI_TONE,
  knownBrands: [],
  aboutBgImage: "",
  welcomeModal: DEFAULT_WELCOME_MODAL,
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

// src/shared/types.ts
function getImageUrl(entry) {
  if (!entry) return "";
  return typeof entry === "string" ? entry : entry.url || "";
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
function sanitizeDigits(input) {
  return String(input || "").replace(/[^0-9]/g, "");
}
function sanitizeCategoryName(input) {
  return String(input || "").replace(/["'<>|]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
}

// server/gemini.ts
var import_genai = require("@google/genai");
var FALLBACK_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-4-hydrogen"
];
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set on the server.");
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
async function synthesizeProductFromImage(input) {
  const ai = getGeminiClient();
  const preferredModel = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const modelQueue = Array.from(/* @__PURE__ */ new Set([preferredModel, ...FALLBACK_MODELS]));
  const cats = input.categories.slice(0, 50).map((c) => sanitizeCategoryName(c)).filter(Boolean);
  const known = input.brands.slice(0, 100).map(String).filter(Boolean);
  const prompt = `You are a product copywriter for a clothing and accessories store. Look at the product photo and fill in the listing.
Rules:
- name: a refined, appealing product title (max 8 words). No brand in the title unless it is clearly visible on the item.
- short_name: a crisp short label for product cards, 2 to 4 words and at most 28 characters (no brand unless essential).
- brand: only if a logo or label is clearly visible; otherwise an empty string. If it matches one of these known brands, use that exact spelling: ${known.join(", ") || "(none)"}.
- category: pick the best fit from the store's current categories (${cats.join(", ") || "Women, Men, Kids, Accessories"}). If nothing in that list fits the item well, return a new short category name (1 to 2 words, singular, Title Case, like "Hoodie" or "Wrist Watch").
- description: a crisp promotional blurb of 10 to 20 words, in this tone: ${input.tone || "warm and confident"}. Plain text, no emojis, no hype claims you cannot see in the photo.
- base_price: your estimate of the raw cost / market value as a number in ${input.currency || "NGN"}. It is only a starting point for the owner to review.
- size_type: "clothing", "shoes" or "none". sizes: sensible default sizes for that type (empty array for none).`;
  const requestConfig = {
    responseMimeType: "application/json",
    responseSchema: {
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
        "sizes"
      ]
    }
  };
  const contents = {
    parts: [
      { text: prompt },
      {
        inlineData: {
          mimeType: input.mimeType,
          data: input.imageBase64
        }
      }
    ]
  };
  let responseText = "";
  let lastError = null;
  for (let i = 0; i < modelQueue.length; i++) {
    const model = modelQueue[i];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents,
          config: requestConfig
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
          await sleep(600);
        }
      }
    }
    if (responseText) break;
  }
  if (!responseText) {
    throw lastError || new Error("Empty response from Gemini. Please try again.");
  }
  const parsed = JSON.parse(responseText);
  const sizeType = parsed.size_type === "clothing" || parsed.size_type === "shoes" || parsed.size_type === "none" ? parsed.size_type : "none";
  const rawName = String(parsed.name || "").trim().slice(0, 120);
  const rawShortName = String(parsed.short_name || "").replace(/[<>|]/g, "").trim().slice(0, 28);
  const rawCategory = toTitleCaseCategory(String(parsed.category || ""));
  const matchedExisting = cats.find(
    (c) => c.toLowerCase() === rawCategory.toLowerCase()
  );
  return {
    name: rawName,
    short_name: rawShortName,
    brand: String(parsed.brand || "").trim().slice(0, 80),
    category: matchedExisting || rawCategory || cats[0] || "Women",
    description: String(parsed.description || "").trim().slice(0, 2e3),
    base_price: typeof parsed.base_price === "number" && Number.isFinite(parsed.base_price) ? Math.max(0, parsed.base_price) : 0,
    size_type: sizeType,
    sizes: Array.isArray(parsed.sizes) ? parsed.sizes.map((s) => String(s).trim()).filter(Boolean).slice(0, 20) : []
  };
}

// server/korapay.ts
var KORAPAY_API_BASE = "https://api.korapay.com";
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
      currency: "",
      rawMessage: json?.message || `Korapay verification returned HTTP ${res.status}`
    };
  }
  const d = json.data;
  const amountVal = Number(d.amount_paid ?? d.amount ?? 0);
  return {
    ok: true,
    status: String(d.status || "").toLowerCase(),
    reference: String(d.reference || reference),
    amountMajor: Number.isFinite(amountVal) ? amountVal : 0,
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
          Authorization: `Bearer ${secretKey}`,
          Accept: "application/json"
        },
        signal: AbortSignal.timeout(1e4)
      }
    );
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        message: "Authentication failed. Check your Korapay secret key and mode."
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
      message: `Korapay returned unexpected status (${res.status}).`
    };
  } catch {
    return {
      ok: false,
      message: "Could not reach Korapay API. Check network connectivity."
    };
  }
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
  const prefixMatch = trimmed.match(/^(sk_(?:live|test)_)/i);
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
    categories: normalizeCategoryList(data.categories),
    aboutBgImage: typeof data.aboutBgImage === "string" ? data.aboutBgImage : "",
    welcomeModal: {
      ...DEFAULT_WELCOME_MODAL,
      ...data.welcomeModal && typeof data.welcomeModal === "object" ? data.welcomeModal : {}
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
  return {
    hasSecretKey: Boolean(data?.korapaySecretCiphertext),
    secretKeyMasked: typeof data?.korapaySecretMasked === "string" ? data.korapaySecretMasked : null,
    updatedAt: typeof data?.updatedAt === "number" ? data.updatedAt : null,
    usingEphemeralEncryptionKey: isUsingEphemeralEncryptionKey(),
    webhookUrl
  };
}
async function saveKorapaySecretKey(rawSecretKey, adminEmail) {
  const encrypted = encryptSecret(rawSecretKey.trim());
  const masked = maskSecretKey(rawSecretKey.trim());
  await adminDb.collection("settings").doc("secrets").set(
    {
      korapaySecretCiphertext: encrypted.ciphertext,
      korapaySecretIv: encrypted.iv,
      korapaySecretAuthTag: encrypted.authTag,
      korapaySecretMasked: masked,
      updatedAt: Date.now(),
      updatedBy: adminEmail
    },
    { merge: true }
  );
  await recordActivity(
    adminEmail,
    "settings.korapay_key",
    `Updated Korapay secret key (${masked})`
  );
  return masked;
}
async function getDecryptedKorapaySecret() {
  const snap = await adminDb.collection("settings").doc("secrets").get();
  if (!snap.exists) return null;
  const data = snap.data();
  if (!data.korapaySecretCiphertext || !data.korapaySecretIv || !data.korapaySecretAuthTag) {
    return null;
  }
  try {
    return decryptSecret({
      ciphertext: data.korapaySecretCiphertext,
      iv: data.korapaySecretIv,
      authTag: data.korapaySecretAuthTag
    });
  } catch {
    return null;
  }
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
async function releaseExpiredOrders() {
  const now = Date.now();
  const snap = await adminDb.collection("orders").where("status", "==", "New").limit(50).get();
  let releasedCount = 0;
  for (const docSnap of snap.docs) {
    const order = docSnap.data();
    if (!order.expiresAt || order.expiresAt > now || !order.stockReserved || order.stockReleased || order.paymentVerified) {
      continue;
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
  const envUrl = process.env.SITE_URL?.trim() || process.env.VITE_SITE_URL?.trim() || process.env.APP_URL?.trim();
  if (envUrl && envUrl !== "MY_APP_URL") {
    return envUrl.replace(/\/+$/, "");
  }
  if (reqOrigin) {
    return reqOrigin.replace(/\/+$/, "");
  }
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || process.env.VERCEL_URL?.trim();
  if (vercelHost) {
    return `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return "http://localhost:3000";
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
    const [settings, secretSummary, products, orders, expenses, logs, promotions] = await Promise.all([
      getPublicSettings(),
      getSecretSummary(webhookUrl),
      listProducts(),
      listOrders(1e3),
      listExpenses(500),
      listActivityLogs(200),
      listPromotions()
    ]);
    res.json({
      adminEmail: req.adminEmail,
      settings,
      secretSummary,
      products,
      orders,
      expenses,
      logs,
      promotions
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
  sizes: import_zod.z.array(import_zod.z.string().trim().min(1).max(32)).max(20).nullable().optional()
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
    const id = `sw-${import_crypto3.default.randomBytes(5).toString("hex")}`;
    const [existing, settings] = await Promise.all([
      listProducts(),
      getPublicSettings()
    ]);
    const minSort = existing.reduce((m, p) => Math.min(m, p.sortOrder ?? 0), 0);
    const cleanSizes = Array.isArray(parsed.data.sizes) && parsed.data.sizes.length > 0 ? Array.from(new Set(parsed.data.sizes)) : void 0;
    const slug = buildUniqueSlug(parsed.data.slug, parsed.data.name, existing, id);
    const cleanCat = sanitizeCategoryName(parsed.data.cat);
    const matchedCat = settings.categories.find(
      (c) => c.toLowerCase() === cleanCat.toLowerCase()
    );
    const finalCat = matchedCat || cleanCat;
    if (!matchedCat && finalCat) {
      await adminDb.collection("settings").doc("public").set(
        {
          categories: [...settings.categories, finalCat],
          updatedAt: now
        },
        { merge: true }
      );
    }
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
      sortOrder: minSort - 1,
      createdAt: now,
      updatedAt: now
    };
    await adminDb.collection("products").doc(id).set(product);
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
      if (Array.isArray(incomingSizes) && incomingSizes.length > 0) {
        updated.sizes = Array.from(new Set(incomingSizes));
      } else {
        delete updated.sizes;
      }
    }
    await docRef.set(updated);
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
    const id = `promo-${import_crypto3.default.randomBytes(5).toString("hex")}`;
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
      const reference = `${orderNo}-MAN-${import_crypto3.default.randomBytes(3).toString("hex").toUpperCase()}`;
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
        orderItems.push({
          productId: pSnap.id,
          name: prod.name,
          ...cleanSize ? { size: cleanSize } : {},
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
        id: `ref-${import_crypto3.default.randomBytes(4).toString("hex")}`,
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
var publicSettingsSchema = import_zod.z.object({
  storeName: import_zod.z.string().trim().min(1).max(80).optional(),
  currency: import_zod.z.enum(SUPPORTED_CURRENCIES).optional(),
  categories: import_zod.z.array(categoryNameSchema).min(1).max(60).optional(),
  whatsappEnabled: import_zod.z.boolean().optional(),
  whatsappNumber: import_zod.z.string().trim().max(32).optional(),
  korapayEnabled: import_zod.z.boolean().optional(),
  korapayMode: import_zod.z.enum(["test", "live"]).optional(),
  korapayPublicKey: import_zod.z.string().trim().max(200).optional(),
  lowStockThreshold: import_zod.z.number().int().min(0).max(500).optional(),
  defaultMarkupPercent: import_zod.z.number().min(0).max(1e4).optional(),
  aiTone: import_zod.z.string().trim().max(400).optional(),
  knownBrands: import_zod.z.array(import_zod.z.string().trim().min(1).max(60)).max(100).optional(),
  aboutBgImage: httpUrlSchema.optional().or(import_zod.z.literal("")),
  welcomeModal: welcomeModalSchema.optional(),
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
      aboutBgImage: d.aboutBgImage !== void 0 ? d.aboutBgImage : current.aboutBgImage || "",
      welcomeModal: d.welcomeModal !== void 0 ? {
        enabled: d.welcomeModal.enabled,
        title: d.welcomeModal.title,
        message: d.welcomeModal.message,
        buttonText: d.welcomeModal.buttonText || "Start shopping",
        image: d.welcomeModal.image || ""
      } : current.welcomeModal,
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
var synthesizeRateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1e3,
  max: 25,
  keyPrefix: "ai-synthesize"
});
var synthesizeSchema = import_zod.z.object({
  image: import_zod.z.string().max(65e5).optional(),
  imageUrl: import_zod.z.string().trim().max(1500).optional(),
  mime: import_zod.z.enum(["image/jpeg", "image/png", "image/webp"]).optional().default("image/jpeg"),
  brands: import_zod.z.array(import_zod.z.string().trim().max(80)).max(100).optional(),
  categories: import_zod.z.array(import_zod.z.string().trim().max(60)).max(60).optional(),
  tone: import_zod.z.string().trim().max(400).optional(),
  currency: import_zod.z.string().trim().max(12).optional()
});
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
    let imageBase64 = "";
    let mimeType = input.mime;
    try {
      if (input.image && input.image.trim().length > 20) {
        const raw = input.image.trim();
        const dataUrlMatch = raw.match(
          /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/
        );
        if (dataUrlMatch) {
          mimeType = dataUrlMatch[1];
          imageBase64 = dataUrlMatch[2].replace(/\s+/g, "");
        } else {
          imageBase64 = raw.replace(/\s+/g, "");
        }
      } else if (input.imageUrl) {
        const url = input.imageUrl;
        const localAssetMatch = url.match(
          /^\/src\/assets\/images\/([a-zA-Z0-9_\-.]+)$/
        );
        if (localAssetMatch) {
          const fileName = localAssetMatch[1];
          const candidates = [
            import_path2.default.resolve(process.cwd(), "src/assets/images", fileName),
            import_path2.default.resolve(process.cwd(), "dist/src/assets/images", fileName)
          ];
          const found = candidates.find((p) => import_fs2.default.existsSync(p));
          if (!found) {
            res.status(400).json({ error: "Could not locate product image on server." });
            return;
          }
          const buf = import_fs2.default.readFileSync(found);
          imageBase64 = buf.toString("base64");
          mimeType = fileName.endsWith(".png") ? "image/png" : fileName.endsWith(".webp") ? "image/webp" : "image/jpeg";
        } else if (url.startsWith("https://res.cloudinary.com/") || url.startsWith("https://firebasestorage.googleapis.com/") || url.startsWith("https://storage.googleapis.com/")) {
          const imgRes = await fetch(url);
          if (!imgRes.ok) {
            res.status(400).json({ error: "Could not load stored product photo for analysis." });
            return;
          }
          const ct = (imgRes.headers.get("content-type") || "").toLowerCase();
          if (ct.includes("png")) mimeType = "image/png";
          else if (ct.includes("webp")) mimeType = "image/webp";
          else mimeType = "image/jpeg";
          const buf = Buffer.from(await imgRes.arrayBuffer());
          if (buf.length > 5 * 1024 * 1024) {
            res.status(413).json({ error: "Image is too large for AI analysis." });
            return;
          }
          imageBase64 = buf.toString("base64");
        } else {
          res.status(400).json({
            error: "Upload a product image first, then tap AI Synthesize."
          });
          return;
        }
      } else {
        res.status(400).json({
          error: "Upload a product image first, then tap AI Synthesize."
        });
        return;
      }
      const settings = await getPublicSettings();
      const result = await synthesizeProductFromImage({
        imageBase64,
        mimeType,
        brands: input.brands ?? settings.knownBrands ?? [],
        categories: input.categories && input.categories.length > 0 ? input.categories : settings.categories,
        tone: input.tone || settings.aiTone || DEFAULT_AI_TONE,
        currency: input.currency || settings.currency || "NGN"
      });
      await recordActivity(
        req.adminEmail,
        "product.ai_synthesized",
        `AI synthesized listing details for "${result.name || "product"}" (${result.category})`
      );
      res.json(result);
    } catch (err) {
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
          error: "GEMINI_API_KEY is not configured on the server."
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
          error: "Gemini API key was rejected. Check GEMINI_API_KEY in your server environment."
        });
        return;
      }
      res.status(502).json({
        error: msg || "Could not analyze the product image. Try again."
      });
    }
  }
);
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
          o.items.map((i) => `${i.qty} x ${i.name}${i.size ? ` (Size: ${i.size})` : ""}`).join("; "),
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
        ["ID", "Name", "Category", "Sizes", "Price", "Cost", "Stock", "Sold Out", "Photos"],
        ...products.map((p) => [
          p.id,
          p.name,
          p.cat,
          Array.isArray(p.sizes) && p.sizes.length > 0 ? p.sizes.join(" ") : "None",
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
      const backup = {
        exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
        exportedBy: req.adminEmail,
        settings,
        promotions,
        products,
        orders,
        expenses,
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

// server/routes/publicRoutes.ts
var import_crypto4 = __toESM(require("crypto"), 1);
var import_express2 = require("express");
var import_zod2 = require("zod");
var publicRouter = (0, import_express2.Router)();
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
var createOrderSchema = import_zod2.z.object({
  channel: import_zod2.z.enum(["korapay", "whatsapp"]),
  customerName: import_zod2.z.string().trim().min(2, "Please enter your name").max(120),
  customerEmail: import_zod2.z.string().trim().email("Please enter a valid email address").max(160),
  customerPhone: import_zod2.z.string().trim().min(7, "Please enter a valid phone number").max(32),
  note: import_zod2.z.string().trim().max(500).optional().default(""),
  items: import_zod2.z.array(
    import_zod2.z.object({
      productId: import_zod2.z.string().trim().min(1).max(64),
      size: import_zod2.z.string().trim().max(32).optional(),
      qty: import_zod2.z.number().int().min(1).max(50)
    })
  ).min(1, "Your cart is empty").max(50)
});
function buildWhatsAppReceipt(storeName, order) {
  const lines = order.items.map((item) => {
    const sizeSuffix = item.size ? ` (Size: ${item.size})` : "";
    return `${item.qty} x ${item.name}${sizeSuffix} (${formatMoney(item.priceCents * item.qty, order.currency)})`;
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
  if (order.note) {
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
    const [settings, products, promotions] = await Promise.all([
      getPublicSettings(),
      listProducts(),
      listActivePromotions()
    ]);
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
      const key = cleanSize ? `${item.productId}::${cleanSize}` : item.productId;
      const existing = lineMap.get(key);
      if (existing) {
        existing.qty += item.qty;
      } else {
        lineMap.set(key, {
          productId: item.productId,
          ...cleanSize ? { size: cleanSize } : {},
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
      const reference = `${orderNo}-${import_crypto4.default.randomBytes(4).toString("hex").toUpperCase()}`;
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
        const priceCents = Math.max(0, Math.round(prod.priceCents));
        const costCents = Math.max(0, Math.round(prod.costCents || 0));
        orderItems.push({
          productId: pSnap.id,
          name: prod.name,
          ...reqItem.size ? { size: reqItem.size } : {},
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
    if (err instanceof Error && err.message.includes("Please choose a size")) {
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
async function markOrderVerifiedPaid(orderRef, verified, source) {
  const result = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) {
      return { ok: false, mismatchReason: "Order not found." };
    }
    const order = { ...snap.data(), id: snap.id };
    if (order.paymentVerified && order.status !== "Cancelled") {
      return { ok: true, order };
    }
    const paidCents = Math.round(verified.amountMajor * 100);
    if (verified.reference !== order.reference) {
      return { ok: false, mismatchReason: "Payment reference mismatch." };
    }
    if (paidCents !== order.totalCents) {
      return { ok: false, mismatchReason: "Payment amount mismatch." };
    }
    if (verified.currency.toUpperCase() !== order.currency.toUpperCase()) {
      return { ok: false, mismatchReason: "Payment currency mismatch." };
    }
    const now = Date.now();
    const updated = {
      status: order.status === "New" ? "Paid" : order.status,
      paymentVerified: true,
      paymentMethod: verified.paymentMethod ? `Korapay (${verified.paymentMethod})` : "Korapay",
      korapayReference: verified.reference,
      korapayChannel: verified.paymentMethod || "korapay",
      expiresAt: null,
      updatedAt: now
    };
    tx.update(orderRef, updated);
    return { ok: true, order: { ...order, ...updated }, newlyPaid: true };
  });
  if (result.ok && result.newlyPaid && result.order) {
    await recordActivity(
      "korapay",
      `payment.verified.${source}`,
      `${result.order.orderNo} verified PAID via Korapay (${formatMoney(result.order.totalCents, result.order.currency)}, ref: ${verified.reference})`
    );
  }
  return result;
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
    const orderQuery = await adminDb.collection("orders").where("reference", "==", reference).limit(1).get();
    if (orderQuery.empty) {
      res.status(200).json({ received: true, ignored: "order_not_found" });
      return;
    }
    const orderDoc = orderQuery.docs[0];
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
    const orderQuery = await adminDb.collection("orders").where("reference", "==", reference).limit(1).get();
    if (orderQuery.empty) {
      res.status(404).json({ error: "Order not found for this reference." });
      return;
    }
    const orderDoc = orderQuery.docs[0];
    let order = { ...orderDoc.data(), id: orderDoc.id };
    if (!order.paymentVerified && order.status !== "Cancelled") {
      const secretKey = await getDecryptedKorapaySecret();
      if (secretKey) {
        const verified = await verifyKorapayCharge(secretKey, reference);
        if (verified.ok && verified.status === "success") {
          const outcome = await markOrderVerifiedPaid(
            orderDoc.ref,
            verified,
            "redirect_verify"
          );
          if (outcome.ok && outcome.order) {
            order = outcome.order;
          }
        } else if (verified.ok && (verified.status === "failed" || verified.status === "expired")) {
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
        items: order.items.map((i) => ({
          name: i.name,
          ...i.size ? { size: i.size } : {},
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
  const cronSecret = process.env.CRON_SECRET?.trim();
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
var adminClaimSchema = import_zod2.z.object({
  email: import_zod2.z.string().trim().email("Enter a valid admin email address.").max(160),
  password: import_zod2.z.string().min(6, "Password must be at least 6 characters.").max(128, "Password is too long.")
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

// server/app.ts
function createApiApp() {
  const app = (0, import_express3.default)();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(
    "/api/webhooks/korapay",
    import_express3.default.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      }
    })
  );
  app.use("/api/admin/synthesize", import_express3.default.json({ limit: "8mb" }));
  app.use(import_express3.default.json({ limit: "1mb" }));
  app.get("/api/health", (_req, res) => {
    const firebaseError = getFirebaseInitError();
    res.json({
      ok: true,
      service: "silv-wears",
      firebaseConfigured: !firebaseError,
      ...firebaseError ? { firebaseError } : {}
    });
  });
  app.use("/api", publicRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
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
