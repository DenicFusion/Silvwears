# Silv Wears — Deployment & Verification Guide

## 1. AI Studio Preview Setup (Your Owned Firebase Project: `desl-store`)

Because server-side Firestore operations run via `firebase-admin` using Application Default Credentials in AI Studio preview:

1. **Grant IAM Role to the Preview Service Account**:
   - Open [Google Cloud Console → IAM](https://console.cloud.google.com/iam-admin/iam?project=desl-store).
   - Click **Grant Access** and add principal:
     `ais-sandbox@ais-europe-west1-267b82424c7c4.iam.gserviceaccount.com`
   - Assign **only** the required least-privilege role:
     - `Cloud Datastore User` (`roles/datastore.user`) — required for server-side Firestore reads/writes.
   - *(Note: This service account is shared by your AI Studio preview apps and covers preview only. You can revoke it in IAM at any time.)*
2. **Enable Email/Password Auth & Create the Admin User**:
   - Open [Firebase Console → Authentication → Sign-in method](https://console.firebase.google.com/project/desl-store/authentication/providers).
   - Enable **Email/Password** (leave "Email link" disabled).
   - Go to **Authentication → Users** → **Add user**:
     - Email: `admin@silvwears.com`
     - Password: set your chosen admin password (e.g., `Admin@123`, and change it to a strong passphrase before going live).
3. **Configure Cloudinary Unsigned Uploads**:
   - Set `VITE_CLOUDINARY_CLOUD_NAME` and `VITE_CLOUDINARY_UPLOAD_PRESET` in `.env` / Vercel Environment Variables (configure an unsigned upload preset in Cloudinary restricted to image formats, max file size, and folder `silvwears/products`).
4. **Configure Secrets in AI Studio**:
   - Set `ENCRYPTION_KEY` (generate 64 hex chars via `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - Set `ADMIN_EMAILS="admin@silvwears.com,samdenic01@gmail.com"`

---

## 2. Step-by-Step External Production Deployment (Vercel / Cloud Run)

`vercel.json` and `api/index.ts` are pre-configured so Vercel serves the Vite storefront from `dist/` and routes every `/api/*` request to the Express serverless function automatically.

1. **Firebase Project & Service Account**:
   - In Firebase Console (`desl-store`) → **Project Settings → Service Accounts** → click **Generate new private key** to download your service account JSON (never commit this JSON to git).
   - In Firebase Console (`desl-store`) → **Authentication → Settings → Authorized domains**, add your Vercel domain (e.g., `silvwears.vercel.app`) so `/admin` sign-in works on Vercel.
   - Deploy `firestore.rules` (already denies all direct client access) via `firebase deploy --only firestore:rules`.
2. **Vercel Environment Variables** (Vercel Project → **Settings → Environment Variables**, then **Redeploy**):
   - **Required**:
     - `FIREBASE_SERVICE_ACCOUNT`: single-line JSON string (or base64-encoded JSON) of the downloaded Firebase service account key.
     - `VITE_CLOUDINARY_CLOUD_NAME`: your Cloudinary cloud name.
     - `VITE_CLOUDINARY_UPLOAD_PRESET`: your unsigned Cloudinary upload preset name.
   - **Everything else is configured automatically** (Firebase Web config & database ID are bundled from `firebase-applet-config.json`, `ADMIN_EMAILS` defaults to `admin@silvwears.com,samdenic01@gmail.com`, `SITE_URL` auto-detects your Vercel domain, and the Korapay vault key is automatically derived from `FIREBASE_SERVICE_ACCOUNT`). Optional overrides: `ENCRYPTION_KEY`, `ADMIN_EMAILS`, `SITE_URL`, `CRON_SECRET`, `GEMINI_API_KEY`.
3. **Deploy**:
   - **Vercel**: Push/sync to GitHub — Vercel automatically reads `vercel.json` (`npm run build` → `dist/` + `api/index.ts` serverless API).
   - **Cloud Run / Node host**: Build with `npm run build` and start with `npm run start` (`tsx server.ts`).
   - Optionally call `POST https://your-domain/api/cron/cleanup` with header `Authorization: Bearer <CRON_SECRET>` to release expired 30-minute stock reservations (reservations are also opportunistically released when customers load the storefront or admins open the dashboard).
4. **Configure Korapay in Test Mode First**:
   - Navigate directly to `https://your-domain/admin` (never linked publicly) and sign in as `admin@silvwears.com`.
   - Go to **Admin → Settings → Payments**.
   - Select **Test mode (Sandbox)**, enter your Korapay `pk_test_...` public key, enter your `sk_test_...` secret key, and click **Encrypt & Save Secret Key**.
   - Click **Test connection** and confirm **Connection verified with Korapay API**.
   - Copy the **Webhook URL** (`https://your-domain/api/webhooks/korapay`) and paste it into **Korapay Dashboard → Settings → API Configurations → Webhook URL** (Test mode).
5. **Switch to Live Mode**:
   - After passing all 9 tests below in Test mode, switch **Korapay mode** to **Live mode**, replace the public and secret keys with `pk_live_...` and `sk_live_...`, click **Test connection**, and update the Webhook URL in Korapay's **Live** dashboard.

---

## 3. Production Acceptance Test Plan (9 Required Scenarios)

| # | Scenario | Steps | Expected Result |
|---|----------|-------|-----------------|
| 1 | **Successful Payment (Test Mode)** | Add an item with stock `10` to cart, enter Name/Phone/Email, click **Pay with Korapay**, complete Korapay test checkout. | Order `SW-0001` created, stock decremented to `9`, `/checkout/success` calls `GET /api/checkout/verify` (server re-verifies with Korapay), order flips to `Paid` with **Verified Paid** badge and Korapay reference in Admin → Orders, activity logged. |
| 2 | **Failed Payment** | Start Korapay checkout and simulate a declined/failed payment. | `charge.failed` webhook (or failed verify) cancels order `SW-XXXX` and restores stock back to `10` atomically; `/checkout/failed` shows honest failure message. |
| 3 | **Abandoned Payment (30-min Release)** | Start Korapay checkout and close the Korapay window without paying. Wait 30 minutes (or run **Release expired reservations** in Admin → Dashboard / `POST /api/cron/cleanup`). | Unpaid order is auto-cancelled and reserved stock is restored atomically; activity log records expiration. |
| 4 | **Duplicate Webhook (Idempotency)** | Replay the exact same signed `charge.success` webhook payload twice to `POST /api/webhooks/korapay`. | First returns `200 { status: "paid" }`; second returns `200 { duplicate: true }` without double-updating stock, totals, or order state. |
| 5 | **Forged Webhook (Must Be Rejected)** | Send `POST /api/webhooks/korapay` with a valid JSON body but missing or tampered `x-korapay-signature` header. | Returns HTTP `401 Invalid webhook signature`, order stays `New` / unpaid, and security rejection is logged in Admin → Activity. |
| 6 | **Tampered Cart Total (Must Be Ignored)** | Send `POST /api/orders` via curl/DevTools injecting `priceCents: 1` or `totalCents: 1` in the request payload. | Server ignores client prices/totals completely, computes authoritative price from Firestore inside a transaction, and initializes Korapay for the real DB amount. |
| 7 | **WhatsApp Order** | Add item to cart, enter Name/Phone/Email, click **Order on WhatsApp**. | `POST /api/orders` creates `SW-XXXX` with status `New` and payment `Pending (WhatsApp)`, reserves stock, returns `wa.me` link containing order number & itemized receipt, visible immediately in Admin → Orders. |
| 8 | **Cancel & Restock** | In Admin → Orders, change an order's status to `Cancelled`. | Order is preserved (never deleted), status updates to `Cancelled`, tracked product stock increments back in a Firestore transaction, and change is recorded in Activity log. |
| 9 | **Non-Admin Access to `/admin` (Must Be Blocked)** | Sign in on `/admin` with a Google/Firebase account NOT in `ADMIN_EMAILS`, or call `GET /api/admin/bootstrap` without a valid admin Bearer token. | `/api/admin/*` returns HTTP `401` (unauthenticated) or `403` (non-allowlisted email), UI signs out the unauthorized account and denies access; `/robots.txt` disallows `/admin` and `<meta name="robots" content="noindex, nofollow">` is active. |
