/**
 * Which device someone logged in with. Chrome, Edge, Opera and Samsung Internet tell the phone model and exact
 * system version; Safari and Firefox don't. No browser tells a computer's own name or brand.
 */
export type DeviceKind = "phone" | "tablet" | "computer" | "unknown";
export type DeviceInfo = { userAgent: string; model: string; platformVersion: string };

/**
 * Login page: the phone model and exact system version, as text to send with the login. "" when the browser
 * doesn't tell (Safari, Firefox) or takes too long, so a login never waits for it.
 */
export async function readDevice(): Promise<string> {
  type Hints = { model?: string; platformVersion?: string };
  const data = (navigator as Navigator & { userAgentData?: { getHighEntropyValues(k: string[]): Promise<Hints> } }).userAgentData;
  if (!data) return "";
  const late = new Promise<null>((r) => setTimeout(() => r(null), 500));
  const h = await Promise.race([data.getHighEntropyValues(["model", "platformVersion"]), late]).catch(() => null);
  return h ? JSON.stringify({ model: h.model || "", platformVersion: h.platformVersion || "" }) : "";
}

/** What is saved with a login: the browser's own text, and what readDevice() sent. */
export function deviceFromLogin(headers: unknown, sent: unknown): DeviceInfo {
  let h: Record<string, unknown> = {};
  try {
    h = Object(JSON.parse(String(sent || "{}").slice(0, 500)));
  } catch {
    /* not sent by our login page */
  }
  const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 60) : "");
  return { userAgent: String((headers as Record<string, unknown> | undefined)?.["user-agent"] || "").slice(0, 300), model: text(h.model), platformVersion: text(h.platformVersion) };
}

/** Makers whose phones send only a model code */
const MAKERS: [RegExp, string][] = [
  [/^(SM|GT|SCH|SGH)-/i, "Samsung"],
  [/^RMX\d/i, "realme"],
  [/^CPH\d/i, "OPPO / OnePlus"],
  [/^V\d{4}/i, "vivo"],
  [/^I2\d{3}/i, "iQOO"],
  [/^Pixel/i, "Google"],
  [/^(Redmi|POCO|Mi )/i, "Xiaomi"],
  [/^(M\d{4}[A-Z]|2\d{3,}[A-Z])/, "Xiaomi"],
  [/^moto/i, "Motorola"],
];
const withMaker = (model: string) => {
  const maker = MAKERS.find(([re]) => re.test(model))?.[1];
  return maker && !model.toLowerCase().startsWith(maker.toLowerCase()) ? `${maker} ${model}` : model;
};

export function deviceOf(info: Partial<DeviceInfo>): { device: string; browser: string; system: string; kind: DeviceKind } {
  const ua = info.userAgent || "";
  if (!ua) return { device: "", browser: "", system: "", kind: "unknown" };
  const has = (re: RegExp) => re.test(ua);
  const major = parseInt(info.platformVersion || "", 10) || 0;
  // Order matters: Edge, Opera and Samsung also say "Chrome", and Chrome also says "Safari"
  const browser = has(/Edg(e|A|iOS)?\//) ? "Edge"
    : has(/OPR\/|Opera|OPiOS\//) ? "Opera"
    : has(/SamsungBrowser\//) ? "Samsung Internet"
    : has(/Firefox\/|FxiOS\//) ? "Firefox"
    : has(/Chrome\/|CriOS\//) ? "Chrome"
    : has(/Safari\//) ? "Safari"
    : "Unknown browser";
  const is = (device: string, system: string, kind: DeviceKind) => ({ device, browser, system, kind });

  if (has(/iPhone|iPod/)) return is("Apple iPhone", "iOS", "phone");
  if (has(/iPad/)) return is("Apple iPad", "iPadOS", "tablet");
  if (has(/Android/)) {
    // Chrome writes "K" here instead of the model; the hint has the real one
    const inText = ua.match(/Android [\d.]+; (?:[a-z]{2}-[a-z]{2}; )?([^;)]+?)(?: Build\/[^;)]*)?[;)]/i)?.[1]?.trim() || "";
    const model = info.model || (inText !== "K" && !/^(wv|Mobile|Tablet)$/i.test(inText) ? inText.slice(0, 60) : "");
    const phone = has(/Mobile/);
    return is(model ? withMaker(model) : `Android ${phone ? "phone" : "tablet"}`, major ? `Android ${major}` : "Android", phone ? "phone" : "tablet");
  }
  // Windows 11 reports 13 or higher, Windows 10 reports 1 to 10
  if (has(/Windows/)) return is(major >= 13 ? "Windows 11 computer" : major ? "Windows 10 computer" : "Windows computer", "", "computer");
  if (has(/CrOS/)) return is("Chromebook", "", "computer");
  if (has(/Macintosh|Mac OS X/)) return is("Apple Mac", major ? `macOS ${major}` : "macOS", "computer");
  if (has(/Linux/)) return is("Linux computer", "", "computer");
  return is("Unknown device", "", "unknown");
}
