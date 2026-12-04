# stripe-home-payout

Payout state list for a bakery owner (Maria) on the Stripe Home dashboard.

Each state = a Stripe **test-mode** case + the plain message the owner sees.
Design and code both read from `payout-states.json`.

## Setup
1. Copy `.env.example` to `.env`
2. Paste your `sk_test_...` key into `.env` (test mode only, never commit it)

## What's here
- `payout-states.json`: the payout state list (4 states, Stripe case ids, Home message, placeholders). Design and code read this.
- `scripts/create-cases.js`: creates the 4 cases in Stripe test mode and rewrites the list. Run: `npm install`, then `npm run cases`.
- `PROMPT.md`: the Claude Code prompt used to build all of this.
