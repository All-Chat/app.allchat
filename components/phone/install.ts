"use client";

/** The browser tells only once, right after loading, that the site can be installed. It is remembered here for the install buttons. */
import { useSyncExternalStore } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let ready: InstallEvent | null = null;
const listeners = new Set<() => void>();
const set = (e: InstallEvent | null) => { ready = e; listeners.forEach((l) => l()); };
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); set(e as InstallEvent); });
  window.addEventListener("appinstalled", () => set(null));
}

export const useInstall = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => ready, () => null);
/** true = the person said yes */
export async function installNow(): Promise<boolean> {
  if (!ready) return false;
  const e = ready;
  await e.prompt();
  const yes = (await e.userChoice).outcome === "accepted";
  set(null);
  return yes;
}

export type Phone = "" | "android" | "iphone" | "computer";
const none = () => () => {};
const kind = (): Phone => (/Android/i.test(navigator.userAgent) ? "android" : /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? "iphone" : "computer");
/** "" on the server */
export const usePhone = () => useSyncExternalStore(none, kind, () => "" as Phone);
/** Opened from the home screen, not in the browser */
export const useInApp = () => useSyncExternalStore(none, () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true, () => false);
