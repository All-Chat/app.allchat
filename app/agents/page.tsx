/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useEffect, useState, useMemo, useRef } from "react";
import Sidebar from "@/components/Sidebar";
import PageHeader from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";
import {
  Bot, Trash2, Pencil, Save, X, Globe, Mail, Clock, Loader2, FileText, Power,
  Gauge, AlertTriangle, Infinity as InfinityIcon, Building2, Phone, MapPin, Link2,
  MessageSquareText, Send, Sparkles, CheckCircle2, Circle, BookOpen, ShieldCheck,
  Workflow, Zap, RotateCcw, Info,
} from "lucide-react";
import { toast } from "react-toastify";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import AgentSources from "@/components/agents/AgentSources";
import AiTokens from "@/components/agents/AiTokens";
import { walletChanged } from "@/components/NavWallet";
import { VOICE_TIMES } from "@/lib/ai-token-price";

/* =========================================================
   CONSTANTS
========================================================= */

interface LimitInfo {
  limit: { max: number; period: string };
  usage: { count: number; resetAt: string | null };
  remaining: number;
  allowed: boolean;
}

type Tone = "professional" | "friendly" | "formal";

interface AgentForm {
  name: string;
  language: "english" | "hindi";
  tone: Tone;
  businessName: string;
  supportEmail: string;
  phone: string;
  website: string;
  address: string;
  businessHours: string;
  channels: { whatsapp: boolean; facebook: boolean; instagram: boolean };
  voiceNotes: boolean;
  details: string;
  greeting: string;
  instructions: string;
  fallbackMessage: string;
}

const DEFAULT_FALLBACKS = {
  english:
    "Thank you for your message. I don't have the details to answer that right now. Please email us at [email] and our team will get back to you shortly.",
  hindi:
    "आपके संदेश के लिए धन्यवाद। इस सवाल की जानकारी अभी मेरे पास नहीं है। कृपया [email] पर ईमेल करें, हमारी टीम जल्द ही आपसे संपर्क करेगी।",
};

// Fallbacks used by earlier versions of this page, so switching language still swaps them.
const OLD_FALLBACK_STARTS = ["Hmm, I'm not entirely sure I caught that.", "माफ़ कीजिए, मुझे इस बारे में जानकारी नहीं है।"];

const KNOWLEDGE_TEMPLATE = {
  english: `About us:
[What your business does, who you serve, and since when.]

Products and services:
[Your main products or services, with a short description of each.]

Prices:
[Prices or price ranges. Write "on request" if prices vary.]

Payments, delivery and returns:
[Payment methods, delivery areas and timelines, return or refund policy.]

Q: [A question customers often ask]
A: [Your exact answer]

Q: [Another common question]
A: [Your exact answer]`,
  hindi: `हमारे बारे में:
[आपका व्यवसाय क्या करता है, किसके लिए, और कब से।]

उत्पाद और सेवाएँ:
[आपके मुख्य उत्पाद या सेवाएँ, हर एक का छोटा विवरण।]

कीमतें:
[कीमतें या कीमत की रेंज।]

भुगतान, डिलीवरी और रिटर्न:
[भुगतान के तरीके, डिलीवरी क्षेत्र और समय, रिटर्न नीति।]

Q: [ग्राहक अक्सर पूछा जाने वाला सवाल]
A: [आपका सटीक जवाब]`,
};

const TONES: { value: Tone; label: string; hint: string }[] = [
  { value: "professional", label: "Professional", hint: "Polite, clear and confident. No emojis." },
  { value: "friendly", label: "Friendly", hint: "Warm and approachable. Light use of emojis." },
  { value: "formal", label: "Formal", hint: "Courteous business language. No emojis." },
];

const SOURCE_LABELS: Record<string, string> = {
  ai: "AI reply",
  fallback: "Fallback message",
};

const EMPTY_FORM: AgentForm = {
  name: "",
  language: "english",
  tone: "professional",
  businessName: "",
  supportEmail: "",
  phone: "",
  website: "",
  address: "",
  businessHours: "",
  details: "",
  greeting: "",
  instructions: "",
  fallbackMessage: DEFAULT_FALLBACKS.english,
  channels: { whatsapp: true, facebook: false, instagram: false },
  voiceNotes: false,
};

const inputCls =
  "w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition-all disabled:bg-slate-100 disabled:text-slate-400";

/* =========================================================
   SMALL UI PIECES
========================================================= */

function Section({ icon: Icon, title, description, children, right }: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  title: string;
  description?: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <section className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Icon size={18} />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">{title}</h2>
            {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
          </div>
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

function Field({ label, hint, optional, children }: { label: string; hint?: React.ReactNode; optional?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-bold text-slate-600 mb-1.5">
        {label} {optional && <span className="font-medium text-slate-400">(optional)</span>}
      </label>
      {children}
      {hint && <p className="text-[11px] text-slate-400 mt-1.5">{hint}</p>}
    </div>
  );
}

/* =========================================================
   MAIN COMPONENT
========================================================= */

export default function AgentsPage() {
  const router = useRouter();
  const { status } = useSession();

  const [agents, setAgents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [agentLimit, setAgentLimit] = useState<LimitInfo | null>(null);
  const [form, setForm] = useState<AgentForm>(EMPTY_FORM);

  // Test chat
  const [testInput, setTestInput] = useState("");
  const [testing, setTesting] = useState(false);
  const [testsDone, setTestsDone] = useState(0);
  const [testMessages, setTestMessages] = useState<{ from: "customer" | "agent"; text: string; source?: string }[]>([]);
  const testEndRef = useRef<HTMLDivElement>(null);

  const set = <K extends keyof AgentForm>(key: K, value: AgentForm[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  /* -------------------- FETCH -------------------- */

  const fetchAgents = async () => {
    setLoading(true);
    try {
      const [agentsRes, limitsRes] = await Promise.all([
        fetch("/api/agents", { cache: "no-store" }),
        fetch("/api/user/limits?resource=aiAgents"),
      ]);

      if (agentsRes.status === 401) {
        router.push("/");
        return;
      }

      const agentsData = await agentsRes.json();
      setAgents(agentsData.success && Array.isArray(agentsData.agents) ? agentsData.agents : []);

      if (limitsRes.ok) {
        const limitsData = await limitsRes.json();
        if (limitsData.success) {
          setAgentLimit({
            limit: { max: limitsData.limit, period: limitsData.period },
            usage: { count: limitsData.currentUsage || 0, resetAt: null },
            remaining: limitsData.remaining,
            allowed: limitsData.allowed,
          });
        }
      }
    } catch (err) {
      console.error("Failed to load agents", err);
      setAgents([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (status === "authenticated") fetchAgents();
    if (status === "unauthenticated") router.push("/");
  }, [status, router]);

  useEffect(() => {
    testEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [testMessages, testing]);

  /* -------------------- DERIVED -------------------- */

  const isLimitActive = useMemo(() => !!agentLimit && agentLimit.limit.period !== "unlimited" && agentLimit.limit.max !== -1, [agentLimit]);
  const usagePercent = useMemo(() => (isLimitActive && agentLimit ? Math.min(100, Math.round(((agentLimit.usage.count || 0) / agentLimit.limit.max) * 100)) : 0), [isLimitActive, agentLimit]);
  const isAtLimit = useMemo(() => (isLimitActive && agentLimit ? !agentLimit.allowed : false), [isLimitActive, agentLimit]);
  const locked = isAtLimit && !editingId;

  const hasQA = /(^|\n)\s*(Q|Question)\s*[:.)-]/i.test(form.details);
  const checklist = [
    { done: !!form.name.trim(), label: "Agent name" },
    { done: !!form.businessName.trim(), label: "Business name" },
    { done: !!(form.phone.trim() || form.supportEmail.trim()), label: "Contact details" },
    { done: !!form.businessHours.trim(), label: "Business hours" },
    { done: form.details.trim().length >= 300, label: "Knowledge base (300+ characters)" },
    { done: hasQA, label: "At least one Q&A pair" },
  ];
  const readiness = Math.round((checklist.filter((c) => c.done).length / checklist.length) * 100);

  /* -------------------- HANDLERS -------------------- */

  const isDefaultFallback = (text: string) =>
    !text.trim() ||
    Object.values(DEFAULT_FALLBACKS).includes(text) ||
    OLD_FALLBACK_STARTS.some((s) => text.startsWith(s));

  const handleLanguageChange = (lang: "english" | "hindi") => {
    setForm((prev) => ({
      ...prev,
      language: lang,
      fallbackMessage: isDefaultFallback(prev.fallbackMessage) ? DEFAULT_FALLBACKS[lang] : prev.fallbackMessage,
    }));
  };

  const insertTemplate = () => {
    if (form.details.trim() && !confirm("Add the example structure below your current text?")) return;
    set("details", form.details.trim() ? `${form.details.trim()}\n\n${KNOWLEDGE_TEMPLATE[form.language]}` : KNOWLEDGE_TEMPLATE[form.language]);
  };

  const payload = () => ({
    ...form,
    fallbackMessage: form.fallbackMessage.replace(/\[email\]/g, form.supportEmail.trim()),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (/\[[^\]]{3,}\]/.test(form.details) && /\[(What|Your|Prices|A question|Another|Payment)/.test(form.details)) {
      toast.error("Replace the [example] lines in the knowledge base with your real information.");
      return;
    }
    if (!Object.values(form.channels).some(Boolean)) {
      toast.error("Choose at least one place where the agent answers.");
      return;
    }
    setSaving(true);
    try {
      const url = editingId ? `/api/agents/${editingId}` : "/api/agents";
      const res = await fetch(url, {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const data = await res.json();

      if (res.status === 429 && data.limitExceeded) {
        toast.error(data.error);
        setAgentLimit((prev) => (prev ? { ...prev, allowed: false, remaining: 0 } : prev));
        return;
      }

      if (data.success) {
        toast.success(editingId ? "Agent updated" : "Agent created. Activate it to start replying.");
        handleReset();
        fetchAgents();
      } else {
        toast.error(data.error || "Failed to save agent");
      }
    } catch (err) {
      console.error("Failed to save agent", err);
      toast.error("Failed to save agent");
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (agent: any) => {
    setEditingId(agent._id);
    setForm({
      ...EMPTY_FORM,
      name: agent.name || "",
      language: agent.language === "hindi" ? "hindi" : "english",
      tone: (["professional", "friendly", "formal"].includes(agent.tone) ? agent.tone : "professional") as Tone,
      businessName: agent.businessName || "",
      supportEmail: agent.supportEmail || "",
      phone: agent.phone || "",
      website: agent.website || "",
      address: agent.address || "",
      businessHours: agent.businessHours || "",
      details: agent.details || "",
      greeting: agent.greeting || "",
      instructions: agent.instructions || "",
      fallbackMessage: agent.fallbackMessage || "",
      channels: { whatsapp: agent.channels?.whatsapp !== false, facebook: agent.channels?.facebook === true, instagram: agent.channels?.instagram === true },
      voiceNotes: agent.voiceNotes === true,
    });
    setTestMessages([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this AI Agent? This can't be undone.")) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/agents/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        toast.success("Agent deleted");
        setAgents((prev) => prev.filter((a) => a._id !== id));
        if (editingId === id) handleReset();
      } else {
        toast.error(data.error || "Failed to delete");
      }
    } catch (err) {
      console.error(err);
      toast.error("Failed to delete");
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleActive = async (id: string, currentStatus: boolean) => {
    const action = currentStatus ? "Deactivate" : "Activate";
    const note = currentStatus
      ? "It will stop replying to customers."
      : "It will reply to messages that no workflow handles, in the places you chose. Any other active agent will be turned off.";
    if (!confirm(`${action} this agent? ${note}`)) return;

    setActivatingId(id);
    try {
      const res = await fetch(`/api/agents/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !currentStatus }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`Agent ${action.toLowerCase()}d`);
        fetchAgents();
      } else {
        toast.error(data.error || `Failed to ${action.toLowerCase()}`);
      }
    } catch {
      toast.error(`Failed to ${action.toLowerCase()}`);
    } finally {
      setActivatingId(null);
    }
  };

  const handleReset = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setTestMessages([]);
  };

  const sendTest = async (text?: string) => {
    const message = (text ?? testInput).trim();
    if (!message || testing) return;
    setTestInput("");
    setTestMessages((prev) => [...prev, { from: "customer", text: message }]);
    setTesting(true);
    try {
      const res = await fetch("/api/agents/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, agent: payload(), agentId: editingId }),
      });
      const data = await res.json();
      if (data.success) {
        setTestMessages((prev) => [...prev, { from: "agent", text: data.reply || "(empty reply)", source: data.source }]);
      } else {
        toast.error(data.error || "Test failed");
      }
    } catch {
      toast.error("Test failed. Please try again.");
    } finally {
      setTesting(false);
      setTestsDone((x) => x + 1);
      walletChanged();
    }
  };

  /* -------------------- RENDER -------------------- */

  if (status === "loading") return <PageLoader />;

  const activeAgent = agents.find((a) => a.active);
  const suggestions = form.language === "hindi"
    ? ["नमस्ते", "आपका समय क्या है?", "संपर्क कैसे करें?"]
    : ["Hi", "What are your timings?", "How can I contact you?", "What services do you offer?"];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-emerald-50/30 text-gray-900">
      <Sidebar />

      <div className="md:ml-64 p-4 sm:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6">
          <PageHeader
            icon={Bot}
            title="AI Agents"
            description="A virtual assistant that answers your customers on WhatsApp, Instagram and Facebook, around the clock, using your business information."
            actions={
              <>
                {agentLimit && (
                  <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold shrink-0 ${isAtLimit ? "bg-red-50 border-red-200 text-red-700" : usagePercent >= 80 ? "bg-amber-50 border-amber-200 text-amber-700" : isLimitActive ? "bg-white border-slate-200 text-slate-600" : "bg-emerald-50 border-emerald-200 text-emerald-600"}`}>
                    {isLimitActive ? (
                      <>
                        <Gauge size={14} />
                        <span>{agentLimit.usage.count}/{agentLimit.limit.max}</span>
                        {agentLimit.limit.period !== "total" && <span className="opacity-60">/{agentLimit.limit.period}</span>}
                      </>
                    ) : (
                      <>
                        <InfinityIcon size={14} />
                        <span>Unlimited</span>
                      </>
                    )}
                  </div>
                )}
              </>
            }
          />

          {/* Status + how it works */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className={`rounded-2xl border p-5 flex items-start gap-3 ${activeAgent ? "bg-emerald-50 border-emerald-200" : "bg-white border-slate-200"}`}>
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${activeAgent ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-400"}`}>
                <Zap size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Live now</p>
                {loading ? (
                  <p className="text-sm text-slate-400 mt-1">Checking…</p>
                ) : activeAgent ? (
                  <>
                    <p className="text-base font-bold text-emerald-800 mt-0.5 truncate">{activeAgent.name}</p>
                    <p className="text-xs text-emerald-700/80 mt-0.5">Replying to customers now.</p>
                  </>
                ) : (
                  <>
                    <p className="text-base font-bold text-slate-800 mt-0.5">No agent active</p>
                    <p className="text-xs text-slate-500 mt-0.5">Create an agent, test it, then press Activate.</p>
                  </>
                )}
              </div>
            </div>

            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-3 flex items-center gap-1.5"><Info size={13} /> How it works</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  { icon: Building2, title: "1. Add your information", text: "Business profile for contact and hours, and a knowledge base for everything else." },
                  { icon: MessageSquareText, title: "2. Test the replies", text: "Ask questions the way customers do and check the answers before going live." },
                  { icon: Workflow, title: "3. Activate", text: "The agent answers messages that no workflow handles. One agent is active at a time." },
                ].map((s) => (
                  <div key={s.title} className="flex gap-3">
                    <s.icon size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-bold text-slate-800">{s.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{s.text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <AiTokens refresh={testsDone} />

          {/* Limit bar */}
          {isLimitActive && (
            <div className={`rounded-xl p-3 flex items-center gap-3 text-sm border ${isAtLimit ? "bg-red-50 border-red-200 text-red-700" : usagePercent >= 80 ? "bg-amber-50 border-amber-200 text-amber-700" : "bg-blue-50 border-blue-200 text-blue-600"}`}>
              {isAtLimit ? <AlertTriangle size={16} className="shrink-0" /> : <Gauge size={16} className="shrink-0" />}
              <div className="flex-1">
                <span className="font-bold">{isAtLimit ? "AI Agent limit reached" : usagePercent >= 80 ? "Approaching AI Agent limit" : "AI Agent usage"}</span>
                <span className="ml-2 opacity-80">
                  {agentLimit!.usage.count} of {agentLimit!.limit.max} agents used{agentLimit!.limit.period !== "total" && ` per ${agentLimit!.limit.period}`}
                  {isAtLimit && ". Delete an agent or contact your admin to add more."}
                </span>
              </div>
              <div className="w-24 h-2 bg-white/60 rounded-full overflow-hidden shrink-0">
                <div className={`h-full rounded-full transition-all ${isAtLimit ? "bg-red-500" : usagePercent >= 80 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${usagePercent}%` }} />
              </div>
              <span className="text-xs font-bold shrink-0">{usagePercent}%</span>
            </div>
          )}

          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_380px] gap-4 sm:gap-6 items-start">
            {/* ======================= FORM ======================= */}
            <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-lg sm:text-xl font-bold flex items-center gap-2">
                  {editingId ? <Pencil size={18} className="text-amber-500" /> : <Sparkles size={18} className="text-emerald-600" />}
                  {editingId ? `Editing "${form.name || "agent"}"` : "Create a new agent"}
                </h2>
                {editingId && (
                  <button type="button" onClick={handleReset} className="text-xs font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1">
                    <X size={12} /> Cancel edit
                  </button>
                )}
              </div>

              <fieldset disabled={locked} className="space-y-4 sm:space-y-5 disabled:opacity-60">
                {/* Identity */}
                <Section icon={Bot} title="Agent identity" description="How the agent introduces itself and how it writes.">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field label="Agent name" hint="Shown when a customer asks who they are talking to.">
                      <input type="text" required value={form.name} onChange={(e) => set("name", e.target.value)} className={inputCls} placeholder="e.g. Riya from Sharma Dental" maxLength={80} />
                    </Field>
                    <Field label="Reply language">
                      <select value={form.language} onChange={(e) => handleLanguageChange(e.target.value as "english" | "hindi")} className={`${inputCls} font-semibold cursor-pointer`}>
                        <option value="english">English</option>
                        <option value="hindi">Hindi</option>
                      </select>
                    </Field>
                  </div>
                  <div className="mt-4">
                    <p className="block text-xs font-bold text-slate-600 mb-1.5">Tone</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {TONES.map((t) => (
                        <button
                          type="button"
                          key={t.value}
                          onClick={() => set("tone", t.value)}
                          className={`text-left p-3 rounded-xl border transition-all ${form.tone === t.value ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500" : "border-slate-200 bg-white hover:border-slate-300"}`}
                        >
                          <span className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
                            {form.tone === t.value ? <CheckCircle2 size={14} className="text-emerald-600" /> : <Circle size={14} className="text-slate-300" />}
                            {t.label}
                          </span>
                          <span className="block text-[11px] text-slate-500 mt-1">{t.hint}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </Section>

                <Section icon={Sparkles} title="Your prompt" description="Optional. Tell the agent in your own words how to behave. A longer prompt uses more input tokens with every answer.">
                  <textarea aria-label="Your prompt" value={form.instructions} onChange={(e) => set("instructions", e.target.value)} rows={3} maxLength={3000} className={inputCls} style={{ resize: "vertical" }} placeholder="e.g. You are the sales assistant of our clinic. Always offer to book a visit." />
                </Section>

                {/* Business profile */}
                <Section icon={Building2} title="Business profile" description="Basic information. The agent uses it for questions about contact, hours, address and website.">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field label="Business name">
                      <input type="text" value={form.businessName} onChange={(e) => set("businessName", e.target.value)} className={inputCls} placeholder="e.g. Sharma Dental Clinic" maxLength={120} />
                    </Field>
                    <Field label="Support email" hint="Also used in the fallback message.">
                      <div className="relative">
                        <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input type="email" required value={form.supportEmail} onChange={(e) => set("supportEmail", e.target.value)} className={`${inputCls} pl-9`} placeholder="support@yourcompany.com" />
                      </div>
                    </Field>
                    <Field label="Phone number" optional>
                      <div className="relative">
                        <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} className={`${inputCls} pl-9`} placeholder="+91 98765 43210" maxLength={60} />
                      </div>
                    </Field>
                    <Field label="Website" optional>
                      <div className="relative">
                        <Link2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input type="text" value={form.website} onChange={(e) => set("website", e.target.value)} className={`${inputCls} pl-9`} placeholder="https://yourcompany.com" maxLength={300} />
                      </div>
                    </Field>
                    <Field label="Business hours" optional>
                      <div className="relative">
                        <Clock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input type="text" value={form.businessHours} onChange={(e) => set("businessHours", e.target.value)} className={`${inputCls} pl-9`} placeholder="Mon–Sat, 10 AM – 7 PM. Closed on Sunday." maxLength={300} />
                      </div>
                    </Field>
                    <Field label="Address" optional>
                      <div className="relative">
                        <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input type="text" value={form.address} onChange={(e) => set("address", e.target.value)} className={`${inputCls} pl-9`} placeholder="Shop 12, MG Road, Ambala" maxLength={400} />
                      </div>
                    </Field>
                  </div>
                </Section>

                {/* Knowledge base */}
                <Section
                  icon={BookOpen}
                  title="Knowledge base"
                  description="Everything the agent should know: products, services, prices, policies and common questions."
                  right={
                    <button type="button" onClick={insertTemplate} className="text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg flex items-center gap-1 shrink-0">
                      <FileText size={12} /> Use example structure
                    </button>
                  }
                >
                  <textarea
                    required
                    value={form.details}
                    onChange={(e) => set("details", e.target.value)}
                    rows={12}
                    maxLength={20000}
                    className={`${inputCls} font-mono text-[13px] leading-relaxed`}
                    style={{ resize: "vertical", minHeight: "220px" }}
                    placeholder={form.language === "hindi" ? "अपने व्यवसाय, सेवाओं, कीमतों और नीतियों के बारे में लिखें…" : "Describe your business, services, prices and policies…"}
                  />
                  <div className="flex items-center justify-between mt-1.5 text-[11px] text-slate-400">
                    <span>{form.details.length.toLocaleString()} / 20,000 characters</span>
                    <span>{hasQA ? "Q&A pairs found" : "Tip: add Q&A pairs for exact answers"}</span>
                  </div>
                  <AgentSources key={editingId || "new"} agentId={editingId} website={form.website} />
                  <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { title: "One topic per paragraph", text: "Leave a blank line between topics, so the agent finds the right part." },
                      { title: "Q&A for exact answers", text: "Write Q: and A: on separate lines. The agent answers matching questions with it." },
                      { title: "Facts only", text: "The agent only uses what is written here, so include prices and policies you want shared." },
                    ].map((t) => (
                      <div key={t.title} className="rounded-xl bg-slate-50 border border-slate-100 p-3">
                        <p className="text-xs font-bold text-slate-700">{t.title}</p>
                        <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">{t.text}</p>
                      </div>
                    ))}
                  </div>
                </Section>

                {/* Where it answers */}
                <Section icon={Globe} title="Where it answers" description="The agent answers messages there that no workflow handles.">
                  <div className="grid gap-2 sm:grid-cols-3">
                    {([["whatsapp", "WhatsApp"], ["instagram", "Instagram"], ["facebook", "Facebook Messenger"]] as const).map(([id, label]) => (
                      <label key={id} className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-3 text-sm font-semibold ${form.channels[id] ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600"}`}>
                        <input type="checkbox" checked={form.channels[id]} onChange={(e) => set("channels", { ...form.channels, [id]: e.target.checked })} className="h-4 w-4 accent-emerald-600" />
                        {label}
                      </label>
                    ))}
                  </div>
                  {(form.channels.instagram || form.channels.facebook) && (
                    <p className="mt-2 text-[11px] text-slate-500">Connect the accounts first in <a href="/social/accounts" className="font-semibold text-emerald-700 underline">Social Media → Accounts</a>. The main account&apos;s active agent answers there.</p>
                  )}
                  <label className="mt-4 flex cursor-pointer items-start gap-2.5">
                    <input type="checkbox" checked={form.voiceNotes} onChange={(e) => set("voiceNotes", e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" />
                    <span className="text-sm">
                      <b className="text-slate-800">Listen to voice notes</b>
                      <span className="mt-0.5 block text-xs text-slate-500">The agent writes down what the customer said and answers it. Listening uses extra AI tokens: they count {VOICE_TIMES} times.</span>
                    </span>
                  </label>
                </Section>

                {/* Replies */}
                <Section icon={MessageSquareText} title="Messages" description="The welcome message and what the agent says when it doesn't know the answer.">
                  <div className="space-y-4">
                    <Field label="Welcome message" optional hint="Sent when a customer says hi. Leave empty for an automatic welcome that uses your business and agent name.">
                      <textarea value={form.greeting} onChange={(e) => set("greeting", e.target.value)} rows={2} maxLength={600} className={inputCls} style={{ resize: "vertical" }} placeholder={form.language === "hindi" ? "नमस्ते! … में आपका स्वागत है। मैं आपकी क्या सहायता कर सकता हूँ?" : "Hello! Welcome to Sharma Dental Clinic. How can I help you today?"} />
                    </Field>
                    <Field label="Fallback message" hint="[email] is replaced with your support email.">
                      <textarea required value={form.fallbackMessage} onChange={(e) => set("fallbackMessage", e.target.value)} rows={3} maxLength={1000} className={inputCls} style={{ resize: "vertical" }} />
                    </Field>
                  </div>
                </Section>
              </fieldset>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
                <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  <ShieldCheck size={12} /> New agents start inactive. Nothing is sent to customers until you activate one.
                </p>
                <div className="flex gap-2 justify-end">
                  {(editingId || form.details || form.name) && (
                    <button type="button" onClick={handleReset} className="px-4 py-2.5 rounded-xl text-sm font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 flex items-center gap-1.5">
                      <RotateCcw size={14} /> {editingId ? "Cancel" : "Clear"}
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={saving || locked}
                    className={`px-6 py-2.5 text-white rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg transition-all text-sm disabled:opacity-50 disabled:cursor-not-allowed ${locked ? "bg-slate-400" : "bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600"}`}
                  >
                    {saving ? <Loader2 size={16} className="animate-spin" /> : locked ? <AlertTriangle size={16} /> : <Save size={16} />}
                    {saving ? "Saving…" : locked ? "Limit reached" : editingId ? "Update agent" : "Save agent"}
                  </button>
                </div>
              </div>
            </form>

            {/* ======================= SIDE: TEST + READINESS ======================= */}
            <aside className="space-y-4 xl:sticky xl:top-6">
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col" style={{ height: 520 }}>
                <div className="px-4 py-3 bg-gradient-to-r from-emerald-500 to-teal-500 text-white flex items-center justify-between">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center shrink-0"><Bot size={18} /></div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">{form.name || "Your agent"}</p>
                      <p className="text-[11px] opacity-90 truncate">Test chat · not sent on WhatsApp, uses AI tokens</p>
                    </div>
                  </div>
                  {testMessages.length > 0 && (
                    <button type="button" onClick={() => setTestMessages([])} className="text-[11px] font-bold bg-white/15 hover:bg-white/25 px-2 py-1 rounded-md">Clear</button>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#efeae2]">
                  {testMessages.length === 0 ? (
                    <div className="text-center text-xs text-slate-600 bg-white/80 rounded-xl p-4">
                      <p className="font-bold text-slate-700 mb-1">Try your agent</p>
                      <p>Ask questions the way your customers would. Unsaved changes are included.</p>
                      <div className="flex flex-wrap gap-1.5 justify-center mt-3">
                        {suggestions.map((s) => (
                          <button key={s} type="button" onClick={() => sendTest(s)} disabled={testing || !form.supportEmail.trim()} className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold hover:bg-emerald-100 disabled:opacity-50">
                            {s}
                          </button>
                        ))}
                      </div>
                      {!form.supportEmail.trim() && <p className="mt-3 text-amber-700">Add a support email first.</p>}
                    </div>
                  ) : (
                    testMessages.map((m, i) => (
                      <div key={i} className={`flex flex-col ${m.from === "customer" ? "items-end" : "items-start"}`}>
                        <div className={`max-w-[85%] px-3 py-2 rounded-xl text-[13px] leading-relaxed whitespace-pre-wrap shadow-sm ${m.from === "customer" ? "bg-[#d9fdd3] text-slate-800 rounded-tr-sm" : "bg-white text-slate-800 rounded-tl-sm"}`}>
                          {m.text}
                        </div>
                        {m.source && (
                          <span className={`mt-1 text-[10px] font-semibold px-1.5 ${m.source === "fallback" ? "text-amber-700" : "text-slate-500"}`}>
                            {SOURCE_LABELS[m.source] || m.source}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                  {testing && (
                    <div className="flex items-start">
                      <div className="bg-white px-3 py-2 rounded-xl rounded-tl-sm shadow-sm text-[12px] text-slate-500 flex items-center gap-2">
                        <Loader2 size={12} className="animate-spin" /> Typing…
                      </div>
                    </div>
                  )}
                  <div ref={testEndRef} />
                </div>

                <div className="p-3 border-t border-slate-100 bg-white">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={testInput}
                      onChange={(e) => setTestInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          sendTest();
                        }
                      }}
                      placeholder="Type a customer message…"
                      className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-full text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                      disabled={testing || !form.supportEmail.trim()}
                    />
                    <button type="button" onClick={() => sendTest()} disabled={testing || !testInput.trim() || !form.supportEmail.trim()} className="w-9 h-9 rounded-full bg-emerald-500 text-white flex items-center justify-center hover:bg-emerald-600 disabled:opacity-40 shrink-0" aria-label="Send test message">
                      <Send size={15} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm font-bold text-slate-800">Agent readiness</p>
                  <span className={`text-xs font-bold ${readiness === 100 ? "text-emerald-600" : readiness >= 60 ? "text-amber-600" : "text-slate-500"}`}>{readiness}%</span>
                </div>
                <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden mb-3">
                  <div className={`h-full rounded-full transition-all ${readiness === 100 ? "bg-emerald-500" : "bg-amber-400"}`} style={{ width: `${readiness}%` }} />
                </div>
                <ul className="space-y-1.5">
                  {checklist.map((c) => (
                    <li key={c.label} className={`flex items-center gap-2 text-xs ${c.done ? "text-slate-700" : "text-slate-400"}`}>
                      {c.done ? <CheckCircle2 size={14} className="text-emerald-500" /> : <Circle size={14} />}
                      {c.label}
                    </li>
                  ))}
                </ul>
              </div>
            </aside>
          </div>

          {/* ======================= AGENT LIST ======================= */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
            <h2 className="text-lg sm:text-xl font-bold mb-4 flex items-center gap-2">
              <Bot size={18} className="text-slate-600" /> Your agents
              {!loading && <span className="text-xs font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">{agents.length}</span>}
            </h2>

            {loading ? (
              <div className="space-y-3">
                {[0, 1].map((i) => (
                  <div key={i} className="h-24 rounded-2xl bg-slate-100 animate-pulse" />
                ))}
              </div>
            ) : agents.length === 0 ? (
              <div className="text-center py-16 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-slate-400">
                <Bot className="w-10 h-10 sm:w-12 sm:h-12 mx-auto mb-3 text-slate-200" />
                <p className="font-medium text-slate-500">No AI Agents yet</p>
                <p className="text-xs mt-1">Fill in the form above to create your first agent.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {agents.map((agent) => (
                  <div
                    key={agent._id}
                    className={`p-4 sm:p-5 rounded-2xl border transition-all duration-200 ${agent.active ? "border-emerald-300 bg-emerald-50/40 shadow-sm" : "border-slate-200 bg-white hover:shadow-md"} ${editingId === agent._id ? "ring-2 ring-amber-400" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${agent.active ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-500"}`}>
                          <Bot size={20} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-bold text-slate-900 truncate max-w-[220px]">{agent.name}</h3>
                            {agent.active ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500 text-white flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" /> Live
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500">Inactive</span>
                            )}
                          </div>
                          {agent.businessName && <p className="text-xs text-slate-600 mt-0.5 truncate">{agent.businessName}</p>}
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white border border-slate-200 text-slate-600 capitalize flex items-center gap-1"><Globe size={10} /> {agent.language}</span>
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white border border-slate-200 text-slate-600 capitalize">{agent.tone || "professional"}</span>
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white border border-slate-200 text-slate-600 flex items-center gap-1"><FileText size={10} /> {(agent.details?.length || 0).toLocaleString()} chars</span>
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                            <span className="flex items-center gap-1.5"><Mail size={11} className="text-slate-400" /> {agent.supportEmail}</span>
                            <span className="flex items-center gap-1.5">
                              <Clock size={11} className="text-slate-400" />
                              {new Date(agent.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button onClick={() => handleEdit(agent)} className="p-2 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors" title="Edit and test">
                          <Pencil size={16} />
                        </button>
                        <button onClick={() => handleDelete(agent._id)} disabled={deletingId === agent._id} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors disabled:opacity-50" title="Delete agent">
                          {deletingId === agent._id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-100 flex justify-end">
                      <button
                        onClick={() => handleToggleActive(agent._id, agent.active)}
                        disabled={activatingId === agent._id}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all disabled:opacity-50 ${agent.active ? "bg-white border border-slate-200 text-slate-600 hover:text-red-600 hover:border-red-200" : "bg-emerald-500 text-white hover:bg-emerald-600 shadow-sm"}`}
                      >
                        {activatingId === agent._id ? <Loader2 size={12} className="animate-spin" /> : <Power size={12} />}
                        {agent.active ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

    </div>
  );
}
