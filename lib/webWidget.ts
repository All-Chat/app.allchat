/**
 * Website Chat Widget — shared, client-safe helpers (no DB imports).
 *
 * The widget is a floating "Chat with us on WhatsApp" button that a business
 * pastes onto its own website with one <script> tag. The same runtime below is
 * used by the public script (/api/widget/<id>.js) and by the live preview on
 * the dashboard, so the preview always looks exactly like the real thing.
 */

export interface WidgetSettings {
  name: string;
  numberId: string;
  phone: string;
  businessName: string;
  message: string;
  buttonText: string;
  color: string;
  position: "left" | "right";
  greeting: string;
  greetingDelay: number;
  hoursNote: string;
  showOnMobile: boolean;
  showOnDesktop: boolean;
  desktopQr: boolean;
  enabled: boolean;
}

export const WIDGET_DEFAULTS: WidgetSettings = {
  name: "My website",
  numberId: "",
  phone: "",
  businessName: "",
  message: "Hi! I found you on your website and have a question.",
  buttonText: "Chat with us",
  color: "#25D366",
  position: "right",
  greeting: "Hi there 👋\nHow can we help you today?",
  greetingDelay: 3,
  hoursNote: "",
  showOnMobile: true,
  showOnDesktop: true,
  desktopQr: true,
  enabled: true,
};

export const COLOR_SWATCHES = ["#25D366", "#128C7E", "#0F766E", "#2563EB", "#7C3AED", "#DB2777", "#EA580C", "#111827"];

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Keep only the digits of a phone number: "+91 98765 43210" -> "919876543210". */
export const phoneDigits = (v: unknown) => (typeof v === "string" ? v.replace(/\D/g, "").slice(0, 15) : "");

export const validPhone = (digits: string) => /^\d{8,15}$/.test(digits);

/** Clean up settings coming from the browser. Only known fields, sensible lengths. */
export function sanitizeWidget(input: Record<string, unknown>): Partial<WidgetSettings> {
  const out: Partial<WidgetSettings> = {};
  if ("name" in input) out.name = str(input.name, 60) || WIDGET_DEFAULTS.name;
  if ("numberId" in input) out.numberId = str(input.numberId, 64);
  if ("phone" in input) out.phone = phoneDigits(input.phone);
  if ("businessName" in input) out.businessName = str(input.businessName, 60);
  if ("message" in input) out.message = str(input.message, 500);
  if ("buttonText" in input) out.buttonText = str(input.buttonText, 40);
  if ("color" in input) out.color = /^#[0-9a-f]{6}$/i.test(String(input.color)) ? String(input.color) : WIDGET_DEFAULTS.color;
  if ("position" in input) out.position = input.position === "left" ? "left" : "right";
  if ("greeting" in input) out.greeting = str(input.greeting, 300);
  if ("greetingDelay" in input) out.greetingDelay = Math.min(60, Math.max(0, Math.round(Number(input.greetingDelay) || 0)));
  if ("hoursNote" in input) out.hoursNote = str(input.hoursNote, 100);
  for (const k of ["showOnMobile", "showOnDesktop", "desktopQr", "enabled"] as const) {
    if (k in input) out[k] = !!input[k];
  }
  return out;
}

/** The wa.me link that opens a chat with the business, with the message typed in. */
export function waLink(phone: string, message: string) {
  const digits = phoneDigits(phone);
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}

/** The copy-paste snippet for a widget. */
export function embedSnippet(origin: string, publicId: string) {
  return `<!-- WhatsApp chat button -->\n<script src="${origin}/api/widget/${publicId}.js" async></script>`;
}

/** Config handed to the runtime. */
export interface RuntimeConfig {
  id: string;
  link: string;
  businessName: string;
  buttonText: string;
  color: string;
  position: "left" | "right";
  greeting: string;
  greetingDelay: number;
  hoursNote: string;
  mobile: boolean;
  desktop: boolean;
  qrSvg: string;
  /** Preview only: no click counting, no "dismissed" memory, fixed device. */
  preview?: boolean;
  forceMode?: "mobile" | "desktop";
}

export function runtimeConfig(w: WidgetSettings & { publicId: string }, qrSvg: string): RuntimeConfig {
  return {
    id: w.publicId,
    link: waLink(w.phone, w.message),
    businessName: w.businessName,
    buttonText: w.buttonText,
    color: w.color,
    position: w.position,
    greeting: w.greeting,
    greetingDelay: w.greetingDelay,
    hoursNote: w.hoursNote,
    mobile: w.showOnMobile,
    desktop: w.showOnDesktop,
    qrSvg: w.desktopQr ? qrSvg : "",
  };
}

/* ------------------------------------------------------------------ */
/* The runtime: plain ES5, runs on any website, styles kept in a       */
/* Shadow DOM so the site's CSS can't break the button (and vice versa) */
/* ------------------------------------------------------------------ */

const WA_ICON =
  '<svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M16.04 3C9.4 3 4 8.36 4 14.97c0 2.1.56 4.17 1.62 5.98L4 29l8.27-1.58a12.1 12.1 0 0 0 3.77.6C22.66 28.02 28 22.66 28 16.04 28 8.36 22.66 3 16.04 3zm0 22.82c-1.24 0-2.46-.2-3.62-.6l-.26-.09-4.9.94.96-4.72-.17-.27a9.67 9.67 0 0 1-1.5-5.11c0-5.4 4.12-9.77 9.49-9.77 5.42 0 9.78 4.37 9.78 9.77 0 5.4-4.36 9.85-9.78 9.85zm5.36-7.3c-.29-.15-1.73-.85-2-.95-.27-.1-.46-.15-.66.15-.2.29-.76.95-.93 1.14-.17.2-.34.22-.63.07-.29-.15-1.24-.46-2.36-1.46-.87-.78-1.46-1.74-1.63-2.03-.17-.29-.02-.45.13-.6.13-.13.29-.34.44-.51.15-.17.2-.29.29-.49.1-.2.05-.37-.02-.51-.07-.15-.66-1.58-.9-2.17-.24-.57-.48-.49-.66-.5h-.56c-.2 0-.51.07-.78.37-.27.29-1.02 1-1.02 2.44 0 1.44 1.05 2.83 1.2 3.02.15.2 2.06 3.14 4.99 4.4.7.3 1.24.48 1.67.62.7.22 1.34.19 1.84.12.56-.08 1.73-.71 1.97-1.39.24-.68.24-1.27.17-1.39-.07-.12-.27-.2-.56-.34z"/></svg>';

const RUNTIME = `(function(c){
if(!c||window["__acWaWidget_"+c.id])return;window["__acWaWidget_"+c.id]=1;
var ua=navigator.userAgent||"";
var mob=c.forceMode?c.forceMode==="mobile":(/Android|iPhone|iPad|iPod|Mobile/i.test(ua)||window.matchMedia("(max-width: 767px)").matches);
if((mob&&!c.mobile)||(!mob&&!c.desktop))return;
var script=document.currentScript;
var base="";try{base=script&&script.src?new URL(script.src).origin:"";}catch(e){}
var KEY="acWaWidgetClosed_"+c.id;
function closedBefore(){if(c.preview)return false;try{return sessionStorage.getItem(KEY)==="1";}catch(e){return false;}}
function remember(){if(c.preview)return;try{sessionStorage.setItem(KEY,"1");}catch(e){}}
function track(){if(c.preview||!base)return;var u=base+"/api/widget/"+c.id+"/click?d="+(mob?"m":"d");try{if(navigator.sendBeacon){navigator.sendBeacon(u);}else{fetch(u,{method:"POST",mode:"no-cors",keepalive:true});}}catch(e){}}
function openChat(){track();var w=window.open(c.link,"_blank","noopener");if(!w)location.href=c.link;}
var side=c.position==="left"?"left":"right";
var col=c.color||"#25D366";
var css=":host{all:initial}*{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif}"
+".wrap{position:fixed;bottom:20px;"+side+":20px;z-index:2147483000;display:flex;flex-direction:column;align-items:"+(side==="left"?"flex-start":"flex-end")+";gap:12px}"
+".btn{display:flex;align-items:center;gap:10px;border:0;cursor:pointer;background:"+col+";color:#fff;border-radius:999px;padding:0 20px 0 14px;height:56px;font-size:15px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,.18),0 2px 6px rgba(0,0,0,.12);transition:transform .2s ease,box-shadow .2s ease}"
+".btn.round{width:60px;height:60px;padding:0;justify-content:center}"
+".btn:hover{transform:translateY(-2px) scale(1.02);box-shadow:0 12px 28px rgba(0,0,0,.22)}.btn:focus-visible{outline:3px solid rgba(0,0,0,.35);outline-offset:3px}"
+".btn svg{flex:none}"
+".card{width:300px;max-width:calc(100vw - 40px);background:#fff;color:#111827;border-radius:16px;box-shadow:0 18px 50px rgba(0,0,0,.18),0 2px 8px rgba(0,0,0,.08);overflow:hidden;opacity:0;transform:translateY(10px) scale(.98);transform-origin:bottom "+side+";transition:opacity .25s ease,transform .25s ease;pointer-events:none}"
+".card.show{opacity:1;transform:none;pointer-events:auto}"
+".head{display:flex;align-items:center;gap:10px;padding:14px 40px 14px 14px;background:"+col+";color:#fff;position:relative}"
+".av{width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,.22);display:flex;align-items:center;justify-content:center;flex:none}"
+".av svg{width:22px;height:22px}.name{font-size:15px;font-weight:700;line-height:1.2}.sub{font-size:12px;opacity:.9;display:flex;align-items:center;gap:5px;margin-top:2px}"
+".dot{width:7px;height:7px;border-radius:50%;background:#bbf7d0;box-shadow:0 0 0 2px rgba(255,255,255,.35)}"
+".x{position:absolute;top:10px;right:10px;width:26px;height:26px;border-radius:50%;border:0;background:rgba(255,255,255,.2);color:#fff;font-size:16px;line-height:26px;cursor:pointer;padding:0}.x:hover{background:rgba(255,255,255,.32)}"
+".body{padding:16px 14px 14px;background:#efeae2}"
+".msg{background:#fff;border-radius:0 12px 12px 12px;padding:10px 12px;font-size:14px;line-height:1.45;white-space:pre-line;box-shadow:0 1px 1px rgba(0,0,0,.06);max-width:92%}"
+".hours{margin-top:10px;font-size:12px;color:#4b5563;display:flex;gap:6px;align-items:flex-start}"
+".cta{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;margin-top:12px;border:0;border-radius:999px;background:"+col+";color:#fff;font-size:14px;font-weight:600;padding:11px 14px;cursor:pointer}.cta:hover{filter:brightness(.95)}"
+".cta svg{width:18px;height:18px}"
+".qr{background:#fff;padding:16px 14px 14px;text-align:center}.qr .code{width:180px;height:180px;margin:0 auto;padding:8px;border:1px solid #e5e7eb;border-radius:12px}.qr .code svg{width:100%;height:100%;display:block}"
+".qr p{margin:10px 0 0;font-size:13px;color:#374151;line-height:1.4}.qr .alt{margin-top:10px;background:none;border:0;color:"+col+";font-size:13px;font-weight:600;cursor:pointer;text-decoration:underline}"
+"@media (prefers-reduced-motion:reduce){.btn,.card{transition:none}}";
function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function mount(){
var host=document.createElement("div");host.id="allchat-wa-widget-"+c.id;
var root=host.attachShadow?host.attachShadow({mode:"open"}):host;
var st=document.createElement("style");st.textContent=css;root.appendChild(st);
var wrap=el("div","wrap");
var card=el("div","card");card.setAttribute("role","dialog");card.setAttribute("aria-label","Chat on WhatsApp");
var head=el("div","head");var av=el("div","av");av.innerHTML=${JSON.stringify(WA_ICON)};head.appendChild(av);
var who=el("div");who.appendChild(el("div","name",c.businessName||"Chat with us"));var sub=el("div","sub");sub.appendChild(el("span","dot"));sub.appendChild(document.createTextNode("We reply on WhatsApp"));who.appendChild(sub);head.appendChild(who);
var x=el("button","x","\\u00d7");x.setAttribute("aria-label","Close");head.appendChild(x);card.appendChild(head);
var body=el("div","body");
if(c.greeting)body.appendChild(el("div","msg",c.greeting));
if(c.hoursNote){var h=el("div","hours");h.appendChild(el("span",null,"\\u23f0"));h.appendChild(el("span",null,c.hoursNote));body.appendChild(h);}
var cta=el("button","cta");cta.innerHTML=${JSON.stringify(WA_ICON)};cta.appendChild(document.createTextNode("Start chat"));body.appendChild(cta);
var qr=null;
if(!mob&&c.qrSvg){qr=el("div","qr");var code=el("div","code");code.innerHTML=c.qrSvg;qr.appendChild(code);qr.appendChild(el("p",null,"Scan with your phone camera to chat with us on WhatsApp"));var alt=el("button","alt","Or open WhatsApp on this computer");qr.appendChild(alt);alt.onclick=openChat;qr.style.display="none";card.appendChild(qr);}
card.appendChild(body);
var btn=el("button","btn"+(c.buttonText?"":" round"));btn.innerHTML=${JSON.stringify(WA_ICON)};btn.setAttribute("aria-label",c.buttonText||"Chat with us on WhatsApp");if(c.buttonText)btn.appendChild(el("span",null,c.buttonText));
wrap.appendChild(card);wrap.appendChild(btn);root.appendChild(wrap);document.body.appendChild(host);
var open=false;
function show(mode){if(qr){qr.style.display=mode==="qr"?"block":"none";body.style.display=mode==="qr"?"none":"block";}card.classList.add("show");open=true;}
function hide(){card.classList.remove("show");open=false;}
x.onclick=function(){hide();remember();};
cta.onclick=openChat;
btn.onclick=function(){if(qr){if(open&&qr.style.display==="block"){hide();}else{show("qr");}}else{openChat();}};
if(c.greeting&&!closedBefore()){setTimeout(function(){if(!open)show("greeting");},Math.max(0,(c.greetingDelay||0)*1000));}
}
if(document.body)mount();else document.addEventListener("DOMContentLoaded",mount);
})(__CONFIG__);`;

/** JSON that is safe to drop inside JavaScript (and inside an HTML <script>). */
function safeJson(v: unknown) {
  return JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

/** The full JavaScript for one widget. */
export function buildWidgetScript(cfg: RuntimeConfig) {
  return `/* WhatsApp chat button */\n${RUNTIME.replace("__CONFIG__", () => safeJson(cfg))}\n`;
}
