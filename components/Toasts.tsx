"use client";

/**
 * The one place that shows the app's message boxes (toast.success(…), toast.error(…)).
 * Pages must not add their own <ToastContainer>: two of them showed every message twice, and a
 * page without one kept its messages back until another page opened, all at once.
 */
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

const MOST = 3;
/** A message shown just before a page change ("Saved!") stays; older ones go. */
const FRESH_MS = 1500;

export default function Toasts() {
  const pathname = usePathname();
  const shown = useRef(new Map<string | number, number>());

  useEffect(
    () =>
      toast.onChange((t) => {
        const open = shown.current;
        if (t.status === "removed") open.delete(t.id);
        if (t.status !== "added") return;
        open.set(t.id, Date.now());
        // The newest ones only, so they never fill the screen
        for (const id of [...open.keys()].slice(0, -MOST)) toast.dismiss(id);
      }),
    [],
  );

  useEffect(() => {
    for (const [id, at] of shown.current) if (Date.now() - at > FRESH_MS) toast.dismiss(id);
  }, [pathname]);

  // Above the round chat button
  return <ToastContainer style={{ bottom: 100 }} position="bottom-right" theme="light" autoClose={3000} newestOnTop closeOnClick pauseOnFocusLoss={false} />;
}
