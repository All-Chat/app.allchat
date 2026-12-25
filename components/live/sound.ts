/** Small sounds made by the browser itself, so no sound file is needed. Browsers allow them after the first click on the page. */
let audio: AudioContext | null = null;
function tone(at: number, hz: number, long: number) {
  const o = audio!.createOscillator(), g = audio!.createGain();
  o.frequency.value = hz;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, at + long);
  o.connect(g).connect(audio!.destination);
  o.start(at);
  o.stop(at + long);
}
export function play(kind: "message" | "ring") {
  try {
    audio ||= new AudioContext();
    if (audio.state === "suspended") audio.resume().catch(() => {});
    const t = audio.currentTime + 0.02;
    if (kind === "message") { tone(t, 880, 0.18); tone(t + 0.14, 1175, 0.3); }
    else for (const s of [0, 0.4]) { tone(t + s, 660, 0.3); tone(t + s, 830, 0.3); }
  } catch { /* no sound on this device */ }
}

/** What this person chose on this computer */
export type AlertChoice = { sound: boolean; popup: boolean };
const KEY = "ac-message-alerts";
export const readChoice = (): AlertChoice => { try { return { sound: true, popup: true, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { sound: true, popup: true }; } };
export const saveChoice = (c: AlertChoice) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* private window */ } };
