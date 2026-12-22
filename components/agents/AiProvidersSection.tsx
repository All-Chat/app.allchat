/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

// "Use your own AI model" on the AI Agents page: connect OpenAI, Anthropic Claude or Google Gemini
// with your own API key, choose a model, write your instructions (prompt), test, and turn it on.

import React, { useEffect, useState } from "react";
import {
  KeyRound, Loader2, X, Eye, EyeOff, CheckCircle2, Power, Trash2, Send, Settings2, ExternalLink, Cpu,
} from "lucide-react";
import { toast } from "react-toastify";

type ProviderId = "openai" | "claude" | "gemini";

interface SavedProvider {
  provider: ProviderId;
  keyHint: string;
  model: string;
  systemPrompt: string;
  temperature: number;
  maxTokens: number;
  enabled: boolean;
  lastTestedAt: string | null;
}

const PROVIDERS: {
  id: ProviderId;
  name: string;
  mark: string;
  color: string;
  description: string;
  keyLabel: string;
  keyPlaceholder: string;
  keyUrl: string;
  models: string[];
  defaultModel: string;
}[] = [
  {
    id: "openai",
    name: "OpenAI (your own key)",
    mark: "OA",
    color: "#10A37F",
    description: "Use your own OpenAI key and model for AI replies.",
    keyLabel: "OpenAI API key",
    keyPlaceholder: "sk-...",
    keyUrl: "https://platform.openai.com/api-keys",
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1", "gpt-5-mini", "gpt-5"],
    defaultModel: "gpt-4o-mini",
  },
  {
    id: "claude",
    name: "Anthropic Claude",
    mark: "Cl",
    color: "#D97757",
    description: "Use Claude models to power your WhatsApp AI agent.",
    keyLabel: "Anthropic API key",
    keyPlaceholder: "sk-ant-...",
    keyUrl: "https://console.anthropic.com/settings/keys",
    models: ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"],
    defaultModel: "claude-haiku-5-5",
  },
  {
    id: "gemini",
    name: "Google Gemini",
    mark: "Ge",
    color: "#8E75F0",
    description: "Gemini-powered replies and conversation summaries.",
    keyLabel: "Gemini API key",
    keyPlaceholder: "AIza...",
    keyUrl: "https://aistudio.google.com/app/apikey",
    models: ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro"],
    defaultModel: "gemini-2.5-flash",
  },
];

const DEFAULT_PROMPT =
  "You are a friendly and helpful WhatsApp assistant for our business. Greet customers politely, answer their questions using our business information, keep replies short, and guide them to contact us or place an order when it helps.";

const inputCls =
  "w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition-all";

interface FormState {
  apiKey: string;
  model: string;
  systemPrompt: string;
  temperature: number;
  maxTokens: number;
}

export default function AiProvidersSection() {
  const [saved, setSaved] = useState<Record<string, SavedProvider>>({});
  const [blocked, setBlocked] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  // Modal
  const [openId, setOpenId] = useState<ProviderId | null>(null);
  const [form, setForm] = useState<FormState>({ apiKey: "", model: "", systemPrompt: "", temperature: 0.4, maxTokens: 400 });
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testMsg, setTestMsg] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testedOk, setTestedOk] = useState(false);

  const load = async () => {
    try {
      const res = await fetch("/api/ai-providers", { cache: "no-store" });
      const data = await res.json();
      if (data.success) {
        const map: Record<string, SavedProvider> = {};
        for (const p of data.providers || []) map[p.provider] = p;
        setSaved(map);
        setBlocked(Array.isArray(data.blocked) ? data.blocked : []);
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const active = Object.values(saved).find((p) => p.enabled);
  const meta = PROVIDERS.find((p) => p.id === openId);
  const current = openId ? saved[openId] : undefined;

  const openModal = (id: ProviderId) => {
    const s = saved[id];
    const m = PROVIDERS.find((p) => p.id === id)!;
    setForm({
      apiKey: "",
      model: s?.model || m.defaultModel,
      systemPrompt: s?.systemPrompt ?? DEFAULT_PROMPT,
      temperature: s?.temperature ?? 0.4,
      maxTokens: s?.maxTokens ?? 400,
    });
    setShowKey(false);
    setTestMsg("");
    setTestResult(null);
    setTestedOk(false);
    setOpenId(id);
  };

  const closeModal = () => {
    if (saving) return;
    setOpenId(null);
  };

  const runTest = async () => {
    if (!openId) return;
    if (!form.apiKey.trim() && !current) {
      toast.error("Enter your API key first.");
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/ai-providers/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: openId, ...form, message: testMsg }),
      });
      const data = await res.json();
      if (data.success) {
        setTestResult({ ok: true, text: data.reply });
        setTestedOk(true);
      } else {
        setTestResult({ ok: false, text: data.error || "Test failed" });
        setTestedOk(false);
      }
    } catch {
      setTestResult({ ok: false, text: "Test failed. Please try again." });
    } finally {
      setTesting(false);
    }
  };

  const save = async (enable?: boolean) => {
    if (!openId) return;
    if (!form.apiKey.trim() && !current) {
      toast.error("Please enter your API key.");
      return;
    }
    if (!form.model.trim()) {
      toast.error("Please choose a model.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/ai-providers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: openId,
          ...form,
          ...(testedOk ? { tested: true } : {}),
          ...(enable !== undefined ? { enabled: enable } : {}),
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(enable ? `${meta?.name} connected and turned on` : `${meta?.name} saved`);
        await load();
        setOpenId(null);
      } else {
        toast.error(data.error || "Could not save");
      }
    } catch {
      toast.error("Could not save");
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (id: ProviderId, enabled: boolean) => {
    setBusy(id);
    try {
      const res = await fetch("/api/ai-providers", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: id, enabled }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(enabled ? "Now replying with your own AI model" : "Turned off. The built-in AI will reply.");
        await load();
      } else toast.error(data.error || "Failed");
    } catch {
      toast.error("Failed");
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async (id: ProviderId) => {
    if (!confirm("Disconnect this provider? Your saved API key will be deleted.")) return;
    setBusy(id);
    try {
      const res = await fetch(`/api/ai-providers?provider=${id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        toast.success("Disconnected");
        setOpenId(null);
        await load();
      } else toast.error(data.error || "Failed");
    } catch {
      toast.error("Failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section id="ai-providers" className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm scroll-mt-6">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Cpu size={18} />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Use your own AI model</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Connect OpenAI, Claude or Gemini with your own API key. Your active agent&apos;s business details are used to answer. Usage is billed by the provider to your key.
            </p>
          </div>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
          {loading ? "Checking…" : active ? `Replying with ${PROVIDERS.find((p) => p.id === active.provider)?.name.split(" (")[0]}` : "Using built-in AI"}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {PROVIDERS.map((p) => {
          const s = saved[p.id];
          return (
            <div key={p.id} className={`rounded-xl border p-4 flex flex-col ${s?.enabled ? "border-emerald-300 bg-emerald-50/40" : "border-slate-200"}`}>
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white text-sm font-bold shrink-0" style={{ background: p.color }}>
                  {p.mark}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-slate-900">{p.name}</h3>
                    {s?.enabled ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500 text-white">Active</span>
                    ) : s ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">Connected</span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{p.description}</p>
                </div>
              </div>

              {s && (
                <div className="mt-3 text-[11px] text-slate-500 space-y-0.5">
                  <p><span className="font-semibold text-slate-600">Model:</span> {s.model}</p>
                  <p><span className="font-semibold text-slate-600">Key:</span> {s.keyHint}</p>
                </div>
              )}

              <div className="mt-auto pt-3 flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white border border-slate-200 text-slate-600">AI Agent</span>
                <div className="ml-auto flex items-center gap-1.5">
                  {blocked.includes(p.id) ? (
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-400" title="Ask your admin to turn this on">
                      Not available on your plan
                    </span>
                  ) : s ? (
                    <>
                      <button
                        onClick={() => toggle(p.id, !s.enabled)}
                        disabled={busy === p.id}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 disabled:opacity-50 ${s.enabled ? "bg-white border border-slate-200 text-slate-600 hover:text-red-600" : "bg-emerald-500 text-white hover:bg-emerald-600"}`}
                      >
                        {busy === p.id ? <Loader2 size={12} className="animate-spin" /> : <Power size={12} />}
                        {s.enabled ? "Turn off" : "Use this"}
                      </button>
                      <button onClick={() => openModal(p.id)} className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg" title="Settings">
                        <Settings2 size={15} />
                      </button>
                    </>
                  ) : (
                    <button onClick={() => openModal(p.id)} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-900 text-white hover:bg-slate-700 flex items-center gap-1">
                      <KeyRound size={12} /> Connect
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Connect / settings modal */}
      {openId && meta && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4" onClick={closeModal}>
          <div className="bg-white w-full max-w-xl rounded-2xl shadow-xl max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 p-5 border-b border-slate-100">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center text-white text-sm font-bold" style={{ background: meta.color }}>
                {meta.mark}
              </div>
              <div className="flex-1">
                <h3 className="text-base font-bold text-slate-900">{current ? `${meta.name} settings` : `Connect ${meta.name}`}</h3>
                <p className="text-xs text-slate-500">Enter your credentials, choose a model and write how the AI should reply.</p>
              </div>
              <button onClick={closeModal} className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"><X size={18} /></button>
            </div>

            <div className="p-5 space-y-4">
              {/* API key */}
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">{meta.keyLabel}</label>
                <div className="relative">
                  <input
                    type={showKey ? "text" : "password"}
                    autoComplete="off"
                    value={form.apiKey}
                    onChange={(e) => { setForm({ ...form, apiKey: e.target.value }); setTestedOk(false); }}
                    placeholder={current ? `Saved (${current.keyHint}). Leave empty to keep it.` : meta.keyPlaceholder}
                    className={`${inputCls} pr-10 font-mono`}
                  />
                  <button type="button" onClick={() => setShowKey(!showKey)} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600">
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5 flex items-center gap-1">
                  Stored encrypted. Never shown again.
                  <a href={meta.keyUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-semibold hover:underline inline-flex items-center gap-0.5 ml-1">
                    Get a key <ExternalLink size={10} />
                  </a>
                </p>
              </div>

              {/* Model */}
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">Model</label>
                <input
                  list={`models-${meta.id}`}
                  value={form.model}
                  onChange={(e) => { setForm({ ...form, model: e.target.value }); setTestedOk(false); }}
                  placeholder={meta.defaultModel}
                  className={`${inputCls} font-mono`}
                />
                <datalist id={`models-${meta.id}`}>
                  {meta.models.map((m) => <option key={m} value={m} />)}
                </datalist>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {meta.models.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => { setForm({ ...form, model: m }); setTestedOk(false); }}
                      className={`px-2 py-1 rounded-md text-[11px] font-mono border ${form.model === m ? "bg-emerald-50 border-emerald-300 text-emerald-700" : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"}`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400 mt-1.5">Pick one or type any model name your key can use.</p>
              </div>

              {/* Prompt */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-600">Instructions (prompt)</label>
                  <button type="button" onClick={() => setForm({ ...form, systemPrompt: DEFAULT_PROMPT })} className="text-[11px] font-semibold text-emerald-600 hover:underline">
                    Use example
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={form.systemPrompt}
                  onChange={(e) => setForm({ ...form, systemPrompt: e.target.value })}
                  placeholder="Tell the AI who it is and how to reply…"
                  className={`${inputCls} resize-y`}
                />
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Your active agent&apos;s business profile, knowledge base, tone, language and fallback message are added automatically.
                </p>
              </div>

              {/* Advanced */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">Creativity: {form.temperature.toFixed(1)}</label>
                  <input
                    type="range" min={0} max={1} step={0.1}
                    value={form.temperature}
                    onChange={(e) => setForm({ ...form, temperature: Number(e.target.value) })}
                    className="w-full accent-emerald-500"
                  />
                  <p className="text-[11px] text-slate-400">Low = exact, high = creative.</p>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">Max reply length (tokens)</label>
                  <input
                    type="number" min={50} max={4000} step={50}
                    value={form.maxTokens}
                    onChange={(e) => setForm({ ...form, maxTokens: Number(e.target.value) || 400 })}
                    className={inputCls}
                  />
                </div>
              </div>

              {/* Test */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <label className="block text-xs font-bold text-slate-600 mb-1.5">Test the connection</label>
                <div className="flex gap-2">
                  <input
                    value={testMsg}
                    onChange={(e) => setTestMsg(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") runTest(); }}
                    placeholder="Hi, what do you do?"
                    className={`${inputCls} bg-white`}
                  />
                  <button onClick={runTest} disabled={testing} className="px-3 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center gap-1 disabled:opacity-50 shrink-0">
                    {testing ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} Test
                  </button>
                </div>
                {testResult && (
                  <div className={`mt-2 text-xs rounded-lg p-2.5 whitespace-pre-wrap ${testResult.ok ? "bg-white border border-emerald-200 text-slate-700" : "bg-red-50 border border-red-200 text-red-700"}`}>
                    {testResult.ok && <p className="flex items-center gap-1 font-bold text-emerald-700 mb-1"><CheckCircle2 size={12} /> Connected. Sample reply:</p>}
                    {testResult.text}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 p-5 border-t border-slate-100">
              {current && (
                <button onClick={() => disconnect(meta.id)} disabled={busy === meta.id} className="px-3 py-2 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 flex items-center gap-1">
                  <Trash2 size={13} /> Disconnect
                </button>
              )}
              <div className="ml-auto flex gap-2">
                <button onClick={() => save()} disabled={saving} className="px-4 py-2 rounded-xl text-xs font-bold border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  Save
                </button>
                <button onClick={() => save(true)} disabled={saving} className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-500 text-white hover:bg-emerald-600 disabled:opacity-50 flex items-center gap-1">
                  {saving ? <Loader2 size={13} className="animate-spin" /> : <Power size={13} />}
                  {current?.enabled ? "Save" : "Save & use this"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
