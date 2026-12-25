import { chatTarget, fail, getChatScope } from "@/lib/chat-scope";
import { sendChat } from "@/lib/chat-send";
import { chatWindowEnd } from "@/lib/chat-window";
import { incrementUsage, limitGuard } from "@/lib/limits";
import { placeFromText } from "@/lib/places";
import { fullNumber, numberOk } from "@/lib/phone";

const text = (v: unknown, most: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, most);

/**
 * { phone, number, type: "location", place, name, address }   place = "lat, lng" or a Google Maps link
 * { phone, number, type: "contact", name, contact, code }     contact = the phone number on the card
 */
export async function POST(req: Request) {
  const scope = await getChatScope();
  if (!scope) return fail("Unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  const t = chatTarget(scope, b.phone, b.number);
  if ("error" in t) return fail(t.error!, t.status);
  try {
    let name = text(b.name, 100);
    let payload: Record<string, unknown>, shown: string;
    if (b.type === "location") {
      const p = await placeFromText(String(b.place || "").slice(0, 2000)).catch(() => null);
      if (!p) return fail("We could not find a place in this. Paste a Google Maps link, or write it like 30.3782, 76.7767.");
      if (!name && !p.name.startsWith("Pin ")) name = text(p.name, 100);
      const address = text(b.address, 300);
      payload = { type: "location", location: { latitude: p.lat, longitude: p.lng, ...(name ? { name } : {}), ...(address ? { address } : {}) } };
      shown = [`Location: ${p.lat},${p.lng}`, name, address].filter(Boolean).join("\n");
    } else if (b.type === "contact") {
      const phone = fullNumber(b.contact, String(b.code || "91"));
      if (!name) return fail("Write the name of the contact.");
      if (!numberOk(phone)) return fail("Please check the phone number of the contact.");
      const [first, ...rest] = name.split(" ");
      payload = { type: "contacts", contacts: [{ name: { formatted_name: name, first_name: first, ...(rest.length ? { last_name: rest.join(" ") } : {}) }, phones: [{ phone: `+${phone}`, wa_id: phone, type: "WORK" }] }] };
      shown = `Contact: ${name}\n+${phone}`;
    } else return fail("Unknown type");

    if (!(await chatWindowEnd(t.number.phoneNumberId, t.phone))) return fail("The customer has not written in the last 24 hours, so WhatsApp only allows a template now.");
    const blocked = await limitGuard(scope.userId, "chatShares");
    if (blocked) return blocked;
    await sendChat({ userId: t.number.ownerId, phoneNumberId: t.number.phoneNumberId, token: t.number.token }, t.phone, { payload, text: shown, charge: b.type === "location" ? "Live Chat Location Charge" : "Live Chat Contact Card Charge", source: "chat", sentBy: scope.personId });
    await incrementUsage(scope.userId, "chatShares");
    return Response.json({ success: true });
  } catch (e) {
    console.error("[chat/share]", e);
    return fail(e instanceof Error ? e.message : "Could not send this. Please try again.", 502);
  }
}
