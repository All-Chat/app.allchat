"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowUp } from "lucide-react";
import "@/components/phone/install"; // remembers from the start that the site can be installed

/** Thin animated progress bar shown while navigating between pages. */
export function RouteProgress() {
  const pathname = usePathname();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const first = useRef(true);

  // Start when an internal link is clicked
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as HTMLElement)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const href = a.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("http") || href.startsWith("mailto:")) return;
      if (href === window.location.pathname) return;
      setState("loading");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // Finish when the path changes
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setState("done");
    const t = setTimeout(() => setState("idle"), 400);
    return () => clearTimeout(t);
  }, [pathname]);

  if (state === "idle") return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[300] h-[3px] overflow-hidden">
      <div
        className="h-full bg-gradient-to-r from-emerald-400 via-emerald-500 to-sky-500 shadow-[0_0_10px_rgba(16,185,129,.7)]"
        style={{
          width: "100%",
          transform: state === "done" ? "translateX(0)" : undefined,
          animation: state === "loading" ? "ac-progress 2.5s cubic-bezier(.22,1,.36,1) forwards" : undefined,
          opacity: state === "done" ? 0 : 1,
          transition: "opacity .35s ease .1s, transform .2s ease",
        }}
      />
    </div>
  );
}

/** Floating back-to-top button for long pages. */
export function BackToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 500);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <button
      aria-label="Back to top"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      className={`fixed bottom-24 left-5 md:left-[17.25rem] z-[80] h-10 w-10 rounded-full bg-white border border-slate-200 shadow-lg text-slate-600 hover:text-emerald-600 hover:border-emerald-200 flex items-center justify-center transition-all duration-300 ${
        show ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4 pointer-events-none"
      }`}
    >
      <ArrowUp className="h-4 w-4" />
    </button>
  );
}

/** Offline / back-online banner. */
export function NetworkStatus() {
  const [online, setOnline] = useState(true);
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    const on = () => {
      setOnline(true);
      setFlash(true);
      setTimeout(() => setFlash(false), 2500);
    };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  if (online && !flash) return null;
  return (
    <div
      className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-[250] rounded-full px-4 py-2 text-xs font-semibold shadow-lg ac-animate-fade-up ${
        online ? "bg-emerald-600 text-white" : "bg-slate-900 text-white"
      }`}
    >
      {online ? "Back online" : "You're offline — changes may not be saved"}
    </div>
  );
}
