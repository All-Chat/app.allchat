/* Renders text the way WhatsApp shows it:
 *   *bold*  _italic_  ~strikethrough~  ```monospace```  `inline code`
 *   "> " quote lines, "- " / "* " bullet lists, "1. " numbered lists.
 * Like WhatsApp, a marker only counts when it hugs the text (no space just
 * inside it) and sits at a word boundary, so "5*3*2" or "snake_case_name"
 * stay as typed. Markers can be combined: *_bold italic_* */

import { Fragment, type ReactNode } from "react";

type Rule = { re: RegExp; wrap: (inner: ReactNode, key: string) => ReactNode; raw?: boolean };

// (^|boundary) MARK (no-space … no-space) MARK (boundary|$)
const mark = (m: string) =>
  new RegExp(`(^|[\\s\\p{P}\\p{S}])${m}(?!\\s)((?:(?!${m}).)*?[^\\s])${m}(?=$|[\\s\\p{P}\\p{S}])`, "u");

const RULES: Rule[] = [
  { re: /()```([\s\S]+?)```/, raw: true, wrap: (t, k) => <code key={k} className="font-mono text-[0.95em]">{t}</code> },
  { re: /(^|[^`])`(?!\s)([^`\n]*?[^\s`])`(?!`)/, raw: true, wrap: (t, k) => <code key={k} className="font-mono text-[0.95em] bg-black/5 rounded px-1">{t}</code> },
  { re: mark("\\*"), wrap: (t, k) => <strong key={k} className="font-bold">{t}</strong> },
  { re: mark("_"), wrap: (t, k) => <em key={k} className="italic">{t}</em> },
  { re: mark("~"), wrap: (t, k) => <s key={k}>{t}</s> },
];

function inline(text: string, key = "w"): ReactNode[] {
  if (!text) return [];
  // earliest match across all rules
  let best: { rule: Rule; m: RegExpExecArray } | null = null;
  for (const rule of RULES) {
    const m = rule.re.exec(text);
    if (m && (!best || m.index + m[1].length < best.m.index + best.m[1].length)) best = { rule, m };
  }
  if (!best) return [text];
  const { rule, m } = best;
  const start = m.index + m[1].length;
  const end = m.index + m[0].length;
  const inner = rule.raw ? m[2] : inline(m[2], `${key}i`);
  return [
    text.slice(0, start),
    rule.wrap(inner, `${key}${start}`),
    ...inline(text.slice(end), `${key}n${end}`),
  ];
}

export function renderWhatsApp(text: string): ReactNode {
  if (!text) return null;
  // Keep ```code blocks``` (which may span lines) whole; format line by line elsewhere.
  const parts = text.split(/(```[\s\S]+?```)/g);
  const out: ReactNode[] = [];
  parts.forEach((part, pi) => {
    if (part.startsWith("```") && part.endsWith("```") && part.length > 6) {
      out.push(<code key={`c${pi}`} className="font-mono text-[0.95em]">{part.slice(3, -3)}</code>);
      return;
    }
    const lines = part.split("\n");
    lines.forEach((line, li) => {
      const k = `${pi}-${li}`;
      let node: ReactNode;
      const quote = /^>\s?(.*)$/.exec(line);
      const bullet = /^[-*]\s+(.*)$/.exec(line);
      const numbered = /^(\d+)\.\s+(.*)$/.exec(line);
      if (quote) {
        node = <span className="inline-block border-l-[3px] border-black/20 pl-2 text-black/70">{inline(quote[1], `q${k}`)}</span>;
      } else if (bullet) {
        node = <span className="inline-flex gap-1.5"><span>•</span><span>{inline(bullet[1], `b${k}`)}</span></span>;
      } else if (numbered) {
        node = <span className="inline-flex gap-1.5"><span>{numbered[1]}.</span><span>{inline(numbered[2], `n${k}`)}</span></span>;
      } else {
        node = inline(line, `l${k}`);
      }
      out.push(<Fragment key={k}>{node}{li < lines.length - 1 ? "\n" : null}</Fragment>);
    });
  });
  return out;
}

/** Drop-in text block: keeps line breaks (whitespace-pre-wrap) and applies WhatsApp formatting. */
export default function WhatsAppText({ text, className = "" }: { text: string; className?: string }) {
  return <span className={`whitespace-pre-wrap break-words ${className}`}>{renderWhatsApp(text)}</span>;
}
