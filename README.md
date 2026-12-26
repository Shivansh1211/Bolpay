# BolPay

BolPay is a Hindi-first order and simulated payment queue for busy food stalls.
A customer selects items, pays through a local mock checkout and receives a
private pickup code. The vendor sees the token, items and amount, checks the
customer's code and marks the order served once. Cash orders are recorded
separately and never shown as verified payments.

BolPay verifies server-side mock gateway events. It cannot detect QR sticker
swaps, dishonest vendors, or payments made outside BolPay. It does not move
real money or send real SMS.

## Run locally

Install Docker Desktop with Compose, then run from the repository root.

~~~powershell
docker compose up --build -d
~~~

Open [BolPay](http://localhost:5173). Register a vendor using the local invite
code from `.env` or the Compose default, 110825. The local demo displays the
OTP on screen. Add menu items in the vendor board, open the printable QR card
or copy its customer link, then place an order. Use the simulated checkout and
return to the board to serve it with the customer's pickup code.

~~~powershell
docker compose ps
docker compose logs -f backend mock-cashfree
docker compose stop
~~~

The default Compose file publishes the frontend and backend on 127.0.0.1.
The mock gateway, PostgreSQL and offline ML service are not published.
A first build needs internet access for base images and dependencies.

## Architecture

- React and Vite render the customer menu, status, vendor board, QR poster and
  local Fraud Lab. English and Hindi are available.
- Spring Boot on Java 17 owns pricing, authentication, order transitions,
  webhook verification, reconciliation and WebSocket notifications.
- PostgreSQL 15 stores orders, OTP challenges, daily token allocation and
  incidents. Flyway applies versioned migrations at startup.
- Flask simulates Cashfree checkout and signed webhooks. The backend calls
  the gateway outside order row locks.
- The live score uses deterministic rules. The Python ML service remains an
  offline experiment and is not evidence of real fraud detection accuracy.
- WebSocket notifications trigger refreshes. Periodic polling provides a
  fallback and the board warns when the live connection is unavailable.

## Trust and limitations

Menu totals come from the server. Custom amounts are labelled. Tokens are
unique per vendor and Asia/Kolkata day. A random private pickup code is never
spoken. Customer status requires a separate secret kept in the browser
session. Payment and serving transitions use database locks. Late payments
are marked for review, and dropped webhooks can be reconciled.

The local Fraud Lab runs actual simulated requests against the selected
vendor's order. It is disabled in production and shared-demo mode. For a
shared simulation use the override below. It disables exposed OTPs, lab
controls and browser checkout. With OTP delivery mocked, new sign-in is not
usable in that configuration.

~~~powershell
docker compose -f docker-compose.yml -f docker-compose.shared.yml up --build -d
~~~

Do not expose the local defaults or mock credentials to the internet.
See the [threat model](docs/threat-model.md), [limitations](docs/bolpay-limits.md)
and [verification report](docs/recovery-verification.md).

## Verification and demonstration

~~~powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tests/run-all.ps1
~~~

The runner uses a disposable PostgreSQL database, local test settings and
Playwright. It restores the normal backend settings in a finally block.
See the [five-minute demo](docs/demo-script.md) and
[screen gallery](docs/screenshots/README.md).
CI results depend on the current GitHub Actions run.
