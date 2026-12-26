# Recovery and verification

## Scope

BolPay is a local simulated payment and order matching prototype. It binds
server-priced menu orders to a mock payment, a vendor/day token and a private
pickup code. It records one serve action. Cash orders are explicitly separate.
See the [screen gallery](screenshots/README.md), [demo script](demo-script.md)
and [threat model](threat-model.md).

## Evidence

Local verification on 2026-12-26 completed with 54 Java tests passing
against PostgreSQL 15, four Python mock tests passing, and three Playwright
tests passing across the lifecycle and responsive Fraud Lab suites.
Frontend lint and production build passed. The empty-database smoke test
applied all 12 Flyway migrations and verified API, checkout and proxy
boundaries. Desktop and mobile screenshots were captured from the running
application. The local full runner and GitHub CI are separate gates.

- Java tests run against PostgreSQL 15, including concurrent OTP consumption,
  payment/expiry races, reconciliation and pickup checks.
- Mock gateway unit tests cover event identity, replay and disabled controls.
- Playwright exercises registration and login, customer checkout, live vendor
  updates, voice, expiry, responsive layouts and the local Fraud Lab.
- The screen gallery comes from the live application with synthetic records.
- The clean-database smoke test verifies Flyway migrations and API startup.

The browser checks exposed a stale Fraud Lab status after a gateway callback
and an invisible header button style. Regression checks and live screen
review were used to verify the fixes. The smoke test also caught a
lexicographic migration-version comparison, which now compares integers.

The test runner is `tests/run-all.ps1`. It changes local settings during
verification and restores the previous backend settings in a finally block.
The browser test profile has higher IP request budgets for automation and
cannot be used with production or shared-demo mode.

## Accepted paper

The accepted paper was not provided in this workspace. A line-by-line
comparison remains unverified. The implementation adds menu pricing,
private pickup codes, one-time serving, separate cash records, responsive
screens and a local Fraud Lab. Check these additions and the mock-only
limitations against the accepted paper before submission.

## Remaining risks

This prototype has no real settlement or SMS delivery. Mock gateway state
is held in memory and is lost on a gateway restart. Local demo OTPs and
checkout must never be exposed publicly. Shared-demo mode disables them and
rejects incoming webhooks, so new sign-ins and checkout do not work there.
Rate limits are process-local and shared IPs can affect one another.
Browser speech and accessibility depend on the device and still need
testing with real vendors. QR sticker swaps, dishonest vendors and external
payments remain outside the system's protection. No production certification,
real-world fraud accuracy or deployment readiness is claimed.
