/**
 * Brand shape shared by server and browser code.
 * The server picks the brand for each request (see lib/whitelabel.ts);
 * components read it with useBrand() from components/BrandProvider.
 */

export type Brand = {
  /** true when a white label brand is active (not the default AllChat brand) */
  isWhiteLabel: boolean;
  /** Short brand name used in sentences, e.g. "AllChat" or "The Real Leads" */
  name: string;
  /** Product title shown in the sidebar, navbar and browser tab */
  appTitle: string;
  logoUrl: string;
  /** The logo on a dark background, "" = the same one */
  logoDarkUrl?: string;
  faviconUrl: string;
  /** Hex color like #10b981 */
  primaryColor: string;
  supportEmail: string;
  /** Short line under the login heading */
  loginTagline: string;
  /** Hide the AllChat helper chatbot */
  hideChatbot: boolean;
  /** Custom domain, without protocol */
  domain: string | null;
};

export const DEFAULT_BRAND: Brand = {
  isWhiteLabel: false,
  name: "AllChat",
  appTitle: "All Chat CRM",
  logoUrl: "/logo.svg",
  // public/logo-dark.svg or .png, found by next.config.ts when the site is built
  logoDarkUrl: process.env.LOGO_DARK || "",
  faviconUrl: "/icon.png",
  primaryColor: "#00CE6D",
  supportEmail: "hello@allchat.in",
  loginTagline: "Sign in to your All Chat CRM dashboard.",
  hideChatbot: false,
  domain: null,
};

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/**
 * CSS that recolors the app to the brand color.
 * Tailwind v4 utilities read --color-emerald-* and --color-teal-*, so
 * overriding those variables recolors every emerald/teal button, badge and gradient.
 * Returns "" for the default brand so the normal site stays exactly as it is.
 */
export function brandCss(brand: Brand): string {
  if (!brand.isWhiteLabel || !HEX_COLOR.test(brand.primaryColor)) return "";
  const c = brand.primaryColor.toLowerCase();
  const tint = (p: number) => `color-mix(in oklab, ${c} ${p}%, white)`;
  const shade = (p: number) => `color-mix(in oklab, ${c} ${p}%, black)`;
  const scale: Record<string, string> = {
    "50": tint(8),
    "100": tint(16),
    "200": tint(30),
    "300": tint(50),
    "400": tint(75),
    "500": c,
    "600": shade(86),
    "700": shade(72),
    "800": shade(58),
    "900": shade(45),
    "950": shade(30),
  };
  const vars: string[] = [
    `--brand:${c}`,
    `--brand-dark:${shade(82)}`,
    `--brand-deep:${shade(24)}`,
    `--ac-primary:${shade(86)}`,
    `--ac-primary-2:${c}`,
    `--ac-primary-soft:${tint(10)}`,
    `--ac-ring:color-mix(in oklab, ${c} 35%, transparent)`,
  ];
  for (const palette of ["emerald", "teal", "green"]) {
    for (const [step, value] of Object.entries(scale)) vars.push(`--color-${palette}-${step}:${value}`);
  }
  return `:root{${vars.join(";")}}::selection{background:${tint(30)};color:${shade(45)}}`;
}

/** Replaces "AllChat" / "All Chat" in user-facing text with the white label name. */
export function rebrand(text: string, brand: Brand): string {
  if (!brand.isWhiteLabel || typeof text !== "string") return text;
  return text.replace(/All ?Chat/g, brand.name);
}

/** rebrand() applied to every string inside an object or array (ids/hrefs are lowercase, so they are left alone). */
export function rebrandDeep<T>(value: T, brand: Brand): T {
  if (!brand.isWhiteLabel) return value;
  if (typeof value === "string") return rebrand(value, brand) as T;
  if (Array.isArray(value)) return value.map((v) => rebrandDeep(v, brand)) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = rebrandDeep(v, brand);
    return out as T;
  }
  return value;
}
