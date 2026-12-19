/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  LogOut,
  Search,
  Maximize2,
  Minimize2,
  ChevronRight,
  Settings,
  ReceiptText,
  Menu,
  Keyboard,
  Home,
  ArrowLeftRight,
  Check,
  Loader2,
  Undo2,
} from "lucide-react";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { useSession, signOut } from "next-auth/react";
import { useTheme } from "next-themes";
import CommandPalette, { pushRecent } from "./CommandPalette";
import { pageMeta } from "./navConfig";

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const { resolvedTheme } = useTheme();
  const isLoggedIn = status === "authenticated";

  const [mounted, setMounted] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hasSidebar, setHasSidebar] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Dashboard switching (tenants only): the tenant's own account and its sub-users
  const { update: updateSession } = useSession();
  const [switchable, setSwitchable] = useState<{ id: string; name: string; main: boolean; suspended: boolean; numbers: number }[]>([]);
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const currentId = String((session?.user as any)?.id || "");
  const originalId = String((session?.user as any)?.originalId || currentId);
  const originalName = String((session?.user as any)?.originalName || "");
  const isSwitched = !!currentId && !!originalId && currentId !== originalId;

  useEffect(() => {
    if (!isLoggedIn) return;
    fetch("/api/account/switchable", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSwitchable(d?.canSwitch ? d.accounts || [] : []))
      .catch(() => setSwitchable([]));
  }, [isLoggedIn, currentId]);

  const switchTo = async (id: string) => {
    if (id === currentId || switchingTo) return;
    setSwitchingTo(id);
    try {
      const next: any = await updateSession({ switchTo: id });
      if (String(next?.user?.id || "") !== id) throw new Error("Couldn't open that dashboard");
      window.location.assign("/dashboard"); // full reload so every page loads the new account
    } catch (e: any) {
      toast.error(e?.message || "Couldn't switch dashboard");
      setSwitchingTo(null);
    }
  };

  const wl = (session?.user as any)?.whiteLabel;
  const isWhiteLabel = wl?.enabled;
  const navbarLogo = isWhiteLabel && wl?.logoUrl ? wl.logoUrl : "/logo.svg";
  const navbarAppName = isWhiteLabel && wl?.appName ? `${wl.appName} CRM` : "All Chat CRM";

  useEffect(() => setMounted(true), []);

  // ✅ CUSTOM DOMAIN REDIRECT LOGIC (unchanged)
  useEffect(() => {
    if (isLoggedIn && isWhiteLabel && wl?.brandUrl) {
      if (typeof window !== "undefined") {
        const currentHostname = window.location.hostname;
        const targetHostname = wl.brandUrl.replace(/https?:\/\//, "").replace(/\/$/, "");
        if (currentHostname !== targetHostname && currentHostname !== "localhost" && !currentHostname.includes("vercel.app")) {
          const protocol = window.location.protocol;
          const port = window.location.port ? `:${window.location.port}` : "";
          // Uncomment this line in production:
          // window.location.href = `${protocol}//${targetHostname}${port}/dashboard`;
          console.log(`Custom Domain Redirect would trigger to: ${protocol}//${targetHostname}${port}/dashboard`);
        }
      }
    }
  }, [isLoggedIn, isWhiteLabel, wl, router]);

  // Track recent pages for the command palette
  useEffect(() => {
    if (pathname && pageMeta(pathname)) pushRecent(pathname);
  }, [pathname]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement)?.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (isLoggedIn) setPaletteOpen((o) => !o);
      } else if (!typing && e.key === "/" && isLoggedIn) {
        e.preventDefault();
        setPaletteOpen(true);
      } else if (!typing && e.key === "?" && isLoggedIn) {
        setShortcutsOpen((o) => !o);
      } else if (e.key === "Escape") {
        setMenuOpen(false);
        setShortcutsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isLoggedIn]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    const onSidebar = () => setHasSidebar(document.documentElement.dataset.sidebar === "1");
    const onScroll = () => setScrolled(window.scrollY > 4);
    onSidebar();
    onScroll();
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("ac:sidebar-change", onSidebar);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("ac:sidebar-change", onSidebar);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  useEffect(() => setMenuOpen(false), [pathname]);

  const handleLogout = async () => {
    await signOut({ redirect: false });
    toast.success("Logged out successfully");
    router.push("/");
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.();
  };

  const meta = pathname ? pageMeta(pathname) : null;
  const userName = session?.user?.name || "User";
  const initials = userName
    .split(" ")
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const iconBtn =
    "h-9 w-9 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-emerald-600 hover:border-emerald-200 hover:bg-emerald-50/50 flex items-center justify-center";

  return (
    <>
      <nav
        className={`sticky top-0 z-50 w-full h-16 border-b bg-white transition-shadow duration-300 ${
          scrolled ? "border-slate-200 shadow-[0_4px_20px_-8px_rgba(15,23,42,.12)]" : "border-slate-200/70"
        }`}
      >
        <div className="h-full w-full px-3 sm:px-5 flex items-center gap-3">
          {isLoggedIn && hasSidebar && (
            <button
              className={`md:hidden ${iconBtn}`}
              aria-label="Open menu"
              onClick={() => window.dispatchEvent(new Event("ac:open-sidebar"))}
            >
              <Menu className="w-4 h-4" />
            </button>
          )}

          {/* Logo */}
          <Link href={isLoggedIn ? "/dashboard" : "/"} className="flex items-center group shrink-0 md:w-56">
            <img
              src={navbarLogo}
              alt={navbarAppName}
              className="ac-logo h-10 w-auto object-contain transition-transform duration-300 group-hover:scale-105"
            />
          </Link>

          {/* Breadcrumbs */}
          {isLoggedIn && (
            <div className="hidden lg:flex items-center gap-1.5 text-sm min-w-0">
              <Link href="/dashboard" className="text-slate-400 hover:text-emerald-600">
                <Home className="w-4 h-4" />
              </Link>
              {meta?.category && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                  <span className="text-slate-500">{meta.category}</span>
                </>
              )}
              {meta && pathname !== "/dashboard" && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                  <span className="font-semibold text-slate-800 truncate">{meta.name}</span>
                </>
              )}
              {pathname === "/dashboard" && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
                  <span className="font-semibold text-slate-800">
                    {greeting()}, {userName.split(" ")[0]} 👋
                  </span>
                </>
              )}
            </div>
          )}

          <div className="ml-auto flex items-center gap-2">
            {isLoggedIn && (
              <>
                {/* Search trigger */}
                <button
                  onClick={() => setPaletteOpen(true)}
                  className="hidden sm:flex items-center gap-2 h-9 w-56 xl:w-72 rounded-xl border border-slate-200 bg-slate-50/80 px-3 text-sm text-slate-400 hover:border-emerald-200 hover:bg-white"
                >
                  <Search className="w-4 h-4" />
                  <span className="flex-1 text-left">Search…</span>
                  <kbd className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                    Ctrl K
                  </kbd>
                </button>
                <button className={`sm:hidden ${iconBtn}`} aria-label="Search" onClick={() => setPaletteOpen(true)}>
                  <Search className="w-4 h-4" />
                </button>

                <button className={`hidden md:flex ${iconBtn}`} aria-label="Fullscreen" title="Fullscreen" onClick={toggleFullscreen}>
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>

                {/* User menu */}
                <div className="relative" ref={menuRef}>
                  <button
                    onClick={() => setMenuOpen((o) => !o)}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white pl-1 pr-2.5 h-9 hover:border-emerald-200"
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                  >
                    <span className="h-7 w-7 rounded-lg bg-gradient-to-br from-emerald-400 to-sky-500 text-white text-[11px] font-bold flex items-center justify-center">
                      {initials}
                    </span>
                    <span className="hidden md:block text-sm font-semibold text-slate-700 max-w-[120px] truncate">{userName}</span>
                  </button>
                  {menuOpen && (
                    <div className="absolute right-0 mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl ac-animate-scale-in origin-top-right">
                      <div className="px-3 py-2.5 border-b border-slate-100 mb-1">
                        <p className="text-sm font-semibold text-slate-900 truncate">{userName}</p>
                        <p className="text-xs text-slate-500 truncate">{session?.user?.email}</p>
                      </div>
                      {switchable.length > 1 && (
                        <div className="mb-1 border-b border-slate-100 pb-1">
                          <p className="flex items-center gap-1.5 px-3 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
                            <ArrowLeftRight className="h-3 w-3" /> Switch dashboard
                          </p>
                          <div className="max-h-56 overflow-y-auto">
                            {switchable.map((a) => {
                              const active = a.id === currentId;
                              return (
                                <button
                                  key={a.id}
                                  onClick={() => switchTo(a.id)}
                                  disabled={a.suspended || !!switchingTo}
                                  title={a.suspended ? "This account is suspended" : undefined}
                                  className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm disabled:opacity-50 ${active ? "bg-emerald-50 text-emerald-800" : "text-slate-700 hover:bg-slate-50"}`}
                                >
                                  <span className={`h-6 w-6 shrink-0 rounded-md text-[10px] font-bold flex items-center justify-center ${a.main ? "bg-slate-800 text-white" : "bg-sky-100 text-sky-700"}`}>
                                    {a.name.slice(0, 2).toUpperCase()}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate font-medium">{a.name}</span>
                                    <span className="block text-[10px] text-slate-400">
                                      {a.main ? "Main account" : a.suspended ? "Suspended" : `Sub-user · ${a.numbers} number${a.numbers === 1 ? "" : "s"}`}
                                    </span>
                                  </span>
                                  {switchingTo === a.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : active ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : null}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      <MenuLink href="/settings" icon={Settings} label="Settings" />
                      <MenuLink href="/billing/history" icon={ReceiptText} label="Transactions" />
                      <button
                        onClick={() => {
                          setMenuOpen(false);
                          setShortcutsOpen(true);
                        }}
                        className="w-full flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <Keyboard className="w-4 h-4 text-slate-400" /> Keyboard shortcuts
                      </button>
                      <div className="my-1 border-t border-slate-100" />
                      <button
                        onClick={handleLogout}
                        className="w-full flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50"
                      >
                        <LogOut className="w-4 h-4" /> Log out
                      </button>
                    </div>
                  )}
                </div>

                {/* Reserved slot: ReminderCenter's bell is fixed into this spot */}
                <span className="w-9 shrink-0" aria-hidden />
              </>
            )}
          </div>
        </div>
      </nav>

      {isLoggedIn && isSwitched && (
        <div className="sticky top-16 z-40 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900 md:pl-64">
          <span>
            You&apos;re managing <b>{userName}</b>&apos;s dashboard{originalName ? <> as <b>{originalName}</b></> : null}.
          </span>
          <button
            onClick={() => switchTo(originalId)}
            disabled={!!switchingTo}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 py-0.5 font-semibold hover:bg-amber-100 disabled:opacity-50"
          >
            {switchingTo === originalId ? <Loader2 className="h-3 w-3 animate-spin" /> : <Undo2 className="h-3 w-3" />} Back to main account
          </button>
        </div>
      )}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

      {shortcutsOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={() => setShortcutsOpen(false)} />
          <div className="relative w-full max-w-sm rounded-2xl bg-white border border-slate-200 p-5 shadow-2xl ac-animate-scale-in">
            <h3 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-emerald-600" /> Keyboard shortcuts
            </h3>
            {[
              ["Ctrl + K", "Open search"],
              ["/", "Open search"],
              ["?", "Show this panel"],
              ["Esc", "Close dialogs"],
            ].map(([k, d]) => (
              <div key={k} className="flex items-center justify-between py-2 text-sm border-b border-slate-100 last:border-0">
                <span className="text-slate-600">{d}</span>
                <kbd className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-700">{k}</kbd>
              </div>
            ))}
          </div>
        </div>
      )}

      <ToastContainer position="top-right" autoClose={2000} theme={resolvedTheme === "dark" ? "dark" : "light"} />
    </>
  );
}

function MenuLink({ href, icon: Icon, label }: { href: string; icon: React.ComponentType<{ className?: string }>; label: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
      <Icon className="w-4 h-4 text-slate-400" /> {label}
    </Link>
  );
}
