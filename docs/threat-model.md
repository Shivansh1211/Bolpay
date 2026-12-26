# Threat model

## Assets and trust boundaries

Order ownership, menu prices, payment status, pickup codes, vendor JWTs,
OTP challenges and gateway signing keys are security-sensitive. Browser
input and displayed success screens are untrusted. PostgreSQL is the
authoritative store. A webhook must pass signature, timestamp, event and
amount checks before it can affect an order. Vendor operations use the
authenticated vendor identity. Customer status requires a separate pickup
key. Vendor WebSocket subscriptions are vendor scoped.

## Controls

- Server-side menu pricing rejects unknown or sold-out items. Custom amounts
  and cash are explicitly labelled.
- A per-vendor daily sequence prevents token reuse. Row locks serialize
  payment, expiry and serving. Reconciliation checks pending and expired orders.
- Pickup codes are random and are never included in spoken announcements.
  Serving requires the correct code and succeeds once.
- OTP challenges have a random identifier, a five-minute expiry, five
  attempts and atomic consumption. Attempts belong to the challenge, so
  guessing one challenge cannot exhaust another challenge for the same phone.
- IP-based buckets limit OTP requests, verification and order creation.
  The local-test profile raises request budgets for browser automation and is
  rejected in production and shared-demo mode. Normal defaults remain active.
- Mock admin routes require a control key and are not proxied by Nginx.
  Shared mode disables local checkout, exposed OTP and the Fraud Lab.
- Registration proofs lack vendor authorization. CORS uses configured origins.
  Forwarded IPs are trusted only from configured direct proxies.
- Incidents are deduplicated and can be resolved through vendor APIs.

## Residual risks

This is a local simulation. Default development secrets are public.
OTP delivery is mocked and exposed codes make the local profile unsuitable
for public access. Rate limits are process-local and shared IPs can affect
one another. Database and application access must be protected. Codes can be
shared or observed at pickup. A malicious vendor can mark an order served
without handing over food. BolPay cannot detect QR sticker swaps or payments
outside the system. Real gateway integration, delivery, key rotation,
monitoring, privacy review and operational testing remain unverified.
