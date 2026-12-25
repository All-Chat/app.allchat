/* eslint-disable @typescript-eslint/no-explicit-any */
/** Automatic STOP: who writes STOP gets no more campaigns, who writes START gets them again. */
import ChatOptions from "@/models/ChatOptions";
import OptNumber from "@/models/OptNumber";
import Session from "@/models/Session";
import Workflow from "@/models/Workflow";
import { keyOfOwner } from "@/lib/account-key";
import { sendChatText } from "@/lib/chat-send";
import { sameWord, wordOf } from "@/lib/word";
import type { NumberOwner } from "@/lib/number-owners";

/** The saved options, with the defaults for everything the account never changed (also options that are newer than its settings). */
export async function chatOptions(key: string): Promise<any> {
  return { ...new ChatOptions({ key }).toObject(), ...(await ChatOptions.findOne({ key }).lean()) };
}

/** The same person can be saved with +, without it, or with only the last 10 digits (India). */
export const optForms = (phone: string) => {
  const d = phone.replace(/\D/g, "");
  return [d, `+${d}`, ...(d.startsWith("91") && d.length === 12 ? [d.slice(2)] : [])];
};

/** Does the account have a workflow made for exactly this word? Then the workflow answers. */
export async function workflowFor(word: string, owners: NumberOwner[], phoneNumberId: string) {
  const list: any[] = await Workflow.find({ userId: { $in: owners.map((o) => o.userId) }, active: true, wabaPhoneNumberId: { $in: [null, "", phoneNumberId] } }).select("triggers").lean();
  return list.some((w) => (w.triggers || []).some((t: any) => wordOf(t.keyword) === word));
}

/**
 * Call for every new message before workflows. True = this message is dealt with (nobody else should answer).
 * The number is always taken out, also when the plan's limit for opted-out numbers is reached.
 */
export async function handleStopWord(phone: string, text: string, owners: NumberOwner[]): Promise<boolean> {
  const word = wordOf(text);
  if (!word || word.length > 40) return false;
  const withOptions = await Promise.all(owners.map(async (o) => ({ o, opt: await chatOptions(keyOfOwner(o)) })));
  const stop = withOptions.filter(({ opt }) => opt.stopOn && sameWord(word, opt.stopWords));
  const start = stop.length ? [] : withOptions.filter(({ opt }) => opt.stopOn && sameWord(word, opt.startWords));
  if (!stop.length && !start.length) return false;

  const forms = optForms(phone);
  let first: (typeof withOptions)[number];
  if (stop.length) {
    const session: any = await Session.findOne({ phone }).select("formId appointment ticket").lean();
    // While booking an appointment, "stop" ends the booking (lib/appointment-nlu.ts)
    if (session?.appointment?.stage) return false;
    if (session?.formId || session?.ticket) await Session.deleteOne({ _id: session._id });
    for (const { o } of stop) {
      const userId = String(o.userId);
      if (!(await OptNumber.exists({ userId, phoneNumber: { $in: forms } }))) await OptNumber.create({ userId, tenantId: o.tenantId, createdBy: userId, phoneNumber: forms[0] });
    }
    first = stop[0];
  } else {
    const gone = await OptNumber.deleteMany({ userId: { $in: start.map(({ o }) => String(o.userId)) }, phoneNumber: { $in: forms } });
    if (!gone.deletedCount) return false; // was not opted out: "start" is a normal message
    first = start[0];
  }
  if (await workflowFor(word, owners, first.o.phoneNumberId)) return false;
  const reply = String(stop.length ? first.opt.stopReply : first.opt.startReply).trim();
  if (reply)
    await sendChatText({ userId: String(first.o.userId), phoneNumberId: first.o.phoneNumberId, token: first.o.accessToken }, phone, reply, "Automatic STOP Reply Charge", "stop").catch((e) => console.error("[stop] reply:", e?.message));
  return true;
}
