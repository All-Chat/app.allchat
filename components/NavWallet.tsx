"use client";

/** Balance and AI tokens left, in the bar at the top. On small screens they are in the user menu. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Coins, Wallet } from "lucide-react";

/** Call this after something changed the balance or the tokens */
export const walletChanged = () => window.dispatchEvent(new Event("ac:wallet"));

type Left = { balance: number; input: number; output: number };
const n = (x: number) => x.toLocaleString("en-IN");

export function useWallet(userId: string): Left | null {
  const [left, setLeft] = useState<Left | null>(null);
  const pathname = usePathname();
  useEffect(() => {
    if (!userId) return;
    let stop = false;
    const load = () =>
      fetch("/api/ai-tokens", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => !stop && d.success && setLeft({ balance: d.balance, input: d.wallet.input, output: d.wallet.output }))
        .catch(() => {});
    load();
    window.addEventListener("ac:wallet", load);
    window.addEventListener("focus", load);
    return () => {
      stop = true;
      window.removeEventListener("ac:wallet", load);
      window.removeEventListener("focus", load);
    };
  }, [userId, pathname]);
  return left;
}

export default function NavWallet({ left, inMenu }: { left: Left | null; inMenu?: boolean }) {
  if (!left) return null;
  const items = [
    { icon: Wallet, label: "Balance left", value: `₹${left.balance.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, title: "Balance left", empty: left.balance <= 0 },
    { icon: Coins, label: "AI tokens left", value: n(left.input + left.output), title: `AI tokens left: ${n(left.input)} input and ${n(left.output)} output`, empty: left.input <= 0 || left.output <= 0 },
  ];
  if (inMenu)
    return (
      <div className="mb-1 grid grid-cols-2 gap-1 border-b border-slate-100 pb-1 lg:hidden">
        {items.map((i) => (
          <Link key={i.label} href="/settings#billing" title={i.title} className="rounded-xl px-3 py-2 hover:bg-slate-50">
            <span className="flex items-center gap-1.5 text-xs text-slate-500"><i.icon className="h-3.5 w-3.5" /> {i.label}</span>
            <span className={`mt-0.5 block text-sm font-bold tabular-nums ${i.empty ? "text-red-600" : "text-slate-900"}`}>{i.value}</span>
          </Link>
        ))}
      </div>
    );
  return (
    <div className="hidden h-9 shrink-0 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white lg:flex">
      {items.map((i) => (
        <Link key={i.label} href="/settings#billing" title={i.title} aria-label={`${i.title}: ${i.value}`} className="flex items-center gap-1.5 px-2.5 hover:bg-slate-50">
          <i.icon className={`h-4 w-4 ${i.empty ? "text-red-500" : "text-emerald-600"}`} />
          <span className="leading-none">
            <span className="block text-[10px] text-slate-500">{i.label}</span>
            <span className={`mt-0.5 block text-xs font-bold tabular-nums ${i.empty ? "text-red-600" : "text-slate-900"}`}>{i.value}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}
