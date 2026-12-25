/* eslint-disable @typescript-eslint/no-explicit-any */
import { fullNumber, numberOk } from "@/lib/phone";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { alertSenders, alertTemplateStatus, createAlertTemplate, DEFAULT_LOW_AMOUNT, pickSender, sendAlertMessage, USER_FIELDS } from "@/lib/alerts";
import AccountAlert from "@/models/AccountAlert";
import User from "@/models/User";

const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });

async function me() {
  const session: any = await getServerSession(authOptions);
  if (!session?.user?.id) return "";
  await connectDB();
  return String(session.user.id);
}

/** Alerts that were not closed yet. With ?settings=1 the alert settings instead (&from= another of their numbers). */
export async function GET(req: Request) {
  const userId = await me();
  if (!userId) return fail("Unauthorized", 401);
  if (new URL(req.url).searchParams.get("settings")) {
    const u: any = await User.findById(userId).select(USER_FIELDS).lean();
    if (!u) return fail("Unauthorized", 401);
    const last: any = await AccountAlert.findOne({ userId, whatsapp: { $ne: "" } }).sort({ createdAt: -1 }).select("whatsapp createdAt").lean();
    const senders = await alertSenders(u);
    const sender = pickSender(senders, new URL(req.url).searchParams.get("from") || u.alerts?.from);
    return Response.json({
      success: true,
      numbers: senders.map((n) => ({ id: n.phoneNumberId, name: n.display ? `${n.name} (${n.display})` : n.name })),
      template: sender ? await alertTemplateStatus(sender).catch(() => "UNKNOWN") : "",
      settings: { low: u.alerts?.low !== false, lowAmount: u.alerts?.lowAmount ?? DEFAULT_LOW_AMOUNT, health: u.alerts?.health !== false, plan: u.alerts?.plan !== false, phone: u.alerts?.phone || "", whatsapp: u.alerts?.whatsapp !== false, replySite: u.alerts?.replySite !== false, replyApp: u.alerts?.replyApp !== false, from: sender?.phoneNumberId || "" },
      ownWallet: !u.parentTenantId,
      lastWhatsApp: last ? { result: last.whatsapp, at: last.createdAt } : null,
    });
  }
  const alerts = await AccountAlert.find({ userId, dismissedAt: null }).sort({ createdAt: -1 }).limit(10).select("title text link level createdAt").lean();
  return Response.json({ success: true, alerts });
}

/** { dismiss: id | "all" }, { settings: { low, lowAmount, health, plan, phone, whatsapp, replySite, replyApp, from } }, { createTemplate: true, from } or { test: true } */
export async function POST(req: Request) {
  const userId = await me();
  if (!userId) return fail("Unauthorized", 401);
  const body = await req.json().catch(() => ({}));
  if (body.dismiss) {
    const id = String(body.dismiss);
    if (id !== "all" && !/^[a-f\d]{24}$/i.test(id)) return fail("Alert not found", 404);
    await AccountAlert.updateMany({ userId, dismissedAt: null, ...(id === "all" ? {} : { _id: id }) }, { $set: { dismissedAt: new Date() } });
    return Response.json({ success: true });
  }
  if (body.createTemplate) {
    const u: any = await User.findById(userId).select(USER_FIELDS).lean();
    const sender = u && pickSender(await alertSenders(u), String(body.from || ""));
    if (!sender) return fail("Connect a WhatsApp number first. The template is made on your own number.");
    try {
      return Response.json({ success: true, template: await createAlertTemplate(sender) });
    } catch (e: any) {
      return fail(String(e?.message || "WhatsApp did not accept the template. Please try again.").slice(0, 300));
    }
  }
  if (body.test) {
    const u: any = await User.findById(userId).select(USER_FIELDS).lean();
    if (!u?.alerts?.phone) return fail("Save your WhatsApp number first");
    const result = await sendAlertMessage(u, "This is a test alert. Everything works.");
    return result === "sent" ? Response.json({ success: true }) : fail(`${result}.`);
  }
  const s = body.settings;
  if (!s || typeof s !== "object") return fail("Nothing to save");
  const lowAmount = Math.round(Number(s.lowAmount));
  if (!(lowAmount >= 1 && lowAmount <= 1_000_000)) return fail("Enter an amount between ₹1 and ₹10,00,000");
  const phone = fullNumber(s.phone);
  if (phone && !numberOk(phone)) return fail("Enter the full WhatsApp number with the country code");
  const u: any = await User.findById(userId).select(USER_FIELDS).lean();
  const sender = pickSender(await alertSenders(u), String(s.from || ""));
  if (phone && !sender) return fail("Connect a WhatsApp number first. Alerts are sent from your own number.");
  if (phone && sender!.display.replace(/\D/g, "") === phone) return fail("This is the number that sends the alerts. Please give another WhatsApp number to receive them.");
  await User.updateOne({ _id: userId }, { $set: { "alerts.from": sender?.phoneNumberId || "", "alerts.low": s.low !== false, "alerts.lowAmount": lowAmount, "alerts.health": s.health !== false, "alerts.plan": s.plan !== false, "alerts.phone": phone, "alerts.whatsapp": s.whatsapp !== false, "alerts.replySite": s.replySite !== false, "alerts.replyApp": s.replyApp !== false } });
  return Response.json({ success: true, phone });
}
