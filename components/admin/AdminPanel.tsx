/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useState, useEffect } from "react";
import Sidebar from "@/components/Sidebar";
import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { LIMIT_RESOURCE_DEFS, defaultLimits } from "@/lib/limitResources";
import SidebarAccessEditor from "@/components/access/SidebarAccessEditor";
import PanelPasswordButton from "@/components/PanelPasswordButton";
import { namesAbove } from "@/lib/tree";
import UserLoginsTab from "@/components/admin/UserLoginsTab";
import WhiteLabelTab from "@/components/admin/WhiteLabelTab";
import {
  Loader2, Shield, Wallet, IndianRupee, Save, RefreshCw,
  Users, AlertCircle, Eye, EyeOff, LogIn,
  Search, Filter, Clock, Phone, Building2, KeyRound,
  Ban, Play, ExternalLink, CalendarDays, X,
  Zap, CreditCard, UserCog,
  AlertTriangle, BadgeCheck,
  User, Lock, Megaphone, 
  Tag, GitBranch, FileText, Send, UserPlus, ClipboardList,
  RotateCcw, Gauge, Package, Trash2, Check, Globe, LayoutGrid, BarChart3, Bot,
  History, ArrowDownCircle, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  CheckCircle2, XCircle, MessageSquare, Gift, Sparkles,
  Droplets, FolderTree, Boxes, FileSpreadsheet, ListTree, Kanban, CalendarCheck, ListFilter, QrCode, SlidersHorizontal, MessageCircleCode, Cpu,
} from "lucide-react";
import { toast } from "react-toastify";
import MetaAdminCard from "@/components/admin/MetaAdminCard";
import IntegrationAppsEditor from "@/components/admin/IntegrationAppsEditor";
import { DeletedUsersDialog, DeleteUserDialog } from "@/components/admin/DeletedUsers";
import ConnectedAppsAdminCard from "@/components/admin/ConnectedAppsAdminCard";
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

const PERIOD_OPTIONS = [
  { value: "day", label: "Per Day" }, { value: "month", label: "Per Month" }, { value: "year", label: "Per Year" },
  { value: "total", label: "Total (Lifetime)" }, { value: "unlimited", label: "Unlimited ♾️" },
];

// Icon + colour for each limit; the list itself comes from lib/limitResources.
const LIMIT_STYLE: Record<string, { icon: any; color: string }> = {
  templates: { icon: FileText, color: "blue" }, testMessages: { icon: Send, color: "violet" }, whatsappNumbers: { icon: Phone, color: "indigo" },
  campaigns: { icon: Megaphone, color: "rose" }, dripCampaigns: { icon: Droplets, color: "cyan" },
  products: { icon: Package, color: "amber" }, categories: { icon: FolderTree, color: "orange" }, catalogues: { icon: Boxes, color: "emerald" },
  workflows: { icon: GitBranch, color: "emerald" }, aiAgents: { icon: Bot, color: "teal" }, tags: { icon: Tag, color: "orange" },
  optNumbers: { icon: UserPlus, color: "cyan" }, forms: { icon: ClipboardList, color: "amber" },
  sheetSyncs: { icon: FileSpreadsheet, color: "emerald" }, sheetCampaigns: { icon: ListTree, color: "teal" },
  leadTypes: { icon: Kanban, color: "violet" }, appointments: { icon: CalendarCheck, color: "rose" },
  segments: { icon: ListFilter, color: "indigo" }, smartQrs: { icon: QrCode, color: "blue" }, webWidgets: { icon: MessageCircleCode, color: "teal" }, telegramBroadcasts: { icon: Send, color: "sky" }, telegramReplies: { icon: MessageSquare, color: "sky" },
  contacts: { icon: Users, color: "emerald" }, customFields: { icon: SlidersHorizontal, color: "violet" },
  socialAccounts: { icon: Globe, color: "blue" }, socialPosts: { icon: LayoutGrid, color: "rose" },
  socialReplies: { icon: MessageSquare, color: "indigo" }, metaAdCampaigns: { icon: Megaphone, color: "violet" },
  leadWhatsApp: { icon: Send, color: "emerald" },
  storeConnections: { icon: Boxes, color: "violet" }, storeMessages: { icon: Send, color: "amber" },
};

const LIMIT_RESOURCES_CONFIG = LIMIT_RESOURCE_DEFS.map(d => ({ ...d, icon: LIMIT_STYLE[d.key]?.icon || Gauge, color: LIMIT_STYLE[d.key]?.color || "blue" }));
const LIMIT_GROUPS = Array.from(new Set(LIMIT_RESOURCE_DEFS.map(d => d.group)));

const DEFAULT_LIMITS: Record<string, { max: number; period: string }> = defaultLimits();

/** Presets list only the limited resources; everything else stays unlimited. */
const makePreset = (label: string, values: Record<string, [number, string]>) => ({
  label,
  limits: { ...defaultLimits(), ...Object.fromEntries(Object.entries(values).map(([k, [max, period]]) => [k, { max, period }])) } as Record<string, { max: number; period: string }>,
});

const LIMIT_PRESETS = [
  makePreset("Free Tier", { tags: [5, "month"], workflows: [2, "total"], templates: [3, "total"], testMessages: [5, "day"], campaigns: [2, "month"], dripCampaigns: [1, "month"], optNumbers: [50, "total"], forms: [2, "total"], whatsappNumbers: [1, "total"], aiAgents: [1, "total"], products: [10, "total"], categories: [3, "total"], catalogues: [1, "total"], sheetSyncs: [1, "total"], sheetCampaigns: [2, "month"], leadTypes: [3, "total"], appointments: [20, "month"], segments: [3, "total"], telegramBroadcasts: [2, "month"], telegramReplies: [200, "month"], webWidgets: [1, "total"], smartQrs: [1, "total"], contacts: [500, "total"], customFields: [3, "total"], storeConnections: [1, "total"], storeMessages: [100, "month"] }),
  makePreset("Basic", { tags: [50, "month"], workflows: [5, "total"], templates: [10, "total"], testMessages: [20, "day"], campaigns: [5, "month"], dripCampaigns: [3, "month"], optNumbers: [500, "total"], forms: [5, "total"], whatsappNumbers: [2, "total"], aiAgents: [3, "total"], products: [50, "total"], categories: [10, "total"], catalogues: [3, "total"], sheetSyncs: [3, "total"], sheetCampaigns: [5, "month"], leadTypes: [10, "total"], appointments: [100, "month"], segments: [10, "total"], telegramBroadcasts: [10, "month"], telegramReplies: [2000, "month"], webWidgets: [3, "total"], smartQrs: [3, "total"], contacts: [5000, "total"], customFields: [10, "total"], storeConnections: [1, "total"], storeMessages: [1000, "month"] }),
  makePreset("Pro", { tags: [200, "month"], workflows: [20, "total"], templates: [50, "total"], testMessages: [100, "day"], campaigns: [20, "month"], dripCampaigns: [10, "month"], optNumbers: [5000, "total"], forms: [20, "total"], whatsappNumbers: [5, "total"], aiAgents: [10, "total"], products: [500, "total"], categories: [50, "total"], catalogues: [10, "total"], sheetSyncs: [10, "total"], sheetCampaigns: [20, "month"], leadTypes: [50, "total"], appointments: [1000, "month"], segments: [50, "total"], telegramBroadcasts: [50, "month"], telegramReplies: [20000, "month"], webWidgets: [10, "total"], smartQrs: [10, "total"], contacts: [50000, "total"], customFields: [30, "total"], storeConnections: [3, "total"], storeMessages: [10000, "month"] }),
  makePreset("Enterprise", {}),
];


type LimitValue = { max: number; period: string };
type EditTab = "billing" | "plan" | "account" | "credentials" | "limits" | "tenancy" | "integrations" | "sidebar" | "reports" | "logs" | "msgBilling" | "whitelabel" | "reseller" | "logins";

function getLimitColor(color: string) {
  const map: Record<string, any> = {
    orange: { bg: "bg-orange-50", border: "border-orange-200", iconBg: "bg-orange-100", iconText: "text-orange-600", inputBorder: "border-orange-200", inputFocus: "focus/30 focus" },
    emerald: { bg: "bg-emerald-50", border: "border-emerald-200", iconBg: "bg-emerald-100", iconText: "text-emerald-600", inputBorder: "border-emerald-200", inputFocus: "focus/30 focus" },
    blue: { bg: "bg-blue-50", border: "border-blue-200", iconBg: "bg-blue-100", iconText: "text-blue-600", inputBorder: "border-blue-200", inputFocus: "focus/30 focus" },
    violet: { bg: "bg-violet-50", border: "border-violet-200", iconBg: "bg-violet-100", iconText: "text-violet-600", inputBorder: "border-violet-200", inputFocus: "focus/30 focus" },
    rose: { bg: "bg-rose-50", border: "border-rose-200", iconBg: "bg-rose-100", iconText: "text-rose-600", inputBorder: "border-rose-200", inputFocus: "focus/30 focus" },
    cyan: { bg: "bg-cyan-50", border: "border-cyan-200", iconBg: "bg-cyan-100", iconText: "text-cyan-600", inputBorder: "border-cyan-200", inputFocus: "focus/30 focus" },
    amber: { bg: "bg-amber-50", border: "border-amber-200", iconBg: "bg-amber-100", iconText: "text-amber-600", inputBorder: "border-amber-200", inputFocus: "focus/30 focus" },
    indigo: { bg: "bg-indigo-50", border: "border-indigo-200", iconBg: "bg-indigo-100", iconText: "text-indigo-600", inputBorder: "border-indigo-200", inputFocus: "focus/30 focus" },
    teal: { bg: "bg-teal-50", border: "border-teal-200", iconBg: "bg-teal-100", iconText: "text-teal-600", inputBorder: "border-teal-200", inputFocus: "focus/30 focus" },
    sky: { bg: "bg-sky-50", border: "border-sky-200", iconBg: "bg-sky-100", iconText: "text-sky-600", inputBorder: "border-sky-200", inputFocus: "focus/30 focus" },
  };
  return map[color] || map.orange;
}

/**
 * The admin panel, in two modes:
 *   - "admin": AllChat's panel (admin key), every user in the database.
 *   - "reseller": a reseller's panel (its own login), only its customers and their sub-users.
 *     No White Label / Reseller tabs, no configuration requests; prices can't go below
 *     the reseller's own and recharges come out of the reseller's wallet (checked on the server).
 */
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
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editTab, setEditTab] = useState<EditTab>("billing");
  const [editRecharge, setEditRecharge] = useState("");
  const [editPlanDuration, setEditPlanDuration] = useState("1mo");
  const [editCustomDuration, setEditCustomDuration] = useState("");
  const [editSuspendReason, setEditSuspendReason] = useState("");

  const [editPriceMarketing, setEditPriceMarketing] = useState("0.90");
  const [editPriceUtility, setEditPriceUtility] = useState("0.50");
  const [editPriceAuthentication, setEditPriceAuthentication] = useState("0.30");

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
  const getUsagePercent = (usage: any, limit: any) => (!usage || !limit || limit.period === "unlimited" || limit.max <= 0) ? 0 : Math.min(100, Math.round(((usage.count || 0) / limit.max) * 100));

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

  const startEdit = (user: any, tab: EditTab = "billing") => {
    setEditingUserId(user._id);
    setEditTab(tab);
    setEditPriceMarketing(user.priceMarketing?.toString() || "0.90");
    setEditPriceUtility(user.priceUtility?.toString() || "0.50");
    setEditPriceAuthentication(user.priceAuthentication?.toString() || "0.30");

    // ✅ Load Message Billing settings
    setEditMsgBillingEnabled(user.outgoingMessageBillingEnabled || false);
    setEditMsgPrice(user.pricePerOutgoingMessage?.toString() || "0.50");
    // ✅ Load free quota settings
    setEditFreeMsgCount(user.freeOutgoingMessages?.toString() || "0");
    setEditMsgSentCount(user.outgoingMessagesSent || 0);

    setEditMaxCountries(user.maxEnabledCountries?.toString() || "0");
    setEditEnabledCountries(user.enabledCountries || []);

    setEditRecharge(""); setEditPlanDuration(user.planDuration || "1mo"); setEditCustomDuration(""); setEditSuspendReason("");
    setEditName(user.name || ""); setEditPassword(""); setEditPhoneNumberId(user.whatsappPhoneNumberId || "");
    setEditWabaId(user.wabaId || ""); setEditAccessToken("");
    setShowPassword(false); setShowAccessToken(false);
    setEditIsTenant(user.isTenant || false); setEditMaxSubUsers(user.maxSubUsers?.toString() || "0");
    setEditNumberMode(user.numberMode || "any"); setEditPanelPassword("");
    setEditMaxLevels(user.maxUserLevels > 0 ? String(user.maxUserLevels) : ""); setEditMaxDeep(user.maxDeepUsers >= 0 ? String(user.maxDeepUsers) : "");
    setEditHideIntegrations(user.hideIntegrations || false);
    setEditDisabledApps(user.disabledIntegrations || []);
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

  const cancelEdit = () => { setEditingUserId(null); setEditTab("billing"); };

  const updateLimitField = (resource: string, field: "max" | "period", value: number | string) => {
    setEditLimits(prev => {
      const current = { ...prev[resource] };
      if (field === "period") { current.period = value as string; if (value === "unlimited") current.max = -1; else if (current.max === -1) current.max = 0; }
      else { current.max = value as number; }
      return { ...prev, [resource]: current };
    });
    setSelectedPreset("");
  };

  const applyPreset = (presetLabel: string) => {
    const preset = LIMIT_PRESETS.find(p => p.label === presetLabel);
    if (preset) { setEditLimits({ ...preset.limits }); setSelectedPreset(presetLabel); toast.info(`Applied "${presetLabel}" limits preset`); }
  };

  const saveUser = async (userId: string, action: string, extraData?: any) => {
    setSaving(userId + action);
    try {
      const body: any = { userId, action, ...extraData };

      if (action === "billing") {
        // Category prices are hidden and left unchanged (charging uses country prices)
        if (editRecharge !== "" && Number(editRecharge) > 0) body.rechargeAmount = Number(editRecharge);

        body.maxEnabledCountries = Number(editMaxCountries) || 0;
        body.enabledCountries = editEnabledCountries.map((c: any) => ({
          name: String(c.name || ""),
          code: String(c.code || "").replace(/\D/g, ""),
          priceMarketing: Number(c.priceMarketing) || 0,
          priceUtility: Number(c.priceUtility) || 0,
          priceAuthentication: Number(c.priceAuthentication) || 0
        }));
      }
      if (action === "plan") { body.activatePlan = true; body.planDuration = editCustomDuration || editPlanDuration; }
      if (action === "clearPlan") body.clearPlan = true;
      if (action === "suspend") { body.suspendAccount = true; body.suspendReason = editSuspendReason || "Suspended by admin"; }
      if (action === "reactivate") body.reactivateAccount = true;
      if (action === "credentials") {
        body.whatsappPhoneNumberId = editPhoneNumberId; body.wabaId = editWabaId;
        if (editAccessToken.trim() !== "") body.whatsappAccessToken = editAccessToken;
        if (editName.trim() !== "") body.name = editName; if (editPassword.trim() !== "") body.password = editPassword;
      }
      if (action === "limits") body.limits = editLimits;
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
      if (action === "integrationApps") { body.disabledIntegrations = editDisabledApps; }
      if (action === "sidebar") { body.hiddenSidebarLinks = editHiddenLinks; body.removedSidebarLinks = editRemovedLinks; }
      if (action === "reports") { body.hiddenReportActions = editHiddenReports; }

      if (action === "resetUsage") { body.resetUsage = extraData?.resetUsage || {}; body.limits = editLimits; }
      if (action === "resetAllUsage") { body.resetAllUsage = true; body.limits = editLimits; }

      const res = await fetch(API, { method: "PUT", headers: { "Content-Type": "application/json", ...authHeaders }, body: JSON.stringify(body) });
      const data = await res.json();
      if (data.success) {
        if (isReseller && data.resellerBalance !== undefined) setResellerInfo((r: any) => (r ? { ...r, balance: data.resellerBalance } : r));
        toast.success(`Updated ${data.user.name}`); fetchUsers(); if (action === "panelPassword") setEditPanelPassword("");
        if (action === "disconnectGoogle") {
          toast.success("Google account disconnected for this user.");
        } else if (action !== "integrations" && action !== "integrationApps" && action !== "sidebar" && action !== "reports" && action !== "msgBilling" && action !== "resetUsage" && action !== "resetAllUsage" && action !== "kyc" && action !== "reset2fa") {
          cancelEdit();
        }
      } else { toast.error(data.message || "Failed to update"); }
    } catch { toast.error("Error updating user"); } finally { setSaving(null); }
  };

  // ---------- Reseller guard rails (the server enforces the same rules) ----------
  const r2 = (n: any) => Math.round((Number(n) || 0) * 100) / 100;
  const ownCountries: any[] = isReseller && resellerInfo ? resellerInfo.enabledCountries || [] : [];
  const ownCountry = (code: string) => ownCountries.find((m: any) => String(m.code || "").replace(/\D/g, "") === String(code || "").replace(/\D/g, ""));
  /** Lowest prices allowed for a country code in reseller mode */
  const countryFloor = (code: string) => {
    const own = ownCountry(code);
    return {
      priceMarketing: own ? Number(own.priceMarketing) || 0 : resellerInfo?.priceMarketing || 0,
      priceUtility: own ? Number(own.priceUtility) || 0 : resellerInfo?.priceUtility || 0,
      priceAuthentication: own ? Number(own.priceAuthentication) || 0 : resellerInfo?.priceAuthentication || 0,
    };
  };
  const countryCodeAllowed = (code: string) => !code || ownCountries.length === 0 || !!ownCountry(code);

  const billingErrors: string[] = [];
  if (isReseller && resellerInfo) {
    const ownMax = Number(resellerInfo.maxEnabledCountries) || 0;
    const custMax = Number(editMaxCountries) || 0;
    if (ownMax > 0 && (custMax === 0 || custMax > ownMax)) billingErrors.push(`Max allowed countries must be between 1 and ${ownMax}.`);
    editEnabledCountries.forEach((c: any) => {
      const label = c.name || (c.code ? `+${c.code}` : "A country");
      if (!countryCodeAllowed(c.code)) billingErrors.push(`${label}: country code +${c.code} isn't enabled for your account.`);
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
  const ErrorList = ({ items }: { items: string[] }) =>
    items.length ? (
      <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
        <p className="mb-1 font-bold flex items-center gap-1.5"><AlertCircle size={13} /> Fix these before saving:</p>
        <ul className="list-disc space-y-0.5 pl-5">{items.slice(0, 8).map((e, i) => <li key={i}>{e}</li>)}</ul>
        {items.length > 8 && <p className="mt-1">…and {items.length - 8} more.</p>}
      </div>
    ) : null;

  const toggleHideIntegrations = (userId: string) => {
    const newVal = !editHideIntegrations;
    setEditHideIntegrations(newVal);
    saveUser(userId, "integrations", { hideIntegrations: newVal });
  };

  const filteredUsers = users
    .filter(u => statusFilter === "all" || u.accountStatus === statusFilter)
    .filter(u => { if (!searchTerm) return true; const lt = searchTerm.toLowerCase(); return u.name?.toLowerCase().includes(lt) || u.whatsappPhoneNumberId?.toLowerCase().includes(lt) || u.wabaId?.toLowerCase().includes(lt); });

  const activeCount = users.filter(u => u.accountStatus === "active").length;
  const expiredCount = users.filter(u => u.accountStatus === "expired").length;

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

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900">
      <Sidebar />
      <div className="md:ml-64 max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 sm:mb-8 gap-4">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="p-2.5 sm:p-3 bg-gradient-to-br from-amber-500 to-orange-500 rounded-xl sm:rounded-2xl shadow-lg shadow-amber-200"><Shield className="w-5 h-5 sm:w-6 sm:h-6 text-white" /></div>
            <div>
              <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight">Admin Panel</h1>
              <p className="text-gray-500 text-xs sm:text-sm">{isReseller ? "Your customers: billing, plans, limits & accounts" : "Manage users, billing, plans, limits & accounts"}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {!isReseller && (
              <>
                <Link href="/admin/reseller-reports" className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-indigo-200 text-indigo-700 text-xs sm:text-sm font-bold rounded-xl shadow-sm hover:bg-indigo-50 transition-all w-full sm:w-auto">
                  <BarChart3 size={16} /> Reseller Reports
                </Link>
                <Link href="/admin/campaign-management" className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-emerald-200 text-[#0aa955] text-xs sm:text-sm font-bold rounded-xl shadow-sm hover:bg-emerald-50 transition-all w-full sm:w-auto">
                  <ClipboardList size={16} /> Campaign Management
                </Link>
                <Link href="/admin/number-setup" className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-sky-200 text-sky-700 text-xs sm:text-sm font-bold rounded-xl shadow-sm hover:bg-sky-50 transition-all w-full sm:w-auto">
                  <Phone size={16} /> Number Setup
                </Link>
                <Link href="/admin/workers" className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-amber-200 text-amber-700 text-xs sm:text-sm font-bold rounded-xl shadow-sm hover:bg-amber-50 transition-all w-full sm:w-auto">
                  <Cpu size={16} /> Workers
                </Link>
              </>
            )}
            {isReseller && <PanelPasswordButton />}
            {!isReseller && (
              <button onClick={() => setShowDeleted(true)} className="flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm font-medium hover:bg-slate-50 shadow-sm transition-all">
                <RotateCcw size={16} /> Deleted Users
              </button>
            )}
            <button onClick={() => setShowCreateModal(true)} className="flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-indigo-500 to-blue-500 text-white text-xs sm:text-sm font-bold rounded-xl shadow-md hover:from-indigo-600 hover:to-blue-600 transition-all w-full sm:w-auto">
              <UserPlus size={16} /> {isReseller ? "Create Customer" : "Create User"}
            </button>
            <button onClick={() => { fetchUsers(); fetchRequests(); }} disabled={loading} className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm font-medium hover:bg-slate-50 shadow-sm transition-all w-full sm:w-auto justify-center">
              <RefreshCw size={16} className={loading ? "animate-spin text-amber-500" : ""} /> Refresh
            </button>
          </div>
        </div>

        {isReseller && resellerInfo && (
          <div className="mb-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-4 sm:p-5 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-600 flex items-center gap-1"><Wallet size={11} /> Your wallet</p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-700">{formatINR(resellerInfo.balance || 0)}</p>
              <p className="text-[11px] text-slate-500">Recharging a customer takes the amount from here. Ask AllChat to top it up.</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500 flex items-center gap-1"><Users size={11} /> Customers</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">{resellerInfo.customers}/{resellerInfo.maxCustomers}</p>
              <p className="text-[11px] text-slate-500">Main customer accounts you can create. Their sub-users don&apos;t count.</p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 sm:p-5 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-widest text-amber-700 flex items-center gap-1"><IndianRupee size={11} /> Your prices (lowest you can set)</p>
              {(resellerInfo.enabledCountries || []).length > 0 ? (
                <div className="mt-1 space-y-0.5">
                  {(resellerInfo.enabledCountries || []).slice(0, 3).map((c: any) => (
                    <p key={c.code} className="text-xs font-extrabold text-slate-900">
                      {c.name || `+${c.code}`}: M {formatINR(Number(c.priceMarketing) || 0)} · U {formatINR(Number(c.priceUtility) || 0)} · A {formatINR(Number(c.priceAuthentication) || 0)}
                    </p>
                  ))}
                  {(resellerInfo.enabledCountries || []).length > 3 && <p className="text-[11px] text-slate-500">+{resellerInfo.enabledCountries.length - 3} more countries</p>}
                </div>
              ) : (
                <p className="mt-1 text-xs font-semibold text-slate-600">No country prices set for you yet.</p>
              )}
              <p className="text-[11px] text-slate-500">
                {resellerInfo.outgoingMessageBillingEnabled ? `Per message: ${formatINR(resellerInfo.pricePerOutgoingMessage)}. ` : ""}
                You can charge customers more, never less.
              </p>
            </div>
          </div>
        )}

        {!isReseller && requests.length > 0 && (
          <div className="mb-6 bg-white rounded-2xl border border-amber-200 shadow-sm p-5">
            <h2 className="text-lg font-bold text-amber-700 mb-4 flex items-center gap-2">
              <AlertCircle size={18} /> Pending Configuration Requests ({requests.length})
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

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4 mb-6 sm:mb-8">
          <div className="bg-white p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-sm"><p className="text-[9px] sm:text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Total Users</p><p className="text-xl sm:text-2xl font-extrabold">{users.length}</p></div>
          <div className="bg-white p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-sm"><p className="text-[9px] sm:text-[10px] font-bold text-emerald-500 uppercase tracking-widest mb-1 flex items-center gap-1"><BadgeCheck size={10} /> Active</p><p className="text-xl sm:text-2xl font-extrabold text-emerald-600">{activeCount}</p></div>
          <div className="bg-white p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-sm"><p className="text-[9px] sm:text-[10px] font-bold text-amber-500 uppercase tracking-widest mb-1 flex items-center gap-1"><AlertTriangle size={10} /> Expired</p><p className="text-xl sm:text-2xl font-extrabold text-amber-600">{expiredCount}</p></div>
          <div className="bg-white p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-sm"><p className="text-[9px] sm:text-[10px] font-bold text-blue-500 uppercase tracking-widest mb-1 flex items-center gap-1"><Wallet size={10} /> Balance Held</p><p className="text-xl sm:text-2xl font-extrabold text-blue-600">{formatINR(users.reduce((s, u) => s + (u.isTenant || !u.parentTenantId ? (u.balance || 0) : 0), 0))}</p></div>
          <div className="bg-white p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 shadow-sm col-span-2 sm:col-span-1"><p className="text-[9px] sm:text-[10px] font-bold text-violet-500 uppercase tracking-widest mb-1 flex items-center gap-1"><CreditCard size={10} /> Total In</p><p className="text-xl sm:text-2xl font-extrabold text-violet-600">{formatINR(users.reduce((s, u) => s + (u.isTenant || !u.parentTenantId ? (u.totalRecharged || 0) : 0), 0))}</p></div>
        </div>

        <div className="bg-white p-3 sm:p-4 rounded-xl sm:rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 sm:gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            <input value={searchTerm} onChange={e => setSearchTerm(e.target.value)} placeholder="Search by name, phone ID, or WABA ID..." className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-amber-500/20 focus:border-amber-400 outline-none transition-all" />
          </div>
          <div className="flex items-center gap-2">
            <Filter size={14} className="text-slate-400 hidden sm:block" />
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="w-full sm:w-auto px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-amber-500/20 outline-none appearance-none cursor-pointer">
              <option value="all">All Status</option><option value="active">Active</option><option value="expired">Expired</option><option value="suspended">Suspended</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-amber-500" /></div>
        ) : filteredUsers.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-2xl border border-dashed border-slate-200 text-slate-400"><Users className="w-12 h-12 mx-auto mb-3 text-slate-200" /><p className="font-medium text-slate-500">No users found</p></div>
        ) : (
          <div className="space-y-4">
            {filteredUsers.map(user => {
              const sc = getStatusColor(user.accountStatus);
              const isEditing = editingUserId === user._id;
              const isExpired = user.accountStatus === "expired" || (user.planExpiry && new Date(user.planExpiry) < new Date());
              const planLabel = getPlanLabel(user.planDuration);
              const activeLimits = getActiveLimitsCount(user.limits);

              return (
                <div key={user._id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden hover:shadow-md transition-shadow">
                  <div className="p-4 sm:p-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3 sm:gap-4 flex-1 min-w-0">
                        <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-white text-sm font-bold shrink-0 ${user.accountStatus === "active" ? "bg-gradient-to-br from-emerald-400 to-teal-500" : user.accountStatus === "suspended" ? "bg-gradient-to-br from-red-400 to-red-500" : "bg-gradient-to-br from-amber-400 to-orange-500"}`}>{user.name?.charAt(0).toUpperCase()}</div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5 mb-0.5">
                            <h3 className="text-sm sm:text-base font-bold text-gray-900 truncate">{user.name}</h3>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${sc.bg} ${sc.text} ${sc.border} flex items-center gap-1 shrink-0`}><span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />{user.accountStatus?.toUpperCase()}</span>
                            {user.planDuration && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-50 text-violet-700 border border-violet-200 flex items-center gap-1 shrink-0"><Clock size={9} /> {planLabel}</span>}
                            {user.isTenant && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center gap-1 shrink-0"><Building2 size={9} /> Tenant</span>}
                            {user.kyc?.verified ? <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1 shrink-0" title={user.kyc.businessName}><BadgeCheck size={9} /> Verified</span> : <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-50 text-slate-400 border border-slate-200 shrink-0">Not verified</span>}
                            {!isReseller && user.isReseller && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1 shrink-0"><Boxes size={9} /> Reseller · {user.resellerCustomers}/{user.maxResellerCustomers}</span>}
                            {!isReseller && user.resellerName && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 flex items-center gap-1 shrink-0"><Boxes size={9} /> Customer of {user.resellerName}</span>}
                            {user.whiteLabel?.enabled && <span title={user.whiteLabel?.brandUrl || ""} className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-50 text-violet-700 border border-violet-200 flex items-center gap-1 shrink-0"><Sparkles size={9} /> {user.whiteLabel?.appName || "White Label"}</span>}
                            {activeLimits > 0 && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 flex items-center gap-1 shrink-0"><Gauge size={9} /> {activeLimits} limit{activeLimits > 1 ? "s" : ""}</span>}
                            {user.hideIntegrations && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200 flex items-center gap-1 shrink-0"><EyeOff size={9} /> Integrations Hidden</span>}
                            {user.hiddenSidebarLinks?.length > 0 && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200 flex items-center gap-1 shrink-0"><Lock size={9} /> {user.hiddenSidebarLinks.length} Disabled</span>}
                            {user.removedSidebarLinks?.length > 0 && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200 flex items-center gap-1 shrink-0"><EyeOff size={9} /> {user.removedSidebarLinks.length} Hidden</span>}
                            {user.hiddenReportActions?.length > 0 && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200 flex items-center gap-1 shrink-0"><BarChart3 size={9} /> {user.hiddenReportActions.length} Reports Hidden</span>}
                            {user.outgoingMessageBillingEnabled && user.freeOutgoingMessages > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-50 text-violet-700 border border-violet-200 flex items-center gap-1 shrink-0" title="Free message quota">
                                <Gift size={9} /> {Math.max(0, user.freeOutgoingMessages - user.outgoingMessagesSent)} free left
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1 text-[11px] sm:text-xs text-gray-400">
                            {user.whatsappPhoneNumberId && <span className="font-mono truncate">{user.whatsappPhoneNumberId}</span>}
                            {user.wabaId && <span className="truncate">WABA: {user.wabaId}</span>}
                            <span>Joined {new Date(user.createdAt).toLocaleDateString()}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:gap-3 sm:ml-4 pl-13 sm:pl-0">
                        <div className="flex items-center gap-2 flex-1 sm:flex-none">
                          <div className="flex-1 sm:flex-none text-right px-3 py-1.5 sm:px-4 sm:py-2 bg-slate-50 rounded-lg sm:rounded-xl border border-slate-100">
                            <p className="text-[9px] text-slate-400 font-bold uppercase flex items-center gap-1 justify-end">
                              {user.parentTenantId ? <><Users size={10} /> Shared Bal</> : "Balance"}
                            </p>
                            <p className={`text-xs sm:text-sm font-extrabold ${(user.balance || 0) <= 0 ? "text-red-600" : "text-emerald-600"}`}>{formatINR(user.balance || 0)}</p>
                          </div>
                          <div className="flex-1 sm:flex-none text-right px-3 py-1.5 sm:px-4 sm:py-2 bg-slate-50 rounded-lg sm:rounded-xl border border-slate-100" title={(user.enabledCountries || []).map((c: any) => `${c.name || "+" + c.code}: M ${c.priceMarketing} / U ${c.priceUtility} / A ${c.priceAuthentication}`).join("\n") || "No country prices"}><p className="text-[9px] text-slate-400 font-bold uppercase">Country prices</p><p className="text-[10px] sm:text-xs font-extrabold text-slate-700">{(user.enabledCountries || []).length ? `${user.enabledCountries.length} countr${user.enabledCountries.length === 1 ? "y" : "ies"}` : "Not set"}</p></div>
                        </div>
                        <div className="flex items-center gap-1.5 ml-auto sm:ml-0">
                          <button onClick={() => openDashboard(user)} disabled={!!openingId} className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors disabled:opacity-50" title={`Open ${user.name}'s dashboard (no password needed)`}>{openingId === user._id ? <Loader2 size={16} className="animate-spin" /> : <ExternalLink size={16} />}</button>

                          {isPlatformAdmin(user.name) ? (
                            <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200" title="The AllChat account can't be suspended, deleted, renamed or given a plan end date">Owner · protected</span>
                          ) : user.accountStatus === "active" ? (
                            <button onClick={() => saveUser(user._id, "suspend")} disabled={saving === user._id + "suspend"} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Suspend Account">{saving === user._id + "suspend" ? <Loader2 size={16} className="animate-spin" /> : <Ban size={16} />}</button>
                          ) : (
                            <button onClick={() => saveUser(user._id, "reactivate")} disabled={saving === user._id + "reactivate"} className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors" title="Reactivate Account">{saving === user._id + "reactivate" ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}</button>
                          )}

                          {!isPlatformAdmin(user.name) && <button onClick={() => (isReseller ? handleDeleteUser(user._id, user.name) : setToDelete({ _id: user._id, name: user.name }))} disabled={deletingId === user._id} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Delete User">
                            {deletingId === user._id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                          </button>}

                          {!isEditing ? (
                            <button onClick={() => startEdit(user)} className="px-3 sm:px-4 py-2 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-200 text-amber-700 rounded-lg text-xs font-bold transition-all"><UserCog size={14} className="inline mr-1" /> Manage</button>
                          ) : (
                            <button onClick={cancelEdit} className="px-3 sm:px-4 py-2 bg-slate-100 border border-slate-200 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-200 transition-all"><X size={14} className="inline mr-1" /> Close</button>
                          )}
                        </div>
                      </div>
                    </div>

                    {user.isTenant && user.subUsersList?.length > 0 && (
                      <div className="mt-4 pt-4 border-t border-slate-100">
                        <p className="text-[10px] font-bold text-slate-400 uppercase mb-2 flex items-center gap-1"><Users size={10} /> Sub-Users ({user.subUsersList.length})</p>
                        <div className="flex flex-wrap gap-2">
                          {user.subUsersList.map((sub: any) => (
                            <span key={sub.id} className="px-2.5 py-1 bg-slate-100 text-slate-700 rounded-md text-xs font-medium border border-slate-200">{namesAbove<any>(user.subUsersList, sub, x => x.id, x => x.under, x => x.name).map(n => `${n} → `).join("")}{sub.name}</span>
                          ))}
                        </div>
                      </div>
                    )}

                    {user.limits && activeLimits > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold text-slate-400 uppercase mr-1">Limits:</span>
                        {LIMIT_RESOURCES_CONFIG.map(res => {
                          const limit = user.limits[res.key]; const usage = user.usage?.[res.key];
                          if (!limit || limit.period === "unlimited") return null;
                          const pct = getUsagePercent(usage, limit);
                          return <span key={res.key} className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${pct >= 90 ? "bg-red-50 text-red-600 border border-red-200" : pct >= 70 ? "bg-amber-50 text-amber-600 border border-amber-200" : "bg-slate-50 text-slate-500 border border-slate-200"}`}>{res.label}: {usage?.count || 0}/{limit.max === -1 ? "∞" : limit.max}{limit.period !== "total" && <span className="text-[8px] ml-0.5 opacity-70">/{limit.period}</span>}</span>;
                        })}
                      </div>
                    )}
                  </div>

                  {isEditing && (
                    <div className="border-t border-slate-100 bg-slate-50/50">
                      <div className="flex flex-nowrap items-center overflow-x-auto border-b border-slate-200 px-4 sm:px-6">
                        {[
                          { id: "billing", label: "Billing", icon: Wallet },
                          { id: "plan", label: "Plan", icon: CalendarDays },
                          { id: "account", label: "Account", icon: UserCog },
                          { id: "credentials", label: "Credentials", icon: KeyRound },
                          { id: "limits", label: "Limits", icon: Gauge },
                          { id: "tenancy", label: "Tenancy", icon: Building2 },
                          { id: "integrations", label: "Integrations", icon: FileText },
                          { id: "sidebar", label: "Sidebar", icon: LayoutGrid },
                          { id: "reports", label: "Reports", icon: BarChart3 },
                          { id: "logs", label: "Logs", icon: History },
                          { id: "msgBilling", label: "Msg Billing", icon: MessageSquare },
                          ...(isReseller ? [] : [
                            { id: "logins", label: "Logins", icon: LogIn },
                            { id: "whitelabel", label: "White Label", icon: Sparkles },
                            { id: "reseller", label: "Reseller", icon: Boxes },
                          ]),
                        ].map(tab => (
                          <button
                            key={tab.id}
                            onClick={() => setEditTab(tab.id as EditTab)}
                            className={`flex items-center gap-1.5 px-3 sm:px-4 py-3 text-[11px] sm:text-xs font-bold border-b-2 transition-all whitespace-nowrap ${
                              editTab === tab.id
                                ? "border-amber-500 text-amber-700"
                                : "border-transparent text-slate-400 hover:text-slate-600"
                            }`}
                          >
                            <tab.icon size={14} />
                            {tab.label}
                          </button>
                        ))}
                      </div>
                      <div className="p-4 sm:p-6">
                        {/* ==================== BILLING TAB ==================== */}
                        {editTab === "billing" && (
                          <div className="space-y-5 sm:space-y-6 max-w-2xl">
                            {/* Global category prices are hidden: messages are charged by the recipient's country price (below). */}

                            <div>
                              <p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-1 flex items-center gap-1.5"><Globe size={12} /> Message Prices by Country</p>
                              <p className="text-[11px] text-slate-400 mb-3">Each template message is charged at the price of the recipient&apos;s country.</p>
                              <div className="mb-4">
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Max Allowed Countries</label>
                                <input type="number" min={isReseller && resellerInfo?.maxEnabledCountries ? 1 : 0} max={isReseller && resellerInfo?.maxEnabledCountries ? resellerInfo.maxEnabledCountries : undefined} value={editMaxCountries} onChange={e => setEditMaxCountries(e.target.value)} className="w-36 px-3 py-2 bg-white border border-slate-200 rounded-lg text-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-400 transition-all text-sm font-bold" />
                                <p className="text-[9px] text-slate-400 mt-1">{isReseller && resellerInfo?.maxEnabledCountries ? `1 to ${resellerInfo.maxEnabledCountries} (your own limit).` : "Set 0 for unlimited countries (Global pricing applies)."}</p>
                              </div>
                              <div className="space-y-3">
                                {editEnabledCountries.map((c, idx) => (
                                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end p-3 bg-slate-50 rounded-xl border border-slate-100">
                                    <div className="sm:col-span-3">
                                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Country Name</label>
                                      <input type="text" placeholder="India" value={c.name} onChange={e => { const n=[...editEnabledCountries]; n[idx].name=e.target.value; setEditEnabledCountries(n); }} className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-sm" />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Code (e.g. 91)</label>
                                      <input type="text" placeholder="91" value={c.code} onChange={e => { const n=[...editEnabledCountries]; n[idx].code=e.target.value.replace(/\D/g,''); setEditEnabledCountries(n); }} className={`w-full px-2 py-1.5 bg-white border rounded-lg text-sm ${isReseller && !countryCodeAllowed(c.code) ? "border-red-400 bg-red-50 text-red-700" : "border-slate-200"}`} />
                                      {isReseller && !countryCodeAllowed(c.code) && <p className="text-[9px] text-red-600 mt-0.5">Not enabled for you</p>}
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Mkt ₹</label>
                                      <input type="number" step="0.01" min={isReseller ? countryFloor(c.code).priceMarketing : undefined} value={c.priceMarketing} onChange={e => { const n=[...editEnabledCountries]; n[idx].priceMarketing=e.target.value; setEditEnabledCountries(n); }} className={`w-full px-2 py-1.5 bg-white border rounded-lg text-sm ${isReseller && r2(c.priceMarketing) < r2(countryFloor(c.code).priceMarketing) ? "border-red-400 bg-red-50 text-red-700" : "border-slate-200"}`} />
                                      {isReseller && resellerInfo && <p className="text-[9px] text-slate-400 mt-0.5">Min {formatINR(countryFloor(c.code).priceMarketing)}</p>}
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Util ₹</label>
                                      <input type="number" step="0.01" min={isReseller ? countryFloor(c.code).priceUtility : undefined} value={c.priceUtility} onChange={e => { const n=[...editEnabledCountries]; n[idx].priceUtility=e.target.value; setEditEnabledCountries(n); }} className={`w-full px-2 py-1.5 bg-white border rounded-lg text-sm ${isReseller && r2(c.priceUtility) < r2(countryFloor(c.code).priceUtility) ? "border-red-400 bg-red-50 text-red-700" : "border-slate-200"}`} />
                                      {isReseller && resellerInfo && <p className="text-[9px] text-slate-400 mt-0.5">Min {formatINR(countryFloor(c.code).priceUtility)}</p>}
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Auth ₹</label>
                                      <input type="number" step="0.01" min={isReseller ? countryFloor(c.code).priceAuthentication : undefined} value={c.priceAuthentication} onChange={e => { const n=[...editEnabledCountries]; n[idx].priceAuthentication=e.target.value; setEditEnabledCountries(n); }} className={`w-full px-2 py-1.5 bg-white border rounded-lg text-sm ${isReseller && r2(c.priceAuthentication) < r2(countryFloor(c.code).priceAuthentication) ? "border-red-400 bg-red-50 text-red-700" : "border-slate-200"}`} />
                                      {isReseller && resellerInfo && <p className="text-[9px] text-slate-400 mt-0.5">Min {formatINR(countryFloor(c.code).priceAuthentication)}</p>}
                                    </div>
                                    <div className="sm:col-span-1 flex justify-end">
                                      <button onClick={() => setEditEnabledCountries(editEnabledCountries.filter((_, i) => i !== idx))} className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg h-9"><Trash2 size={14} /></button>
                                    </div>
                                  </div>
                                ))}
                                {editEnabledCountries.length === 0 && <p className="text-xs text-slate-400 text-center py-4">No countries added. Base pricing will apply globally.</p>}
                              </div>
                              <button
                                onClick={() => {
                                  if (isReseller && resellerInfo) {
                                    // Start from one of the reseller's own countries, at its prices
                                    const next = ownCountries.find((m: any) => !editEnabledCountries.some((c: any) => String(c.code) === String(m.code)));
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
                                + Add Country
                              </button>
                              {isReseller && ownCountries.length > 0 && <p className="mt-1.5 text-[10px] text-slate-400">You can add: {ownCountries.map((m: any) => `${m.name || ""} +${m.code}`).join(", ")}</p>}
                            </div>

                            <div className="border-t border-slate-200 pt-4">
                              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2 block">Add Balance (₹)</label>
                              <input type="number" step="1" min="0" value={editRecharge} onChange={e => setEditRecharge(e.target.value)} placeholder="100" className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm" />
                              <p className="text-[10px] text-slate-400 mt-1">{Number(editRecharge) > 0 ? <>New balance: <span className="text-emerald-600 font-bold">{formatINR((user.balance || 0) + Number(editRecharge))}</span></> : "Leave 0 to skip recharge"}</p>
                              {isReseller && resellerInfo && <p className="text-[10px] text-amber-600 mt-0.5">Taken from your wallet ({formatINR(resellerInfo.balance || 0)} available).{user.parentTenantId ? " Sub-users share their main account's wallet: recharge that instead." : ""}</p>}
                            </div>
                            <ErrorList items={billingErrors} />
                            <div className="flex flex-col sm:flex-row justify-end gap-3 pt-3">
                              <button onClick={cancelEdit} className="px-5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium hover:bg-slate-50 transition-all">Cancel</button>
                              <button onClick={() => saveUser(user._id, "billing")} disabled={saving === user._id + "billing" || billingErrors.length > 0} className="flex items-center justify-center gap-2 px-6 py-2.5 bg-gradient-to-r from-amber-500 to-orange-500 text-white font-bold rounded-xl shadow-md transition-all disabled:opacity-50 text-sm">{saving === user._id + "billing" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save Billing</button>
                            </div>
                          </div>
                        )}
                        {/* ==================== PLAN TAB ==================== */}
                        {editTab === "plan" && (
                          <div className="max-w-2xl space-y-5 sm:space-y-6">
                            <div className="p-4 bg-white rounded-xl border border-slate-200"><p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">Current Plan</p><div className="flex flex-wrap items-center gap-3"><span className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${sc.bg} ${sc.text} ${sc.border}`}>{planLabel}</span>{user.planExpiry ? <span className={`text-xs ${isExpired ? "text-red-500 font-bold" : "text-slate-400"}`}>{isExpired ? "EXPIRED" : `Expires ${formatDate(user.planExpiry)}`}</span> : <span className="text-xs text-slate-400">No plan assigned</span>}</div></div>
                            <div><p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-3">Select Plan Duration</p><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{PLAN_PRESETS.map(p => <button key={p.value} onClick={() => { setEditPlanDuration(p.value); setEditCustomDuration(""); }} className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all ${editPlanDuration === p.value && !editCustomDuration ? "bg-amber-50 border-amber-300 text-amber-700 shadow-sm" : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"}`}>{p.label}</button>)}</div></div>
                            <div><p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2">Or Custom Duration</p><input type="text" value={editCustomDuration} onChange={e => setEditCustomDuration(e.target.value)} placeholder="e.g. 45d, 2mo, 18m" className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-400 transition-all text-sm" /></div>
                            <div className="flex flex-col sm:flex-row gap-3 pt-3">
                              <button onClick={() => saveUser(user._id, "plan")} disabled={saving === user._id + "plan"} className="flex items-center justify-center gap-2 px-6 py-2.5 bg-gradient-to-r from-violet-500 to-purple-500 text-white font-bold rounded-xl shadow-md transition-all disabled:opacity-50 text-sm">{saving === user._id + "plan" ? <Loader2 size={16} className="animate-spin" /> : <Zap size={16} />} Activate Plan</button>
                              {user.planDuration && <button onClick={() => saveUser(user._id, "clearPlan")} disabled={saving === user._id + "clearPlan"} className="px-5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium hover:bg-slate-50 transition-all">Remove Plan</button>}
                            </div>
                          </div>
                        )}
                        {/* ==================== ACCOUNT TAB ==================== */}
                        {editTab === "account" && (
                          <div className="max-w-2xl space-y-5">
                            <div className="p-4 bg-white rounded-xl border border-slate-200"><div className="flex justify-between items-center"><div><p className="text-sm font-bold text-gray-900">Account Status</p><p className="text-xs text-slate-400 mt-0.5">{user.accountStatus === "active" ? "Account is active." : "Needs attention."}</p></div><span className={`px-3 py-1.5 rounded-full text-xs font-bold border ${sc.bg} ${sc.text} ${sc.border}`}>{user.accountStatus?.toUpperCase()}</span></div></div>
                            {/* Business details (know your customer) */}
                            <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  <p className="text-sm font-bold text-gray-900 flex items-center gap-1.5"><Building2 size={14} /> Business details</p>
                                  <p className="text-xs text-slate-400 mt-0.5">Who this account belongs to. Check documents before marking verified.</p>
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
                                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">{label}</span>
                                    <input value={editKyc[k] || ""} onChange={e => setEditKyc({ ...editKyc, [k]: e.target.value })} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400" />
                                  </label>
                                ))}
                                <label className="block sm:col-span-2">
                                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Address</span>
                                  <textarea value={editKyc.address || ""} onChange={e => setEditKyc({ ...editKyc, address: e.target.value })} rows={2} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400" />
                                </label>
                                <label className="block sm:col-span-2">
                                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Notes (documents checked, etc.)</span>
                                  <textarea value={editKyc.notes || ""} onChange={e => setEditKyc({ ...editKyc, notes: e.target.value })} rows={2} className="mt-1 w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400" />
                                </label>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <p className="text-[11px] text-slate-400">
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
                                <button onClick={() => saveUser(user._id, "suspend", { suspendReason: editSuspendReason })} disabled={saving === user._id + "suspend"} className="flex items-center gap-2 px-5 py-2.5 bg-red-500 text-white font-bold rounded-xl hover:bg-red-600 transition-all disabled:opacity-50 text-sm">{saving === user._id + "suspend" ? <Loader2 size={16} className="animate-spin" /> : <Ban size={16} />} Suspend Now</button>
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
                          <div className="space-y-5 sm:space-y-6 max-w-2xl">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                              <div>
                                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2 block flex items-center gap-1.5"><User size={12} /> Username</label>
                                <input type="text" value={editName} onChange={e => setEditName(e.target.value)} className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-400 transition-all text-sm font-mono" />
                              </div>
                              <div>
                                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2 block flex items-center gap-1.5"><Lock size={12} /> Password</label>
                                <div className="relative">
                                  <input type={showPassword ? "text" : "password"} value={editPassword} onChange={e => setEditPassword(e.target.value)} placeholder="New password (min 8). Blank = keep" className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-400 transition-all text-sm font-mono pr-10" />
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
                                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2 block flex items-center gap-1.5"><Building2 size={12} /> WABA ID</label>
                                <input type="text" value={editWabaId} onChange={e => setEditWabaId(e.target.value)} className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-400 transition-all text-sm font-mono" />
                              </div>
                              <div>
                                <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2 block flex items-center gap-1.5"><Phone size={12} /> Phone Number ID</label>
                                <input type="text" value={editPhoneNumberId} onChange={e => setEditPhoneNumberId(e.target.value)} className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-400 transition-all text-sm font-mono" />
                              </div>
                            </div>
                            <div>
                              <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2 block flex items-center gap-1.5"><KeyRound size={12} /> Access Token</label>
                              <div className="relative">
                                <input type={showAccessToken ? "text" : "password"} value={editAccessToken} onChange={e => setEditAccessToken(e.target.value)} placeholder={user.whatsappAccessToken ? `Current: ${user.whatsappAccessToken} (paste a new one to replace)` : "Paste an access token"} className="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-400 transition-all text-sm font-mono pr-10" />
                                <button type="button" onClick={() => setShowAccessToken(!showAccessToken)} className="absolute right-3 top-3 text-slate-400 hover:text-gray-700 transition">
                                  {showAccessToken ? <EyeOff size={18} /> : <Eye size={18} />}
                                </button>
                              </div>
                              <p className="text-[10px] text-slate-400 mt-1">Leave blank to keep the existing token unchanged.</p>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
                              <div>
                                <p className="text-sm font-bold text-gray-900 flex items-center gap-1.5"><Lock size={13} /> Two-factor authentication: {user.twoFactorEnabled ? <span className="text-emerald-600">On</span> : <span className="text-slate-400">Off</span>}</p>
                                <p className="text-xs text-slate-400 mt-0.5">If they lost their phone and recovery codes, reset it so they can log in with just their password and set it up again.</p>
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
                                  <p className="text-sm font-bold text-gray-900">Panel password (optional)</p>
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
                              <button onClick={cancelEdit} className="px-5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium hover:bg-slate-50 transition-all">Cancel</button>
                              <button onClick={() => saveUser(user._id, "credentials")} disabled={saving === user._id + "credentials"} className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-indigo-500 to-blue-500 text-white font-bold rounded-xl shadow-md transition-all disabled:opacity-50 text-sm">{saving === user._id + "credentials" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save Credentials</button>
                            </div>
                          </div>
                        )}
                        {/* ==================== LIMITS TAB ==================== */}
                        {editTab === "limits" && (
                          <div className="space-y-5 sm:space-y-6 max-w-4xl">
                            <div className="p-4 bg-white rounded-xl border border-slate-200"><p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3 flex items-center gap-1.5"><Package size={12} /> Quick Apply Preset</p><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{isReseller && resellerInfo && <button onClick={() => { const own: Record<string, LimitValue> = {}; for (const res of LIMIT_RESOURCES_CONFIG) own[res.key] = { ...(resellerInfo.limits?.[res.key] || { max: -1, period: "unlimited" }) }; setEditLimits(own); setSelectedPreset(""); toast.info("Limits set to your own"); }} className="px-3 py-2.5 rounded-xl text-xs font-bold border bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100">Same as my limits</button>}{LIMIT_PRESETS.map(preset => <button key={preset.label} onClick={() => applyPreset(preset.label)} className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition-all ${selectedPreset === preset.label ? "bg-indigo-50 border-indigo-300 text-indigo-700 shadow-sm" : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"}`}>{preset.label}</button>)}</div></div>
                            <div className="space-y-5">
                              <div className="flex items-center justify-between gap-3">
                                <p className="text-[11px] font-bold text-slate-500 uppercase tracking-widest flex items-center gap-1.5"><Gauge size={12} /> Resource Limits</p>
                                <button onClick={() => { if (confirm(`Reset the usage counters of every resource for ${user.name}?`)) saveUser(user._id, "resetAllUsage"); }} disabled={saving === user._id + "resetAllUsage"} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50">{saving === user._id + "resetAllUsage" ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />} Reset all usage</button>
                              </div>
                              {LIMIT_GROUPS.map(group => (
                                <div key={group}>
                                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-[0.14em] mb-2">{group}</p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                                    {LIMIT_RESOURCES_CONFIG.filter(res => res.group === group).map(res => {
                                      const limit = editLimits[res.key] || { max: -1, period: "unlimited" };
                                      const colors = getLimitColor(res.color);
                                      const isUnlimited = limit.period === "unlimited";
                                      const used = user.usage?.[res.key]?.count || 0;
                                      const resetAt = user.usage?.[res.key]?.resetAt;
                                      const pct = isUnlimited || limit.max <= 0 ? 0 : Math.min(100, Math.round((used / limit.max) * 100));
                                      const own = ownLimit(res.key);
                                      const over = !!own && (isUnlimited || limit.max > own.max);
                                      return (
                                        <div key={res.key} className={`p-4 ${colors.bg} border ${colors.border} rounded-xl transition-all`}>
                                          <div className="flex items-start gap-2 mb-3">
                                            <div className={`p-1.5 ${colors.iconBg} rounded-lg`}><res.icon size={14} className={colors.iconText} /></div>
                                            <div className="flex-1 min-w-0"><p className="text-sm font-bold text-gray-900">{res.label}</p><p className="text-[10px] text-slate-400">{res.description}</p></div>
                                            <button title="Reset this usage counter" onClick={() => saveUser(user._id, "resetUsage", { resetUsage: { [res.key]: true } })} disabled={used === 0 || saving === user._id + "resetUsage"} className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-white disabled:opacity-30 disabled:hover:bg-transparent"><RotateCcw size={12} /></button>
                                          </div>
                                          <div className="flex items-center gap-3">
                                            <div className="flex-1"><label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Max Limit</label><input type="number" min="0" max={own ? own.max : undefined} value={isUnlimited ? "" : limit.max} onChange={e => updateLimitField(res.key, "max", parseInt(e.target.value) || 0)} disabled={isUnlimited} placeholder={isUnlimited ? "∞" : "0"} className={`w-full px-3 py-2 bg-white border ${over ? "border-red-400 text-red-700" : colors.inputBorder} rounded-lg text-gray-900 focus:outline-none focus:ring-2 ${colors.inputFocus} transition-all text-sm font-bold disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed`} /></div>
                                            <div className="w-36"><label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">Period</label><select value={limit.period} onChange={e => updateLimitField(res.key, "period", e.target.value)} className={`w-full px-3 py-2 bg-white border ${colors.inputBorder} rounded-lg text-sm font-bold focus:outline-none focus:ring-2 ${colors.inputFocus} transition-all appearance-none cursor-pointer`}>{PERIOD_OPTIONS.filter(opt => !own || opt.value !== "unlimited" || isUnlimited).map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}</select></div>
                                          </div>
                                          {isReseller && resellerInfo && <p className={`mt-1 text-[10px] font-semibold ${over ? "text-red-600" : "text-slate-400"}`}>{own ? `Your limit: ${own.max} (${own.period})` : "You're unlimited"}</p>}
                                          <div className="mt-3">
                                            <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500">
                                              <span>Used <span className="font-bold text-slate-800">{used}</span>{isUnlimited ? " times" : ` / ${limit.max}`}</span>
                                              {resetAt && !isUnlimited && limit.period !== "total" && <span>Resets {new Date(resetAt).toLocaleDateString()}</span>}
                                            </div>
                                            {!isUnlimited && <div className="mt-1 h-1.5 rounded-full bg-white overflow-hidden"><div className={`h-full rounded-full ${pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} /></div>}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                            <ErrorList items={limitErrors} />
                            <div className="flex justify-end gap-3 pt-3 border-t border-slate-200"><button onClick={cancelEdit} className="px-5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium hover:bg-slate-50 transition-all">Cancel</button><button onClick={() => saveUser(user._id, "limits")} disabled={saving === user._id + "limits" || limitErrors.length > 0} className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-indigo-500 to-violet-500 text-white font-bold rounded-xl shadow-md transition-all disabled:opacity-50 text-sm">{saving === user._id + "limits" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save Limits</button></div>
                          </div>
                        )}
                        {/* ==================== TENANCY TAB ==================== */}
                        {editTab === "tenancy" && (
                          <div className="space-y-5 max-w-2xl">
                            <div className="p-4 bg-white rounded-xl border border-slate-200">
                              <div className="flex items-center justify-between mb-4">
                                <div><p className="text-sm font-bold text-gray-900">Enable Tenant System</p><p className="text-xs text-slate-400 mt-0.5">Allows this user to create and manage sub-users.</p></div>
                                <button onClick={() => setEditIsTenant(!editIsTenant)} className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${editIsTenant ? "bg-indigo-600" : "bg-gray-200"}`}><span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${editIsTenant ? "translate-x-6" : "translate-x-1"}`} /></button>
                              </div>
                              {editIsTenant && <div className="mt-4 pt-4 border-t border-slate-100"><label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2 block">Total users allowed</label><input type="number" min="0" value={editMaxSubUsers} onChange={e => setEditMaxSubUsers(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 transition-all text-sm" /></div>}
                              {editIsTenant && (
                                <div className="mt-4 border-t border-slate-100 pt-4">
                                  <p className="text-sm font-bold text-gray-900">Can sub-users add users too?</p>
                                  <div className="mt-3 grid gap-4 sm:grid-cols-2">
                                    <div>
                                      <label htmlFor="max-levels" className="text-sm font-semibold text-slate-800 mb-1.5 block">Who can add users?</label>
                                      <select id="max-levels" value={editMaxLevels} onChange={e => setEditMaxLevels(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 transition-all text-sm">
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
                                        <input id="max-deep" type="number" min="0" value={editMaxDeep} onChange={e => setEditMaxDeep(e.target.value)} placeholder="No limit" className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 transition-all text-sm" />
                                        <p className="mt-1 text-xs text-slate-500">For all sub-users together. Leave empty for no limit.</p>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                            {(editIsTenant || user.parentTenantId) && (
                              <div className="rounded-xl border border-slate-200 bg-white p-4">
                                <label htmlFor="number-mode" className="mb-1.5 block text-sm font-bold text-gray-900">{user.parentTenantId ? "Which WhatsApp number can this user use?" : "Which WhatsApp number can their users use?"}</label>
                                <select id="number-mode" disabled={isReseller && user.numberModeBy === "admin"} value={editNumberMode} onChange={e => setEditNumberMode(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 transition-all text-sm">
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
                            <div className="flex justify-end gap-3 pt-3"><button onClick={cancelEdit} className="px-5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium hover:bg-slate-50 transition-all">Cancel</button><button onClick={() => saveUser(user._id, "tenancy")} disabled={saving === user._id + "tenancy"} className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-indigo-500 to-blue-500 text-white font-bold rounded-xl shadow-md transition-all disabled:opacity-50 text-sm">{saving === user._id + "tenancy" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save Tenancy</button></div>
                          </div>
                        )}
                        {/* ==================== INTEGRATIONS TAB ==================== */}
                        {editTab === "integrations" && (
                          <div className="space-y-5 max-w-2xl">
                            <div className="p-4 bg-white rounded-xl border border-slate-200">
                              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
                                <div>
                                  <p className="text-sm font-bold text-gray-900">Integrations Visibility</p>
                                  <p className="text-xs text-slate-400 mt-0.5">Hide or show the Integrations section in the user&apos;s Settings. Background syncs continue to work even if hidden.</p>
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
                              <p className="text-sm font-bold text-gray-900 mb-2">Google Sheets Integration</p>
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
                                <p className="text-xs text-slate-400 mt-2">User has not connected a Google Account.</p>
                              )}
                            </div>

                            <div className="p-4 bg-white rounded-xl border border-slate-200">
                              <p className="text-sm font-bold text-gray-900">Apps this customer can use</p>
                              <p className="text-xs text-slate-400 mt-0.5 mb-4">
                                Blocked apps show as &quot;not available&quot; on the customer&apos;s Integrations page, can&apos;t be connected, and stop working if already connected (store messages, meeting links, own AI keys, Google Contacts / Drive, form and automation hooks, REST API keys). Sub-users get the same blocks as their main account.
                              </p>
                              <IntegrationAppsEditor value={editDisabledApps} onChange={setEditDisabledApps} locked={isReseller ? resellerInfo?.disabledIntegrations || [] : []} />
                              <div className="flex justify-end gap-3 pt-4 mt-4 border-t border-slate-200">
                                <button onClick={() => saveUser(user._id, "integrationApps")} disabled={saving === user._id + "integrationApps"} className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-indigo-500 to-blue-500 text-white font-bold rounded-xl shadow-md transition-all disabled:opacity-50 text-sm">
                                  {saving === user._id + "integrationApps" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save Apps
                                </button>
                              </div>
                            </div>

                            <ConnectedAppsAdminCard userId={String(user._id)} />

                            <MetaAdminCard userId={String(user._id)} />
                          </div>
                        )}
                        {/* ==================== SIDEBAR TAB ==================== */}
                        {editTab === "sidebar" && (
                          <div className="space-y-5 max-w-2xl">
                            <p className="text-sm font-bold text-gray-900">Sidebar Visibility</p>
                            <p className="text-xs text-slate-400">Choose for each section or link: <b className="text-slate-600">Show</b> (normal), <b className="text-slate-600">Disable</b> (stays in the sidebar but greyed out with a lock and can&apos;t be opened) or <b className="text-slate-600">Hide</b> (disappears from the sidebar completely). Disabled and hidden pages also show a locked screen if opened directly by URL, bookmark or search.</p>

                            <SidebarAccessEditor
                              value={{ disabled: editHiddenLinks, removed: editRemovedLinks }}
                              onChange={(next) => { setEditHiddenLinks(next.disabled); setEditRemovedLinks(next.removed); }}
                            />
                            {user.parentTenantId && (
                              <p className="text-[11px] text-slate-400">This is a sub-user: its tenant can also restrict links, and anything turned off for the tenant stays off for it.</p>
                            )}

                            <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
                              <button onClick={cancelEdit} className="px-5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium hover:bg-slate-50 transition-all">Cancel</button>
                              <button onClick={() => saveUser(user._id, "sidebar")} disabled={saving === user._id + "sidebar"} className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-indigo-500 to-blue-500 text-white font-bold rounded-xl shadow-md transition-all disabled:opacity-50 text-sm">
                                {saving === user._id + "sidebar" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save Sidebar
                              </button>
                            </div>
                          </div>
                        )}
                        {/* ==================== REPORTS TAB ==================== */}
                        {editTab === "reports" && (
                          <div className="space-y-5 max-w-2xl">
                            <p className="text-sm font-bold text-gray-900">Campaign Report Actions</p>
                            <p className="text-xs text-slate-400">Hide or show specific action buttons in the user&lsquo;s Campaign Reports page. Hidden buttons cannot be accessed by the user.</p>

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
                              <button onClick={cancelEdit} className="px-5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium hover:bg-slate-50 transition-all">Cancel</button>
                              <button onClick={() => saveUser(user._id, "reports")} disabled={saving === user._id + "reports"} className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-indigo-500 to-blue-500 text-white font-bold rounded-xl shadow-md transition-all disabled:opacity-50 text-sm">
                                {saving === user._id + "reports" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save Report Actions
                              </button>
                            </div>
                          </div>
                        )}
                        {/* ==================== ✅ MSG BILLING TAB (with free quota) ==================== */}
                        {editTab === "msgBilling" && (
                          <div className="space-y-5 max-w-2xl">
                            <div className="p-4 bg-white rounded-xl border border-slate-200">
                              <div className="flex items-center justify-between mb-4">
                                <div>
                                  <p className="text-sm font-bold text-gray-900">Enable Message Billing</p>
                                  <p className="text-xs text-slate-400 mt-0.5">Charge the user for every outgoing message except template messages.</p>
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
                                    <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2 block">Price Per Outgoing Message (₹)</label>
                                    <input
                                      type="number"
                                      step="0.01"
                                      min={isReseller && resellerInfo?.outgoingMessageBillingEnabled ? resellerInfo.pricePerOutgoingMessage : 0}
                                      value={editMsgPrice}
                                      onChange={e => setEditMsgPrice(e.target.value)}
                                      className={`w-full px-4 py-2.5 bg-slate-50 border ${isReseller && resellerInfo?.outgoingMessageBillingEnabled && r2(editMsgPrice) < r2(resellerInfo.pricePerOutgoingMessage) ? "border-red-400 text-red-700" : "border-slate-200"} rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm`}
                                    />
                                    <p className="text-[10px] text-slate-400 mt-1">This amount will be deducted for every Workflow, Form, AI, or Manual message sent.</p>
                                    {isReseller && resellerInfo?.outgoingMessageBillingEnabled && <p className="text-[10px] text-amber-600 mt-0.5">Lowest you can set: {formatINR(resellerInfo.pricePerOutgoingMessage)}. Message billing must stay on.</p>}
                                  </div>

                                  {/* ✅ Free message quota card */}
                                  <div className="p-4 bg-violet-50 border border-violet-200 rounded-xl">
                                    <div className="flex items-start gap-2 mb-3">
                                      <Gift size={16} className="text-violet-600 shrink-0 mt-0.5" />
                                      <div>
                                        <p className="text-sm font-bold text-violet-900">Free Message Quota</p>
                                        <p className="text-xs text-violet-600 mt-0.5">First N outgoing messages are free. The (N+1)th message onward will be charged.</p>
                                      </div>
                                    </div>
                                    <label className="text-[11px] font-bold text-violet-700 uppercase tracking-widest mb-2 block">Free Messages Count</label>
                                    <input
                                      type="number"
                                      min="0"
                                      step="1"
                                      max={isReseller && resellerInfo ? resellerInfo.freeOutgoingMessages || 0 : undefined}
                                      value={editFreeMsgCount}
                                      onChange={e => setEditFreeMsgCount(e.target.value)}
                                      className={`w-full px-4 py-2.5 bg-white border ${isReseller && resellerInfo && (Number(editFreeMsgCount) || 0) > (resellerInfo.freeOutgoingMessages || 0) ? "border-red-400 text-red-700" : "border-violet-200"} rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all text-sm font-bold`}
                                    />
                                    {isReseller && resellerInfo && <p className="text-[10px] text-amber-600 mt-1">Most you can give: {resellerInfo.freeOutgoingMessages || 0} free messages.</p>}
                                    <p className="text-[10px] text-violet-500 mt-1.5">
                                      Set <code className="bg-violet-100 px-1 rounded">0</code> to disable free quota (charge from message #1).
                                      Set <code className="bg-violet-100 px-1 rounded">1000</code> for first 1000 messages free.
                                    </p>

                                    {/* Usage progress bar */}
                                    {editMsgBillingEnabled && (
                                      <div className="mt-3 pt-3 border-t border-violet-200">
                                        <div className="flex items-center justify-between mb-1.5">
                                          <span className="text-[10px] font-bold text-violet-700 uppercase">Quota Used</span>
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
                                        <p className="text-[10px] text-violet-500 mt-1.5">
                                          {Number(editFreeMsgCount) > 0 && editMsgSentCount >= Number(editFreeMsgCount)
                                            ? "✅ Free quota exhausted — next message will be charged."
                                            : Number(editFreeMsgCount) > 0
                                            ? `✅ ${Number(editFreeMsgCount) - editMsgSentCount} free messages remaining.`
                                            : "No free quota set — all messages are charged."}
                                        </p>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>

                            <ErrorList items={msgBillingErrors} />
                            <div className="flex justify-end gap-3 pt-3">
                              <button onClick={cancelEdit} className="px-5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium hover:bg-slate-50 transition-all">Cancel</button>
                              <button
                                onClick={() => saveUser(user._id, "msgBilling")}
                                disabled={saving === user._id + "msgBilling" || msgBillingErrors.length > 0}
                                className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-bold rounded-xl shadow-md transition-all disabled:opacity-50 text-sm"
                              >
                                {saving === user._id + "msgBilling" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save Billing Settings
                              </button>
                            </div>
                          </div>
                        )}
                        {/* ==================== WHITE LABEL TAB ==================== */}
                        {/* ==================== RESELLER TAB (AllChat admin only) ==================== */}
                        {!isReseller && editTab === "reseller" && (
                          <div className="space-y-5 max-w-2xl">
                            <div className="p-4 bg-white rounded-xl border border-slate-200">
                              <div className="flex items-center justify-between gap-4">
                                <div>
                                  <p className="text-sm font-bold text-gray-900">Make this account a Reseller</p>
                                  <p className="text-xs text-slate-400 mt-0.5">They get their own Admin Panel to create and manage customers. Customer prices can&apos;t go below this account&apos;s prices, and recharging a customer uses this account&apos;s wallet.</p>
                                </div>
                                <button onClick={() => setEditIsReseller(!editIsReseller)} className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${editIsReseller ? "bg-emerald-600" : "bg-gray-200"}`}><span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${editIsReseller ? "translate-x-6" : "translate-x-1"}`} /></button>
                              </div>
                              {editIsReseller && (
                                <div className="mt-4 pt-4 border-t border-slate-100">
                                  <label className="text-[11px] font-bold text-slate-500 uppercase tracking-widest mb-2 block">Max customers they can create</label>
                                  <input type="number" min="0" value={editMaxCustomers} onChange={e => setEditMaxCustomers(e.target.value)} className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition-all text-sm" />
                                  <p className="text-[11px] text-slate-400 mt-1">Currently {user.resellerCustomers || 0} customers. Their customers&apos; sub-users don&apos;t count.</p>
                                </div>
                              )}
                            </div>
                            <div className="flex justify-end gap-3 pt-3"><button onClick={cancelEdit} className="px-5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium hover:bg-slate-50 transition-all">Cancel</button><button onClick={() => saveUser(user._id, "reseller")} disabled={saving === user._id + "reseller"} className="flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-bold rounded-xl shadow-md transition-all disabled:opacity-50 text-sm">{saving === user._id + "reseller" ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save Reseller</button></div>
                          </div>
                        )}
                        {!isReseller && editTab === "whitelabel" && (
                          <WhiteLabelTab userId={user._id} onClose={cancelEdit} />
                        )}
                        {!isReseller && editTab === "logins" && <UserLoginsTab userId={user._id} userName={user.name} />}
                        {/* ==================== LOGS TAB ==================== */}
                        {editTab === "logs" && (
                          <div className="space-y-5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div>
                                <p className="text-sm font-bold text-gray-900 flex items-center gap-2"><History size={16} /> Recharge Logs</p>
                                <p className="text-xs text-slate-400 mt-0.5">All recharge transactions done for this user.</p>
                              </div>
                              <div className="relative w-full sm:w-72">
                                <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
                                <input
                                  value={logsSearch}
                                  onChange={e => { setLogsSearch(e.target.value); setLogsPage(1); }}
                                  placeholder="Search by description or amount..."
                                  className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-amber-500/20 focus:border-amber-400 outline-none transition-all"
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
                                  <p className="font-medium text-slate-500 text-sm">No recharge logs found</p>
                                </div>
                              ) : (
                                <div className="overflow-x-auto">
                                  <table className="w-full text-sm">
                                    <thead className="bg-slate-50 border-b border-slate-200">
                                      <tr>
                                        <th className="px-4 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider">Date</th>
                                        <th className="px-4 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider">Description</th>
                                        <th className="px-4 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider">Status</th>
                                        <th className="px-4 py-3 text-right text-[10px] font-bold text-slate-500 uppercase tracking-wider">Amount</th>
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
                                                  <p className="text-xs text-slate-400 font-mono mt-0.5">To: {tx.metadata.phone}</p>
                                                )}
                                              </div>
                                            </div>
                                          </td>
                                          <td className="px-4 py-3">
                                            {tx.status === "success" || tx.status === "completed" ? (
                                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-100">
                                                <CheckCircle2 size={10} /> Success
                                              </span>
                                            ) : tx.status === "failed" || tx.status === "pending" ? (
                                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-red-50 text-red-700 border border-red-100">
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
                              <button onClick={cancelEdit} className="px-5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium hover:bg-slate-50 transition-all">Close</button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {toDelete && <DeleteUserDialog user={toDelete} onClose={() => setToDelete(null)} onDeleted={fetchUsers} />}
      {showDeleted && <DeletedUsersDialog onClose={() => setShowDeleted(false)} onRestored={fetchUsers} />}

      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 relative">
            <button onClick={() => setShowCreateModal(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><X size={20} /></button>
            <div className="flex items-center gap-3 mb-6"><div className="p-2 bg-indigo-100 rounded-xl"><UserPlus className="w-5 h-5 text-indigo-600" /></div><h2 className="text-xl font-bold">Create New User</h2></div>
            <form onSubmit={handleCreateUser} className="space-y-4">
              <div><label className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2 block">Username</label><input type="text" value={newUser.name} onChange={e => setNewUser({ ...newUser, name: e.target.value })} required className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 transition-all" /></div>
              <div><label className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2 block">Password</label><PasswordInput value={newUser.password} onChange={e => setNewUser({ ...newUser, password: e.target.value })} required className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-400 transition-all" /></div>
              <button type="submit" disabled={creatingUser} className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-gradient-to-r from-indigo-500 to-blue-500 text-white font-bold rounded-xl shadow-md transition-all disabled:opacity-50">{creatingUser ? <Loader2 size={18} className="animate-spin" /> : <UserPlus size={18} />} Create User</button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
