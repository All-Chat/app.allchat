"use client";

/** Emojis for the message box, with the ones used last at the front. */
import { useState } from "react";
import { X } from "lucide-react";

const split = (s: string) => s.split(" ");
const GROUPS: { name: string; icon: string; list: string[] }[] = [
  { name: "Smileys", icon: "😀", list: split("😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😋 😛 😜 🤪 😎 🤩 🥳 😏 😔 😟 🙁 😢 😭 😤 😠 😡 🤯 😳 😱 😨 😰 🤗 🤔 🤭 🤫 😐 😑 😬 🙄 😯 😴 🤤 😷 🤒 🤕 🤧 🥺 😮 😲 🥱 🤝") },
  { name: "Hands and people", icon: "👍", list: split("👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 👋 👏 🙌 🙏 💪 ✍️ 🤲 👐 👀 🧑‍💼 👨‍💻 👩‍💻 👨‍⚕️ 👩‍⚕️ 👨‍🏫 👩‍🏫 👨‍🔧 👨‍🍳 👮 👷 🧑‍🎓 👶 👦 👧 👨 👩 👴 👵 👪 💃 🕺 🏃 🚶 🙋 🙋‍♂️ 🤷 🤷‍♂️ 🙆") },
  { name: "Hearts and signs", icon: "❤️", list: split("❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💕 💖 💯 ✅ ☑️ ✔️ ❌ ⚠️ ❗ ❓ ⭐ 🌟 ✨ 🔥 💥 💫 🎯 🔔 📢 🆕 🆓 🔝 ➡️ ⬅️ ⬆️ ⬇️ 🔴 🟠 🟡 🟢 🔵 🟣 1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣ ♻️ 🚫") },
  { name: "Work and shopping", icon: "🛒", list: split("🛒 🛍️ 💰 💵 💳 🧾 🎁 🏷️ 📦 🚚 🏠 🏢 🏬 🏥 🏫 🔑 📞 📱 💻 ⌚ 📷 🎥 📧 📩 📨 📅 ⏰ ⏳ 📍 🗺️ 📌 📎 📄 📋 📊 📈 📉 ✏️ 🔒 🔓 🔧 ⚙️ 💡 🔍 💊 🩺 🦷 👗 👕 👟 💍 💄") },
  { name: "Food, travel and fun", icon: "🎉", list: split("🎉 🎊 🎂 🎈 🪔 🎄 🎆 🏆 🥇 ⚽ 🏏 🎮 🎵 🎶 🎬 ☕ 🍵 🥤 🍕 🍔 🍟 🍛 🍚 🥗 🍰 🍫 🍎 🥭 🍌 🍇 🚗 🚕 🚌 🏍️ 🚲 ✈️ 🚆 🏖️ 🏔️ ☀️ 🌧️ 🌈 🌙 🌸 🌹 🌻 🌳 🐶 🐱 🐘 🦁 🦋") },
];
const KEY = "allchat:emojis";

function lastUsed(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x === "string").slice(0, 24) : [];
  } catch {
    return [];
  }
}

export default function EmojiPicker({ onPick, onClose }: { onPick: (emoji: string) => void; onClose: () => void }) {
  const [recent, setRecent] = useState(lastUsed);
  const [tab, setTab] = useState(() => (recent.length ? -1 : 0));
  const list = tab < 0 ? recent : GROUPS[tab].list;
  const pick = (e: string) => {
    onPick(e);
    const next = [e, ...lastUsed().filter((x) => x !== e)].slice(0, 24);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* private window: just not remembered */
    }
    if (tab >= 0) setRecent(next); // the open "last used" list must not jump around
  };
  const top = "rounded-lg px-2 py-1 text-lg leading-none";
  return (
    <div className="mb-2 rounded-xl border border-gray-200 bg-white p-2 shadow-lg" role="group" aria-label="Emojis" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="mb-1.5 flex items-center gap-0.5 border-b border-gray-100 pb-1.5">
        {recent.length > 0 && <button type="button" onClick={() => setTab(-1)} title="Last used" aria-label="Last used" aria-pressed={tab === -1} className={`${top} ${tab === -1 ? "bg-emerald-50" : "hover:bg-gray-50"}`}>🕘</button>}
        {GROUPS.map((g, i) => <button type="button" key={g.name} onClick={() => setTab(i)} title={g.name} aria-label={g.name} aria-pressed={tab === i} className={`${top} ${tab === i ? "bg-emerald-50" : "hover:bg-gray-50"}`}>{g.icon}</button>)}
        <button type="button" onClick={onClose} aria-label="Close emojis" className="ml-auto rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"><X size={16} /></button>
      </div>
      <div className="grid max-h-44 grid-cols-[repeat(auto-fill,minmax(38px,1fr))] overflow-y-auto">
        {list.map((e) => <button type="button" key={e} onClick={() => pick(e)} className="rounded-lg py-1 text-2xl leading-tight hover:bg-gray-100">{e}</button>)}
      </div>
    </div>
  );
}
