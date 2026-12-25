/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Alerts on phones and computers, also when AllChat is closed (Web Push: RFC 8291 encryption, RFC 8292 sender key).
 * The key pair is made by the server and kept encrypted in the database, so there is nothing to set up.
 */
import crypto from "crypto";
import ChatPresence from "@/models/ChatPresence";
import ChatTransfer from "@/models/ChatTransfer";
import PushDevice, { PushKey } from "@/models/PushDevice";
import User from "@/models/User";
import { keyOfOwner } from "@/lib/account-key";
import { missing } from "@/lib/rights";
import { decryptSecret, encryptSecret } from "@/lib/totp";
import type { NumberOwner } from "@/lib/number-owners";

const b64 = (b: Buffer) => b.toString("base64url"), raw = (s: string) => Buffer.from(s, "base64url");
/** Only the push services of the browser makers: the address comes from a browser and is called by our server. */
const SERVICES = /(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;
export function pushAddressOk(endpoint: string): boolean {
  try { const u = new URL(endpoint); return u.protocol === "https:" && !u.port && SERVICES.test(u.hostname); } catch { return false; }
}

export async function pushKeys(): Promise<{ publicKey: string; privateKey: string }> {
  let k: any = await PushKey.findById("vapid").lean();
  if (!k) {
    const e = crypto.createECDH("prime256v1");
    e.generateKeys();
    await PushKey.updateOne({ _id: "vapid" }, { $setOnInsert: { publicKey: b64(e.getPublicKey()), privateEnc: encryptSecret(b64(e.getPrivateKey())) } }, { upsert: true }).catch((x: any) => { if (x?.code !== 11000) throw x; });
    k = await PushKey.findById("vapid").lean();
  }
  return { publicKey: k.publicKey, privateKey: decryptSecret(k.privateEnc) };
}

const hkdf = (salt: Buffer, key: Buffer, info: Buffer, n: number) => Buffer.from(crypto.hkdfSync("sha256", key, salt, info, n));

/** A new key for each message */
const freshKey = () => { const e = crypto.createECDH("prime256v1"); e.generateKeys(); return e; };

/** The message, readable only for this one browser. */
export function encryptPush(text: string, p256dh: string, auth: string, own = freshKey(), salt = crypto.randomBytes(16)): Buffer {
  const theirs = raw(p256dh), mine = own.getPublicKey();
  const shared = own.computeSecret(theirs);
  const ikm = hkdf(raw(auth), shared, Buffer.concat([Buffer.from("WebPush: info\0"), theirs, mine]), 32);
  const key = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16), nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
  const c = crypto.createCipheriv("aes-128-gcm", key, nonce);
  const body = Buffer.concat([c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(4096);
  return Buffer.concat([salt, size, Buffer.from([mine.length]), mine, body]);
}

/** Proof for the push service that the message comes from us. */
export function pushToken(endpoint: string, k: { publicKey: string; privateKey: string }, now = Date.now()) {
  const pub = raw(k.publicKey), jwk = { kty: "EC", crv: "P-256", d: k.privateKey, x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33, 65)) };
  const part = (o: object) => b64(Buffer.from(JSON.stringify(o)));
  const site = process.env.NEXTAUTH_URL || "";
  const data = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: site.startsWith("https://") ? site : "https://localhost.invalid" })}`;
  const sig = crypto.sign("sha256", Buffer.from(data), { key: crypto.createPrivateKey({ key: jwk as any, format: "jwk" }), dsaEncoding: "ieee-p1363" });
  return `vapid t=${data}.${b64(sig)}, k=${k.publicKey}`;
}

export type Push = { title: string; body: string; url: string; tag: string };
/** Sends to all devices of these people. A device that is gone is forgotten. */
export async function pushTo(personIds: string[], p: Push): Promise<number> {
  const devices: any[] = personIds.length ? await PushDevice.find({ personId: { $in: personIds } }).limit(200).lean() : [];
  if (!devices.length) return 0;
  const keys = await pushKeys(), text = JSON.stringify({ ...p, title: p.title.slice(0, 100), body: p.body.slice(0, 300) });
  let sent = 0;
  await Promise.all(devices.map(async (d) => {
    try {
      if (!pushAddressOk(d.endpoint)) return;
      const r = await fetch(d.endpoint, { method: "POST", redirect: "error", headers: { TTL: "3600", Urgency: "high", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", Authorization: pushToken(d.endpoint, keys) }, body: new Uint8Array(encryptPush(text, d.p256dh, d.auth)), signal: AbortSignal.timeout(10_000) });
      if (r.status === 404 || r.status === 410) await PushDevice.deleteOne({ _id: d._id });
      else if (r.ok) sent++;
      else console.warn("[push]", r.status);
    } catch (e: any) { console.warn("[push]", e?.message); }
  }));
  return sent;
}

/** A customer wrote or calls: tells the person who has this chat, else everyone in the team who may see it. */
export async function pushChat(owners: NumberOwner[], phone: string, p: { title: string; body: string; tag?: string }): Promise<void> {
  const number = owners[0].phoneNumberId;
  for (const key of [...new Set(owners.map(keyOfOwner))]) {
    if (!(await PushDevice.exists({ key }))) continue;
    const [team, given, looking]: any[] = await Promise.all([
      User.find({ $or: [{ _id: { $in: owners.filter((o) => keyOfOwner(o) === key).map((o) => o.userId) } }, { tenantId: key, isTenant: true }, { parentTenantId: key }], accountStatus: { $ne: "suspended" } }).select("isTenant parentTenantId noRights alerts.replyApp").lean(),
      ChatTransfer.findOne({ tenantId: key, phone }).select("transferredTo").lean(),
      // Someone who has this chat on the screen doesn't need it on the phone too
      ChatPresence.find({ key, visible: true, chat: `${number}:${phone}`, at: { $gt: new Date(Date.now() - 25_000) } }).select("_id").lean(),
    ]);
    // Settings → Alerts: no alerts for messages. A call (it has a tag) always rings
    const busy = new Set([...looking.map((x: any) => String(x._id)), ...(p.tag ? [] : team.filter((u: any) => u.alerts?.replyApp === false).map((u: any) => String(u._id)))]), to = given && team.some((u: any) => String(u._id) === String(given.transferredTo)) ? [String(given.transferredTo)] : team.filter((u: any) => !missing(u).includes("allChats")).map((u: any) => String(u._id));
    await pushTo(to.filter((id: string) => !busy.has(id)), { title: p.title, body: p.body, tag: p.tag || `${number}:${phone}`, url: `/chat?phone=${phone}&number=${encodeURIComponent(number)}` });
  }
}
