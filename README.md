# RoyLux — The Colour Index (`roylux-one-order`)

A compact, full-stack demo storefront and idempotency lab built around one invariant: **one confirmed checkout intent can create at most one durable order**, even under rapid double-clicks, slow networks, refreshes, or client retries.

## Links
- **Storefront:** _(pending Blaze upgrade on `roylux-one-order-5113e` — verified locally via Firebase Emulator Suite)_
- **One Order Lab (`/proof`):** _(pending Blaze upgrade on `roylux-one-order-5113e` — verified locally via Firebase Emulator Suite)_
- **Repository:** `https://github.com/mominofficial1/roylux-one-order`

## Screenshots
| Desktop (1440px) | Mobile (390px) |
| --- | --- |
| ![RoyLux Desktop Storefront](docs/screenshots/desktop-1440.png) | ![RoyLux Mobile Storefront](docs/screenshots/mobile-390.png) |

## Why Disabling the Button Alone Fails
Disabling the submit button in the browser only guards one UI control in one tab. A user can still trigger duplicate requests via:
1. Simultaneous `Enter` key + pointer click before React commits `disabled`.
2. Opening a second browser tab or refreshing mid-flight when the response is lost.
3. Network retries or direct HTTP/callable replay with the same payload.

To make the guarantee durable, **both** client and server cooperate:
- **Client:** A synchronous `useRef` guard + shared in-flight promise prevents duplicate dispatches, while a versioned local pending marker (`roylux:pending:v1`) + `getCheckout` reconciles state on refresh, focus, reconnect, and across tabs.
- **Server:** `checkoutOwners/{uid}` points to the active `checkoutId`, `checkouts/{checkoutId}` holds an immutable server-priced quote with a SHA-256 `quoteDigest`, and `placeOrder` runs a single Firestore Admin SDK transaction (`db.runTransaction`).

## Transaction Sequence (`placeOrder`)
1. Authenticate caller (`request.auth.uid`) and validate `{ checkoutId, quoteDigest }` schema.
2. Inside `db.runTransaction`, read `checkouts/{checkoutId}` and `orders/{checkoutId}` before any write.
3. Verify `checkout.uid === uid`, `checkout.namespace === namespace`, and `checkout.quoteDigest === quoteDigest` (hides other users' records with `not-found`).
4. If `orders/{checkoutId}` already exists, return the original receipt with `replayed: true` (works even after later purchases).
5. Otherwise read `checkoutOwners/{uid}` and require `activeCheckoutId === checkoutId` and `checkout.status === 'READY'`.
6. Execute `transaction.create(orders/{checkoutId}, ...)` with `FieldValue.serverTimestamp()` and `transaction.update(checkouts/{checkoutId}, { status: 'CONFIRMED', orderId })`.
7. After commit, read `orders/{checkoutId}` once so the server timestamp resolves consistently.

## Data Model
- `checkoutOwners/{uid}` → `{ uid, activeCheckoutId, updatedAt }`
- `checkouts/{checkoutId}` → `{ checkoutId, uid, namespace, status: 'READY' | 'CONFIRMED' | 'SUPERSEDED', lines, totalMinor, currency: 'BDT', quoteDigest, version }`
- `orders/{checkoutId}` → `{ orderId, checkoutId, uid, namespace, lines, totalMinor, currency: 'BDT', quoteDigest, createdAt }`
- Isolated Proof Lab collections: `labCheckoutOwners/{uid}`, `labCheckouts/{checkoutId}`, `labOrders/{checkoutId}`, `labLimits/{uid}`
- `firestore.rules`: Denies all direct browser reads and writes (`allow read, write: if false;`).

## 45-Second Reviewer Walkthrough
1. Open `/` — lands directly on **Forest Green (`03`)** (`৳1,490`, `Demo store · No payment`).
2. Switch colourways (`01 Cream`, `02 Burgundy`, `03 Forest Green`, `04 Black`), pick a size (`M`/`L`/`XL`), add to bag or click **Order now**.
3. Click **Place demo order · ৳1,490** — unfolds the stitched receipt with `RLX-...` ID and `Asia/Dhaka` timestamp.
4. Click **Test duplicate protection** (`/proof`) and run:
   - **Send 10 at once**: fires 10 concurrent `Promise.allSettled` calls and verifies `1` stored order via `labVerifyOrderCount` (`count()` query).
   - **Lose the confirmation**: discards the reply at the client boundary and recovers the exact original receipt.
   - **Try a real second purchase**: explicitly calls `labStartNewCheckout` to create a second distinct receipt ID.

## Local Startup & Reproducible Tests
```bash
npm ci
npm run typecheck
npm run build
npm run test:unit

# Full Emulator Suite + Playwright E2E tests (requires JDK compatible with firebase-tools)
VITE_USE_EMULATORS=true npm run build --workspace=web
npx -y firebase-tools@14.26.0 emulators:exec --project roylux-one-order --only auth,firestore,functions,hosting "node --import tsx --test tests/emulator/oneOrder.test.ts && npx playwright test"
```

### Observed Local Verification Results (`us-central1` / `roylux-one-order-5113e`)
- `npm run test:unit`: **4 / 4** passed (`@roylux/shared` validation & formatting).
- `tests/emulator/oneOrder.test.ts`: **4 / 4** passed (20 concurrent `beginCheckout` + 20 parallel `placeOrder` converging to 1 order, `startNewCheckout` second purchase + old replay, edit-vs-placement race + lab isolation, unauthenticated/cross-owner/bad-digest/tamper/Firestore-rules rejections).
- `tests/e2e/storefront.spec.ts`: **6 / 6** passed across `360px`, `390px`, `768px`, `1440px`, `1:1` hero aspect ratio check, keyboard/`Esc`/reduced-motion/`/proof` reload & back nav, offline guard, refresh recovery, and `/proof` 10-call burst + second purchase.

## Backend Deployment & Known Limitations
- **Provisioned on `roylux-one-order-5113e` (Spark):** Web App registered, Anonymous Authentication enabled, Cloud Firestore `(default)` (`nam5`) created with deny-all `firestore.rules` and `firestore.indexes.json` deployed.
- **Why Cloud Functions / Live Hosting Are Not Deployed on Spark:** 2nd gen Cloud Functions (`us-central1`) require the Firebase **Blaze** (pay-as-you-go) plan to enable `artifactregistry.googleapis.com` and `cloudbuild.googleapis.com`. Per project rules, no insecure client-side Firestore fallback or mock is deployed to live Hosting. Once upgraded to Blaze (usage within free tier remains \$0/month), deploy with:
  ```bash
  npx -y firebase-tools@latest deploy --only firestore,functions --project roylux-one-order-5113e
  npm run build --workspace=web
  npx -y firebase-tools@latest deploy --only hosting --project roylux-one-order-5113e
  ```
- **GitHub Actions CI/CD:** The workflow definition is stored at `docs/github-actions-ci-deploy.yml` (move it to `.github/workflows/ci-deploy.yml` after authenticating GitHub CLI with `workflow` scope via `gh auth refresh -h github.com -s workflow`). It validates PRs (`npm ci`, `typecheck`, `lint`, `test:unit`, `build`) and deploys `web/dist` to Firebase Hosting on pushes to `main` (fork-protected).
- **Demo Scope:** Fictional customer presets, sample sizes (`M`/`L`/`XL`), cash-on-delivery simulation, and zero delivery fee.
- **Anonymous Identity:** Anonymous Firebase Auth binds a checkout to the browser's persistent `uid`; clearing site data starts a new anonymous session.
- **Blaze Requirement:** Deploying 2nd gen Cloud Functions requires Firebase **Blaze** (pay-as-you-go) billing on the target Firebase project.
