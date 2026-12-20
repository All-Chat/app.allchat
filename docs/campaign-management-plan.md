# Campaign Management (AllChat admin): technical plan

## What the existing code does (inspected)

| Concern | Where | Notes |
|---|---|---|
| Users / wallet | `models/User.ts` | Wallet is `User.balance`. Sub-users (`parentTenantId`) pay from the parent tenant's wallet. |
| Campaigns | `models/Campaign.ts` | `liveStats` and `totalDeducted` are **caches**, not the truth. |
| Per-recipient truth | `models/CampaignReport.ts` | One doc per recipient: `status`, `sentWamid`, `replies`, `charged`, `chargedAmount`. |
| Provider receipts | `models/Message.ts` | Outgoing message by `whatsappMessageId` (= report `sentWamid`); status updated by the Meta webhook. |
| Charging | `workers/mainWorker.ts` | Charged once per recipient when Meta accepts it: `getPriceForRecipient(payer, category, phone)` → `chargedAmount`. Failed-at-send is never charged. |
| Refunds | `app/api/webhook/whatsapp/route.ts` | Sent/delivered/read → failed/invalid: refund `chargedAmount`, set it to 0, write a `refund` Transaction. |
| Campaign cost | `app/api/campaigns/billing`, `campaigns/list` | `sum(CampaignReport.chargedAmount)` (net of refunds). |
| Transactions page | `app/api/user/transactions` + `app/billing/history` | Usage tab builds campaign rows from `Campaign.totalDeducted` / `liveStats`. |
| Admin auth | `lib/platform-admin-server.ts` | AllChat admin + 2FA + login < 12 h. |
| Invoices / taxes | — | **Not present in the codebase.** Nothing to sync; noted, not invented. |

### Status lifecycle (how the app counts)
Each recipient has exactly **one effective status**: `replied` if it has any reply, otherwise its stored
status (`sent`, `delivered`, `read`, `failed`, `invalid`, `duplicate`, `pending`). The eight counts are
therefore exclusive buckets that add up to the total. "Cumulative" figures are derived:

- Accepted by WhatsApp = sent + delivered + read + replied
- Delivered (cumulative) = delivered + read + replied
- Read (cumulative) = read + replied
- Delivery rate = delivered(cum) ÷ attempted, attempted = accepted + failed + invalid
- Read rate / reply rate = read(cum) / replied ÷ delivered(cum)
- Failure rate = (failed + invalid) ÷ attempted

Combined stats add the buckets first and compute rates from the sums (never average percentages).

### Billing rule (source of truth = existing code)
Billable statuses: sent, delivered, read, replied. A record keeps its original `chargedAmount`;
a record that becomes billable is priced with `getPriceForRecipient` (the same function the worker uses);
a record that stops being billable is refunded its `chargedAmount`.

## How corrections work
The admin edits the eight numbers and clicks **Save** (one confirmation shows before → after, cost and wallet change).
The server turns the new numbers into moves of specific recipient records (records whose WhatsApp receipt
already matches are used first), writes them, and syncs cost, wallet and transactions. Every save is
audited with the original values, so it can be rolled back.

Two limits come from the data itself: a recipient with real reply text always counts as Reply, and a
recipient WhatsApp never accepted (no message id) can't be made billable. The eight numbers must keep the
same total, and running/scheduled campaigns can't be edited while the worker is sending.

## New pieces
- `models/CampaignAdjustment.ts` – audit + backup + rollback record (unique idempotency key).
- `lib/campaign-management/stats.ts` – one stats/cost calculation used everywhere in the module, cache refresh.
- `lib/campaign-management/plan.ts` – pure planning + pricing engine (unit-tested without a DB).
- `lib/campaign-management/apply.ts` – apply / rollback: MongoDB transaction when supported, otherwise
  guarded writes (records only change if still in their expected state) with compensation.
- `app/api/admin/campaign-management/route.ts` – users, campaigns, campaign detail, combined stats, history, preview (dry run), apply, rollback.
- `app/admin/campaign-management/page.tsx` – Users → Campaigns → Editor → Review → Confirm.
- Sidebar link next to Admin Panel / Reseller Reports (AllChat admin only).

## Sync after each applied correction
CampaignReport (truth) → `Campaign.liveStats` + `Campaign.totalDeducted` recomputed → payer `balance`
`$inc` → one `campaign_adjustment` Transaction → `billing:` / `dashboard:` caches cleared.
Every screen that reads those (dashboard, campaign list/report, billing, transactions usage tab) shows the new values.
