"use client";

/** AI tokens that are left (AI Agent page), and with `buy` also buying more from the balance (Settings → Billing). */
import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Coins, Loader2 } from "lucide-react";
import { toast } from "react-toastify";
import { walletChanged } from "@/components/NavWallet";
import { aboutReplies, MIN_TOKEN_RUPEES, readTokenRupees, tokensFor, VOICE_TIMES } from "@/lib/ai-token-price";

type Wallet = { input: number; output: number; usedInput: number; usedOutput: number };
const n = (x: number) => x.toLocaleString("en-IN");
const rate = tokensFor(MIN_TOKEN_RUPEES);

/** `refresh` changes after a test reply, which uses tokens too */
export default function AiTokens({ refresh = 0, buy: shop = false, onBought }: { refresh?: number; buy?: boolean; onBought?: () => void }) {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [canBuy, setCanBuy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [amount, setAmount] = useState(String(MIN_TOKEN_RUPEES));
  const [busy, setBusy] = useState(false);
  const [needBalance, setNeedBalance] = useState(false);

  useEffect(() => {
    let stop = false;
    fetch("/api/ai-tokens", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (stop) return;
        setFailed(!d.success);
        if (d.success) {
          setWallet(d.wallet);
          setCanBuy(d.canBuy);
        }
      })
      .catch(() => !stop && setFailed(true));
    return () => {
      stop = true;
    };
  }, [refresh]);

  const rupees = readTokenRupees(amount);
  const get = typeof rupees === "number" ? tokensFor(rupees) : null;
  const about = typeof rupees === "number" ? aboutReplies(rupees) : null;

  const buy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!get || busy || !confirm(`Use ₹${n(rupees as number)} of your balance for ${n(get.input + get.output)} AI tokens? They can't be changed back into balance.`)) return;
    setBusy(true);
    setNeedBalance(false);
    try {
      const d = await (await fetch("/api/ai-tokens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rupees }) })).json();
      if (d.success) {
        setWallet(d.wallet);
        onBought?.();
        walletChanged();
        toast.success(`${n(get.input + get.output)} AI tokens added`);
      } else {
        setNeedBalance(!!d.addBalance);
        toast.error(d.error);
      }
    } catch {
      toast.error("No answer from the server. Reload the page and check your tokens before you try again.");
    } finally {
      setBusy(false);
    }
  };

  const never = !!wallet && !wallet.usedInput && !wallet.input && !wallet.output;
  const empty = !!wallet && (wallet.input <= 0 || wallet.output <= 0);

  return (
    <section id="ai-tokens" className={`scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 ${shop ? "mt-4" : ""}`}>
      <div className="mb-4 flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><Coins size={18} /></div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-slate-900">AI tokens</h2>
          <p className="mt-0.5 text-xs text-slate-500">Every AI answer uses tokens. Longer business information and longer answers use more. Listening to a voice note counts {VOICE_TIMES} times.</p>
        </div>
        {!shop && canBuy && <Link href="/settings#billing" className="shrink-0 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700">Buy tokens</Link>}
      </div>

      {empty && (
        <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {never ? "You have no AI tokens yet, so the AI does not answer." : `The AI has stopped, because your ${wallet.input <= 0 ? "input" : "output"} tokens are finished.`} {canBuy ? "Buy tokens to start it." : "Ask the owner of the main account to buy tokens."}
        </p>
      )}
      {failed && !wallet && <p className="text-sm text-red-600">Your AI tokens could not be loaded. Please reload the page.</p>}

      <div className={`grid gap-4 ${shop && canBuy ? "xl:grid-cols-2" : ""}`}>
        <div className="grid gap-3 sm:grid-cols-2">
          {([["Input tokens left", "What the AI reads: the question and your information", wallet?.input, wallet?.usedInput], ["Output tokens left", "What the AI writes: its answers", wallet?.output, wallet?.usedOutput]] as const).map(([label, hint, left, used]) => (
            <div key={label} className="rounded-xl border border-slate-200 p-4">
              <p className="text-xs font-bold text-slate-600">{label}</p>
              <p className={`mt-1 text-2xl font-bold tabular-nums ${wallet && !left ? "text-red-600" : "text-slate-900"}`}>{wallet ? n(left || 0) : "–"}</p>
              <p className="mt-1 text-xs text-slate-500">{hint}</p>
              <p className="mt-2 text-xs text-slate-500">Used so far: <b className="tabular-nums text-slate-700">{wallet ? n(used || 0) : "–"}</b></p>
            </div>
          ))}
        </div>

        {shop && canBuy && (
          <form onSubmit={buy} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <label htmlFor="token-amount" className="text-xs font-bold text-slate-600">Amount from your balance</label>
            <div className="mt-1.5 flex gap-2">
              <div className="relative flex-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">₹</span>
                <input id="token-amount" type="number" inputMode="numeric" min={MIN_TOKEN_RUPEES} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} aria-describedby="token-get" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-7 pr-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500" />
              </div>
              <button type="submit" disabled={!get || busy} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
                {busy && <Loader2 size={16} className="animate-spin" />} Buy tokens
              </button>
            </div>
            <p id="token-get" aria-live="polite" className={`mt-2 text-sm ${get ? "text-slate-700" : "text-red-600"}`}>
              {get ? <>You get <b className="tabular-nums">{n(get.input + get.output)}</b> tokens: {n(get.input)} input and {n(get.output)} output.</> : String(rupees)}
            </p>
            {about && (
              <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-600">
                <p className="font-bold text-slate-700">Enough for about</p>
                <dl className="mt-1.5 space-y-1">
                  {([["Text replies, short business details", about.short], ["Text replies, big PDF or website", about.long], ["Replies to 30-second voice notes, big PDF or website", about.voice]] as const).map(([label, count]) => (
                    <div key={label} className="flex justify-between gap-3"><dt>{label}</dt><dd className="font-bold tabular-nums text-slate-900">{n(count)}</dd></div>
                  ))}
                </dl>
                <p className="mt-1.5 text-slate-500">One of these, not all together. Long answers and Hindi use more tokens. When the AI doesn&apos;t find an answer in a big PDF or website, it reads more of it and uses about 3 to 4 times more.</p>
              </div>
            )}
            <p className="mt-2 text-xs text-slate-500">₹{n(MIN_TOKEN_RUPEES)} = {n(rate.input + rate.output)} tokens: {n(rate.input)} input and {n(rate.output)} output. The AI stops when either one is finished.</p>
            {needBalance && <p role="alert" className="mt-2 text-sm text-red-600">Your balance is not enough. Add balance first.</p>}
          </form>
        )}
      </div>
    </section>
  );
}
