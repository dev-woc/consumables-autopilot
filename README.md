# Home Consumables Autopilot

![status](https://img.shields.io/badge/status-live-brightgreen) ![license](https://img.shields.io/badge/license-MIT-blue)

A real, working calculator that builds a personalized replacement schedule
for home consumables — HVAC filters, smoke/CO detector batteries, and water
filters — based on your actual home setup. Includes a signup form for a
reminder + auto-fulfillment subscription (the business: we text/email you
before you run out, then ship the right part).

Live: https://consumables-autopilot.vercel.app

## How the math works (`public/schedule.js`)

| Item | Base interval | Adjustment |
|---|---|---|
| HVAC filter | 90 days (1"), 120 days (2"), 180 days (4"), 270 days (5") | Shrinks up to 25% as household size grows past 2 (more dust/allergen load), floor 30 days |
| Smoke/CO detector batteries | 182 days (NFPA: every 6 months) | Cost scales with number of detectors |
| Water filter | Pitcher 60d / Fridge 180d / Under-sink 180d / Whole-house 90d (manufacturer-typical) | Shrinks up to 50% as household size grows past 2 (more water usage), floor 50% of base |

The engine (`buildSchedule`) generates every due date for the next 12
months per item, sorts them chronologically, and totals an estimated
annual cost (`cost * (365 / intervalDays)` per item). It's a plain
UMD module — loaded directly in the browser via `<script src="/schedule.js">`
and also `require()`-able from Node for testing, so the exact same logic
that powers the UI is unit-testable.

### Verified example

Input:
```json
{
  "filterSize": "1_inch",
  "smokeDetectors": 4,
  "waterFilterType": "fridge",
  "householdSize": 5,
  "startDate": "2026-12-21"
}
```

Output (first events, truncated — see full run in repo history):
```json
{
  "estimatedAnnualCost": 263.81,
  "items": [
    { "name": "HVAC air filter (1 inch)", "intervalDays": 77, "cost": 18 },
    { "name": "Smoke/CO detector batteries (4 units)", "intervalDays": 182, "cost": 24 },
    { "name": "Refrigerator filter", "intervalDays": 126, "cost": 45 }
  ],
  "events": [
    { "name": "HVAC air filter (1 inch)", "date": "2027-03-08", "cost": 18 },
    { "name": "Refrigerator filter", "date": "2027-04-26", "cost": 45 },
    { "name": "HVAC air filter (1 inch)", "date": "2027-05-24", "cost": 18 },
    { "name": "Smoke/CO detector batteries (4 units)", "date": "2027-06-21", "cost": 24 }
  ]
}
```
Reproduce with:
```bash
node -e "
const Schedule = require('./public/schedule.js');
console.log(JSON.stringify(Schedule.buildSchedule({
  filterSize: '1_inch', smokeDetectors: 4, waterFilterType: 'fridge',
  householdSize: 5, startDate: new Date('2026-12-21T00:00:00Z')
}), null, 2));
"
```

## The business: reminder + fulfillment subscription

Below the calculator, visitors can sign up for text/email reminders and
automatic shipment of the right replacement part. Submitting the form
posts to `POST /api/signup` (`api/signup.js`), a Vercel serverless
function that:

1. Validates name/email/address are present and email is well-formed.
2. Opens a GitHub Issue in this repo (`GITHUB_REPO` env var) via the
   GitHub REST API, using a `GITHUB_TOKEN` PAT (Vercel env var, never
   committed), labeled `signup, fulfillment`.
3. The issue includes the customer's calculated schedule so a human (or
   future automation) can pack and ship the correct filter/battery/water
   filter before the customer runs out.

No live payment is wired up yet — this validates demand and establishes
the fulfillment pipeline before adding billing.

## Stack

- Static frontend (`public/index.html`, `public/schedule.js`) — no build
  step, no framework, deploys as-is on Vercel.
- `api/signup.js` — single Vercel serverless function (Node runtime).
- Deployed on Vercel; repo is the source of truth.

## Local dev

```bash
npm i -g vercel
vercel dev
```

## Environment variables (set in Vercel project settings)

- `GITHUB_TOKEN` — PAT with `repo` scope (issues: write) for this repo.
- `GITHUB_REPO` — `dev-woc/consumables-autopilot`.
