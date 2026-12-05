# Prompt for Claude Code

## Goal
Build Maria's Stripe **test-mode** payout cases and write the payout state list that the Home design and code will read.

## Context
- Maria runs a bakery. Her Stripe account is a sandbox ("Maria Bakery sandbox"). Nothing here is real money.
- Home must tell her about her payouts in plain words, so she doesn't call support.
- Her real history is in `Maria's Bakery Balance Transactions, Sep-Nov 2026 (Stripe test mode).csv` (payouts paid, payouts canceled, pending money, refunds). Use it for realistic amounts and wording.

## Rules (follow all)
1. TEST MODE ONLY. Read `STRIPE_SECRET_KEY` from `.env`. It must start with `sk_test_`. If not, stop.
2. Never print, log, or commit the key. `.env` stays git-ignored.
3. Use the official `stripe` Node library. Keep scripts in `scripts/`.
4. Small amounts (under $500). Use Stripe test cards only (4000000000000077 adds money that is available right away; 4242424242424242 stays pending).
5. Put `metadata.state=<state id>` on every object you create, so each can be found in the Dashboard.
6. Scripts must be safe to run twice (use idempotency keys, or check before creating).
7. Check `payouts_enabled` on the account first. If payouts are off or no bank account exists, STOP and tell me what is missing. Don't work around it.
8. Don't create anything outside the 4 states below. Don't invent extra states.
9. If a step fails or can't be reproduced in test mode, say so plainly. Don't fake it.

## Create these 4 cases
| id | Case to create in Stripe test mode |
|---|---|
| `payout_scheduled` | Add available money, then create a payout. Status should be pending or in transit, with an arrival date. |
| `pending_only` | Charge a card whose money is not available yet. Balance shows a pending amount and an available-on date. |
| `no_payout` | Account state with no payout upcoming. Record WHY: between payouts, money pending, or last payout canceled. |
| `negative_after_refund` | Charge $200 (available), pay it all out, then refund the charge so the balance goes negative. Also create a payout and cancel it, so there is a canceled payout. |

## Write the state list: `payout-states.json`
One entry per state, with:
- `id`, `name`
- `stripe_case`: the object ids you created (charge, payout, refund) and the balance numbers
- `home_message`: the exact text below
- `placeholders`: each `{placeholder}` and the Stripe field it comes from

### Messages (use word for word)
- `payout_scheduled`: "Your {amount} is on its way to your bank. It should arrive by {arrival date}."
- `pending_only`: "{pending amount} is pending. It becomes available on {available date}."
- `no_payout`: "Nothing is scheduled right now. {reason}" where {reason} is one of:
  - "Your next payout is {next payout date}."
  - "{pending amount} is still pending until {available date}."
  - "Your last payout was canceled. The money is back in your balance."
- `negative_after_refund`: "Your payout was canceled because a refund put you {amount owed} below zero. New sales cover it first, then payouts resume."

## Finish by
1. Print a table: state, object ids, balance numbers.
2. Tell me exactly what to look for in the Stripe Dashboard (Test mode) to confirm each case.
3. List anything that didn't work.
4. Commit and push to `origin main` (repo: stripe-home-payout). Push ONLY:
   - `payout-states.json` (the state list)
   - `PROMPT.md` (this prompt)
   - `scripts/` (the scripts that created the cases)
   - `README.md` (add 3 lines: what the repo is, how to run the scripts, where the list is)
5. Before committing, run `git status` and confirm `.env` is NOT staged and no `sk_test_` string appears in any staged file (`git diff --cached | grep sk_test_` must be empty). If it is, stop.
6. Commit message: "Add payout state list, test-mode cases and prompt". Don't force push.
7. Print the repo URL when done.
