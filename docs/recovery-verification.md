# Recovery and verification

BolPay is a simulated payment and order matching prototype. Customers enter an amount and optional items, receive a token, and use the mock checkout. Vendors see confirmed payments in a service queue and mark orders served. Payment confirmation remains a separate state from fulfillment.

## Five-minute local demo

1. Start Docker Desktop and run `docker compose up --build -d` from the repository root.
2. Open http://localhost:5173 and register a vendor using the configured local invite code and demo OTP.
3. Open the vendor QR page in a second browser session. Enter items and an amount, then complete the simulated checkout.
4. Return to the vendor board. Check the token, items and amount. Enable voice and use replay.
5. Mark the order served. Refresh the board and confirm that it leaves the service queue while remaining in order history.

## Security and limitations

Local Compose binds the frontend and backend to loopback. Demo OTP exposes codes to callers and is unsuitable for public deployment. The production profile rejects demo OTP. Mock checkout and its simulation controls are for local use only. Keep secrets outside source control. Review the existing [threat model](threat-model.md) before deployment.

Live risk review uses the transparent timeout rule. The ML service remains an offline experiment. Scores are not proof of fraud, and simulated data does not establish real-world accuracy.

## Evidence required for a 10

| Area | Evidence required |
| --- | --- |
| Functionality | End-to-end payment, expiry, reconciliation and service queue tests |
| Security | Auth, OTP abuse, webhook, secrets and CORS tests plus independent review |
| Reliability | Real PostgreSQL concurrency and failure recovery tests |
| Architecture | Documented boundaries and transaction behavior under load |
| UX | Hindi and English mobile accessibility and vendor usability testing |
| ML honesty | Reproducible offline evaluation and stated data limitations |
| Tests | Fresh-clone CI with all integration and browser tests passing |
| Documentation | Reproducible setup, threat model and demo verified by a new user |
| Portfolio | Reproducible demo with evidence and limitations |
| Deployment readiness | Reviewed configuration, monitoring, backup and recovery drills |

No area receives a 10 without the evidence above. Full Docker, PostgreSQL and browser verification must be run on a working Docker host.
