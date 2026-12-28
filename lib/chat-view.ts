/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Which messages a person may see in Live Chat for one number. Used by the chat list and the open chat, which ask
 * every few seconds, so the answer is kept for some seconds. null = no such account, "no" = not their number.
 */
import mongoose from "mongoose";
import { chatMatch } from "@/lib/number-owners";
import User from "@/models/User";

export type ChatView = { me: any; team: string; userIds: mongoose.Types.ObjectId[]; targets: mongoose.Types.ObjectId[]; match: Record<string, any>; hasNumber: boolean };
const KEEP = 10_000;
const kept = new Map<string, { until: number; view: Promise<ChatView | null | "no"> }>();

async function load(userId: string, number: string): Promise<ChatView | null | "no"> {
  const me: any = await User.findById(userId).select("whatsappNumbers.whatsappPhoneNumberId isTenant tenantId parentTenantId noRights").lean();
  if (!me) return null;
  const tenant = me.isTenant ? me.tenantId || String(me._id) : me.parentTenantId || null;
  const people: any[] = [me];
  if (tenant) for (const u of (await User.find({ $or: [{ tenantId: tenant, isTenant: true }, { parentTenantId: tenant }] }).select("whatsappNumbers.whatsappPhoneNumberId").lean()) as any[]) if (!people.some((p) => String(p._id) === String(u._id))) people.push(u);
  const userIds = people.map((p) => p._id), all = !number || number === "all";
  const owners = people.filter((p) => p.whatsappNumbers?.some((n: any) => n.whatsappPhoneNumberId === number)).map((p) => p._id);
  // Never another account's number
  if (!all && !owners.length) return "no";
  const targets = all ? userIds : me.isTenant && !owners.some((id) => String(id) === String(me._id)) ? [...owners, me._id] : owners;
  return { me, team: String(tenant || me._id), userIds, targets, match: await chatMatch(targets, userIds, number), hasNumber: owners.length > 0 };
}

export function chatView(userId: string, number: string) {
  const key = `${userId}|${number}`, hit = kept.get(key);
  if (hit && hit.until > Date.now()) return hit.view;
  if (kept.size > 2000) kept.clear();
  const view = load(userId, number);
  view.catch(() => kept.delete(key));
  kept.set(key, { until: Date.now() + KEEP, view });
  return view;
}
