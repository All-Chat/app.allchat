// A tiny stand-in for a 2D canvas that records drawing calls as SVG,
// so the same QR drawing code can export a true vector file.

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

class SvgGradient {
  constructor(ctx, type, coords) {
    this.id = `g${++ctx.gid}`;
    this.type = type;
    this.coords = coords;
    this.stops = [];
    ctx.gradients.push(this);
  }
  addColorStop(offset, color) { this.stops.push([offset, color]); }
  toSVG(n) {
    const stops = this.stops.map(([o, c]) => `<stop offset="${o}" stop-color="${esc(c)}"/>`).join("");
    const k = this.coords.map(n);
    return this.type === "linear"
      ? `<linearGradient id="${this.id}" gradientUnits="userSpaceOnUse" x1="${k[0]}" y1="${k[1]}" x2="${k[2]}" y2="${k[3]}">${stops}</linearGradient>`
      : `<radialGradient id="${this.id}" gradientUnits="userSpaceOnUse" cx="${k[3]}" cy="${k[4]}" r="${k[5]}" fx="${k[0]}" fy="${k[1]}">${stops}</radialGradient>`;
  }
}

class SvgContext {
  constructor(canvas) {
    this.canvas = canvas;
    this.parts = [];
    this.gradients = [];
    this.gid = 0;
    this.path = "";
    this.fillStyle = "#000";
    this.strokeStyle = "#000";
    this.lineWidth = 1;
    this.font = "16px sans-serif";
    this.textAlign = "start";
    this.textBaseline = "alphabetic";
    this.imageSmoothingEnabled = true;
    this.imageSmoothingQuality = "high";
  }
  n(v) { return Math.round(v * 100) / 100; }
  paint(v) { return v instanceof SvgGradient ? `url(#${v.id})` : esc(v); }
  clearRect() {}
  createLinearGradient(x0, y0, x1, y1) { return new SvgGradient(this, "linear", [x0, y0, x1, y1]); }
  createRadialGradient(x0, y0, r0, x1, y1, r1) { return new SvgGradient(this, "radial", [x0, y0, r0, x1, y1, r1]); }
  fillRect(x, y, w, h) { this.parts.push(`<rect x="${this.n(x)}" y="${this.n(y)}" width="${this.n(w)}" height="${this.n(h)}" fill="${this.paint(this.fillStyle)}"/>`); }
  beginPath() { this.path = ""; }
  moveTo(x, y) { this.path += `M${this.n(x)} ${this.n(y)}`; }
  lineTo(x, y) { this.path += `L${this.n(x)} ${this.n(y)}`; }
  rect(x, y, w, h) { this.path += `M${this.n(x)} ${this.n(y)}h${this.n(w)}v${this.n(h)}h${this.n(-w)}Z`; }
  quadraticCurveTo(cx, cy, x, y) { this.path += `Q${this.n(cx)} ${this.n(cy)} ${this.n(x)} ${this.n(y)}`; }
  bezierCurveTo(a, b, c, d, x, y) { this.path += `C${this.n(a)} ${this.n(b)} ${this.n(c)} ${this.n(d)} ${this.n(x)} ${this.n(y)}`; }
  closePath() { this.path += "Z"; }
  arc(x, y, r) {
    this.path += `M${this.n(x - r)} ${this.n(y)}a${this.n(r)} ${this.n(r)} 0 1 0 ${this.n(2 * r)} 0a${this.n(r)} ${this.n(r)} 0 1 0 ${this.n(-2 * r)} 0`;
  }
  fill(rule) {
    if (this.path) this.parts.push(`<path d="${this.path}" fill="${this.paint(this.fillStyle)}"${rule === "evenodd" ? ' fill-rule="evenodd"' : ""}/>`);
  }
  stroke() {
    if (this.path) this.parts.push(`<path d="${this.path}" fill="none" stroke="${this.paint(this.strokeStyle)}" stroke-width="${this.n(this.lineWidth)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  drawImage(img, x, y, w, h) {
    this.parts.push(`<image href="${esc(img.src)}" x="${this.n(x)}" y="${this.n(y)}" width="${this.n(w)}" height="${this.n(h)}" preserveAspectRatio="xMidYMid meet"/>`);
  }
  fontParts() {
    const m = /(italic\s+)?(bold\s+|\d00\s+)?(\d+)px\s+(.*)/.exec(this.font) || [];
    return { italic: !!m[1], weight: (m[2] || "").trim(), size: Number(m[3] || 16), family: (m[4] || "sans-serif").replace(/"/g, "'") };
  }
  measureText(text) {
    const { size, weight } = this.fontParts();
    return { width: String(text).length * size * (weight ? 0.62 : 0.56) };
  }
  fillText(text, x, y) {
    const anchor = this.textAlign === "center" ? "middle" : this.textAlign === "right" || this.textAlign === "end" ? "end" : "start";
    const baseline = this.textBaseline === "middle" ? "central" : "alphabetic";
    const f = this.fontParts();
    this.parts.push(`<text x="${this.n(x)}" y="${this.n(y)}" fill="${this.paint(this.fillStyle)}" font-family="${f.family}" font-size="${f.size}"${f.weight ? ` font-weight="${f.weight}"` : ""}${f.italic ? ' font-style="italic"' : ""} text-anchor="${anchor}" dominant-baseline="${baseline}">${esc(text)}</text>`);
  }
}

export function createSvgCanvas() {
  const canvas = { width: 0, height: 0 };
  const ctx = new SvgContext(canvas);
  canvas.getContext = () => ctx;
  canvas.toSVG = () => {
    const defs = ctx.gradients.length ? `<defs>${ctx.gradients.map((g) => g.toSVG((v) => ctx.n(v))).join("")}</defs>` : "";
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${canvas.width} ${canvas.height}" width="${canvas.width}" height="${canvas.height}">${defs}${ctx.parts.join("")}</svg>`;
  };
  return canvas;
}
