/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Telegram message formatting and personal variables.
 * Client-safe (no server imports): used when sending and for the live previews.
 */

/** Personal details you can put in a message, e.g. "Hi {first_name}". */
export const TG_VARIABLES = ["first_name", "last_name", "full_name", "username"] as const;

/** Swap {first_name} etc. for this person's details. {first_name|friend} sets a fallback. */
export function fillVars(text: string, c: any) {
  const v: Record<string, string> = {
    first_name: c.firstName || "",
    last_name: c.lastName || "",
    full_name: [c.firstName, c.lastName].filter(Boolean).join(" "),
    username: c.username ? `@${c.username}` : "",
  };
  const fallback: Record<string, string> = { first_name: "there", full_name: "there" };
  return text.replace(/\{(first_name|last_name|full_name|username)(?:\|([^}]*))?\}/g, (_m, k: string, fb?: string) => v[k] || (fb !== undefined ? fb : fallback[k] || ""));
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * WhatsApp-style formatting to Telegram HTML:
 * *bold*  _italic_  __underline__  ~strike~  `code`  ||spoiler||  [text](https://link)
 */
export function toTelegramHtml(text: string) {
  // A style may run over several lines (not across an empty line)
  const span = "((?:[^MARK\\n]|\\n(?!\\n))+?)";
  const inner = (mark: string) => span.replace("MARK", mark);
  // Marks may sit next to other marks (*~sale~*), spaces, brackets or punctuation
  const edge = (m: string) => new RegExp(`(^|[\\s(>*_~|])${m}(?!\\s)${inner(m.replace(/\\/g, ""))}(?<!\\s)${m}(?=$|[\\s.,!?:;)<*_~|])`, "gm");
  return esc(text)
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, t: string, u: string) => `<a href="${u.replace(/"/g, "&quot;")}">${t}</a>`)
    .replace(new RegExp(`\\|\\|${inner("|")}\\|\\|`, "g"), "<tg-spoiler>$1</tg-spoiler>")
    .replace(new RegExp(`__(?!\\s)${inner("_")}(?<!\\s)__`, "g"), "<u>$1</u>")
    .replace(edge("\\*"), "$1<b>$2</b>")
    .replace(edge("_"), "$1<i>$2</i>")
    .replace(edge("~"), "$1<s>$2</s>");
}

/* ------------------------------ Toolbar: add / remove a style ------------------------------ */

const MARKS = ["||", "__", "*", "_", "~", "`"];
const MARK_CHARS = /[*_~|`]/;

/**
 * Peel the style marks off both ends: "*~sale~*" -> layers ["*", "~"], inner "sale".
 * ("___x___" is underline + italic: ["__", "_"].)
 */
function peel(core: string) {
  const layers: string[] = [];
  let s = core;
  for (;;) {
    const m = MARKS.find((k) => s.length > k.length * 2 && s.startsWith(k) && s.endsWith(k) && !(k === "_" && s.startsWith("__") !== s.endsWith("__")));
    if (!m) break;
    layers.push(m);
    s = s.slice(m.length, s.length - m.length);
  }
  return { layers, inner: s };
}

const build = (layers: string[], inner: string) => layers.join("") + inner + [...layers].reverse().join("");

/**
 * Toolbar button: add the style to the selection, or take it off if it's already there
 * (also when other styles are around it, e.g. *~sale~*). Several lines selected: every
 * line gets, or loses, the style. Returns the new text and what to select afterwards.
 */
export function toggleMarks(value: string, a: number, b: number, l: string, r = l, placeholder = "text") {
  if (l !== r) {
    // Not a simple pair (e.g. a link): just wrap
    const picked = value.slice(a, b) || placeholder;
    const next = value.slice(0, a) + l + picked + r + value.slice(b);
    return { next, selA: a + l.length, selB: a + l.length + picked.length };
  }
  if (a === b) {
    const next = value.slice(0, a) + l + placeholder + r + value.slice(b);
    return { next, selA: a + l.length, selB: a + l.length + placeholder.length };
  }

  // Selected just the word inside its marks? Take the marks along.
  let A = a;
  let B = b;
  if (!value.slice(a, b).includes("\n")) {
    let x = a;
    let y = b;
    while (x > 0 && MARK_CHARS.test(value[x - 1])) x--;
    while (y < value.length && MARK_CHARS.test(value[y])) y++;
    if (x < a || y > b) {
      const p = peel(value.slice(x, y));
      if (p.layers.length && p.inner === value.slice(a, b)) {
        A = x;
        B = y;
      }
    }
  }

  const sel = value.slice(A, B);
  const parts = sel.split("\n").map((line) => {
    const m = line.match(/^(\s*)([\s\S]*?)(\s*)$/) as RegExpMatchArray;
    return { pre: m[1], core: m[2], post: m[3], ...peel(m[2]) };
  });
  const filled = parts.filter((p) => p.core);
  if (!filled.length) return { next: value, selA: a, selB: b };
  const allOn = filled.every((p) => p.layers.includes(l));
  const out = parts
    .map((p) => {
      if (!p.core) return p.pre + p.post;
      const layers = allOn ? p.layers.filter((k) => k !== l) : p.layers.includes(l) ? p.layers : [...p.layers, l];
      return p.pre + build(layers, p.inner) + p.post;
    })
    .join("\n");
  return { next: value.slice(0, A) + out + value.slice(B), selA: A, selB: A + out.length };
}

const LINK = /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/;

/** If the selection is (or sits inside) a [text](link), return the text without the link. */
export function unlink(value: string, a: number, b: number) {
  const sel = value.slice(a, b);
  const m = sel.match(LINK);
  if (m) return { next: value.slice(0, a) + m[1] + value.slice(b), selA: a, selB: a + m[1].length };
  const tail = value.slice(b).match(/^\]\((https?:\/\/[^\s)]+)\)/);
  if (a > 0 && value[a - 1] === "[" && tail && !sel.includes("]")) {
    return { next: value.slice(0, a - 1) + sel + value.slice(b + tail[0].length), selA: a - 1, selB: b - 1 };
  }
  return null;
}
