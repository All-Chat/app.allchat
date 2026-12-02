/**
 * Built-in language understanding for the appointment assistant.
 * No external AI service: deterministic parsing of how people actually
 * write on WhatsApp ("tomorrow evening", "sat 11am", "next week",
 * "after 4", "kal shaam", "5th dec at 3:30", "first one", "yes").
 * Pure functions only, so it can be tested without a database.
 */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAY_WORDS: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
  ravivar: 0, somvar: 1, mangalvar: 2, budhvar: 3, guruvar: 4, shukravar: 5, shanivar: 6,
};
const ORDINALS: Record<string, number> = {
  first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4, fifth: 5, "5th": 5,
  sixth: 6, "6th": 6, seventh: 7, "7th": 7, eighth: 8, "8th": 8, ninth: 9, "9th": 9, last: -1,
};

export type Intent =
  | "yes"
  | "no"
  | "stop"
  | "cancel_appointment"
  | "reschedule"
  | "book_another"
  | "show_options"
  | "earliest"
  | "greeting"
  | "thanks"
  | "question"
  | "when"
  | "unknown";

export type When = {
  dates: string[]; // explicit candidate dates, in order (empty = not specified)
  dateLabel: string; // human words for what they asked ("tomorrow", "the weekend")
  exactTime: string | null; // HH:mm
  from: number | null; // minutes from midnight
  to: number | null;
  periodLabel: string; // "evening", "after 4 PM"
  earliest: boolean;
};

export type Parsed = {
  intent: Intent;
  when: When;
  pick: number | null; // 1-based option number, -1 = last
  text: string;
};

const pad = (n: number) => String(n).padStart(2, "0");
export const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
};
export const fromMin = (n: number) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;

export function addDaysStr(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export function weekdayStr(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function normalize(text: string) {
  return ` ${String(text || "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[!?,;]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `;
}

const has = (t: string, words: string[]) => words.some((w) => new RegExp(`(^|\\s)${w}(\\s|$)`).test(t));

/** Converts "4", "4pm", "4:30", "16.30" (+ am/pm) to HH:mm with sensible business-hour guesses. */
function toClock(hStr: string, mStr: string | undefined, ampm: string | undefined) {
  let h = Number(hStr);
  const m = mStr ? Number(mStr) : 0;
  if (h > 23 || m > 59) return null;
  if (ampm) {
    const pm = ampm.startsWith("p");
    if (h > 12) return null;
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
  } else if (h >= 1 && h <= 7) {
    h += 12; // "at 4" in a business context means 4 PM
  } else if (h === 12 || h > 12) {
    // keep (noon or 24h clock)
  }
  return fromMin(h * 60 + m);
}

function explicitDate(day: number, month: number, year: number | null, today: string) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const [ty] = today.split("-").map(Number);
  let y = year ?? ty;
  if (y < 100) y += 2000;
  let candidate = `${y}-${pad(month)}-${pad(day)}`;
  // reject impossible dates like 31 Feb
  const check = new Date(Date.UTC(y, month - 1, day));
  if (check.getUTCMonth() !== month - 1) return null;
  if (year === null && candidate < today) {
    y += 1;
    candidate = `${y}-${pad(month)}-${pad(day)}`;
  }
  return candidate;
}

/** Parses dates out of the text and returns the text with those parts removed (so "8 dec" isn't read as 8 o'clock). */
function parseDates(t: string, today: string): { dates: string[]; label: string; rest: string } {
  let rest = t;
  const dates: string[] = [];
  const take = (re: RegExp) => {
    const m = rest.match(re);
    if (m) rest = rest.replace(m[0], " ");
    return m;
  };

  // ISO and numeric dates: 2026-12-08, 08/12, 8-12-2026, 8.12
  let m = take(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) {
    const d = explicitDate(+m[3], +m[2], +m[1], today);
    if (d) dates.push(d);
  }
  m = take(/\b(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?\b(?!\s*(am|pm|baje))/);
  if (m && !dates.length) {
    const d = explicitDate(+m[1], +m[2], m[3] ? +m[3] : null, today);
    if (d) dates.push(d);
  }

  // "8 dec", "8th of december", "dec 8", "december 8th"
  const mon = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*";
  m = take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?${mon}\\.?(?:\\s+(\\d{4}))?\\b`));
  if (m && !dates.length) {
    const d = explicitDate(+m[1], MONTHS.indexOf(m[2].slice(0, 3)) + 1, m[3] ? +m[3] : null, today);
    if (d) dates.push(d);
  }
  m = take(new RegExp(`\\b${mon}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(\\d{4}))?\\b`));
  if (m && !dates.length) {
    const d = explicitDate(+m[2], MONTHS.indexOf(m[1].slice(0, 3)) + 1, m[3] ? +m[3] : null, today);
    if (d) dates.push(d);
  }
  if (dates.length) return { dates, label: "", rest };

  // relative words
  if (take(/\b(day after tomorrow|day after tmrw|parso|parson)\b/)) {
    return { dates: [addDaysStr(today, 2)], label: "the day after tomorrow", rest };
  }
  if (take(/\b(tomorrow|tomorow|tommorow|tommorrow|tmrw|tmr|tmrrw|kal)\b/)) {
    return { dates: [addDaysStr(today, 1)], label: "tomorrow", rest };
  }
  if (take(/\b(today|tonight|aaj|now|right now|abhi)\b/)) {
    return { dates: [today], label: "today", rest };
  }
  m = take(/\bin (\d{1,2}) days?\b/);
  if (m) return { dates: [addDaysStr(today, +m[1])], label: `in ${m[1]} days`, rest };

  // weekend / this week / next week
  const wd = weekdayStr(today);
  if (take(/\b(this |coming |next )?weekend\b/)) {
    const toSat = (6 - wd + 7) % 7;
    const sat = addDaysStr(today, toSat);
    const list = wd === 0 ? [today] : [sat, addDaysStr(sat, 1)];
    return { dates: list, label: "the weekend", rest };
  }
  if (take(/\bnext week\b/)) {
    const toMon = ((1 - wd + 7) % 7) || 7;
    const mon1 = addDaysStr(today, toMon);
    return { dates: Array.from({ length: 7 }, (_, i) => addDaysStr(mon1, i)), label: "next week", rest };
  }
  if (take(/\b(this week|within the week|sometime this week)\b/)) {
    const left = (7 - wd) % 7; // through Sunday
    return { dates: Array.from({ length: left + 1 }, (_, i) => addDaysStr(today, i)), label: "this week", rest };
  }

  // weekday names: "saturday", "next sat", "this friday"
  const words = Object.keys(DAY_WORDS).sort((a, b) => b.length - a.length).join("|");
  m = take(new RegExp(`\\b(next |this |coming )?(${words})\\b`));
  if (m) {
    const target = DAY_WORDS[m[2]];
    let diff = (target - wd + 7) % 7;
    if (m[1]?.trim() === "next" && diff === 0) diff = 7;
    const date = addDaysStr(today, diff);
    const name = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][target];
    return { dates: [date], label: diff === 0 ? "today" : name, rest };
  }

  // "on the 8th", "8th"
  m = take(/\b(?:on )?(?:the )?(\d{1,2})(st|nd|rd|th)\b(?!\s*(option|one|slot))/);
  if (m) {
    const [ty, tm] = today.split("-").map(Number);
    let d = explicitDate(+m[1], tm, ty, today);
    if (!d || d < today) d = explicitDate(+m[1], tm === 12 ? 1 : tm + 1, tm === 12 ? ty + 1 : ty, today);
    if (d) return { dates: [d], label: "", rest };
  }

  return { dates: [], label: "", rest };
}

function parseTimes(rest: string) {
  let exactTime: string | null = null;
  let from: number | null = null;
  let to: number | null = null;
  let periodLabel = "";
  const tm = "(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)?";

  let m = rest.match(new RegExp(`\\bbetween ${tm}\\s*(?:and|to|-)\\s*${tm}`));
  if (m) {
    const a = toClock(m[1], m[2], m[3] || m[6]);
    const b = toClock(m[4], m[5], m[6]);
    if (a && b && toMin(a) < toMin(b)) {
      from = toMin(a);
      to = toMin(b);
      periodLabel = `between ${a} and ${b}`;
    }
    rest = rest.replace(m[0], " ");
  }
  m = rest.match(new RegExp(`\\b(after|from|post) ${tm}`));
  if (m) {
    const a = toClock(m[2], m[3], m[4]);
    if (a) {
      from = toMin(a);
      periodLabel = `after ${a}`;
    }
    rest = rest.replace(m[0], " ");
  }
  m = rest.match(new RegExp(`\\b(before|by|until|till) ${tm}`));
  if (m) {
    const a = toClock(m[2], m[3], m[4]);
    if (a) {
      to = toMin(a);
      periodLabel = periodLabel ? `${periodLabel}, before ${a}` : `before ${a}`;
    }
    rest = rest.replace(m[0], " ");
  }
  m = rest.match(new RegExp(`\\b(around|about|approx|approximately|near|roughly) ${tm}`));
  if (m) {
    const a = toClock(m[2], m[3], m[4]);
    if (a) {
      from = toMin(a) - 60;
      to = toMin(a) + 61;
      exactTime = a;
      periodLabel = `around ${a}`;
    }
    rest = rest.replace(m[0], " ");
  }

  if (!periodLabel) {
    // explicit clock: "4pm", "4:30", "at 4", "16:30", "4 baje"
    m =
      rest.match(/\b(\d{1,2})[:.](\d{2})\s*(am|pm|a\.m\.|p\.m\.)?\b/) ||
      rest.match(/\b(\d{1,2})\s*(am|pm|a\.m\.|p\.m\.)/) ||
      rest.match(/\b(?:at|@)\s*(\d{1,2})\b/) ||
      rest.match(/\b(\d{1,2})\s*(?:baje|bje|o ?clock)\b/);
    if (m) {
      const isColon = /[:.]/.test(m[0]);
      const ampm = isColon ? m[3] : m[2] && /^[ap]/.test(m[2]) ? m[2] : undefined;
      const t = toClock(m[1], isColon ? m[2] : undefined, ampm);
      if (t) exactTime = t;
    }
  }

  if (has(rest, ["noon", "midday", "12 noon"])) exactTime = exactTime || "12:00";
  if (from === null && to === null) {
    if (has(rest, ["morning", "subah", "subha", "mrng", "morn"])) {
      to = 12 * 60;
      periodLabel = "morning";
    } else if (has(rest, ["afternoon", "dopahar", "dopehar", "noonish", "post lunch", "after lunch"])) {
      from = 12 * 60;
      to = 16 * 60;
      periodLabel = "afternoon";
    } else if (has(rest, ["evening", "shaam", "sham", "eve", "tonight", "after work", "after office"])) {
      from = 16 * 60;
      periodLabel = "evening";
    } else if (has(rest, ["lunch", "lunchtime"])) {
      from = 12 * 60;
      to = 14 * 60;
      periodLabel = "lunchtime";
    }
  }
  return { exactTime, from, to, periodLabel };
}

export function parseMessage(raw: string, today: string): Parsed {
  const t = normalize(raw);
  const { dates, label, rest } = parseDates(t, today);
  const times = parseTimes(rest);
  const earliest = has(t, [
    "earliest", "asap", "soonest", "as soon as possible", "first available", "next available",
    "anytime", "any time", "whenever", "any day", "jaldi", "jitna jaldi",
  ]);
  const when: When = {
    dates,
    dateLabel: label,
    exactTime: times.exactTime,
    from: times.from,
    to: times.to,
    periodLabel: times.periodLabel,
    earliest,
  };
  const hasWhen = dates.length > 0 || !!times.exactTime || times.from !== null || times.to !== null || earliest;

  // option picks: "1", "2nd", "the first one", "option 3", "last one"
  let pick: number | null = null;
  const trimmed = t.trim();
  const num = trimmed.match(/^(?:option |no\.? |number |#)?(\d{1,2})$/);
  if (num) pick = +num[1];
  else {
    const ord = trimmed.match(/^(?:the )?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|last|1st|2nd|3rd|4th|5th|6th|7th|8th|9th)(?: one| option| slot)?(?: please| pls| plz)?$/);
    if (ord) pick = ORDINALS[ord[1]];
  }

  let intent: Intent = "unknown";
  const yes = /^(yes|yeah|yea|yep|yup|ya|y|ok|okay|okk|k|sure|confirm|confirmed|book it|book|done|perfect|great|fine|good|sounds good|go ahead|haan|haa|ha|han|ji|ji haan|theek hai|thik hai|chalega|👍|👌|✅)( please| pls| plz| thanks| thank you)?$/;
  const no = /^(no|nope|nah|n|not that|other|another|different|change|nahi|nahin|na|❌)( thanks| thank you| time| one| slot)?$/;
  if (yes.test(trimmed)) intent = "yes";
  else if (no.test(trimmed)) intent = "no";
  else if (/\b(cancel|delete|remove)\b.*\b(appointment|booking|test drive|slot|visit)\b|\bcancel (it|my)\b/.test(t)) intent = "cancel_appointment";
  else if (/\b(reschedule|re-schedule|change (the |my )?(time|date|slot|appointment|booking)|postpone|prepone|move (it|my))\b/.test(t)) intent = "reschedule";
  else if (/^(cancel|stop|exit|quit|never ?mind|not now|later|no thanks|dont want|leave it|rehne do)$/.test(trimmed)) intent = "stop";
  else if (/\b(another|new|one more|second) (appointment|booking|test drive|slot)\b|\bbook (another|again|new)\b/.test(t)) intent = "book_another";
  else if (/\b(show|list|see|what are|which|available|free) (me )?(the )?(dates|days|slots|times|options|availability)\b|^(options|dates|slots|show dates|show slots|availability|menu)$/.test(trimmed)) intent = earliest || dates.length ? "when" : "show_options";
  else if (hasWhen) intent = earliest && !dates.length && !times.exactTime && times.from === null && times.to === null ? "earliest" : "when";
  else if (/^(hi|hii+|hello|hey|hola|namaste|good (morning|afternoon|evening))\b/.test(trimmed)) intent = "greeting";
  else if (/\b(thanks|thank you|thx|ty|dhanyavad|shukriya)\b/.test(t)) intent = "thanks";
  else if (/\?$|\b(what|where|how|which|price|cost|address|location|documents|license|licence)\b/.test(t)) intent = "question";

  if (pick !== null && intent === "unknown") intent = "when";
  return { intent, when, pick, text: raw };
}

/** Name from "my name is Ravi", "I am Ravi Kumar", "this is ravi", or just "Ravi". */
export function parseName(raw: string): string | null {
  let t = String(raw || "").trim().replace(/[.!]+$/, "");
  t = t.replace(/^(hi|hello|hey)[, ]+/i, "");
  t = t.replace(/^(my name is|my name's|name is|i am|i'm|im|this is|its|it's|mera naam|main)\s+/i, "");
  t = t.replace(/\s+(hai|hoon|here)$/i, "");
  if (!/^[\p{L} .'-]{2,40}$/u.test(t)) return null;
  if (/^(yes|no|ok|okay|skip|cancel|stop)$/i.test(t)) return null;
  return t
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}
