# stripe-home-payout

Payout state list for a bakery owner (Maria) on the Stripe Home dashboard.

Each state = a Stripe **test-mode** case + the plain message the owner sees.
Design and code both read from `payout-states.json`.

## Setup
1. Copy `.env.example` to `.env`
2. Paste your `sk_test_...` key into `.env` (test mode only, never commit it)
