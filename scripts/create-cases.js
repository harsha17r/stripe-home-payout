// Creates Maria's 4 payout cases in Stripe TEST mode and writes payout-states.json.
// Run: npm run cases   (reads STRIPE_SECRET_KEY from .env)
import Stripe from 'stripe';
import { writeFileSync } from 'node:fs';

const key = process.env.STRIPE_SECRET_KEY || '';
if (!key.startsWith('sk_test_')) {
  console.error('Stop: STRIPE_SECRET_KEY must start with sk_test_ (test mode only).');
  process.exit(1);
}
const stripe = new Stripe(key);
const V = 'v2'; // bump to create fresh objects (idempotency keys last 24h)
const usd = (c) => `$${(c / 100).toFixed(2)}`;
const day = (unix) =>
  new Date(unix * 1000).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });

// Rule 7: payouts must be enabled, otherwise stop.
const acct = await stripe.accounts.retrieve();
if (!acct.payouts_enabled) {
  console.error('Stop: payouts_enabled is false. Finish account setup / add a test bank account.');
  process.exit(1);
}

// A card payment. "bypass" cards add money that is available right away; visa stays pending.
async function charge(state, amount, description, method) {
  const pi = await stripe.paymentIntents.create(
    {
      amount,
      currency: 'usd',
      payment_method: method,
      confirm: true,
      automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
      description,
      metadata: { state },
    },
    { idempotencyKey: `${V}-${state}-charge` },
  );
  // Stripe attaches the balance entry a moment after the charge, so wait for it.
  for (let i = 0; i < 20; i++) {
    const ch = await stripe.charges.retrieve(pi.latest_charge, { expand: ['balance_transaction'] });
    if (ch.balance_transaction) return { charge: ch, bt: ch.balance_transaction };
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No balance transaction for ${pi.latest_charge} after 10s`);
}

const report = [];
const states = {};

// 1) pending_only: money Stripe is still holding
const p = await charge('pending_only', 8500, 'Wedding cake deposit', 'pm_card_visa');
states.pending_only = {
  charge_id: p.charge.id,
  amount: p.bt.amount,
  net: p.bt.net,
  balance_status: p.bt.status,
  available_on: p.bt.available_on,
};

// 2) payout_scheduled: available money, then a payout
const w = await charge('payout_scheduled', 12000, 'Birthday cake pickup', 'pm_card_bypassPending');
const wp = await stripe.payouts.create(
  { amount: w.bt.net, currency: 'usd', description: 'Payout: on its way', metadata: { state: 'payout_scheduled' } },
  { idempotencyKey: `${V}-payout_scheduled-payout` },
);
const wpNow = await stripe.payouts.retrieve(wp.id);
states.payout_scheduled = {
  charge_id: w.charge.id,
  payout_id: wp.id,
  amount: wp.amount,
  status_at_creation: wp.status, // 'pending' = on its way
  status_now: wpNow.status, // test mode settles payouts within seconds
  arrival_date: wp.arrival_date,
};
if (wpNow.status !== wp.status)
  report.push(`payout_scheduled payout went ${wp.status} -> ${wpNow.status} within seconds (test mode settles instantly).`);

// 3) negative_after_refund: catering charge, pay it out, try to cancel, then refund it
const c = await charge('negative_after_refund', 20000, 'Catering order - office breakfast', 'pm_card_bypassPending');
const cancelMe = await stripe.payouts.create(
  { amount: c.bt.net, currency: 'usd', description: 'Payout to cancel', metadata: { state: 'negative_after_refund' } },
  { idempotencyKey: `${V}-negative_after_refund-payout-cancel` },
);
let canceled = null;
let cancelError = null;
try {
  canceled = await stripe.payouts.cancel(cancelMe.id);
} catch (e) {
  cancelError = e.message.replace(/^\[req_\w+\]\s*/, '');
  report.push(`Could not cancel payout ${cancelMe.id}: ${cancelError}`);
}
const cashOut = cancelMe; // the payout that actually went out
let refund = null;
try {
  refund = await stripe.refunds.create(
    { charge: c.charge.id, reason: 'requested_by_customer', metadata: { state: 'negative_after_refund' } },
    { idempotencyKey: `${V}-negative_after_refund-refund` },
  );
} catch (e) {
  report.push(`Refund failed: ${e.message}`);
}
const bal = await stripe.balance.retrieve();
const available = bal.available[0].amount;
const pendingNow = bal.pending[0].amount;
states.negative_after_refund = {
  charge_id: c.charge.id,
  payout_id: cashOut.id,
  cancel_attempt: canceled ? { status: canceled.status } : { failed: cancelError },
  canceled_payout_source: canceled
    ? 'Stripe test mode'
    : 'Maria CSV: 4 "payout_cancel" rows (Sep 22, Oct 14, Oct 16, Oct 17 2026). Test mode pays out too fast to cancel.',
  refund_id: refund?.id ?? null,
  refund_amount: refund?.amount ?? null,
  available_balance: available,
  went_below_zero: available < 0,
};

// 4) no_payout: no extra Stripe object, it is a snapshot with a reason
states.no_payout = {
  derived_from: 'schedule + the objects above (no extra Stripe object)',
  payout_schedule: acct.settings.payouts.schedule,
  reasons_seen: {
    pending: { pending_amount: states.pending_only.amount, available_on: states.pending_only.available_on },
    canceled: { source: states.negative_after_refund.canceled_payout_source },
    between_payouts: { note: 'daily schedule with a 2-day delay, next payout date comes from Stripe' },
  },
};

const owed = Math.abs(Math.min(available, 0));
const out = {
  generated: new Date().toISOString().slice(0, 10),
  mode: 'test',
  account: 'Maria Bakery sandbox',
  states: [
    {
      id: 'payout_scheduled',
      name: 'Payout on its way',
      stripe_case: states.payout_scheduled,
      home_message: 'Your {amount} is on its way to your bank. It should arrive by {arrival date}.',
      placeholders: { amount: 'payout.amount', 'arrival date': 'payout.arrival_date' },
      example: `Your ${usd(wp.amount)} is on its way to your bank. It should arrive by ${day(wp.arrival_date)}.`,
    },
    {
      id: 'pending_only',
      name: 'Money pending',
      stripe_case: states.pending_only,
      home_message: '{pending amount} is pending. It becomes available on {available date}.',
      placeholders: { 'pending amount': 'balance.pending[0].amount', 'available date': 'balance_transaction.available_on' },
      example: `${usd(states.pending_only.amount)} is pending. It becomes available on ${day(states.pending_only.available_on)}.`,
    },
    {
      id: 'no_payout',
      name: 'Nothing scheduled',
      stripe_case: states.no_payout,
      home_message: 'Nothing is scheduled right now. {reason}',
      reasons: [
        { id: 'between_payouts', text: 'Your next payout is {next payout date}.' },
        { id: 'pending', text: '{pending amount} is still pending until {available date}.' },
        { id: 'canceled', text: 'Your last payout was canceled. The money is back in your balance.' },
      ],
      placeholders: { reason: 'one of reasons[].text', 'next payout date': 'next payout from payout schedule' },
    },
    {
      id: 'negative_after_refund',
      name: 'Below zero after a refund',
      stripe_case: states.negative_after_refund,
      home_message:
        'Your payout was canceled because a refund put you {amount owed} below zero. New sales cover it first, then payouts resume.',
      placeholders: { 'amount owed': 'abs(balance.available[0].amount) when negative' },
      example: `Your payout was canceled because a refund put you ${usd(owed)} below zero. New sales cover it first, then payouts resume.`,
    },
  ],
};
writeFileSync('payout-states.json', JSON.stringify(out, null, 2) + '\n');

console.log('State                 | Objects');
console.log(`pending_only          | ${states.pending_only.charge_id} (${states.pending_only.balance_status})`);
console.log(`payout_scheduled      | ${wp.id} status=${wp.status} arrival=${day(wp.arrival_date)}`);
console.log(`negative_after_refund | refund=${refund?.id} cancel=${canceled ? canceled.status : "failed"} available=${usd(available)}`);
console.log(`balance               | available ${usd(available)}, pending ${usd(pendingNow)}`);
if (report.length) console.log('Problems:\n- ' + report.join('\n- '));
console.log('Wrote payout-states.json');
