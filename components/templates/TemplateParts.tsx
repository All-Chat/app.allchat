"use client";

/** The parts of Create Templates for the other kinds of templates (rules: lib/template-kinds.ts). */
import Link from "next/link";
import { ArrowUpRight, Plus, X } from "lucide-react";
import type { FlowScreen } from "@/lib/meta-flows";
import { boxesIn, CODE_LIFE, CODE_WAYS, GATEWAYS, ORDER_STATES, TEMPLATE_TYPES, type TemplateType } from "@/lib/template-kinds";

const box = "bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 shadow-sm";
const input = "w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 text-sm";
const title = "text-xs font-bold text-gray-800 mb-3";
const label = "mb-1.5 block text-xs font-semibold text-gray-700";

export function TypePicker({ category, value, onChange, disabled }: { category: string; value: TemplateType; onChange: (t: TemplateType) => void; disabled?: boolean }) {
  const row = "flex items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition";
  return (
    <fieldset className={box} disabled={disabled}>
      <legend className="sr-only">Type of template</legend>
      <p className={title} aria-hidden>Type of template</p>
      <div className="space-y-1.5">
        {(TEMPLATE_TYPES[category] || []).map((c) => {
          const words = <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-gray-900">{c.label}</span><span className="block text-xs text-gray-600">{c.what}</span></span>;
          return c.href ? (
            <Link key={c.id} href={c.href} className={`${row} border-transparent hover:bg-gray-50`}><ArrowUpRight size={16} className="mt-0.5 shrink-0 text-gray-500" aria-hidden />{words}</Link>
          ) : (
            <label key={c.id} className={`${row} cursor-pointer ${value === c.id ? "border-emerald-500 bg-emerald-50" : "border-transparent hover:bg-gray-50"}`}>
              <input type="radio" name="template-type" checked={value === c.id} onChange={() => onChange(c.id)} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600" />{words}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export type FlowRow = { id: string; name: string; status: string; screens: FlowScreen[] | null };
export function FlowPart({ flows, value, onChange }: { flows: FlowRow[] | null; value: string; onChange: (id: string) => void }) {
  const ready = (flows || []).filter((f) => f.status === "PUBLISHED"), chosen = ready.find((f) => f.id === value);
  return (
    <div className={box}>
      <label className={title} htmlFor="template-flow">Flow</label>
      <select id="template-flow" value={value} onChange={(e) => onChange(e.target.value)} className={`${input} mt-2`}>
        <option value="">{!flows ? "Loading your flows…" : ready.length ? "Choose a flow" : "You have no published flow yet"}</option>
        {ready.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
      {chosen?.screens && <p className="mt-2 text-xs text-gray-700">{chosen.screens.length} {chosen.screens.length === 1 ? "screen" : "screens"}: {chosen.screens.map((s) => s.title).join(", ")}</p>}
      <p className="mt-2 text-xs text-gray-600">It opens inside WhatsApp, and the answers are saved under Flows. Only published flows are shown here. <Link href="/dashboard/flows" className="font-semibold text-emerald-700 underline">Make or publish a flow</Link></p>
    </div>
  );
}

export type PaymentDraft = { item: string; gateway: string; configuration: string; amount: string; amountBox: number; seller: { name: string; address: string; city: string; postal: string } };
export const NO_PAYMENT: PaymentDraft = { item: "", gateway: "razorpay", configuration: "", amount: "", amountBox: 0, seller: { name: "", address: "", city: "", postal: "" } };
export function PaymentPart({ value: v, onChange, body }: { value: PaymentDraft; onChange: (p: PaymentDraft) => void; body: string }) {
  const seller = (k: keyof PaymentDraft["seller"], text: string) => (
    <div><label className={label} htmlFor={`seller-${k}`}>{text}</label><input id={`seller-${k}`} className={input} value={v.seller[k]} onChange={(e) => onChange({ ...v, seller: { ...v.seller, [k]: e.target.value } })} /></div>
  );
  return (
    <div className={`${box} space-y-4`}>
      <h3 className="text-xs font-bold text-gray-800">Payment</h3>
      <p className="text-xs text-gray-600">Works for Indian businesses, in rupees. First connect your payment company in WhatsApp Manager under Payment configurations, then write the same name here.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className={label} htmlFor="pay-gateway">Payment company</label><select id="pay-gateway" className={input} value={v.gateway} onChange={(e) => onChange({ ...v, gateway: e.target.value })}>{GATEWAYS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select></div>
        <div><label className={label} htmlFor="pay-config">Configuration name</label><input id="pay-config" className={input} maxLength={60} value={v.configuration} onChange={(e) => onChange({ ...v, configuration: e.target.value })} /></div>
        <div><label className={label} htmlFor="pay-item">What the customer pays for</label><input id="pay-item" className={input} maxLength={60} placeholder="Course fee" value={v.item} onChange={(e) => onChange({ ...v, item: e.target.value })} /></div>
        <div>
          <label className={label} htmlFor="pay-from">Amount</label>
          <select id="pay-from" className={input} value={v.amountBox} onChange={(e) => onChange({ ...v, amountBox: Number(e.target.value) })}>
            <option value={0}>Same for everyone</option>
            {Array.from({ length: boxesIn(body) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>From box {`{{${n}}}`} of the message</option>)}
          </select>
          {!v.amountBox && <input aria-label="Amount in rupees" inputMode="decimal" placeholder="₹ 500" className={`${input} mt-2`} value={v.amount} onChange={(e) => onChange({ ...v, amount: e.target.value })} />}
        </div>
      </div>
      <p className="text-xs text-gray-600">Seller, as Meta needs it for every payment in India</p>
      <div className="grid gap-4 sm:grid-cols-2">{seller("name", "Business name")}{seller("address", "Address")}{seller("city", "City")}{seller("postal", "PIN code")}</div>
    </div>
  );
}

export function OrderStatePart({ value, onChange }: { value: string; onChange: (s: string) => void }) {
  return (
    <div className={box}>
      <label className={title} htmlFor="order-state">News about the order</label>
      <select id="order-state" value={value} onChange={(e) => onChange(e.target.value)} className={`${input} mt-2`}>{ORDER_STATES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
      <p className="mt-2 text-xs text-gray-600">It belongs to the last payment message each person got from you. People without one don&apos;t get this message.</p>
    </div>
  );
}

export type CodeDraft = { secure: boolean; way: string; text: string; fill: string; apps: { package_name: string; signature_hash: string }[]; terms: boolean; life: number };
export const NEW_CODE: CodeDraft = { secure: true, way: "COPY_CODE", text: "", fill: "", apps: [{ package_name: "", signature_hash: "" }], terms: false, life: 0 };
export function CodePart({ value: v, onChange }: { value: CodeDraft; onChange: (c: CodeDraft) => void }) {
  const set = (x: Partial<CodeDraft>) => onChange({ ...v, ...x });
  const setApp = (i: number, x: Partial<CodeDraft["apps"][number]>) => set({ apps: v.apps.map((a, j) => (j === i ? { ...a, ...x } : a)) });
  return (
    <>
      <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900">
        Meta writes the text of login codes itself, so your own words are not possible here. For other wordings, like codes for a payment or a password, choose one from <Link href="/dashboard/template-library?category=AUTHENTICATION" className="font-bold underline">Template Library</Link>.
      </div>
      <fieldset className={box}>
        <legend className="sr-only">How the customer gets the code</legend>
        <p className={title} aria-hidden>How the customer gets the code</p>
        <div className="space-y-1.5">
          {CODE_WAYS.map((w) => (
            <label key={w.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 ${v.way === w.id ? "border-emerald-500 bg-emerald-50" : "border-transparent hover:bg-gray-50"}`}>
              <input type="radio" name="code-way" checked={v.way === w.id} onChange={() => set({ way: w.id })} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600" />
              <span><span className="block text-sm font-semibold text-gray-900">{w.label}</span><span className="block text-xs text-gray-600">{w.what}</span></span>
            </label>
          ))}
        </div>
        {v.way !== "COPY_CODE" && (
          <div className="mt-4 space-y-3 border-t border-gray-100 pt-4">
            <p className="text-xs text-gray-600">Your Android app. Your developer can give you both values.</p>
            {v.apps.map((a, i) => (
              <div key={i} className="flex items-start gap-2">
                <div className="grid flex-1 gap-2 sm:grid-cols-2">
                  <input aria-label="Package name" placeholder="com.example.app" className={input} value={a.package_name} onChange={(e) => setApp(i, { package_name: e.target.value })} />
                  <input aria-label="App signature hash" placeholder="Signature hash (11 letters)" maxLength={11} className={input} value={a.signature_hash} onChange={(e) => setApp(i, { signature_hash: e.target.value })} />
                </div>
                {v.apps.length > 1 && <button type="button" aria-label="Take out this app" onClick={() => set({ apps: v.apps.filter((_, j) => j !== i) })} className="p-2.5 text-gray-500 hover:text-red-600"><X size={16} /></button>}
              </div>
            ))}
            {v.apps.length < 5 && <button type="button" onClick={() => set({ apps: [...v.apps, { package_name: "", signature_hash: "" }] })} className="flex items-center gap-1 text-xs font-semibold text-emerald-700"><Plus size={14} /> Add another app</button>}
            {v.way === "ZERO_TAP" && (
              <label className="flex cursor-pointer items-start gap-2 text-xs text-gray-700">
                <input type="checkbox" checked={v.terms} onChange={(e) => set({ terms: e.target.checked })} className="mt-0.5 h-4 w-4 accent-emerald-600" />
                <span>I accept Meta&apos;s zero-tap terms: my customers expect the code to be filled in for them, and I follow the WhatsApp Business Terms of Service.</span>
              </label>
            )}
          </div>
        )}
      </fieldset>
      <div className={`${box} grid gap-4 sm:grid-cols-2`}>
        <label className="flex cursor-pointer items-start gap-2 text-sm text-gray-800 sm:col-span-2">
          <input type="checkbox" checked={v.secure} onChange={(e) => set({ secure: e.target.checked })} className="mt-0.5 h-4 w-4 accent-emerald-600" />
          <span>Add &quot;For your security, do not share this code.&quot;</span>
        </label>
        <div><label className={label} htmlFor="code-text">Text of the copy button (optional)</label><input id="code-text" className={input} maxLength={25} placeholder="Copy code" value={v.text} onChange={(e) => set({ text: e.target.value })} /></div>
        {v.way !== "COPY_CODE" && <div><label className={label} htmlFor="code-fill">Text of the autofill button (optional)</label><input id="code-fill" className={input} maxLength={25} placeholder="Autofill" value={v.fill} onChange={(e) => set({ fill: e.target.value })} /></div>}
        <div>
          <label className={label} htmlFor="code-life">Stop trying to deliver after</label>
          <select id="code-life" className={input} value={v.life} onChange={(e) => set({ life: Number(e.target.value) })}><option value={0}>WhatsApp&apos;s normal time</option>{CODE_LIFE.map((s) => <option key={s} value={s}>{s / 60} {s === 60 ? "minute" : "minutes"}</option>)}</select>
        </div>
      </div>
    </>
  );
}
