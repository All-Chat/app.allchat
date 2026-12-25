/**
 * "Suggest reply" and "Summary" of Live Chat without any AI: from the team's saved quick replies, from answers the team
 * gave to the same question before, and else a short polite reply in the customer's language. Works on plain rows, so it
 * is easy to test.
 */
import { isHinglish, languageOf } from "@/lib/languages";

export type Row = { text?: string; direction?: string; messageType?: string; templateBodyText?: string; templateName?: string; createdAt?: Date | string; mediaUrl?: string | null };
export type Suggestion = { text: string; from: "quick" | "before" | "ready" };

const SMALL = new Set("a an the is are was were be do does did can could i me my we our you your it its this that what which who whom how when where why will would should please tell about any some have has had am as if so just also of in on at for from by with and or not no to hai hain ka ki ke ko se me mein aap ap hum mujhe muje kya kab kaise kahan ye yeh ho raha rahi rahe bhi tha thi h hu hoon chahiye batao bataye karo kar do sir madam bhai ji है हैं का की के को से में आप हम मुझे क्या कब कैसे कहाँ यह हो रहा रही भी था थी चाहिए बताओ जी".split(" "));
/** Different words for the same thing count as the same */
const SAME: Record<string, string> = Object.fromEntries(
  ["price prices rate rates cost costs charge charges kitna kitne kitni daam kimat keemat bhav quotation quote कीमत दाम भाव रेट कितना कितने", "address location pata shop store dukan dukaan पता दुकान", "delivery deliver delivered shipping ship courier dispatch parcel डिलीवरी", "order orders ऑर्डर आर्डर", "time timing timings open close khula hours समय", "payment pay paid upi paisa paise पैसे पेमेंट", "return returns refund wapas वापस", "catalogue catalog list brochure menu"]
    .flatMap((g) => { const w = g.split(" "); return w.map((x) => [x, w[0]]); }),
);
export const keyWords = (t: string) => [...new Set((t.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []).filter((w) => w.length > 1 && !SMALL.has(w)).map((w) => SAME[w] || w))];
const share = (a: string[], b: string[]) => (a.length ? a.filter((w) => b.includes(w)).length / a.length : 0);

type Lang = "en" | "hi" | "mix";
const READY: Record<string, Record<Lang, string>> = {
  hello: { en: "Hello! 👋 How can we help you?", hi: "नमस्ते! 👋 हम आपकी क्या मदद कर सकते हैं?", mix: "Namaste! 👋 Hum aapki kya madad kar sakte hain?" },
  thanks: { en: "You're welcome! 😊 Tell us if you need anything else.", hi: "आपका स्वागत है! 😊 कुछ और चाहिए तो बताइए।", mix: "Aapka swagat hai! 😊 Kuch aur chahiye to bataiye." },
  price: { en: "Thank you for asking. Which product do you want the price for, and how many?", hi: "पूछने के लिए धन्यवाद। आपको किस प्रोडक्ट की कीमत चाहिए, और कितने पीस?", mix: "Poochne ke liye dhanyavad. Aapko kis product ki price chahiye, aur kitne piece?" },
  delivery: { en: "Please send us your order number. We will check it and tell you.", hi: "कृपया अपना ऑर्डर नंबर भेजिए। हम देखकर आपको बताते हैं।", mix: "Kripya apna order number bhejiye. Hum check karke aapko batate hain." },
  problem: { en: "We are sorry about this. Please tell us what happened, with a photo if you can. We will look at it right away.", hi: "इसके लिए हमें खेद है। कृपया बताइए क्या हुआ, और हो सके तो फोटो भेजिए। हम तुरंत देखते हैं।", mix: "Iske liye humein khed hai. Kripya bataiye kya hua, aur ho sake to photo bhejiye. Hum turant dekhte hain." },
  call: { en: "Sure. At what time can we call you?", hi: "ज़रूर। हम आपको किस समय कॉल करें?", mix: "Zaroor. Hum aapko kis time call karein?" },
  file: { en: "Thank you, we have received it. We will check it and reply soon.", hi: "धन्यवाद, हमें मिल गया है। हम देखकर जल्दी जवाब देते हैं।", mix: "Dhanyavad, humein mil gaya hai. Hum dekhkar jaldi reply karte hain." },
  other: { en: "Thank you for your message. We will check this and reply soon.", hi: "आपके मैसेज के लिए धन्यवाद। हम देखकर जल्दी जवाब देते हैं।", mix: "Aapke message ke liye dhanyavad. Hum check karke jaldi reply karte hain." },
};
const about = (t: string): string => {
  const w = keyWords(t), has = (...x: string[]) => x.some((y) => w.includes(y));
  if (/\b(not working|broken|damaged?|defect|wrong|complain|kharab|galat|toot)|खराब|गलत|टूट/i.test(t) || has("return")) return "problem";
  if (has("price")) return "price";
  if (has("delivery", "order")) return "delivery";
  if (/\b(call me|call back|phone karo|call karo)\b|कॉल/i.test(t)) return "call";
  if (/\b(thanks?|thank you|thx|dhanya?w?v?ad|shukriya)\b|धन्यवाद|शुक्रिया/i.test(t)) return "thanks";
  if (w.length <= 3 && /^\W*(hi+|hello+|hey+|namaste|namaskar|good (morning|afternoon|evening)|salaam)\b|^\s*नमस्/i.test(t)) return "hello";
  return "other";
};
/** A past answer may hold somebody's own details; those are never offered for another customer. */
const personal = (t: string) => /\d{5,}|@|https?:|₹\s*\d|#\d/i.test(t) || t.length > 700;

export function suggest(last: Row, quick: { title: string; text: string }[], before: { question: string; answer: string }[]): Suggestion {
  const text = String(last.text || "").trim();
  const lang: Lang = /[\u0900-\u097F]/.test(text) ? "hi" : isHinglish(text) ? "mix" : "en";
  if (!text) return { text: READY.file[lang], from: "ready" };
  const w = keyWords(text);
  const best = quick
    .map((q) => { const title = keyWords(q.title); return { q, score: Math.max(title.length ? share(title, w) : 0, share(w, keyWords(`${q.title} ${q.text}`))) }; })
    .sort((a, b) => b.score - a.score)[0];
  if (w.length && best?.score >= 0.6) return { text: best.q.text, from: "quick" };
  const old = before
    .filter((b) => !personal(b.answer) && languageOf(b.answer) === languageOf(text))
    .map((b) => { const q = keyWords(b.question); return { b, score: Math.min(share(w, q), share(q, w)) }; })
    .sort((a, b) => b.score - a.score)[0];
  if (w.length >= 2 && old?.score >= 0.7) return { text: old.b.answer, from: "before" };
  return { text: READY[about(text)][lang], from: "ready" };
}

const short = (t: string, n = 140) => { const x = t.replace(/\s+/g, " ").trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The most important facts of the chat, at most six lines. */
export function summarize(rows: Row[]): string {
  const said = (m: Row) => String(m.text || "").trim();
  const inn = rows.filter((m) => m.direction === "in"), out = rows.filter((m) => m.direction !== "in");
  const asks = (t: string) => /[?？؟]/.test(t) || /^(what|how|when|where|why|which|who|can|could|do|does|is|are|kya|kab|kaise|kitn|kahan)/i.test(t) || /क्या|कब|कैसे|कितन|कहाँ/.test(t) || (isHinglish(t) && /\b(kya|kab|kaise|kitn\w+|kahan?|batao|chahiye|bhejo)\b/i.test(t));
  const lines: string[] = [];
  const day = (d?: Date | string) => (d ? new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }) : "");
  if (rows.length) lines.push(`Last ${count(rows.length, "message")}${day(rows[0].createdAt) ? `, since ${day(rows[0].createdAt)}` : ""}: ${inn.length} from the customer, ${out.length} from you`);
  const texts = inn.filter((m) => said(m));
  const first = texts.find((m) => asks(said(m)) || keyWords(said(m)).length >= 2);
  if (first) lines.push(`Customer wanted: "${short(said(first))}"`);
  const lastOut = rows.map((m) => m.direction !== "in").lastIndexOf(true);
  const open = rows.slice(lastOut + 1).filter((m) => m.direction === "in");
  const reply = [...out].reverse().find((m) => said(m) || m.templateBodyText);
  if (reply) lines.push(`Your last answer: "${short(String(reply.templateBodyText || reply.text))}"`);
  if (open.length) {
    const q = open.filter((m) => asks(said(m)));
    lines.push(`Waiting for your answer: ${(q.length ? q : open).slice(-3).map((m) => (said(m) ? `"${short(said(m), 100)}"` : `a ${m.messageType || "file"}`)).join(", ")}`);
  } else if (inn.length) lines.push("Nothing is waiting: the last message is yours");
  else lines.push("The customer has not written yet");
  const all = rows.map((m) => `${m.text || ""} ${m.templateBodyText || ""}`).join(" ");
  const facts = [...new Set([...(all.match(/(?:₹|\brs\.?|\binr)\s?\d[\d,]*(?:\.\d+)?/gi) || []), ...(all.match(/#[A-Z0-9-]{3,}/gi) || [])].map((x) => x.trim()))].slice(0, 5);
  if (facts.length) lines.push(`Mentioned: ${facts.join(", ")}`);
  const files = inn.filter((m) => ["image", "video", "document", "audio"].includes(String(m.messageType)));
  if (files.length && lines.length < 6) lines.push(`Customer sent ${count(files.length, "photo or file", "photos or files")}`);
  return lines.slice(0, 6).map((l) => `- ${l}`).join("\n");
}
