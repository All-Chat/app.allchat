/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Server-side white label logic.
 *
 * How a brand is chosen for a request:
 *   1. The request's host is a client's custom domain  -> that client's brand
 *      (also on the login page, before anyone signs in).
 *   2. Otherwise, a signed-in user whose own account, or whose parent tenant,
 *      has white label turned on                      -> that brand.
 *   3. Otherwise                                      -> the default AllChat brand.
 *
 * Env:
 *   APP_MAIN_DOMAINS        comma list of your own hosts, e.g. "app.allchat.in,allchat.in"
 *                           (localhost is always treated as a main host)
 *   WHITELABEL_SERVER_IP    public IP of the server; clients point an A record here
 *   WHITELABEL_CNAME_TARGET optional host clients can CNAME to instead, e.g. "app.allchat.in"
 *   WHITELABEL_SETUP_SCRIPT script that adds nginx + SSL for a domain
 *                           (default /usr/local/bin/setup-domain.sh, run with sudo)
 */
import { promises as dns } from "dns";
import { execFile } from "child_process";
import { cache } from "react";
import { connectDB } from "@/lib/mongodb";
import User from "@/models/User";
import { DEFAULT_BRAND, HEX_COLOR, type Brand } from "@/lib/brand";

/* ------------------------------------------------------------------ */
/* Domains                                                            */
/* ------------------------------------------------------------------ */

const DOMAIN_RE = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** "HTTPS://WWW.Example.com:443/path" -> "example.com". Returns "" when not a valid domain. */
export function normalizeDomain(input: unknown): string {
  if (typeof input !== "string") return "";
  let d = input.trim().toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, "");
  d = d.split(/[/?#]/)[0];
  d = d.replace(/:\d+$/, "");
  d = d.replace(/\.$/, "");
  d = d.replace(/^www\./, "");
  return DOMAIN_RE.test(d) ? d : "";
}

/** Host of the incoming request, lowercased, without port or leading www. */
export function hostFromHeaders(h: { get(name: string): string | null } | Record<string, any> | undefined | null): string {
  if (!h) return "";
  const read = (k: string): string => {
    if (typeof (h as any).get === "function") return (h as any).get(k) || "";
    const v = (h as any)[k];
    return Array.isArray(v) ? v[0] || "" : v || "";
  };
  const raw = read("x-forwarded-host") || read("host");
  return raw.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "");
}

function mainHosts(): Set<string> {
  const list = (process.env.APP_MAIN_DOMAINS || "")
    .split(",")
    .map((s) => normalizeDomain(s))
    .filter(Boolean);
  return new Set(["localhost", "127.0.0.1", ...list]);
}

/** True for your own domains (they always show the default brand to signed-out visitors). */
export function isMainHost(host: string): boolean {
  if (!host) return true;
  return mainHosts().has(host) || host.endsWith(".localhost");
}

/* ------------------------------------------------------------------ */
/* Brand from DB                                                      */
/* ------------------------------------------------------------------ */

function clean(s: unknown, max = 300): string {
  return typeof s === "string" ? s.trim().slice(0, max) : "";
}

/** Only allow https links or site-relative paths for images. */
export function safeImageUrl(u: unknown): string {
  const s = clean(u, 1000);
  if (!s) return "";
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  try {
    const url = new URL(s);
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

export function toPublicBrand(wl: any): Brand {
  if (!wl?.enabled) return DEFAULT_BRAND;
  const name = clean(wl.appName, 60) || DEFAULT_BRAND.name;
  const logoUrl = safeImageUrl(wl.logoUrl);
  return {
    isWhiteLabel: true,
    name,
    appTitle: `${name} CRM`,
    logoUrl: logoUrl || "",
    faviconUrl: safeImageUrl(wl.faviconUrl) || logoUrl || "",
    primaryColor: HEX_COLOR.test(wl.primaryColor || "") ? wl.primaryColor : "#10b981",
    supportEmail: clean(wl.supportEmail, 120),
    loginTagline: clean(wl.loginTagline, 140) || `Sign in to your ${name} dashboard.`,
    hideChatbot: wl.hideChatbot === true,
    domain: normalizeDomain(wl.brandUrl) || null,
  };
}

// Small in-memory cache so every page load does not hit MongoDB.
const TTL_MS = 60_000;
const hostCache = new Map<string, { at: number; owner: any | null }>();
const userCache = new Map<string, { at: number; owner: any | null }>();

/** Call after saving white label settings so changes show right away. */
export function clearBrandCache() {
  hostCache.clear();
  userCache.clear();
}

const OWNER_FIELDS = "_id name isTenant tenantId whiteLabel";

/** The account that owns a custom domain (white label must be on). */
export async function findBrandOwnerByHost(host: string): Promise<any | null> {
  if (!host || isMainHost(host)) return null;
  const hit = hostCache.get(host);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.owner;
  await connectDB();
  const owner = await User.findOne({ "whiteLabel.enabled": true, "whiteLabel.brandUrl": host })
    .select(OWNER_FIELDS)
    .lean();
  hostCache.set(host, { at: Date.now(), owner: owner || null });
  return owner || null;
}

/** The account whose brand a user sees: their own, else their parent tenant's. */
export async function findBrandOwnerForUser(userId: string): Promise<any | null> {
  if (!userId) return null;
  const hit = userCache.get(userId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.owner;
  await connectDB();
  let owner: any = null;
  const user: any = await User.findById(userId).select(`${OWNER_FIELDS} parentTenantId resellerId`).lean().catch(() => null);
  // Chain: own brand -> main account's brand -> reseller's brand (for a reseller's customers and their sub-users)
  let parent: any = null;
  if (user?.parentTenantId) parent = await User.findOne({ tenantId: user.parentTenantId, isTenant: true }).select(`${OWNER_FIELDS} resellerId`).lean();
  if (user?.whiteLabel?.enabled) owner = user;
  else if (parent?.whiteLabel?.enabled) owner = parent;
  else {
    const rid = user?.resellerId || parent?.resellerId;
    if (rid) {
      const reseller: any = await User.findById(rid).select(OWNER_FIELDS).lean().catch(() => null);
      if (reseller?.whiteLabel?.enabled) owner = reseller;
    }
  }
  userCache.set(userId, { at: Date.now(), owner });
  return owner;
}

/**
 * True when this user may sign in on the brand owner's domain: the owner itself, its own
 * sub-users, its reseller customers, and those customers' sub-users.
 */
export async function userBelongsToOwner(user: any, owner: any): Promise<boolean> {
  if (!user || !owner) return false;
  const ownerId = String(owner._id);
  if (String(user._id) === ownerId) return true;
  if (owner.tenantId && user.parentTenantId === owner.tenantId) return true;
  if (user.resellerId && String(user.resellerId) === ownerId) return true;
  if (user.parentTenantId) {
    await connectDB();
    const parent: any = await User.findOne({ tenantId: user.parentTenantId, isTenant: true }).select("resellerId").lean();
    if (parent?.resellerId && String(parent.resellerId) === ownerId) return true;
  }
  return false;
}

/**
 * Brand for the current request (host first, then signed-in user).
 * Wrapped in React cache() so layout + metadata share one lookup per request.
 */
export const resolveBrand = cache(async (host: string, userId?: string | null): Promise<Brand> => {
  try {
    const byHost = await findBrandOwnerByHost(host);
    if (byHost) return toPublicBrand(byHost.whiteLabel);
    if (userId) {
      const byUser = await findBrandOwnerForUser(userId);
      if (byUser) return toPublicBrand(byUser.whiteLabel);
    }
  } catch (e) {
    console.error("[whitelabel] brand lookup failed:", e);
  }
  return DEFAULT_BRAND;
});

/* ------------------------------------------------------------------ */
/* Validation of admin input                                          */
/* ------------------------------------------------------------------ */

export type WhiteLabelInput = {
  enabled: boolean;
  appName: string;
  logoUrl: string;
  faviconUrl: string;
  primaryColor: string;
  supportEmail: string;
  loginTagline: string;
  hideChatbot: boolean;
  brandUrl: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateWhiteLabel(body: any): { data?: WhiteLabelInput; error?: string } {
  const rawDomain = clean(body?.brandUrl, 260);
  const domain = rawDomain ? normalizeDomain(rawDomain) : "";
  if (rawDomain && !domain) return { error: "Custom domain is not valid. Use something like app.yourbrand.com" };
  if (domain && isMainHost(domain)) return { error: "That domain is one of your own main domains." };

  const logoRaw = clean(body?.logoUrl, 1000);
  const logoUrl = safeImageUrl(logoRaw);
  if (logoRaw && !logoUrl) return { error: "Logo URL must start with https://" };

  const favRaw = clean(body?.faviconUrl, 1000);
  const faviconUrl = safeImageUrl(favRaw);
  if (favRaw && !faviconUrl) return { error: "Favicon URL must start with https://" };

  const primaryColor = clean(body?.primaryColor, 7) || "#10b981";
  if (!HEX_COLOR.test(primaryColor)) return { error: "Brand color must be a hex color like #10b981" };

  const supportEmail = clean(body?.supportEmail, 120);
  if (supportEmail && !EMAIL_RE.test(supportEmail)) return { error: "Support email is not valid" };

  const enabled = !!body?.enabled;
  const appName = clean(body?.appName, 60);
  if (enabled && !appName) return { error: "Brand name is required to turn on white label" };

  return {
    data: {
      enabled,
      appName,
      logoUrl,
      faviconUrl,
      primaryColor: primaryColor.toLowerCase(),
      supportEmail,
      loginTagline: clean(body?.loginTagline, 140),
      hideChatbot: body?.hideChatbot === true,
      brandUrl: domain,
    },
  };
}

/* ------------------------------------------------------------------ */
/* DNS + SSL                                                          */
/* ------------------------------------------------------------------ */

export function dnsTargets() {
  return {
    ip: (process.env.WHITELABEL_SERVER_IP || "").trim() || null,
    cname: normalizeDomain(process.env.WHITELABEL_CNAME_TARGET || "") || null,
  };
}

export type DnsState = "ok" | "propagating" | "wrong" | "missing" | "unconfigured";

export type DnsCheck = {
  domain: string;
  ok: boolean;
  state: DnsState;
  /** What each public DNS service answered (IPv4) */
  resolvers: { name: string; ips: string[] }[];
  aaaa: string[];
  expectedIp: string | null;
  expectedCname: string | null;
  message: string;
  warning: string;
  checkedAt: string;
};

// Ask big public DNS services directly. The server's own DNS cache can keep
// "not found" for a while after a record is added, which made early checks wrong.
const PUBLIC_RESOLVERS = [
  { name: "Google", servers: ["8.8.8.8", "8.8.4.4"] },
  { name: "Cloudflare", servers: ["1.1.1.1", "1.0.0.1"] },
  { name: "Quad9", servers: ["9.9.9.9"] },
];

async function resolveWith(servers: string[], domain: string, type: "A" | "AAAA"): Promise<string[]> {
  const r = new dns.Resolver({ timeout: 3000, tries: 2 });
  r.setServers(servers);
  try {
    return type === "A" ? await r.resolve4(domain) : await r.resolve6(domain);
  } catch {
    return [];
  }
}

/** Checks whether the domain points to this server, using several public DNS services. */
export async function checkDomainDns(domain: string): Promise<DnsCheck> {
  const { ip, cname } = dnsTargets();
  const ipv6 = (process.env.WHITELABEL_SERVER_IPV6 || "").trim().toLowerCase() || null;
  const resolvers = await Promise.all(
    PUBLIC_RESOLVERS.map(async (r) => ({ name: r.name, ips: await resolveWith(r.servers, domain, "A") }))
  );
  const aaaa = await resolveWith(PUBLIC_RESOLVERS[0].servers, domain, "AAAA");

  const out: DnsCheck = {
    domain,
    ok: false,
    state: "missing",
    resolvers,
    aaaa,
    expectedIp: ip,
    expectedCname: cname,
    message: "",
    warning: "",
    checkedAt: new Date().toISOString(),
  };

  // An IPv6 (AAAA) record that isn't this server makes SSL fail, because Let's Encrypt tries IPv6 first.
  if (aaaa.length && !(ipv6 && aaaa.map((a) => a.toLowerCase()).includes(ipv6))) {
    out.warning = `This domain also has an AAAA (IPv6) record (${aaaa.join(", ")}). Delete it, or SSL can fail.`;
  }

  const seen = [...new Set(resolvers.flatMap((r) => r.ips))];
  if (!ip) {
    out.state = "unconfigured";
    out.message = seen.length
      ? `Domain points to ${seen.join(", ")}, but WHITELABEL_SERVER_IP isn't set on the server, so it can't be confirmed.`
      : "WHITELABEL_SERVER_IP isn't set on the server.";
    return out;
  }

  const pointing = resolvers.filter((r) => r.ips.includes(ip));
  if (pointing.length === resolvers.length) {
    out.ok = true;
    out.state = "ok";
    out.message = "DNS points to this server.";
  } else if (pointing.length > 0) {
    out.ok = true; // good enough for SSL; the rest catch up soon
    out.state = "propagating";
    out.message = `Working on ${pointing.map((r) => r.name).join(", ")}; still updating on ${resolvers
      .filter((r) => !r.ips.includes(ip))
      .map((r) => r.name)
      .join(", ")}. This is normal for a new record.`;
  } else if (seen.length) {
    out.state = "wrong";
    out.message = `DNS points to ${seen.join(", ")}, not to this server (${ip}). Change the A record's value to ${ip}.`;
  } else {
    out.state = "missing";
    out.message = "No A record found yet. If you just added it, wait 5–15 minutes and check again.";
  }
  return out;
}

async function setSsl(userId: string, status: string, message: string) {
  await User.updateOne(
    { _id: userId },
    { $set: { "whiteLabel.sslStatus": status, "whiteLabel.sslMessage": message.slice(0, 500), "whiteLabel.sslUpdatedAt": new Date() } }
  );
}

/**
 * Runs the server script that adds the nginx site and SSL certificate.
 * Uses execFile (no shell) and only a validated domain, so the domain can't run commands.
 * Runs in the background and records the result on the user.
 */
export async function provisionDomain(userId: string, domain: string): Promise<{ started: boolean; message: string }> {
  const safe = normalizeDomain(domain);
  if (!safe) return { started: false, message: "Invalid domain" };

  if (process.platform === "win32") {
    await setSsl(userId, "failed", "SSL setup only runs on the Linux server.");
    return { started: false, message: "SSL setup only runs on the Linux server." };
  }

  const script = process.env.WHITELABEL_SETUP_SCRIPT || "/usr/local/bin/setup-domain.sh";
  await setSsl(userId, "pending", "Setting up nginx and the SSL certificate…");

  execFile("sudo", ["-n", script, safe], { timeout: 5 * 60_000 }, (error, stdout, stderr) => {
    const tail = (s: string) => String(s || "").trim().split("\n").slice(-3).join(" ");
    if (error) {
      console.error(`[whitelabel] SSL setup failed for ${safe}:`, stderr || error.message);
      setSsl(userId, "failed", tail(stderr) || error.message).catch(() => {});
    } else {
      console.log(`[whitelabel] SSL ready for ${safe}`);
      setSsl(userId, "active", tail(stdout) || "SSL certificate installed.").catch(() => {});
    }
  });
  return { started: true, message: "SSL setup started. It usually takes 1–2 minutes." };
}
