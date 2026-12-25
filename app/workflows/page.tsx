/* ============================================================================
   WORKFLOW BUILDER - FRONTEND
   ============================================================================ */

/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/exhaustive-deps */
"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import Sidebar from "@/components/Sidebar";
import PageHeader from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";
import ReactFlow, {
  Background,
  Controls,
  ControlButton,
  MiniMap,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
  Connection,
  Edge,
  Node,
  useReactFlow,
  ReactFlowProvider,
  MarkerType,
} from "reactflow";
import "reactflow/dist/style.css";

import { Copy as CopyIcon,
  Zap,
  MessageSquare,
  Plus,
  Trash2,
  X,
  Workflow as WorkflowIcon,
  Check,
  MousePointerClick,
  Maximize,
  Minimize,
  Type,
  Crosshair,
  Loader2,
  Layout,
  FileText,
  Upload,
  Link as LinkIcon,
  Library,
  PhoneCall,
  Tag as TagIcon,
  UserMinus, // ✅ RENAMED from UserPlus
  ClipboardList,
  List,
  Clock,
  Hourglass,
  Gauge,
  AlertTriangle,
  Infinity as InfinityIcon,
  Pause,
  Phone,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  CalendarClock, GitBranch, Pencil, FlaskConical, Lock, LockOpen, TicketCheck } from "lucide-react";

import { useSession } from "next-auth/react";
import { tidy } from "@/lib/workflow-layout";
import TestPanel from "@/components/workflow/TestPanel";
import { GoogleDriveButton } from "@/components/GoogleDrivePicker";
import { TelegramIcon } from "@/components/telegram/TelegramUI";
import { FacebookIcon, InstagramIcon } from "@/components/meta/BrandIcons";
import { ChannelContext, emptyComment, SocialTrigger, useSocialChannel, type CommentStart } from "@/components/workflow/SocialTrigger";
import { isSocialChannel, socialChannelId, SOCIAL_STEPS } from "@/lib/social-channel";
import { ACTION_NODE_DEFS, ACTION_TYPES, actionDef, actionHandleColor, actionNodeTypes } from "@/components/workflow/ActionNodes";

/* ============================================================================
   1. TYPES & INTERFACES
   ============================================================================ */
type Trigger = {
  keyword: string;
  matchMode: "exact" | "contains";
};

type Button = {
  id: string;
  label: string;
  nextStepId: string | null;
  tagNodeId?: string | null;
  applyTagId?: string | null;
  optInNodeId?: string | null;
};

type Step = {
  id: string;
  stepType?:
    | "message"
    | "url_action"
    | "call_action"
    | "tag_node"
    | "opt_in_node"
    | "form_node"
    | "delay_node"
    | "appointment_node"
    | "inactivity_node"
    | (typeof ACTION_TYPES)[number];
  message: string;
  buttons: Button[];
  position?: { x: number; y: number };
  mediaType?: "image" | "video" | "document" | "audio" | "link" | null;
  mediaUrl?: string | null;
  urlLabel?: string;
  url?: string;
  phoneNumber?: string;
  selectedTag?: string | null;
  selectedForm?: string | null;
  listButtonText?: string;
  delaySeconds?: number;
  nextStepId?: string | null;
  repeatCount?: number;
  triggerActions?: any[];
  config?: any;
  outputs?: Record<string, string[]>;
};

type Workflow = {
  _id: string;
  name?: string;
  triggers: Trigger[];
  steps: Record<string, Step>;
  rootStepId: string;
  active?: boolean;
  wabaPhoneNumberId?: string | null;
  wabaPhoneNumber?: string | null;
  /** Instagram and Facebook only */
  triggerType?: "message" | "comment";
  comment?: CommentStart;
  social?: { runs?: number; lastAt?: string | null; lastError?: string };
};

type WabaNumber = {
  phoneNumberId: string;
  name: string;
  wabaId?: string | null;
  isActive?: boolean;
  /** The account's Telegram bot, offered as a channel ("tg:<botId>"). */
  telegram?: boolean;
  /** A Facebook Page or Instagram account ("fb:<id>" / "ig:<id>") */
  social?: boolean;
};

const isTg = (id?: string | null) => !!id && id.startsWith("tg:");

/** The logo of a channel: Telegram, Instagram, Facebook, or a phone for WhatsApp */
function ChannelIcon({ id, size = 12, className = "" }: { id?: string | null; size?: number; className?: string }) {
  const style = { width: size, height: size };
  if (isTg(id)) return <span style={style} className="shrink-0"><TelegramIcon className="h-full w-full text-[#229ED9]" /></span>;
  if (id?.startsWith("ig:")) return <span style={style} className="shrink-0"><InstagramIcon className="h-full w-full" /></span>;
  if (id?.startsWith("fb:")) return <span style={style} className="shrink-0"><FacebookIcon className="h-full w-full" /></span>;
  return <Phone size={size} className={`shrink-0 ${className}`} />;
}
/** A new workflow starts on WhatsApp when there is a number */
const firstNumber = (list: WabaNumber[]) => list.find((n) => n.isActive && !n.telegram && !n.social) || list.find((n) => !n.telegram && !n.social) || list[0];

/* ============================================================================
   2. UTILITY FUNCTIONS
   ============================================================================ */

const uid = () => Math.random().toString(36).substr(2, 9);

const getYouTubeEmbedUrl = (url: string) => {
  try {
    const urlObj = new URL(url);
    if (urlObj.hostname.includes("youtu.be")) {
      return `https://www.youtube.com/embed/${urlObj.pathname.slice(1)}`;
    }
    if (urlObj.hostname.includes("youtube.com")) {
      const v = urlObj.searchParams.get("v");
      if (v) return `https://www.youtube.com/embed/${v}`;
      if (urlObj.pathname.includes("/embed/")) return url;
    }
  } catch (e) {
    return null;
  }
  return null;
};

/* ============================================================================
   3. TOAST NOTIFICATION COMPONENT
   ============================================================================ */
function Toast({
  message,
  type,
  onClose,
}: {
  message: string;
  type: "success" | "error";
  onClose: () => void;
}) {
  useEffect(() => {
    const timer = setTimeout(onClose, 3000);
    return () => clearTimeout(timer);
  }, [onClose]);

  return (
    <div
      className={`fixed top-6 right-6 z-[60] flex items-center gap-3 px-5 py-3.5 rounded-2xl shadow-lg border text-sm font-medium animate-slide-in ${
        type === "success"
          ? "bg-white border-emerald-200 text-emerald-700"
          : "bg-white border-red-200 text-red-700"
      }`}
    >
      <span
        className={`w-6 h-6 rounded-full flex items-center justify-center ${
          type === "success" ? "bg-emerald-100" : "bg-red-100"
        }`}
      >
        {type === "success" ? <Check size={14} /> : <X size={14} />}
      </span>
      {message}
    </div>
  );
}

/* ============================================================================
   4. REACT FLOW CUSTOM NODE COMPONENTS
   ============================================================================ */

/* --- Trigger Node --- */
const TriggerNode = ({ data, id }: any) => {
  const { setNodes } = useReactFlow();
  const social = useSocialChannel();
  const isComment = !!social && data.triggerType === "comment";
  const isAnyMessage =
    data.triggerMode === "any" ||
    (data.triggers?.length === 1 && data.triggers[0]?.keyword === "*");

  const handleModeChange = (mode: "keywords" | "any") => {
    setNodes((nds: Node[]) =>
      nds.map((n: Node) => {
        if (n.id === id) {
          if (mode === "any") {
            return { ...n, data: { ...n.data, triggerMode: "any", triggers: [{ keyword: "*", matchMode: "exact" }] } };
          } else {
            return { ...n, data: { ...n.data, triggerMode: "keywords", triggers: n.data.triggers[0]?.keyword === "*" ? [{ keyword: "", matchMode: "contains" }] : n.data.triggers } };
          }
        }
        return n;
      })
    );
  };

  const handleTriggerChange = (index: number, val: string, mode?: "exact" | "contains") => {
    setNodes((nds: Node[]) =>
      nds.map((n: Node) => {
        if (n.id === id) {
          const newTriggers = [...data.triggers];
          newTriggers[index] = { keyword: val, matchMode: mode || newTriggers[index].matchMode || "contains" };
          return { ...n, data: { ...n.data, triggers: newTriggers } };
        }
        return n;
      })
    );
  };

  const addTrigger = () => {
    setNodes((nds: Node[]) =>
      nds.map((n: Node) => {
        if (n.id === id) return { ...n, data: { ...n.data, triggers: [...n.data.triggers, { keyword: "", matchMode: "contains" }] } };
        return n;
      })
    );
  };

  const removeTrigger = (index: number) => {
    setNodes((nds: Node[]) =>
      nds.map((n: Node) => {
        if (n.id === id) return { ...n, data: { ...n.data, triggers: n.data.triggers.filter((_: any, i: number) => i !== index) } };
        return n;
      })
    );
  };

  return (
    <div className="w-72 bg-white border border-amber-200 shadow-lg rounded-2xl overflow-hidden">
      <Handle type="source" position={Position.Right} className="!bg-amber-500 !w-3 !h-3 !border-2 !border-white" />
      <div className="p-3 border-b border-gray-100 flex justify-between items-center bg-gradient-to-r from-amber-50 to-white">
        <div className="flex items-center gap-2 text-amber-700">
          <Zap size={14} />
          <span className="text-xs font-bold uppercase tracking-wider">Triggers</span>
        </div>
        <div className="flex items-center bg-gray-100 rounded-lg border border-gray-200 p-0.5 shrink-0">
          <button
            onClick={() => handleModeChange("keywords")}
            className={`p-1.5 rounded-md text-[10px] font-bold transition-all ${
              !isAnyMessage ? "bg-amber-500 text-white shadow-sm" : "text-gray-400 hover:text-gray-600"
            }`}
          >
            Keywords
          </button>
          <button
            onClick={() => handleModeChange("any")}
            className={`p-1.5 rounded-md text-[10px] font-bold transition-all ${
              isAnyMessage ? "bg-amber-500 text-white shadow-sm" : "text-gray-400 hover:text-gray-600"
            }`}
          >
            {isComment ? "Any text" : "Any Msg"}
          </button>
        </div>
      </div>
      <SocialTrigger id={id} data={data} />
      {isAnyMessage ? (
        <div className="p-4 text-center">
          <p className="text-xs text-amber-700 font-semibold bg-amber-50 p-3 rounded-lg border border-amber-100 flex items-center justify-center gap-2">
            <Zap size={12} /> {isComment ? <>Starts on <strong>every</strong> comment.</> : <>Workflow will trigger on <strong>ANY</strong> incoming message.</>}
          </p>
        </div>
      ) : (
        <div className="p-3 space-y-2 max-h-[300px] overflow-y-auto">
          {data.triggers.map((trigger: Trigger, index: number) => (
            <div key={index} className="flex items-center gap-2 group">
              <div className="flex-1 relative min-w-0">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-500">
                  <Zap size={14} />
                </span>
                <input
                  value={trigger.keyword}
                  onChange={(e) => handleTriggerChange(index, e.target.value)}
                  placeholder="e.g. price"
                  className="w-full pl-9 pr-4 py-2.5 bg-white border border-amber-200 rounded-xl text-sm text-gray-900 placeholder:text-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-400 transition-all shadow-sm"
                />
              </div>
              <div className="flex items-center bg-gray-100 rounded-lg border border-gray-200 p-0.5 shrink-0">
                <button
                  onClick={() => handleTriggerChange(index, trigger.keyword, "contains")}
                  className={`p-1.5 rounded-md ${trigger.matchMode === "contains" ? "bg-blue-500 text-white" : "text-gray-400"}`}
                >
                  <Type size={12} />
                </button>
                <button
                  onClick={() => handleTriggerChange(index, trigger.keyword, "exact")}
                  className={`p-1.5 rounded-md ${trigger.matchMode === "exact" ? "bg-purple-500 text-white" : "text-gray-400"}`}
                >
                  <Crosshair size={12} />
                </button>
              </div>
              <button
                onClick={() => removeTrigger(index)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-300 hover:text-red-500 hover:bg-red-50 opacity-0 group-hover:opacity-100 shrink-0"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <button
            onClick={addTrigger}
            className="w-full mt-2 py-1.5 border border-dashed border-amber-300 rounded-lg text-xs font-semibold text-amber-600 hover:bg-amber-50 transition-colors flex items-center justify-center gap-1"
          >
            <Plus size={12} /> Add Trigger
          </button>
        </div>
      )}
    </div>
  );
};

/* --- Tag Action Node --- */
const TagNode = ({ data, id }: any) => {
  const { setNodes, deleteElements } = useReactFlow();
  const [tags, setTags] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/tags")
      .then((res) => res.json())
      .then((data) => {
        setTags(data.tags || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const updateTag = (tagId: string) => {
    setNodes((nds: Node[]) => nds.map((n: Node) => (n.id === id ? { ...n, data: { ...n.data, selectedTag: tagId } } : n)));
  };

  return (
    <div className="w-72 bg-white border border-indigo-200 shadow-lg rounded-2xl overflow-hidden group">
      <Handle type="target" position={Position.Left} className="!bg-indigo-500 !w-3 !h-3 !border-2 !border-white" />
      {/* ✅ Source handle removed */}
      <div className="p-3 border-b border-gray-100 flex justify-between items-center bg-gradient-to-r from-indigo-50 to-white">
        <div className="flex items-center gap-2 text-indigo-700">
          <TagIcon size={14} />
          <span className="text-xs font-bold uppercase tracking-wider">Tag Action</span>
        </div>
        <button
          onClick={() => deleteElements({ nodes: [{ id }] })}
          className="text-gray-300 hover:text-red-500 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className="p-3 space-y-2">
        <p className="text-[9px] text-gray-500 leading-tight">🏷️ Applies a tag to the user instantly when they click the connected button.</p>
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <Loader2 size={12} className="animate-spin" /> Loading tags...
          </div>
        ) : (
          <select
            value={data.selectedTag || ""}
            onChange={(e) => updateTag(e.target.value)}
            className="w-full px-2 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 transition-all"
          >
            <option value="">Select a tag...</option>
            {tags.map((tag: any) => (
              <option key={tag._id} value={tag._id}>
                {tag.name}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
};

/* --- Opt-Out Action Node --- */ 
const OptOutNode = ({ id }: any) => {
  const { deleteElements } = useReactFlow();
  return (
    <div className="w-72 bg-white border border-orange-200 shadow-lg rounded-2xl overflow-hidden group">
      <Handle type="target" position={Position.Left} className="!bg-orange-500 !w-3 !h-3 !border-2 !border-white" />
      {/* ✅ Source handle removed */}
      <div className="p-3 border-b border-gray-100 flex justify-between items-center bg-gradient-to-r from-orange-50 to-white">
        <div className="flex items-center gap-2 text-orange-700">
          <UserMinus size={14} />
          <span className="text-xs font-bold uppercase tracking-wider">Opt-out Action</span>
        </div>
        <button
          onClick={() => deleteElements({ nodes: [{ id }] })}
          className="text-gray-300 hover:text-red-500 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className="p-3 space-y-2">
        <p className="text-[9px] text-gray-500 leading-tight">
          📝 Adds the user&apos;s phone number to the &quot;Opt-out Numbers&quot; list instantly when they click the connected button.
        </p>
      </div>
    </div>
  );
};

/* --- Form Action Node --- */
const FormNode = ({ data, id }: any) => {
  const { setNodes, deleteElements } = useReactFlow();
  const [forms, setForms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/forms")
      .then((res) => res.json())
      .then((data) => {
        setForms(data.forms || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const updateForm = (formId: string) => {
    setNodes((nds: Node[]) => nds.map((n: Node) => (n.id === id ? { ...n, data: { ...n.data, selectedForm: formId } } : n)));
  };

  return (
    <div className="w-72 bg-white border border-teal-200 shadow-lg rounded-2xl overflow-hidden group">
      <Handle type="target" position={Position.Left} className="!bg-teal-500 !w-3 !h-3 !border-2 !border-white" />
      <div className="p-3 border-b border-gray-100 flex justify-between items-center bg-gradient-to-r from-teal-50 to-white">
        <div className="flex items-center gap-2 text-teal-700">
          <ClipboardList size={14} />
          <span className="text-xs font-bold uppercase tracking-wider">Form Action</span>
        </div>
        <button
          onClick={() => deleteElements({ nodes: [{ id }] })}
          className="text-gray-300 hover:text-red-500 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className="p-3 space-y-2">
        <p className="text-[9px] text-gray-500 leading-tight">📝 Sends a link to a custom form for the user to fill out.</p>
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <Loader2 size={12} className="animate-spin" /> Loading forms...
          </div>
        ) : (
          <select
            value={data.selectedForm || ""}
            onChange={(e) => updateForm(e.target.value)}
            className="w-full px-2 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          >
            <option value="">Select a form...</option>
            {forms.map((f: any) => (
              <option key={f._id} value={f._id}>
                {f.name}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
};

/* --- Delay Node --- */
const DelayNode = ({ data, id }: any) => {
  const { setNodes, deleteElements } = useReactFlow();
  const updateDelay = (val: string) => {
    const num = parseInt(val, 10);
    setNodes((nds: Node[]) => nds.map((n: Node) => (n.id === id ? { ...n, data: { ...n.data, delaySeconds: isNaN(num) ? 0 : num } } : n)));
  };
  return (
    <div className="w-72 bg-white border border-sky-200 shadow-lg rounded-2xl overflow-hidden group">
      <Handle type="target" position={Position.Left} className="!bg-sky-500 !w-3 !h-3 !border-2 !border-white" />
      <Handle type="source" position={Position.Right} id="delay-out" className="!bg-sky-500 !w-3 !h-3 !border-2 !border-white" />
      <div className="p-3 border-b border-gray-100 flex justify-between items-center bg-gradient-to-r from-sky-50 to-white">
        <div className="flex items-center gap-2 text-sky-700">
          <Clock size={14} />
          <span className="text-xs font-bold uppercase tracking-wider">Delay Action</span>
        </div>
        <button
          onClick={() => deleteElements({ nodes: [{ id }] })}
          className="text-gray-300 hover:text-red-500 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className="p-3 space-y-2">
        <p className="text-[9px] text-gray-500 leading-tight">⏱️ Pauses the workflow for the specified duration before sending the next connected node.</p>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min="1"
            value={data.delaySeconds || 10}
            onChange={(e) => updateDelay(e.target.value)}
            className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-400 transition-all"
          />
          <span className="text-xs font-semibold text-gray-600">seconds</span>
        </div>
      </div>
    </div>
  );
};

/* --- Appointment Booking Node --- */
// Palette icon classes are built dynamically; keep them visible to Tailwind: bg-cyan-100 text-cyan-600
const APPT_PRESETS = ["Test Drive", "Dental Appointment", "Consultation", "Salon Booking", "Site Visit", "Demo Call"];
const APPT_DEFAULT_SERVICE = "Test Drive";
const APPT_DEFAULT_MESSAGE = "Hi {name}! Let's book your {service} 📅";
const APPT_LEGACY_MESSAGES = ["Let's book your test drive! 🚗", "Hi {name}! Let's book your test drive 🚗"];
const APPT_DEFAULT_CONFIRM = "✅ Your {service} is booked for *{date}* at *{time}*. We look forward to seeing you, {name}!";

// Output handles of the Book Appointment node. "appt-out" keeps its old id so saved flows still work.
const APPT_OUTCOMES = [
  { handle: "appt-out", label: "✅ Books an appointment", color: "#06b6d4", box: "border-cyan-100 bg-cyan-50 text-cyan-800" },
  { handle: "appt-resched", label: "🔄 Changes the time", color: "#f59e0b", box: "border-amber-100 bg-amber-50 text-amber-800" },
  { handle: "appt-cancel", label: "❌ Cancels it", color: "#f43f5e", box: "border-rose-100 bg-rose-50 text-rose-800" },
];

const AppointmentNode = ({ data, id }: any) => {
  const { setNodes, deleteElements } = useReactFlow();
  const [showMore, setShowMore] = useState(false);
  const update = (patch: any) => {
    setNodes((nds: Node[]) => nds.map((n: Node) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)));
  };
  const mode = data.bookingMode === "menu" ? "menu" : "ai";
  const service = (data.serviceName ?? APPT_DEFAULT_SERVICE) || "";
  const askDob = data.askDob !== false;
  const fill = (t: string) =>
    t.replace(/\{service\}/g, service.trim() || "appointment").replace(/\{name\}/g, "Ravi").replace(/\{date\}/g, "Sat, 06 Dec").replace(/\{time\}/g, "11:00 AM");
  const opening = fill((data.message || "").trim() || `Let's book your {service}! 📅`);
  const inputCls =
    "nodrag w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-400";

  return (
    <div className="w-80 bg-white border border-cyan-200 shadow-lg rounded-2xl overflow-hidden group">
      <Handle type="target" position={Position.Left} className="!bg-cyan-500 !w-3 !h-3 !border-2 !border-white" />
      <div className="p-3 border-b border-gray-100 flex justify-between items-start bg-gradient-to-r from-cyan-50 to-white">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-cyan-700">
            <CalendarClock size={13} />
            <span className="text-[10px] font-bold uppercase tracking-wider">Book Appointment</span>
          </div>
          <p className="mt-0.5 truncate text-sm font-bold text-gray-900">{service.trim() || "Untitled service"}</p>
        </div>
        <button
          onClick={() => deleteElements({ nodes: [{ id }] })}
          className="text-gray-300 hover:text-red-500 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <div className="p-3 space-y-2.5">
        {/* Service name */}
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-gray-500">What is being booked?</label>
          <input
            value={service}
            maxLength={60}
            onChange={(e) => update({ serviceName: e.target.value })}
            placeholder="e.g. Test Drive, Dental Appointment"
            className={inputCls}
          />
          <div className="nodrag mt-1.5 flex flex-wrap gap-1">
            {APPT_PRESETS.map((p) => (
              <button
                key={p}
                onClick={() => update({ serviceName: p })}
                className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold transition ${
                  service === p ? "border-cyan-500 bg-cyan-500 text-white" : "border-gray-200 bg-white text-gray-500 hover:border-cyan-300 hover:text-cyan-700"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <p className="mt-1 text-[9px] leading-tight text-gray-400">
            Used in every WhatsApp message as <code>{"{service}"}</code>, and saved on the booking.
          </p>
        </div>

        {/* Mode */}
        <div className="nodrag grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1">
          {[
            { v: "ai", label: "✨ Smart chat" },
            { v: "menu", label: "📋 Simple menu" },
          ].map((o) => (
            <button
              key={o.v}
              onClick={() => update({ bookingMode: o.v })}
              className={`rounded-lg px-2 py-1 text-[10px] font-bold transition ${
                mode === o.v ? "bg-white text-cyan-700 shadow-sm" : "text-gray-500 hover:text-gray-700"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
        <p className="text-[9px] text-gray-500 leading-tight">
          {mode === "ai"
            ? "Asks \"When are you free?\" and understands replies like \"tomorrow evening\", \"sat 11am\" or \"kal shaam\". Suggests free slots, confirms, and handles reschedule & cancel."
            : "Sends a list of free dates, then a list of free times."}{" "}
          Busy days and full slots are never offered.
        </p>

        {/* Opening line */}
        <div>
          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-gray-500">Opening message</label>
          <textarea
            rows={2}
            value={data.message || ""}
            onChange={(e) => update({ message: e.target.value })}
            placeholder={APPT_DEFAULT_MESSAGE}
            className={`${inputCls} resize-none`}
          />
        </div>

        {/* Live preview */}
        <div className="rounded-xl bg-[#e5ddd5] p-2">
          <div className="ml-auto max-w-[92%] rounded-lg rounded-tr-none bg-[#dcf8c6] px-2.5 py-1.5 text-[11px] leading-snug text-gray-800 shadow-sm whitespace-pre-line">
            {opening}
            {mode === "ai" ? "\n\nWhen are you free? You can say things like tomorrow evening, Saturday 11am or next week." : "\n\nPlease choose a date:"}
          </div>
          <p className="mt-1 text-center text-[8px] text-gray-500">Preview: what the customer sees ({"{name}"} shown as Ravi)</p>
        </div>

        {/* Options */}
        <label className="nodrag flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-gray-100 px-2.5 py-2 text-[11px] text-gray-700">
          <span>🎂 Ask date of birth (customer can skip)</span>
          <input type="checkbox" checked={askDob} onChange={(e) => update({ askDob: e.target.checked })} className="h-3.5 w-3.5 accent-cyan-600" />
        </label>

        <button onClick={() => setShowMore(!showMore)} className="nodrag flex w-full items-center justify-between text-[10px] font-bold text-cyan-700">
          <span>Custom confirmation message</span>
          <ChevronDown size={12} className={`transition ${showMore ? "rotate-180" : ""}`} />
        </button>
        {showMore && (
          <div className="space-y-1">
            <textarea
              rows={3}
              value={data.confirmationMessage || ""}
              onChange={(e) => update({ confirmationMessage: e.target.value })}
              placeholder={APPT_DEFAULT_CONFIRM}
              className={`${inputCls} resize-none text-xs`}
            />
            <p className="text-[9px] leading-tight text-gray-400">
              Leave empty to use the one from the Appointments settings. Placeholders: {"{name} {service} {date} {time}"}
            </p>
          </div>
        )}

        {/* Outcomes: each one has its own output handle */}
        <div className="border-t border-gray-100 pt-2">
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-gray-500">When the customer…</p>
          <div className="space-y-1">
            {APPT_OUTCOMES.map((o) => (
              <div key={o.handle} className={`relative rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${o.box}`}>
                {o.label}
                <Handle
                  type="source"
                  position={Position.Right}
                  id={o.handle}
                  style={{ background: o.color, right: -18 }}
                  className="!w-3 !h-3 !border-2 !border-white"
                />
              </div>
            ))}
          </div>
          <p className="mt-1 text-[9px] leading-tight text-gray-400">
            Connect a Tag node (and/or a next step) to each one. Cancel and change-time also work from the buttons under the booking message.
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-gray-100 pt-2">
          <a href="/appointments" target="_blank" className="text-[10px] font-semibold text-cyan-700 hover:underline">
            Hours & busy days →
          </a>
        </div>
      </div>
    </div>
  );
};

/* --- Inactivity Node --- */
const InactivityNode = ({ data, id }: any) => {
  const { setNodes, deleteElements } = useReactFlow();
  const updateNode = (newData: any) => {
    setNodes((nds: Node[]) => nds.map((n: Node) => (n.id === id ? { ...n, data: { ...n.data, ...newData } } : n)));
  };
  return (
    <div className="w-72 bg-white border border-fuchsia-200 shadow-lg rounded-2xl overflow-hidden group">
      <div className="p-3 border-b border-gray-100 flex justify-between items-center bg-gradient-to-r from-fuchsia-50 to-white">
        <div className="flex items-center gap-2 text-fuchsia-700">
          <Hourglass size={14} />
          <span className="text-xs font-bold uppercase tracking-wider">Inactivity Timer</span>
        </div>
        <button
          onClick={() => deleteElements({ nodes: [{ id }] })}
          className="text-gray-300 hover:text-red-500 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className="p-3 space-y-3">
        <p className="text-[9px] text-gray-500 leading-tight bg-fuchsia-50 p-2 rounded-md border border-fuchsia-100">
          ⚠️ <strong>Auto-pilot:</strong> Do NOT connect this node. If added to the canvas, it activates automatically when the user doesn&apos;t click a button for the set time.
        </p>
        <textarea
          value={data.message}
          onChange={(e) => updateNode({ message: e.target.value })}
          placeholder="Message to send if user is inactive..."
          rows={3}
          className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-fuchsia-500/20 focus:border-fuchsia-400 transition-all resize-none"
        />
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Time (Sec)</label>
            <input
              type="number"
              min="1"
              value={data.delaySeconds || 30}
              onChange={(e) => updateNode({ delaySeconds: parseInt(e.target.value, 10) || 30 })}
              className="w-full px-3 py-1.5 mt-1 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-fuchsia-500/20 transition-all"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Repeat Count</label>
            <input
              type="number"
              min="1"
              max="5"
              value={data.repeatCount || 1}
              onChange={(e) => updateNode({ repeatCount: parseInt(e.target.value, 10) || 1 })}
              className="w-full px-3 py-1.5 mt-1 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-fuchsia-500/20 transition-all"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

/* --- Message Node --- */
const MessageNode = ({ data, id }: any) => {
  const { setNodes, deleteElements } = useReactFlow();
  const social = useSocialChannel();
  const [showLibrary, setShowLibrary] = useState(false);
  const [libraryItems, setLibraryItems] = useState<any[]>([]);
  const updateNode = (newData: any) => {
    setNodes((nds: Node[]) => nds.map((n: Node) => (n.id === id ? { ...n, data: { ...n.data, ...newData } } : n)));
  };
  const handleMsgChange = (msg: string) => updateNode({ message: msg });
  const addButton = () => {
    const newBtn: Button = { id: uid(), label: "", nextStepId: null };
    updateNode({ buttons: [...data.buttons, newBtn] });
  };
  const removeButton = (btnId: string) => {
    updateNode({ buttons: data.buttons.filter((b: Button) => b.id !== btnId) });
  };
  const handleButtonLabelChange = (btnId: string, label: string) => {
    updateNode({ buttons: data.buttons.map((b: Button) => (b.id === btnId ? { ...b, label } : b)) });
  };
  const isListMode = data.buttons && data.buttons.length > 3;
  const charLimit = isListMode ? 24 : 20;
  const maxSizes: Record<string, number> = {
    image: 2 * 1024 * 1024,
    video: 10 * 1024 * 1024,
    audio: 10 * 1024 * 1024,
    document: 20 * 1024 * 1024,
  };
  const allowedTypes: Record<string, string[]> = {
    image: ["image/jpeg", "image/png", "image/webp"],
    video: ["video/mp4", "video/3gpp"],
    audio: ["audio/mpeg", "audio/aac", "audio/ogg", "audio/amr"],
    document: ["application/pdf", "text/plain", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  };
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await uploadMediaFile(file);
  };
  const uploadMediaFile = async (file: File) => {
    let mediaType: "image" | "video" | "document" | "audio" = "document";
    if (file.type.startsWith("image")) mediaType = "image";
    if (file.type.startsWith("video")) mediaType = "video";
    if (file.type.startsWith("audio")) mediaType = "audio";
    if (!allowedTypes[mediaType]?.includes(file.type)) {
      alert(`Invalid format for ${mediaType}.`);
      return;
    }
    if (file.size > maxSizes[mediaType]) {
      alert(`Too large. Max ${maxSizes[mediaType] / (1024 * 1024)}MB.`);
      return;
    }
    updateNode({ mediaUrl: "UPLOADING...", mediaType });
    const formData = new FormData();
    formData.append("file", file);
    try {
      // Facebook and Instagram need a file they can open, not one in WhatsApp's library
      if (social) {
        const res = await fetch("/api/meta/media", { method: "POST", body: formData });
        const d = await res.json().catch(() => ({}));
        if (!res.ok || !d.url) throw new Error(d.error || "Upload failed");
        return updateNode({ mediaUrl: d.url, mediaType });
      }
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const text = await res.text();
      if (!res.ok) throw new Error(text || "Upload failed");
      const resData = JSON.parse(text);
      if (resData.success && resData.url) {
        updateNode({ mediaUrl: resData.url, mediaType });
      } else {
        throw new Error(resData.error || "Unknown error");
      }
    } catch (err: any) {
      alert("Upload failed: " + err.message);
      updateNode({ mediaUrl: null, mediaType: null });
    }
  };
  const openLibrary = async () => {
    setShowLibrary(true);
    setLibraryItems([]);
    try {
      const res = await fetch("/api/media");
      const text = await res.text();
      if (!res.ok) {
        setShowLibrary(false);
        return;
      }
      const d = JSON.parse(text);
      if (d.media) setLibraryItems(d.media);
    } catch {
      setShowLibrary(false);
    }
  };
  const ytEmbedUrl = data.mediaType === "link" && data.mediaUrl ? getYouTubeEmbedUrl(data.mediaUrl) : null;

  return (
    <div className="w-72 bg-white border border-gray-200 shadow-lg rounded-2xl overflow-hidden group">
      <Handle type="target" position={Position.Left} className="!bg-emerald-500 !w-3 !h-3 !border-2 !border-white" />
      <div className="p-3 border-b border-gray-100 flex justify-between items-center bg-gradient-to-r from-emerald-50 to-white">
        <div className="flex items-center gap-2 text-emerald-700">
          <MessageSquare size={14} />
          <span className="text-xs font-bold uppercase tracking-wider">Message Step</span>
        </div>
        <div className="flex items-center gap-2">
          {isListMode && (
            <span className="flex items-center gap-1 px-2 py-0.5 bg-purple-100 border border-purple-300 rounded-full text-[9px] font-bold text-purple-700">
              <List size={9} /> List Mode
            </span>
          )}
          <button
            onClick={() => deleteElements({ nodes: [{ id }] })}
            className="text-gray-300 hover:text-red-500 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      {isListMode && (
        <div className="px-3 py-2 bg-purple-50 border-b border-purple-100">
          <p className="text-[9px] text-purple-700 leading-tight flex items-start gap-1.5">
            <List size={10} className="shrink-0 mt-0.5" />
            <span>
              <strong>{data.buttons.length} buttons</strong> → List Menu. Max <strong>24 chars</strong>.
            </span>
          </p>
        </div>
      )}
      {data.mediaUrl && (
        <div
          className="relative border-b border-gray-100 cursor-pointer group/media bg-gray-50 p-2"
          onClick={() => updateNode({ mediaUrl: null, mediaType: null })}
          title="Click to remove"
        >
          {data.mediaUrl.startsWith("http") || data.mediaType === "link" ? (
            <>
              {data.mediaType === "image" && <img src={data.mediaUrl} alt="" className="w-full h-32 object-cover" />}
              {data.mediaType === "video" && <video src={data.mediaUrl} className="w-full h-32 object-cover" controls />}
              {data.mediaType === "audio" && <audio src={data.mediaUrl} controls className="w-full mt-2" />}
              {data.mediaType === "document" && (
                <div className="flex items-center gap-2 w-full p-2">
                  <FileText size={24} className="text-red-500" />
                  <span className="text-xs text-gray-600 truncate">Document</span>
                </div>
              )}
              {data.mediaType === "link" &&
                (ytEmbedUrl ? (
                  <div className="relative">
                    <iframe src={ytEmbedUrl} className="w-full aspect-video rounded-md pointer-events-none" frameBorder="0" allowFullScreen></iframe>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 w-full p-2 border border-gray-200 rounded-lg bg-white shadow-sm">
                    <img src={`https://www.google.com/s2/favicons?domain=${data.mediaUrl}&sz=64`} alt="" className="w-10 h-10 rounded-md bg-gray-50 border object-contain p-1" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-gray-800 truncate">Link</p>
                      <p className="text-[10px] text-gray-500 truncate">{data.mediaUrl}</p>
                    </div>
                    <LinkIcon size={16} className="text-blue-500 shrink-0" />
                  </div>
                ))}
            </>
          ) : (
            <div className="flex items-center gap-2 w-full p-2">
              {data.mediaUrl === "UPLOADING..." ? <Loader2 size={20} className="animate-spin text-gray-400" /> : <FileText size={24} className="text-emerald-500" />}
              <span className="text-xs text-gray-600 truncate">{data.mediaUrl === "UPLOADING..." ? "Uploading..." : `${data.mediaType?.toUpperCase()} Uploaded`}</span>
            </div>
          )}
          <div className="absolute top-1 right-1 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover/media:opacity-100 transition-opacity z-10">
            <X size={12} />
          </div>
        </div>
      )}
      <div className="p-3 space-y-3">
        {!data.mediaUrl && (
          <div className="border border-dashed border-gray-200 rounded-xl p-2 space-y-2">
            <select
              value={data.mediaType || ""}
              onChange={(e) => updateNode({ mediaType: e.target.value || null })}
              className="flex-1 w-full text-xs border border-gray-200 rounded-lg px-2 py-1.5 bg-white text-gray-600 focus:outline-none"
            >
              <option value="">No Media / Link</option>
              <option value="link">Link / Social Media</option>
              <option value="image">Image (2MB)</option>
              <option value="video">Video (10MB)</option>
              <option value="audio">Audio (10MB)</option>
              <option value="document">PDF / Doc (20MB)</option>
            </select>
            {data.mediaType && (
              <div className="space-y-2 relative">
                <div className="relative">
                  <LinkIcon size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder={data.mediaType === "link" ? "Paste URL" : "Paste Public URL"}
                    value={data.mediaUrl && data.mediaUrl !== "UPLOADING..." ? data.mediaUrl : ""}
                    onChange={(e) => updateNode({ mediaUrl: e.target.value })}
                    className="w-full pl-7 pr-2 py-1.5 text-xs border border-gray-200 rounded-lg focus:outline-none focus:border-blue-400"
                  />
                </div>
                {data.mediaType !== "link" && (
                  <div className="flex gap-2">
                    <label className="flex-1 flex items-center justify-center gap-1 py-1.5 border border-gray-200 rounded-lg cursor-pointer text-xs text-gray-600 hover:bg-gray-50">
                      <Upload size={12} /> Upload
                      <input type="file" className="hidden" onChange={handleFileUpload} />
                    </label>
                    <button onClick={openLibrary} hidden={!!social} className="flex-1 flex items-center justify-center gap-1 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-600 hover:bg-gray-50">
                      <Library size={12} /> Library
                    </button>
                    <GoogleDriveButton
                      onPick={uploadMediaFile}
                      label="Drive"
                      className="flex-1 flex items-center justify-center gap-1 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-600 hover:bg-gray-50"
                    />
                  </div>
                )}
                {showLibrary && (
                  <div className="absolute z-10 mt-1 w-full max-h-48 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg">
                    <div className="sticky top-0 bg-white p-1 border-b border-gray-100 flex justify-between items-center">
                      <span className="text-[10px] font-bold text-gray-500 px-1">Select Media</span>
                      <button onClick={() => setShowLibrary(false)} className="text-gray-400 hover:text-red-500 p-0.5">
                        <X size={10} />
                      </button>
                    </div>
                    {libraryItems.length === 0 && <div className="p-2 text-[10px] text-gray-400 text-center">No media.</div>}
                    {libraryItems.map((item) => (
                      <div
                        key={item._id}
                        className="p-1.5 text-[11px] hover:bg-blue-50 cursor-pointer flex items-center gap-2 border-b border-gray-50"
                        onClick={() => {
                          updateNode({ mediaUrl: item.mediaId, mediaType: item.type });
                          setShowLibrary(false);
                        }}
                      >
                        <FileText size={12} className="text-gray-400 shrink-0" />
                        <span className="truncate text-gray-700">{item.filename}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        <textarea
          value={data.message}
          onChange={(e) => handleMsgChange(e.target.value)}
          placeholder="Type auto-reply message..."
          rows={3}
          className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 transition-all resize-none"
        />
        {isListMode && (
          <div className="space-y-1">
            <div className="relative">
              <List size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-purple-500" />
              <input
                value={data.listButtonText || ""}
                onChange={(e) => updateNode({ listButtonText: e.target.value })}
                placeholder="List button text"
                maxLength={20}
                className="w-full pl-8 pr-2 py-2 text-xs border border-purple-200 rounded-lg focus:outline-none focus:border-purple-400 shadow-sm bg-purple-50/50 text-gray-800 placeholder:text-purple-300"
              />
            </div>
          </div>
        )}
        <div className="space-y-2 relative">
          {data.buttons.map((btn: Button) => (
            <div
              key={btn.id}
              className={`border rounded-xl p-2.5 space-y-1 group/btn relative ${
                isListMode ? "bg-purple-50/50 border-purple-200" : "bg-blue-50/50 border-blue-200"
              }`}
            >
              <Handle
                type="source"
                position={Position.Right}
                id={btn.id}
                style={{ top: "50%", right: "-12px" }}
                className={`!w-3 !h-3 !border-2 !border-white ${isListMode ? "!bg-purple-500" : "!bg-blue-500"}`}
              />
              <div className="flex items-center gap-2">
                <MousePointerClick size={14} className={isListMode ? "text-purple-500" : "text-blue-500"} style={{ flexShrink: 0 }} />
                <input
                  value={btn.label}
                  onChange={(e) => handleButtonLabelChange(btn.id, e.target.value)}
                  placeholder={isListMode ? "List item text" : "Button Text"}
                  maxLength={charLimit}
                  className={`flex-1 min-w-0 bg-white border rounded-lg px-2 py-1.5 text-xs text-gray-800 focus:outline-none shadow-sm ${
                    isListMode ? "border-purple-200 focus:border-purple-400" : "border-blue-200 focus:border-blue-400"
                  }`}
                />
                <span className={`text-[9px] font-mono shrink-0 ${btn.label.length > charLimit ? "text-red-500" : "text-gray-300"}`}>
                  {btn.label.length}/{charLimit}
                </span>
                <button onClick={() => removeButton(btn.id)} className="opacity-0 group-hover/btn:opacity-100 text-gray-400 hover:text-red-500 transition-colors shrink-0">
                  <X size={14} />
                </button>
              </div>
            </div>
          ))}
          <button
            onClick={addButton}
            className={`w-full py-2 border border-dashed rounded-xl text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
              isListMode ? "border-purple-300 text-purple-500 hover:bg-purple-50 bg-purple-50/30" : "border-blue-300 text-blue-500 hover:bg-blue-50 bg-blue-50/30"
            }`}
          >
            <Plus size={12} /> Add Button {isListMode ? "(List Item)" : ""}
          </button>
        </div>
      </div>
    </div>
  );
};

/* --- URL Action Node --- */
const URLActionNode = ({ data, id }: any) => {
  const { setNodes, deleteElements } = useReactFlow();
  const updateNode = (newData: any) => {
    setNodes((nds: Node[]) => nds.map((n: Node) => (n.id === id ? { ...n, data: { ...n.data, ...newData } } : n)));
  };
  return (
    <div className="w-72 bg-white border border-purple-200 shadow-lg rounded-2xl overflow-hidden group">
      <Handle type="target" position={Position.Left} className="!bg-purple-500 !w-3 !h-3 !border-2 !border-white" />
      <Handle type="source" position={Position.Right} id="url-out" className="!bg-purple-500 !w-3 !h-3 !border-2 !border-white" />
      <div className="p-3 border-b border-gray-100 flex justify-between items-center bg-gradient-to-r from-purple-50 to-white">
        <div className="flex items-center gap-2 text-purple-700">
          <LinkIcon size={14} />
          <span className="text-xs font-bold uppercase tracking-wider">URL Action</span>
        </div>
        <button
          onClick={() => deleteElements({ nodes: [{ id }] })}
          className="text-gray-300 hover:text-red-500 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className="p-3 space-y-3">
        <textarea
          value={data.message}
          onChange={(e) => updateNode({ message: e.target.value })}
          placeholder="Message above button..."
          rows={2}
          className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-400 transition-all resize-none"
        />
        <div className="space-y-2">
          <div className="relative">
            <MousePointerClick size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-purple-500" />
            <input
              value={data.urlLabel || ""}
              onChange={(e) => updateNode({ urlLabel: e.target.value })}
              placeholder="Button Text"
              className="w-full pl-8 pr-2 py-1.5 text-xs border border-purple-200 rounded-lg focus:outline-none focus:border-purple-400 shadow-sm bg-white text-gray-800"
            />
          </div>
          <div className="relative">
            <LinkIcon size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-purple-500" />
            <input
              value={data.url || ""}
              onChange={(e) => updateNode({ url: e.target.value })}
              placeholder="https://example.com"
              className="w-full pl-8 pr-2 py-1.5 text-xs border border-purple-200 rounded-lg focus:outline-none focus:border-purple-400 shadow-sm bg-white text-gray-800"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

/* --- Call Action Node --- */
const CallActionNode = ({ data, id }: any) => {
  const { setNodes, deleteElements } = useReactFlow();
  const updateNode = (newData: any) => {
    setNodes((nds: Node[]) => nds.map((n: Node) => (n.id === id ? { ...n, data: { ...n.data, ...newData } } : n)));
  };

  const handlePhoneChange = (val: string) => {
    let formatted = val;
    // Enforce the + prefix automatically
    if (formatted && !formatted.startsWith("+")) {
      formatted = "+" + formatted.replace(/\+/g, ""); // Remove any other + signs
    }
    updateNode({ phoneNumber: formatted });
  };

  return (
    <div className="w-72 bg-white border border-rose-200 shadow-lg rounded-2xl overflow-hidden group">
      <Handle type="target" position={Position.Left} className="!bg-rose-500 !w-3 !h-3 !border-2 !border-white" />
      <Handle type="source" position={Position.Right} id="call-out" className="!bg-rose-500 !w-3 !h-3 !border-2 !border-white" />
      <div className="p-3 border-b border-gray-100 flex justify-between items-center bg-gradient-to-r from-rose-50 to-white">
        <div className="flex items-center gap-2 text-rose-700">
          <PhoneCall size={14} />
          <span className="text-xs font-bold uppercase tracking-wider">Call Action</span>
        </div>
        <button
          onClick={() => deleteElements({ nodes: [{ id }] })}
          className="text-gray-300 hover:text-red-500 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className="p-3 space-y-3">
        <textarea
          value={data.message}
          onChange={(e) => updateNode({ message: e.target.value })}
          placeholder="Message above button..."
          rows={2}
          className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-400 transition-all resize-none"
        />
        <div className="space-y-2">
          <div className="relative">
            <MousePointerClick size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-rose-500" />
            <input
              value={data.urlLabel || ""}
              onChange={(e) => updateNode({ urlLabel: e.target.value })}
              placeholder="Button Text (e.g. Call Now)"
              className="w-full pl-8 pr-2 py-1.5 text-xs border border-rose-200 rounded-lg focus:outline-none focus:border-rose-400 shadow-sm bg-white text-gray-800"
            />
          </div>
          <div className="relative">
            <PhoneCall size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-rose-500" />
            <input
              value={data.phoneNumber || ""}
              onChange={(e) => handlePhoneChange(e.target.value)}
              placeholder="+911234567890"
              className="w-full pl-8 pr-2 py-1.5 text-xs border border-rose-200 rounded-lg focus:outline-none focus:border-rose-400 shadow-sm bg-white text-gray-800"
            />
          </div>
          <p className="text-[9px] text-rose-500/80 mt-1">Must include country code (e.g. +91).</p>
        </div>
      </div>
    </div>
  );
};

const nodeTypes = {
  trigger: TriggerNode,
  message: MessageNode,
  url_action: URLActionNode,
  call_action: CallActionNode,
  tag_node: TagNode,
  opt_in_node: OptOutNode, // Mapped to renamed component
  form_node: FormNode,
  delay_node: DelayNode,
  appointment_node: AppointmentNode,
  inactivity_node: InactivityNode,
  ...actionNodeTypes,
};

/* ============================================================================
   5. FLOW CANVAS COMPONENT
   ============================================================================ */
function FlowCanvas({
  initialData,
  editId,
  onSave,
  onCancel,
  wabaNumbers,
  selectedWabaNumberId,
  onWabaNumberChange,
  allWorkflows,
}: {
  initialData: Workflow;
  editId: string | null;
  allWorkflows: Workflow[];
  onSave: (wf: any) => void;
  onCancel: () => void;
  wabaNumbers: WabaNumber[];
  selectedWabaNumberId: string | null;
  onWabaNumberChange: (id: string | null) => void;
}) {
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [testing, setTesting] = useState(false);
  const [wfName, setWfName] = useState(initialData.name && initialData.name !== "Untitled Workflow" ? initialData.name : "");

  // Full-screen editor: Esc exits, and the page behind it stops scrolling.
  useEffect(() => {
    if (!isFullScreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsFullScreen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.classList.add("ac-editor-fullscreen");
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.classList.remove("ac-editor-fullscreen");
      window.removeEventListener("keydown", onKey);
    };
  }, [isFullScreen]);
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const { screenToFlowPosition, fitView } = useReactFlow();
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  const [numberDropdownOpen, setNumberDropdownOpen] = useState(false);
  const numberDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        numberDropdownRef.current &&
        e.target instanceof globalThis.Node &&
        !numberDropdownRef.current.contains(e.target)
      ) {
        setNumberDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  /** On Instagram and Facebook only the steps that work there are offered */
  const usable = (type: string) => !isSocialChannel(selectedWabaNumberId) || SOCIAL_STEPS.includes(type);
  const skipped = isSocialChannel(selectedWabaNumberId) ? nodes.filter((n) => n.type !== "trigger" && !SOCIAL_STEPS.includes(n.type || "message")).length : 0;

  const selectedNumberName = selectedWabaNumberId
    ? wabaNumbers.find((n) => n.phoneNumberId === selectedWabaNumberId)?.name || selectedWabaNumberId
    : null;

  useEffect(() => {
    const initNodes: Node[] = [];
    const initEdges: Edge[] = [];
    const initTriggers = initialData.triggers || [{ keyword: "", matchMode: "contains" }];
    const isAnyMessage = initTriggers.length === 1 && initTriggers[0].keyword === "*";
    initNodes.push({
      id: "trigger-node",
      type: "trigger",
      position: { x: -250, y: 100 },
      data: { triggers: initTriggers, triggerMode: isAnyMessage ? "any" : "keywords", triggerType: initialData.triggerType || "message", comment: initialData.comment || emptyComment() },
      draggable: true,
    });

    Object.values(initialData.steps || {}).forEach((step: any) => {
      initNodes.push({
        id: step.id,
        type: step.stepType || "message",
        position: step.position || { x: Math.random() * 400, y: Math.random() * 400 },
        data: {
          message:
            step.stepType === "appointment_node" && APPT_LEGACY_MESSAGES.includes((step.message || "").trim())
              ? APPT_DEFAULT_MESSAGE
              : step.message,
          buttons: step.buttons || [],
          mediaUrl: step.mediaUrl || null,
          mediaType: step.mediaType || null,
          urlLabel: step.urlLabel,
          url: step.url,
          phoneNumber: step.phoneNumber,
          selectedTag: step.selectedTag || null,
          selectedForm: step.selectedForm || null,
          listButtonText: step.listButtonText || "",
          delaySeconds: step.delaySeconds || (step.stepType === "inactivity_node" ? 30 : 10),
          repeatCount: step.repeatCount || 1,
          bookingMode: step.bookingMode || "ai",
          serviceName: step.serviceName,
          askDob: step.askDob,
          confirmationMessage: step.confirmationMessage || "",
          ...(actionDef(step.stepType) ? { config: step.config || actionDef(step.stepType)!.defaultConfig() } : {}),
        },
        draggable: true,
      });
    });

    // ✅ Load main root edge
    if (initialData.rootStepId) {
      initEdges.push({
        id: uid(),
        source: "trigger-node",
        target: initialData.rootStepId,
        animated: true,
        type: "default",
        markerEnd: { type: MarkerType.ArrowClosed, color: "#10b981" },
        style: { stroke: "#10b981", strokeWidth: 2 },
      });

      // ✅ Load extra trigger actions (Tag/Opt-out from trigger)
      const rootStepData = initialData.steps[initialData.rootStepId];
      if (rootStepData?.triggerActions) {
        rootStepData.triggerActions.forEach((action: any) => {
          const isTag = initialData.steps[action.stepId]?.stepType === "tag_node";
          const color = isTag ? "#6366f1" : "#f97316"; // indigo for tag, orange for optout
          initEdges.push({
            id: uid(),
            source: "trigger-node",
            target: action.stepId,
            animated: true,
            type: "default",
            markerEnd: { type: MarkerType.ArrowClosed, color },
            style: { stroke: color, strokeWidth: 2 },
          });
        });
      }
    }

    Object.values(initialData.steps || {}).forEach((step: any) => {
      if (step.buttons) {
        step.buttons.forEach((btn: any) => {
          if (btn.nextStepId)
            initEdges.push({
              id: uid(),
              source: step.id,
              sourceHandle: btn.id,
              target: btn.nextStepId,
              animated: true,
              type: "default",
              markerEnd: { type: MarkerType.ArrowClosed, color: "#3b82f6" },
              style: { stroke: "#3b82f6", strokeWidth: 2 },
            });
          if (btn.tagNodeId)
            initEdges.push({
              id: uid(),
              source: step.id,
              sourceHandle: btn.id,
              target: btn.tagNodeId,
              animated: true,
              type: "default",
              markerEnd: { type: MarkerType.ArrowClosed, color: "#6366f1" },
              style: { stroke: "#6366f1", strokeWidth: 2 },
            });
          if (btn.optInNodeId)
            initEdges.push({
              id: uid(),
              source: step.id,
              sourceHandle: btn.id,
              target: btn.optInNodeId,
              animated: true,
              type: "default",
              markerEnd: { type: MarkerType.ArrowClosed, color: "#f97316" },
              style: { stroke: "#f97316", strokeWidth: 2 },
            });
        });
      }
      if (step.stepType === "delay_node" && step.nextStepId) {
        initEdges.push({
          id: uid(),
          source: step.id,
          sourceHandle: "delay-out",
          target: step.nextStepId,
          animated: true,
          type: "default",
          markerEnd: { type: MarkerType.ArrowClosed, color: "#0ea5e9" },
          style: { stroke: "#0ea5e9", strokeWidth: 2 },
        });
      }
      if (step.stepType === "appointment_node") {
        const links: [string, string | null | undefined][] = [
          ["appt-out", step.nextStepId],
          ["appt-out", step.bookedTagStepId],
          ["appt-resched", step.rescheduledStepId],
          ["appt-resched", step.rescheduledTagStepId],
          ["appt-cancel", step.cancelledStepId],
          ["appt-cancel", step.cancelledTagStepId],
        ];
        links.forEach(([handle, target]) => {
          if (!target || !initialData.steps[target]) return;
          const isTag = initialData.steps[target].stepType === "tag_node";
          const color = isTag ? "#6366f1" : APPT_OUTCOMES.find((o) => o.handle === handle)!.color;
          initEdges.push({
            id: uid(),
            source: step.id,
            sourceHandle: handle,
            target,
            animated: true,
            type: "default",
            markerEnd: { type: MarkerType.ArrowClosed, color },
            style: { stroke: color, strokeWidth: 2 },
          });
        });
      }
      if (step.stepType === "url_action" && step.nextStepId) {
        initEdges.push({
          id: uid(),
          source: step.id,
          sourceHandle: "url-out",
          target: step.nextStepId,
          animated: true,
          type: "default",
          markerEnd: { type: MarkerType.ArrowClosed, color: "#a855f7" },
          style: { stroke: "#a855f7", strokeWidth: 2 },
        });
      }
      if (step.stepType === "call_action" && step.nextStepId) {
        initEdges.push({
          id: uid(),
          source: step.id,
          sourceHandle: "call-out",
          target: step.nextStepId,
          animated: true,
          type: "default",
          markerEnd: { type: MarkerType.ArrowClosed, color: "#f43f5e" },
          style: { stroke: "#f43f5e", strokeWidth: 2 },
        });
      }
      // Logic & action steps: one edge per target of each exit
      if (actionDef(step.stepType) && step.outputs) {
        Object.entries(step.outputs as Record<string, string[]>).forEach(([handle, targets]) => {
          (Array.isArray(targets) ? targets : [targets]).forEach((target) => {
            if (!target || !initialData.steps[target]) return;
            const isTag = initialData.steps[target].stepType === "tag_node";
            const color = isTag ? "#6366f1" : actionHandleColor(step.stepType, handle) || "#3b82f6";
            initEdges.push({
              id: uid(),
              source: step.id,
              sourceHandle: handle,
              target,
              animated: true,
              type: "default",
              markerEnd: { type: MarkerType.ArrowClosed, color },
              style: { stroke: color, strokeWidth: 2 },
            });
          });
        });
      }
      // ✅ Removed tag_node and opt_in_node nextStepId initialization since they have no output handles
    });
    setNodes(initNodes);
    setEdges(initEdges);
  }, [initialData]);

  const onConnect = useCallback(
    (params: Connection) => {
      const { source, target, sourceHandle, targetHandle } = params;
      if (!source || !target) return;

      const getEdgeCategory = (type: string | undefined) => {
        if (type === "tag_node") return "tag";
        if (type === "opt_in_node") return "opt_in";
        return "flow";
      };

      const targetNode = nodes.find((n) => n.id === target);
      const targetCategory = getEdgeCategory(targetNode?.type);

      const createEdge = (strokeColor: string): Edge => ({
        id: uid(),
        source,
        target,
        sourceHandle: sourceHandle ?? undefined,
        targetHandle: targetHandle ?? undefined,
        type: "default",
        animated: true, // ✅ Ensure animation is active
        style: { stroke: strokeColor, strokeWidth: 2 },
      });

      if (source === "trigger-node") {
        setEdges((eds) => {
          let filteredEdges = eds;

          // If connecting a MAIN flow node, remove other MAIN flow nodes from trigger
          if (targetCategory === "flow") {
            filteredEdges = eds.filter((e) => {
              if (e.source === "trigger-node") {
                const existingTarget = nodes.find((n) => n.id === e.target);
                return getEdgeCategory(existingTarget?.type) !== "flow"; // Keep actions
              }
              return true;
            });
          } else {
            // If connecting an action, just prevent exact duplicates
            filteredEdges = eds.filter((e) => !(e.source === "trigger-node" && e.target === target));
          }

          return filteredEdges.concat(createEdge("#10b981"));
        });
      } else {
        setEdges((eds) => {
          const filtered = eds.filter((e) => {
            if (e.source === source && e.sourceHandle === sourceHandle) {
              const existingTarget = nodes.find((n) => n.id === e.target);
              return getEdgeCategory(existingTarget?.type) !== targetCategory;
            }
            return true;
          });

          let strokeColor = "#3b82f6";
          if (targetCategory === "tag") strokeColor = "#6366f1";
          if (targetCategory === "opt_in") strokeColor = "#f97316";
          if (sourceHandle === "delay-out") strokeColor = "#0ea5e9";
          if (targetCategory !== "tag") {
            const outcome = APPT_OUTCOMES.find((o) => o.handle === sourceHandle);
            if (outcome) strokeColor = outcome.color;
          }
          if (sourceHandle === "url-out") strokeColor = "#a855f7";
          if (sourceHandle === "call-out") strokeColor = "#f43f5e";
          if (sourceHandle === "tag-out") strokeColor = "#6366f1";
          if (sourceHandle === "optin-out") strokeColor = "#f97316";
          if (targetCategory === "flow") {
            const actionColor = actionHandleColor(nodes.find((n) => n.id === source)?.type, sourceHandle);
            if (actionColor) strokeColor = actionColor;
          }

          return [createEdge(strokeColor), ...filtered];
        });
      }
    },
    [nodes, setEdges]
  );

  const onEdgeDoubleClick = useCallback((event: React.MouseEvent, edge: Edge) => {
    event.stopPropagation();
    setEdges((eds) => eds.filter((e) => e.id !== edge.id));
  }, [setEdges]);

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const type = event.dataTransfer.getData("application/reactflow");
      if (!type) return;
      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      let newData: any = { message: "" };
      if (type === "message") newData = { message: "", buttons: [], mediaUrl: null, mediaType: null, listButtonText: "Menu" };
      if (type === "url_action") newData = { message: "Tap below to open the link.", urlLabel: "Open Link", url: "" };
      if (type === "call_action") newData = { message: "Tap below to call us.", urlLabel: "Call Now", phoneNumber: "" };
      if (type === "tag_node") newData = { selectedTag: "" };
      if (type === "opt_in_node") newData = {};
      if (type === "form_node") newData = { selectedForm: "" };
      if (type === "delay_node") newData = { delaySeconds: 10 };
      if (type === "appointment_node") newData = { serviceName: APPT_DEFAULT_SERVICE, message: APPT_DEFAULT_MESSAGE, bookingMode: "ai", askDob: true, confirmationMessage: "" };
      if (type === "inactivity_node") newData = { message: "Hey! We noticed you haven't responded. Are you still there? 🙂", delaySeconds: 30, repeatCount: 1 };
      if (actionDef(type)) newData = { config: actionDef(type)!.defaultConfig() };
      setNodes((nds) => nds.concat({ id: uid(), type, position, data: newData }));
    },
    [screenToFlowPosition, setNodes]
  );

  const handleQuickAdd = (type: string) => {
    const wrapper = reactFlowWrapper.current;
    if (!wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    const position = screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    let newData: any = { message: "" };
    if (type === "message") newData = { message: "", buttons: [], mediaUrl: null, mediaType: null, listButtonText: "Menu" };
    if (type === "url_action") newData = { message: "Tap below to open the link.", urlLabel: "Open Link", url: "" };
    if (type === "call_action") newData = { message: "Tap below to call us.", urlLabel: "Call Now", phoneNumber: "" };
    if (type === "tag_node") newData = { selectedTag: "" };
    if (type === "opt_in_node") newData = {};
    if (type === "form_node") newData = { selectedForm: "" };
    if (type === "delay_node") newData = { delaySeconds: 10 };
    if (type === "appointment_node") newData = { serviceName: APPT_DEFAULT_SERVICE, message: APPT_DEFAULT_MESSAGE, bookingMode: "ai", askDob: true, confirmationMessage: "" };
    if (type === "inactivity_node") newData = { message: "Hey! We noticed you haven't responded. Are you still there? 🙂", delaySeconds: 30, repeatCount: 1 };
    if (actionDef(type)) newData = { config: actionDef(type)!.defaultConfig() };
    setNodes((nds) => nds.concat({ id: uid(), type, position, data: newData }));
  };

  /** Puts all steps in order from left to right and shows the whole workflow */
  const formatLayout = () => {
    if (locked) return;
    const at = tidy(
      nodes.map((n) => ({ id: n.id, width: n.width || 280, height: n.height || 220 })),
      edges, "trigger-node",
      (id) => (nodes.find((n) => n.id === id)?.data?.buttons || []).map((b: Button) => b.id),
    );
    setNodes((nds) => nds.map((n) => (at[n.id] ? { ...n, position: at[n.id] } : n)));
    // After the new places are drawn
    setTimeout(() => fitView({ padding: 0.15, duration: 300, maxZoom: 1 }), 60);
  };

  /** Locked: look, move around and test, but change nothing. Remembered for each saved workflow on this computer. */
  const lockKey = editId ? `ac-flow-lock:${editId}` : "";
  const [locked, setLocked] = useState(() => { try { return !!lockKey && localStorage.getItem(lockKey) === "1"; } catch { return false; } });
  // Mouse and keyboard don't reach the boxes of a locked workflow
  useEffect(() => { reactFlowWrapper.current?.querySelectorAll<HTMLElement>(".react-flow__node > *").forEach((el) => { if (el.inert !== locked) el.inert = locked; }); }, [locked, nodes]);
  const toggleLock = () => {
    const next = !locked;
    setLocked(next);
    if (next) setNodes((nds) => nds.map((n) => (n.selected ? { ...n, selected: false } : n)));
    try { if (lockKey) { if (next) localStorage.setItem(lockKey, "1"); else localStorage.removeItem(lockKey); } } catch {}
  };

  /** The workflow as it is on the canvas now: for saving and for the test panel */
  const collect = () => {
    const triggers = nodes.find((n) => n.id === "trigger-node")?.data?.triggers || [];
    const cleanTriggers = triggers.filter((t: Trigger) => t.keyword.trim());
    const steps: Record<string, Step> = {};

    const triggerEdges = edges.filter((e) => e.source === "trigger-node");

    // ✅ Find the MAIN flow root step (Message, URL, Call, Form, Delay)
    const mainFlowEdge = triggerEdges.find((e) => {
      const t = nodes.find((n) => n.id === e.target);
      return t && ["message", "url_action", "call_action", "form_node", "delay_node", "appointment_node", ...ACTION_TYPES].includes(t.type || "");
    });
    const rootStepId = mainFlowEdge ? mainFlowEdge.target : null;

    // ✅ Gather extra action edges (Tag/Opt-out) from the trigger
    const triggerActions = triggerEdges
      .filter((e) => e.target !== rootStepId)
      .map((e) => ({ stepId: e.target, type: nodes.find((n) => n.id === e.target)?.type }));

    nodes
      .filter((n) => ["message", "url_action", "call_action", "tag_node", "opt_in_node", "form_node", "delay_node", "appointment_node", "inactivity_node", ...ACTION_TYPES].includes(n.type || ""))
      .forEach((n) => {
        const buttonsWithLinks = n.data.buttons
          ? n.data.buttons.map((btn: Button) => {
              const targetEdge = edges.find((e) => {
                if (e.source !== n.id || e.sourceHandle !== btn.id) return false;
                const targetNode = nodes.find((node) => node.id === e.target);
                return targetNode && targetNode.type !== "tag_node" && targetNode.type !== "opt_in_node";
              });
              const tagEdge = edges.find((e) => {
                if (e.source !== n.id || e.sourceHandle !== btn.id) return false;
                const targetNode = nodes.find((node) => node.id === e.target);
                return targetNode && targetNode.type === "tag_node";
              });
              const optInEdge = edges.find((e) => {
                if (e.source !== n.id || e.sourceHandle !== btn.id) return false;
                const targetNode = nodes.find((node) => node.id === e.target);
                return targetNode && targetNode.type === "opt_in_node";
              });
              const tagNode = tagEdge ? nodes.find((node) => node.id === tagEdge.target) : null;
              return {
                ...btn,
                nextStepId: targetEdge ? targetEdge.target : null,
                tagNodeId: tagNode ? tagNode.id : null,
                applyTagId: tagNode ? tagNode.data.selectedTag : null,
                optInNodeId: optInEdge ? optInEdge.target : null,
              };
            })
          : [];
        const stepType = n.type as any;
        const stepData: any = {
          id: n.id,
          stepType,
          message: n.data.message || "",
          buttons: buttonsWithLinks,
          position: n.position,
          mediaUrl: n.data.mediaUrl || null,
          mediaType: n.data.mediaType || null,
          urlLabel: n.data.urlLabel || "",
          url: n.data.url || "",
          phoneNumber: n.data.phoneNumber || "",
          selectedTag: n.data.selectedTag || null,
          selectedForm: n.data.selectedForm || null,
          listButtonText: n.data.listButtonText || "",
        };

        // ✅ Attach extra trigger actions to the root step for saving
        if (n.id === rootStepId) {
          stepData.triggerActions = triggerActions;
        }

        if (stepType === "delay_node") {
          const delayTargetEdge = edges.find((e) => e.source === n.id && e.sourceHandle === "delay-out");
          stepData.nextStepId = delayTargetEdge?.target || null;
          stepData.delaySeconds = n.data.delaySeconds || 10;
        }
        if (stepType === "appointment_node") {
          // Each outcome can lead to one next step and one Tag node.
          const outcome = (handle: string) => {
            const outs = edges.filter((e) => e.source === n.id && e.sourceHandle === handle);
            const typeOf = (e: Edge) => nodes.find((node) => node.id === e.target)?.type;
            return {
              next: outs.find((e) => typeOf(e) && typeOf(e) !== "tag_node")?.target || null,
              tag: outs.find((e) => typeOf(e) === "tag_node")?.target || null,
            };
          };
          const booked = outcome("appt-out");
          const resched = outcome("appt-resched");
          const cancelled = outcome("appt-cancel");
          stepData.nextStepId = booked.next;
          stepData.bookedTagStepId = booked.tag;
          stepData.rescheduledStepId = resched.next;
          stepData.rescheduledTagStepId = resched.tag;
          stepData.cancelledStepId = cancelled.next;
          stepData.cancelledTagStepId = cancelled.tag;
          stepData.bookingMode = n.data.bookingMode === "menu" ? "menu" : "ai";
          stepData.serviceName = String(n.data.serviceName ?? APPT_DEFAULT_SERVICE).trim();
          stepData.askDob = n.data.askDob !== false;
          stepData.confirmationMessage = String(n.data.confirmationMessage || "").trim();
        }
        if (stepType === "url_action") {
          const urlTargetEdge = edges.find((e) => e.source === n.id && e.sourceHandle === "url-out");
          stepData.nextStepId = urlTargetEdge?.target || null;
        }
        if (stepType === "call_action") {
          const callTargetEdge = edges.find((e) => e.source === n.id && e.sourceHandle === "call-out");
          stepData.nextStepId = callTargetEdge?.target || null;
        }
        const def = actionDef(stepType);
        if (def) {
          stepData.config = n.data.config || def.defaultConfig();
          stepData.outputs = Object.fromEntries(
            def.outputs.map((o) => [o.handle, edges.filter((e) => e.source === n.id && e.sourceHandle === o.handle).map((e) => e.target)])
          );
        }
        // ✅ Removed logic for tag_node and opt_in_node nextStepId since they have no output handles
        if (stepType === "inactivity_node") {
          stepData.message = n.data.message || "Are you still there?";
          stepData.delaySeconds = n.data.delaySeconds || 30;
          stepData.repeatCount = n.data.repeatCount || 1;
        }
        steps[n.id] = stepData;
      });

    const start = nodes.find((n) => n.type === "trigger")?.data || {};
    const social = isSocialChannel(selectedWabaNumberId);
    return { triggers: cleanTriggers, rootStepId, steps, triggerType: social ? start.triggerType || "message" : "message", comment: social ? start.comment : undefined };
  };

  const handleSave = () => {
    const { rootStepId, ...wf } = collect();
    if (!wf.triggers.length || !rootStepId) {
      alert("Need at least one trigger and a valid main flow step (Message, URL, Call, Form, Delay, Book Appointment or a Logic/Action step).");
      return;
    }
    onSave({ _id: editId || "", name: wfName.trim(), ...wf, rootStepId, wabaPhoneNumberId: selectedWabaNumberId });
  };

  const flowForTest = () => {
    const { rootStepId, ...wf } = collect();
    if (!wf.triggers.length) return "Write a word in the Triggers box first, or choose Any Msg.";
    if (!rootStepId) return "Connect the Triggers box to the first step.";
    return { _id: editId || "", name: wfName, ...wf, rootStepId };
  };
  /** Marks the step the test is at */
  const markStep = useCallback((id: string) => {
    setNodes((nds) => nds.map((n) => { const className = n.id === id ? "ac-testing" : ""; return (n.className || "") === className ? n : { ...n, className }; }));
    if (id) fitView({ nodes: [{ id }], maxZoom: 0.8, padding: 0.3, duration: 250 });
  }, [setNodes, fitView]);

  return (
    <div
      className={`overflow-hidden flex flex-col transition-all duration-300 ease-in-out ${
        isFullScreen ? "fixed inset-0 z-[100] bg-white h-screen w-screen" : "bg-white rounded-2xl border border-gray-200 shadow-sm relative h-[80vh]"
      }`}
    >
      <div className="p-3 border-b border-gray-100 bg-white z-30 flex flex-wrap items-center justify-between gap-2 shadow-sm shrink-0">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${editId ? "bg-amber-100 text-amber-600" : "bg-emerald-100 text-emerald-600"}`}>
            <WorkflowIcon size={16} />
          </div>
          <input
            value={wfName}
            onChange={(e) => setWfName(e.target.value)}
            maxLength={80}
            placeholder={editId ? "Workflow name" : "Name this workflow…"}
            aria-label="Workflow name"
            className="w-40 sm:w-56 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-sm font-bold text-gray-900 placeholder:font-medium placeholder:text-gray-400 focus:border-emerald-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
          />

          <div className="flex items-center gap-2 ml-2" ref={numberDropdownRef}>
            {wabaNumbers.length > 0 ? (
              <div className="relative">
                <button
                  onClick={() => setNumberDropdownOpen(!numberDropdownOpen)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-sky-50 border border-sky-200 rounded-lg text-xs hover:bg-sky-100 transition-colors"
                >
                  <ChannelIcon id={selectedWabaNumberId} className="text-sky-600" />
                  <span className="text-sky-700 font-semibold">{selectedNumberName || "Select Number"}</span>
                  <ChevronDown size={12} className="text-sky-400 shrink-0" />
                </button>

                {numberDropdownOpen && (
                  <div className="absolute top-full left-0 mt-1 w-64 max-h-[60vh] overflow-y-auto bg-white border border-gray-200 rounded-xl shadow-lg z-50">
                    {wabaNumbers.map((num) => (
                      <button
                        key={num.phoneNumberId}
                        onClick={() => {
                          onWabaNumberChange(num.phoneNumberId);
                          setNumberDropdownOpen(false);
                          // A new Instagram or Facebook workflow mostly answers comments
                          if (num.social && !isSocialChannel(selectedWabaNumberId) && !editId?.match(/^[a-f\d]{24}$/i))
                            setNodes((nds) => nds.map((n) => (n.type === "trigger" ? { ...n, data: { ...n.data, triggerType: "comment" } } : n)));
                        }}
                        className={`w-full flex items-center gap-2 px-3 py-2.5 text-left text-xs transition-colors ${
                          selectedWabaNumberId === num.phoneNumberId ? "bg-sky-50 text-sky-700 font-semibold" : "text-gray-700 hover:bg-gray-50"
                        }`}
                      >
                        <ChannelIcon id={num.phoneNumberId} className={selectedWabaNumberId === num.phoneNumberId ? "text-sky-500" : "text-gray-400"} />
                        <span className="flex-1">{num.name}</span>
                        {selectedWabaNumberId === num.phoneNumberId && <Check size={12} className="text-sky-500" />}
                      </button>
                    ))}
                    {!wabaNumbers.some((n) => n.social) && (
                      <a href="/social/accounts" className="flex items-center gap-2 border-t border-gray-100 px-3 py-2 text-[11px] font-semibold text-pink-600 hover:bg-pink-50">
                        <ChannelIcon id="ig:" /> Connect Instagram or Facebook to answer comments
                      </a>
                    )}
                    {wabaNumbers.some((n) => n.telegram) ? (
                      <p className="border-t border-gray-100 bg-gray-50 px-3 py-2 text-[10.5px] leading-snug text-gray-500">
                        On Telegram, messages, photos/videos/files, buttons, link buttons, delays and Go To work. Steps that need a phone number (tags, forms, templates, sheets) are skipped.
                      </p>
                    ) : (
                      <a href="/telegram/settings" className="flex items-center gap-2 border-t border-gray-100 px-3 py-2 text-[11px] font-semibold text-[#229ED9] hover:bg-sky-50">
                        <TelegramIcon className="h-3 w-3" /> Connect Telegram to run workflows there
                      </a>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <span className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-600 font-semibold">
                <Phone size={12} /> No number connected
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => { if (testing) markStep(""); setTesting(!testing); }}
            aria-pressed={testing}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors ${testing ? "border-emerald-600 bg-emerald-600 text-white" : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"}`}
          >
            <FlaskConical size={14} /> Test
          </button>
          <button
            onClick={toggleLock}
            aria-pressed={locked}
            title={locked ? "Unlock to make changes" : "Lock, so nothing is changed by mistake"}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${locked ? "border-amber-500 bg-amber-100 text-amber-900" : "border-gray-200 text-gray-700 hover:bg-gray-100"}`}
          >
            {locked ? <Lock size={14} /> : <LockOpen size={14} />} {locked ? "Locked" : "Lock"}
          </button>
          <button
            onClick={formatLayout}
            disabled={locked}
            title="Put all steps in order"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100 rounded-lg transition-colors border border-gray-200 disabled:opacity-50"
          >
            <Layout size={14} /> Format
          </button>
          <button onClick={onCancel} className="px-3 py-1.5 text-xs font-medium text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors hidden sm:block">
            Cancel
          </button>
          <button
            onClick={() => setIsFullScreen(!isFullScreen)}
            title={isFullScreen ? "Exit full screen (Esc)" : "Full screen"}
            aria-label={isFullScreen ? "Exit full screen" : "Full screen"}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-500 hover:bg-gray-100 hover:text-gray-900 transition-colors border border-gray-200"
          >
            {isFullScreen ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>
        </div>
      </div>

      {skipped > 0 && (
        <p className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
          {skipped} step{skipped === 1 ? " needs" : "s need"} a phone number, so {skipped === 1 ? "it is" : "they are"} skipped on Instagram and Facebook.
        </p>
      )}

      {locked && <p className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900">This workflow is locked. You can look around and test it. Click “Locked” to change it.</p>}

      <div className="relative flex flex-col md:flex-row flex-1 overflow-hidden">
        <div className={`${testing || locked ? "hidden" : "flex md:block"} w-full md:w-48 border-b md:border-b-0 md:border-r border-gray-200 bg-gray-50 p-3 space-x-2 md:space-x-0 md:space-y-3 overflow-x-auto md:overflow-y-auto shrink-0`}>
          <div className="flex md:flex-col gap-2 pb-2 md:pb-0 w-full md:w-auto">
            <h3 className="hidden md:block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Nodes</h3>
            {[
              { type: "message", icon: MessageSquare, label: "Message", sub: "Send text/media", color: "emerald" },
              { type: "url_action", icon: LinkIcon, label: "URL Button", sub: "Open link", color: "purple" },
              { type: "call_action", icon: PhoneCall, label: "Call Action", sub: "Click to call", color: "rose" },
              { type: "delay_node", icon: Clock, label: "Delay", sub: "Wait X sec", color: "sky" },
              { type: "inactivity_node", icon: Hourglass, label: "Inactivity", sub: "No-reply timer", color: "fuchsia" },
              { type: "tag_node", icon: TagIcon, label: "Tag Action", sub: "Apply tag", color: "indigo" },
              { type: "opt_in_node", icon: UserMinus, label: "Opt-out", sub: "Save number", color: "orange" },
              { type: "form_node", icon: ClipboardList, label: "Form Action", sub: "Send form", color: "teal" },
              { type: "appointment_node", icon: CalendarClock, label: "Book Appointment", sub: "Pick date & slot", color: "cyan" },
            ].filter((n) => usable(n.type)).map(({ type, icon: Icon, label, sub, color }) => (
              <div
                key={type}
                onDragStart={(e) => e.dataTransfer.setData("application/reactflow", type)}
                onClick={() => handleQuickAdd(type)}
                draggable
                className="flex items-center gap-2 p-2.5 bg-white border border-gray-200 rounded-xl cursor-grab hover:shadow-sm transition-all shrink-0 w-40 md:w-full active:scale-95"
              >
                <div className={`w-8 h-8 rounded-lg bg-${color}-100 text-${color}-600 flex items-center justify-center shrink-0`}>
                  <Icon size={14} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-800">{label}</p>
                  <p className="text-[10px] text-gray-400">{sub}</p>
                </div>
              </div>
            ))}
            <h3 className="hidden md:block text-xs font-bold text-gray-500 uppercase tracking-wider mt-4 mb-2">Logic &amp; Actions</h3>
            {ACTION_NODE_DEFS.filter((n) => usable(n.type)).map(({ type, icon: Icon, label, sub, color }) => (
              <div
                key={type}
                onDragStart={(e) => e.dataTransfer.setData("application/reactflow", type)}
                onClick={() => handleQuickAdd(type)}
                draggable
                className="flex items-center gap-2 p-2.5 bg-white border border-gray-200 rounded-xl cursor-grab hover:shadow-sm transition-all shrink-0 w-40 md:w-full active:scale-95"
              >
                <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: color + "1f", color }}>
                  <Icon size={14} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-800">{label}</p>
                  <p className="text-[10px] text-gray-400">{sub}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div
          ref={reactFlowWrapper}
          className="flex-1 h-full w-full min-w-0 bg-gray-50/80 bg-dots"
        >
          <ChannelContext.Provider value={selectedWabaNumberId}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodesDraggable={!locked}
            nodesConnectable={!locked}
            elementsSelectable={!locked}
            nodesFocusable={!locked}
            edgesFocusable={!locked}
            edgesUpdatable={!locked}
            onDrop={locked ? undefined : onDrop}
            onDragOver={onDragOver}
            nodeTypes={nodeTypes}
            onEdgeDoubleClick={locked ? undefined : onEdgeDoubleClick}
            fitView
            minZoom={0.1}
            deleteKeyCode={locked ? null : ["Backspace", "Delete"]}
          >
            <Background gap={16} size={1} color="#e5e7eb" />
            <Controls showInteractive={false} fitViewOptions={{ padding: 0.15, duration: 300, maxZoom: 1 }} className="!bg-white !border !border-gray-200 !shadow-lg !rounded-lg">
              <ControlButton onClick={toggleLock} title={locked ? "Unlock" : "Lock"} aria-label={locked ? "Unlock the workflow" : "Lock the workflow"}>{locked ? <Lock /> : <LockOpen />}</ControlButton>
            </Controls>
            <MiniMap
              className="!bg-white !border !border-gray-200"
              nodeColor={(n) =>
                n.type === "trigger"
                  ? "#f59e0b"
                  : n.type === "url_action"
                  ? "#a855f7"
                  : n.type === "call_action"
                  ? "#f43f5e"
                  : n.type === "tag_node"
                  ? "#6366f1"
                  : n.type === "opt_in_node"
                  ? "#f97316"
                  : n.type === "form_node"
                  ? "#14b8a6"
                  : n.type === "delay_node"
                  ? "#0ea5e9"
                  : n.type === "inactivity_node"
                  ? "#d946ef"
                  : n.type === "appointment_node"
                  ? "#06b6d4"
                  : actionDef(n.type)
                  ? actionDef(n.type)!.color
                  : "#10b981"
              }
            />
          </ReactFlow>
          </ChannelContext.Provider>
        </div>
        {testing && <TestPanel getFlow={flowForTest} others={allWorkflows} onStep={markStep} onClose={() => { markStep(""); setTesting(false); }} />}
      </div>

      <div className={`absolute bottom-4 z-30 ${testing ? "hidden md:block md:right-[356px]" : "right-4"}`}>
        <button
          onClick={handleSave}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-white bg-emerald-500 hover:bg-emerald-600 active:bg-emerald-700 transition-all shadow-lg shadow-emerald-200 hover:shadow-xl hover:scale-105"
        >
          {editId ? "Update Workflow" : "Save Workflow"}
        </button>
      </div>
    </div>
  );
}

/* ============================================================================
   6. WRAPPER & CARD COMPONENTS
   ============================================================================ */

function WorkflowForm({
  editId,
  initialData,
  onSave,
  onCancel,
  wabaNumbers,
  selectedWabaNumberId,
  onWabaNumberChange,
  allWorkflows,
}: {
  editId: string | null;
  allWorkflows: Workflow[];
  initialData: Workflow;
  onSave: (wf: Workflow) => void;
  onCancel: () => void;
  wabaNumbers: WabaNumber[];
  selectedWabaNumberId: string | null;
  onWabaNumberChange: (id: string | null) => void;
}) {
  return (
    <ReactFlowProvider>
      <FlowCanvas
        initialData={initialData}
        editId={editId}
        onSave={onSave}
        onCancel={onCancel}
        wabaNumbers={wabaNumbers}
        selectedWabaNumberId={selectedWabaNumberId}
        onWabaNumberChange={onWabaNumberChange}
        allWorkflows={allWorkflows}
      />
    </ReactFlowProvider>
  );
}

function WorkflowCard({
  wf,
  onEdit,
  onDelete,
  onToggleActive,
  onExport,
  onCopy,
  onRename,
}: {
  wf: Workflow;
  onEdit: (wf: Workflow) => void;
  onDelete: (id: string) => void;
  onToggleActive: (id: string, currentActive: boolean) => void;
  onExport: (wf: Workflow) => void;
  onCopy: (wf: Workflow) => Promise<void>;
  onRename: (id: string, name: string) => Promise<boolean>;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copying, setCopying] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState("");
  const untitled = !wf.name || wf.name === "Untitled Workflow";
  const commitRename = async () => {
    const next = draftName.trim();
    if (!next || next === wf.name) return setRenaming(false);
    if (await onRename(wf._id, next)) setRenaming(false);
  };
  const rootStep = wf.steps[wf.rootStepId];
  const hasListMode = Object.values(wf.steps).some((s) => s.buttons && s.buttons.length > 3);
  const isActive = wf.active !== false;

  return (
    <div
      className={`group bg-white rounded-2xl border transition-all duration-200 overflow-hidden cursor-pointer ${
        isActive ? "border-gray-200 hover:border-emerald-200 hover:shadow-lg" : "border-gray-200 opacity-60 hover:opacity-100"
      }`}
      onClick={() => onEdit(wf)}
    >
      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="mb-2 flex items-center gap-2" onClick={(e) => renaming && e.stopPropagation()}>
              {renaming ? (
                <>
                  <input
                    autoFocus
                    value={draftName}
                    maxLength={80}
                    onChange={(e) => setDraftName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitRename();
                      if (e.key === "Escape") setRenaming(false);
                    }}
                    aria-label="Workflow name"
                    className="min-w-0 flex-1 rounded-lg border border-emerald-300 px-2.5 py-1 text-base font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                  <button onClick={commitRename} className="rounded-lg bg-emerald-500 p-1.5 text-white hover:bg-emerald-600" aria-label="Save name"><Check size={14} /></button>
                  <button onClick={() => setRenaming(false)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100" aria-label="Cancel rename"><X size={14} /></button>
                </>
              ) : (
                <>
                  <h3 className={`truncate text-base font-bold ${untitled ? "text-gray-400 italic" : "text-gray-900"}`}>{untitled ? "Untitled workflow" : wf.name}</h3>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setDraftName(untitled ? "" : wf.name || "");
                      setRenaming(true);
                    }}
                    title="Rename"
                    aria-label="Rename workflow"
                    className="rounded-lg p-1 text-gray-300 hover:bg-gray-100 hover:text-gray-700 md:opacity-0 md:group-hover:opacity-100 transition-opacity"
                  >
                    <Pencil size={13} />
                  </button>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 mb-3 flex-wrap">
              <span className="text-[11px] text-amber-700 font-bold uppercase tracking-wider mr-1">{wf.triggerType === "comment" ? "Comment has:" : "Triggers:"}</span>
              {wf.triggers.map((t, i) => (
                <span
                  key={i}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold ${
                    t.matchMode === "exact" ? "bg-purple-50 border-purple-200 text-purple-700" : "bg-amber-50 border-amber-200 text-amber-700"
                  }`}
                >
                  {t.matchMode === "exact" ? <Crosshair size={10} /> : <Zap size={10} />}
                  {t.keyword === "*" ? (wf.triggerType === "comment" ? "Any text" : "Any Message") : t.keyword}
                </span>
              ))}
              {!isActive && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold bg-gray-100 border-gray-200 text-gray-500">
                  <Pause size={10} /> Inactive
                </span>
              )}
              {wf.wabaPhoneNumberId && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold bg-sky-50 border-sky-200 text-sky-700">
                  <ChannelIcon id={wf.wabaPhoneNumberId} size={10} /> {wf.wabaPhoneNumber || wf.wabaPhoneNumberId}
                </span>
              )}
            </div>
            {rootStep && (
              <div className="space-y-2">
                <div className="flex items-start gap-2">
                  <MessageSquare size={14} className="text-emerald-500 mt-0.5 shrink-0" />
                  <p className="text-sm text-gray-700 leading-relaxed line-clamp-2">{rootStep.message || "No message set"}</p>
                </div>
                <div className="flex flex-wrap gap-2 mt-1">
                  {rootStep.mediaUrl && (
                    <span className="px-2 py-0.5 bg-gray-100 border border-gray-200 rounded-full text-[10px] font-semibold text-gray-600 flex items-center gap-1 capitalize">
                      {rootStep.mediaType === "link" ? <LinkIcon size={8} /> : <FileText size={8} />} {rootStep.mediaType}
                    </span>
                  )}
                  {rootStep.buttons.length > 3 && (
                    <span className="px-2 py-0.5 bg-purple-100 border border-purple-200 rounded-full text-[10px] font-semibold text-purple-700 flex items-center gap-1">
                      <List size={8} /> List ({rootStep.buttons.length})
                    </span>
                  )}
                  {rootStep.buttons.length <= 3 &&
                    rootStep.buttons.map((b) => (
                      <span key={b.id} className="px-2 py-0.5 bg-blue-50 border border-blue-200 rounded-full text-[10px] font-semibold text-blue-700 flex items-center gap-1">
                        <MousePointerClick size={8} /> {b.label || "Button"}
                      </span>
                    ))}
                </div>
              </div>
            )}
            {isSocialChannel(wf.wabaPhoneNumberId) && !!wf.social?.lastAt && (
              <p className="mt-2 text-xs text-gray-500">
                Ran {wf.social.runs || 0} time{wf.social.runs === 1 ? "" : "s"}
                {wf.social.lastError && <span className="mt-1 block rounded-lg bg-red-50 px-2.5 py-1.5 text-red-700">Last problem: {wf.social.lastError}</span>}
              </p>
            )}
            {hasListMode && (
              <p className="text-[10px] text-purple-600 mt-2 flex items-center gap-1">
                <List size={10} /> Contains List Menu steps
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
            {confirmDelete ? (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => {
                    onDelete(wf._id);
                    setConfirmDelete(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-red-500 text-white text-xs font-semibold hover:bg-red-600"
                >
                  Confirm
                </button>
                <button onClick={() => setConfirmDelete(false)} className="px-2.5 py-1 rounded-lg bg-gray-100 text-gray-600 text-xs font-semibold hover:bg-gray-200">
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => onToggleActive(wf._id, isActive)}
                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors ${
                    isActive ? "text-emerald-600 hover:bg-gray-50" : "text-gray-400 hover:text-emerald-600 hover:bg-emerald-50"
                  }`}
                  title={isActive ? "Deactivate" : "Activate"}
                >
                  {isActive ? <Pause size={14} /> : <Zap size={14} />}
                </button>
                <button
                  onClick={async () => { setCopying(true); await onCopy(wf); setCopying(false); }}
                  disabled={copying}
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 transition-colors"
                  title="Copy this workflow"
                  aria-label="Copy this workflow"
                >
                  {copying ? <Loader2 size={14} className="animate-spin" /> : <CopyIcon size={14} />}
                </button>
                <button
                  onClick={() => onExport(wf)}
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-gray-400 hover:text-sky-600 hover:bg-sky-50 transition-colors"
                  title="Download as JSON"
                >
                  <Download size={14} />
                </button>
                <button onClick={() => setConfirmDelete(true)} className="w-8 h-8 rounded-xl flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors">
                  <Trash2 size={14} />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   7. MAIN HOME PAGE COMPONENT
   ============================================================================ */
export default function Home() {
  const { data: session, status } = useSession();
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [editId, setEditId] = useState<string | null>(null);
  const [editData, setEditData] = useState<Workflow | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const [workflowLimit, setWorkflowLimit] = useState<any>(null);
  const [wabaNumbers, setWabaNumbers] = useState<WabaNumber[]>([]);
  const [selectedWabaNumberId, setSelectedWabaNumberId] = useState<string | null>(null);

  const [loaded, setLoaded] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 6;

  const isLimitActive = workflowLimit && workflowLimit.limit.period !== "unlimited" && workflowLimit.limit.max !== -1;
  const usagePercent = isLimitActive ? Math.min(100, Math.round(((workflowLimit?.usage?.count || 0) / workflowLimit.limit.max) * 100)) : 0;
  const isAtLimit = isLimitActive && !workflowLimit.allowed;

  const showToast = (message: string, type: "success" | "error" = "success") => setToast({ message, type });

  const getEmptyWorkflow = useCallback((): Workflow => {
    const rootId = uid();
    return {
      _id: "new",
      triggers: [{ keyword: "", matchMode: "contains" }],
      steps: { [rootId]: { id: rootId, stepType: "message", message: "", buttons: [], mediaUrl: null, mediaType: null, listButtonText: "" } },
      rootStepId: rootId,
    };
  }, []);

  const normalizeWorkflow = (wf: any): Workflow => {
    const base =
      wf.steps && wf.rootStepId
        ? wf
        : (() => {
            const rootId = uid();
            const actions = wf.actions || [];
            return {
              ...wf,
              steps: { [rootId]: { id: rootId, stepType: "message", message: actions[0]?.message || "", buttons: [], mediaUrl: null, mediaType: null, listButtonText: "" } },
              rootStepId: rootId,
            };
          })();
    return {
      ...base,
      active: base.active !== false,
      wabaPhoneNumberId: base.wabaPhoneNumberId || null,
      wabaPhoneNumber: base.wabaPhoneNumber || null,
      triggers: (base.triggers || [{ keyword: "" }]).map((t: any) =>
        typeof t === "string" ? { keyword: t, matchMode: "contains" } : { keyword: t.keyword, matchMode: t.matchMode || "contains" }
      ),
    };
  };

  const load = async () => {
    try {
      const [wfRes, limitsRes, numbersRes, tgRes, metaRes] = await Promise.all([
        fetch("/api/workflow"),
        fetch("/api/user/limits?resource=workflows"),
        fetch("/api/user/numbers"),
        fetch("/api/telegram/bot").catch(() => null),
        fetch("/api/meta/status").catch(() => null),
      ]);
      if (wfRes.status === 401) {
        window.location.href = "/";
        return;
      }
      const data = await wfRes.json();
      setWorkflows((data.workflows || []).map(normalizeWorkflow));

      if (limitsRes.ok) {
        const limitsData = await limitsRes.json();
        if (limitsData.success) {
          setWorkflowLimit({
            limit: { max: limitsData.limit, period: limitsData.period },
            usage: { count: limitsData.currentUsage || 0, resetAt: null },
            remaining: limitsData.remaining,
            allowed: limitsData.allowed,
          });
        }
      }

      const list: WabaNumber[] = [];
      if (numbersRes.ok) {
        const numbersData = await numbersRes.json();
        if (numbersData.success && numbersData.numbers?.length > 0) list.push(...numbersData.numbers);
      }
      // The Telegram bot is offered as one more channel
      if (tgRes?.ok) {
        const tg = await tgRes.json().catch(() => null);
        if (tg?.connected && tg.bot?.botId) list.push({ phoneNumberId: `tg:${tg.bot.botId}`, name: `Telegram · @${tg.bot.username}`, telegram: true });
      }
      // Facebook Pages and Instagram accounts too
      if (metaRes?.ok) {
        const meta = await metaRes.json().catch(() => null);
        for (const a of meta?.accounts || [])
          if (a.enabled) list.push({ phoneNumberId: socialChannelId(a.platform, a.id), name: a.platform === "instagram" ? `Instagram · @${a.username || a.name}` : `Facebook · ${a.name}`, social: true });
      }
      if (list.length > 0) {
        setWabaNumbers(list);
        const defaultNum = firstNumber(list);
        setSelectedWabaNumberId(defaultNum.phoneNumberId);
      }
    } catch {
      showToast("Failed to load workflows", "error");
    }
  };

  useEffect(() => {
    if (status === "authenticated") load().finally(() => setLoaded(true));
    else if (status === "unauthenticated") window.location.href = "/";
  }, [status]);

  /** Ready to use: the customer writes "complaint" or "help", answers two questions, and gets a ticket number */
  const ticketWorkflow = (): Workflow => {
    const id = uid();
    return {
      _id: "new", name: "Raise a ticket", rootStepId: id,
      triggers: ["complaint", "problem", "ticket", "help"].map((keyword) => ({ keyword, matchMode: "contains" as const })),
      steps: {
        [id]: {
          id, stepType: "ticket_node", position: { x: 160, y: 60 }, outputs: {},
          config: { ...actionDef("ticket_node")!.defaultConfig(), title: "{{answer1}}: {{answer2}}", questions: [{ text: "What do you need help with?", choices: "Repair\nMy order\nPayment\nSomething else" }, { text: "Please tell us what happened. You can also send a photo.", choices: "" }] },
        } as any,
      },
    };
  };

  const startCreating = (ready?: Workflow) => {
    if (isAtLimit) {
      showToast("Workflow limit reached.", "error");
      return;
    }
    setEditId("new");
    setEditData(ready || getEmptyWorkflow());
    if (wabaNumbers.length > 0) {
      const defaultNum = firstNumber(wabaNumbers);
      setSelectedWabaNumberId(defaultNum.phoneNumberId);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const readyDone = useRef(false);
  useEffect(() => {
    if (!loaded || readyDone.current || new URLSearchParams(window.location.search).get("new") !== "ticket") return;
    const t = setTimeout(() => {
      readyDone.current = true;
      window.history.replaceState(null, "", "/workflows");
      startCreating(ticketWorkflow());
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page is loaded
  }, [loaded]);

  const save = async (wfData: any) => {
    try {
      const payload = { name: wfData.name || "", triggers: wfData.triggers, triggerType: wfData.triggerType, comment: wfData.comment, steps: wfData.steps, rootStepId: wfData.rootStepId, wabaPhoneNumberId: wfData.wabaPhoneNumberId || selectedWabaNumberId };
      if (editId && editId !== "new") {
        const res = await fetch("/api/workflow", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editId, ...payload }) });
        if (res.ok) showToast("Workflow updated!");
        else {
          const d = await res.json();
          throw new Error(d.message || "Update failed");
        }
      } else {
        const res = await fetch("/api/workflow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        const data = await res.json();
        if (res.status === 429 && data.limitExceeded) {
          showToast(data.message, "error");
          return;
        }
        if (!res.ok) throw new Error(data.message || "Creation failed");
        showToast("Workflow created!");
      }
      setEditId(null);
      setEditData(null);
      setCurrentPage(1);
      load();
    } catch (err: any) {
      showToast(err.message || "Something went wrong", "error");
    }
  };

  const rename = async (id: string, name: string) => {
    try {
      const res = await fetch("/api/workflow", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, name }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || d.success === false) throw new Error(d.message || "Rename failed");
      setWorkflows((list) => list.map((w) => (w._id === id ? { ...w, name: d.wf?.name || name } : w)));
      showToast("Workflow renamed");
      return true;
    } catch (err: any) {
      showToast(err.message || "Rename failed", "error");
      return false;
    }
  };

  const remove = async (id: string) => {
    try {
      await fetch(`/api/workflow/${id}`, { method: "DELETE" });
      setWorkflows((prev) => prev.filter((wf) => wf._id !== id));
      showToast("Deleted");
      load();
    } catch {
      showToast("Delete failed", "error");
    }
  };

  const toggleActive = async (id: string, currentActive: boolean) => {
    try {
      setWorkflows((prev) => prev.map((wf) => (wf._id === id ? { ...wf, active: !currentActive } : wf)));
      const res = await fetch("/api/workflow", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, active: !currentActive }) });
      if (!res.ok) throw new Error("Failed");
      showToast(`Workflow ${currentActive ? "Deactivated" : "Activated"}`);
      load();
    } catch {
      showToast("Failed to toggle", "error");
      load();
    }
  };

  // ==========================================
  // JSON EXPORT / IMPORT
  // Account-specific fields (_id, wabaPhoneNumberId) are left out of the
  // export; an import is linked to the currently selected WABA number.
  // ==========================================
  const importInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);

  const exportWorkflow = async (wf: Workflow) => {
    // Embed the tags & forms this workflow uses, so the import can recreate
    // them in any account.
    const stepList = Object.values(wf.steps || {});
    const tagIds = new Set<string>();
    const formIds = new Set<string>();
    stepList.forEach((s) => {
      if (s.selectedTag) tagIds.add(s.selectedTag);
      if (s.selectedForm) formIds.add(s.selectedForm);
      (s.buttons || []).forEach((b) => b.applyTagId && tagIds.add(b.applyTagId));
    });

    let tags: any[] = [];
    let forms: any[] = [];
    try {
      const [tagsRes, formsRes] = await Promise.all([
        tagIds.size ? fetch("/api/tags").then((r) => r.json()) : Promise.resolve({ tags: [] }),
        formIds.size ? fetch("/api/forms").then((r) => r.json()) : Promise.resolve({ forms: [] }),
      ]);
      tags = (tagsRes.tags || []).filter((t: any) => tagIds.has(String(t._id))).map((t: any) => ({ _id: t._id, name: t.name }));
      forms = (formsRes.forms || [])
        .filter((f: any) => formIds.has(String(f._id)))
        .map((f: any) => ({ _id: f._id, name: f.name, fields: f.fields, completionMessage: f.completionMessage, abandonmentMessage: f.abandonmentMessage }));
    } catch {
      showToast("Couldn't include tags/forms in the export", "error");
    }

    const data = {
      type: "allchat-workflow",
      version: 2,
      exportedAt: new Date().toISOString(),
      name: wf.name || "",
      triggers: wf.triggers,
      ...(wf.triggerType === "comment" ? { triggerType: wf.triggerType, comment: { ...wf.comment, posts: [] } } : {}),
      rootStepId: wf.rootStepId,
      steps: wf.steps,
      active: wf.active !== false,
      resources: { tags, forms },
    };
    const firstKeyword = wf.triggers.find((t) => t.keyword)?.keyword || "workflow";
    const safeName = (firstKeyword === "*" ? "any-message" : firstKeyword).replace(/[^a-z0-9-_]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "workflow";
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `workflow-${safeName}-${wf._id.slice(-6)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const copyWorkflow = async (wf: Workflow) => {
    if (isAtLimit) return showToast("Workflow limit reached.", "error");
    try {
      const res = await fetch("/api/workflow/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ copyOf: wf._id }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "The workflow could not be copied");
      showToast("Copied. The copy is switched off until you activate it.");
      setCurrentPage(1);
      await load();
    } catch (err: any) {
      showToast(err.message, "error");
    }
  };

  const importWorkflow = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file
    if (!file) return;

    if (isAtLimit) {
      showToast("Workflow limit reached.", "error");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast("File too large (max 5MB).", "error");
      return;
    }

    setImporting(true);
    try {
      let parsed: any;
      try {
        parsed = JSON.parse(await file.text());
      } catch {
        throw new Error("Invalid JSON file");
      }

      const wf = normalizeWorkflow(parsed);
      const triggers = (wf.triggers || []).filter((t) => typeof t.keyword === "string" && t.keyword.trim() !== "");
      if (triggers.length === 0) throw new Error("File has no valid triggers");
      if (!wf.steps || typeof wf.steps !== "object" || !wf.rootStepId || !wf.steps[wf.rootStepId]) {
        throw new Error("File has no valid root step");
      }

      // Server regenerates step/button IDs and remaps tags/forms to this account
      const res = await fetch("/api/workflow/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: typeof parsed.name === "string" ? parsed.name : "",
          triggers,
          triggerType: parsed.triggerType,
          comment: parsed.comment,
          steps: wf.steps,
          rootStepId: wf.rootStepId,
          active: parsed.active !== false,
          resources: parsed.resources || {},
          wabaPhoneNumberId: selectedWabaNumberId,
        }),
      });
      const data = await res.json();
      if (res.status === 429 && data.limitExceeded) {
        showToast(data.message, "error");
        return;
      }
      if (!res.ok) throw new Error(data.message || "Import failed");

      if (data.unresolved > 0) {
        showToast(`Workflow imported, but ${data.unresolved} tag/form reference(s) couldn't be found — please reselect them in the editor.`, "error");
      } else {
        showToast("Workflow imported!");
      }
      setCurrentPage(1);
      load();
    } catch (err: any) {
      showToast(err.message || "Import failed", "error");
    } finally {
      setImporting(false);
    }
  };

  const edit = (wf: Workflow) => {
    setEditId(wf._id);
    setEditData(wf);
    if (wf.wabaPhoneNumberId) {
      setSelectedWabaNumberId(wf.wabaPhoneNumberId);
    } else if (wabaNumbers.length > 0) {
      const defaultNum = firstNumber(wabaNumbers);
      setSelectedWabaNumberId(defaultNum.phoneNumberId);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEdit = () => {
    setEditId(null);
    setEditData(null);
  };

  const filteredWorkflows = workflows.filter(
    (wf) =>
      (wf.name || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
      wf.triggers.some((t) => t.keyword?.toLowerCase().includes(searchQuery.toLowerCase())) ||
      Object.values(wf.steps).some((s) => s.message?.toLowerCase().includes(searchQuery.toLowerCase()))
  ).reverse();

  const totalPages = Math.max(1, Math.ceil(filteredWorkflows.length / ITEMS_PER_PAGE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedWorkflows = filteredWorkflows.slice((safeCurrentPage - 1) * ITEMS_PER_PAGE, safeCurrentPage * ITEMS_PER_PAGE);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  if (status === "loading") {
    return (
      <PageLoader />
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <style jsx global>{`
        @keyframes slide-in {
          from {
            opacity: 0;
            transform: translateY(-12px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-slide-in {
          animation: slide-in 0.3s ease-out;
        }
        .bg-dots {
          background-image: radial-gradient(#d1d5db 1px, transparent 1px);
          background-size: 24px 24px;
        }
        .react-flow__handle {
          transition: all 0.2s;
        }
        .react-flow__handle:hover {
          transform: scale(1.2);
        }
      `}</style>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      <Sidebar />
      <main className="ml-0 md:ml-64 min-h-screen flex flex-col">
        <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
          <PageHeader
            icon={GitBranch}
            title="Workflows"
            description="Drag, drop and connect nodes to automate your conversations."
            actions={<>
                {workflowLimit && (
                  <div
                    className={`hidden sm:flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold shrink-0 ${
                      isAtLimit
                        ? "bg-red-50 border-red-200 text-red-700"
                        : usagePercent >= 80
                        ? "bg-amber-50 border-amber-200 text-amber-700"
                        : isLimitActive
                        ? "bg-white border-slate-200 text-slate-600"
                        : "bg-emerald-50 border-emerald-200 text-emerald-600"
                    }`}
                  >
                    {isLimitActive ? (
                      <>
                        <Gauge size={14} /> {workflowLimit.usage.count}/{workflowLimit.limit.max}
                      </>
                    ) : (
                      <>
                        <InfinityIcon size={14} /> Unlimited
                      </>
                    )}
                  </div>
                )}
                <input ref={importInputRef} type="file" accept=".json,application/json" className="hidden" onChange={importWorkflow} />
                <button
                  onClick={() => importInputRef.current?.click()}
                  disabled={isAtLimit || importing}
                  title="Import a workflow from a .json file"
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-emerald-200 hover:bg-emerald-50/50 hover:text-emerald-700 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {importing ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} Import JSON
                </button>
                <button
                  onClick={() => startCreating(ticketWorkflow())}
                  disabled={isAtLimit}
                  title="Opens a ready workflow that asks the customer and makes a ticket"
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-violet-200 bg-white px-4 py-2.5 text-sm font-semibold text-violet-800 hover:bg-violet-50 disabled:opacity-50"
                >
                  <TicketCheck size={16} /> Ticket workflow
                </button>
                <button
                  onClick={() => startCreating()}
                  disabled={isAtLimit}
                  className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 shadow-sm whitespace-nowrap ${
                    isAtLimit ? "bg-slate-400 text-white cursor-not-allowed" : "bg-emerald-500 text-white hover:bg-emerald-600"
                  }`}
                >
                  {isAtLimit ? <AlertTriangle size={16} /> : <Plus size={16} />} {isAtLimit ? "Limit Reached" : "Create Workflow"}
                </button>
            </>}
          >
                <div className="relative w-full sm:max-w-md">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-300">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                  </span>
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search workflows…"
                    className="w-full pl-9 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 transition-all"
                  />
                </div>
          </PageHeader>

            {isLimitActive && (
              <div
                className={`rounded-xl p-3 flex items-center gap-3 text-sm border ${
                  isAtLimit
                    ? "bg-red-50 border-red-200 text-red-700"
                    : usagePercent >= 80
                    ? "bg-amber-50 border-amber-200 text-amber-700"
                    : "bg-blue-50 border-blue-200 text-blue-600"
                }`}
              >
                {isAtLimit ? <AlertTriangle size={16} className="shrink-0" /> : <Gauge size={16} className="shrink-0" />}
                <div className="flex-1">
                  <span className="font-bold">{isAtLimit ? "Limit reached!" : "Usage"}</span>
                  <span className="ml-2 opacity-80">
                    {workflowLimit?.usage.count} of {workflowLimit?.limit.max} workflows
                  </span>
                </div>
                <div className="w-24 h-2 bg-white/60 rounded-full overflow-hidden shrink-0">
                  <div
                    className={`h-full rounded-full transition-all ${isAtLimit ? "bg-red-500" : usagePercent >= 80 ? "bg-amber-500" : "bg-emerald-500"}`}
                    style={{ width: `${usagePercent}%` }}
                  />
                </div>
                <span className="text-xs font-bold shrink-0">{usagePercent}%</span>
              </div>
            )}

          {editId !== null && (
            <WorkflowForm
              key={editId}
              editId={editId === "new" ? null : editId}
              initialData={editData || getEmptyWorkflow()}
              onSave={save}
              onCancel={cancelEdit}
              wabaNumbers={wabaNumbers}
              selectedWabaNumberId={selectedWabaNumberId}
              onWabaNumberChange={setSelectedWabaNumberId}
              allWorkflows={workflows}
            />
          )}

          {workflows.length > 0 && editId === null && (
            <div className="flex items-center gap-6 px-1">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span className="text-xs font-semibold text-gray-500">
                  {filteredWorkflows.length} workflow{filteredWorkflows.length !== 1 ? "s" : ""}
                </span>
              </div>
              {searchQuery && (
                <span className="text-xs text-gray-400">
                  {filteredWorkflows.length} results for &quot;{searchQuery}&ldquo;
                </span>
              )}
              {totalPages > 1 && (
                <span className="text-xs text-gray-400">
                  Page {safeCurrentPage} of {totalPages}
                </span>
              )}
            </div>
          )}

          <div className="grid gap-4">
            {paginatedWorkflows.map((wf) => (
              <WorkflowCard key={wf._id} wf={wf} onEdit={edit} onDelete={remove} onToggleActive={toggleActive} onExport={exportWorkflow} onCopy={copyWorkflow} onRename={rename} />
            ))}
          </div>

          {totalPages > 1 && editId === null && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safeCurrentPage === 1}
                className="flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft size={14} /> Prev
              </button>

              <div className="flex items-center gap-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                  <button
                    key={page}
                    onClick={() => setCurrentPage(page)}
                    className={`w-8 h-8 rounded-lg text-xs font-semibold transition-colors ${
                      page === safeCurrentPage ? "bg-emerald-500 text-white shadow-sm" : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50"
                    }`}
                  >
                    {page}
                  </button>
                ))}
              </div>

              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safeCurrentPage === totalPages}
                className="flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-medium border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          )}

          {workflows.length === 0 && editId === null && (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center text-gray-300 mb-4">
                <WorkflowIcon size={24} />
              </div>
              <h3 className="text-lg font-bold text-gray-900 mb-1">No workflows yet</h3>
              <p className="text-sm text-gray-400 max-w-xs">Create your first workflow to start auto-replying to WhatsApp messages.</p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
