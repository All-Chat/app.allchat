/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import GiveTake from "@/components/admin/GiveTake";
import { walletChanged } from "@/components/NavWallet";
import { TOKENS_PER_RUPEE } from "@/lib/ai-token-price";
import { useState, useEffect } from "react";
import Sidebar from "@/components/Sidebar";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { LIMIT_RESOURCE_DEFS, defaultLimits, firstLimit } from "@/lib/limitResources";
import SidebarAccessEditor from "@/components/access/SidebarAccessEditor";
import PanelPasswordButton from "@/components/PanelPasswordButton";
import AdminNav from "@/components/admin/AdminNav";
import FeaturesEditor from "@/components/admin/FeaturesEditor";
import UserList, { Avatar, kindOf, mainNames, statusOf } from "@/components/admin/UserList";
import UserLoginsTab from "@/components/admin/UserLoginsTab";
import WhiteLabelTab from "@/components/admin/WhiteLabelTab";
import {
  AlertCircle, ArrowDownCircle, ArrowLeft, BadgeCheck, Ban, Building2, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ExternalLink, Eye, EyeOff, FileText, Gauge, Gift, History, IndianRupee, KeyRound, LayoutGrid, Loader2, Lock, Phone, Play, RefreshCw, RotateCcw, Save, Search, Shield, Sparkles, Trash2, User, UserPlus, Users, Wallet, X, XCircle, Zap,
} from "lucide-react";
import { toast } from "react-toastify";
import MetaAdminCard from "@/components/admin/MetaAdminCard";
import IntegrationAppsEditor from "@/components/admin/IntegrationAppsEditor";
import { DeletedUsersDialog, DeleteUserDialog } from "@/components/admin/DeletedUsers";
import ConnectedAppsAdminCard from "@/components/admin/ConnectedAppsAdminCard";
import { FEATURE_GROUPS, featureState, writtenOut } from "@/lib/feature-list";
import PasswordInput from "@/components/ui/PasswordInput";

function makePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint32Array(12)), (n) => chars[n % chars.length]).join("");
}

const PLAN_PRESETS = [
  { label: "1 Hour", value: "1h" }, { label: "6 Hours", value: "6h" }, { label: "1 Day", value: "1d" }, { label: "3 Days", value: "3d" },
  { label: "1 Week", value: "1w" }, { label: "2 Weeks", value: "2w" }, { label: "1 Month", value: "1mo" }, { label: "3 Months", value: "3mo" },
  { label: "6 Months", value: "6mo" }, { label: "1 Year", value: "1y" }, { label: "2 Years", value: "2y" }, { label: "Unlimited", value: "unlimited" },
];

const LIMIT_RESOURCES_CONFIG = LIMIT_RESOURCE_DEFS;

const DEFAULT_LIMITS: Record<string, { max: number; period: string }> = defaultLimits();

/** Presets list only the limited resources; everything else stays unlimited. */
const makePreset = (label: string, values: Record<string, [number, string]>) => ({
  label,
  limits: { ...defaultLimits(), ...Object.fromEntries(Object.entries(values).map(([k, [max, period]]) => [k, { max, period }])) } as Record<string, { max: number; period: string }>,
});

const LIMIT_PRESETS = [
  makePreset("Free Tier", { libraryTemplates: [3, "total"], offerTemplates: [1, "total"], templateGroups: [1, "total"], apiCalls: [1000, "month"], apiKeys: [1, "total"], metaFlows: [2, "total"], autoShare: [50, "month"], chatButtons: [50, "month"], chatForwards: [50, "month"], chatSnoozes: [20, "month"], aiTextFixes: [20, "month"], ticketAlerts: [20, "month"], phoneDevices: [1, "total"], dailySummaries: [5, "month"], repeatCampaigns: [1, "total"], teamRights: [0, "total"], awayMessages: [50, "month"], tickets: [10, "total"], quotations: [10, "month"], whatsappForms: [20, "month"], abTests: [1, "month"], googleReplies: [10, "month"], outgoingCalls: [0, "total"], workflowTests: [20, "month"], shortLinks: [5, "total"], loyaltyMembers: [50, "total"], chatRatings: [50, "month"], chatShares: [50, "month"], tags: [5, "month"], workflows: [2, "total"], templates: [3, "total"], testMessages: [5, "day"], campaigns: [2, "month"], dripCampaigns: [1, "month"], optNumbers: [50, "total"], forms: [2, "total"], whatsappNumbers: [1, "total"], aiAgents: [1, "total"], products: [10, "total"], categories: [3, "total"], catalogues: [1, "total"], sheetSyncs: [1, "total"], sheetCampaigns: [2, "month"], leadTypes: [3, "total"], appointments: [20, "month"], segments: [3, "total"], telegramBroadcasts: [2, "month"], telegramReplies: [200, "month"], webWidgets: [1, "total"], smartQrs: [1, "total"], contacts: [500, "total"], customFields: [3, "total"], storeConnections: [1, "total"], storeMessages: [100, "month"] }),
  makePreset("Basic", { libraryTemplates: [10, "total"], offerTemplates: [5, "total"], templateGroups: [5, "total"], apiCalls: [10000, "month"], apiKeys: [2, "total"], metaFlows: [10, "total"], autoShare: [1000, "month"], chatButtons: [500, "month"], chatForwards: [500, "month"], chatSnoozes: [200, "month"], aiTextFixes: [200, "month"], phoneDevices: [5, "total"], dailySummaries: [31, "month"], repeatCampaigns: [5, "total"], awayMessages: [500, "month"], tickets: [100, "month"], quotations: [100, "month"], whatsappForms: [200, "month"], abTests: [5, "month"], googleReplies: [100, "month"], outgoingCalls: [0, "total"], workflowTests: [100, "month"], shortLinks: [25, "total"], loyaltyMembers: [500, "total"], chatRatings: [500, "month"], chatShares: [500, "month"], tags: [50, "month"], workflows: [5, "total"], templates: [10, "total"], testMessages: [20, "day"], campaigns: [5, "month"], dripCampaigns: [3, "month"], optNumbers: [500, "total"], forms: [5, "total"], whatsappNumbers: [2, "total"], aiAgents: [3, "total"], products: [50, "total"], categories: [10, "total"], catalogues: [3, "total"], sheetSyncs: [3, "total"], sheetCampaigns: [5, "month"], leadTypes: [10, "total"], appointments: [100, "month"], segments: [10, "total"], telegramBroadcasts: [10, "month"], telegramReplies: [2000, "month"], webWidgets: [3, "total"], smartQrs: [3, "total"], contacts: [5000, "total"], customFields: [10, "total"], storeConnections: [1, "total"], storeMessages: [1000, "month"] }),
  makePreset("Pro", { libraryTemplates: [50, "total"], offerTemplates: [20, "total"], templateGroups: [20, "total"], metaFlows: [50, "total"], apiCalls: [100000, "month"], apiKeys: [5, "total"], outgoingCalls: [0, "total"], shortLinks: [500, "total"], loyaltyMembers: [10000, "total"], tags: [200, "month"], workflows: [20, "total"], templates: [50, "total"], testMessages: [100, "day"], campaigns: [20, "month"], dripCampaigns: [10, "month"], optNumbers: [5000, "total"], forms: [20, "total"], whatsappNumbers: [5, "total"], aiAgents: [10, "total"], products: [500, "total"], categories: [50, "total"], catalogues: [10, "total"], sheetSyncs: [10, "total"], sheetCampaigns: [20, "month"], leadTypes: [50, "total"], appointments: [1000, "month"], segments: [50, "total"], telegramBroadcasts: [50, "month"], telegramReplies: [20000, "month"], webWidgets: [10, "total"], smartQrs: [10, "total"], contacts: [50000, "total"], customFields: [30, "total"], storeConnections: [3, "total"], storeMessages: [10000, "month"] }),
  makePreset("Enterprise", { outgoingCalls: [0, "total"] }),
];


type LimitValue = { max: number; period: string };
type EditTab = "overview" | "billing" | "plan" | "account" | "credentials" | "features" | "tenancy" | "integrations" | "sidebar" | "reports" | "logs" | "msgBilling" | "whitelabel" | "reseller" | "logins";

/**
 * The admin panel, in two modes:
 *   - "admin": AllChat's panel (admin key), every user in the database.
 *   - "reseller": a reseller's panel (its own login), only its customers and their sub-users.
 *     No White Label / Reseller tabs, no configuration requests; prices can't go below
 *     the reseller's own and recharges come out of the reseller's wallet (checked on the server).
 */
const tokensLeft = (u: any) => (u.aiTokens?.input || 0) + (u.aiTokens?.output || 0);

/** The least a user may add at once: the usual amount, any amount, or one the admin types. */
function MinRecharge({ value, busy, onSave }: { value: number; busy: boolean; onSave: (n: number) => void }) {
  const [own, setOwn] = useState(value > 1 ? String(value) : "");
  const pill = (on: boolean) => `rounded-xl border px-4 py-2 text-xs font-bold transition-all ${on ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`;
  const n = Number(own);
  return (
    <div className="mt-4">
      <p className="text-xs font-semibold text-slate-600 mb-2">Smallest amount they can add</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} aria-pressed={value === 0} onClick={() => value !== 0 && onSave(0)} className={pill(value === 0)}>Usual (₹100)</button>
        <button type="button" disabled={busy} aria-pressed={value === 1} onClick={() => value !== 1 && onSave(1)} className={pill(value === 1)}>Any amount</button>
        {value > 1 && <button type="button" aria-pressed className={pill(true)}>₹{value.toLocaleString("en-IN")}</button>}
        <label className="flex items-center gap-1.5 text-xs text-slate-600">or your own ₹
          <input inputMode="numeric" value={own} onChange={(e) => setOwn(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="1000" aria-label="Smallest amount in rupees" className={`w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-bold`} />
        </label>
        <button type="button" disabled={busy || !(n > 1 && n <= 200000) || n === value} onClick={() => onSave(n)} className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white disabled:opacity-40">{busy ? "Saving…" : "Save"}</button>
      </div>
    </div>
  );
}

type AreaId = "money" | "plan" | "login" | "business" | "features" | "team" | "partner";
/** What can be changed for one user, in a few plain groups. A group with more than one section shows them as tabs. */
const AREAS: { id: AreaId; label: string; hint: string; icon: any }[] = [
  { id: "money", label: "Balance and prices", hint: "Give or take away balance and AI tokens, and set what a message costs.", icon: Wallet },
  { id: "plan", label: "Plan", hint: "Which plan, and until when.", icon: CalendarDays },
  { id: "features", label: "Features", hint: "Switch features on or off and set limits.", icon: Gauge },
  { id: "login", label: "Login and WhatsApp", hint: "Name, password and WhatsApp number.", icon: KeyRound },
  { id: "business", label: "Business details", hint: "Who they are, and suspending the account.", icon: Building2 },
  { id: "team", label: "Team", hint: "Let them add their own users.", icon: Users },
  { id: "partner", label: "Partner", hint: "Own brand, or selling to own customers.", icon: Sparkles },
];
type Section = { id: EditTab; area: AreaId; label: string; hint: string; adminOnly?: boolean };
const SECTIONS: Section[] = [
  { id: "billing", area: "money", label: "Balance and prices", hint: "Give or take away balance and AI tokens, and set the price of a message." },
  { id: "msgBilling", area: "money", label: "Normal messages", hint: "Charge for messages that are not templates, or give free ones." },
  { id: "logs", area: "money", label: "History", hint: "When balance was added, and how much." },
  { id: "plan", area: "plan", label: "Plan", hint: "How long they can use the account." },
  { id: "features", area: "features", label: "Features and limits", hint: "Green is on. Open “Limits” to set how much they can use." },
  { id: "integrations", area: "features", label: "Apps", hint: "Apps they can connect, like Google Sheets or Shopify." },
  { id: "sidebar", area: "features", label: "Hide menu pages", hint: "Take single pages out of their menu completely." },
  { id: "reports", area: "features", label: "Report buttons", hint: "Buttons on their Campaign Reports page." },
  { id: "credentials", area: "login", label: "Login and WhatsApp", hint: "Name, password and their WhatsApp number." },
  { id: "logins", area: "login", label: "Login history", hint: "Which devices they used. You can log them out.", adminOnly: true },
  { id: "account", area: "business", label: "Business details", hint: "Who they are. You can also suspend the account here." },
  { id: "tenancy", area: "team", label: "Team", hint: "Let them add their own users." },
  { id: "whitelabel", area: "partner", label: "White label", hint: "Their own name, logo and web address.", adminOnly: true },
  { id: "reseller", area: "partner", label: "Reseller", hint: "Let them sell to their own customers.", adminOnly: true },
];

const ErrorList = ({ items }: { items: string[] }) =>
  items.length ? (
    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
      <p className="mb-1 font-bold flex items-center gap-1.5"><AlertCircle size={13} /> Fix these before saving:</p>
      <ul className="list-disc space-y-0.5 pl-5">{items.slice(0, 8).map((e, i) => <li key={i}>{e}</li>)}</ul>
      {items.length > 8 && <p className="mt-1">…and {items.length - 8} more.</p>}
    </div>
  ) : null;

function SaveButton({ label, busy, disabled, onClick }: { label: string; busy: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={busy || disabled} className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400">
      {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} {label}
    </button>
  );
}

export default function AdminPanel({ mode = "admin" }: { mode?: "admin" | "reseller" }) {
  const isReseller = mode === "reseller";
  const API = isReseller ? "/api/reseller/users" : "/api/admin/billing";
  // Both panels use the signed-in account (no admin key): AllChat for "admin", the reseller for "reseller"
  const authHeaders: Record<string, string> = {};
  // The reseller's own prices and allowances (reseller mode only)
  const [resellerInfo, setResellerInfo] = useState<any>(null);
  const [notAllowed, setNotAllowed] = useState(false);
  const [denyCode, setDenyCode] = useState<string>("");
  const [editIsReseller, setEditIsReseller] = useState(false);
  const EMPTY_KYC = { businessName: "", gstin: "", contactName: "", contactPhone: "", contactEmail: "", address: "", notes: "", verified: false };
  const [editKyc, setEditKyc] = useState<any>(EMPTY_KYC);
  const [editMaxCustomers, setEditMaxCustomers] = useState("0");
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editTab, setEditTab] = useState<EditTab>("overview");
  const [editPlanDuration, setEditPlanDuration] = useState("1mo");
  const [editPlanId, setEditPlanId] = useState("");
  const [plans, setPlans] = useState<{ id: string; name: string; price: number }[]>([]);
  const [editCustomDuration, setEditCustomDuration] = useState("");
  const [editSuspendReason, setEditSuspendReason] = useState("");


  // ✅ Message Billing state
  const [editMsgBillingEnabled, setEditMsgBillingEnabled] = useState(false);
  const [editMsgPrice, setEditMsgPrice] = useState("0.50");
  // ✅ Free message quota state
  const [editFreeMsgCount, setEditFreeMsgCount] = useState("0");
  const [editMsgSentCount, setEditMsgSentCount] = useState(0);

  const [editMaxCountries, setEditMaxCountries] = useState("0");
  const [editEnabledCountries, setEditEnabledCountries] = useState<any[]>([]);

  const [editName, setEditName] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [editPhoneNumberId, setEditPhoneNumberId] = useState("");
  const [editWabaId, setEditWabaId] = useState("");
  const [editAccessToken, setEditAccessToken] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showAccessToken, setShowAccessToken] = useState(false);

  const [editLimits, setEditLimits] = useState<Record<string, LimitValue>>({ ...DEFAULT_LIMITS });
  const [selectedPreset, setSelectedPreset] = useState("");

  const [editIsTenant, setEditIsTenant] = useState(false);
  const [editMaxSubUsers, setEditMaxSubUsers] = useState("0");
  // The tree of users below a main account; empty = no limit
  const [editMaxLevels, setEditMaxLevels] = useState("");
  const [editMaxDeep, setEditMaxDeep] = useState("");
  const [editNumberMode, setEditNumberMode] = useState("any");
  const [editPanelPassword, setEditPanelPassword] = useState("");

  const [editHideIntegrations, setEditHideIntegrations] = useState(false);
  const [editDisabledApps, setEditDisabledApps] = useState<string[]>([]);
  const [editRestApi, setEditRestApi] = useState(false);
  const [editHiddenLinks, setEditHiddenLinks] = useState<string[]>([]);   // Disabled: greyed out + locked
  const [editRemovedLinks, setEditRemovedLinks] = useState<string[]>([]); // Hidden: not shown at all

  const [editHiddenReports, setEditHiddenReports] = useState<string[]>([]);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newUser, setNewUser] = useState({ name: "", password: "" });
  const [creatingUser, setCreatingUser] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  /** AllChat admin: the user being deleted, and the list of deleted users */
  const [toDelete, setToDelete] = useState<{ _id: string; name: string } | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const { update: updateSession } = useSession();

  /** Opens the user's dashboard as them (no password or 2FA). Switch back from the bar at the top. */
  const openDashboard = async (user: any) => {
    if (openingId) return;
    setOpeningId(user._id);
    try {
      const next: any = await updateSession({ switchTo: user._id });
      if (String(next?.user?.id || "") !== String(user._id)) {
        throw new Error(isReseller ? "You can only open your own customers' dashboards." : "Couldn't open that dashboard. Check that two-factor authentication is on for your account.");
      }
      window.location.assign("/dashboard");
    } catch (e: any) {
      toast.error(e?.message || "Couldn't open that dashboard");
      setOpeningId(null);
    }
  };

  const [requests, setRequests] = useState<any[]>([]);
  const [processingReqId, setProcessingReqId] = useState<string | null>(null);

  const [saving, setSaving] = useState<string | null>(null);

  // Logs tab state
  const [logsTransactions, setLogsTransactions] = useState<any[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsPage, setLogsPage] = useState(1);
  const [logsTotalPages, setLogsTotalPages] = useState(1);
  const [logsSearch, setLogsSearch] = useState("");
  const logsLimit = 10;

  const formatINR = (amount: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }).format(amount);
  const formatDate = (date: string | null) => !date ? "N/A" : new Date(date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const getPlanLabel = (duration: string | null) => !duration ? "No Plan" : (PLAN_PRESETS.find(p => p.value === duration)?.label || duration);

  const getStatusColor = (status: string) => {
    switch (status) {
      case "active": return { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200", dot: "bg-emerald-500" };
      case "expired": return { bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200", dot: "bg-amber-500" };
      case "suspended": return { bg: "bg-red-50", text: "text-red-700", border: "border-red-200", dot: "bg-red-500" };
      default: return { bg: "bg-gray-50", text: "text-gray-700", border: "border-gray-200", dot: "bg-gray-500" };
    }
  };

  const getActiveLimitsCount = (limits: any) => !limits ? 0 : Object.values(limits).filter((l: any) => l.period !== "unlimited").length;

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await fetch(API, { headers: authHeaders, cache: "no-store" });
      if (res.status === 403 || res.status === 401) {
        const d = await res.json().catch(() => ({}));
        setDenyCode(d?.code || "");
        setNotAllowed(true);
        return;
      }
      const data = await res.json();
      if (data.success) {
        setUsers(data.users);
        if (data.reseller) setResellerInfo(data.reseller);
      } else toast.error(data.message || "Failed to fetch users");
    } catch { toast.error("Error fetching users"); } finally { setLoading(false); }
  };

  const fetchRequests = async () => {
    if (isReseller) return;
    try {
      const res = await fetch("/api/admin/requests", { cache: "no-store" });
      const data = await res.json();
      if (data.success) setRequests(data.requests);
    } catch { console.error("Error fetching requests"); }
  };

  const fetchUserLogs = async (userId: string) => {
    setLogsLoading(true);
    try {
      const res = await fetch(
        `/api/user/transactions?type=recharge&page=${logsPage}&limit=${logsLimit}&search=${encodeURIComponent(logsSearch)}&userId=${userId}`,
        { headers: authHeaders }
      );
      const data = await res.json();
      if (data.success) {
        setLogsTransactions(data.transactions || []);
        setLogsTotalPages(data.pagination?.totalPages || 1);
      } else {
        setLogsTransactions([]);
        setLogsTotalPages(1);
      }
    } catch (e) {
      console.error("Failed to fetch logs", e);
      setLogsTransactions([]);
    } finally {
      setLogsLoading(false);
    }
  };

  // Load straight away: access is checked on the server from the signed-in account
  useEffect(() => {
    fetchUsers();
    fetchRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReseller]);

  useEffect(() => {
    if (editingUserId && editTab === "logs") {
      fetchUserLogs(editingUserId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingUserId, editTab, logsPage, logsSearch]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ action: "createUser", name: newUser.name, password: newUser.password }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success("User created successfully!");
        setShowCreateModal(false);
        setNewUser({ name: "", password: "" });
        fetchUsers();
      } else { toast.error(data.message || "Failed to create user"); }
    } catch { toast.error("Error creating user"); } finally { setCreatingUser(false); }
  };

  const handleDeleteUser = async (userId: string, name: string) => {
    if (!window.confirm(`Are you sure you want to permanently delete user "${name}"? This action cannot be undone.`)) return;
    setDeletingId(userId);
    try {
      const res = await fetch(`${API}?userId=${userId}`, { method: "DELETE", headers: authHeaders });
      const data = await res.json();
      if (data.success) {
        toast.success("User deleted successfully");
        fetchUsers();
      } else { toast.error(data.message || "Failed to delete user"); }
    } catch { toast.error("Error deleting user"); } finally { setDeletingId(null); }
  };

  const handleProcessRequest = async (reqId: string, action: "approve" | "reject") => {
    setProcessingReqId(reqId);
    try {
      const res = await fetch("/api/admin/requests", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: reqId, action }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(action === "approve" ? `${data.message}. Next: open Number Setup to make the number ready.` : data.message);
        fetchRequests();
        fetchUsers();
      } else { toast.error(data.message || "Failed to process request"); }
    } catch { toast.error("Error processing request"); } finally { setProcessingReqId(null); }
  };

  const startEdit = (user: any, tab: EditTab = "overview") => {
    if (!editingUserId) window.history.pushState(null, "", `#user-${user._id}`);
    window.scrollTo({ top: 0 });
    setEditingUserId(user._id);
    setEditTab(tab);

    // ✅ Load Message Billing settings
    setEditMsgBillingEnabled(user.outgoingMessageBillingEnabled || false);
    setEditMsgPrice(user.pricePerOutgoingMessage?.toString() || "0.50");
    // ✅ Load free quota settings
    setEditFreeMsgCount(user.freeOutgoingMessages?.toString() || "0");
    setEditMsgSentCount(user.outgoingMessagesSent || 0);

    setEditMaxCountries(user.maxEnabledCountries?.toString() || "0");
    setEditEnabledCountries(user.enabledCountries || []);

    setEditPlanDuration(user.planDuration || "1mo"); setEditPlanId(""); setEditCustomDuration(""); setEditSuspendReason("");
    setEditName(user.name || ""); setEditPassword(""); setEditPhoneNumberId(user.whatsappPhoneNumberId || "");
    setEditWabaId(user.wabaId || ""); setEditAccessToken("");
    setShowPassword(false); setShowAccessToken(false);
    setEditIsTenant(user.isTenant || false); setEditMaxSubUsers(user.maxSubUsers?.toString() || "0");
    setEditNumberMode(user.numberMode || "any"); setEditPanelPassword("");
    setEditMaxLevels(user.maxUserLevels > 0 ? String(user.maxUserLevels) : ""); setEditMaxDeep(user.maxDeepUsers >= 0 ? String(user.maxDeepUsers) : "");
    setEditHideIntegrations(user.hideIntegrations || false);
    setEditDisabledApps(user.disabledIntegrations || []);
    setEditRestApi(user.restApi === true);
    setEditHiddenLinks(user.hiddenSidebarLinks || []);
    setEditRemovedLinks(user.removedSidebarLinks || []);
    setEditHiddenReports(user.hiddenReportActions || []);
    setEditIsReseller(!!user.isReseller);
    setEditKyc({ ...EMPTY_KYC, ...(user.kyc || {}) });
    setEditMaxCustomers(String(user.maxResellerCustomers || 0));

    const userLimits: Record<string, LimitValue> = {};
    for (const res of LIMIT_RESOURCES_CONFIG) userLimits[res.key] = user.limits?.[res.key] || DEFAULT_LIMITS[res.key];
    setEditLimits(userLimits); setSelectedPreset("");

    setLogsTransactions([]);
    setLogsPage(1);
    setLogsTotalPages(1);
    setLogsSearch("");
  };

  const cancelEdit = () => {
    setEditingUserId(null);
    setEditTab("overview");
    window.history.replaceState(null, "", window.location.pathname);
  };
  // The Back button of the browser goes back to the list
  useEffect(() => {
    const back = () => { if (!window.location.hash.startsWith("#user-")) setEditingUserId(null); };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);

  const applyPreset = (presetLabel: string) => {
    const preset = LIMIT_PRESETS.find(p => p.label === presetLabel);
    if (preset) { setEditLimits({ ...preset.limits }); setSelectedPreset(presetLabel); toast.info(`Applied "${presetLabel}" limits preset`); }
  };

  // The names of the yearly plans, for "Which plan?"
  useEffect(() => {
    if (isReseller || editTab !== "plan" || plans.length) return;
    fetch("/api/admin/plans", { cache: "no-store" }).then((r) => r.json()).then((d) => d.success && setPlans(d.plans)).catch(() => {});
  }, [isReseller, editTab, plans.length]);

  /** Switches that change at once on a click and are saved behind it. Put back when saving fails. */
  const saveNow = async (user: any, field: "usesPriceList" | "prepaid" | "planAccess" | "minPlanMonths" | "rechargeAccess" | "minRecharge" | "leadAlerts", value: string | number | boolean | null) => {
    if (user[field] === value) return;
    const show = (v: any) => setUsers((list: any[]) => list.map((u) => (u._id === user._id ? { ...u, [field]: v } : u)));
    const before = user[field];
    show(value);
    setSaving(user._id + field);
    try {
      const res = await fetch(API, { method: "PUT", headers: { "Content-Type": "application/json", ...authHeaders }, body: JSON.stringify({ userId: user._id, action: field, [field]: value }) });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || "Failed to update");
      // The server says what it really saved
      if (data.user?.[field] !== value) throw new Error("This was not saved. Please restart the site and try again.");
      toast.success(`Saved for ${user.name}`);
    } catch (e) {
      show(before);
      toast.error((e as Error).message || "Error updating user");
    } finally {
      setSaving(null);
    }
  };

  const saveUser = async (userId: string, action: string, extraData?: any): Promise<boolean> => {
    setSaving(userId + action);
    try {
      const { addBalance, ...extra } = extraData || {};
      const body: any = { userId, action, ...extra };

      // Adding balance and saving prices are two different buttons
      if (addBalance) body.rechargeAmount = addBalance;
      else if (action === "billing") {

        body.maxEnabledCountries = Number(editMaxCountries) || 0;
        body.enabledCountries = editEnabledCountries.map((c: any) => ({
          name: String(c.name || ""),
          code: String(c.code || "").replace(/\D/g, ""),
          priceMarketing: Number(c.priceMarketing) || 0,
          priceUtility: Number(c.priceUtility) || 0,
          priceAuthentication: Number(c.priceAuthentication) || 0
        }));
      }
      if (action === "plan") { body.activatePlan = true; body.planId = editPlanId; body.planDuration = editCustomDuration || editPlanDuration; }
      if (action === "clearPlan") body.clearPlan = true;
      if (action === "suspend") { body.suspendAccount = true; body.suspendReason = extra.suspendReason || editSuspendReason || "Suspended by admin"; }
      if (action === "reactivate") body.reactivateAccount = true;
      if (action === "credentials") {
        body.whatsappPhoneNumberId = editPhoneNumberId; body.wabaId = editWabaId;
        if (editAccessToken.trim() !== "") body.whatsappAccessToken = editAccessToken;
        if (editName.trim() !== "") body.name = editName; if (editPassword.trim() !== "") body.password = editPassword;
      }
      if (action === "features") { body.limits = editLimits; body.hiddenSidebarLinks = editHiddenLinks; body.removedSidebarLinks = editRemovedLinks; }
      if (action === "panelPassword" && !extraData) body.panelPassword = editPanelPassword;
      if (action === "tenancy") { body.numberMode = editNumberMode; body.isTenant = editIsTenant; body.maxSubUsers = Number(editMaxSubUsers); body.maxUserLevels = editMaxLevels.trim() ? Number(editMaxLevels) : 0; body.maxDeepUsers = editMaxDeep.trim() ? Number(editMaxDeep) : -1; }
      if (action === "kyc") { body.kyc = editKyc; }
      if (action === "reseller") { body.isReseller = editIsReseller; body.maxResellerCustomers = Number(editMaxCustomers) || 0; }

      // ✅ Handle msgBilling action — now also sends free quota
      if (action === "msgBilling") {
        body.outgoingMessageBillingEnabled = editMsgBillingEnabled;
        body.pricePerOutgoingMessage = Number(editMsgPrice);
        body.freeOutgoingMessages = Number(editFreeMsgCount) || 0;
      }

      if (action === "integrations") { body.hideIntegrations = extraData?.hideIntegrations !== undefined ? extraData.hideIntegrations : editHideIntegrations; }
      if (action === "disconnectGoogle") { body.disconnectGoogle = true; }
      if (action === "integrationApps") { body.disabledIntegrations = editDisabledApps; body.restApi = editRestApi; }
      if (action === "sidebar") { body.hiddenSidebarLinks = editHiddenLinks; body.removedSidebarLinks = editRemovedLinks; }
      if (action === "reports") { body.hiddenReportActions = editHiddenReports; }

      if (action === "resetUsage") { body.resetUsage = extraData?.resetUsage || {}; body.limits = editLimits; }
      if (action === "resetAllUsage") { body.resetAllUsage = true; body.limits = editLimits; }

      const res = await fetch(API, { method: "PUT", headers: { "Content-Type": "application/json", ...authHeaders }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data.success) {
        if (isReseller && data.resellerBalance !== undefined) setResellerInfo((r: any) => (r ? { ...r, balance: data.resellerBalance } : r));
        toast.success(addBalance ? `${formatINR(addBalance)} given to ${data.user.name}` : action === "takeBalance" ? `${formatINR(extra.amount)} taken from ${data.user.name}` : action === "aiTokens" ? `${Math.abs(extra.amount).toLocaleString("en-IN")} AI tokens ${extra.amount > 0 ? "given to" : "taken from"} ${data.user.name}` : action === "disconnectGoogle" ? "Google account disconnected for this user." : `Saved for ${data.user.name}`);
        if (action === "panelPassword") setEditPanelPassword("");
        if (action === "credentials") { setEditPassword(""); setEditAccessToken(""); }
        if (action === "suspend") setEditSuspendReason("");
        await fetchUsers();
        if (addBalance || action === "takeBalance" || action === "aiTokens") walletChanged();
        return true;
      } else { toast.error(data.message || "Failed to update"); }
    } catch { toast.error("Error updating user"); } finally { setSaving(null); }
    return false;
  };

  // ---------- Reseller guard rails (the server enforces the same rules) ----------
  const r2 = (n: any) => Math.round((Number(n) || 0) * 100) / 100;
  /** Every country the reseller may use, with AllChat's price: the lowest it can ask */
  const ownCountries: any[] = isReseller && resellerInfo ? resellerInfo.countryPrices || [] : [];
  const onlyDigits = (code: any) => String(code || "").replace(/\D/g, "");
  const ownCountry = (code: string) => ownCountries.find((m: any) => m.code === onlyDigits(code));
  /** Lowest prices allowed for a country code in reseller mode */
  const countryFloor = (code: string) => {
    const own = ownCountry(code);
    return { priceMarketing: own?.priceMarketing || 0, priceUtility: own?.priceUtility || 0, priceAuthentication: own?.priceAuthentication || 0 };
  };

  const billingErrors: string[] = [];
  if (isReseller && resellerInfo) {
    const ownMax = Number(resellerInfo.maxEnabledCountries) || 0;
    const custMax = Number(editMaxCountries) || 0;
    if (ownMax > 0 && (custMax === 0 || custMax > ownMax)) billingErrors.push(`Max allowed countries must be between 1 and ${ownMax}.`);
    editEnabledCountries.forEach((c: any) => {
      const label = c.name || (c.code ? `+${c.code}` : "A country");
      if (!ownCountry(c.code)) return void billingErrors.push(c.code ? `${label}: you can't use this country. Please remove it.` : "Choose a country for every price.");
      if (editEnabledCountries.filter((x: any) => onlyDigits(x.code) === onlyDigits(c.code)).length > 1) billingErrors.push(`${label} is there twice.`);
      const f = countryFloor(c.code);
      if (r2(c.priceMarketing) < r2(f.priceMarketing)) billingErrors.push(`${label}: marketing price must be at least ${formatINR(f.priceMarketing)}.`);
      if (r2(c.priceUtility) < r2(f.priceUtility)) billingErrors.push(`${label}: utility price must be at least ${formatINR(f.priceUtility)}.`);
      if (r2(c.priceAuthentication) < r2(f.priceAuthentication)) billingErrors.push(`${label}: authentication price must be at least ${formatINR(f.priceAuthentication)}.`);
    });
  }

  const msgBillingErrors: string[] = [];
  if (isReseller && resellerInfo) {
    if (resellerInfo.outgoingMessageBillingEnabled) {
      if (!editMsgBillingEnabled) msgBillingErrors.push("Message billing is on for your account, so it must stay on.");
      if (r2(editMsgPrice) < r2(resellerInfo.pricePerOutgoingMessage)) msgBillingErrors.push(`Price per message must be at least ${formatINR(resellerInfo.pricePerOutgoingMessage)}.`);
    }
    if ((Number(editFreeMsgCount) || 0) > (Number(resellerInfo.freeOutgoingMessages) || 0)) msgBillingErrors.push(`Free messages can't be more than your own ${resellerInfo.freeOutgoingMessages || 0}.`);
  }

  /** The reseller's own limit for a resource (null = unlimited) */
  const ownLimit = (key: string) => {
    const l = isReseller && resellerInfo ? resellerInfo.limits?.[key] : null;
    return !l || l.period === "unlimited" || Number(l.max) === -1 ? null : l;
  };
  const limitErrors: string[] = [];
  if (isReseller && resellerInfo) {
    for (const res of LIMIT_RESOURCES_CONFIG) {
      const own = ownLimit(res.key);
      const l = editLimits[res.key];
      if (!own || !l) continue;
      if (l.period === "unlimited" || l.max === -1) limitErrors.push(`${res.label}: can't be Unlimited (your limit is ${own.max} ${own.period}).`);
      else if (l.max > own.max) limitErrors.push(`${res.label}: can't be more than your ${own.max}.`);
    }
  }

  const toggleHideIntegrations = (userId: string) => {
    const newVal = !editHideIntegrations;
    setEditHideIntegrations(newVal);
    saveUser(userId, "integrations", { hideIntegrations: newVal });
  };

  const activeCount = users.filter(u => u.accountStatus === "active").length;

  if (notAllowed) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Sidebar />
        <main className="md:ml-64 p-6 lg:p-10">
          <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <Shield className="mx-auto mb-3 text-slate-300" size={32} />
            <p className="font-semibold text-slate-900">
              {isReseller ? "This Admin Panel is only for reseller accounts." : denyCode === "2fa" ? "Turn on two-factor authentication first" : denyCode === "relogin" ? "Please log in again" : "The Admin Panel is only for the AllChat account."}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {isReseller
                ? "If you think you should have access, ask your provider to turn on Reseller for your account."
                : denyCode === "2fa"
                  ? "For safety, the Admin Panel needs a code from your phone at login. Set it up in Settings → Security (takes a minute)."
                  : denyCode === "relogin"
                    ? "Admin logins last 12 hours. Log out and log in again to continue."
                    : "Log in as AllChat to open it."}
            </p>
            {!isReseller && denyCode === "2fa" ? (
              <Link href="/settings#security" className="mt-4 inline-block rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white">Set up two-factor authentication</Link>
            ) : !isReseller && denyCode === "relogin" ? (
              <button onClick={() => signOut({ callbackUrl: "/" })} className="mt-4 inline-block rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white">Log out and log in again</button>
            ) : (
              <Link href="/dashboard" className="mt-4 inline-block text-sm font-semibold text-emerald-600 hover:underline">Back to dashboard</Link>
            )}
          </div>
        </main>
      </div>
    );
  }

  const user = editingUserId ? users.find((u) => u._id === editingUserId) : null;
  const main = users.filter((u) => u.isTenant || !u.parentTenantId);
  const section = SECTIONS.find((x) => x.id === editTab);
  const menu = SECTIONS.filter((x) => !isReseller || !x.adminOnly);
  const areas = AREAS.filter((a) => menu.some((x) => x.area === a.id));
  const area = areas.find((a) => a.id === section?.area);
  const inArea = menu.filter((x) => x.area === area?.id);
  const openArea = (id: string) => setEditTab(menu.find((x) => x.area === id)?.id || "overview");

  // ==================== ONE USER ====================
  if (user) {
    const sc = getStatusColor(user.accountStatus);
    const isExpired = user.accountStatus === "expired" || (user.planExpiry && new Date(user.planExpiry) < new Date());
    const planLabel = getPlanLabel(user.planDuration);
    const status = statusOf(user);
    /** What each box on the first page says right now */
    const off = FEATURE_GROUPS.flatMap((g) => g.features).filter((f) => featureState(f, { limits: user.limits || {}, disabled: user.hiddenSidebarLinks || [], removed: user.removedSidebarLinks || [] }) === "off").length;
    const now: Record<AreaId, string> = {
      money: formatINR(user.balance || 0),
      plan: user.planExpiry ? `${user.planName ? `${user.planName}, ` : ""}${isExpired ? "ended" : "until"} ${formatDate(user.planExpiry).split(",")[0]}` : user.planDuration ? planLabel : "No plan",
      features: [off ? `${off} off` : "All on", getActiveLimitsCount(user.limits) ? `${getActiveLimitsCount(user.limits)} limits` : ""].filter(Boolean).join(", "),
      login: user.whatsappPhoneNumberId ? "WhatsApp connected" : "No WhatsApp number",
      business: user.kyc?.verified ? "Verified" : "Not verified",
      team: user.isTenant ? `${user.subUsersList?.length || 0} of ${user.maxSubUsers || 0} users` : "No team",
      partner: [user.whiteLabel?.enabled ? "White label" : "", user.isReseller ? `Reseller, ${user.resellerCustomers || 0} customers` : ""].filter(Boolean).join(", ") || "Off",
    };
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <Sidebar />
        <main className="p-4 sm:p-6 md:ml-64 lg:p-8">
          <div className="mx-auto max-w-7xl">
            <button onClick={cancelEdit} className="mb-4 inline-flex items-center gap-1.5 rounded-xl px-2 py-1.5 text-sm font-semibold text-slate-600 hover:bg-white hover:text-slate-900"><ArrowLeft size={17} /> {isReseller ? "All customers" : "All users"}</button>

            <header className="mb-5 flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <Avatar user={user} big />
              <div className="min-w-0 flex-1 basis-52">
                <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-bold"><span className="break-all">{user.name}</span> <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${status.chip}`}>{status.label}</span></h1>
                <p className="mt-0.5 text-sm text-slate-500">{kindOf(user, mainNames(users))}</p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-sm text-slate-500">{user.parentTenantId ? "Shared balance" : "Balance"}</p>
                <p className={`text-2xl font-bold tabular-nums ${(user.balance || 0) <= 0 ? "text-red-600" : "text-slate-900"}`}>{formatINR(user.balance || 0)}</p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-sm text-slate-500">AI tokens</p>
                <p className={`text-2xl font-bold tabular-nums ${tokensLeft(user) <= 0 ? "text-red-600" : "text-slate-900"}`}>{tokensLeft(user).toLocaleString("en-IN")}</p>
              </div>
              <button onClick={() => openDashboard(user)} disabled={!!openingId} title="No password needed" className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{openingId === user._id ? <Loader2 size={16} className="animate-spin" /> : <ExternalLink size={16} />} Open their dashboard</button>
            </header>

            <div className="gap-6 lg:grid lg:grid-cols-[230px_minmax(0,1fr)] lg:items-start">
              {/* Phone and tablet: one box to choose from. Computer: the menu on the left. */}
              <label className="mb-5 block lg:hidden">
                <span className="text-sm font-semibold text-slate-700">What do you want to change?</span>
                <select value={area?.id || "overview"} onChange={(e) => openArea(e.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base font-semibold">
                  <option value="overview">Overview</option>
                  {areas.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                </select>
              </label>
              <nav aria-label="Settings of this user" className="sticky top-24 hidden max-h-[calc(100vh-7rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm lg:block">
                {[{ id: "overview", label: "Overview", icon: LayoutGrid }, ...areas].map((a) => {
                  const on = (area?.id || "overview") === a.id;
                  return <button key={a.id} onClick={() => openArea(a.id)} aria-current={on ? "page" : undefined} className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold ${on ? "bg-emerald-50 text-emerald-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}><a.icon size={17} className={on ? "text-emerald-600" : "text-slate-400"} /> {a.label}</button>;
                })}
              </nav>

              <section className="min-w-0">
                {section && (
                  <div className="mb-4">
                    <h2 className="text-xl font-bold">{area?.label}</h2>
                    {inArea.length > 1 && <div role="tablist" aria-label={area?.label} className="mt-3 flex flex-wrap gap-2">{inArea.map((x) => <button key={x.id} role="tab" aria-selected={x.id === editTab} onClick={() => setEditTab(x.id)} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${x.id === editTab ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>{x.label}</button>)}</div>}
                    <p className="mt-2 text-sm text-slate-600">{section.hint}</p>
                  </div>
                )}
                {editTab === "overview" && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {areas.map((a) => (
                      <button key={a.id} onClick={() => openArea(a.id)} className="group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-emerald-300 hover:shadow-md">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><a.icon size={20} /></span>
                        <span className="min-w-0 flex-1"><b className="block text-[15px]">{a.label}</b><span className="block text-sm font-semibold text-emerald-700">{now[a.id]}</span><span className="block text-xs text-slate-600">{a.hint}</span></span>
                        <ChevronRight size={18} className="shrink-0 text-slate-300 group-hover:text-emerald-500" />
                      </button>
                    ))}
                  </div>
                )}
                        {/* ==================== BALANCE AND PRICES ==================== */}
                        {editTab === "billing" && (
                          <div className="max-w-3xl space-y-5">
                            {user.parentTenantId ? (
                              <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
                                <p>Balance: <b className="text-slate-900">{formatINR(user.balance || 0)}</b> · AI tokens: <b className="text-slate-900">{tokensLeft(user).toLocaleString("en-IN")}</b></p>
                                <p className="mt-1">This is a sub-user and shares the balance and AI tokens of its main account. Change them there.</p>
                              </div>
                            ) : (
                              <>
                                <GiveTake
                                  key={`${user._id}-balance`} title="Balance" now={user.balance || 0} show={formatINR} userName={user.name} canTake={!isReseller}
                                  presets={[500, 1000, 5000, 10000]} presetLabel={(n) => `₹${n.toLocaleString("en-IN")}`} inputLabel="Amount in rupees"
                                  busy={saving === user._id + "billing" || saving === user._id + "takeBalance"}
                                  onSave={(n, take) => (take ? saveUser(user._id, "takeBalance", { amount: n }) : saveUser(user._id, "billing", { addBalance: n }))}
                                  hint={(_, take) => take
                                    ? <p className="mt-2 text-sm text-slate-500">What you gave gets smaller in their transactions: ₹1,000 given and ₹500 taken away shows as one line of ₹500. Money they paid online is never changed. If you take more than you gave, that part shows as &quot;Balance taken back by admin&quot;.</p>
                                    : isReseller && resellerInfo ? <p className="mt-2 text-sm text-amber-700">This is taken from your wallet. You have {formatINR(resellerInfo.balance || 0)}.</p> : null}
                                />
                                {isReseller ? (
                                  <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">AI tokens left: <b className="text-slate-900">{tokensLeft(user).toLocaleString("en-IN")}</b>. They buy them with their balance in Settings.</p>
                                ) : (
                                  <GiveTake
                                    key={`${user._id}-tokens`} title="AI tokens" now={tokensLeft(user)} show={(n) => n.toLocaleString("en-IN")} userName={user.name} canTake whole
                                    presets={[1_000_000, 5_000_000, 10_000_000]} presetLabel={(n) => (n >= 10_000_000 ? `${n / 10_000_000} crore` : `${n / 100_000} lakh`)} inputLabel="Number of AI tokens"
                                    busy={saving === user._id + "aiTokens"}
                                    onSave={(n, take) => saveUser(user._id, "aiTokens", { amount: take ? -n : n })}
                                    hint={(n, take) => (
                                      <p className="mt-2 text-sm text-slate-500">
                                        {(user.aiTokens?.input || 0).toLocaleString("en-IN")} input and {(user.aiTokens?.output || 0).toLocaleString("en-IN")} output left. Used so far: {((user.aiTokens?.usedInput || 0) + (user.aiTokens?.usedOutput || 0)).toLocaleString("en-IN")}.
                                        {!take && " Tokens you give are free for them and don't touch their balance."}
                                        {n > 0 && !take && ` They would pay ${formatINR(n / (TOKENS_PER_RUPEE.input + TOKENS_PER_RUPEE.output))} for these.`}
                                      </p>
                                    )}
                                  />
                                )}
                              </>
                            )}
                            {!isReseller && !user.parentTenantId && (
                              <div className="rounded-xl border border-slate-200 bg-white p-5">
                                <p className="text-base font-bold text-slate-900">Can they add balance themselves?</p>
                                <p className="mt-0.5 mb-3 text-sm text-slate-500">This is the &quot;Add balance&quot; button in their Settings. It works after you fill in your company in <Link href="/admin/bills" className="font-semibold text-emerald-700 underline">Bills</Link>. They pay online with Razorpay and the money comes to AllChat.{user.resellerName ? ` This customer belongs to ${user.resellerName} and pays there, so it is hidden unless you show it.` : user.isReseller ? " Resellers pay you in advance, so it is hidden unless you show it." : ""}</p>
                                <div className="flex flex-wrap gap-2">
                                  {([["show", "Show", "They can pay"], ["disable", "Disable", "Greyed out, with a lock"], ["hide", "Hide", "They don't see it"]] as const).map(([id, label, sub]) => (
                                    <button key={id} type="button" aria-pressed={user.rechargeAccess === id} disabled={saving === user._id + "rechargeAccess"} onClick={() => saveNow(user, "rechargeAccess", id)} className={`rounded-xl border px-4 py-2 text-left text-xs transition-all ${user.rechargeAccess === id ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>
                                      <b className="block">{label}</b><span className="text-xs opacity-70">{sub}</span>
                                    </button>
                                  ))}
                                </div>
                                <MinRecharge key={user.minRecharge || 0} value={user.minRecharge || 0} busy={saving === user._id + "minRecharge"} onSave={(n) => saveNow(user, "minRecharge", n)} />
                              </div>
                            )}
                            {!isReseller && !user.parentTenantId && (
                              <div className="rounded-xl border border-slate-200 bg-white p-5">
                                <p className="text-base font-bold text-slate-900">Must campaigns be paid first?</p>
                                <p className="mt-0.5 mb-3 text-sm text-slate-500">On: a campaign starts only when their balance covers everyone in it. Off: it starts with a small balance and can go below zero. It is on for people who signed up themselves.</p>
                                <div className="flex flex-wrap gap-2">
                                  {([[true, "On"], [false, "Off"]] as const).map(([v, label]) => (
                                    <button key={label} type="button" aria-pressed={!!user.prepaid === v} disabled={saving === user._id + "prepaid"} onClick={() => saveNow(user, "prepaid", v)} className={`rounded-xl border px-5 py-2 text-sm font-bold ${!!user.prepaid === v ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>{label}</button>
                                  ))}
                                </div>
                              </div>
                            )}
                            <div className="rounded-xl border border-slate-200 bg-white p-5">
                              <p className="text-base font-bold text-slate-900">Special message prices</p>
                              <p className="mt-0.5 mb-4 text-sm text-slate-500">{isReseller ? "Without a row here they pay the same price as you. Add a country to ask more for it. You can't go below your own price." : <>All countries cost what your <Link href="/admin/prices" className="font-semibold text-emerald-700 underline">price list</Link> says. Add a country here only if this client gets another price for it.</>}</p>
                              {!isReseller && !user.parentTenantId && (
                                <div className="mb-4 rounded-xl bg-slate-50 p-3.5">
                                  <p className="text-sm font-semibold text-slate-700">{user.usesPriceList ? "India also costs what the price list says." : `India costs their old price: ₹${user.priceMarketing ?? 0.9} marketing, ₹${user.priceUtility ?? 0.5} utility, ₹${user.priceAuthentication ?? 0.3} login codes.`}</p>
                                  <button type="button" disabled={saving === user._id + "usesPriceList"} onClick={() => saveNow(user, "usesPriceList", !user.usesPriceList)} className="mt-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{user.usesPriceList ? "Use their old price for India" : "Use the price list for India too"}</button>
                                </div>
                              )}
                              <div className="mb-4">
                                <label className="text-xs font-semibold text-slate-600 block mb-1">How many countries can they use?</label>
                                <input type="number" min={isReseller && resellerInfo?.maxEnabledCountries ? 1 : 0} max={isReseller && resellerInfo?.maxEnabledCountries ? resellerInfo.maxEnabledCountries : undefined} value={editMaxCountries} onChange={e => setEditMaxCountries(e.target.value)} className="w-36 px-3 py-2 bg-white border border-slate-200 rounded-lg text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm font-bold" />
                                <p className="text-sm text-slate-500 mt-1">{isReseller && resellerInfo?.maxEnabledCountries ? `1 to ${resellerInfo.maxEnabledCountries} (your own limit).` : "0 = all countries. 1 or more = only the countries below."}</p>
                              </div>
                              <div className="space-y-3">
                                {editEnabledCountries.map((c, idx) => (
                                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end p-3 bg-slate-50 rounded-xl border border-slate-100">
                                    {isReseller ? (
                                      <div className="sm:col-span-12">
                                        <label className="text-xs font-semibold text-slate-600 block mb-1" htmlFor={`country-${idx}`}>Country</label>
                                        <select id={`country-${idx}`} value={onlyDigits(c.code)} onChange={e => { const to = ownCountry(e.target.value); if (to) setEditEnabledCountries(editEnabledCountries.map((x, i) => i === idx ? { name: to.name, code: to.code, priceMarketing: String(to.priceMarketing), priceUtility: String(to.priceUtility), priceAuthentication: String(to.priceAuthentication) } : x)); }} className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-sm">
                                          {!ownCountry(c.code) && <option value={onlyDigits(c.code)}>{c.name || "Choose a country"}{c.code ? ` +${c.code}` : ""}</option>}
                                          {ownCountries.map((m: any) => <option key={m.code} value={m.code} disabled={m.code !== onlyDigits(c.code) && editEnabledCountries.some((x: any) => onlyDigits(x.code) === m.code)}>{m.name} +{m.code}</option>)}
                                        </select>
                                      </div>
                                    ) : <>
                                    <div className="sm:col-span-3">
                                      <label className="text-xs font-semibold text-slate-600 block mb-1">Country</label>
                                      <input type="text" placeholder="India" value={c.name} onChange={e => { const n=[...editEnabledCountries]; n[idx].name=e.target.value; setEditEnabledCountries(n); }} className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-sm" />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="text-xs font-semibold text-slate-600 block mb-1">Code, e.g. 91</label>
                                      <input type="text" placeholder="91" value={c.code} onChange={e => { const n=[...editEnabledCountries]; n[idx].code=e.target.value.replace(/\D/g,''); setEditEnabledCountries(n); }} className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-sm" />
                                    </div>
                                    </>}
                                    <div className={isReseller ? "sm:col-span-3" : "sm:col-span-2"}>
                                      <label className="text-xs font-semibold text-slate-600 block mb-1">Marketing ₹</label>
                                      <input type="number" step="0.01" min={isReseller ? countryFloor(c.code).priceMarketing : undefined} value={c.priceMarketing} onChange={e => { const n=[...editEnabledCountries]; n[idx].priceMarketing=e.target.value; setEditEnabledCountries(n); }} className={`w-full px-2 py-1.5 bg-white border rounded-lg text-sm ${isReseller && r2(c.priceMarketing) < r2(countryFloor(c.code).priceMarketing) ? "border-red-400 bg-red-50 text-red-700" : "border-slate-200"}`} />
                                      {isReseller && resellerInfo && <p className="text-sm text-slate-500 mt-0.5">Lowest {formatINR(countryFloor(c.code).priceMarketing)}</p>}
                                    </div>
                                    <div className={isReseller ? "sm:col-span-3" : "sm:col-span-2"}>
                                      <label className="text-xs font-semibold text-slate-600 block mb-1">Utility ₹</label>
                                      <input type="number" step="0.01" min={isReseller ? countryFloor(c.code).priceUtility : undefined} value={c.priceUtility} onChange={e => { const n=[...editEnabledCountries]; n[idx].priceUtility=e.target.value; setEditEnabledCountries(n); }} className={`w-full px-2 py-1.5 bg-white border rounded-lg text-sm ${isReseller && r2(c.priceUtility) < r2(countryFloor(c.code).priceUtility) ? "border-red-400 bg-red-50 text-red-700" : "border-slate-200"}`} />
                                      {isReseller && resellerInfo && <p className="text-sm text-slate-500 mt-0.5">Lowest {formatINR(countryFloor(c.code).priceUtility)}</p>}
                                    </div>
                                    <div className={isReseller ? "sm:col-span-3" : "sm:col-span-2"}>
                                      <label className="text-xs font-semibold text-slate-600 block mb-1">OTP ₹</label>
                                      <input type="number" step="0.01" min={isReseller ? countryFloor(c.code).priceAuthentication : undefined} value={c.priceAuthentication} onChange={e => { const n=[...editEnabledCountries]; n[idx].priceAuthentication=e.target.value; setEditEnabledCountries(n); }} className={`w-full px-2 py-1.5 bg-white border rounded-lg text-sm ${isReseller && r2(c.priceAuthentication) < r2(countryFloor(c.code).priceAuthentication) ? "border-red-400 bg-red-50 text-red-700" : "border-slate-200"}`} />
                                      {isReseller && resellerInfo && <p className="text-sm text-slate-500 mt-0.5">Lowest {formatINR(countryFloor(c.code).priceAuthentication)}</p>}
                                    </div>
                                    <div className={`flex justify-end ${isReseller ? "sm:col-span-3 sm:self-center" : "sm:col-span-1"}`}>
                                      <button onClick={() => setEditEnabledCountries(editEnabledCountries.filter((_, i) => i !== idx))} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg h-9"><Trash2 size={14} /></button>
                                    </div>
                                  </div>
                                ))}
                                {editEnabledCountries.length === 0 && <p className="text-sm text-slate-500 text-center py-4">{isReseller ? "No higher price yet. They pay your price for every country." : "No special price. The price list counts for every country."}</p>}
                              </div>
                              <button
                                onClick={() => {
                                  if (isReseller && resellerInfo) {
                                    // Start from one of the reseller's own countries, at its prices
                                    const next = ownCountries.find((m: any) => !editEnabledCountries.some((c: any) => onlyDigits(c.code) === m.code));
                                    if (ownCountries.length && !next) { toast.info("All your countries are already added."); return; }
                                    const base = next || { name: "", code: "" };
                                    const f = countryFloor(base.code);
                                    setEditEnabledCountries([...editEnabledCountries, { name: base.name, code: base.code, priceMarketing: String(f.priceMarketing), priceUtility: String(f.priceUtility), priceAuthentication: String(f.priceAuthentication) }]);
                                  } else {
                                    setEditEnabledCountries([...editEnabledCountries, { name: "", code: "", priceMarketing: "0.90", priceUtility: "0.50", priceAuthentication: "0.30" }]);
                                  }
                                }}
                                className="mt-3 text-xs font-bold text-indigo-600 hover:bg-indigo-50 px-3 py-1.5 rounded-lg border border-indigo-200"
                              >
                                + Add a country
                              </button>
                              <div className="mt-4 space-y-3">
                                <ErrorList items={billingErrors} />
                                <SaveButton label="Save prices" busy={saving === user._id + "billing"} disabled={billingErrors.length > 0} onClick={() => saveUser(user._id, "billing")} />
                              </div>
                            </div>

                          </div>
                        )}
                        {/* ==================== PLAN TAB ==================== */}
                        {editTab === "plan" && (
                          <div className="max-w-3xl space-y-5 sm:space-y-6">
                            <div className="p-4 bg-white rounded-xl border border-slate-200"><p className="text-sm font-semibold text-slate-700 mb-3">Plan now</p><div className="flex flex-wrap items-center gap-3"><span className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${sc.bg} ${sc.text} ${sc.border}`}>{user.planName || planLabel}</span>{user.planExpiry ? <span className={`text-xs ${isExpired ? "text-red-500 font-bold" : "text-slate-400"}`}>{isExpired ? "EXPIRED" : `Expires ${formatDate(user.planExpiry)}`}</span> : <span className="text-sm text-slate-500">No plan assigned</span>}</div></div>
                            {!isReseller && !user.parentTenantId && (
                              <div className="rounded-xl border border-slate-200 bg-white p-4">
                                <p className="text-sm font-semibold text-slate-700">Can they buy and renew a plan themselves?</p>
                                <p className="mt-0.5 mb-3 text-sm text-slate-500">They see your plans in Settings and pay online. Prices are in <Link href="/admin/plans" className="font-semibold text-emerald-700 underline">Plans</Link>.</p>
                                <div className="flex flex-wrap gap-2">
                                  {([["show", "Show", "They can pay"], ["disable", "Disable", "They see it, but can't pay"], ["hide", "Hide", "They ask you instead"]] as const).map(([id, label, sub]) => (
                                    <button key={id} type="button" aria-pressed={user.planAccess === id} disabled={saving === user._id + "planAccess"} onClick={() => saveNow(user, "planAccess", id)} className={`rounded-xl border px-4 py-2 text-left text-xs transition-all ${user.planAccess === id ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>
                                      <b className="block">{label}</b><span className="text-xs opacity-80">{sub}</span>
                                    </button>
                                  ))}
                                </div>
                                <p className="mt-4 mb-2 text-sm font-semibold text-slate-700">Shortest plan they can buy</p>
                                <div className="flex flex-wrap gap-2">
                                  {([[0, "Same as everyone"], [3, "3 months"], [6, "6 months"], [12, "1 year"]] as const).map(([m, label]) => (
                                    <button key={m} type="button" aria-pressed={(user.minPlanMonths || 0) === m} disabled={saving === user._id + "minPlanMonths"} onClick={() => saveNow(user, "minPlanMonths", m)} className={`rounded-xl border px-4 py-2 text-sm font-semibold ${(user.minPlanMonths || 0) === m ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>{label}</button>
                                  ))}
                                </div>
                              </div>
                            )}
                            {!isReseller && !user.parentTenantId && (
                              <div>
                                <p className="text-sm font-semibold text-slate-700 mb-1">Which plan?</p>
                                <p className="mb-3 text-sm text-slate-500">A plan sets the logins, limits and menu pages. “Only the date” leaves them as they are.</p>
                                <div className="flex flex-wrap gap-2">
                                  {[{ id: "", name: "Only the date" }, ...plans].map((p) => <button key={p.id} type="button" aria-pressed={editPlanId === p.id} onClick={() => { setEditPlanId(p.id); if (p.id) { setEditPlanDuration("1y"); setEditCustomDuration(""); } }} className={`rounded-xl border px-4 py-2.5 text-sm font-bold ${editPlanId === p.id ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>{p.name}</button>)}
                                </div>
                              </div>
                            )}
                            <div><p className="text-sm font-semibold text-slate-700 mb-3">Give a new plan for</p><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{PLAN_PRESETS.map(p => <button key={p.value} onClick={() => { setEditPlanDuration(p.value); setEditCustomDuration(""); }} className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all ${editPlanDuration === p.value && !editCustomDuration ? "bg-emerald-600 border-emerald-600 text-white" : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"}`}>{p.label}</button>)}</div></div>
                            <div><p className="text-sm font-semibold text-slate-700 mb-2">Or type your own</p><input type="text" value={editCustomDuration} onChange={e => setEditCustomDuration(e.target.value)} placeholder="e.g. 45d, 2mo, 18m" className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm" /></div>
                            <div className="flex flex-col sm:flex-row gap-3 pt-3">
                              <button onClick={() => saveUser(user._id, "plan")} disabled={saving === user._id + "plan"} className="flex items-center justify-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-all disabled:opacity-50 text-sm">{saving === user._id + "plan" ? <Loader2 size={16} className="animate-spin" /> : <Zap size={16} />} Activate Plan</button>
                              {user.planDuration && <button onClick={() => saveUser(user._id, "clearPlan")} disabled={saving === user._id + "clearPlan"} className="px-5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium hover:bg-slate-50 transition-all">Remove Plan</button>}
                            </div>
                          </div>
                        )}
                        {/* ==================== ACCOUNT TAB ==================== */}
                        {editTab === "account" && (
                          <div className="max-w-3xl space-y-5">
                            <div className="p-4 bg-white rounded-xl border border-slate-200"><div className="flex justify-between items-center"><div><p className="text-base font-bold text-slate-900">Account Status</p><p className="text-sm text-slate-500 mt-0.5">{user.accountStatus === "active" ? "Account is active." : "Needs attention."}</p></div><span className={`px-3 py-1.5 rounded-full text-xs font-bold border ${sc.bg} ${sc.text} ${sc.border}`}>{user.accountStatus?.toUpperCase()}</span></div></div>
                            {/* Business details (know your customer) */}
                            <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  <p className="text-base font-bold text-slate-900 flex items-center gap-1.5"><Building2 size={14} /> Business details</p>
                                  <p className="text-sm text-slate-500 mt-0.5">Who this account belongs to. Check documents before marking verified.</p>
                                </div>
                                <label className="flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer">
                                  <input type="checkbox" checked={!!editKyc.verified} onChange={e => setEditKyc({ ...editKyc, verified: e.target.checked })} className="h-4 w-4 accent-emerald-600" /> Verified
                                </label>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {[
                                  ["businessName", "Business / legal name"],
                                  ["gstin", "GSTIN or ID number"],
                                  ["contactName", "Contact person"],
                                  ["contactPhone", "Contact phone"],
                                  ["contactEmail", "Contact email"],
                                ].map(([k, label]) => (
                                  <label key={k} className="block">
                                    <span className="text-sm font-semibold text-slate-700">{label}</span>
                                    <input value={editKyc[k] || ""} onChange={e => setEditKyc({ ...editKyc, [k]: e.target.value })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400" />
                                  </label>
                                ))}
                                <label className="block sm:col-span-2">
                                  <span className="text-sm font-semibold text-slate-700">Address</span>
                                  <textarea value={editKyc.address || ""} onChange={e => setEditKyc({ ...editKyc, address: e.target.value })} rows={2} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400" />
                                </label>
                                <label className="block sm:col-span-2">
                                  <span className="text-sm font-semibold text-slate-700">Notes (documents checked, etc.)</span>
                                  <textarea value={editKyc.notes || ""} onChange={e => setEditKyc({ ...editKyc, notes: e.target.value })} rows={2} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400" />
                                </label>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <p className="text-sm text-slate-500">
                                  {user.kyc?.verified ? `Verified by ${user.kyc.verifiedBy || "—"} on ${formatDate(user.kyc.verifiedAt)}` : "Not verified yet"}
                                  {" · "}{user.termsAcceptedAt ? `Terms accepted ${formatDate(user.termsAcceptedAt)}` : "Terms not accepted yet"}
                                </p>
                                <button onClick={() => saveUser(user._id, "kyc")} disabled={saving === user._id + "kyc"} className="flex items-center gap-2 px-5 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold disabled:opacity-50">
                                  {saving === user._id + "kyc" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save business details
                                </button>
                              </div>
                            </div>
                            {user.accountStatus === "active" && (
                              <div className="p-4 bg-red-50 border border-red-200 rounded-xl space-y-3">
                                <p className="text-sm font-bold text-red-800 flex items-center gap-2"><Ban size={16} /> Suspend Account</p>
                                <input type="text" value={editSuspendReason} onChange={e => setEditSuspendReason(e.target.value)} placeholder="Reason for suspension" className="w-full px-4 py-2.5 bg-white border border-red-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-400 transition-all text-sm" />
                                <button onClick={() => saveUser(user._id, "suspend", { suspendReason: editSuspendReason })} disabled={saving === user._id + "suspend"} className="flex items-center gap-2 px-5 py-2.5 bg-red-500 text-white font-bold rounded-xl hover:bg-red-600 transition-all disabled:opacity-50 text-sm">{saving === user._id + "suspend" ? <Loader2 size={16} className="animate-spin" /> : <Ban size={16} />} Suspend</button>
                              </div>
                            )}
                            {(user.accountStatus === "suspended" || user.accountStatus === "expired") && (
                              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                                <p className="text-sm font-bold text-emerald-800 mb-3 flex items-center gap-2"><Play size={16} /> Reactivate Account</p>
                                <button onClick={() => saveUser(user._id, "reactivate")} disabled={saving === user._id + "reactivate"} className="flex items-center gap-2 px-5 py-2.5 bg-emerald-500 text-white font-bold rounded-xl hover:bg-emerald-600 transition-all disabled:opacity-50 text-sm">{saving === user._id + "reactivate" ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} Reactivate</button>
                              </div>
                            )}
                          </div>
                        )}
                        {/* ==================== CREDENTIALS TAB ==================== */}
                        {editTab === "credentials" && (
                          <div className="space-y-5 sm:space-y-6 max-w-3xl">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                              <div>
                                <label className="text-sm font-semibold text-slate-700 mb-2 block flex items-center gap-1.5"><User size={12} /> Login name</label>
                                <input type="text" value={editName} onChange={e => setEditName(e.target.value)} className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm font-mono" />
                              </div>
                              <div>
                                <label className="text-sm font-semibold text-slate-700 mb-2 block flex items-center gap-1.5"><Lock size={12} /> Password</label>
                                <div className="relative">
                                  <input type={showPassword ? "text" : "password"} value={editPassword} onChange={e => setEditPassword(e.target.value)} placeholder="New password (min 8). Blank = keep" className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm font-mono pr-10" />
                                  <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-3 text-slate-400 hover:text-gray-700 transition">
                                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                  </button>
                                </div>
                                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                                  <button type="button" onClick={() => { setEditPassword(makePassword()); setShowPassword(true); }} className="font-semibold text-emerald-700 hover:underline">Make a new password</button>
                                  {editPassword && <button type="button" onClick={() => navigator.clipboard?.writeText(editPassword).then(() => toast.success("Password copied"))} className="font-semibold text-slate-600 hover:underline">Copy</button>}
                                </div>
                                <p className="mt-1.5 text-xs text-slate-500">
                                  {user.passwordChange ? `Last changed ${formatDate(user.passwordChange.at)}${user.passwordChange.by ? ` by ${user.passwordChange.by}` : ""}.` : "No password change recorded yet."}
                                </p>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                              <div>
                                <label className="text-sm font-semibold text-slate-700 mb-2 block flex items-center gap-1.5"><Building2 size={12} /> WhatsApp Business account ID (WABA)</label>
                                <input type="text" value={editWabaId} onChange={e => setEditWabaId(e.target.value)} className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm font-mono" />
                              </div>
                              <div>
                                <label className="text-sm font-semibold text-slate-700 mb-2 block flex items-center gap-1.5"><Phone size={12} /> WhatsApp phone number ID</label>
                                <input type="text" value={editPhoneNumberId} onChange={e => setEditPhoneNumberId(e.target.value)} className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm font-mono" />
                              </div>
                            </div>
                            <div>
                              <label className="text-sm font-semibold text-slate-700 mb-2 block flex items-center gap-1.5"><KeyRound size={12} /> WhatsApp access token</label>
                              <div className="relative">
                                <input type={showAccessToken ? "text" : "password"} value={editAccessToken} onChange={e => setEditAccessToken(e.target.value)} placeholder={user.whatsappAccessToken ? `Current: ${user.whatsappAccessToken} (paste a new one to replace)` : "Paste an access token"} className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm font-mono pr-10" />
                                <button type="button" onClick={() => setShowAccessToken(!showAccessToken)} className="absolute right-3 top-3 text-slate-400 hover:text-gray-700 transition">
                                  {showAccessToken ? <EyeOff size={18} /> : <Eye size={18} />}
                                </button>
                              </div>
                              <p className="text-sm text-slate-500 mt-1">Leave empty to keep the token they have.</p>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
                              <div>
                                <p className="text-base font-bold text-slate-900 flex items-center gap-1.5"><Lock size={13} /> Login code from phone (2FA): {user.twoFactorEnabled ? <span className="text-emerald-600">On</span> : <span className="text-slate-400">Off</span>}</p>
                                <p className="text-sm text-slate-500 mt-0.5">If they lost their phone and recovery codes, reset it so they can log in with just their password and set it up again.</p>
                              </div>
                              {user.twoFactorEnabled && (
                                <button onClick={() => { if (confirm(`Reset two-factor authentication for ${user.name}? They will log in with only their password until they set it up again.`)) saveUser(user._id, "reset2fa"); }} disabled={saving === user._id + "reset2fa"} className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50">
                                  {saving === user._id + "reset2fa" ? "Resetting…" : "Reset 2FA"}
                                </button>
                              )}
                            </div>
                            {!isReseller && (user.isReseller || user.isTenant) && (
                              <div className="rounded-xl border border-slate-200 bg-white p-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-base font-bold text-slate-900">Panel password (optional)</p>
                                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${user.hasPanelPassword ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{user.hasPanelPassword ? "On" : "Off"}</span>
                                </div>
                                <p className="mt-0.5 text-xs text-slate-500">{user.isReseller ? "Asked when they open their Admin Panel or Users page." : "Asked when they open their Users page."} It is not their login password. They can change it there, but not remove it.</p>
                                <div className="mt-3 flex flex-wrap items-start gap-2">
                                  <div className="min-w-0 flex-1 basis-52"><PasswordInput value={editPanelPassword} onChange={e => setEditPanelPassword(e.target.value)} autoComplete="off" aria-label="Panel password" placeholder={user.hasPanelPassword ? "Type a new one to replace it" : "At least 8 characters"} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20" /></div>
                                  <button type="button" onClick={() => saveUser(user._id, "panelPassword")} disabled={editPanelPassword.length < 8 || saving === user._id + "panelPassword"} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-700 disabled:opacity-50">{user.hasPanelPassword ? "Replace" : "Turn on"}</button>
                                  {user.hasPanelPassword && <button type="button" onClick={() => { if (window.confirm(`Remove the panel password of ${user.name}? Their panel will open without it.`)) saveUser(user._id, "panelPassword", { panelPassword: "" }); }} disabled={saving === user._id + "panelPassword"} className="rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">Turn off</button>}
                                </div>
                              </div>
                            )}
                            <div className="flex justify-end gap-3 pt-3">
                              
                              <button onClick={() => saveUser(user._id, "credentials")} disabled={saving === user._id + "credentials"} className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-all disabled:opacity-50 text-sm">{saving === user._id + "credentials" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save</button>
                            </div>
                          </div>
                        )}
                        {/* ==================== LIMITS TAB ==================== */}
                        {editTab === "features" && (
                          <div className="space-y-5 sm:space-y-6 max-w-4xl">
                            <div className="p-4 bg-white rounded-xl border border-slate-200"><p className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-1.5">Quick choice for all limits</p><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{isReseller && resellerInfo && <button onClick={() => { const own: Record<string, LimitValue> = {}; for (const res of LIMIT_RESOURCES_CONFIG) own[res.key] = { ...(resellerInfo.limits?.[res.key] || firstLimit(res.key)) }; setEditLimits(own); setSelectedPreset(""); toast.info("Limits set to your own"); }} className="px-3 py-2.5 rounded-xl text-xs font-bold border bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100">Same as my limits</button>}{LIMIT_PRESETS.map(preset => <button key={preset.label} onClick={() => applyPreset(preset.label)} className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all ${selectedPreset === preset.label ? "bg-emerald-600 border-emerald-600 text-white" : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"}`}>{preset.label}</button>)}</div></div>
                            <div className="space-y-5">
                              <FeaturesEditor
                                access={{ limits: editLimits, disabled: editHiddenLinks, removed: editRemovedLinks }}
                                usage={user.usage || {}}
                                most={ownLimit}
                                notMine={isReseller ? writtenOut([...(resellerInfo?.hiddenSidebarLinks || []), ...(resellerInfo?.removedSidebarLinks || [])]) : []}
                                onChange={(next) => { setEditLimits(next.limits); setEditHiddenLinks(next.disabled); setEditRemovedLinks(next.removed); setSelectedPreset(""); }}
                                onReset={(key) => saveUser(user._id, "resetUsage", { resetUsage: { [key]: true } })}
                                resetting={saving === user._id + "resetUsage"}
                              />
                              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
                                <div>
                                  <p className="text-base font-bold text-slate-900">New lead alerts</p>
                                  <p className="text-sm text-slate-500 mt-0.5">They can switch on a bell for a lead pipeline and get an alert when a new lead comes in.{user.parentTenantId ? " This is a sub-user: it also has to be on for the main account." : user.isTenant ? " Off here means off for the whole team." : ""}</p>
                                </div>
                                <button type="button" role="switch" aria-checked={user.leadAlerts} aria-label="New lead alerts" disabled={saving === user._id + "leadAlerts"} onClick={() => saveNow(user, "leadAlerts", !user.leadAlerts)} className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${user.leadAlerts ? "bg-emerald-600" : "bg-gray-200"}`}><span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${user.leadAlerts ? "translate-x-6" : "translate-x-1"}`} /></button>
                              </div>
                              <button onClick={() => { if (confirm(`Start all counts of ${user.name} from 0 again?`)) saveUser(user._id, "resetAllUsage"); }} disabled={saving === user._id + "resetAllUsage"} className="flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-slate-800 disabled:opacity-50">{saving === user._id + "resetAllUsage" ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />} Start all counts from 0 again</button>
                            </div>
                            <div className="sticky bottom-3 z-10 space-y-3 rounded-2xl border border-slate-200 bg-white/95 p-3 pr-20 shadow-lg backdrop-blur">
                              <ErrorList items={limitErrors} />
                              <SaveButton label="Save features" busy={saving === user._id + "features"} disabled={limitErrors.length > 0} onClick={() => saveUser(user._id, "features")} />
                            </div>
                          </div>
                        )}
                        {/* ==================== TENANCY TAB ==================== */}
                        {editTab === "tenancy" && (
                          <div className="space-y-5 max-w-3xl">
                            <div className="p-4 bg-white rounded-xl border border-slate-200">
                              <div className="flex items-center justify-between mb-4">
                                <div><p className="text-base font-bold text-slate-900">Can this user have a team?</p><p className="text-sm text-slate-500 mt-0.5">They can then add their own users (sub-users).</p></div>
                                <button onClick={() => setEditIsTenant(!editIsTenant)} className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${editIsTenant ? "bg-emerald-600" : "bg-gray-200"}`}><span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${editIsTenant ? "translate-x-6" : "translate-x-1"}`} /></button>
                              </div>
                              {editIsTenant && <div className="mt-4 pt-4 border-t border-slate-100"><label className="text-sm font-semibold text-slate-700 mb-2 block">Total users allowed</label><input type="number" min="0" value={editMaxSubUsers} onChange={e => setEditMaxSubUsers(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm" /></div>}
                              {editIsTenant && (
                                <div className="mt-4 border-t border-slate-100 pt-4">
                                  <p className="text-base font-bold text-slate-900">Can sub-users add users too?</p>
                                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                                    <div>
                                      <label htmlFor="max-levels" className="text-sm font-semibold text-slate-800 mb-1.5 block">Who can add users?</label>
                                      <select id="max-levels" value={editMaxLevels} onChange={e => setEditMaxLevels(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm">
                                        <option value="1">Only the main account</option>
                                        <option value="2">Main account and its sub-users</option>
                                        {[3, 4, 5].map(n => <option key={n} value={String(n)}>{`Up to ${n} steps of users`}</option>)}
                                        {Number(editMaxLevels) > 5 && <option value={editMaxLevels}>{`Up to ${editMaxLevels} steps of users`}</option>}
                                        <option value="">Everyone, no limit</option>
                                      </select>
                                      <p className="mt-1 text-xs text-slate-500">Example of 3 steps: Main → Rahul → Amit → Neha. Neha can&apos;t add anyone.</p>
                                    </div>
                                    {editMaxLevels !== "1" && (
                                      <div>
                                        <label htmlFor="max-deep" className="text-sm font-semibold text-slate-800 mb-1.5 block">How many users can sub-users add?</label>
                                        <input id="max-deep" type="number" min="0" value={editMaxDeep} onChange={e => setEditMaxDeep(e.target.value)} placeholder="No limit" className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm" />
                                        <p className="mt-1 text-xs text-slate-500">For all sub-users together. Leave empty for no limit.</p>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                            {(editIsTenant || user.parentTenantId) && (
                              <div className="rounded-xl border border-slate-200 bg-white p-4">
                                <label htmlFor="number-mode" className="mb-1.5 block text-base font-bold text-slate-900">{user.parentTenantId ? "Which WhatsApp number can this user use?" : "Which WhatsApp number can their users use?"}</label>
                                <select id="number-mode" disabled={isReseller && user.numberModeBy === "admin"} value={editNumberMode} onChange={e => setEditNumberMode(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm">
                                  <option value="any">Both: same number or their own</option>
                                  <option value="shared">Only the same number</option>
                                  <option value="own">Only their own number</option>
                                </select>
                                <p className="mt-1.5 text-xs text-slate-500">
                                  {isReseller && user.numberModeBy === "admin" ? "AllChat set this, so you can't change it. " : ""}{editNumberMode === "shared" ? "They use the number of the account above them. They can't connect their own." : editNumberMode === "own" ? "Each user connects their own number. Shared numbers are taken away when you save." : "Each account decides for the users under it."}{" "}
                                  {user.parentTenantId ? "This also counts for everyone this user added. A rule on the main account comes first." : "This counts for the whole team."}
                                </p>
                              </div>
                            )}
                            <div className="flex justify-end gap-3 pt-3"><button onClick={() => saveUser(user._id, "tenancy")} disabled={saving === user._id + "tenancy"} className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-all disabled:opacity-50 text-sm">{saving === user._id + "tenancy" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save team settings</button></div>
                          </div>
                        )}
                        {/* ==================== INTEGRATIONS TAB ==================== */}
                        {editTab === "integrations" && (
                          <div className="space-y-5 max-w-3xl">
                            <div className="p-4 bg-white rounded-xl border border-slate-200">
                              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
                                <div>
                                  <p className="text-base font-bold text-slate-900">Show the Integrations section?</p>
                                  <p className="text-sm text-slate-500 mt-0.5">Hide or show the Integrations section in the user&apos;s Settings. Background syncs continue to work even if hidden.</p>
                                </div>
                                <button
                                  onClick={() => toggleHideIntegrations(user._id)}
                                  disabled={saving === user._id + "integrations"}
                                  className={`px-4 py-2 rounded-lg text-xs font-bold border transition-all flex items-center gap-1.5 shrink-0 ${
                                    editHideIntegrations
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                      : "bg-red-50 text-red-600 border-red-200 hover:bg-red-100"
                                  }`}
                                >
                                  {saving === user._id + "integrations" ? <Loader2 size={14} className="animate-spin" /> :
                                    editHideIntegrations ? <Eye size={14} /> : <EyeOff size={14} />
                                  }
                                  {editHideIntegrations ? "Unhide Integrations" : "Hide Integrations"}
                                </button>
                              </div>
                            </div>

                            <div className="p-4 bg-white rounded-xl border border-slate-200">
                              <p className="text-base font-bold text-slate-900 mb-2">Google Sheets Integration</p>
                              {user.googleSheetId ? (
                                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mt-3">
                                  <span className="px-3 py-1.5 bg-green-50 text-green-700 border border-green-200 rounded-lg text-xs font-bold">Connected</span>
                                  <div className="flex gap-2">
                                    <a href={`https://docs.google.com/spreadsheets/d/${user.googleSheetId}/edit`} target="_blank" rel="noopener noreferrer" className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg text-xs font-bold hover:bg-slate-200 transition-all flex items-center gap-1">
                                      <ExternalLink size={12} /> View Sheet
                                    </a>
                                    <button onClick={() => saveUser(user._id, "disconnectGoogle")} disabled={saving === user._id + "disconnectGoogle"} className="px-4 py-2 bg-red-50 text-red-600 border border-red-200 rounded-lg text-xs font-bold hover:bg-red-100 transition-all disabled:opacity-50 flex items-center gap-1">
                                      {saving === user._id + "disconnectGoogle" ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}Disconnect
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <p className="text-sm text-slate-500 mt-2">User has not connected a Google Account.</p>
                              )}
                            </div>

                            <div className="p-4 bg-white rounded-xl border border-slate-200">
                              <p className="text-base font-bold text-slate-900">Apps this customer can use</p>
                              <p className="text-sm text-slate-500 mt-0.5 mb-4">
                                Blocked apps show as &quot;not available&quot; on the customer&apos;s Integrations page, can&apos;t be connected, and stop working if already connected (store messages, meeting links, Google Contacts / Drive, form and automation hooks). Sub-users get the same blocks as their main account.
                              </p>
                              {(!isReseller || resellerInfo?.restApi) && (
                                <label className={`mb-4 flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 ${editRestApi ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-slate-50"}`}>
                                  <input type="checkbox" checked={editRestApi} onChange={(e) => setEditRestApi(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600" />
                                  <span><span className="block text-sm font-bold text-slate-900">Show the AllChat REST API to this customer</span><span className="block text-sm text-slate-600">It is hidden for everybody else, and API keys only work while this is on.</span></span>
                                </label>
                              )}
                              <IntegrationAppsEditor value={editDisabledApps} onChange={setEditDisabledApps} locked={isReseller ? resellerInfo?.disabledIntegrations || [] : []} />
                              <div className="flex justify-end gap-3 pt-4 mt-4 border-t border-slate-200">
                                <button onClick={() => saveUser(user._id, "integrationApps")} disabled={saving === user._id + "integrationApps"} className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-all disabled:opacity-50 text-sm">
                                  {saving === user._id + "integrationApps" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save apps
                                </button>
                              </div>
                            </div>

                            <ConnectedAppsAdminCard userId={String(user._id)} />

                            <MetaAdminCard userId={String(user._id)} />
                          </div>
                        )}
                        {/* ==================== SIDEBAR TAB ==================== */}
                        {editTab === "sidebar" && (
                          <div className="space-y-5 max-w-3xl">
                            <p className="text-base font-bold text-slate-900">Which pages can they see?</p>
                            <p className="text-sm text-slate-500">Choose for each section or link: <b className="text-slate-600">Show</b> (normal), <b className="text-slate-600">Disable</b> (stays in the sidebar but greyed out with a lock and can&apos;t be opened) or <b className="text-slate-600">Hide</b> (disappears from the sidebar completely). Disabled and hidden pages also show a locked screen if opened directly by URL, bookmark or search.</p>

                            <SidebarAccessEditor
                              value={{ disabled: editHiddenLinks, removed: editRemovedLinks }}
                              onChange={(next) => { setEditHiddenLinks(next.disabled); setEditRemovedLinks(next.removed); }}
                            />
                            {user.parentTenantId && (
                              <p className="text-sm text-slate-500">This is a sub-user: its tenant can also restrict links, and anything turned off for the tenant stays off for it.</p>
                            )}

                            <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
                              
                              <button onClick={() => saveUser(user._id, "sidebar")} disabled={saving === user._id + "sidebar"} className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-all disabled:opacity-50 text-sm">
                                {saving === user._id + "sidebar" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save menu
                              </button>
                            </div>
                          </div>
                        )}
                        {/* ==================== REPORTS TAB ==================== */}
                        {editTab === "reports" && (
                          <div className="space-y-5 max-w-3xl">
                            <p className="text-base font-bold text-slate-900">Buttons in Campaign Reports</p>
                            <p className="text-sm text-slate-500">Hide or show specific action buttons in the user&lsquo;s Campaign Reports page. Hidden buttons cannot be accessed by the user.</p>

                            <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
                              {[
                                { key: "brief", label: "Brief Report Button" },
                                { key: "loadSheet", label: "Load Shared Sheet Button" },
                                { key: "generateReport", label: "Generate Standalone Report Button" },
                                { key: "downloadExcel", label: "Download Excel Button" }
                              ].map(btn => (
                                <div key={btn.key} className="flex items-center justify-between p-2 bg-slate-50 rounded-lg">
                                  <span className="text-sm text-slate-700 font-medium">{btn.label}</span>
                                  <button
                                    onClick={() => {
                                      if (editHiddenReports.includes(btn.key)) {
                                        setEditHiddenReports(editHiddenReports.filter(l => l !== btn.key));
                                      } else {
                                        setEditHiddenReports([...editHiddenReports, btn.key]);
                                      }
                                    }}
                                    className={`relative inline-flex h-5 w-10 items-center rounded-full transition-colors ${
                                      editHiddenReports.includes(btn.key) ? "bg-gray-300" : "bg-emerald-500"
                                    }`}
                                  >
                                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${editHiddenReports.includes(btn.key) ? "translate-x-1" : "translate-x-5"}`} />
                                  </button>
                                </div>
                              ))}
                            </div>

                            <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
                              
                              <button onClick={() => saveUser(user._id, "reports")} disabled={saving === user._id + "reports"} className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-all disabled:opacity-50 text-sm">
                                {saving === user._id + "reports" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save
                              </button>
                            </div>
                          </div>
                        )}
                        {/* ==================== ✅ MSG BILLING TAB (with free quota) ==================== */}
                        {editTab === "msgBilling" && (
                          <div className="space-y-5 max-w-3xl">
                            <div className="p-4 bg-white rounded-xl border border-slate-200">
                              <div className="flex items-center justify-between mb-4">
                                <div>
                                  <p className="text-base font-bold text-slate-900">Charge for normal messages too?</p>
                                  <p className="text-sm text-slate-500 mt-0.5">Template messages are always charged. This adds a price for all other messages: from workflows, forms and the AI, everything your clients send in Live Chat, and order updates.</p>
                                </div>
                                <button
                                  onClick={() => setEditMsgBillingEnabled(!editMsgBillingEnabled)}
                                  disabled={isReseller && !!resellerInfo?.outgoingMessageBillingEnabled && editMsgBillingEnabled}
                                  title={isReseller && resellerInfo?.outgoingMessageBillingEnabled ? "On for your account, so it stays on for customers" : undefined}
                                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-60 ${editMsgBillingEnabled ? "bg-emerald-600" : "bg-gray-200"}`}
                                >
                                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${editMsgBillingEnabled ? "translate-x-6" : "translate-x-1"}`} />
                                </button>
                              </div>

                              {editMsgBillingEnabled && (
                                <div className="mt-4 pt-4 border-t border-slate-100 space-y-4">
                                  {/* Price per outgoing message */}
                                  <div>
                                    <label className="text-sm font-semibold text-slate-700 mb-2 block">Price of one message (₹)</label>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min={isReseller && resellerInfo?.outgoingMessageBillingEnabled ? resellerInfo.pricePerOutgoingMessage : 0}
                                      value={editMsgPrice}
                                      onChange={e => setEditMsgPrice(e.target.value)}
                                      className={`w-full px-4 py-2.5 bg-slate-50 border ${isReseller && resellerInfo?.outgoingMessageBillingEnabled && r2(editMsgPrice) < r2(resellerInfo.pricePerOutgoingMessage) ? "border-red-400 text-red-700" : "border-slate-200"} rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm`}
                                    />
                                    <p className="text-sm text-slate-500 mt-1">Taken for every message from a workflow, a form, the AI or Live Chat (text, photo, voice note, file).{!isReseller && " Meta charges ₹0.115 plus GST for one in India, after 1,000 free ones a month for each number."}</p>
                                    {isReseller && resellerInfo?.outgoingMessageBillingEnabled && <p className="text-xs text-amber-600 mt-0.5">Lowest you can set: {formatINR(resellerInfo.pricePerOutgoingMessage)}. Message billing must stay on.</p>}
                                  </div>

                                  {/* ✅ Free message quota card */}
                                  <div className="p-4 bg-violet-50 border border-violet-200 rounded-xl">
                                    <div className="flex items-start gap-2 mb-3">
                                      <Gift size={16} className="text-violet-600 shrink-0 mt-0.5" />
                                      <div>
                                        <p className="text-sm font-bold text-violet-900">Free messages</p>
                                        <p className="text-xs text-violet-600 mt-0.5">These are free. After them, every message is charged.</p>
                                      </div>
                                    </div>
                                    <label className="text-xs font-semibold text-violet-700 mb-2 block">How many?</label>
                                    <input
                                      type="number"
                                      min="0"
                                      step="1"
                                      max={isReseller && resellerInfo ? resellerInfo.freeOutgoingMessages || 0 : undefined}
                                      value={editFreeMsgCount}
                                      onChange={e => setEditFreeMsgCount(e.target.value)}
                                      className={`w-full px-4 py-2.5 bg-white border ${isReseller && resellerInfo && (Number(editFreeMsgCount) || 0) > (resellerInfo.freeOutgoingMessages || 0) ? "border-red-400 text-red-700" : "border-violet-200"} rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm font-bold`}
                                    />
                                    {isReseller && resellerInfo && <p className="text-xs text-amber-600 mt-1">Most you can give: {resellerInfo.freeOutgoingMessages || 0} free messages.</p>}
                                    <p className="mt-1.5 text-xs text-violet-600">0 = no free messages</p>

                                    {/* Usage progress bar */}
                                    {editMsgBillingEnabled && (
                                      <div className="mt-3 pt-3 border-t border-violet-200">
                                        <div className="flex items-center justify-between mb-1.5">
                                          <span className="text-xs font-semibold text-violet-700">Used</span>
                                          <span className="text-xs font-bold text-violet-900">
                                            {editMsgSentCount} / {editFreeMsgCount || 0}
                                          </span>
                                        </div>
                                        <div className="w-full h-2 bg-white rounded-full overflow-hidden border border-violet-200">
                                          <div
                                            className="h-full bg-gradient-to-r from-violet-500 to-purple-500 transition-all"
                                            style={{
                                              width: `${Math.min(100, (editMsgSentCount / Math.max(1, Number(editFreeMsgCount) || 1)) * 100)}%`
                                            }}
                                          />
                                        </div>
                                        <p className="text-xs text-violet-500 mt-1.5">
                                          {Number(editFreeMsgCount) > 0 && editMsgSentCount >= Number(editFreeMsgCount)
                                            ? "The free messages are used up. The next one is charged."
                                            : Number(editFreeMsgCount) > 0
                                            ? `${Number(editFreeMsgCount) - editMsgSentCount} free messages left.`
                                            : "No free messages: all are charged."}
                                        </p>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>

                            <ErrorList items={msgBillingErrors} />
                            <div className="flex justify-end gap-3 pt-3">
                              
                              <button
                                onClick={() => saveUser(user._id, "msgBilling")}
                                disabled={saving === user._id + "msgBilling" || msgBillingErrors.length > 0}
                                className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-all disabled:opacity-50 text-sm"
                              >
                                {saving === user._id + "msgBilling" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save
                              </button>
                            </div>
                          </div>
                        )}
                        {/* ==================== WHITE LABEL TAB ==================== */}
                        {/* ==================== RESELLER TAB (AllChat admin only) ==================== */}
                        {!isReseller && editTab === "reseller" && (
                          <div className="space-y-5 max-w-3xl">
                            <div className="p-4 bg-white rounded-xl border border-slate-200">
                              <div className="flex items-center justify-between gap-4">
                                <div>
                                  <p className="text-base font-bold text-slate-900">Make this account a Reseller</p>
                                  <p className="text-sm text-slate-500 mt-0.5">They get their own Admin Panel to create and manage customers. Customer prices can&apos;t go below this account&apos;s prices, and recharging a customer uses this account&apos;s wallet.</p>
                                </div>
                                <button onClick={() => setEditIsReseller(!editIsReseller)} className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${editIsReseller ? "bg-emerald-600" : "bg-gray-200"}`}><span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${editIsReseller ? "translate-x-6" : "translate-x-1"}`} /></button>
                              </div>
                              {editIsReseller && (
                                <div className="mt-4 pt-4 border-t border-slate-100">
                                  <label className="text-sm font-semibold text-slate-700 mb-2 block">Max customers they can create</label>
                                  <input type="number" min="0" value={editMaxCustomers} onChange={e => setEditMaxCustomers(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm" />
                                  <p className="text-sm text-slate-500 mt-1">Currently {user.resellerCustomers || 0} customers. Their customers&apos; sub-users don&apos;t count.</p>
                                </div>
                              )}
                            </div>
                            <div className="flex justify-end gap-3 pt-3"><button onClick={() => saveUser(user._id, "reseller")} disabled={saving === user._id + "reseller"} className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-all disabled:opacity-50 text-sm">{saving === user._id + "reseller" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save</button></div>
                          </div>
                        )}
                        {!isReseller && editTab === "whitelabel" && (
                          <WhiteLabelTab userId={user._id} onClose={() => setEditTab("overview")} />
                        )}
                        {!isReseller && editTab === "logins" && <UserLoginsTab userId={user._id} userName={user.name} />}
                        {/* ==================== LOGS TAB ==================== */}
                        {editTab === "logs" && (
                          <div className="space-y-5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div>
                                <p className="text-base font-bold text-slate-900 flex items-center gap-2"><History size={16} /> All recharges</p>
                                <p className="text-sm text-slate-500 mt-0.5">Every time balance was added. What you take away from it is already subtracted.</p>
                              </div>
                              <div className="relative w-full sm:w-72">
                                <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                                <input
                                  value={logsSearch}
                                  onChange={e => { setLogsSearch(e.target.value); setLogsPage(1); }}
                                  placeholder="Search by description or amount..."
                                  className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 outline-none transition-all"
                                />
                              </div>
                            </div>

                            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                              {logsLoading ? (
                                <div className="flex justify-center items-center h-48">
                                  <Loader2 className="w-7 h-7 animate-spin text-amber-500" />
                                </div>
                              ) : logsTransactions.length === 0 ? (
                                <div className="flex flex-col items-center justify-center h-48 text-slate-400">
                                  <FileText className="w-10 h-10 mb-2 text-slate-200" />
                                  <p className="font-medium text-slate-500 text-sm">No recharges yet</p>
                                </div>
                              ) : (
                                <div className="overflow-x-auto">
                                  <table className="w-full text-sm">
                                    <thead className="bg-slate-50 border-b border-slate-200">
                                      <tr>
                                        <th className="px-4 py-3 text-left text-sm font-semibold text-slate-700">Date</th>
                                        <th className="px-4 py-3 text-left text-sm font-semibold text-slate-700">Description</th>
                                        <th className="px-4 py-3 text-left text-sm font-semibold text-slate-700">Status</th>
                                        <th className="px-4 py-3 text-right text-sm font-semibold text-slate-700">Amount</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {logsTransactions.map((tx) => (
                                        <tr key={tx._id} className="hover:bg-slate-50 transition-colors">
                                          <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                                            {new Date(tx.createdAt).toLocaleString()}
                                          </td>
                                          <td className="px-4 py-3">
                                            <div className="flex items-start gap-3">
                                              <div className="p-2 rounded-lg bg-emerald-50">
                                                <ArrowDownCircle className="w-4 h-4 text-emerald-600" />
                                              </div>
                                              <div className="flex-1">
                                                <p className="font-semibold text-slate-900 text-sm">{tx.description}</p>
                                                {tx.metadata?.campaignName && tx.metadata.campaignName !== "-" && (
                                                  <p className="text-xs text-slate-500 mt-0.5">Campaign: <span className="font-medium">{tx.metadata.campaignName}</span></p>
                                                )}
                                                {tx.metadata?.phone && (
                                                  <p className="text-sm text-slate-500 font-mono mt-0.5">To: {tx.metadata.phone}</p>
                                                )}
                                              </div>
                                            </div>
                                          </td>
                                          <td className="px-4 py-3">
                                            {tx.status === "success" || tx.status === "completed" ? (
                                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-100">
                                                <CheckCircle2 size={10} /> Success
                                              </span>
                                            ) : tx.status === "failed" || tx.status === "pending" ? (
                                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-red-50 text-red-700 border border-red-100">
                                                <XCircle size={10} /> {tx.status}
                                              </span>
                                            ) : (
                                              <span className="text-xs text-slate-500 capitalize">{tx.status}</span>
                                            )}
                                          </td>
                                          <td className="px-4 py-3 text-right whitespace-nowrap">
                                            <span className="font-bold text-sm text-emerald-600">+ {formatINR(tx.amount)}</span>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}

                              {!logsLoading && logsTransactions.length > 0 && logsTotalPages > 1 && (
                                <div className="flex flex-wrap justify-center items-center gap-2 sm:gap-3 p-3 border-t border-slate-100 bg-slate-50">
                                  <button
                                    onClick={() => setLogsPage(1)}
                                    disabled={logsPage === 1}
                                    className="flex items-center gap-1 px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 transition-colors"
                                    title="First Page"
                                  >
                                    <ChevronsLeft size={14} />
                                  </button>
                                  <button
                                    onClick={() => setLogsPage(prev => Math.max(prev - 1, 1))}
                                    disabled={logsPage === 1}
                                    className="flex items-center gap-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 transition-colors"
                                  >
                                    <ChevronLeft size={14} /> Prev
                                  </button>
                                  <span className="text-xs font-bold text-slate-700">
                                    Page {logsPage} of {logsTotalPages}
                                  </span>
                                  <button
                                    onClick={() => setLogsPage(prev => Math.min(prev + 1, logsTotalPages))}
                                    disabled={logsPage === logsTotalPages}
                                    className="flex items-center gap-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 transition-colors"
                                  >
                                    Next <ChevronRight size={14} />
                                  </button>
                                  <button
                                    onClick={() => setLogsPage(logsTotalPages)}
                                    disabled={logsPage === logsTotalPages}
                                    className="flex items-center gap-1 px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 transition-colors"
                                    title="Last Page"
                                  >
                                    <ChevronsRight size={14} />
                                  </button>
                                </div>
                              )}
                            </div>

                            <div className="flex justify-end pt-3 border-t border-slate-200">
                              
                            </div>
                          </div>
                        )}
              </section>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ==================== ALL USERS ====================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Sidebar />
      <main className="p-4 sm:p-6 md:ml-64 lg:p-8">
        <div className="mx-auto max-w-7xl">
        {!isReseller && <AdminNav />}
        <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{isReseller ? "Your customers" : "Users"}</h1>
            <p className="mt-0.5 text-sm text-slate-500">Click a name to change anything for that {isReseller ? "customer" : "user"}.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isReseller && <PanelPasswordButton />}
            <button onClick={() => { fetchUsers(); fetchRequests(); }} disabled={loading} title="Load again" aria-label="Load again" className="rounded-xl border border-slate-200 bg-white p-3 text-slate-600 hover:bg-slate-50"><RefreshCw size={17} className={loading ? "animate-spin text-emerald-600" : ""} /></button>
            {!isReseller && <button onClick={() => setShowDeleted(true)} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"><Trash2 size={16} /> Deleted users</button>}
            <button onClick={() => setShowCreateModal(true)} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700"><UserPlus size={17} /> {isReseller ? "New customer" : "New user"}</button>
          </div>
        </header>

        {isReseller && resellerInfo && (
          <div className="mb-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-4 sm:p-5 shadow-sm">
              <p className="text-sm font-semibold text-emerald-600 flex items-center gap-1"><Wallet size={11} /> Your wallet</p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-700">{formatINR(resellerInfo.balance || 0)}</p>
              <p className="text-xs text-slate-500">Recharging a customer takes the amount from here. Ask AllChat to top it up.</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
              <p className="text-sm font-semibold text-slate-500 flex items-center gap-1"><Users size={11} /> Customers</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">{resellerInfo.customers}/{resellerInfo.maxCustomers}</p>
              <p className="text-xs text-slate-500">Main customer accounts you can create. Their sub-users don&apos;t count.</p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 sm:p-5 shadow-sm">
              <p className="text-sm font-semibold text-amber-700 flex items-center gap-1"><IndianRupee size={11} /> Your prices (lowest you can set)</p>
              {(resellerInfo.enabledCountries || []).length > 0 ? (
                <div className="mt-1 space-y-0.5">
                  {(resellerInfo.enabledCountries || []).slice(0, 3).map((c: any) => (
                    <p key={c.code} className="text-xs font-extrabold text-slate-900">
                      {c.name || `+${c.code}`}: M {formatINR(Number(c.priceMarketing) || 0)} · U {formatINR(Number(c.priceUtility) || 0)} · A {formatINR(Number(c.priceAuthentication) || 0)}
                    </p>
                  ))}
                  {(resellerInfo.enabledCountries || []).length > 3 && <p className="text-xs text-slate-500">+{resellerInfo.enabledCountries.length - 3} more countries</p>}
                </div>
              ) : (
                <p className="mt-1 text-xs font-semibold text-slate-600">No country prices set for you yet.</p>
              )}
              <p className="text-xs text-slate-500">
                {resellerInfo.outgoingMessageBillingEnabled ? `Per message: ${formatINR(resellerInfo.pricePerOutgoingMessage)}. ` : ""}
                You can charge customers more, never less.
              </p>
            </div>
          </div>
        )}

        {!isReseller && requests.length > 0 && (
          <div className="mb-6 bg-white rounded-2xl border border-amber-200 shadow-sm p-5">
            <h2 className="text-lg font-bold text-amber-700 mb-4 flex items-center gap-2">
              <AlertCircle size={18} /> Waiting for your OK ({requests.length})
            </h2>
            <div className="space-y-3">
              {requests.map(req => (
                <div key={req._id} className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 bg-amber-50 rounded-xl border border-amber-100 gap-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-white rounded-lg border border-amber-200 mt-0.5">
                      <Phone size={16} className="text-amber-600" />
                    </div>
                    <div>
                      <p className="font-bold text-gray-900 text-sm">{req.userName}</p>
                      <p className="text-xs text-indigo-600 font-bold mt-0.5">
                        {req.requestType === "edit" ? "Editing Existing Number" : "Adding New Number"}: {req.name || "WhatsApp Number"}
                      </p>
                      <div className="text-xs text-gray-600 mt-1 space-y-0.5 font-mono">
                        {req.wabaId && <p>WABA ID: <span className="font-semibold">{req.wabaId}</span></p>}
                        {req.whatsappPhoneNumberId && <p>Phone ID: <span className="font-semibold">{req.whatsappPhoneNumberId}</span></p>}
                        <p className="text-emerald-600 font-bold flex items-center gap-1"><KeyRound size={10} /> {req.whatsappAccessToken ? "New Token Provided" : "No Token Change"}</p>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button onClick={() => handleProcessRequest(req._id, "approve")} disabled={processingReqId === req._id} className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-500 text-white rounded-lg text-xs font-bold hover:bg-emerald-600 transition-all disabled:opacity-50">
                      {processingReqId === req._id ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Approve
                    </button>
                    <button onClick={() => handleProcessRequest(req._id, "reject")} disabled={processingReqId === req._id} className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2 bg-red-500 text-white rounded-lg text-xs font-bold hover:bg-red-600 transition-all disabled:opacity-50">
                      <X size={14} /> Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!isReseller && (
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: "All users", value: String(users.length), icon: Users, tone: "bg-slate-100 text-slate-600" },
              { label: "Active", value: String(activeCount), icon: BadgeCheck, tone: "bg-emerald-50 text-emerald-600" },
              { label: "Balance they have now", value: formatINR(main.reduce((n, u) => n + (u.balance || 0), 0)), icon: Wallet, tone: "bg-sky-50 text-sky-600" },
              { label: "Balance added so far", value: formatINR(main.reduce((n, u) => n + (u.totalRecharged || 0), 0)), icon: IndianRupee, tone: "bg-violet-50 text-violet-600" },
            ].map((c) => (
              <div key={c.label} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <span className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl xl:flex ${c.tone}`}><c.icon size={20} /></span>
                <div className="min-w-0"><p className="text-sm text-slate-500">{c.label}</p><p className="text-lg font-bold tabular-nums xl:text-xl">{c.value}</p></div>
              </div>
            ))}
          </div>
        )}

        <UserList
          users={users}
          loading={loading}
          money={formatINR}
          busy={(id, action) => (action === "open" ? openingId === id : action === "delete" ? deletingId === id : saving === id + action)}
          onManage={(u) => startEdit(u)}
          onOpen={openDashboard}
          onSuspend={(u) => { if (window.confirm(`Suspend ${u.name}? They can't use their account until you make it active again.`)) saveUser(u._id, "suspend", { suspendReason: "Suspended by admin" }); }}
          onReactivate={(u) => saveUser(u._id, "reactivate")}
          onDelete={(u) => (isReseller ? handleDeleteUser(u._id, u.name) : setToDelete({ _id: u._id, name: u.name }))}
        />
        </div>
      </main>

      {toDelete && <DeleteUserDialog user={toDelete} onClose={() => setToDelete(null)} onDeleted={fetchUsers} />}
      {showDeleted && <DeletedUsersDialog onClose={() => setShowDeleted(false)} onRestored={fetchUsers} />}

      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 relative">
            <button onClick={() => setShowCreateModal(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><X size={20} /></button>
            <div className="flex items-center gap-3 mb-6"><div className="p-2 bg-emerald-50 rounded-xl"><UserPlus className="w-5 h-5 text-emerald-600" /></div><h2 className="text-xl font-bold">{isReseller ? "New customer" : "New user"}</h2></div>
            <form onSubmit={handleCreateUser} className="space-y-4">
              <div><label className="text-sm font-semibold text-slate-700 mb-2 block">Login name</label><input type="text" value={newUser.name} onChange={e => setNewUser({ ...newUser, name: e.target.value })} required className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all" /></div>
              <div><label className="text-sm font-semibold text-slate-700 mb-2 block">Password</label><PasswordInput value={newUser.password} onChange={e => setNewUser({ ...newUser, password: e.target.value })} required className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all" /></div>
              <button type="submit" disabled={creatingUser} className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-all disabled:opacity-50">{creatingUser ? <Loader2 size={18} className="animate-spin" /> : <UserPlus size={18} />} Create</button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
