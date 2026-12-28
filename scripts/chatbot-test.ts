/** The help bot must know every page of the menu.  Run: npx tsx scripts/chatbot-test.ts */
import assert from "node:assert/strict";
import { rawDocumentation } from "../components/chatbot/knowledge";
import { buildKeywordIndex, chunkDocumentation, keywordScores } from "../components/chatbot/search";
import { categories } from "../components/navConfig";

const chunks = chunkDocumentation(rawDocumentation), index = buildKeywordIndex(chunks);
const answer = (q: string) => {
  const s = keywordScores(index, q), top = Math.max(...s);
  return top > 0.2 ? chunks[s.indexOf(top)] : ""; // the same limit as in Chatbot.tsx
};
const wrong: string[] = [];
for (const c of categories) for (const l of c.items) {
  if (!chunks.some((x) => !x.startsWith("MENU STRUCTURE") && (x.includes(`${c.title} -> ${l.name}`) || (c.items.length === 1 && x.includes(`Go to ${c.title}`))))) wrong.push(`no answer says where ${c.title} -> ${l.name} is`);
  const twice = categories.flatMap((x) => x.items).filter((x) => x.name === l.name).length > 1;
  const a = answer(`How do I use ${l.name}${twice ? ` in ${c.title}` : ""}?`);
  if (!a.toLowerCase().includes(l.name.toLowerCase()) || a.startsWith("MENU STRUCTURE")) wrong.push(`${l.name}: ${a.split("\n")[0]}`);
}
const asked: [string, string][] = [
  ["how to make a ticket", "TICKETS"], ["connect telegram bot", "TELEGRAM INBOX"], ["how to delete my account", "DELETE ACCOUNT"], ["change password", "PASSWORD"],
  ["create otp template", "TEMPLATE TYPES"], ["carousel without products", "CAROUSEL TEMPLATE"], ["which card did the customer click", "CAROUSEL TEMPLATE"], ["install app on iphone", "PHONE APP"],
  ["connect shopify", "ONLINE STORES"], ["connect instagram", "CONNECTED ACCOUNTS"], ["hide this icon", "HIDE THE ASSISTANT"], ["import contacts from excel", "ALL CONTACTS"],
  ["create facebook ads", "CREATE AD CAMPAIGN"], ["upi qr code", "QR GENERATOR"], ["shorten a link", "LINK SHORTENER"], ["renew my plan", "PLAN AND RENEWAL"], ["create a workflow", "CREATE WORKFLOW"], ["how to recharge", "RECHARGE"],
];
for (const [q, start] of asked) if (!answer(q).startsWith(start)) wrong.push(`"${q}" -> ${answer(q).split("\n")[0]}`);
assert.deepEqual(wrong, []);
console.log(`ok: ${chunks.length} answers`);
