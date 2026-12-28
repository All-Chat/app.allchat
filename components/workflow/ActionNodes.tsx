/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/**
 * Workflow builder nodes for logic & action steps. Each node keeps its settings in
 * `data.config`; its exits are the output handles listed in ACTION_NODE_DEFS, saved as
 * `step.outputs[handle] = [targetIds]` and run by lib/workflow-actions.ts.
 */
import { useEffect, useState } from "react";
import { Handle, Position, useReactFlow, Node } from "reactflow";
import {
  Split, Clock3, Shuffle, CornerDownRight, LayoutTemplate, Droplets, TagIcon as TagX,
  Kanban, FileSpreadsheet, Webhook, Trash2, Plus, X, TicketCheck,
} from "lucide-react";
import { MOST_QUESTIONS, TICKET_DEFAULTS } from "@/lib/workflow-logic";

type Output = { handle: string; label: string; color: string };
export type ActionNodeDef = {
  type: string;
  label: string;
  sub: string;
  icon: any;
  color: string; // hex, for handles / edges / minimap
  outputs: Output[];
  defaultConfig: () => any;
};

const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const DAY_LABEL: Record<string, string> = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

export const ACTION_NODE_DEFS: ActionNodeDef[] = [
  {
    type: "condition_node", label: "Condition", sub: "If / Else", icon: Split, color: "#8b5cf6",
    outputs: [{ handle: "yes", label: "✅ Yes", color: "#10b981" }, { handle: "no", label: "❌ No", color: "#f43f5e" }],
    defaultConfig: () => ({ match: "all", rules: [{ field: "message", op: "contains", value: "" }] }),
  },
  {
    type: "business_hours_node", label: "Business Hours", sub: "Open / closed", icon: Clock3, color: "#0d9488",
    outputs: [{ handle: "open", label: "🟢 Open now", color: "#10b981" }, { handle: "closed", label: "🌙 Closed", color: "#64748b" }],
    defaultConfig: () => ({
      timezone: "Asia/Kolkata",
      days: Object.fromEntries(WEEK.map((d) => [d, { enabled: d !== "sun", open: "09:00", close: "18:00" }])),
    }),
  },
  {
    type: "split_node", label: "Random Split", sub: "A/B test", icon: Shuffle, color: "#ec4899",
    outputs: [{ handle: "a", label: "Path A", color: "#ec4899" }, { handle: "b", label: "Path B", color: "#6366f1" }],
    defaultConfig: () => ({ percentA: 50 }),
  },
  {
    type: "goto_node", label: "Go To", sub: "Jump to step/flow", icon: CornerDownRight, color: "#475569",
    outputs: [],
    defaultConfig: () => ({ mode: "step", stepId: "", workflowId: "" }),
  },
  {
    type: "send_template_node", label: "Send Template", sub: "Approved template", icon: LayoutTemplate, color: "#16a34a",
    outputs: [{ handle: "next", label: "Sent", color: "#16a34a" }, { handle: "failed", label: "Failed", color: "#f43f5e" }],
    defaultConfig: () => ({ templateName: "", languageCode: "en", category: "MARKETING", headerFormat: "", mediaUrl: "", bodyText: "", variables: [] }),
  },
  {
    type: "drip_node", label: "Drip Campaign", sub: "Start / stop drip", icon: Droplets, color: "#0891b2",
    outputs: [{ handle: "next", label: "Next", color: "#0891b2" }],
    defaultConfig: () => ({ action: "start", campaignId: "", restart: false }),
  },
  {
    type: "remove_tag_node", label: "Remove Tag", sub: "Take tag off", icon: TagX, color: "#e11d48",
    outputs: [{ handle: "next", label: "Next", color: "#e11d48" }],
    defaultConfig: () => ({ tagId: "" }),
  },
  {
    type: "pipeline_node", label: "Add to Pipeline", sub: "Lead pipeline", icon: Kanban, color: "#7c3aed",
    outputs: [{ handle: "next", label: "Next", color: "#7c3aed" }],
    defaultConfig: () => ({ leadTypeId: "", note: "" }),
  },
  {
    type: "sheet_node", label: "Google Sheet", sub: "Add a row", icon: FileSpreadsheet, color: "#15803d",
    outputs: [{ handle: "next", label: "Next", color: "#15803d" }],
    defaultConfig: () => ({
      spreadsheet: "", tab: "Workflow Leads",
      columns: [
        { header: "Date", value: "{{date}} {{time}}" },
        { header: "Name", value: "{{name}}" },
        { header: "Phone", value: "{{phone}}" },
        { header: "Last Message", value: "{{message}}" },
      ],
    }),
  },
  {
    type: "webhook_node", label: "Webhook / API", sub: "Call a URL", icon: Webhook, color: "#ea580c",
    outputs: [{ handle: "success", label: "✅ Success", color: "#16a34a" }, { handle: "failed", label: "❌ Failed", color: "#f43f5e" }],
    defaultConfig: () => ({ method: "POST", url: "", headers: [], body: "", saveField: "", responsePath: "" }),
  },
  {
    type: "ticket_node", label: "Raise a Ticket", sub: "Ask, then make it", icon: TicketCheck, color: "#6d28d9",
    outputs: [{ handle: "next", label: "✅ Ticket made", color: "#16a34a" }, { handle: "failed", label: "❌ Not possible", color: "#f43f5e" }],
    defaultConfig: () => ({ ...TICKET_DEFAULTS, questions: TICKET_DEFAULTS.questions.map((q) => ({ ...q })) }),
  },
];

export const ACTION_TYPES = ACTION_NODE_DEFS.map((d) => d.type);
export const actionDef = (type?: string) => ACTION_NODE_DEFS.find((d) => d.type === type);
export const actionHandleColor = (type: string | undefined, handle: string | null | undefined) =>
  actionDef(type)?.outputs.find((o) => o.handle === handle)?.color;

// ---------------------------------------------------------------------------
// Shared lists (fetched once per page load)
// ---------------------------------------------------------------------------
const listCache = new Map<string, Promise<any[]>>();
function useList(url: string, pick: (d: any) => any[]) {
  const [items, setItems] = useState<any[] | null>(null);
  useEffect(() => {
    let alive = true;
    if (!listCache.has(url)) {
      listCache.set(url, fetch(url).then((r) => r.json()).then(pick).catch(() => []));
    }
    listCache.get(url)!.then((v) => alive && setItems(v || []));
    return () => {
      alive = false;
    };
    // pick is only used the first time a URL is fetched
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  return items;
}
const useTags = () => useList("/api/tags", (d) => d.tags || []);
const useFields = () => useList("/api/contact-fields", (d) => d.fields || []);
const useLeadTypes = () => useList("/api/lead-types", (d) => d.leadTypes || []);

// ---------------------------------------------------------------------------
// UI bits
// ---------------------------------------------------------------------------
const input = "w-full px-2 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs text-gray-900 focus:outline-none focus:border-gray-400 nodrag";
const label = "block text-[10px] font-semibold text-gray-500 mb-1";

function Select({ value, onChange, children, className = "" }: any) {
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value)} className={`${input} ${className}`}>
      {children}
    </select>
  );
}

function Hint({ children }: any) {
  return <p className="text-[9px] text-gray-500 leading-tight">{children}</p>;
}

function VarHint() {
  return <Hint>Use {"{{name}}"}, {"{{phone}}"}, {"{{message}}"}, {"{{date}}"}, {"{{field:key}}"}.</Hint>;
}

function Shell({ def, id, children }: { def: ActionNodeDef; id: string; children: any }) {
  const { deleteElements } = useReactFlow();
  const Icon = def.icon;
  return (
    <div className="w-80 bg-white border shadow-lg rounded-2xl overflow-visible group" style={{ borderColor: def.color + "55" }}>
      <Handle type="target" position={Position.Left} className="!w-3 !h-3 !border-2 !border-white" style={{ background: def.color }} />
      <div className="p-3 border-b border-gray-100 flex justify-between items-center rounded-t-2xl" style={{ background: `linear-gradient(to right, ${def.color}14, #fff)` }}>
        <div className="flex items-center gap-2" style={{ color: def.color }}>
          <Icon size={14} />
          <span className="text-xs font-bold uppercase tracking-wider">{def.label}</span>
        </div>
        <button onClick={() => deleteElements({ nodes: [{ id }] })} className="text-gray-300 hover:text-red-500 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
          <Trash2 size={14} />
        </button>
      </div>
      <div className="p-3 space-y-2">{children}</div>
      {def.outputs.length > 0 && (
        <div className="px-3 pb-3 space-y-1.5">
          {def.outputs.map((o) => (
            <div key={o.handle} className="relative flex items-center justify-end rounded-lg border px-2 py-1 text-[10px] font-semibold" style={{ borderColor: o.color + "40", background: o.color + "10", color: o.color }}>
              {o.label}
              <Handle type="source" position={Position.Right} id={o.handle} className="!w-3 !h-3 !border-2 !border-white !-right-[18px]" style={{ background: o.color }} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function useConfig(id: string, data: any, def: ActionNodeDef) {
  const { setNodes } = useReactFlow();
  const config = data.config || def.defaultConfig();
  const set = (patch: any) =>
    setNodes((nds: Node[]) =>
      nds.map((n: Node) => (n.id === id ? { ...n, data: { ...n.data, config: { ...(n.data.config || def.defaultConfig()), ...patch } } } : n))
    );
  return [config, set] as const;
}

// ---------------------------------------------------------------------------
// Nodes
// ---------------------------------------------------------------------------
const OPS: Record<string, [string, string][]> = {
  text: [["contains", "contains"], ["not_contains", "does not contain"], ["equals", "is"], ["not_equals", "is not"], ["starts_with", "starts with"], ["is_empty", "is empty"], ["not_empty", "is not empty"]],
  field: [["equals", "is"], ["not_equals", "is not"], ["contains", "contains"], ["is_empty", "is empty"], ["not_empty", "is not empty"], ["greater", "greater than"], ["less", "less than"]],
  tag: [["has", "has tag"], ["not_has", "does not have tag"]],
  pipeline: [["in", "is in"], ["not_in", "is not in"]],
};

function ConditionNode({ id, data }: any) {
  const def = actionDef("condition_node")!;
  const [cfg, set] = useConfig(id, data, def);
  const tags = useTags();
  const fields = useFields();
  const leadTypes = useLeadTypes();
  const rules: any[] = cfg.rules || [];
  const setRule = (i: number, patch: any) => set({ rules: rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const opsFor = (f: string) => (f === "tag" ? OPS.tag : f === "pipeline" ? OPS.pipeline : f === "field" ? OPS.field : OPS.text);

  return (
    <Shell def={def} id={id}>
      <Hint>Checks the contact, then follows Yes or No.</Hint>
      <div className="flex items-center gap-1 text-[10px] text-gray-600">
        Match
        <Select value={cfg.match} onChange={(v: string) => set({ match: v })} className="!w-auto">
          <option value="all">all rules</option>
          <option value="any">any rule</option>
        </Select>
      </div>
      {rules.map((r, i) => (
        <div key={i} className="rounded-lg border border-violet-100 bg-violet-50/40 p-2 space-y-1">
          <div className="flex gap-1">
            <Select value={r.field} onChange={(v: string) => setRule(i, { field: v, op: opsFor(v)[0][0], value: "", key: "" })}>
              <option value="message">Last message</option>
              <option value="name">Contact name</option>
              <option value="tag">Tag</option>
              <option value="field">Custom field</option>
              <option value="pipeline">Lead pipeline</option>
            </Select>
            <button onClick={() => set({ rules: rules.filter((_, j) => j !== i) })} className="text-gray-400 hover:text-red-500 nodrag" aria-label="Remove rule">
              <X size={12} />
            </button>
          </div>
          {r.field === "field" && (
            <Select value={r.key} onChange={(v: string) => setRule(i, { key: v })}>
              <option value="">Select field…</option>
              {(fields || []).map((f: any) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </Select>
          )}
          <Select value={r.op} onChange={(v: string) => setRule(i, { op: v })}>
            {opsFor(r.field).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
          {r.field === "tag" ? (
            <Select value={r.value} onChange={(v: string) => setRule(i, { value: v })}>
              <option value="">Select tag…</option>
              {(tags || []).map((t: any) => <option key={t._id} value={t.name}>{t.name}</option>)}
            </Select>
          ) : r.field === "pipeline" ? (
            <Select value={r.value} onChange={(v: string) => setRule(i, { value: v })}>
              <option value="">Select pipeline…</option>
              {(leadTypes || []).map((t: any) => <option key={t._id} value={t._id}>{t.name}</option>)}
            </Select>
          ) : !["is_empty", "not_empty"].includes(r.op) ? (
            <input value={r.value || ""} onChange={(e) => setRule(i, { value: e.target.value })} placeholder="Value" className={input} />
          ) : null}
        </div>
      ))}
      <button onClick={() => set({ rules: [...rules, { field: "message", op: "contains", value: "" }] })} className="flex items-center gap-1 text-[10px] font-semibold text-violet-600 nodrag">
        <Plus size={11} /> Add rule
      </button>
    </Shell>
  );
}

const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles", "Australia/Sydney", "UTC"];

function BusinessHoursNode({ id, data }: any) {
  const def = actionDef("business_hours_node")!;
  const [cfg, set] = useConfig(id, data, def);
  const days = cfg.days || {};
  const setDay = (d: string, patch: any) => set({ days: { ...days, [d]: { ...(days[d] || {}), ...patch } } });
  return (
    <Shell def={def} id={id}>
      <Hint>Follows Open during your hours, otherwise Closed.</Hint>
      <Select value={cfg.timezone} onChange={(v: string) => set({ timezone: v })}>
        {TIMEZONES.map((t) => <option key={t} value={t}>{t}</option>)}
      </Select>
      <div className="space-y-1">
        {WEEK.map((d) => {
          const day = days[d] || { enabled: false, open: "09:00", close: "18:00" };
          return (
            <div key={d} className="flex items-center gap-1.5 text-[10px]">
              <label className="flex w-12 items-center gap-1 font-semibold text-gray-600 nodrag">
                <input type="checkbox" checked={!!day.enabled} onChange={(e) => setDay(d, { enabled: e.target.checked })} />
                {DAY_LABEL[d]}
              </label>
              {day.enabled ? (
                <>
                  <input type="time" value={day.open} onChange={(e) => setDay(d, { open: e.target.value })} className={`${input} !py-0.5`} />
                  <span className="text-gray-400">–</span>
                  <input type="time" value={day.close} onChange={(e) => setDay(d, { close: e.target.value })} className={`${input} !py-0.5`} />
                </>
              ) : (
                <span className="text-gray-400">Closed all day</span>
              )}
            </div>
          );
        })}
      </div>
    </Shell>
  );
}

function SplitNode({ id, data }: any) {
  const def = actionDef("split_node")!;
  const [cfg, set] = useConfig(id, data, def);
  const a = Math.min(100, Math.max(0, Number(cfg.percentA ?? 50)));
  return (
    <Shell def={def} id={id}>
      <Hint>Sends each contact down Path A or Path B at random.</Hint>
      <input type="range" min={0} max={100} step={5} value={a} onChange={(e) => set({ percentA: Number(e.target.value) })} className="w-full nodrag" />
      <div className="flex justify-between text-[11px] font-bold">
        <span style={{ color: "#ec4899" }}>A: {a}%</span>
        <span style={{ color: "#6366f1" }}>B: {100 - a}%</span>
      </div>
    </Shell>
  );
}

function nodeTitle(n: Node) {
  const t = String(n.type || "").replace(/_node$/, "").replace(/_/g, " ");
  const text = String(n.data?.message || n.data?.serviceName || n.data?.config?.templateName || "").trim();
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}${text ? `: ${text.slice(0, 28)}` : ""}`;
}

function GotoNode({ id, data }: any) {
  const def = actionDef("goto_node")!;
  const [cfg, set] = useConfig(id, data, def);
  const { getNodes } = useReactFlow();
  const workflows = useList("/api/workflow", (d) => d.workflows || []);
  const targets = getNodes().filter((n) => n.id !== id && n.type !== "trigger" && n.type !== "goto_node");
  return (
    <Shell def={def} id={id}>
      <Hint>Jumps to another step (for loops like &quot;back to menu&quot;) or starts another workflow.</Hint>
      <Select value={cfg.mode} onChange={(v: string) => set({ mode: v })}>
        <option value="step">A step in this workflow</option>
        <option value="workflow">Another workflow</option>
      </Select>
      {cfg.mode === "workflow" ? (
        <Select value={cfg.workflowId} onChange={(v: string) => set({ workflowId: v })}>
          <option value="">Select workflow…</option>
          {(workflows || []).map((w: any) => <option key={w._id} value={w._id}>{w.name || w.triggers?.map((t: any) => t.keyword).join(", ") || "Untitled"}</option>)}
        </Select>
      ) : (
        <Select value={cfg.stepId} onChange={(v: string) => set({ stepId: v })}>
          <option value="">Select step…</option>
          {targets.map((n) => <option key={n.id} value={n.id}>{nodeTitle(n)}</option>)}
        </Select>
      )}
    </Shell>
  );
}

function SendTemplateNode({ id, data }: any) {
  const def = actionDef("send_template_node")!;
  const [cfg, set] = useConfig(id, data, def);
  const templates = useList("/api/campaigns/templates", (d) => d.templates || []);
  const pick = (name: string) => {
    const t = (templates || []).find((x: any) => `${x.name}|${x.language}` === name);
    if (!t) return set({ templateName: "", variables: [] });
    const body = (t.components || []).find((c: any) => c.type === "BODY")?.text || "";
    const header = (t.components || []).find((c: any) => c.type === "HEADER");
    const count = new Set((body.match(/\{\{\d+\}\}/g) || [])).size;
    set({
      templateName: t.name, languageCode: t.language, category: t.category, bodyText: body,
      headerFormat: header?.format || "", mediaUrl: "",
      variables: Array.from({ length: count }, (_, i) => cfg.variables?.[i] || (i === 0 ? "{{name}}" : "")),
    });
  };
  const media = ["IMAGE", "VIDEO", "DOCUMENT"].includes(String(cfg.headerFormat).toUpperCase());
  return (
    <Shell def={def} id={id}>
      <Hint>Sends an approved template — works even outside the 24-hour window. Charged at your template price.</Hint>
      <Select value={cfg.templateName ? `${cfg.templateName}|${cfg.languageCode}` : ""} onChange={pick}>
        <option value="">{templates ? "Select template…" : "Loading…"}</option>
        {(templates || []).map((t: any) => <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} ({t.language})</option>)}
      </Select>
      {cfg.bodyText && <p className="rounded-lg bg-green-50 p-2 text-[10px] text-gray-700 whitespace-pre-wrap max-h-24 overflow-y-auto">{cfg.bodyText}</p>}
      {media && (
        <div>
          <span className={label}>{String(cfg.headerFormat).toLowerCase()} URL</span>
          <input value={cfg.mediaUrl || ""} onChange={(e) => set({ mediaUrl: e.target.value })} placeholder="https://…" className={input} />
        </div>
      )}
      {(cfg.variables || []).map((v: string, i: number) => (
        <div key={i}>
          <span className={label}>Variable {`{{${i + 1}}}`}</span>
          <input value={v} onChange={(e) => set({ variables: cfg.variables.map((x: string, j: number) => (j === i ? e.target.value : x)) })} className={input} />
        </div>
      ))}
      {(cfg.variables || []).length > 0 && <VarHint />}
    </Shell>
  );
}

function DripNode({ id, data }: any) {
  const def = actionDef("drip_node")!;
  const [cfg, set] = useConfig(id, data, def);
  const campaigns = useList("/api/drip-campaigns", (d) => d.campaigns || []);
  return (
    <Shell def={def} id={id}>
      <Select value={cfg.action} onChange={(v: string) => set({ action: v })}>
        <option value="start">Start drip for this contact</option>
        <option value="stop">Stop drip for this contact</option>
      </Select>
      <Select value={cfg.campaignId} onChange={(v: string) => set({ campaignId: v })}>
        <option value="">Select drip campaign…</option>
        {(campaigns || []).map((c: any) => <option key={c._id} value={c._id}>{c.name} ({c.status})</option>)}
      </Select>
      {cfg.action === "start" && (
        <label className="flex items-center gap-1.5 text-[10px] text-gray-600 nodrag">
          <input type="checkbox" checked={!!cfg.restart} onChange={(e) => set({ restart: e.target.checked })} />
          Restart from step 1 if they already finished or were stopped
        </label>
      )}
      <Hint>A draft or paused campaign keeps the contact waiting until it is running.</Hint>
    </Shell>
  );
}

function RemoveTagNode({ id, data }: any) {
  const def = actionDef("remove_tag_node")!;
  const [cfg, set] = useConfig(id, data, def);
  const tags = useTags();
  return (
    <Shell def={def} id={id}>
      <Hint>Removes this tag from the contact.</Hint>
      <Select value={cfg.tagId} onChange={(v: string) => set({ tagId: v })}>
        <option value="">Select tag…</option>
        {(tags || []).map((t: any) => <option key={t._id} value={t._id}>{t.name}</option>)}
      </Select>
    </Shell>
  );
}

function PipelineNode({ id, data }: any) {
  const def = actionDef("pipeline_node")!;
  const [cfg, set] = useConfig(id, data, def);
  const leadTypes = useLeadTypes();
  return (
    <Shell def={def} id={id}>
      <Hint>Adds the contact to a lead pipeline (skipped if already there).</Hint>
      <Select value={cfg.leadTypeId} onChange={(v: string) => set({ leadTypeId: v })}>
        <option value="">Select pipeline…</option>
        {(leadTypes || []).map((t: any) => <option key={t._id} value={t._id}>{t.name}</option>)}
      </Select>
      <input value={cfg.note || ""} onChange={(e) => set({ note: e.target.value })} placeholder="Note (optional), e.g. Asked about {{message}}" className={input} />
    </Shell>
  );
}

function SheetNode({ id, data }: any) {
  const def = actionDef("sheet_node")!;
  const [cfg, set] = useConfig(id, data, def);
  const cols: any[] = cfg.columns || [];
  const setCol = (i: number, patch: any) => set({ columns: cols.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  return (
    <Shell def={def} id={id}>
      <Hint>Adds a row to your Google Sheet. Connect Google in Integrations first.</Hint>
      <input value={cfg.spreadsheet || ""} onChange={(e) => set({ spreadsheet: e.target.value })} placeholder="Sheet URL (blank = your connected sheet)" className={input} />
      <input value={cfg.tab || ""} onChange={(e) => set({ tab: e.target.value })} placeholder="Tab name" className={input} />
      <span className={label}>Columns</span>
      {cols.map((c, i) => (
        <div key={i} className="flex gap-1">
          <input value={c.header} onChange={(e) => setCol(i, { header: e.target.value })} placeholder="Header" className={`${input} !w-24`} />
          <input value={c.value} onChange={(e) => setCol(i, { value: e.target.value })} placeholder="Value" className={input} />
          <button onClick={() => set({ columns: cols.filter((_, j) => j !== i) })} className="text-gray-400 hover:text-red-500 nodrag" aria-label="Remove column"><X size={12} /></button>
        </div>
      ))}
      <button onClick={() => set({ columns: [...cols, { header: "", value: "" }] })} className="flex items-center gap-1 text-[10px] font-semibold text-green-700 nodrag">
        <Plus size={11} /> Add column
      </button>
      <VarHint />
    </Shell>
  );
}

function WebhookNode({ id, data }: any) {
  const def = actionDef("webhook_node")!;
  const [cfg, set] = useConfig(id, data, def);
  const fields = useFields();
  const headers: any[] = cfg.headers || [];
  const setHeader = (i: number, patch: any) => set({ headers: headers.map((h, j) => (j === i ? { ...h, ...patch } : h)) });
  return (
    <Shell def={def} id={id}>
      <div className="flex gap-1">
        <Select value={cfg.method} onChange={(v: string) => set({ method: v })} className="!w-20">
          <option>POST</option>
          <option>GET</option>
        </Select>
        <input value={cfg.url || ""} onChange={(e) => set({ url: e.target.value })} placeholder="https://api.example.com/lead" className={input} />
      </div>
      <span className={label}>Headers</span>
      {headers.map((h, i) => (
        <div key={i} className="flex gap-1">
          <input value={h.key} onChange={(e) => setHeader(i, { key: e.target.value })} placeholder="Name" className={`${input} !w-24`} />
          <input value={h.value} onChange={(e) => setHeader(i, { value: e.target.value })} placeholder="Value" className={input} />
          <button onClick={() => set({ headers: headers.filter((_, j) => j !== i) })} className="text-gray-400 hover:text-red-500 nodrag" aria-label="Remove header"><X size={12} /></button>
        </div>
      ))}
      <button onClick={() => set({ headers: [...headers, { key: "", value: "" }] })} className="flex items-center gap-1 text-[10px] font-semibold text-orange-600 nodrag">
        <Plus size={11} /> Add header
      </button>
      {cfg.method !== "GET" && (
        <div>
          <span className={label}>JSON body (blank = name, phone, message, fields)</span>
          <textarea value={cfg.body || ""} onChange={(e) => set({ body: e.target.value })} rows={3} placeholder={'{"phone": "{{phone}}", "name": "{{name}}"}'} className={`${input} font-mono resize-none`} />
        </div>
      )}
      <VarHint />
      <span className={label}>Save reply into contact field (optional)</span>
      <div className="flex gap-1">
        <Select value={cfg.saveField} onChange={(v: string) => set({ saveField: v })}>
          <option value="">Don&apos;t save</option>
          {(fields || []).map((f: any) => <option key={f.key} value={f.key}>{f.label}</option>)}
        </Select>
        {cfg.saveField && <input value={cfg.responsePath || ""} onChange={(e) => set({ responsePath: e.target.value })} placeholder="data.status" className={`${input} !w-24`} />}
      </div>
    </Shell>
  );
}

function TicketNode({ id, data }: any) {
  const def = actionDef("ticket_node")!;
  const [cfg, set] = useConfig(id, data, def);
  const forms = useList("/api/forms", (d) => d.forms || []);
  const team = useList("/api/tickets?status=mine", (d) => d.team || []);
  const questions: any[] = cfg.questions || [];
  const setQ = (i: number, patch: any) => set({ questions: questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) });
  return (
    <Shell def={def} id={id}>
      <Hint>Asks the customer in the chat. The answers become a ticket on your Tickets page.</Hint>
      <Select value={cfg.mode} onChange={(v: string) => set({ mode: v })}>
        <option value="ask">Ask my questions, one by one</option>
        <option value="form">Use one of my forms</option>
        <option value="now">Ask nothing, make the ticket at once</option>
      </Select>
      {cfg.mode === "form" && (
        <div>
          <Select value={cfg.formId} onChange={(v: string) => set({ formId: v })}>
            <option value="">{forms ? "Select form…" : "Loading…"}</option>
            {(forms || []).map((f: any) => <option key={f._id} value={f._id}>{f.name}{f.native ? " (opens inside WhatsApp)" : ""}</option>)}
          </Select>
          {forms && !forms.length && <Hint>You have no forms yet. Make one under Flows & Forms → Create Form.</Hint>}
        </div>
      )}
      {cfg.mode === "ask" && (
        <>
          {questions.map((q, i) => (
            <div key={i} className="rounded-lg border border-violet-100 bg-violet-50/40 p-2 space-y-1">
              <div className="flex gap-1">
                <input value={q.text || ""} maxLength={300} onChange={(e) => setQ(i, { text: e.target.value })} placeholder={`Question ${i + 1}`} aria-label={`Question ${i + 1}`} className={input} />
                <button onClick={() => set({ questions: questions.filter((_, j) => j !== i) })} disabled={questions.length === 1} className="text-gray-400 hover:text-red-500 disabled:opacity-30 nodrag" aria-label={`Remove question ${i + 1}`}><X size={12} /></button>
              </div>
              <textarea value={q.choices || ""} onChange={(e) => setQ(i, { choices: e.target.value })} rows={2} placeholder={"Choices, one on each line\n(empty = they write the answer)"} aria-label={`Choices for question ${i + 1}`} className={`${input} resize-none`} />
            </div>
          ))}
          {questions.length < MOST_QUESTIONS && <button onClick={() => set({ questions: [...questions, { text: "", choices: "" }] })} className="flex items-center gap-1 text-[10px] font-semibold text-violet-700 nodrag"><Plus size={11} /> Add question</button>}
        </>
      )}
      <div>
        <span className={label}>Title of the ticket (empty = the first answer)</span>
        <input value={cfg.title || ""} maxLength={200} onChange={(e) => set({ title: e.target.value })} placeholder="Repair: {{answer1}}" className={input} />
        <Hint>{"{{answer1}}"}, {"{{answer2}}"} are the answers. {"{{name}}"} is the customer.</Hint>
      </div>
      <div>
        <span className={label}>Who takes care of it?</span>
        <Select value={cfg.assignedTo} onChange={(v: string) => set({ assignedTo: v })}>
          <option value="">Nobody yet</option>
          {(team || []).map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </div>
      <label className="flex items-center gap-1.5 text-[10px] text-gray-600 nodrag"><input type="checkbox" checked={!!cfg.urgent} onChange={(e) => set({ urgent: e.target.checked })} /> Mark as urgent</label>
      <div>
        <span className={label}>Message with the ticket number (empty = send nothing)</span>
        <textarea value={cfg.reply ?? ""} maxLength={1000} onChange={(e) => set({ reply: e.target.value })} rows={3} className={`${input} resize-none`} />
        <Hint>{"{{ticket}}"} is the number.</Hint>
      </div>
    </Shell>
  );
}

export const actionNodeTypes: Record<string, any> = {
  condition_node: ConditionNode,
  business_hours_node: BusinessHoursNode,
  split_node: SplitNode,
  goto_node: GotoNode,
  send_template_node: SendTemplateNode,
  drip_node: DripNode,
  remove_tag_node: RemoveTagNode,
  pipeline_node: PipelineNode,
  sheet_node: SheetNode,
  webhook_node: WebhookNode,
  ticket_node: TicketNode,
};
