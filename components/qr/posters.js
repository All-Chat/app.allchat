// Printable counter-stand posters for Smart QR. Each design returns an SVG string
// (1200 x 1700, roughly A6 / table-tent ratio) that can be shown, printed or saved as PNG.
import { BRAND_ICONS } from "@/lib/qr/brandIcons";

export const W = 1200;
export const H = 1700;
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "Arial, Helvetica, sans-serif";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function T(x, y, s, size, { w = 700, fill = "#111", f = SANS, a = "middle", it = false, ls = 0 } = {}) {
  return `<text x="${x}" y="${y}" font-family="${f}" font-size="${size}" font-weight="${w}" fill="${fill}" text-anchor="${a}"${it ? ' font-style="italic"' : ""}${ls ? ` letter-spacing="${ls}"` : ""}>${esc(s)}</text>`;
}

function icon(type, cx, cy, r, { bg = "#fff", ring } = {}) {
  const ic = BRAND_ICONS[type] || BRAND_ICONS.link;
  const [, , vw, vh] = ic.viewBox.split(" ").map(Number);
  const k = (r * 1.05) / Math.max(vw, vh);
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${bg}"${ring ? ` stroke="${ring}" stroke-width="3"` : ""}/>` +
    `<g transform="translate(${cx - (vw * k) / 2} ${cy - (vh * k) / 2}) scale(${k})"><path d="${ic.d}" fill="${ic.color === "#FFFC00" ? "#111" : ic.color}"/></g>`;
}

const LABELS = { google: "Reviews", maps: "Directions", instagram: "Instagram", whatsapp: "WhatsApp", facebook: "Facebook", youtube: "YouTube", website: "Website", menu: "Menu", zomato: "Zomato", swiggy: "Swiggy", phone: "Call", email: "Email", upi: "Pay", star: "Review" };

function iconRow(links, cy, { r = 46, gap = 150, labels = true, color = "#444", bg = "#fff", ring } = {}) {
  const types = [...new Set(links.map((l) => l.type))].slice(0, 5);
  if (!types.length) return "";
  const x0 = W / 2 - ((types.length - 1) * gap) / 2;
  return types.map((t, i) => icon(t, x0 + i * gap, cy, r, { bg, ring }) + (labels ? T(x0 + i * gap, cy + r + 38, LABELS[t] || BRAND_ICONS[t]?.label || "Link", 24, { w: 600, fill: color }) : "")).join("");
}

function qrBlock(src, x, y, s, { card = "#fff", pad = 36, r = 36, brackets, stroke } = {}) {
  let out = `<rect x="${x - pad}" y="${y - pad}" width="${s + pad * 2}" height="${s + pad * 2}" rx="${r}" fill="${card}"${stroke ? ` stroke="${stroke}" stroke-width="3"` : ""}/>`;
  if (brackets) {
    const b = 70, o = pad - 12;
    const X0 = x - o, Y0 = y - o, X1 = x + s + o, Y1 = y + s + o;
    out += `<path d="M${X0} ${Y0 + b}V${Y0 + 18}Q${X0} ${Y0} ${X0 + 18} ${Y0}H${X0 + b}M${X1 - b} ${Y0}H${X1 - 18}Q${X1} ${Y0} ${X1} ${Y0 + 18}V${Y0 + b}M${X0} ${Y1 - b}V${Y1 - 18}Q${X0} ${Y1} ${X0 + 18} ${Y1}H${X0 + b}M${X1 - b} ${Y1}H${X1 - 18}Q${X1} ${Y1} ${X1} ${Y1 - 18}V${Y1 - b}" fill="none" stroke="${brackets}" stroke-width="9" stroke-linecap="round"/>`;
  }
  return out + `<image href="${src}" x="${x}" y="${y}" width="${s}" height="${s}"/>`;
}

const brandTop = (p, y, color, size = 34) => T(W / 2, y, p.name, size, { w: 700, fill: color, ls: 1 });

function stampDots(n, cy, { filled = 2, color = "#fff", on = "#fff", star = "#0f5e46", r = 30, gap = 86 } = {}) {
  const x0 = W / 2 - ((n - 1) * gap) / 2;
  let s = "";
  for (let i = 0; i < n; i++) {
    const x = x0 + i * gap;
    s += i < filled
      ? `<circle cx="${x}" cy="${cy}" r="${r}" fill="${on}"/><path transform="translate(${x - 14} ${cy - 14}) scale(1.17)" d="M12 2l2.9 6.3 6.9.6-5.2 4.6 1.6 6.8L12 16.7 5.8 20.3l1.6-6.8L2.2 8.9l6.9-.6z" fill="${star}"/>`
      : `<circle cx="${x}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="4" stroke-dasharray="8 7"/>`;
  }
  return s;
}

const svg = (body, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${bg}${body}</svg>`;

export const POSTERS = [
  {
    id: "everywhere",
    name: "Find us everywhere",
    draw: (p) => svg(
      brandTop(p, 150, "#334155") +
        T(W / 2, 300, "Find us everywhere,", 84, { fill: "#0f172a" }) +
        T(W / 2, 400, "with one scan", 84, { fill: p.color }) +
        iconRow(p.links, 560, { color: "#475569" }) +
        qrBlock(p.qr, 330, 740, 540, { brackets: p.color }) +
        T(W / 2, 1420, p.stamp ? "Plus a stamp card for our regulars" : (p.tagline || "Reviews, directions & more"), 34, { w: 600, fill: "#475569" }) +
        T(W / 2, 1600, "Scan with your phone camera", 26, { w: 500, fill: "#94a3b8" }),
      `<rect width="${W}" height="${H}" fill="#e9f0fb"/><rect x="40" y="40" width="${W - 80}" height="${H - 80}" rx="56" fill="#f6f9fe"/>`
    ),
  },
  {
    id: "onescan",
    name: "One scan.",
    draw: (p) => {
      const items = [...new Set(p.links.map((l) => LABELS[l.type] || l.label))].slice(0, 5);
      return svg(
        T(110, 170, p.name.toUpperCase(), 30, { a: "start", fill: "#8a7a68", ls: 4 }) +
          T(110, 380, "One", 190, { a: "start", w: 400, f: SERIF, fill: "#2b2118" }) +
          T(110, 560, "scan.", 190, { a: "start", w: 400, f: SERIF, it: true, fill: p.color }) +
          T(110, 650, "Everything about us, in one place.", 36, { a: "start", w: 500, fill: "#6b5d4d" }) +
          items.map((t, i) => `<circle cx="128" cy="${760 + i * 70}" r="9" fill="${p.color}"/>` + T(160, 772 + i * 70, t, 36, { a: "start", w: 600, fill: "#2b2118" })).join("") +
          qrBlock(p.qr, 640, 1060, 440, { card: "#fffdf8", pad: 30, r: 28 }) +
          T(110, 1560, p.stamp ? "Stamp card inside ✦" : (p.tagline || ""), 30, { a: "start", w: 600, fill: "#8a7a68", f: SERIF, it: true }),
        `<rect width="${W}" height="${H}" fill="#f4ece0"/>`
      );
    },
  },
  {
    id: "regulars",
    name: "Navy regulars",
    draw: (p) => svg(
      brandTop(p, 170, "#fca311", 38) +
        T(W / 2, 330, "Scan to be one", 86, { w: 400, f: SERIF, fill: "#fff" }) +
        T(W / 2, 440, "of our regulars", 86, { w: 400, f: SERIF, it: true, fill: "#fff" }) +
        qrBlock(p.qr, 340, 600, 520, { pad: 40, r: 40 }) +
        (p.stamp
          ? stampDots(p.stampTotal, 1330, { filled: 2, color: "#ffffff88", on: "#fca311", star: "#14213d" }) + T(W / 2, 1440, `Collect ${p.stampTotal} stamps: ${p.reward}`, 34, { w: 600, fill: "#e5e7eb" })
          : iconRow(p.links, 1340, { color: "#e5e7eb" })) +
        T(W / 2, 1600, p.tagline || "", 28, { w: 500, fill: "#94a3b8" }),
      `<rect width="${W}" height="${H}" fill="#14213d"/>`
    ),
  },
  {
    id: "yellow",
    name: "Shop page pop",
    draw: (p) => svg(
      T(90, 170, p.name, 40, { a: "start" }) +
        T(90, 330, "SCAN FOR", 120, { a: "start", w: 900 }) +
        T(90, 460, "OUR SHOP", 120, { a: "start", w: 900 }) +
        T(90, 590, "PAGE", 120, { a: "start", w: 900 }) +
        `<path d="M930 470 L1060 600 M1060 600 L1060 500 M1060 600 L960 600" stroke="#111" stroke-width="18" stroke-linecap="round" fill="none"/>` +
        qrBlock(p.qr, 300, 760, 600, { pad: 40, r: 24, stroke: "#111" }) +
        iconRow(p.links, 1560, { labels: false, r: 40, gap: 120, ring: "#111" }),
      `<rect width="${W}" height="${H}" fill="#ffd60a"/>`
    ),
  },
  {
    id: "stamps",
    name: "Collect stamps",
    draw: (p) => svg(
      brandTop(p, 160, "#bfe3d2") +
        T(W / 2, 310, "Collect stamps,", 92, { w: 400, f: SERIF, fill: "#fff" }) +
        T(W / 2, 415, "get rewarded", 92, { w: 400, f: SERIF, it: true, fill: "#bfe3d2" }) +
        `<rect x="170" y="490" width="${W - 340}" height="190" rx="40" fill="#ffffff18"/>` +
        stampDots(Math.min(p.stampTotal || 5, 8), 585, { filled: 3, color: "#ffffffaa", star: "#0f5e46", r: 34, gap: Math.min(110, 760 / Math.max(1, (p.stampTotal || 5) - 1)) }) +
        qrBlock(p.qr, 350, 790, 500) +
        T(W / 2, 1460, p.stamp ? `${p.stampTotal} visits = ${p.reward}` : "Scan to follow, review & find us", 38, { fill: "#fff" }) +
        T(W / 2, 1530, "Plus our reviews, Instagram and more", 28, { w: 500, fill: "#bfe3d2" }),
      `<rect width="${W}" height="${H}" fill="#0f5e46"/>`
    ),
  },
  {
    id: "allofus",
    name: "All of us",
    draw: (p) => svg(
      `<rect x="70" y="70" width="${W - 140}" height="520" rx="56" fill="#ffffff1f"/>` +
        T(140, 230, "All of us,", 110, { a: "start", w: 800, fill: "#fff" }) +
        T(140, 360, "one scan.", 110, { a: "start", w: 800, fill: "#ddd6fe" }) +
        T(140, 470, p.name, 40, { a: "start", w: 600, fill: "#ede9fe" }) +
        qrBlock(p.qr, 330, 720, 540, { pad: 40, r: 44 }) +
        iconRow(p.links, 1480, { color: "#ede9fe" }),
      `<defs><linearGradient id="pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c3aed"/><stop offset="1" stop-color="#4c1d95"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#pg)"/>`
    ),
  },
  {
    id: "blush",
    name: "Scan once",
    draw: (p) => svg(
      `<circle cx="1050" cy="180" r="260" fill="#fbcfe0"/><circle cx="120" cy="1580" r="220" fill="#fbcfe0"/>` +
        brandTop(p, 170, "#9d174d", 36) +
        T(W / 2, 330, "Scan once,", 96, { w: 400, f: SERIF, fill: "#831843" }) +
        T(W / 2, 440, "find us everywhere", 80, { w: 400, f: SERIF, it: true, fill: "#be185d" }) +
        qrBlock(p.qr, 345, 580, 510, { pad: 40, r: 48 }) +
        iconRow(p.links, 1330, { color: "#9d174d" }) +
        T(W / 2, 1520, p.tagline || "Reviews, reels, routes & more", 32, { w: 600, fill: "#9d174d" }),
      `<rect width="${W}" height="${H}" fill="#fde7ee"/>`
    ),
  },
  {
    id: "minimal",
    name: "Minimal brand",
    draw: (p) => svg(
      (p.logo
        ? `<clipPath id="lc"><circle cx="${W / 2}" cy="230" r="90"/></clipPath><circle cx="${W / 2}" cy="230" r="96" fill="#f1f5f4"/><image href="${p.logo}" x="${W / 2 - 80}" y="150" width="160" height="160" clip-path="url(#lc)" preserveAspectRatio="xMidYMid meet"/>`
        : `<circle cx="${W / 2}" cy="230" r="96" fill="${p.color}"/>` + T(W / 2, 262, (p.name || "?").slice(0, 2).toUpperCase(), 80, { fill: "#fff" })) +
        T(W / 2, 430, p.name, 72, { w: 800, fill: "#111827" }) +
        T(W / 2, 500, p.tagline || "Scan to connect with us", 34, { w: 500, fill: "#6b7280" }) +
        qrBlock(p.qr, 350, 640, 500, { pad: 40, r: 40, stroke: "#e5e7eb" }) +
        `<rect x="${W / 2 - 230}" y="1300" width="460" height="96" rx="48" fill="${p.color}"/>` + T(W / 2, 1362, "SCAN ME", 40, { w: 800, fill: "#fff", ls: 4 }) +
        iconRow(p.links, 1530, { labels: false, r: 36, gap: 110, bg: "#f3f4f6" }),
      `<rect width="${W}" height="${H}" fill="#fff"/>`
    ),
  },
];

/** Rasterise a poster SVG to a PNG data URL. */
export async function posterPNG(svgText, scale = 1) {
  const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgText);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const c = document.createElement("canvas");
  c.width = W * scale;
  c.height = H * scale;
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

export function printPoster(pngUrl, title = "Smart QR poster") {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(`<!doctype html><title>${esc(title)}</title><style>@page{size:A6;margin:0}html,body{margin:0}img{width:100%;height:auto;display:block}</style><img src="${pngUrl}" onload="setTimeout(()=>{window.print()},300)">`);
  w.document.close();
  return true;
}
