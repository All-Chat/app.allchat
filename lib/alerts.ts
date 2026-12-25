/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Alerts for the account owner: shown at the top of every page, and sent on WhatsApp when a number is given in
 * Settings → Alerts. The WhatsApp always goes out from the account's OWN number and is paid from its own balance,
 * never from AllChat's or a reseller's number.
 */
import AccountAlert from "@/models/AccountAlert";
import Template from "@/models/Template";
import Transaction from "@/models/Transaction";
import User from "@/models/User";
import { getMinPrice, formatINR } from "@/lib/billing";
import { numbersOf } from "@/lib/chat-scope";
import { graphFetch } from "@/lib/commerce";
import { sendTemplateForUser } from "@/lib/integrations/server";
import { checkLimit, incrementUsage } from "@/lib/limits";

export const DEFAULT_LOW_AMOUNT = 100;
export const ALERT_TEMPLATE = "account_update_alert";
export const ALERT_LANGUAGE = "en";
export const ALERT_BODY = "Hello {{1}}, this is an update about your account.\n\n{{2}}\n\nPlease open your dashboard to check it.";

export const USER_FIELDS = "name balance parentTenantId whatsappPhoneNumberId whatsappAccessToken wabaId whatsappNumbers alerts priceMarketing priceUtility priceAuthentication usesPriceList enabledCountries";

export type NewAlert = { key: string; kind: "balance" | "number" | "template" | "message" | "lead" | "plan"; level?: "warning" | "danger" | "good"; title: string; text: string; link?: string };

export type AlertSender = { userId: string; phoneNumberId: string; token: string; wabaId: string; name: string; display: string };

/** The account's own numbers that can send alerts. A sub-user without a number uses the main account's. */
export async function alertSenders(user: any): Promise<AlertSender[]> {
  const of = (u: any): AlertSender[] =>
    numbersOf(u)
      .filter((n) => n.token && n.wabaId)
      .map((n) => {
        const saved = (u.whatsappNumbers || []).find((x: any) => x.whatsappPhoneNumberId === n.phoneNumberId);
        return { userId: String(u._id), phoneNumberId: n.phoneNumberId, token: n.token, wabaId: n.wabaId, name: n.name, display: saved?.displayPhoneNumber || "" };
      });
  const own = of(user);
  if (own.length || !user.parentTenantId) return own;
  const main: any = await User.findOne({ tenantId: user.parentTenantId, isTenant: true }).select(USER_FIELDS).lean();
  return main ? of(main) : [];
}
export const pickSender = (list: AlertSender[], from?: string) => list.find((n) => n.phoneNumberId === from) || list[0] || null;

/** Asks Meta how the alert template is doing on this number's account and remembers it. "" = not made yet. */
export async function alertTemplateStatus(sender: AlertSender): Promise<string> {
  const d: any = await graphFetch(`${sender.wabaId}/message_templates?name=${ALERT_TEMPLATE}&fields=name,status,category,language,components&limit=20`, sender.token);
  const t = (d.data || []).find((x: any) => x.name === ALERT_TEMPLATE && x.language === ALERT_LANGUAGE);
  if (!t) return "";
  await Template.updateOne(
    { userId: sender.userId, name: ALERT_TEMPLATE, language: ALERT_LANGUAGE },
    { $set: { status: t.status, category: t.category, components: t.components, metaTemplateId: t.id } },
    { upsert: true },
  );
  return String(t.status);
}

/**
 * "Create template" in Settings → Alerts: one utility template on the account's own WhatsApp, used for every alert.
 * One that is there already is kept; a rejected one is sent to WhatsApp again. Returns its status.
 */
export async function createAlertTemplate(sender: AlertSender): Promise<string> {
  const now = await alertTemplateStatus(sender);
  if (now && now !== "REJECTED") return now;
  const components = [{ type: "BODY", text: ALERT_BODY, example: { body_text: [["Priya", "Your balance is low. You have ₹80 left. Please recharge soon."]] } }];
  if (now) {
    const saved: any = await Template.findOne({ userId: sender.userId, name: ALERT_TEMPLATE, language: ALERT_LANGUAGE }).select("metaTemplateId").lean();
    await graphFetch(String(saved?.metaTemplateId), sender.token, { method: "POST", body: { category: "UTILITY", components } });
  } else await graphFetch(`${sender.wabaId}/message_templates`, sender.token, { method: "POST", body: { name: ALERT_TEMPLATE, language: ALERT_LANGUAGE, category: "UTILITY", components } });
  return (await alertTemplateStatus(sender)) || "PENDING";
}

/** Sends one WhatsApp alert from the account's own number. Returns "sent" or the reason it was not sent. */
export async function sendAlertMessage(user: any, text: string): Promise<string> {
  try {
    const phone = String(user.alerts?.phone || "");
    const sender = pickSender(await alertSenders(user), user.alerts?.from);
    if (!sender) return "No WhatsApp number is connected";
    if (sender.display.replace(/\D/g, "") === phone) return "WhatsApp can't send a message from a number to itself";
    if (!(await checkLimit(String(user._id), "whatsappAlerts")).allowed) return "Your plan's limit for WhatsApp alerts is reached";
    const saved: any = await Template.findOne({ userId: sender.userId, name: ALERT_TEMPLATE, language: ALERT_LANGUAGE }).select("status").lean();
    if (String(saved?.status).toUpperCase() !== "APPROVED" && (await alertTemplateStatus(sender)) !== "APPROVED") return "The alert template is not ready. Create it in Settings → Alerts and wait until WhatsApp approves it";
    const sent = await sendTemplateForUser({
      userId: sender.userId,
      to: phone,
      templateName: ALERT_TEMPLATE,
      language: ALERT_LANGUAGE,
      // A template box can't hold a new line
      variables: [user.name || "there", text.replace(/\s+/g, " ").trim().slice(0, 700)],
      phoneNumberId: sender.phoneNumberId,
      source: "alert",
    });
    if (sent.price > 0) {
      const owner: any = await User.findById(sender.userId).select("parentTenantId").lean();
      const payer: any = owner?.parentTenantId ? await User.findOne({ tenantId: owner.parentTenantId }).select("_id").lean() : null;
      await Transaction.create({
        userId: payer?._id || sender.userId, type: "campaign", amount: sent.price, status: "success",
        description: "Account alert on WhatsApp", metadata: { phone, templateName: ALERT_TEMPLATE, wamid: sent.wamid, source: "alert" },
      }).catch(() => {});
    }
    await incrementUsage(String(user._id), "whatsappAlerts");
    return "sent";
  } catch (e: any) {
    console.warn("[alerts] WhatsApp not sent:", e?.message);
    return String(e?.message || "Could not be sent").slice(0, 200);
  }
}

/** Saves an alert for these users and sends it to each WhatsApp number once. The same key is never told twice. */
export async function addAlert(userIds: unknown[], alert: NewAlert, opts: { whatsapp?: boolean } = {}) {
  const ids = [...new Set(userIds.map(String))];
  const users: any[] = await User.find({ _id: { $in: ids }, accountStatus: { $ne: "suspended" } }).select(USER_FIELDS).lean();
  const told = new Set<string>();
  for (const user of users) {
    let saved: any;
    try {
      saved = await AccountAlert.create({ ...alert, userId: String(user._id) });
    } catch (e: any) {
      if (e?.code === 11000) continue; // told before
      throw e;
    }
    const phone = String(user.alerts?.phone || "");
    if (opts.whatsapp === false || user.alerts?.whatsapp === false || !phone || told.has(phone)) continue;
    told.add(phone);
    const result = await sendAlertMessage(user, `${alert.title}. ${alert.text}`);
    await AccountAlert.updateOne({ _id: saved._id }, { $set: { whatsapp: result } });
  }
}

/** Wallets that got low or empty. Told once for low and once for empty, and again only after a recharge. */
export async function checkBalances(): Promise<number> {
  const limit = { $ifNull: ["$alerts.lowAmount", DEFAULT_LOW_AMOUNT] };
  await User.updateMany({ "alerts.lowState": { $in: ["low", "empty"] }, $expr: { $gte: ["$balance", limit] } }, { $set: { "alerts.lowState": "" } });
  const users: any[] = await User.find({
    parentTenantId: { $in: [null, ""] },
    accountStatus: "active",
    totalRecharged: { $gt: 0 }, // never used a balance: nothing to warn about
    "alerts.low": { $ne: false },
    "alerts.lowState": { $ne: "empty" },
    $expr: { $lt: ["$balance", limit] },
  })
    .select(USER_FIELDS)
    .limit(500)
    .lean();
  let told = 0;
  for (const user of users) {
    const balance = Number(user.balance) || 0;
    const min = getMinPrice(user);
    const state = balance <= 0 || balance < min ? "empty" : "low";
    const before = user.alerts?.lowState || "";
    if (state === before) continue;
    // Only one worker may tell it
    const mine = await User.updateOne({ _id: user._id, "alerts.lowState": before ? before : { $in: [null, ""] } }, { $set: { "alerts.lowState": state } });
    if (!mine.modifiedCount) continue;
    await addAlert([user._id], {
      key: `balance:${state}:${Date.now()}`,
      kind: "balance",
      level: state === "empty" ? "danger" : "warning",
      title: state === "empty" ? "Your balance is finished" : "Your balance is low",
      text:
        state === "empty"
          ? `You have ${formatINR(balance)} left, so campaigns and template messages can't be sent. Please recharge.`
          : `You have ${formatINR(balance)} left. Please recharge soon so your campaigns don't stop.`,
      link: "/settings#billing",
    });
    told++;
  }
  return told;
}
