# Limitations

BolPay is a simulated final-year project. It does not transfer money, send
real OTP messages, or validate bank settlements. A local checkout can
simulate success. Never publish the local development configuration.
Shared-demo mode disables browser checkout and exposed OTPs, which also
prevents a new user from completing the mocked login.

A verified order means a matching signed mock gateway event or reconciliation
was accepted. It does not prove that the physical goods were handed over.
BolPay cannot prevent QR sticker swaps, a dishonest vendor, or payments made
outside BolPay. A customer can share their pickup code. Cash records are
vendor-entered and are never verified electronic payments.

The rule scorer is a heuristic, not a validated fraud model. Offline ML
experiments do not establish real-world accuracy. Browser speech depends on
the device's installed voices. Internet and local device conditions may
interrupt updates. The board polls when the socket is unavailable.

Request limits are per process and per IP. NAT users may share a limit.
Distributed abuse protection, real identity verification, operational
monitoring, accessibility testing with users and production payment
certification remain outside the verified scope.
