"use client";

import { toast } from "react-toastify";

const busy = new Set<string>();

/** Saves a file, or says in plain words why it did not work (a link would open an error page). */
export async function downloadFile(url: string): Promise<void> {
  if (busy.has(url)) return;
  busy.add(url);
  const wait = toast.loading("Downloading…");
  try {
    // A file on another website: only the browser itself may open it
    if (/^https?:\/\//i.test(url) && new URL(url).origin !== window.location.origin) return void window.open(url, "_blank", "noopener,noreferrer");
    const r = await fetch(url);
    if (!r.ok) {
      const text = (await r.text()).slice(0, 300);
      let why = text;
      try { why = JSON.parse(text).message || ""; } catch { /* plain text */ }
      throw new Error(why && !why.includes("<") ? why : "The file could not be downloaded. Please try again.");
    }
    const name = /filename\*=UTF-8''([^;]+)/i.exec(r.headers.get("content-disposition") || "")?.[1];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await r.blob());
    a.download = name ? decodeURIComponent(name) : "file";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  } catch (e) {
    toast.error(e instanceof TypeError ? "No connection. Please check your internet and try again." : (e as Error).message);
  } finally {
    toast.dismiss(wait);
    busy.delete(url);
  }
}

/** The address of a file of a chat: a WhatsApp id, a file on this website, or a full link. */
export const chatFileUrl = (media: string, download = false) => (/^https?:\/\//i.test(media) ? media : `/api/chat-media?id=${encodeURIComponent(media)}${download ? "&download=1" : ""}`);
