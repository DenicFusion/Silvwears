# Silv Wears — Firestore Security Rules Specification

## Architecture Decision
All Firestore reads and writes are executed exclusively on the server via `firebase-admin` through Zod-validated Express API routes (`/api/*` and `/api/admin/*`). Direct client SDK access to Firestore is strictly denied across every collection.

## Data Invariants
1. **Zero Direct Client Access**: No unauthenticated or authenticated browser client may read, list, create, update, or delete any document directly in Firestore.
2. **PII & Secret Isolation**: Orders (customer emails/phones), encrypted Korapay secret keys (`settings/secrets`), expenses, counters, webhook events, and activity logs are unreachable from the Firebase client SDK.
3. **Server-Side Enforcement**: Every `/api/admin/*` route verifies the Firebase ID token (`verifyIdToken`) and enforces the `ADMIN_EMAILS` allowlist. Every checkout route computes totals exclusively from Firestore product prices inside a Firestore transaction.

## Dirty Dozen Adversarial Client Payloads (All Must Receive PERMISSION_DENIED)
1. Unauthenticated read of `/settings/secrets` (attempt to steal encrypted Korapay secret key).
2. Unauthenticated list of `/orders` (attempt to scrape customer PII: names, phones, emails).
3. Authenticated non-admin read of `/orders/{orderId}`.
4. Authenticated admin direct write to `/products/{productId}` bypassing server validation & audit logging.
5. Client create of `/orders/forged` with tampered `totalCents: 1` and `paymentVerified: true`.
6. Client update of `/orders/{orderId}` setting `status: "Paid"` without Korapay webhook verification.
7. Client delete of `/orders/{orderId}` (violating "orders are never deleted, only cancelled").
8. Client write to `/counters/orders` resetting the sequential order counter.
9. Client write to `/settings/public` hijacking `whatsappNumber` or `korapayPublicKey`.
10. Client create of `/webhook_events/fake` attempting replay manipulation.
11. Client read/write to `/expenses/{expenseId}` or `/activity_logs/{logId}` to tamper with accounting/audit trails.
12. Client write to an arbitrary unmapped collection `/shadow_collection/poison` with a 1MB payload.
