"use client";

/** On every page: a sound and a pop-up when a customer writes, and the window for WhatsApp calls (app/api/live). */
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "react-toastify";
import CallWindow, { type Ringing } from "@/components/calls/CallWindow";
import { play, readChoice } from "@/components/live/sound";

type Item = { phone: string; number: string; name: string; text: string; at: number };
type Live = { success: boolean; now: number; allowed: boolean; /** switched off in Settings → Alerts */ off?: boolean; items: Item[]; more: number; calls: Ringing[]; everyMs: number; here?: { name: string; typing: boolean }[] };
const PLAIN = /^\/($|signup|download|f\/|s\/|privacy|terms|acceptable-use|reseller-agreement|meta-data-deletion|connect-whatsapp|onboarding)/;
const SEEN = "ac-alert-seen";

/** Several open tabs: only the first one makes the sound. */
function first(at: number) {
  try {
    if (Number(localStorage.getItem(SEEN) || 0) >= at) return false;
    localStorage.setItem(SEEN, String(at));
  } catch { /* then every tab */ }
  return true;
}

export default function LiveAlerts() {
  const { status } = useSession();
  const pathname = usePathname() || "/";
  const on = status === "authenticated" && !PLAIN.test(pathname);
  const since = useRef(0);
  const [calls, setCalls] = useState<Ringing[]>([]);

  const tell = useCallback((d: Live) => {
    // The chat that is open on the screen needs no alert
    const items = d.items.filter((i) => document.hidden || document.body.dataset.openChat !== `${i.number}:${i.phone}`);
    const newest = Math.max(0, ...items.map((i) => i.at));
    if (!items.length || !first(newest)) return;
    const choice = readChoice();
    if (choice.sound) play("message");
    if (!choice.popup) return;
    for (const i of items) {
      const link = `/chat?phone=${i.phone}&number=${encodeURIComponent(i.number)}`, open = () => { window.location.href = link; };
      if (document.hidden && typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          const n = new Notification(i.name, { body: i.text, tag: `${i.number}:${i.phone}`, icon: "/icon.png" });
          n.onclick = () => { window.focus(); open(); n.close(); };
          continue;
        } catch { /* some phones don't allow this: show it on the page */ }
      }
      toast(<span className="block min-w-0"><b className="block truncate">{i.name}</b><span className="line-clamp-2 text-sm">{i.text}</span></span>, { toastId: `msg:${i.number}:${i.phone}`, onClick: open, autoClose: 7000 });
    }
    if (d.more) toast(`${d.more} more chats have new messages`, { toastId: "msg:more", autoClose: 7000 });
  }, []);

  useEffect(() => {
    if (!on) return;
    let stop = false, timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      let wait = 10_000;
      try {
        const r = await fetch(`/api/live?since=${since.current || ""}&chat=${encodeURIComponent(document.body.dataset.openChat || "")}&visible=${document.hidden ? 0 : 1}&typing=${document.body.dataset.typing === "1" ? 1 : 0}`, { cache: "no-store" });
        const d: Live = await r.json();
        if (stop) return;
        if (d.success) {
          document.body.dataset.replyAlerts = d.off ? "off" : "on";
          if (since.current) tell(d);
          since.current = d.now;
          setCalls(d.calls);
          window.dispatchEvent(new CustomEvent("ac:here", { detail: d.here || [] }));
          wait = d.everyMs;
        }
      } catch { /* the next look tries again */ }
      if (!stop) timer = setTimeout(look, wait);
    };
    timer = setTimeout(look, 1500);
    return () => { stop = true; clearTimeout(timer); };
  }, [on, tell]);

  return on ? <CallWindow ringing={calls} /> : null;
}
