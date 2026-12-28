/* eslint-disable @typescript-eslint/no-explicit-any */
/** Meta's own window to connect a WhatsApp number ("Embedded Signup"), in the browser. */
export type MetaSignupApp = { appId: string; configId: string; own: boolean };
export type SignupResult = { code: string; appId: string; wabaId: string; phoneNumberId: string; businessId: string; catalogId: string };

const LONGEST_MS = 15 * 60_000;
const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");

/** What Meta's message says, or null when it is about something else */
export function readSignupMessage(origin: string, raw: unknown): { state: "done" | "cancelled" | "error"; ids: Omit<SignupResult, "code" | "appId"> } | null {
  if (origin !== "https://www.facebook.com" && origin !== "https://web.facebook.com") return null;
  let d: any = raw;
  if (typeof raw === "string") try { d = JSON.parse(raw); } catch { return null; }
  if (d?.type !== "WA_EMBEDDED_SIGNUP") return null;
  const p = d.data || {}, first = [p.catalog_id ?? p.catalog_ids ?? p.catalog].flat()[0];
  const ids = { wabaId: text(p.waba_id), phoneNumberId: text(p.phone_number_id), businessId: text(p.business_id), catalogId: text(first?.id ?? first) };
  // Also FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING, for a number that stays in the phone app
  if (String(d.event).startsWith("FINISH")) return { state: "done", ids };
  return d.event === "CANCEL" ? { state: "cancelled", ids } : d.event === "ERROR" ? { state: "error", ids } : null;
}

/** Has to be ready before the click, or the browser blocks the window */
export function loadMeta(appId: string): Promise<void> {
  return new Promise((done, bad) => {
    const w = window as any, start = () => { w.FB.init({ appId, cookie: true, xfbml: false, version: "v24.0" }); done(); };
    if (w.FB) return start();
    w.fbAsyncInit = start;
    const s = document.createElement("script");
    s.src = "https://connect.facebook.net/en_US/sdk.js";
    s.async = true;
    s.onerror = () => bad(new Error("Facebook could not be loaded. Turn off your ad blocker for this page and reload it."));
    document.body.appendChild(s);
  });
}

/** Opens the window. Call it directly in the click. */
export function openMetaSignup(app: MetaSignupApp): Promise<SignupResult> {
  return new Promise((done, bad) => {
    let code = "", ids: Omit<SignupResult, "code" | "appId"> | null = null;
    const end = () => { window.removeEventListener("message", hear); clearTimeout(timer); };
    const stop = (why: string) => { end(); bad(new Error(why)); };
    // The code and the ids come one after the other, in any order
    const check = () => { if (code && ids) { end(); done({ code, appId: app.appId, ...ids }); } };
    const hear = (e: MessageEvent) => {
      const m = readSignupMessage(e.origin, e.data);
      if (!m) return;
      if (m.state === "cancelled") return stop("You closed Meta's window before the end. Click the button to try again.");
      if (m.state === "error") return stop("Meta had a problem. Please try again.");
      if (!m.ids.wabaId) return stop("Meta did not send the WhatsApp account. Please try again.");
      ids = m.ids; check();
    };
    const timer = setTimeout(() => stop("This took too long. Please try again."), LONGEST_MS);
    window.addEventListener("message", hear);
    (window as any).FB.login((r: any) => {
      code = r?.authResponse?.code || "";
      if (!code) return stop("Facebook login was cancelled. Click the button to try again.");
      check();
    }, {
      config_id: app.configId, response_type: "code", override_default_response_type: true,
      // The Pinbot solution belongs to the AllChat app; another app can't use it (same as in Settings)
      extras: { setup: app.own ? {} : { solutionID: "1691305462165667" }, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
    });
  });
}
