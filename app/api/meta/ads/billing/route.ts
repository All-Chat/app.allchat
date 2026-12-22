/* eslint-disable @typescript-eslint/no-explicit-any */
import MetaConnection from "@/models/MetaConnection";
import MetaPaymentMethod from "@/models/MetaPaymentMethod";
import { metaRoute, MetaError, graph, getConnection, unseal, requirePage, requireOwner } from "@/lib/meta-social";
import { fromMinor, toMinor } from "@/lib/meta-ads";
import { logActivity } from "@/lib/activity";

export const runtime = "nodejs";

const FIELDS =
  "id,account_id,name,currency,account_status,disable_reason,balance,amount_spent,spend_cap,funding_source_details,is_prepay_account,timezone_name,business{name},min_daily_budget";

const FUNDING_TYPES: Record<number, string> = {
  0: "Not set",
  1: "Card",
  2: "Facebook wallet",
  3: "Paid credit",
  4: "Extended credit (invoiced)",
  5: "Order",
  6: "Invoice",
  7: "Facebook token",
  8: "External funding",
  12: "PayPal",
  13: "PayPal billing agreement",
  15: "External deposit",
  17: "Direct debit",
  19: "Other payment method",
  20: "Prepaid balance",
};

const ACCOUNT_STATUS: Record<number, string> = {
  1: "Active",
  2: "Disabled",
  3: "Unsettled — payment due",
  7: "Pending risk review",
  8: "Pending settlement",
  9: "In grace period",
  100: "Pending closure",
  101: "Closed",
  201: "Any active",
  202: "Any closed",
};

const DISABLE_REASON: Record<number, string> = {
  1: "Ad policy (integrity) issue",
  2: "Intellectual property review",
  3: "Payment risk — a payment failed or looked unsafe",
  4: "Account shut down",
  5: "Under review",
  6: "Business account restricted",
  7: "Permanently closed",
  8: "Unused reseller account",
  9: "Unused account",
};

const links = (accountId: string) => ({
  paymentSettings: `https://business.facebook.com/billing_hub/payment_settings/?asset_id=${accountId}`,
  paymentActivity: `https://business.facebook.com/billing_hub/payment_activity/?asset_id=${accountId}`,
  accountSettings: `https://adsmanager.facebook.com/adsmanager/manage/account_settings?act=${accountId}`,
});

/** Every ad account's billing: current + previous payment methods, spend, balance, spending limit. */
export const GET = metaRoute(async (actor) => {
  requirePage(actor, "/meta-ads/billing");
  requireOwner(actor, "see ad account billing");
  const conn = await getConnection(actor.ownerId);
  if (conn!.status === "EXPIRED") throw new MetaError("Your Facebook login expired. Reconnect in Social Media → Connected Accounts to see billing.", 409);
  const token = unseal(conn!.accessToken);
  const canManage = conn!.scopes.includes("ads_management");

  const accounts = await Promise.all(
    conn!.adAccounts.map(async (a) => {
      try {
        const d = await graph(`/${a.id}`, { token, params: { fields: FIELDS } });
        const cur = d.currency || a.currency;
        const fs = d.funding_source_details || null;
        const now = new Date();

        if (fs?.display_string || fs?.id) {
          const key = fs.id ? String(fs.id) : `${fs.type}:${fs.display_string}`;
          await MetaPaymentMethod.updateOne(
            { userId: actor.ownerId, adAccountId: a.id, key },
            { $set: { display: fs.display_string || "", type: Number(fs.type || 0), lastSeenAt: now }, $setOnInsert: { firstSeenAt: now } },
            { upsert: true }
          );
        }
        const seen = await MetaPaymentMethod.find({ userId: actor.ownerId, adAccountId: a.id }).sort({ lastSeenAt: -1 }).lean();
        const currentKey = fs ? (fs.id ? String(fs.id) : `${fs.type}:${fs.display_string}`) : null;

        const spent = fromMinor(d.amount_spent, cur) || 0;
        const cap = fromMinor(d.spend_cap, cur);
        const hasCap = !!cap && cap > 0;
        return {
          id: a.id,
          accountId: d.account_id,
          name: d.name,
          business: d.business?.name || "",
          currency: cur,
          timezone: d.timezone_name,
          status: d.account_status,
          statusLabel: ACCOUNT_STATUS[d.account_status] || "Unknown",
          disableReason: d.disable_reason ? DISABLE_REASON[d.disable_reason] || `Reason ${d.disable_reason}` : null,
          prepaid: !!d.is_prepay_account,
          balance: fromMinor(d.balance, cur) || 0,
          amountSpent: spent,
          spendCap: hasCap ? cap : null,
          capRemaining: hasCap ? Math.max(0, cap! - spent) : null,
          capUsedPct: hasCap ? Math.min(100, Math.round((spent / cap!) * 100)) : null,
          minDailyBudget: fromMinor(d.min_daily_budget, cur),
          current: fs ? { display: fs.display_string || FUNDING_TYPES[fs.type] || "Payment method", type: fs.type, typeLabel: FUNDING_TYPES[fs.type] || "Payment method" } : null,
          methods: seen.map((m) => ({
            display: m.display || FUNDING_TYPES[m.type] || "Payment method",
            typeLabel: FUNDING_TYPES[m.type] || "Payment method",
            type: m.type,
            firstSeenAt: m.firstSeenAt,
            lastSeenAt: m.lastSeenAt,
            current: m.key === currentKey,
          })),
          links: links(d.account_id),
          error: null as string | null,
        };
      } catch (e: any) {
        return {
          id: a.id,
          accountId: a.accountId,
          name: a.name,
          currency: a.currency,
          error: e?.message || "Could not load billing for this account",
          links: links(a.accountId),
          methods: [],
        };
      }
    })
  );

  // Keep the cached list fresh (status + total spent)
  await MetaConnection.updateOne(
    { userId: actor.ownerId },
    {
      $set: {
        adAccounts: conn!.adAccounts.map((a) => {
          const f: any = accounts.find((x) => x.id === a.id);
          return f && !f.error ? { ...(a as any), status: f.status, amountSpent: String(toMinor(f.amountSpent, f.currency)) } : a;
        }),
      },
    }
  ).catch(() => {});

  return Response.json({ accounts, canManage, checkedAt: new Date() });
});

/** Spending limit: { act, action: "set", amount } | { act, action: "remove" } | { act, action: "reset" } */
export const PATCH = metaRoute(async (actor, req: Request) => {
  requirePage(actor, "/meta-ads/billing");
  requireOwner(actor, "change spending limits");
  const b = await req.json().catch(() => ({}));
  const conn = await getConnection(actor.ownerId);
  if (!conn!.scopes.includes("ads_management")) throw new MetaError("Your Facebook login can't change ad account settings (ads_management missing).", 403);
  const acc = conn!.adAccounts.find((a) => a.id === b.act);
  if (!acc) throw new MetaError("Unknown ad account", 404);
  const token = unseal(conn!.accessToken);

  let body: Record<string, any>;
  let msg: string;
  if (b.action === "set") {
    const amount = Number(b.amount);
    if (!(amount > 0)) throw new MetaError("Enter a spending limit above 0.");
    const d = await graph(`/${acc.id}`, { token, params: { fields: "amount_spent,currency" } });
    const spent = fromMinor(d.amount_spent, d.currency || acc.currency) || 0;
    if (amount <= spent) throw new MetaError(`The limit must be more than what this account has already spent since the last reset (${spent.toFixed(2)} ${acc.currency}). Reset it first, or choose a higher amount.`);
    body = { spend_cap: toMinor(amount, acc.currency) };
    msg = `Set spending limit to ${amount} ${acc.currency}`;
  } else if (b.action === "remove") {
    body = { spend_cap_action: "delete" };
    msg = "Removed spending limit";
  } else if (b.action === "reset") {
    body = { spend_cap_action: "reset" };
    msg = "Reset spending limit counter";
  } else throw new MetaError("Unknown action");

  await graph(`/${acc.id}`, { token, method: "POST", body });
  logActivity({ userId: actor.actorId, type: "meta_ads", status: "info", message: `${msg} on ad account ${acc.name}` });
  return Response.json({ success: true });
});
