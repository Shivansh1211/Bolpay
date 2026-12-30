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
four digits from 1000 to 9999 for new orders and unique per vendor and
Asia/Kolkata day. The daily counter permits 9,000 orders per vendor. Older
orders retain their original tokens. A random private pickup code is never
spoken. Customer status requires a separate secret kept in the browser
session. Payment and serving transitions use database locks. Late payments
are marked for review, and dropped webhooks can be reconciled.

## Hindi announcements

The vendor board announces each token digit once, followed by the amount
and a thank-you. For example, “टोकन शून्य शून्य एक शून्य से आठ सौ रुपये मिले। धन्यवाद।”
Item names remain visible on the card. Tap **Turn sound on** after opening
the board on a phone. Replay uses the same sequential playback queue.
Browser Hindi speech is used when reviewed recordings are unavailable.

The recordings use the bundled Hindi `hf_alpha` voice from
[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) at speed 0.8.
The model card lists Apache 2.0 and credits CC BY training sources.
No paid API or reference recording is required.

The library in `frontend/public/audio/hi/` contains `token.mp3`,
`digit-0.mp3` through `digit-9.mp3`, and `amount-1.mp3` through
`amount-999.mp3`. Amount clips include “रुपये मिले”. The manifest
`frontend/src/services/announcementClips.json` enables the clips.
Fractional amounts and legacy tokens use browser speech.

To regenerate, install Python, eSpeak NG, `kokoro==0.9.4`, `numpy` and
`lameenc`, then run
`python scripts/generate_kokoro_hindi.py --output frontend/public/audio/hi --speed 0.8`.
Existing files are skipped. Use an empty output directory to change the speed.
The shorter token and thank-you clips are generated with
`python scripts/generate_kokoro_compact.py --output frontend/public/audio/hi`.
Amount clips play at 1.18x to reduce the original slow pacing.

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
