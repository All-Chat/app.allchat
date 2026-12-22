/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, AlertTriangle, Info } from "lucide-react";
import { mediaSrc } from "./mediaSrc";

/**
 * Reads a photo's size or a video's length/shape in the browser and checks it against Meta's rules.
 * `use` picks which rules: ad (any placement), feed (Instagram feed post), reel, story.
 */
export type MediaUse = "ad" | "feed" | "reel" | "story";

export type MediaInfo = { width: number; height: number; duration?: number };

export function mediaIssues(kind: "image" | "video", info: MediaInfo, use: MediaUse) {
  const { width: w, height: h, duration: d } = info;
  const ratio = w / h;
  const issues: { level: "error" | "warn" | "ok"; text: string }[] = [];
  const ratioLabel = (r: number) =>
    Math.abs(r - 1) < 0.02 ? "1:1" : Math.abs(r - 0.8) < 0.02 ? "4:5" : Math.abs(r - 9 / 16) < 0.02 ? "9:16" : Math.abs(r - 1.91) < 0.03 ? "1.91:1" : Math.abs(r - 16 / 9) < 0.02 ? "16:9" : r.toFixed(2) + ":1";

  if (use === "story" || use === "reel") {
    if (Math.abs(ratio - 9 / 16) > 0.03) issues.push({ level: "warn", text: `Shape is ${ratioLabel(ratio)}. ${use === "reel" ? "Reels" : "Stories"} fill the screen at 9:16 (1080×1920); other shapes get bars or cropping.` });
  } else if (use === "feed") {
    if (ratio < 0.8 - 0.01 || ratio > 1.91 + 0.02) issues.push({ level: "error", text: `Shape is ${ratioLabel(ratio)}. Instagram feed posts must be between 4:5 (tall) and 1.91:1 (wide) — crop it first.` });
  } else if (use === "ad") {
    if (ratio < 0.8 - 0.01 && Math.abs(ratio - 9 / 16) > 0.03) issues.push({ level: "warn", text: `Shape is ${ratioLabel(ratio)}. Feeds show 4:5 to 1.91:1; taller images get cropped there.` });
    if (ratio > 1.91 + 0.02) issues.push({ level: "warn", text: `Shape is ${ratioLabel(ratio)}. Very wide images look small in mobile feeds — 1:1 or 4:5 work best.` });
  }
  if (kind === "image" && Math.min(w, h) < 600) issues.push({ level: "warn", text: `Only ${w}×${h} px. Use at least 1080 px wide so it stays sharp.` });
  if (kind === "video" && d != null) {
    if (use === "reel" && (d < 3 || d > 15 * 60)) issues.push({ level: "error", text: `Reels must be 3 seconds to 15 minutes long (this is ${Math.round(d)} s).` });
    if (use === "story" && d > 60) issues.push({ level: "warn", text: `Stories show up to 60 s per card; this video is ${Math.round(d)} s and may be cut.` });
    if (use === "ad" && d > 241 * 60) issues.push({ level: "error", text: "Ad videos can be at most 241 minutes." });
    if (use === "ad" && d > 60) issues.push({ level: "warn", text: `It's ${Math.round(d)} s long — videos under 15 s are watched to the end far more often.` });
  }
  if (!issues.length) issues.push({ level: "ok", text: "Looks good for this placement." });
  return { issues, ratioLabel: ratioLabel(ratio) };
}

export function useMediaInfo(url: string, kind: "image" | "video") {
  const [info, setInfo] = useState<MediaInfo | null>(null);
  useEffect(() => {
    setInfo(null);
    if (!url) return;
    let alive = true;
    if (kind === "image") {
      const img = new Image();
      img.onload = () => alive && setInfo({ width: img.naturalWidth, height: img.naturalHeight });
      img.src = mediaSrc(url);
    } else {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => alive && setInfo({ width: v.videoWidth, height: v.videoHeight, duration: v.duration });
      v.src = mediaSrc(url);
    }
    return () => {
      alive = false;
    };
  }, [url, kind]);
  return info;
}

const fmtDur = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")} min` : `${Math.round(s)} s`);

export default function MediaCheck({ url, kind, use = "ad", compact = false }: { url: string; kind: "image" | "video"; use?: MediaUse; compact?: boolean }) {
  const info = useMediaInfo(url, kind);
  if (!info || !info.width) return null;
  const { issues, ratioLabel } = mediaIssues(kind, info, use);
  const worst = issues.some((i) => i.level === "error") ? "error" : issues.some((i) => i.level === "warn") ? "warn" : "ok";
  const badge = `${info.width}×${info.height} · ${ratioLabel}${info.duration != null ? ` · ${fmtDur(info.duration)}` : ""}`;
  if (compact)
    return (
      <span
        title={issues.map((i) => i.text).join("\n")}
        className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${worst === "error" ? "bg-rose-600 text-white" : worst === "warn" ? "bg-amber-400 text-amber-950" : "bg-black/60 text-white"}`}
      >
        {badge}
      </span>
    );
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-semibold text-slate-500">{badge}</p>
      {issues.map((i) => (
        <p key={i.text} className={`flex items-start gap-1.5 text-[11px] ${i.level === "error" ? "text-rose-600" : i.level === "warn" ? "text-amber-700" : "text-emerald-700"}`}>
          {i.level === "ok" ? <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" /> : i.level === "error" ? <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /> : <Info className="mt-0.5 h-3 w-3 shrink-0" />}
          {i.text}
        </p>
      ))}
    </div>
  );
}
