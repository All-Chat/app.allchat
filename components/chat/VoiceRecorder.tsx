"use client";

/** Records a voice note in Live Chat: listen to it first, then send it. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Send, Square, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { webmToOgg } from "@/lib/voice/webm-to-ogg";

const MAX_SECONDS = 300;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Firefox records Ogg, Chrome and Edge WebM, Safari MP4. */
const pickType = () => ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));

async function toFile(blob: Blob): Promise<File> {
  if (blob.type.startsWith("audio/webm")) return new File([webmToOgg(new Uint8Array(await blob.arrayBuffer())) as BlobPart], "voice.ogg", { type: "audio/ogg" });
  return blob.type.startsWith("audio/ogg") ? new File([blob], "voice.ogg", { type: "audio/ogg" }) : new File([blob], "voice.m4a", { type: "audio/mp4" });
}

export default function VoiceRecorder({ onSend, onClose }: { onSend: (file: File) => Promise<boolean>; onClose: () => void }) {
  const [seconds, setSeconds] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);

  useEffect(() => {
    let gone = false;
    let stream: MediaStream | null = null;
    const start = async () => {
      try {
        const type = typeof MediaRecorder === "undefined" ? undefined : pickType();
        if (!type || !navigator.mediaDevices) throw new Error("This browser can't record a voice note. Please use Chrome, Edge, Firefox or Safari.");
        stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
        if (gone) return stream.getTracks().forEach((t) => t.stop());
        const rec = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 32_000 });
        const parts: Blob[] = [];
        rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
        rec.onstop = async () => {
          stream?.getTracks().forEach((t) => t.stop());
          if (gone) return;
          setRecording(false);
          try {
            const f = await toFile(new Blob(parts, { type }));
            setFile(f);
            setUrl(URL.createObjectURL(f));
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "The recording failed. Please try again.");
            close.current();
          }
        };
        recorder.current = rec;
        rec.start(1000);
        setRecording(true);
      } catch (e) {
        if (gone) return;
        const name = (e as DOMException)?.name;
        toast.error(name === "NotAllowedError" ? "Allow the microphone for this site in your browser, then try again." : name === "NotFoundError" ? "No microphone was found." : e instanceof Error ? e.message : "The microphone could not be used.");
        close.current();
      }
    };
    start();
    return () => {
      gone = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const stop = useCallback(() => recorder.current?.state === "recording" && recorder.current.stop(), []);
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [recording]);
  useEffect(() => {
    if (seconds >= MAX_SECONDS) stop();
  }, [seconds, stop]);

  const send = async () => {
    if (!file) return;
    setBusy(true);
    if (await onSend(file)) onClose();
    else setBusy(false);
  };

  return (
    <div className="flex items-center gap-2 rounded-2xl border border-gray-100 bg-white px-3 py-1.5 shadow-sm" role="group" aria-label="Voice note">
      <button onClick={onClose} disabled={busy} aria-label="Delete voice note" title="Delete" className="rounded-full p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"><Trash2 size={20} /></button>
      {file ? (
        <audio controls src={url} className="h-10 min-w-0 flex-1" />
      ) : (
        <p className="flex flex-1 items-center gap-2 text-sm font-semibold text-gray-700">
          <span className={`h-2.5 w-2.5 rounded-full ${recording ? "animate-pulse bg-red-500" : "bg-gray-300"}`} />
          {recording ? `Recording ${clock(seconds)}` : "Starting the microphone…"}
        </p>
      )}
      {file ? (
        <button onClick={send} disabled={busy} aria-label="Send voice note" title="Send" className="rounded-full bg-emerald-500 p-2.5 text-white hover:bg-emerald-600 disabled:opacity-60">{busy ? <Loader2 size={20} className="animate-spin" /> : <Send size={20} />}</button>
      ) : (
        <button onClick={stop} disabled={!recording} aria-label="Stop recording" title="Stop" className="rounded-full bg-red-500 p-2.5 text-white hover:bg-red-600 disabled:opacity-50"><Square size={18} fill="currentColor" /></button>
      )}
    </div>
  );
}
