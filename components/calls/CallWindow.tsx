"use client";

/** WhatsApp calls: someone calls us, or we call from Live Chat (window event "ac:call"). Sound goes directly to WhatsApp. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Mic, MicOff, Phone, PhoneOff, X } from "lucide-react";
import { call as api } from "@/components/chat/ChatTools";
import { play } from "@/components/live/sound";

export type Ringing = { callId: string; phoneNumberId: string; phone: string; name: string; offer: string; createdAt: string };
export type CallTarget = { phone: string; number: string; name: string };
export const startWhatsAppCall = (t: CallTarget) => window.dispatchEvent(new CustomEvent("ac:call", { detail: t }));

type Talk = { way: "in" | "out"; name: string; phone: string; number: string; step: "starting" | "ringing" | "talking" | "over"; note?: string; canAsk?: boolean };
type State = { success: boolean; status: string; answer: string; mine: boolean };

/** All ways to reach this browser are collected first, because WhatsApp takes them only once. */
async function complete(pc: RTCPeerConnection) {
  if (pc.iceGatheringState !== "complete")
    await new Promise<void>((done) => {
      const t = setTimeout(done, 2500);
      pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); done(); } });
    });
  return pc.localDescription!.sdp;
}
const connected = (pc: RTCPeerConnection) => new Promise<void>((done, no) => {
  if (pc.connectionState === "connected") return done();
  const t = setTimeout(() => no(new Error("The connection could not be made. Please check your internet.")), 15_000);
  pc.addEventListener("connectionstatechange", () => {
    if (pc.connectionState === "connected") { clearTimeout(t); done(); }
    if (pc.connectionState === "failed") { clearTimeout(t); no(new Error("The connection could not be made. Please check your internet.")); }
  });
});
const why = (e: unknown) => {
  const x = e as Error;
  if (x?.name === "NotAllowedError") return "Your browser may not use the microphone. Allow it next to the web address, then try again.";
  if (x?.name === "NotFoundError") return "No microphone was found on this computer.";
  return x?.message || "The call did not work.";
};

export default function CallWindow({ ringing }: { ringing: Ringing[] }) {
  const [talk, setTalk] = useState<Talk | null>(null);
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [hidden, setHidden] = useState<string[]>([]);
  const pc = useRef<RTCPeerConnection | null>(null);
  const mic = useRef<MediaStream | null>(null);
  const id = useRef("");
  const sound = useRef<HTMLAudioElement>(null);
  /** Counts up with every call: answers that come late belong to an old one */
  const turn = useRef(0);

  const clean = useCallback(() => {
    turn.current++;
    pc.current?.close();
    pc.current = null;
    mic.current?.getTracks().forEach((t) => t.stop());
    mic.current = null;
    id.current = "";
    setMuted(false);
  }, []);
  const over = useCallback((note: string, canAsk?: boolean) => { clean(); setTalk((t) => t && { ...t, step: "over", note, canAsk }); }, [clean]);
  const hangUp = useCallback(() => {
    const callId = id.current;
    over("Call ended");
    if (callId) api("/api/calls", "POST", { action: "end", callId }).catch(() => {});
  }, [over]);

  const prepare = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const c = new RTCPeerConnection();
    mic.current = stream;
    pc.current = c;
    // Silent until the other side is really there, else the first words are lost
    stream.getTracks().forEach((t) => { t.enabled = false; c.addTrack(t, stream); });
    c.ontrack = (e) => { if (sound.current) { sound.current.srcObject = e.streams[0] || new MediaStream([e.track]); sound.current.play().catch(() => {}); } };
    c.addEventListener("connectionstatechange", () => { if (c === pc.current && c.connectionState === "failed") hangUp(); });
    return c;
  };
  const speak = () => { mic.current?.getTracks().forEach((t) => { t.enabled = true; }); setSeconds(0); setTalk((t) => t && { ...t, step: "talking" }); };

  const answer = async (r: Ringing) => {
    clean();
    const mine = turn.current;
    setTalk({ way: "in", name: r.name || `+${r.phone}`, phone: r.phone, number: r.phoneNumberId, step: "starting" });
    let taken = false;
    try {
      const c = await prepare();
      await c.setRemoteDescription({ type: "offer", sdp: r.offer });
      await c.setLocalDescription(await c.createAnswer());
      const sdp = await complete(c);
      if (mine !== turn.current) return;
      id.current = r.callId;
      await api("/api/calls", "POST", { action: "take", callId: r.callId, sdp });
      taken = true;
      await connected(c);
      await api("/api/calls", "POST", { action: "open", callId: r.callId });
      if (mine === turn.current) speak();
    } catch (e) {
      if (mine !== turn.current) return;
      if (taken) api("/api/calls", "POST", { action: "end", callId: r.callId }).catch(() => {});
      over(why(e));
    }
  };

  const dial = useCallback(async (t: CallTarget) => {
    if (id.current || pc.current) return;
    clean();
    const mine = turn.current;
    setTalk({ way: "out", ...t, name: t.name || `+${t.phone}`, step: "starting" });
    try {
      const c = await prepare();
      await c.setLocalDescription(await c.createOffer({ offerToReceiveAudio: true }));
      const sdp = await complete(c);
      if (mine !== turn.current) return;
      const res = await fetch("/api/calls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start", ...t, sdp }) });
      const d = await res.json();
      if (mine !== turn.current) { if (d.callId) api("/api/calls", "POST", { action: "end", callId: d.callId }).catch(() => {}); return; }
      if (!d.success) return over(d.message, d.code === "NO_PERMISSION" && d.canAsk);
      id.current = d.callId;
      setTalk((x) => x && { ...x, step: "ringing" });
    } catch (e) {
      if (mine === turn.current) over(why(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- prepare only uses refs
  }, [clean, over]);

  useEffect(() => {
    const go = (e: Event) => dial((e as CustomEvent<CallTarget>).detail);
    window.addEventListener("ac:call", go);
    return () => window.removeEventListener("ac:call", go);
  }, [dial]);
  useEffect(() => () => clean(), [clean]);

  // How is the call going? The customer can pick up or hang up at any time.
  const step = talk?.step, way = talk?.way;
  useEffect(() => {
    if (step !== "ringing" && step !== "talking") return;
    let busy = false, set = false;
    const look = setInterval(async () => {
      const callId = id.current, c = pc.current;
      if (!callId || !c || busy) return;
      busy = true;
      try {
        const s = await api<State>(`/api/calls?id=${encodeURIComponent(callId)}`);
        if (callId !== id.current) return;
        if (["ended", "missed", "rejected"].includes(s.status)) over(s.status === "rejected" ? "The customer did not take the call" : s.status === "missed" ? "No answer" : "Call ended");
        else if (way === "out" && s.answer && !set) { set = true; await c.setRemoteDescription({ type: "answer", sdp: s.answer }); }
        if (way === "out" && step === "ringing" && s.status === "answered") speak();
      } catch { /* the next look tries again */ }
      busy = false;
    }, step === "ringing" ? 1000 : 2500);
    return () => clearInterval(look);
  }, [step, way, over]);
  useEffect(() => {
    if (step !== "talking") return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [step]);
  // A closed page can't talk any more: tell WhatsApp
  useEffect(() => {
    const bye = () => { if (id.current) navigator.sendBeacon("/api/calls", new Blob([JSON.stringify({ action: "end", callId: id.current })], { type: "application/json" })); };
    window.addEventListener("pagehide", bye);
    return () => window.removeEventListener("pagehide", bye);
  }, []);

  const busyNow = !!talk && talk.step !== "over";
  const waiting = busyNow ? null : ringing.find((r) => !hidden.includes(r.callId));
  const ringId = waiting?.callId;
  useEffect(() => {
    if (!ringId) return;
    play("ring");
    const t = setInterval(() => play("ring"), 2500);
    return () => clearInterval(t);
  }, [ringId]);

  const reject = (r: Ringing) => { setHidden((h) => [...h, r.callId]); api("/api/calls", "POST", { action: "reject", callId: r.callId }).catch(() => {}); };
  const askFirst = async () => {
    try { await api("/api/calls", "POST", { action: "ask", phone: talk!.phone, number: talk!.number }); setTalk((t) => t && { ...t, canAsk: false, note: "We asked the customer. You can call as soon as they allow it." }); }
    catch (e) { setTalk((t) => t && { ...t, canAsk: false, note: (e as Error).message }); }
  };
  const round = "flex h-12 w-12 items-center justify-center rounded-full text-white";
  return (
    <>
      <audio ref={sound} autoPlay className="hidden" />
      {(waiting || talk) && (
        <div role="dialog" aria-label="WhatsApp call" aria-live="assertive" className="fixed inset-x-4 top-20 z-[90] mx-auto max-w-sm rounded-2xl border border-slate-200 bg-white p-5 text-center text-slate-900 shadow-2xl sm:left-auto sm:right-6 sm:mx-0 sm:w-80">
          {waiting ? (
            <>
              <p className="text-xs font-semibold text-emerald-700">WhatsApp call</p>
              <p className="mt-1 break-words text-lg font-bold">{waiting.name || `+${waiting.phone}`}</p>
              <p className="text-sm text-slate-600">+{waiting.phone} is calling you</p>
              <div className="mt-4 flex justify-center gap-10">
                <button onClick={() => reject(waiting)} aria-label="Reject the call" title="Reject" className={`${round} bg-red-600 hover:bg-red-700`}><PhoneOff size={20} /></button>
                <button onClick={() => { setHidden((h) => [...h, waiting.callId]); answer(waiting); }} aria-label="Answer the call" title="Answer" className={`${round} bg-emerald-600 hover:bg-emerald-700`}><Phone size={20} /></button>
              </div>
            </>
          ) : talk && (
            <>
              <p className="break-words text-lg font-bold">{talk.name}</p>
              <p className="mt-1 text-sm text-slate-600">{talk.step === "over" ? talk.note : talk.step === "talking" ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : <span className="inline-flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> {talk.step === "ringing" ? "Ringing…" : "Connecting…"}</span>}</p>
              {talk.step === "over" ? (
                <div className="mt-4 flex justify-center gap-2">
                  {talk.canAsk && <button onClick={askFirst} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">Ask the customer</button>}
                  <button onClick={() => setTalk(null)} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"><X size={14} /> Close</button>
                </div>
              ) : (
                <div className="mt-4 flex justify-center gap-6">
                  {talk.step === "talking" && <button aria-pressed={muted} onClick={() => { mic.current?.getTracks().forEach((t) => { t.enabled = muted; }); setMuted(!muted); }} aria-label={muted ? "Switch the microphone on" : "Switch the microphone off"} title={muted ? "Microphone is off" : "Microphone is on"} className={`${round} ${muted ? "bg-amber-600" : "bg-slate-600"}`}>{muted ? <MicOff size={20} /> : <Mic size={20} />}</button>}
                  <button onClick={hangUp} aria-label="End the call" title="End the call" className={`${round} bg-red-600 hover:bg-red-700`}><PhoneOff size={20} /></button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
