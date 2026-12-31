/* eslint-disable prefer-const */
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useState, useRef } from "react";
import { useSession } from "next-auth/react";
import {
  AlertCircle, BellRing, Building2, CheckCircle2, CalendarClock, Clock, Cog, ExternalLink, FileSpreadsheet, FileText, Loader2,
  Pencil, Phone, Plug, PlusCircle, Save, ShieldCheck, Trash2, Users, Wallet, X,
} from "lucide-react";
import { toast } from "react-toastify";
import Sidebar from "@/components/Sidebar";
import ChangePasswordCard from "@/components/ChangePasswordCard";
import DeleteAccountCard from "@/components/DeleteAccountCard";
import SecurityCard from "@/components/SecurityCard";
import AddBalanceCard from "@/components/AddBalanceCard";
import { walletChanged } from "@/components/NavWallet";
import AiTokens from "@/components/agents/AiTokens";
import NumberSetupSteps from "@/components/NumberSetupSteps";
import PlanBar from "@/components/PlanBar";
import PlanCard from "@/components/PlanCard";
import PlanUsage from "@/components/PlanUsage";
import LoginEmailCard from "@/components/LoginEmailCard";
import AlertSettingsCard from "@/components/AlertSettingsCard";
import BusinessDetailsCard from "@/components/BusinessDetailsCard";
import WhatsAppProfileEditor from "@/components/WhatsAppProfileEditor";
import LegalStatusCard from "@/components/LegalStatusCard";
import { isPlatformAdmin } from "@/lib/platform-admin";
import PageHeader, { headerBtn } from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";
import MessageLimit, { useMessageLimits } from "@/components/MessageLimit";
import PasswordInput from "@/components/ui/PasswordInput";

declare global {
  interface Window {
    FB: any;
    fbAsyncInit: () => void;
    _wabaId: string | null;
    _phoneNumberId: string | null;
    _businessId: string | null;
  }
}

const TABS = [
  { id: "numbers", label: "WhatsApp numbers", icon: Phone },
  { id: "plan", label: "Plan", icon: CalendarClock },
  { id: "billing", label: "Billing", icon: Wallet },
  { id: "alerts", label: "Alerts", icon: BellRing },
  { id: "business", label: "Business details", icon: Building2 },
  { id: "integrations", label: "Integrations", icon: Plug },
  { id: "security", label: "Security", icon: ShieldCheck },
  { id: "legal", label: "Legal", icon: FileText },
];

export default function SettingsPage() {
  const { data: session, status, update: updateSession } = useSession();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("numbers");
  // A bought plan can add logins and pages: the login is refreshed so the menu shows them, and the new bill is loaded
  const [planPaid, setPlanPaid] = useState(0);
  /** The number that was connected just now: it is set up by itself */
  const [newNumber, setNewNumber] = useState("");
  const onPlanPaid = () => {
    setPlanPaid((n) => n + 1);
    const id = (session?.user as { id?: string } | undefined)?.id;
    if (id) updateSession({ switchTo: id }).catch(() => {});
  };
  /** The main account decided that this user shares its number */
  const [sharedOnly, setSharedOnly] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [signingUp, setSigningUp] = useState(false);
  const [fbReady, setFbReady] = useState(false);
  /** The Meta app "Connect with Meta" opens: the white label client's own, or AllChat's */
  const [metaApp, setMetaApp] = useState<{ appId: string; configId: string; own: boolean } | null>(null);

  const [disconnectingGoogle, setDisconnectingGoogle] = useState(false);

  const [balance, setBalance] = useState(0);
  const [totalRecharged, setTotalRecharged] = useState(0);
  const [whatsappNumbers, setWhatsappNumbers] = useState<any[]>([]);
  const messageLimits = useMessageLimits();
  const [pendingRequest, setPendingRequest] = useState<any>(null);
  const [waNumberLimit, setWaNumberLimit] = useState<any>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [newNumName, setNewNumName] = useState("");
  const [newWabaId, setNewWabaId] = useState("");
  const [newPhoneId, setNewPhoneId] = useState("");
  const [newAccessToken, setNewAccessToken] = useState("");

  const [googleSheetUrl, setGoogleSheetUrl] = useState("");
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [hideIntegrations, setHideIntegrations] = useState(false);

  const googleSheetUrlRef = useRef(googleSheetUrl);
  useEffect(() => { googleSheetUrlRef.current = googleSheetUrl; }, [googleSheetUrl]);

  const parentTenantName = (session?.user as any)?.parentTenantName;

  const formatINR = (amount: number) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 2,
    }).format(amount);

  const totalSpent = Math.max(Math.round((totalRecharged - balance) * 100) / 100, 0);
  const usagePercent = totalRecharged > 0 ? Math.round((totalSpent / totalRecharged) * 100) : 0;
  const isLowBalance = balance <= 0;

  const fetchSettings = async () => {
    try {
      const [settingsRes, limitsRes] = await Promise.all([
        fetch("/api/settings"),
        fetch("/api/user/limits?resource=whatsappNumbers"),
      ]);

      if (settingsRes.status === 401) return;
      const settingsData = await settingsRes.json();
      if (settingsData.success) {
        setBalance(settingsData.settings.balance || 0);
        setTotalRecharged(settingsData.settings.totalRecharged || 0);
        setWhatsappNumbers(settingsData.settings.whatsappNumbers || []);
        const m = settingsData.settings.metaApp;
        if (m) setMetaApp((old) => (old?.appId === m.appId && old?.configId === m.configId ? old : m));
        setSharedOnly(settingsData.settings.numberRule === "shared");
        setPendingRequest(settingsData.settings.pendingRequest || null);
        setHideIntegrations(settingsData.settings.hideIntegrations || false);

        if (settingsData.settings.googleSheetId) {
          setGoogleSheetUrl(
            `https://docs.google.com/spreadsheets/d/${settingsData.settings.googleSheetId}/edit`
          );
        } else {
          setGoogleSheetUrl("");
        }
      }

      if (limitsRes.ok) {
        const limitsData = await limitsRes.json();
        if (limitsData.success) {
          setWaNumberLimit({
            limit: limitsData.limit,
            usage: limitsData.currentUsage || 0,
            remaining: limitsData.remaining,
            allowed: limitsData.allowed,
          });
        }
      }
    } catch (error) {
      console.error("Failed to load settings", error);
    } finally {
      setLoading(false);
    }
  };

  // Kept the same between renders: the setup steps ask for it when a number is ready
  const fetchRef = useRef(fetchSettings);
  useEffect(() => {
    fetchRef.current = fetchSettings;
  });
  const refreshNumbers = useCallback(() => void fetchRef.current(), []);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const googleSuccess = urlParams.get("google_success");

    if (googleSuccess === "true") {
      setTimeout(() => {
        fetchSettings().then(() => {
          const url = googleSheetUrlRef.current;
          if (url) {
            window.open(url, "_blank", "noopener,noreferrer");
            window.history.replaceState({}, document.title, window.location.pathname);
          }
        });
      }, 1000);
    }
  }, []);

  // Links such as /settings#legal open that section, also when Settings is already open.
  useEffect(() => {
    const show = (hash: string) => TABS.some((t) => `#${t.id}` === hash) && setTab(hash.slice(1));
    const fromUrl = () => show(window.location.hash);
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[href*='/settings#']");
      if (link) show(link.hash);
    };
    fromUrl();
    window.addEventListener("hashchange", fromUrl);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", fromUrl);
      document.removeEventListener("click", onClick);
    };
  }, []);

  useEffect(() => {
    if (status === "authenticated") fetchSettings();
    else if (status === "unauthenticated") window.location.href = "/";
  }, [status]);

  useEffect(() => {
    if (typeof window === "undefined" || !metaApp?.appId) return;

    window.fbAsyncInit = function () {
      window.FB.init({
        appId: metaApp.appId,
        cookie: true,
        xfbml: true,
        version: "v24.0", // Aligned with backend
      });
      setFbReady(true);
    };

    if (document.getElementById("facebook-jssdk")) {
      if (window.FB) window.fbAsyncInit();
      return;
    }

    const script = document.createElement("script");
    script.id = "facebook-jssdk";
    script.src = "https://connect.facebook.net/en_US/sdk.js";
    script.async = true;
    script.defer = true;
    document.body.appendChild(script);

    return () => {
      const existingScript = document.getElementById("facebook-jssdk");
      if (existingScript) document.body.removeChild(existingScript);
    };
  }, [metaApp]);

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setNewNumName("");
    setNewWabaId("");
    setNewPhoneId("");
    setNewAccessToken("");
  };

  const handleEditClick = (num: any) => {
    setEditingId(num._id);
    setShowForm(true);
    setNewNumName(num.name || "");
    setNewWabaId(num.wabaId || "");
    setNewPhoneId(num.whatsappPhoneNumberId || "");
    setNewAccessToken("");
  };


const handleEmbeddedSignup = () => {
  if (!fbReady || !window.FB) {
    toast.error("Facebook SDK is still loading. Please wait.");
    return;
  }

  if (signingUp) return;

  setSigningUp(true);

  window._wabaId = null;
  window._phoneNumberId = null;
  window._businessId = null;

  let finished = false;
  let authCode: string | null = null;
  let wabaId: string | null = null;
  let phoneNumberId: string | null = null;
  let businessId: string | null = null;
  let catalogId: string | null = null;
  let catalogName: string | null = null;

  let timeoutId: ReturnType<typeof setTimeout>;

  const cleanup = () => {
    window.removeEventListener("message", sessionInfoListener);
    clearTimeout(timeoutId);
  };

  const finishWithError = (message: string) => {
    if (finished) return;
    finished = true;
    cleanup();
    setSigningUp(false);
    toast.error(message);
  };

  const submitSignup = async () => {
    if (finished || !authCode || !wabaId) return;

    finished = true;
    cleanup();

    try {
      const res = await fetch("/api/settings/embedded-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: authCode,
          wabaId,
          phoneNumberId,
          appId: metaApp?.appId,
          configId: metaApp?.configId || "",
          businessId,
          catalogId,
          catalogName,
          mmlite: 1,
        }),
      });

      const result = await res.json();

      console.log("[Embedded Signup] Backend response:", result);

      if (!res.ok || !result.success) {
        throw new Error(
          result.message || "Embedded Signup request failed"
        );
      }

      toast.success(
        result.message || "WhatsApp connected successfully!"
      );

      window._wabaId = null;
      window._phoneNumberId = null;
      window._businessId = null;

      setNewNumber(result.data?.numberId || "");
      await fetchSettings();
    } catch (error: any) {
      console.error("[Embedded Signup] Backend error:", error);
      toast.error(error?.message || "Error connecting WhatsApp.");
    } finally {
      setSigningUp(false);
    }
  };

  const sessionInfoListener = (event: MessageEvent) => {
    if (
      event.origin !== "https://www.facebook.com" &&
      event.origin !== "https://web.facebook.com"
    ) {
      return;
    }

    let data: any;

    try {
      data =
        typeof event.data === "string"
          ? JSON.parse(event.data)
          : event.data;
    } catch {
      return;
    }

    if (data?.type !== "WA_EMBEDDED_SIGNUP") return;

    // Keep this raw payload in the console for diagnosis.
    console.log(
      "[Embedded Signup] Full Meta message:",
      JSON.stringify(data, null, 2)
    );

    if (data.event === "CANCEL") {
      finishWithError("Meta signup was cancelled.");
      return;
    }

    if (data.event === "ERROR") {
      console.error("[Embedded Signup] Meta error:", data.data);
      finishWithError("Meta signup returned an error. Check the console.");
      return;
    }

    // Coexistence: the number stays in the WhatsApp Business app. Meta may leave out its id then, and the server looks it up.
    const onPhoneApp = data.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING";
    if (data.event !== "FINISH" && !onPhoneApp) return;

    const payload = data.data || {};

    wabaId = payload.waba_id || payload.wabaId || null;
    phoneNumberId =
      payload.phone_number_id ||
      payload.phone_numberid ||
      payload.phoneNumberId ||
      null;
    businessId =
      payload.business_id ||
      payload.businessId ||
      null;

    // Check common possible catalogue fields, but verify against
    // the actual payload logged above.
    const rawCatalog =
      payload.catalog_id ??
      payload.catalogId ??
      payload.catalog_ids ??
      payload.catalogIds ??
      payload.catalog ??
      null;

    if (typeof rawCatalog === "string" || typeof rawCatalog === "number") {
      catalogId = String(rawCatalog);
    } else if (Array.isArray(rawCatalog)) {
      const firstCatalog = rawCatalog[0];
      if (
        typeof firstCatalog === "string" ||
        typeof firstCatalog === "number"
      ) {
        catalogId = String(firstCatalog);
      } else if (firstCatalog && typeof firstCatalog === "object") {
        catalogId = firstCatalog.id
          ? String(firstCatalog.id)
          : firstCatalog.catalog_id
            ? String(firstCatalog.catalog_id)
            : null;
        catalogName = firstCatalog.name || null;
      }
    } else if (rawCatalog && typeof rawCatalog === "object") {
      catalogId = rawCatalog.id
        ? String(rawCatalog.id)
        : rawCatalog.catalog_id
          ? String(rawCatalog.catalog_id)
          : null;
      catalogName = rawCatalog.name || null;
    }

    catalogName =
      catalogName ||
      payload.catalog_name ||
      payload.catalogName ||
      null;

    window._wabaId = wabaId;
    window._phoneNumberId = phoneNumberId;
    window._businessId = businessId;

    console.log("[Embedded Signup] Extracted values:", {
      wabaId,
      phoneNumberId,
      businessId,
      catalogId,
      catalogName,
    });

    if (!wabaId || (!phoneNumberId && !onPhoneApp)) {
      finishWithError(
        "Meta did not return the WhatsApp IDs. Please try again."
      );
      return;
    }

    void submitSignup();
  };

  window.addEventListener("message", sessionInfoListener);

  timeoutId = setTimeout(() => {
    finishWithError(
      "Meta signup timed out. Please try connecting again."
    );
  }, 15 * 60_000);

  window.FB.login(
    (response: any) => {
      console.log(
        "[FB.login] Full response:",
        JSON.stringify(response, null, 2)
      );

      if (!response?.authResponse) {
        finishWithError("Facebook login was cancelled or failed.");
        return;
      }

      authCode = response.authResponse.code || null;

      if (!authCode) {
        finishWithError("No authorization code received from Meta.");
        return;
      }

      // The message listener stays active while waiting for FINISH.
      void submitSignup();
    },
    {
      config_id: metaApp?.configId || "",
      response_type: "code",
      override_default_response_type: true,
      extras: {
        // The Pinbot solution belongs to the AllChat app; another app can't use it
        setup: metaApp?.own ? {} : { solutionID: "1691305462165667" },
        featureType: "whatsapp_business_app_onboarding",
        sessionInfoVersion: "3",
      },
    }
  );
};


  const handleConnectGoogle = async () => {
    setConnectingGoogle(true);
    try {
      const res = await fetch("/api/google-sheets/auth");
      const data = await res.json();
      if (data.url) {
        const width = 500;
        const height = 600;
        const left = window.screen.width / 2 - width / 2;
        const top = window.screen.height / 2 - height / 2;
        window.open(data.url, "googlePopup", `width=${width},height=${height},top=${top},left=${left}`);
      }
    } catch (error) {
      toast.error("Failed to connect Google");
      setConnectingGoogle(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    if (!window.confirm("Are you sure you want to disconnect Google Sheets? Live campaign updates will stop.")) return;

    setDisconnectingGoogle(true);
    try {
      const res = await fetch("/api/google-sheets/auth", { method: "DELETE" });
      const data = await res.json();

      if (data.success) {
        toast.success("Google account disconnected.");
        setGoogleSheetUrl("");
      } else {
        toast.error(data.message || "Failed to disconnect");
      }
    } catch (error) {
      toast.error("Error disconnecting Google account");
    } finally {
      setDisconnectingGoogle(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const isEdit = !!editingId;
      const method = isEdit ? "PUT" : "POST";
      const body = isEdit
        ? {
            numberId: editingId,
            name: newNumName,
            wabaId: newWabaId,
            whatsappPhoneNumberId: newPhoneId,
            whatsappAccessToken: newAccessToken,
          }
        : {
            name: newNumName,
            wabaId: newWabaId,
            whatsappPhoneNumberId: newPhoneId,
            whatsappAccessToken: newAccessToken,
          };

      const res = await fetch("/api/settings", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message);
        resetForm();
        fetchSettings();
      } else {
        toast.error(data.message || "Failed to send request");
      }
    } catch (error) {
      toast.error("Error sending request");
    } finally {
      setSaving(false);
    }
  };

  const handleSwitchNumber = async (numberId: string, name: string) => {
    if (!window.confirm(`Are you sure you want to switch the active WhatsApp number to "${name}"?`)) return;

    setSwitchingId(numberId);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numberId }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message);
        fetchSettings();
      } else {
        toast.error(data.message || "Failed to switch number");
      }
    } catch (error) {
      toast.error("Error switching number");
    } finally {
      setSwitchingId(null);
    }
  };

  const handleDeleteNumber = async (numberId: string, name: string) => {
    if (!window.confirm(`Are you sure you want to delete the number "${name}"?`)) return;

    setDeletingId(numberId);
    try {
      const res = await fetch(`/api/settings?numberId=${numberId}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        toast.success(data.message);
        fetchSettings();
      } else {
        toast.error(data.message || "Failed to delete number");
      }
    } catch (error) {
      toast.error("Error deleting number");
    } finally {
      setDeletingId(null);
    }
  };

  if (status === "loading" || loading) {
    return (
      <PageLoader />
    );
  }

  const isLimitActive = waNumberLimit && waNumberLimit.limit !== -1 && waNumberLimit.limit !== "unlimited";
  const isAtLimit = isLimitActive && !waNumberLimit?.allowed;
  const isPending = pendingRequest?.status === "pending";

  const field = "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20";
  const fieldLabel = "text-xs font-semibold text-slate-600";
  const iconBtn = "rounded-lg p-2 text-slate-400 transition-colors disabled:opacity-50";

  const numberForm = (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900">{editingId ? "Edit connection details" : "Add a number manually"}</h3>
        <button type="button" onClick={resetForm} aria-label="Close form" className={`${iconBtn} hover:bg-slate-100 hover:text-slate-700`}><X size={18} /></button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className={fieldLabel}>Number name</span>
          <input type="text" value={newNumName} onChange={(e) => setNewNumName(e.target.value)} placeholder="Support line" required className={field} />
        </label>
        <label className="block">
          <span className={fieldLabel}>WABA ID</span>
          <input type="text" value={newWabaId} onChange={(e) => setNewWabaId(e.target.value)} required className={`${field} font-mono`} />
        </label>
        <label className="block">
          <span className={fieldLabel}>Phone Number ID</span>
          <input type="text" value={newPhoneId} onChange={(e) => setNewPhoneId(e.target.value)} required className={`${field} font-mono`} />
        </label>
        <label className="block sm:col-span-2">
          <span className={fieldLabel}>Access token</span>
          <PasswordInput autoComplete="off" value={newAccessToken} onChange={(e) => setNewAccessToken(e.target.value)} placeholder={editingId ? "Leave blank to keep the current token" : "Paste your EAAxxxxxx token"} required={!editingId} className={`${field} font-mono`} />
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">An admin checks this before it takes effect.</p>
        <button type="submit" disabled={saving} className={headerBtn.primary}>
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Send for approval
        </button>
      </div>
    </form>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900 font-sans">
      <Sidebar />
      <div className="ml-0 p-4 sm:p-6 md:ml-64 lg:p-8">
        <div className="mx-auto max-w-5xl pb-12">
          <PageHeader className="mb-6" icon={Cog} title="Settings" description="Your numbers, billing and account in one place." />

          <PlanBar version={planPaid} hidden={tab === "plan"} onOpen={() => { setTab("plan"); history.replaceState(null, "", "#plan"); }} />

          <div className="gap-6 lg:grid lg:grid-cols-[210px_minmax(0,1fr)] lg:items-start">
            <nav aria-label="Settings sections" className="mb-5 flex gap-1 overflow-x-auto [scrollbar-width:none] rounded-2xl border border-slate-200 bg-white p-1.5 lg:sticky lg:top-24 lg:mb-0 lg:flex-col">
              {TABS.map((t) => {
                const on = tab === t.id;
                return (
                  <a
                    key={t.id}
                    href={`#${t.id}`}
                    aria-current={on ? "page" : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      setTab(t.id);
                      history.replaceState(null, "", `#${t.id}`);
                    }}
                    className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${on ? "bg-emerald-50 text-emerald-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}
                  >
                    <t.icon size={17} className={on ? "text-emerald-600" : "text-slate-400"} />
                    {t.label}
                    {t.id === "billing" && isLowBalance && <span className="ml-auto h-2 w-2 rounded-full bg-red-500" title="No balance left" />}
                  </a>
                );
              })}
            </nav>

            {/* All sections stay loaded, so unsaved typing is kept when switching. */}
            <main className="min-w-0">
              {/* WHATSAPP NUMBERS */}
              <section hidden={tab !== "numbers"} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">WhatsApp numbers</h2>
                    <p className="text-sm text-slate-500">Change the name and photo customers see, or connect another number.</p>
                  </div>
                  {isLimitActive && (
                    <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${isAtLimit ? "border-red-200 bg-red-50 text-red-700" : "border-slate-200 bg-white text-slate-600"}`}>
                      {waNumberLimit.usage} of {waNumberLimit.limit} used
                    </span>
                  )}
                </div>

                {isPending && (
                  <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                    <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    <div>
                      <p className="text-sm font-bold text-amber-800">Waiting for admin approval</p>
                      <p className="mt-0.5 text-xs text-amber-700">Your last request to add or edit a number is being checked.</p>
                    </div>
                  </div>
                )}

                <NumberSetupSteps newest={newNumber} onReady={refreshNumbers} />

                {whatsappNumbers.map((num) => (
                  <div key={num._id} className={`ac-card p-5 sm:p-6 ${num.isActive ? "!border-emerald-300" : ""}`}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${num.isActive ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-500"}`}><Phone size={20} /></span>
                        <div className="min-w-0">
                          <h3 className="truncate font-bold text-slate-900">{num.name}</h3>
                          {num.displayPhoneNumber && num.displayPhoneNumber !== "Unknown" && <p className="text-sm text-slate-500">{num.displayPhoneNumber}</p>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {num.isActive ? (
                          <span className="mr-1 flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700"><CheckCircle2 size={13} /> Active</span>
                        ) : (
                          <button onClick={() => handleSwitchNumber(num._id, num.name)} disabled={switchingId === num._id} className="mr-1 flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-emerald-300 hover:text-emerald-700 disabled:opacity-50">
                            {switchingId === num._id && <Loader2 size={13} className="animate-spin" />} Use this number
                          </button>
                        )}
                        {num.sharedFrom ? (
                          <span className="rounded-full bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700">Shared by main account</span>
                        ) : (<>
                        <button onClick={() => handleEditClick(num)} disabled={isPending} className={`${iconBtn} hover:bg-slate-100 hover:text-slate-700`} title="Edit connection details" aria-label="Edit connection details"><Pencil size={16} /></button>
                        <button onClick={() => handleDeleteNumber(num._id, num.name)} disabled={deletingId === num._id || isPending} className={`${iconBtn} hover:bg-red-50 hover:text-red-600`} title="Delete number" aria-label="Delete number">
                          {deletingId === num._id ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                        </button>
                        </>)}
                      </div>
                    </div>

                    <dl className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-3">
                      {[
                        ["Phone Number ID", num.whatsappPhoneNumberId || "Missing"],
                        ["WABA ID", num.wabaId || "Missing"],
                        ["Access token", num.whatsappAccessToken ? "Saved" : "Missing"],
                      ].map(([k, v]) => (
                        <div key={k} className="min-w-0">
                          <dt className="text-slate-500">{k}</dt>
                          <dd className={`mt-0.5 truncate font-semibold ${v === "Missing" ? "text-red-600" : "text-slate-800"}`} title={v}>{v}</dd>
                        </div>
                      ))}
                    </dl>

                    {showForm && editingId === num._id && <div className="mt-4 rounded-xl border border-slate-200 p-4">{numberForm}</div>}

                    {num.whatsappPhoneNumberId && (
                      <div className="mt-4">
                        <MessageLimit data={messageLimits?.[num.whatsappPhoneNumberId]} loading={!messageLimits} />
                      </div>
                    )}

                    {!num.sharedFrom && <WhatsAppProfileEditor numberId={num._id} label={num.name || ""} onRenamed={fetchSettings} />}
                  </div>
                ))}

                {showForm && !editingId ? (
                  <div className="ac-card p-5 sm:p-6">{numberForm}</div>
                ) : sharedOnly ? (
                  <p className="ac-card p-5 text-sm text-slate-600 sm:p-6">You use the number your main account gave you, so you can&apos;t connect your own. Ask them if you need one.</p>
                ) : !showForm && (
                  <div className="ac-card p-5 sm:p-6">
                    <h3 className="font-bold text-slate-900">{whatsappNumbers.length ? "Connect another number" : "Connect your first number"}</h3>
                    <p className="mt-0.5 text-sm text-slate-500">
                      {isAtLimit ? "You have used all the numbers in your plan." : isPending ? "You can add a number after your current request is approved." : "Meta opens a popup and connects everything for you. Please allow popups."}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button onClick={handleEmbeddedSignup} disabled={isAtLimit || isPending || signingUp || !fbReady} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1877F2] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#166FE5] disabled:cursor-not-allowed disabled:opacity-50">
                        {signingUp || !fbReady ? <Loader2 size={16} className="animate-spin" /> : <PlusCircle size={16} />}
                        {signingUp ? "Connecting…" : fbReady ? "Connect with Meta" : "Loading Meta…"}
                      </button>
                      <button onClick={() => { resetForm(); setShowForm(true); }} disabled={isAtLimit || isPending} className={headerBtn.secondary}>
                        Enter details manually
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* PLAN */}
              <section hidden={tab !== "plan"}>
                <PlanCard onPaid={onPlanPaid} />
                <PlanUsage version={planPaid} />
                <p className="mt-4 text-sm text-slate-600">The GST bills of your payments are in <button type="button" onClick={() => { setTab("billing"); history.replaceState(null, "", "#billing"); }} className="font-semibold text-emerald-700 underline">Billing</button>.</p>
              </section>

              {/* BILLING */}
              <section hidden={tab !== "billing"}>
                <div className="ac-card p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-500">Available balance</p>
                      <p className={`mt-1 text-3xl font-extrabold tracking-tight tabular-nums sm:text-4xl ${isLowBalance ? "text-red-600" : "text-slate-900"}`}>{formatINR(balance)}</p>
                      {parentTenantName && (
                        <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700"><Users size={12} /> Shared wallet from {parentTenantName}</span>
                      )}
                    </div>
                    <span className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${isLowBalance ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>
                      {isLowBalance ? <AlertCircle size={13} /> : <CheckCircle2 size={13} />} {isLowBalance ? "No balance" : "Active"}
                    </span>
                  </div>

                  <div className="mt-6">
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full ${isLowBalance ? "bg-red-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(usagePercent, 100)}%` }} />
                    </div>
                    <dl className="mt-3 flex flex-wrap justify-between gap-3 text-sm">
                      <div><dt className="text-xs text-slate-500">Total spent</dt><dd className="font-bold tabular-nums text-slate-900">{formatINR(totalSpent)}</dd></div>
                      <div className="text-right"><dt className="text-xs text-slate-500">Total added</dt><dd className="font-bold tabular-nums text-slate-900">{formatINR(totalRecharged)}</dd></div>
                    </dl>
                  </div>

                  <p className={`mt-5 rounded-xl p-3.5 text-sm ${isLowBalance ? "bg-red-50 text-red-700" : "bg-slate-50 text-slate-600"}`}>
                    {!isLowBalance
                      ? "Messages are charged from this balance automatically."
                      : parentTenantName
                        ? `You can't send messages right now. Ask your administrator (${parentTenantName}) to recharge.`
                        : "You can't send messages right now. Please recharge your account."}
                  </p>
                </div>
                <AiTokens buy onBought={fetchSettings} />
                <AddBalanceCard key={planPaid} onAdded={() => { fetchSettings(); walletChanged(); }} />
              </section>

              <section hidden={tab !== "alerts"}><AlertSettingsCard /></section>

              <section hidden={tab !== "business"}><BusinessDetailsCard /></section>

              {/* INTEGRATIONS */}
              <section hidden={tab !== "integrations"}>
                <div className="ac-card p-5 sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${hideIntegrations ? "bg-slate-100 text-slate-400" : "bg-emerald-50 text-emerald-600"}`}><FileSpreadsheet size={20} /></span>
                      <div>
                        <p className="font-bold text-slate-900">Google Sheets live reports</p>
                        <p className="mt-0.5 text-xs text-slate-500">Campaign reports are added to a Google Sheet automatically.</p>
                      </div>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${googleSheetUrl && !hideIntegrations ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                      {hideIntegrations ? "Not in your plan" : googleSheetUrl ? "Connected" : "Not connected"}
                    </span>
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2">
                    {googleSheetUrl ? (
                      <>
                        <button type="button" disabled={hideIntegrations} onClick={() => window.open(googleSheetUrl, "_blank", "noopener,noreferrer")} className={headerBtn.primary}>
                          <ExternalLink size={16} /> Open sheet
                        </button>
                        <button type="button" onClick={handleDisconnectGoogle} disabled={disconnectingGoogle || hideIntegrations} className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50">
                          {disconnectingGoogle && <Loader2 size={16} className="animate-spin" />} Disconnect
                        </button>
                      </>
                    ) : (
                      <button type="button" onClick={handleConnectGoogle} disabled={connectingGoogle || hideIntegrations} className={headerBtn.primary}>
                        {connectingGoogle && <Loader2 size={16} className="animate-spin" />} Connect Google account
                      </button>
                    )}
                  </div>
                </div>
              </section>

              <section hidden={tab !== "security"} className="space-y-4">
                <LoginEmailCard />
                <ChangePasswordCard />
                <SecurityCard required={isPlatformAdmin(String((session?.user as any)?.originalName || session?.user?.name || ""))} />
                <DeleteAccountCard />
              </section>

              <section hidden={tab !== "legal"}><LegalStatusCard /></section>
            </main>
          </div>
        </div>
      </div>
    </div>
  );
}
