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

The vendor board announces each token digit twice, followed by the amount.
Item names remain visible on the card. Tap **Turn sound on** after opening
the board on a phone. Replay uses the same sequential playback queue.
Browser Hindi speech is used when reviewed recordings are unavailable.

The planned local model is [AI4Bharat Indic Parler-TTS](https://huggingface.co/ai4bharat/indic-parler-tts),
whose model card lists Apache 2.0. No generated recordings are currently
included. The model may require accepting its Hugging Face access conditions.
With PyTorch, Parler-TTS, Transformers and SoundFile installed locally,
`python scripts/generate_hindi_samples.py` generates only five audition clips
in `frontend/public/audio/hi/`. Review their pronunciation before producing
the full library. No paid API is required.

The audition filenames are `sample-4721-40.wav`, `sample-1000-1.wav`,
`sample-5836-125.wav`, `sample-9064-499.wav` and `sample-9999-999.wav`.
For general playback, the library uses `token.wav`, `digit-0.wav` through
`digit-9.wav`, and `amount-1.wav` through `amount-999.wav`. Amount clips
include “रुपये मिले”. Add reviewed filenames to
`frontend/src/services/announcementClips.json` to enable them. Fractional
amounts and legacy tokens use browser speech.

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
