// QR drawing engine. Draws on a real <canvas> or on the SVG recorder in
// components/QRCodeGenerater/svgCanvas.js, so every design exports as PNG, JPEG and true SVG.
import QRCode from "qrcode";
import { getPositions } from "qrcode/lib/core/alignment-pattern.js";

export const DOT_STYLES = [
  { id: "square", label: "Square" },
  { id: "rounded", label: "Rounded" },
  { id: "dots", label: "Dots" },
  { id: "tiny", label: "Tiny dots" },
  { id: "fluid", label: "Fluid" },
  { id: "classy", label: "Classy" },
  { id: "diamond", label: "Diamond" },
  { id: "vertical", label: "Vertical" },
  { id: "horizontal", label: "Horizontal" },
  { id: "star", label: "Stars" },
  { id: "heart", label: "Hearts" },
  { id: "cross", label: "Plus" },
  { id: "mosaic", label: "Mosaic" },
];

export const EYE_FRAMES = [
  { id: "square", label: "Square" },
  { id: "rounded", label: "Rounded" },
  { id: "cushion", label: "Soft" },
  { id: "circle", label: "Circle" },
  { id: "leaf", label: "Leaf" },
  { id: "dotted", label: "Dotted" },
];

export const EYE_BALLS = [
  { id: "square", label: "Square" },
  { id: "rounded", label: "Rounded" },
  { id: "circle", label: "Circle" },
  { id: "leaf", label: "Leaf" },
  { id: "diamond", label: "Diamond" },
  { id: "star", label: "Star" },
];

export const FRAMES = [
  { id: "none", label: "No frame" },
  { id: "banner-bottom", label: "Banner" },
  { id: "banner-top", label: "Top banner" },
  { id: "bubble", label: "Bubble" },
  { id: "pill", label: "Button" },
  { id: "corners", label: "Viewfinder" },
  { id: "square", label: "Square" },
  { id: "rounded", label: "Rounded" },
  { id: "polaroid", label: "Polaroid" },
  { id: "circle", label: "Circle" },
];

export const DEFAULT_DESIGN = {
  dotStyle: "square",
  eyeFrame: "square",
  eyeBall: "square",
  fg: "#1f2937",
  bg: "#ffffff",
  eyeColor: "#0f766e",
  eyeBallColor: "#0f766e",
  gradient: { enabled: false, type: "linear", c1: "#0f766e", c2: "#1e3a8a", angle: 45 },
  transparent: false,
  errorLevel: "H",
  margin: 2,
  logoSize: 22,
  logoBg: "#ffffff",
  logoShape: "rounded",
  logoBgOn: true,
  frame: "none",
  frameText: "SCAN ME",
  frameColor: "#0f766e",
  frameTextColor: "#ffffff",
};

const g = (c1, c2, angle = 45, type = "linear") => ({ enabled: true, type, c1, c2, angle });
export const PRESETS = [
  { id: "classic", name: "Classic", d: { dotStyle: "square", eyeFrame: "square", eyeBall: "square", fg: "#111827", eyeColor: "#111827", eyeBallColor: "#111827" } },
  { id: "teal", name: "Teal Soft", d: { dotStyle: "rounded", eyeFrame: "cushion", eyeBall: "rounded", fg: "#134e4a", eyeColor: "#0f766e", eyeBallColor: "#0f766e" } },
  { id: "insta", name: "Insta Glow", d: { dotStyle: "dots", eyeFrame: "circle", eyeBall: "circle", gradient: g("#7c3aed", "#f97316", 45), eyeColor: "#c026d3", eyeBallColor: "#f97316" } },
  { id: "ocean", name: "Ocean", d: { dotStyle: "fluid", eyeFrame: "cushion", eyeBall: "circle", gradient: g("#0ea5e9", "#1e3a8a", 0, "radial"), eyeColor: "#1e3a8a", eyeBallColor: "#0284c7" } },
  { id: "sunset", name: "Sunset", d: { dotStyle: "classy", eyeFrame: "leaf", eyeBall: "leaf", gradient: g("#e11d48", "#f59e0b", 135), eyeColor: "#be123c", eyeBallColor: "#c2410c" } },
  { id: "forest", name: "Forest", d: { dotStyle: "vertical", eyeFrame: "rounded", eyeBall: "rounded", fg: "#14532d", eyeColor: "#15803d", eyeBallColor: "#14532d" } },
  { id: "royal", name: "Royal", d: { dotStyle: "horizontal", eyeFrame: "cushion", eyeBall: "rounded", gradient: g("#4338ca", "#7e22ce", 90), eyeColor: "#312e81", eyeBallColor: "#7e22ce" } },
  { id: "gold", name: "Gold", d: { dotStyle: "diamond", eyeFrame: "leaf", eyeBall: "rounded", fg: "#713f12", bg: "#fffbeb", eyeColor: "#a16207", eyeBallColor: "#ca8a04", logoBg: "#fffbeb" } },
  { id: "candy", name: "Candy", d: { dotStyle: "heart", eyeFrame: "circle", eyeBall: "circle", fg: "#be185d", eyeColor: "#db2777", eyeBallColor: "#be185d" } },
  { id: "starry", name: "Starry", d: { dotStyle: "star", eyeFrame: "square", eyeBall: "square", fg: "#1e3a8a", eyeColor: "#1e3a8a", eyeBallColor: "#0e7490" } },
  { id: "mosaic", name: "Mosaic", d: { dotStyle: "mosaic", eyeFrame: "dotted", eyeBall: "square", fg: "#334155", eyeColor: "#0f172a", eyeBallColor: "#0f172a" } },
  { id: "plus", name: "Swiss", d: { dotStyle: "cross", eyeFrame: "square", eyeBall: "square", fg: "#b91c1c", eyeColor: "#7f1d1d", eyeBallColor: "#b91c1c" } },
  { id: "mint", name: "Mint Café", d: { dotStyle: "tiny", eyeFrame: "cushion", eyeBall: "rounded", fg: "#065f46", bg: "#ecfdf5", eyeColor: "#047857", eyeBallColor: "#065f46", logoBg: "#ecfdf5" } },
  { id: "indigo", name: "Indigo", d: { dotStyle: "dots", eyeFrame: "rounded", eyeBall: "circle", fg: "#1e1b4b", bg: "#eef2ff", eyeColor: "#4338ca", eyeBallColor: "#1e1b4b", logoBg: "#eef2ff" } },
  { id: "whatsapp", name: "WhatsApp", d: { dotStyle: "rounded", eyeFrame: "circle", eyeBall: "circle", fg: "#075E54", eyeColor: "#25D366", eyeBallColor: "#128C7E" } },
  { id: "spotify", name: "Spotify", d: { dotStyle: "dots", eyeFrame: "cushion", eyeBall: "circle", fg: "#191414", eyeColor: "#1DB954", eyeBallColor: "#1DB954" } },
  { id: "tiktok", name: "TikTok", d: { dotStyle: "square", eyeFrame: "rounded", eyeBall: "square", fg: "#111111", eyeColor: "#EE1D52", eyeBallColor: "#111111" } },
  { id: "paypal", name: "PayPal", d: { dotStyle: "rounded", eyeFrame: "rounded", eyeBall: "rounded", fg: "#003087", eyeColor: "#009cde", eyeBallColor: "#003087" } },
  { id: "youtube", name: "YouTube", d: { dotStyle: "fluid", eyeFrame: "cushion", eyeBall: "rounded", fg: "#282828", eyeColor: "#FF0000", eyeBallColor: "#FF0000" } },
  { id: "upi", name: "UPI Pay", d: { dotStyle: "classy", eyeFrame: "leaf", eyeBall: "leaf", gradient: g("#5f259f", "#097939", 135), eyeColor: "#5f259f", eyeBallColor: "#097939" } },
];

/* ---------------- shape helpers (each adds one sub-path) ---------------- */

function rr(ctx, x, y, w, h, r) {
  if (typeof r === "number") r = { tl: r, tr: r, br: r, bl: r };
  const m = Math.min(w, h) / 2;
  const tl = Math.min(r.tl || 0, m), tr = Math.min(r.tr || 0, m), br = Math.min(r.br || 0, m), bl = Math.min(r.bl || 0, m);
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  if (tr) ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  if (br) ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  if (bl) ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  if (tl) ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
}
export const roundedRectPath = rr;

function circle(ctx, cx, cy, r) {
  ctx.moveTo(cx + r, cy);
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
}

function diamond(ctx, x, y, s) {
  ctx.moveTo(x + s / 2, y);
  ctx.lineTo(x + s, y + s / 2);
  ctx.lineTo(x + s / 2, y + s);
  ctx.lineTo(x, y + s / 2);
  ctx.closePath();
}

function star(ctx, x, y, s) {
  const cx = x + s / 2, cy = y + s / 2, R = s / 2, r = R * 0.56;
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r : R;
    const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
}

function heart(ctx, x, y, s) {
  const w = s, h = s;
  ctx.moveTo(x + w / 2, y + h * 0.92);
  ctx.bezierCurveTo(x + w * 0.1, y + h * 0.6, x - w * 0.05, y + h * 0.28, x + w * 0.22, y + h * 0.12);
  ctx.bezierCurveTo(x + w * 0.38, y + h * 0.02, x + w * 0.5, y + h * 0.14, x + w / 2, y + h * 0.26);
  ctx.bezierCurveTo(x + w * 0.5, y + h * 0.14, x + w * 0.62, y + h * 0.02, x + w * 0.78, y + h * 0.12);
  ctx.bezierCurveTo(x + w * 1.05, y + h * 0.28, x + w * 0.9, y + h * 0.6, x + w / 2, y + h * 0.92);
  ctx.closePath();
}

function cross(ctx, x, y, s) {
  const a = s * 0.3, b = s * 0.7;
  ctx.moveTo(x + a, y); ctx.lineTo(x + b, y); ctx.lineTo(x + b, y + a); ctx.lineTo(x + s, y + a);
  ctx.lineTo(x + s, y + b); ctx.lineTo(x + b, y + b); ctx.lineTo(x + b, y + s); ctx.lineTo(x + a, y + s);
  ctx.lineTo(x + a, y + b); ctx.lineTo(x, y + b); ctx.lineTo(x, y + a); ctx.lineTo(x + a, y + a);
  ctx.closePath();
}

const rand = (r, c) => {
  const v = Math.sin(r * 12.9898 + c * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** Shape used for an eye frame (outer 7x7) or eye ball (inner 3x3). */
function eyeShape(ctx, kind, x, y, s) {
  switch (kind) {
    case "rounded": return rr(ctx, x, y, s, s, s * 0.22);
    case "cushion": return rr(ctx, x, y, s, s, s * 0.38);
    case "circle": return circle(ctx, x + s / 2, y + s / 2, s / 2);
    case "leaf": return rr(ctx, x, y, s, s, { tl: s * 0.5, tr: s * 0.08, br: s * 0.5, bl: s * 0.08 });
    case "diamond": return diamond(ctx, x - s * 0.02, y - s * 0.02, s * 1.04);
    case "star": return star(ctx, x - s * 0.04, y - s * 0.04, s * 1.08);
    default: return rr(ctx, x, y, s, s, 0);
  }
}

function makeFill(ctx, color, grad, area) {
  if (!grad?.enabled) return color;
  const { x, y, s } = area;
  let gr;
  if (grad.type === "radial") {
    gr = ctx.createRadialGradient(x + s / 2, y + s / 2, 0, x + s / 2, y + s / 2, s * 0.72);
  } else {
    const a = ((grad.angle || 0) * Math.PI) / 180;
    const cx = x + s / 2, cy = y + s / 2, L = s / 2;
    gr = ctx.createLinearGradient(cx - Math.cos(a) * L, cy - Math.sin(a) * L, cx + Math.cos(a) * L, cy + Math.sin(a) * L);
  }
  gr.addColorStop(0, grad.c1);
  gr.addColorStop(1, grad.c2);
  return gr;
}

/* ---------------- frames ---------------- */

function frameLayout(id, q) {
  const u = Math.round(q * 0.06);
  switch (id) {
    case "square":
    case "rounded": return { u, w: q + 2 * u, h: q + 5.2 * u, qx: u, qy: u };
    case "banner-bottom": return { u, w: q + 2 * u, h: q + 4 * u, qx: u, qy: u };
    case "banner-top": return { u, w: q + 2 * u, h: q + 4 * u, qx: u, qy: 3 * u };
    case "bubble": return { u, w: q + 2 * u, h: q + 5.4 * u, qx: u, qy: u };
    case "pill": return { u, w: q + 2 * u, h: q + 4.8 * u, qx: u, qy: u };
    case "corners": return { u, w: q + 2 * u, h: q + 4.6 * u, qx: u, qy: u };
    case "polaroid": return { u, w: q + 2 * u, h: q + 4.8 * u, qx: u, qy: u };
    case "circle": {
      const D = Math.ceil(q * Math.SQRT2 + 1.4 * u);
      return { u, w: D, h: D, qx: (D - q) / 2, qy: (D - q) / 2 };
    }
    default: return { u, w: q, h: q, qx: 0, qy: 0 };
  }
}

function fitText(ctx, text, maxW, size, family = "Arial, Helvetica, sans-serif", weight = "bold") {
  let s = size;
  ctx.font = `${weight} ${Math.round(s)}px ${family}`;
  while (s > 10 && ctx.measureText(text).width > maxW) {
    s -= 2;
    ctx.font = `${weight} ${Math.round(s)}px ${family}`;
  }
}

function label(ctx, text, cx, cy, maxW, size, color, family, weight) {
  if (!text) return;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  fitText(ctx, text, maxW, size, family, weight);
  ctx.fillText(text, cx, cy);
}

function drawFrameBack(ctx, id, L, q, o) {
  const { u, w, h, qx, qy } = L;
  const fc = o.frameColor, bg = o.bg;
  const fillAll = (c) => { ctx.fillStyle = c; ctx.fillRect(0, 0, w, h); };
  switch (id) {
    case "square":
    case "rounded": {
      if (!o.transparent) { ctx.beginPath(); rr(ctx, 0, 0, w, h, id === "rounded" ? u * 1.2 : 0); ctx.fillStyle = bg; ctx.fill(); }
      ctx.beginPath();
      const lw = u * 0.22;
      rr(ctx, lw / 2, lw / 2, w - lw, h - lw, id === "rounded" ? u * 1.1 : 0);
      ctx.strokeStyle = fc; ctx.lineWidth = lw; ctx.stroke();
      return;
    }
    case "banner-bottom":
    case "banner-top": {
      ctx.beginPath(); rr(ctx, 0, 0, w, h, u * 1.1); ctx.fillStyle = fc; ctx.fill();
      ctx.beginPath(); rr(ctx, qx - u * 0.5, qy - u * 0.5, q + u, q + u, u * 0.7); ctx.fillStyle = bg; ctx.fill();
      return;
    }
    case "bubble": {
      if (!o.transparent) fillAll(bg);
      ctx.beginPath();
      const lw = u * 0.25;
      rr(ctx, qx - u * 0.6, qy - u * 0.6, q + u * 1.2, q + u * 1.2, u * 0.8);
      ctx.strokeStyle = fc; ctx.lineWidth = lw; ctx.stroke();
      if (o.transparent) { ctx.beginPath(); rr(ctx, qx, qy, q, q, 0); ctx.fillStyle = bg; ctx.fill(); }
      return;
    }
    case "pill":
    case "corners":
    case "polaroid": {
      if (!o.transparent || id === "polaroid") {
        ctx.beginPath(); rr(ctx, 0, 0, w, h, id === "polaroid" ? u * 0.4 : 0); ctx.fillStyle = bg; ctx.fill();
      } else { ctx.beginPath(); rr(ctx, qx, qy, q, q, 0); ctx.fillStyle = bg; ctx.fill(); }
      if (id === "polaroid") {
        ctx.beginPath(); rr(ctx, u * 0.05, u * 0.05, w - u * 0.1, h - u * 0.1, u * 0.4);
        ctx.strokeStyle = "#d6d3d1"; ctx.lineWidth = u * 0.08; ctx.stroke();
      }
      if (id === "corners") {
        const lw = u * 0.3, len = u * 2.2, i = lw / 2 + u * 0.1;
        const x0 = i, y0 = i, x1 = w - i, y1 = qy + q + u - i;
        ctx.strokeStyle = fc; ctx.lineWidth = lw;
        ctx.beginPath(); ctx.moveTo(x0, y0 + len); ctx.lineTo(x0, y0); ctx.lineTo(x0 + len, y0); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x1 - len, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + len); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x0, y1 - len); ctx.lineTo(x0, y1); ctx.lineTo(x0 + len, y1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x1 - len, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - len); ctx.stroke();
      }
      return;
    }
    case "circle": {
      ctx.beginPath(); circle(ctx, w / 2, h / 2, w / 2); ctx.fillStyle = fc; ctx.fill();
      ctx.beginPath(); circle(ctx, w / 2, h / 2, w / 2 - u * 0.45); ctx.fillStyle = bg; ctx.fill();
      return;
    }
    default:
      if (!o.transparent) fillAll(bg);
  }
}

function drawFrameFront(ctx, id, L, q, o) {
  const { u, w, h, qx, qy } = L;
  const text = (o.frameText || "").slice(0, 40);
  switch (id) {
    case "square":
    case "rounded":
      return label(ctx, text, w / 2, qy + q + 2.1 * u, w - 2 * u, u * 1.5, o.frameColor);
    case "banner-bottom":
      return label(ctx, text, w / 2, qy + q + 1.75 * u, w - 2 * u, u * 1.5, o.frameTextColor);
    case "banner-top":
      return label(ctx, text, w / 2, 1.2 * u, w - 2 * u, u * 1.5, o.frameTextColor);
    case "bubble": {
      const by = qy + q + 1.75 * u, bh = 2.6 * u;
      ctx.beginPath();
      rr(ctx, u, by, w - 2 * u, bh, u * 0.8);
      ctx.moveTo(w / 2 - u * 0.7, by + 1);
      ctx.lineTo(w / 2, by - u * 0.75);
      ctx.lineTo(w / 2 + u * 0.7, by + 1);
      ctx.closePath();
      ctx.fillStyle = o.frameColor; ctx.fill();
      return label(ctx, text, w / 2, by + bh / 2, w - 4 * u, u * 1.4, o.frameTextColor);
    }
    case "pill": {
      const pw = Math.max(q * 0.72, u * 8), ph = 2.6 * u, px = (w - pw) / 2, py = qy + q + 1.2 * u;
      ctx.beginPath(); rr(ctx, px, py, pw, ph, ph / 2); ctx.fillStyle = o.frameColor; ctx.fill();
      return label(ctx, text, w / 2, py + ph / 2, pw - 2 * u, u * 1.3, o.frameTextColor);
    }
    case "corners":
      return label(ctx, text, w / 2, qy + q + 2.4 * u, w - 2 * u, u * 1.5, o.frameColor);
    case "polaroid":
      return label(ctx, text, w / 2, qy + q + 2.1 * u, w - 2 * u, u * 1.6, o.frameColor, "Georgia, serif", "bold");
    default:
      return;
  }
}

/* ---------------- main ---------------- */

/**
 * Draw a QR code.
 * @param canvas  a real canvas or createSvgCanvas()
 * @param data    text to encode
 * @param opts    design (see DEFAULT_DESIGN) + logoImg (HTMLImageElement) + cell (px per module)
 */
export function renderQR(canvas, data, opts = {}) {
  const o = { ...DEFAULT_DESIGN, ...opts, gradient: { ...DEFAULT_DESIGN.gradient, ...(opts.gradient || {}) } };
  const qr = QRCode.create(data, { errorCorrectionLevel: o.errorLevel });
  const mod = qr.modules;
  const n = mod.size;
  const cell = o.cell || 20;
  const margin = Math.max(0, Math.min(10, Number(o.margin) || 0));
  const q = (n + margin * 2) * cell;

  const L = frameLayout(o.frame, q);
  canvas.width = Math.ceil(L.w);
  canvas.height = Math.ceil(L.h);
  const ctx = canvas.getContext("2d");
  ctx.clearRect?.(0, 0, canvas.width, canvas.height);

  drawFrameBack(ctx, o.frame, L, q, o);

  const ox = L.qx + margin * cell;
  const oy = L.qy + margin * cell;
  const area = { x: ox, y: oy, s: n * cell };

  // Logo zone (kept clear of modules)
  let zone = null;
  if (o.logoImg) {
    let m = Math.floor(n * (Math.min(35, Math.max(8, o.logoSize)) / 100));
    if (m % 2 === 0) m += 1;
    const s = Math.floor((n - m) / 2);
    zone = { s, e: s + m, m };
  }

  // Alignment patterns stay solid squares in every style: phones find the code much faster.
  const align = new Set();
  if (o.dotStyle !== "square") {
    for (const [ar, ac] of getPositions(qr.version)) {
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) align.add((ar + i) * n + (ac + j));
    }
    for (let i = 8; i < n - 8; i++) { align.add(6 * n + i); align.add(i * n + 6); } // timing lines
  }
  const isEye = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  const dark = (r, c) => r >= 0 && c >= 0 && r < n && c < n && mod.get(r, c) && !isEye(r, c) && !(zone && r >= zone.s && r < zone.e && c >= zone.s && c < zone.e);

  // Data modules: one path, one fill (keeps SVG small and gradients continuous)
  ctx.beginPath();
  const st = o.dotStyle;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!dark(r, c)) continue;
      const x = ox + c * cell, y = oy + r * cell, s = cell;
      if (align.has(r * n + c)) { rr(ctx, x, y, s + 0.4, s + 0.4, 0); continue; }
      const up = dark(r - 1, c), dn = dark(r + 1, c), lf = dark(r, c - 1), rt = dark(r, c + 1);
      switch (st) {
        case "rounded": rr(ctx, x + s * 0.04, y + s * 0.04, s * 0.92, s * 0.92, s * 0.32); break;
        case "dots": circle(ctx, x + s / 2, y + s / 2, s * 0.45); break;
        case "tiny": circle(ctx, x + s / 2, y + s / 2, s * 0.33); break;
        case "diamond": diamond(ctx, x - s * 0.02, y - s * 0.02, s * 1.04); break;
        case "star": star(ctx, x - s * 0.1, y - s * 0.1, s * 1.2); break;
        case "heart": heart(ctx, x, y, s); break;
        case "cross": cross(ctx, x, y, s); break;
        case "mosaic": { const k = 0.74 + rand(r, c) * 0.26; const d = (s - s * k) / 2; rr(ctx, x + d, y + d, s * k, s * k, s * 0.12); break; }
        case "classy": rr(ctx, x, y, s + 0.4, s + 0.4, { tl: !up && !lf ? s * 0.5 : 0, tr: 0, br: !dn && !rt ? s * 0.5 : 0, bl: 0 }); break;
        case "fluid": {
          const R = s * 0.5;
          rr(ctx, x, y, s + 0.4, s + 0.4, { tl: !up && !lf ? R : 0, tr: !up && !rt ? R : 0, br: !dn && !rt ? R : 0, bl: !dn && !lf ? R : 0 });
          break;
        }
        case "vertical": {
          const R = s * 0.4;
          rr(ctx, x + s * 0.07, y, s * 0.86, s + (dn ? 0.4 : 0), { tl: up ? 0 : R, tr: up ? 0 : R, br: dn ? 0 : R, bl: dn ? 0 : R });
          break;
        }
        case "horizontal": {
          const R = s * 0.4;
          rr(ctx, x, y + s * 0.07, s + (rt ? 0.4 : 0), s * 0.86, { tl: lf ? 0 : R, bl: lf ? 0 : R, tr: rt ? 0 : R, br: rt ? 0 : R });
          break;
        }
        default: ctx.rect ? ctx.rect(x, y, s + 0.4, s + 0.4) : rr(ctx, x, y, s + 0.4, s + 0.4, 0);
      }
    }
  }
  ctx.fillStyle = makeFill(ctx, o.fg, o.gradient, area);
  ctx.fill();

  // Eyes
  const eyes = [[0, 0], [0, n - 7], [n - 7, 0]];
  for (const [er, ec] of eyes) {
    const x = ox + ec * cell, y = oy + er * cell, s7 = 7 * cell;
    ctx.beginPath();
    if (o.eyeFrame === "dotted") {
      for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
        if (i === 0 || j === 0 || i === 6 || j === 6) circle(ctx, x + j * cell + cell / 2, y + i * cell + cell / 2, cell * 0.44);
      }
      ctx.fillStyle = o.eyeColor; ctx.fill();
    } else {
      eyeShape(ctx, o.eyeFrame, x, y, s7);
      eyeShape(ctx, o.eyeFrame, x + cell, y + cell, 5 * cell);
      ctx.fillStyle = o.eyeColor; ctx.fill("evenodd");
    }
    ctx.beginPath();
    eyeShape(ctx, o.eyeBall, x + 2 * cell, y + 2 * cell, 3 * cell);
    ctx.fillStyle = o.eyeBallColor; ctx.fill();
  }

  // Logo
  if (o.logoImg && zone) {
    const img = o.logoImg;
    const x = ox + zone.s * cell, y = oy + zone.s * cell, w = zone.m * cell;
    if (o.logoBgOn) {
      ctx.beginPath();
      if (o.logoShape === "circle") circle(ctx, x + w / 2, y + w / 2, w / 2);
      else rr(ctx, x, y, w, w, o.logoShape === "rounded" ? w * 0.2 : 0);
      ctx.fillStyle = o.logoBg; ctx.fill();
    }
    const pad = w * (o.logoShape === "circle" ? 0.2 : 0.12);
    const max = w - pad * 2;
    const ar = (img.naturalWidth || img.width || 1) / (img.naturalHeight || img.height || 1);
    const dw = ar >= 1 ? max : max * ar, dh = ar >= 1 ? max / ar : max;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, x + (w - dw) / 2, y + (w - dh) / 2, dw, dh);
  }

  drawFrameFront(ctx, o.frame, L, q, o);
  return canvas;
}

/* ---------------- scan safety ---------------- */

function lum(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return 1;
  const v = parseInt(m[1], 16);
  const ch = [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
export const contrast = (a, b) => {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/** Plain-language warnings about things that make a code hard to scan. */
export function scanWarnings(d, hasLogo) {
  const o = { ...DEFAULT_DESIGN, ...d, gradient: { ...DEFAULT_DESIGN.gradient, ...(d.gradient || {}) } };
  const w = [];
  const inks = o.gradient.enabled ? [o.gradient.c1, o.gradient.c2] : [o.fg];
  if (lum(o.bg) < lum(inks[0])) w.push("Light dots on a dark background: some phones cannot read this. Use dark dots on a light background.");
  const low = [...inks, o.eyeColor, o.eyeBallColor].filter((c) => contrast(c, o.bg) < 2.5);
  if (low.length) w.push("Some colours are too light against the background. Make them darker.");
  if (["star", "diamond"].includes(o.eyeBall)) w.push("Star and diamond eye centres look nice but older phones may struggle. Test before printing.");
  if (hasLogo && o.errorLevel !== "H" && o.logoSize > 15) w.push("With a logo, set Error Correction to H so the code still scans.");
  if (hasLogo && o.logoSize > 30) w.push("The logo is very big. Keep it under 30%.");
  if (Number(o.margin) < 1 && o.frame === "none") w.push("No margin: leave at least 1 so phones can find the code.");
  return w;
}

/** Small helper: PNG data URL (or null if the data cannot be encoded). */
export function qrDataURL(data, opts = {}, type = "image/png") {
  if (typeof document === "undefined" || !data) return null;
  try {
    const c = document.createElement("canvas");
    renderQR(c, data, opts);
    if (type === "image/jpeg") {
      const j = document.createElement("canvas");
      j.width = c.width; j.height = c.height;
      const x = j.getContext("2d");
      x.fillStyle = "#ffffff"; x.fillRect(0, 0, j.width, j.height); x.drawImage(c, 0, 0);
      return j.toDataURL("image/jpeg", 0.95);
    }
    return c.toDataURL(type);
  } catch {
    return null;
  }
}
