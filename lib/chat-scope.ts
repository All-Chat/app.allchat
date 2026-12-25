/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Who is asking, which team they belong to, and which WhatsApp numbers that team owns.
 * Used by the live chat, message limit and link tracking routes so that one account
 * can never read or change another account's chats.
 */
import mongoose from "mongoose";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import { onlyChats } from "@/lib/rights";
import User from "@/models/User";

export interface ScopeNumber {
  phoneNumberId: string;
  token: string;
  wabaId: string;
  name: string;
  ownerId: string;
}

export interface ChatScope {
  userId: string;
  userName: string;
  /** The person at the keyboard: someone above who opened this dashboard, else the same as userId */
  personId: string;
  /** Shared by the owner and all sub-users. */
  tenantId: string;
  userIds: mongoose.Types.ObjectId[];
  numbers: ScopeNumber[];
  /** Only these chats (digits); null = all. See lib/rights.ts */
  only: Set<string> | null;
}

const FIELDS =
  "name email isTenant tenantId parentTenantId whatsappPhoneNumberId whatsappAccessToken wabaId whatsappNumbers noRights";

export function numbersOf(user: any): ScopeNumber[] {
  const out: ScopeNumber[] = [];
  const add = (id: any, token: any, wabaId: any, name: any) => {
    const phoneNumberId = String(id || "").trim();
    if (!phoneNumberId || out.some((n) => n.phoneNumberId === phoneNumberId)) return;
    out.push({
      phoneNumberId,
      token: String(token || "").trim(),
      wabaId: String(wabaId || "").trim(),
      name: String(name || "").trim() || "WhatsApp number",
      ownerId: String(user._id),
    });
  };
  for (const n of user?.whatsappNumbers || []) add(n.whatsappPhoneNumberId, n.whatsappAccessToken, n.wabaId, n.name);
  add(user?.whatsappPhoneNumberId, user?.whatsappAccessToken, user?.wabaId, "Default");
  return out;
}

export async function getChatScope(): Promise<ChatScope | null> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return null;
  await connectDB();
  const me: any = await User.findById(userId).select(FIELDS).lean();
  if (!me) return null;

  const tenant = me.isTenant ? String(me.tenantId || me._id) : me.parentTenantId ? String(me.parentTenantId) : null;
  const team: any[] = [me];
  if (tenant) {
    const or: any[] = [{ tenantId: tenant, isTenant: true }, { parentTenantId: tenant }];
    const others: any[] = await User.find({ $or: or }).select(FIELDS).lean();
    for (const u of others) if (!team.some((t) => String(t._id) === String(u._id))) team.push(u);
  }

  const numbers: ScopeNumber[] = [];
  for (const u of team)
    for (const n of numbersOf(u)) {
      const seen = numbers.find((x) => x.phoneNumberId === n.phoneNumberId);
      if (!seen) numbers.push(n);
      else if (!seen.token && n.token) seen.token = n.token;
    }

  return {
    userId: String(userId),
    personId: String((session?.user as any)?.originalId || userId),
    userName: me.name || me.email || "Team member",
    tenantId: tenant || String(me._id),
    userIds: team.map((u) => u._id),
    numbers,
    only: await onlyChats(me, tenant || String(me._id)),
  };
}

export const digits = (v: unknown) => String(v ?? "").replace(/\D/g, "");

/** A number's messages may be saved as "91…" or "+91…". */
export const phoneForms = (phone: string) => [phone, `+${phone}`];

/** Validates { phone, number } from a request against the team's own numbers. */
export function chatTarget(scope: ChatScope, phone: unknown, number: unknown) {
  const p = digits(phone);
  if (p.length < 8 || p.length > 15) return { error: "A valid phone number is required", status: 400 } as const;
  const n = scope.numbers.find((x) => x.phoneNumberId === String(number || ""));
  if (!n) return { error: "This WhatsApp number is not in your account", status: 403 } as const;
  if (scope.only && !scope.only.has(p)) return { error: "This chat belongs to another person of your team.", status: 403 } as const;
  return { phone: p, number: n } as const;
}

export const fail = (message: string, status = 400) => Response.json({ success: false, message }, { status });
