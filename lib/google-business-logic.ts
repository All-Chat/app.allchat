/** Google Business: opening hours, key points to improve and the comparison with others. Plain functions, safe for the browser and easy to test. */

export type Range = { from: string; to: string };
/** Monday first. An empty day is a closed day; "24:00" is midnight at the end of the day. */
export type Week = Range[][];
export type SpecialDay = { date: string; closed: boolean; from: string; to: string };
export type Service = { name: string; note: string; price: string };
export type Category = { id: string; label: string };
export type Place = { id: string; /** which connected Google account manages it */ login: string; account: string; name: string; address: string };
export type Profile = {
  name: string; address: string; region: string; phone: string; phones: string[]; website: string; about: string;
  category: Category | null; more: Category[]; hasHours: boolean; /** null: Google holds hours this page can't show */ week: Week | null; special: SpecialDay[];
  closedForNow: boolean; closedForGood: boolean; services: Service[]; fixedServices: number; canServices: boolean; currency: string;
  reviewLink: string; /** Its id on Google Maps */ mapsId: string; mapsLink: string; pending: boolean; verified: boolean; whatsapp: { can: boolean; link: string };
};
export type Review = { id: string; name: string; photo: string; stars: number; text: string; at: string; reply: string; replyState: string; url: string };
export type Post = { id: string; type: string; text: string; title: string; state: string; at: string; when: string; photo: string; link: string };
export type Photo = { id: string; url: string; category: string; at: string; views: number };
export type Rival = { id: string; name: string; stars: number; reviews: number; km: number; address: string; website: string; phone: string; open: string; position: number; mine: boolean };
export type Comparison = { at: string; query: string; km: number; list: Rival[] };
export type Numbers = { id: string; label: string; now: number; before: number }[];

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const G = DAYS.map((d) => d.toUpperCase());
type Time = { hours?: number; minutes?: number };
export type Period = { openDay: string; openTime?: Time; closeDay: string; closeTime?: Time };
type Day = { year?: number; month?: number; day?: number };
export type SpecialPeriod = { startDate: Day; endDate?: Day; openTime?: Time; closeTime?: Time; closed?: boolean };

const two = (n: number) => String(n).padStart(2, "0");
const text = (t?: Time) => `${two(t?.hours || 0)}:${two(t?.minutes || 0)}`;
const time = (s: string): Time => ({ hours: Number(s.slice(0, 2)), minutes: Number(s.slice(3, 5)) });
const isTime = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const nextDate = (s: string) => new Date(Date.parse(`${s}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10);
const day = (s: string): Day => ({ year: Number(s.slice(0, 4)), month: Number(s.slice(5, 7)), day: Number(s.slice(8, 10)) });
const dateText = (d?: Day) => `${d?.year || 0}-${two(d?.month || 0)}-${two(d?.day || 0)}`;

export function weekFromGoogle(periods: Period[]): Week | null {
  const week: Week = DAYS.map(() => []);
  for (const p of periods) {
    const a = G.indexOf(p.openDay), b = G.indexOf(p.closeDay), from = text(p.openTime), to = text(p.closeTime);
    if (a < 0 || b < 0) return null;
    if (a === b && to > from) week[a].push({ from, to });
    // Past midnight, or until midnight
    else if (b === (a + 1) % 7 && to <= from) week[a].push({ from, to: to === "00:00" ? "24:00" : to });
    else return null;
  }
  week.forEach((d) => d.sort((x, y) => x.from.localeCompare(y.from)));
  return week;
}

/** The hours as Google wants them, or what is wrong with them. */
export function weekToGoogle(raw: unknown): Period[] | string {
  if (!Array.isArray(raw) || raw.length !== 7) return "The opening hours are not complete.";
  const out: Period[] = [];
  for (let i = 0; i < 7; i++) {
    if (!Array.isArray(raw[i]) || raw[i].length > 5) return `Check the hours of ${DAYS[i]}.`;
    let last = "";
    for (const r of [...raw[i]].sort((x: Range, y: Range) => String(x?.from).localeCompare(String(y?.from)))) {
      const to = r?.to === "00:00" ? "24:00" : r?.to;
      if (!isTime(r?.from) || !(to === "24:00" || isTime(to))) return `Fill in both times for ${DAYS[i]}.`;
      if (r.from === to) return `The opening and closing time of ${DAYS[i]} are the same.`;
      if (last && r.from < last) return `The times of ${DAYS[i]} overlap.`;
      const night = to < r.from;
      out.push({ openDay: G[i], openTime: time(r.from), closeDay: G[night ? (i + 1) % 7 : i], closeTime: time(to) });
      last = night ? "24:00" : to;
    }
  }
  return out;
}

export const specialFromGoogle = (list: SpecialPeriod[]): SpecialDay[] =>
  list.map((p) => ({ date: dateText(p.startDate), closed: !!p.closed, from: p.closed ? "" : text(p.openTime), to: p.closed ? "" : text(p.closeTime) })).sort((a, b) => a.date.localeCompare(b.date));

export function specialToGoogle(raw: unknown): SpecialPeriod[] | string {
  if (!Array.isArray(raw) || raw.length > 60) return "Too many special days.";
  const out: SpecialPeriod[] = [];
  for (const s of raw) {
    if (!isDate(s?.date)) return "Choose a date for every special day.";
    if (s.closed) { out.push({ startDate: day(s.date), closed: true }); continue; }
    const to = s.to === "00:00" ? "24:00" : s.to;
    if (!isTime(s.from) || !(to === "24:00" || isTime(to)) || s.from === to) return `Fill in the opening and closing time for ${s.date}.`;
    const night = to < s.from;
    if (night && to > "11:59") return `On ${s.date} the closing time is before the opening time.`;
    out.push({ startDate: day(s.date), endDate: day(night ? nextDate(s.date) : s.date), openTime: time(s.from), closeTime: time(to) });
  }
  return out;
}

/** Distance in km between two points on the earth. */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
}

/** How many new 5-star reviews bring the average to `goal`. Null when that can't be reached. */
export function fiveStarsNeeded(average: number, count: number, goal: number): number | null {
  if (goal >= 5 && average < 5) return null;
  if (average >= goal) return 0;
  return Math.ceil((count * (goal - average)) / (5 - goal) - 1e-9);
}

export type Against = { others: number; stars: number; reviews: number; starsPlace: number; reviewsPlace: number; mine: Rival | null; best: Rival | null };
/** My business against the others of the comparison. The average is over others that have reviews. */
export function against(c: Comparison): Against {
  const mine = c.list.find((r) => r.mine) || null, others = c.list.filter((r) => !r.mine), rated = others.filter((r) => r.reviews > 0);
  const sum = (f: (r: Rival) => number) => (rated.length ? rated.reduce((n, r) => n + f(r), 0) / rated.length : 0);
  return {
    others: others.length, stars: sum((r) => r.stars), reviews: Math.round(sum((r) => r.reviews)), mine,
    starsPlace: mine ? 1 + others.filter((r) => r.stars > mine.stars).length : 0,
    reviewsPlace: mine ? 1 + others.filter((r) => r.reviews > mine.reviews).length : 0,
    best: [...rated].sort((a, b) => b.stars - a.stars || b.reviews - a.reviews)[0] || null,
  };
}

const TOPICS: [string, RegExp, string][] = [
  ["waiting time", /\b(wait(ed|ing)?|slow|late|delay(ed)?|der (se|lag\w*|ho\w*)|long time|hours?)\b|देर|इंतज/i, "Tell people the waiting time early, and call them when it is their turn."],
  ["staff and behaviour", /\b(rude|staff|behaviou?r|attitude|unprofessional|ignored?|badtameez|arrogant)\b|व्यवहार|बदतमीज/i, "Talk with the team about it, and greet every customer first."],
  ["price", /\b(expensive|costly|over ?priced?|over ?charg\w+|price|mehn?ga|loot)\b|महंग|लूट/i, "Say the full price before you start, and put prices on your profile."],
  ["quality", /\b(quality|bad|poor|worst|broken|defect\w*|ghatiya|bekaar|kharab|tasteless|bad taste|stale)\b|घटिया|बेकार|खराब/i, "Look at the last complaints one by one, and check the work before the customer gets it."],
  ["cleanliness", /\b(dirty|unclean|hygien\w*|smell\w*|cleanliness|ganda|gandi)\b|गंद/i, "Make a cleaning list with fixed times."],
  ["phone and answers", /\b(phone|call(ed|s)?|no (answer|response|reply)|pick(ed)? up|unreachable)\b|फोन|फ़ोन/i, "Put your WhatsApp number on your profile, and use the away message when you are closed."],
  ["delivery and service", /\b(delivery|(bad|poor|worst|no) service|refund|return(ed)?|not received|cancel(led)?)\b|सर्विस|डिलीवरी/i, "Tell customers each step on WhatsApp, so nobody has to ask."],
];
/** What unhappy people (1 to 3 stars) write about, most often first. */
export function complaints(reviews: Review[]) {
  const low = reviews.filter((r) => r.stars > 0 && r.stars <= 3 && r.text);
  return TOPICS.map(([topic, re, help]) => ({ topic, help, count: low.filter((r) => re.test(r.text)).length })).filter((t) => t.count).sort((a, b) => b.count - a.count);
}

export type Facts = { profile?: Profile | null; reviews?: { average: number; total: number; list: Review[] } | null; posts?: Post[] | null; photos?: Photo[] | null; comparison?: Comparison | null };
export type Point = { id: string; good: boolean; size: 1 | 2 | 3; title: string; why: string; href: string; button: string };
const DAY = 86400_000, plural = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : more}`;

/** Everything that helps the rating and how often people find the business. What Google did not tell is left out, not counted as bad. */
export function keyPoints(f: Facts, now = Date.now()): { score: number; points: Point[] } {
  const out: Point[] = [];
  const add = (id: string, good: boolean, size: 1 | 2 | 3, title: string, why: string, href: string, button: string) => out.push({ id, good, size, title, why, href, button });
  const P = "/google-business/profile", R = "/google-reviews";
  if (f.reviews) {
    const { average, total, list } = f.reviews;
    const open = list.filter((r) => !r.reply), bad = open.filter((r) => r.stars <= 3).length;
    add("answers", !open.length, 3, open.length ? `Answer ${plural(open.length, "review")}${bad ? `, first the ${bad} with 1 to 3 stars` : ""}` : "Your newest reviews are all answered", "People read your answers before they choose. A kind answer can also make an unhappy customer change the stars.", R, "Answer now");
    if (total) {
      const goal = Math.min(4.9, Math.round((Math.floor(average * 10 + 1e-9) / 10 + 0.1) * 10) / 10), need = fiveStarsNeeded(average, total, goal);
      add("stars", average >= 4.5, 3, average >= 4.5 ? `Your rating is ${average.toFixed(1)}, very good` : `About ${plural(need || 1, "new 5-star review")} bring you to ${goal.toFixed(1)}`, average >= 4.5 ? "Keep asking every customer for a review, so it stays this way." : `You have ${average.toFixed(1)} from ${plural(total, "review")}. Ask every customer after a good visit. Never pay or give a gift for a review: Google forbids it.`, R, "Ask for reviews");
    }
    const newest = Math.max(0, ...list.map((r) => Date.parse(r.at) || 0)), month = list.filter((r) => Date.parse(r.at) > now - 30 * DAY).length;
    add("fresh", month >= 4, 2, month >= 4 ? `${plural(month, "new review")} in 30 days` : newest ? `Only ${plural(month, "new review")} in 30 days` : "You have no reviews yet", "New reviews count more for people than old ones. Try for one every week.", R, "Ask for reviews");
    const c = complaints(list)[0];
    if (c && c.count >= 2) add("complaint", false, 3, `${c.count} unhappy customers write about ${c.topic}`, c.help, R, "Read them");
  }
  const p = f.profile;
  if (p) {
    if (!p.verified) add("verified", false, 3, "Google has not confirmed your business", "Until you confirm it with Google, people may not see your changes.", p.mapsLink || "https://business.google.com", "Open Google");
    add("about", p.about.length >= 250, 2, p.about.length >= 250 ? "Your description is good" : p.about ? "Write a longer description" : "Write a description", "Say what you do, for whom and where. Google allows 750 letters.", P, "Change");
    add("hours", p.hasHours, 3, p.hasHours ? "Your opening hours are filled in" : "Fill in your opening hours", "Google shows open businesses first. Wrong hours are a common reason for 1 star.", P, "Change");
    add("special", p.special.some((s) => Date.parse(s.date) >= now - DAY), 1, p.special.some((s) => Date.parse(s.date) >= now - DAY) ? "Your next special days are filled in" : "Add your next holidays", "So nobody stands in front of a closed door on a festival.", P, "Add days");
    add("phone", !!p.phone, 2, p.phone ? "Your phone number is there" : "Add your phone number", "People can call with one tap.", P, "Change");
    add("website", !!p.website, 2, p.website ? "Your website is there" : "Add your website", "No website? Use a link that opens your WhatsApp chat.", P, "Change");
    if (p.whatsapp.can) add("whatsapp", !!p.whatsapp.link, 2, p.whatsapp.link ? "People can write to you on WhatsApp from Google" : "Add a WhatsApp button on Google", "Customers from Google land straight in your Live Chat.", P, "Add it");
    add("more", p.more.length > 0, 1, p.more.length ? "You use more than one category" : "Add a second category", "Only what really fits, for example \"Bakery\" and \"Cake shop\". You are found for more searches.", P, "Change");
    if (p.canServices) add("services", p.services.length + p.fixedServices >= 3, 2, p.services.length + p.fixedServices >= 3 ? "Your services are listed" : "List your services", "Write at least 3, with prices if you can. Google can find you for each of them.", P, "Add services");
  }
  if (f.photos) add("photos", f.photos.length >= 10, 2, f.photos.length >= 10 ? "You have enough photos" : `Add photos: you have ${f.photos.length}, 10 is a good start`, "Show the outside, the inside, your team and your work. Real photos, not pictures from the internet.", "/google-business/photos", "Add photos");
  if (f.posts) {
    const fresh = f.posts.some((x) => Date.parse(x.at) > now - 14 * DAY);
    add("posts", fresh, 1, fresh ? "You posted in the last 2 weeks" : "Write a post", "An offer or news every week shows that you are active.", "/google-business/posts", "Write a post");
  }
  if (f.comparison) {
    const a = against(f.comparison);
    if (a.mine && a.stars) {
      const up = a.mine.stars < a.stars ? fiveStarsNeeded(a.mine.stars, a.mine.reviews, Math.round(a.stars * 10) / 10) : 0;
      add("rivals-stars", a.mine.stars >= a.stars, 3, a.mine.stars >= a.stars ? `Your ${a.mine.stars.toFixed(1)} stars are as good as or better than others near you (${a.stars.toFixed(1)})` : `Others near you have ${a.stars.toFixed(1)} stars, you have ${a.mine.stars.toFixed(1)}`, up ? `About ${plural(up, "new 5-star review")} bring you to their average.` : "Keep it this way.", "/google-business/compare", "See the comparison");
      add("rivals-count", a.mine.reviews >= a.reviews, 2, a.mine.reviews >= a.reviews ? "You have more reviews than the average near you" : `Others near you have about ${plural(a.reviews, "review")}, you have ${a.mine.reviews.toLocaleString("en-IN")}`, a.mine.reviews >= a.reviews ? "People trust a rating with many reviews more." : "People trust a rating with many reviews more. Ask every customer, for a few weeks.", "/google-business/compare", "See the comparison");
    }
  }
  const all = out.reduce((n, x) => n + x.size, 0), good = out.reduce((n, x) => n + (x.good ? x.size : 0), 0);
  return { score: all ? Math.round((good / all) * 100) : 0, points: out.sort((a, b) => Number(a.good) - Number(b.good) || b.size - a.size) };
}

export const POST_TYPES = { STANDARD: "News", OFFER: "Offer", EVENT: "Event" } as const;
export const POST_BUTTONS = { "": "No button", CALL: "Call now", BOOK: "Book", ORDER: "Order online", SHOP: "Shop", LEARN_MORE: "Learn more", SIGN_UP: "Sign up" } as const;
const web = (s: string) => { try { return /^https?:$/.test(new URL(s).protocol); } catch { return false; } };
export const webLink = (raw: unknown) => { const s = String(raw || "").trim(); if (!s) return ""; const u = /^https?:\/\//i.test(s) ? s : `https://${s}`; return web(u) && /\.[a-z]{2,}/i.test(new URL(u).hostname) ? u : null; };

/** A post as Google wants it, or what is wrong with it. */
export function postToGoogle(b: Record<string, unknown>, now = Date.now()): Record<string, unknown> | string {
  const s = (k: string, most = 1500) => String(b[k] ?? "").trim().slice(0, most + 1);
  const type = s("type") as keyof typeof POST_TYPES, summary = s("text"), button = s("button") as keyof typeof POST_BUTTONS;
  if (!(type in POST_TYPES)) return "Choose what kind of post it is.";
  if (!summary) return "Write the text of the post.";
  if (summary.length > 1500) return "Google takes 1,500 letters at most.";
  if (!(button in POST_BUTTONS)) return "Choose one of the buttons.";
  const out: Record<string, unknown> = { languageCode: "en", summary, topicType: type };
  if (type !== "STANDARD") {
    const title = s("title", 58), from = s("from"), to = s("to");
    if (!title || title.length > 58) return "Write a title of 58 letters at most.";
    if (!isDate(from) || !isDate(to)) return "Choose the first and the last day.";
    if (to < from) return "The last day is before the first day.";
    if (Date.parse(`${to}T23:59:59Z`) < now - DAY) return "The last day is already over.";
    out.event = { title, schedule: { startDate: day(from), endDate: day(to), startTime: { hours: 0, minutes: 0 }, endTime: { hours: 23, minutes: 59 } } };
  }
  if (type === "OFFER") {
    const link = webLink(b.url);
    if (link === null) return "This link is not right.";
    const offer = { ...(s("code", 58) ? { couponCode: s("code", 57) } : {}), ...(link ? { redeemOnlineUrl: link } : {}), ...(s("terms", 1000) ? { termsConditions: s("terms", 999) } : {}) };
    if (Object.keys(offer).length) out.offer = offer;
  } else if (button) {
    const link = webLink(b.url);
    if (button !== "CALL" && !link) return "Write the link the button opens.";
    out.callToAction = { actionType: button, ...(button === "CALL" ? {} : { url: link }) };
  }
  const when = s("when");
  if (when) {
    const at = Date.parse(when);
    if (!at || at < now + 5 * 60_000) return "Choose a time at least 5 minutes from now.";
    out.scheduledTime = new Date(at).toISOString();
  }
  return out;
}
