/* eslint-disable @typescript-eslint/no-explicit-any */
/** Sends our emails: codes and API keys. The mail account is set in Admin Panel → Email; its password is kept encrypted. */
import nodemailer from "nodemailer";
import BillingProfile from "@/models/BillingProfile";
import { decryptSecret } from "@/lib/totp";

export type MailAccount = { host: string; port: number; user: string; from: string };
const load = async (): Promise<any> => ((await BillingProfile.findById("allchat").select("mail").lean()) as any)?.mail || {};

export const mailReady = async () => {
  const m = await load();
  return !!(m.host && m.user && m.passEnc);
};

export async function sendMail(to: string, subject: string, text: string, senderName = "AllChat", extra: { html?: string; attachments?: { filename: string; content: Buffer; contentType: string }[] } = {}) {
  const m = await load();
  if (!m.host || !m.user || !m.passEnc) throw new Error("No mail account is set up");
  const t = nodemailer.createTransport({ host: m.host, port: m.port, secure: m.port === 465, requireTLS: m.port !== 465, auth: { user: m.user, pass: decryptSecret(m.passEnc) }, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 25_000 });
  await t.sendMail({ from: { name: senderName, address: m.from || m.user }, to, subject, text, ...extra });
}

/** The reason in easy words, for the admin */
export function mailProblem(e: any): string {
  if (e?.code === "EAUTH") return "The mail server did not accept the email address or password. Gmail needs an app password.";
  if (["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS", "ECONNREFUSED"].includes(e?.code)) return "The mail server could not be reached. Check the server name and port.";
  return String(e?.message || "The email could not be sent").slice(0, 200);
}
