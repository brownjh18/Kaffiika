# Pesapal live payments — setup and verification

This guide switches the site from the Pesapal sandbox to live mobile money
(MTN / Airtel) and verifies that callbacks and IPNs work on Netlify.

## 1. Get live credentials

1. Log in to the **live** merchant dashboard: <https://pay.pesapal.com/>
   (the sandbox dashboard is `https://cybqa.pesapal.com` — different account).
2. Complete any outstanding merchant/KYC verification. Live collections stay
   disabled until the account is approved.
3. Copy the **live consumer key** and **live consumer secret**.
   - Also sent by email when the live account was approved.
   - If they are missing, the account is not live-approved yet — contact Pesapal.

## 2. Netlify environment variables

Site configuration → Environment variables:

```env
PESAPAL_ENV=live
PESAPAL_BASE_URL=https://pay.pesapal.com/v3/api
PESAPAL_CONSUMER_KEY=<live consumer key>
PESAPAL_CONSUMER_SECRET=<live consumer secret>

FRONTEND_URL=https://kaffiikaanimalfeeds.netlify.app
CORS_ORIGIN=https://kaffiikaanimalfeeds.netlify.app
```

Rules:

- `PESAPAL_ENV` must be exactly `live`. Any other value is treated as sandbox.
- `PESAPAL_BASE_URL` is optional; when omitted it is derived from `PESAPAL_ENV`.
  Never point live mode at `cybqa.pesapal.com`.
- **Delete `PESAPAL_IPN_ID`** when changing environments. An IPN ID registered
  in sandbox does not exist in live.
- `FRONTEND_URL` is what generates the IPN and callback URLs. It must be the
  exact public site URL, no trailing slash.
- Redeploy after changing variables; `VITE_*` values are baked in at build time.

## 3. Verify the configuration

### Health endpoint (public, no secrets)

```bash
curl https://kaffiikaanimalfeeds.netlify.app/api/health
```

Expected fragment:

```json
"pesapal": {
  "env": "live",
  "live": true,
  "host": "pay.pesapal.com",
  "configured": true,
  "ipnIdPinned": false,
  "configMismatch": false
}
```

`configMismatch: true` means the keys/host combination is contradictory and
payments will fail.

### Admin diagnostics (requires an admin token)

```bash
curl -H "Authorization: Bearer <admin token>" \
  https://kaffiikaanimalfeeds.netlify.app/api/admin/payments/pesapal
```

Returns:

- `tokenOk` — the credentials were accepted by Pesapal.
- `ipns` — IPNs registered on this account for the current environment.
- `expectedIpnUrl` — built from `FRONTEND_URL`.
- `ipnMatch` — `true` when that URL is already registered.
- `error` — Pesapal's message when the token or IPN call fails.

## 4. First live payment

1. Add a cheap item (e.g. UGX 1,000) to the cart, or set delivery fee to 0.
2. Check out with MTN or Airtel.
3. On the Pesapal page confirm:
   - **no** "Development Keys Detected" warning,
   - the merchant name is **Kaffiika Animal Feeds**, not a development merchant,
   - the host is `pay.pesapal.com`.
4. Enter the PIN on the phone.
5. Back on the site, the order should move to `Processing` with
   `paymentStatus: completed`.

Then call the diagnostics endpoint again: `ipnMatch` should be `true`.

Optional: copy the ID of the matching IPN into `PESAPAL_IPN_ID` and redeploy so
Netlify stops registering a fresh IPN on each cold start.

## 5. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| "Development Keys Detected in Live Environment" | Sandbox keys on the live host | Replace with live key/secret; redeploy |
| No prompt on the phone | Wrong-environment keys, or account not live-approved | Check `tokenOk` and the account status |
| `401` / `403` on checkout | Keys and host disagree | Use the live pair with `pay.pesapal.com` |
| `TEST MOBILE PAYMENT LIMIT EXCEEDED` | Sandbox cap of UGX 30,000 | Test under 30,000 or switch to live |
| Order stays pending after payment | IPN URL wrong or stale ID pinned | Check `ipnMatch`; clear `PESAPAL_IPN_ID` |
| "The specified IPN ID is invalid" at checkout | `PESAPAL_IPN_ID` was registered in the other environment | Use the ID registered for this environment, or delete it (a fresh one is auto-registered) |
| Payment prompt arrives, money deducted, order pending | IPN never reached the site | Confirm `/api/payments/pesapal/ipn` responds 400 (not 404) |

Manual check that the IPN route is reachable:

```bash
curl -i https://kaffiikaanimalfeeds.netlify.app/api/payments/pesapal/ipn
# HTTP 400 {"status":"error","message":"Missing OrderTrackingId or OrderMerchantReference"}
```

A `404` or HTML response means the Netlify `/api/*` rewrite is broken.

## 6. Rollback to sandbox

```env
PESAPAL_ENV=sandbox
PESAPAL_BASE_URL=https://cybqa.pesapal.com/pesapalv3/api
PESAPAL_CONSUMER_KEY=<sandbox key>
PESAPAL_CONSUMER_SECRET=<sandbox secret>
# remove PESAPAL_IPN_ID
```

Redeploy afterwards.
