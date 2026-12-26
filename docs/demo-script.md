# Five-minute demo

1. **0:00–0:45** Open the local login or registration page. Explain that OTP
   and money are simulated. Register with the local invite code or sign in.
2. **0:45–1:30** Open Menu, add priced items and mark one sold out. Print the
   shop-named QR card. Open the customer link in a second browser window.
3. **1:30–2:30** Select items and start checkout. Show Waiting on the board.
   Complete the mock payment. Show the verified token and private pickup
   code on the customer screen. The vendor sees the matching items and amount.
4. **2:30–3:30** Replay the announcement, enter the customer's code and mark
   Served. Show Served Today and the day summary. Record a cash order and
   point out its separate, unverified classification.
5. **3:30–4:30** Open the local Fraud Lab. Select a test order and run a forged
   webhook or fake display. Show the real response and unchanged server
   state. Use a fresh pending order for wrong amount or late scenarios.
   Use a paid unserved order for the second-serve scenario.
6. **4:30–5:00** Switch Hindi and English, show the offline warning if the
   connection is lost, and explain the limits.

## Isn't this just a queue?

A queue organizes work. BolPay binds a server-priced order to a verified
simulated payment, a daily token and a one-time pickup action. The board
helps match the order, items and amount during handoff.

## Why mock?

The prototype demonstrates event handling, verification and recovery without
moving money or handling real payment credentials. It cannot establish
real bank settlement or production readiness.

## What can it not stop?

It cannot detect QR sticker swaps, dishonest vendors, shared pickup codes
or payments outside BolPay. Cash entries are unverified. It is not a
substitute for a regulated payment provider or operational controls.
