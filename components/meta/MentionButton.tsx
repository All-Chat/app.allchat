"use client";

import { useEffect, useRef, useState } from "react";
import { AtSign } from "lucide-react";
import { btn, input } from "./MetaUI";

const KEY = "allchat:recent-mentions";

function readRecent(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
}

/** Adds an @username to a caption. Remembers the last few names in this browser. */
export default function MentionButton({ note, onInsert }: { note?: string; onInsert: (username: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const add = (raw: string) => {
    const username = raw.trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9._]{1,30}$/.test(username)) return setError("Type a username: letters, numbers, dots and _ only.");
    try {
      localStorage.setItem(KEY, JSON.stringify([username, ...readRecent().filter((x) => x !== username)].slice(0, 8)));
    } catch {
      /* storage is off */
    }
    setOpen(false);
    onInsert(username);
  };

  return (
    <div ref={box} className={`relative ${open ? "z-30" : ""}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setName("");
          setError("");
          setRecent(readRecent());
          setOpen((v) => !v);
        }}
        className={`${btn.ghost} border border-slate-200`}
      >
        <AtSign className="h-3.5 w-3.5 text-pink-600" /> Mention
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
          <div className="flex gap-2">
            <input
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                add(name);
              }}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              maxLength={31}
              placeholder="@username"
              aria-label="Username to mention"
              className={input}
            />
            <button type="button" onClick={() => add(name)} disabled={!name.trim()} className={btn.secondary}>
              Add
            </button>
          </div>
          {error && <p className="mt-1.5 text-xs text-rose-600">{error}</p>}
          {recent.length > 0 && (
            <div className="mt-2.5">
              <p className="mb-1 text-xs text-slate-500">Used before</p>
              <div className="flex flex-wrap gap-1.5">
                {recent.map((r) => (
                  <button key={r} type="button" onClick={() => add(r)} className="max-w-full truncate rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200">
                    @{r}
                  </button>
                ))}
              </div>
            </div>
          )}
          {note && <p className="mt-2.5 text-xs text-slate-500">{note}</p>}
        </div>
      )}
    </div>
  );
}
