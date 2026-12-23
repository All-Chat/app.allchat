"use client";

import { useState } from "react";
import { AtSign, Film, Plus, X } from "lucide-react";
import { mediaSrc } from "./mediaSrc";
import { btn, input } from "./MetaUI";
import { IG_PEOPLE_MAX as MAX } from "@/lib/ig-limits";

export type PersonTag = { username: string; x?: number; y?: number };
type Media = { url: string; type: "image" | "video"; tags?: PersonTag[] };

const pct = (n: number | undefined) => `${(n ?? 0.5) * 100}%`;

/** Tag Instagram people: click the photo where they are, then type the username. Videos have no position. */
export default function TagPeople({
  media,
  hasInstagram,
  hasFacebook,
  onChange,
}: {
  media: Media[];
  hasInstagram: boolean;
  hasFacebook: boolean;
  onChange: (index: number, tags: PersonTag[]) => void;
}) {
  const [picked, setPicked] = useState(0);
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const at = Math.min(picked, Math.max(0, media.length - 1));
  const m = media[at];
  const tags = m?.tags || [];
  // Instagram takes tags on a single video (reel, story), not on videos inside a multi-photo post
  const noTags = m?.type === "video" && media.length > 1;

  const add = () => {
    const username = name.trim().replace(/^@/, "").toLowerCase();
    if (!username) return;
    if (!/^[a-z0-9._]{1,30}$/.test(username)) return setError("Type an Instagram username: letters, numbers, dots and _ only.");
    if (tags.some((t) => t.username === username)) return setError(`@${username} is already tagged here.`);
    if (tags.length >= MAX) return setError(`You can tag up to ${MAX} people.`);
    // Without a chosen spot, spread the tags so they don't cover each other
    const free = { x: 0.5, y: 0.15 + ((tags.length * 0.14) % 0.75) };
    onChange(at, [...tags, m.type === "image" ? { username, ...(spot || free) } : { username }]);
    setName("");
    setSpot(null);
    setError("");
  };

  return (
    <div>
      <h3 className="flex items-center gap-2 font-semibold text-slate-900">
        <AtSign className="h-4 w-4 text-pink-600" /> Tag people <span className="text-sm font-normal text-slate-500">(up to {MAX} on each photo or video, optional)</span>
      </h3>

      {!hasInstagram || !m ? (
        <p className="mt-1 text-sm text-slate-500">
          {!hasInstagram && !m ? "Choose an Instagram account and add a photo or video first." : !hasInstagram ? "Choose an Instagram account to tag people." : "Add a photo or video first, then tag people on it."}
          {hasFacebook && !hasInstagram && " Facebook doesn't let apps tag people on Page posts."}
        </p>
      ) : (
        <>
          <p className="mt-1 text-xs text-slate-500">
            {m.type === "image" ? "Click the photo where the person is, then type their username." : "Type the username of each person in the video."} Only public Instagram accounts can be tagged.
            {hasFacebook && " Tags show on Instagram only."}
          </p>

          {media.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto p-1">
              {media.map((x, i) => (
                <button
                  key={x.url + i}
                  type="button"
                  aria-label={`Tag people on item ${i + 1}`}
                  aria-pressed={i === at}
                  onClick={() => {
                    setPicked(i);
                    setSpot(null);
                    setError("");
                  }}
                  className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-slate-100 ring-2 ${i === at ? "ring-emerald-500" : "ring-transparent"}`}
                >
                  {x.type === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={mediaSrc(x.url)} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Film className="mx-auto h-5 w-5 text-slate-500" />
                  )}
                  {!!x.tags?.length && <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[10px] font-bold text-white">{x.tags.length}</span>}
                </button>
              ))}
            </div>
          )}

          {noTags ? (
            <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">People can&apos;t be tagged on a video inside a post with several items. Choose a photo above.</p>
          ) : (
            <div className="mt-3 grid items-start gap-4 sm:grid-cols-2">
              {m.type === "image" && (
                <div className="flex justify-center rounded-xl bg-slate-100">
                  <div
                    className="relative cursor-crosshair"
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setSpot({ x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) });
                      document.getElementById("tag-username")?.focus();
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={mediaSrc(m.url)} alt="Photo to tag people on" className="block max-h-80 max-w-full" />
                    {tags.map((t) => (
                      <span
                        key={t.username}
                        className="pointer-events-none absolute max-w-[140px] -translate-x-1/2 -translate-y-1/2 truncate rounded-md bg-black/75 px-2 py-1 text-xs font-semibold text-white"
                        style={{ left: pct(t.x), top: pct(t.y) }}
                      >
                        {t.username}
                      </span>
                    ))}
                    {spot && (
                      <span
                        className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-emerald-600 shadow"
                        style={{ left: pct(spot.x), top: pct(spot.y) }}
                      />
                    )}
                  </div>
                </div>
              )}
              <div>
                <div className="flex gap-2">
                  <input
                    id="tag-username"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setError("");
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      add();
                    }}
                    autoCapitalize="none"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={31}
                    placeholder="@username"
                    aria-label="Instagram username to tag"
                    className={input}
                  />
                  <button type="button" onClick={add} disabled={!name.trim()} className={btn.secondary}>
                    <Plus className="h-4 w-4" /> Tag
                  </button>
                </div>
                {error && <p className="mt-1.5 text-xs text-rose-600">{error}</p>}
                {tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {tags.map((t) => (
                      <span key={t.username} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-2.5 pr-1 text-xs font-semibold text-slate-700">
                        @{t.username}
                        <button type="button" aria-label={`Remove @${t.username}`} onClick={() => onChange(at, tags.filter((x) => x.username !== t.username))} className="rounded-full p-0.5 hover:bg-slate-200">
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
