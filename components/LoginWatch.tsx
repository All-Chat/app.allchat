"use client";

/** Sends an open page to the login screen when the admin has logged this user out. */
import { useEffect } from "react";
import { useSession } from "next-auth/react";

const EVERY_MS = 30_000;

export default function LoginWatch() {
  const { status } = useSession();
  useEffect(() => {
    if (status !== "authenticated") return;
    let stop = false;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      // Only a clear "no" from the server counts, not a bad connection
      const d = await fetch("/api/account/alive", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!stop && d?.alive === false) window.location.replace("/");
    };
    const timer = setInterval(check, EVERY_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      stop = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [status]);
  return null;
}
