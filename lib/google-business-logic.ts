/** Google Business: reviews, key points to improve and the comparison with others. Plain functions, safe for the browser and easy to test. */

/** reply: the owner's answer, when the search service tells it */
export type Review = { id: string; name: string; stars: number; text: string; at: string; reply: string; link: string };
/** The loaded reviews, newest first. next: where older ones go on */
export type Loaded = { at: string; list: Review[]; next: string };
export type Rival = { id: string; name: string; stars: number; reviews: number; km: number; address: string; website: string; phone: string; open: string; position: number; mine: boolean };
export type Comparison = { at: string; query: string; km: number; list: Rival[] };
/** Where the owner answers reviews */
export const ANSWER_ON_GOOGLE = "https://business.google.com/reviews";

const MOST_KEPT = 100, WEEK = 7 * 86400_000;
/** Puts newly loaded reviews together with the kept ones. more: older ones were asked for */
export function joinReviews(old: Loaded | null, got: { list: Review[]; next: string }, more: boolean, now = Date.now()): Loaded {
  const has = new Set(got.list.map((r) => r.id)), kept = old?.list || [];
  // What is as new as the loaded ones but not among them was deleted on Google
  const oldest = got.list.map((r) => r.at).filter(Boolean).sort()[0] || "";
  const rest = kept.filter((r) => !has.has(r.id) && (more || !oldest || !r.at || r.at <= oldest));
  // The new ones reach the kept ones: go on after the oldest kept one, so nobody pays twice for the same reviews
  const meet = !more && !!old?.next && kept.some((r) => has.has(r.id)) && now - Date.parse(old.at) < WEEK;
  const list = (more ? [...rest, ...got.list] : [...got.list, ...rest]).slice(0, MOST_KEPT);
  return { at: more && old ? old.at : new Date(now).toISOString(), list, next: list.length >= MOST_KEPT ? "" : meet ? old!.next : got.next };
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

/** list: only when the reviews themselves were loaded */
export type Facts = { reviews?: { average: number; total: number; list: Review[] | null } | null; comparison?: Comparison | null };
export type Point = { id: string; good: boolean; size: 1 | 2 | 3; title: string; why: string; href: string; button: string };
const DAY = 86400_000, plural = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : more}`;

/** What helps the rating, the most important first. What is not known is left out, not counted as bad. now: when the reviews were loaded */
export function keyPoints(f: Facts, now = Date.now()): Point[] {
  const out: Point[] = [];
  const add = (id: string, good: boolean, size: 1 | 2 | 3, title: string, why: string, href: string, button: string) => out.push({ id, good, size, title, why, href, button });
  const R = "/google-reviews", ASK = "/ratings";
  if (f.reviews) {
    const { average, total, list } = f.reviews;
    if (total) {
      const goal = Math.min(4.9, Math.round((Math.floor(average * 10 + 1e-9) / 10 + 0.1) * 10) / 10), need = fiveStarsNeeded(average, total, goal);
      add("stars", average >= 4.5, 3, average >= 4.5 ? `Your rating is ${average.toFixed(1)}, very good` : `About ${plural(need || 1, "new 5-star review")} bring you to ${goal.toFixed(1)}`, average >= 4.5 ? "Keep asking every customer for a review, so it stays this way." : `You have ${average.toFixed(1)} from ${plural(total, "review")}. Ask every customer after a good visit. Never pay or give a gift for a review: Google forbids it.`, ASK, "Ask for reviews");
    }
    if (list) {
      // Without a single answer it is not sure that the search service tells answers at all
      const open = list.filter((r) => !r.reply), bad = open.filter((r) => r.stars <= 3).length;
      if (list.length > open.length) add("answers", !open.length, 3, open.length ? `Answer ${plural(open.length, "review")}${bad ? `, first the ${bad} with 1 to 3 stars` : ""}` : "Your newest reviews are all answered", "People read your answers before they choose. A kind answer can also make an unhappy customer change the stars.", ANSWER_ON_GOOGLE, "Answer on Google");
      const month = list.filter((r) => Date.parse(r.at) > now - 30 * DAY).length;
      add("fresh", month >= 4, 2, month >= 4 ? `${plural(month, "new review")} in 30 days` : list.length ? `Only ${plural(month, "new review")} in 30 days` : "You have no reviews yet", "New reviews count more for people than old ones. Try for one every week.", ASK, "Ask for reviews");
      const c = complaints(list)[0];
      if (c && c.count >= 2) add("complaint", false, 3, `${c.count} unhappy customers write about ${c.topic}`, c.help, R, "Read them");
    }
  }
  if (f.comparison) {
    const a = against(f.comparison);
    if (a.mine && a.stars) {
      const up = a.mine.stars < a.stars ? fiveStarsNeeded(a.mine.stars, a.mine.reviews, Math.round(a.stars * 10) / 10) : 0;
      add("rivals-stars", a.mine.stars >= a.stars, 3, a.mine.stars >= a.stars ? `Your ${a.mine.stars.toFixed(1)} stars are as good as or better than others near you (${a.stars.toFixed(1)})` : `Others near you have ${a.stars.toFixed(1)} stars, you have ${a.mine.stars.toFixed(1)}`, up ? `About ${plural(up, "new 5-star review")} bring you to their average.` : "Keep it this way.", "/google-business/compare", "See the comparison");
      add("rivals-count", a.mine.reviews >= a.reviews, 2, a.mine.reviews >= a.reviews ? "You have more reviews than the average near you" : `Others near you have about ${plural(a.reviews, "review")}, you have ${a.mine.reviews.toLocaleString("en-IN")}`, a.mine.reviews >= a.reviews ? "People trust a rating with many reviews more." : "People trust a rating with many reviews more. Ask every customer, for a few weeks.", "/google-business/compare", "See the comparison");
    }
  }
  return out.sort((a, b) => Number(a.good) - Number(b.good) || b.size - a.size);
}
