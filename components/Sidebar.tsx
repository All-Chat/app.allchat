/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/immutability */
/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ShieldCheck, X, ChevronDown, Search, Lock, Sparkles } from "lucide-react";
import { useSession } from "next-auth/react";
import { topLinks, categories, bottomLinks, allNavLinks, type NavLink, type NavCategory } from "./navConfig";
import { useBrand } from "./BrandProvider";
import { orderedMenu } from "@/lib/menu-order";
import { isPlatformAdmin } from "@/lib/platform-admin";
import { useHiddenLinks, isLinkDisabled as linkDisabled, isPathDisabled } from "./useHiddenLinks";

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();

  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({});

  const [filter, setFilter] = useState("");

  const navRef = useRef<HTMLElement>(null);

  const isTenant = (session?.user as any)?.isTenant === true;
  const sessionUserAny = session?.user as any;
  const parentTenantRef =
    sessionUserAny?.parentTenantId || sessionUserAny?.tenantId || sessionUserAny?.parentId || null;
  const isSubUser = !isTenant && !!parentTenantRef;
  const hasTeamAccess = isTenant || isSubUser;

  const brand = useBrand();
  const sidebarAppName = brand.appTitle;

  // Links the admin disabled for this user (re-read on every navigation so changes apply quickly)
  const { hiddenLinks: adminHidden, removedLinks, blockedLinks: adminBlocked, isReseller, termsPending, canAddUsers, canChangePlan, menuOrder } = useHiddenLinks(pathname);
  // Until the Terms are accepted, every page except Settings is locked
  const termsLocked = termsPending ? allNavLinks.map((l) => l.href).filter((h) => h !== "/settings") : [];
  const hiddenLinks = termsLocked.length ? [...adminHidden, ...termsLocked] : adminHidden;
  const blockedLinks = termsLocked.length ? [...adminBlocked, ...termsLocked] : adminBlocked;
  const pageLocked = isPathDisabled(blockedLinks, pathname);

  // Hidden (removed) links and sections disappear from the sidebar completely.
  const isRemoved = (href: string, catTitle?: string) => linkDisabled(removedLinks, href, catTitle);
  const menu = orderedMenu({ top: topLinks, categories, bottom: bottomLinks }, menuOrder);
  const visibleTopLinks = menu.top.filter((l) => !isRemoved(l.href));
  const visibleBottomLinks = menu.bottom.filter((l) => !isRemoved(l.href));

  const visibleCategories = menu.categories
    .map((cat) => {
      if (cat.title === "Team" && !hasTeamAccess) return null;
      if (removedLinks.includes(`category:${cat.title}`)) return null;
      let items = cat.items.filter((item) => !isRemoved(item.href));
      if (cat.title === "Team") {
        items = items.filter((item) => {
          if (item.href === "/tenant/users") return isTenant || canAddUsers;
          if (item.name === "Team Inbox") return hasTeamAccess;
          return true;
        });
      }
      // Ad account billing is only for the account owner
      if (isSubUser) items = items.filter((item) => item.href !== "/meta-ads/billing");
      return items.length ? { ...cat, items } : null;
    })
    .filter((cat): cat is NavCategory => cat !== null);

  const q = filter.trim().toLowerCase();
  const filteredCategories = q
    ? visibleCategories
        .map((c) => ({
          ...c,
          items: c.title.toLowerCase().includes(q) ? c.items : c.items.filter((i) => i.name.toLowerCase().includes(q)),
        }))
        .filter((c) => c.items.length)
    : visibleCategories;

  // The small headings. If the admin's own order mixes them up, one plain heading is clearer.
  const heads = filteredCategories.map((c, i) => (c.under === filteredCategories[i - 1]?.under ? "" : c.under));
  const mixed = new Set(heads.filter(Boolean)).size !== heads.filter(Boolean).length;

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("sidebarOpenCategories");
      if (saved) setOpenCategories(JSON.parse(saved));
    } catch (e) {
      console.error("Failed to load sidebar state", e);
    }
  }, []);

  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  // Allow the top navbar's hamburger to open the sidebar
  useEffect(() => {
    const open = () => setIsOpen(true);
    window.addEventListener("ac:open-sidebar", open);
    document.documentElement.dataset.sidebar = "1";
    window.dispatchEvent(new Event("ac:sidebar-change"));
    return () => {
      window.removeEventListener("ac:open-sidebar", open);
      delete document.documentElement.dataset.sidebar;
      window.dispatchEvent(new Event("ac:sidebar-change"));
    };
  }, []);

  useEffect(() => {
    const activeCat = visibleCategories.find((cat) => cat.items.some((item) => item.href === pathname));
    if (activeCat) {
      setOpenCategories((prev) => {
        if (prev[activeCat.title]) return prev;
        return { [activeCat.title]: true };
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, isTenant, isSubUser, hiddenLinks, removedLinks]);

  useEffect(() => {
    if (navRef.current) {
      const savedScroll = localStorage.getItem("sidebarScrollTop");
      if (savedScroll) {
        requestAnimationFrame(() => {
          if (navRef.current) {
            const maxScroll = navRef.current.scrollHeight - navRef.current.clientHeight;
            const targetScroll = Math.min(parseInt(savedScroll, 10), maxScroll);
            navRef.current.scrollTop = targetScroll > 0 ? targetScroll : 0;
          }
        });
      }
    }
  }, [pathname, openCategories]);

  const handleScroll = () => {
    if (navRef.current) localStorage.setItem("sidebarScrollTop", String(navRef.current.scrollTop));
  };

  const toggleCategory = (title: string) => {
    setOpenCategories((prev) => {
      const newState = prev[title] ? {} : { [title]: true };
      localStorage.setItem("sidebarOpenCategories", JSON.stringify(newState));
      return newState;
    });
  };

  const isTRLAdmin = isPlatformAdmin(session?.user?.name);

  if (!mounted) return null;

  const isLinkDisabled = (href: string, catTitle?: string) => linkDisabled(hiddenLinks, href, catTitle);
  const homeHref = !linkDisabled(blockedLinks, "/dashboard") ? "/dashboard" : "/settings";

  const renderLink = (item: NavLink, catTitle?: string) => {
    const isActive = pathname === item.href;
    const disabled = isLinkDisabled(item.href, catTitle);

    if (disabled) {
      return (
        <div
          title="Disabled by your admin"
          aria-disabled="true"
          className="relative flex items-center gap-3 py-2 px-3 rounded-xl whitespace-nowrap cursor-not-allowed"
        >
          <item.icon className="w-[17px] h-[17px] flex-shrink-0 text-slate-300" />
          <span className="text-[13px] font-medium text-slate-400 flex-1">{item.name}</span>
          <Lock className="w-3 h-3 text-slate-300" />
        </div>
      );
    }

    return (
      <Link
        href={item.href}
        // Loads the page while the mouse is on its way, so a click opens it at once
        onMouseEnter={() => router.prefetch(item.href)}
        className={`group relative flex items-center gap-3 py-2 px-3 rounded-xl whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
          isActive
            ? "bg-gradient-to-r from-emerald-500 to-emerald-600 text-white font-semibold shadow-md shadow-emerald-500/25"
            : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 hover:translate-x-0.5"
        }`}
      >
        <item.icon
          className={`w-[17px] h-[17px] flex-shrink-0 transition-transform duration-200 group-hover:scale-110 ${
            isActive ? "text-white" : "text-slate-400 group-hover:text-emerald-600"
          }`}
        />
        <span className="text-[13px] font-medium">{item.name}</span>
        {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-white/90" />}
      </Link>
    );
  };

  const userName = session?.user?.name || "User";
  const userEmail = session?.user?.email || "";
  const initials = userName
    .split(" ")
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      {pageLocked && (
        <div
          role="alertdialog"
          aria-label="Page disabled"
          className="fixed inset-x-0 bottom-0 top-16 md:left-64 z-40 flex items-center justify-center bg-slate-100/80 backdrop-blur-[3px] grayscale p-6"
        >
          <div className="max-w-sm w-full rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <Lock className="h-5 w-5" />
            </span>
            <p className="text-base font-bold text-slate-900">{termsPending ? "Accept the Terms to continue" : canChangePlan ? "Not in your plan" : "This page is disabled"}</p>
            <p className="mt-1 text-sm text-slate-500">
              {termsPending
                ? "Please read and accept the Terms of Service in Settings → Legal. Everything unlocks right after."
                : canChangePlan ? "Your plan does not include this page. You can move to a bigger plan in Settings → Plan." : "Your admin has turned off access to this page for your account. Contact them if you need it."}
            </p>
            <Link
              href={termsPending ? "/settings#legal" : canChangePlan ? "/settings#plan" : homeHref}
              className="mt-4 inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              {termsPending ? "Go to Settings → Legal" : canChangePlan ? "See the plans" : "Go back"}
            </Link>
          </div>
        </div>
      )}

      {isOpen && (
        <div className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm md:hidden" onClick={() => setIsOpen(false)} />
      )}

      <aside
        className={`fixed left-0 bottom-0 z-50 w-64 bg-white/95 backdrop-blur-xl border-r border-slate-200 flex flex-col
          transform transition-transform duration-300 ease-[cubic-bezier(.22,1,.36,1)]
          top-0 ${isOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"}
          md:translate-x-0 md:top-16 md:h-[calc(100vh-4rem)] md:shadow-none`}
      >
        {/* Header (mobile only shows close) */}
        <div className="flex items-center justify-between px-4 pt-4 pb-3">
          <Link href={homeHref} className="flex items-center gap-2 min-w-0">
            {brand.isWhiteLabel && brand.faviconUrl ? (
              <img src={brand.faviconUrl} alt="" className="h-8 w-8 rounded-lg object-contain bg-white border border-slate-200 p-0.5" />
            ) : (
              <span className="h-8 w-8 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/30">
                <Sparkles className="w-4 h-4" />
              </span>
            )}
            <span className="text-[15px] font-bold text-slate-900 tracking-tight truncate">{sidebarAppName}</span>
          </Link>
          <button
            onClick={() => setIsOpen(false)}
            className="md:hidden p-1 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            aria-label="Close Menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick filter */}
        <div className="px-4 pb-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter menu…"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs text-slate-700 placeholder:text-slate-400"
            />
          </div>
        </div>

        <nav
          ref={navRef}
          onScroll={handleScroll}
          className="flex-1 px-3 pb-4 space-y-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {termsPending && (
            <Link href="/settings#legal" className="mb-2 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[12px] font-semibold text-amber-800 hover:bg-amber-100">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>Accept the Terms in Settings → Legal to unlock everything.</span>
            </Link>
          )}
          {!q && (
            <div className="space-y-1 mb-1">
              {visibleTopLinks.map((item, i) => (
                <div key={i}>{renderLink(item)}</div>
              ))}
            </div>
          )}

          {!q && mixed && <p className="px-3 pt-3 pb-1 text-xs font-semibold text-slate-500">Workspace</p>}

          {filteredCategories.map((cat, at) => {
            const isCatOpen = q ? true : openCategories[cat.title];
            const isCatActive = cat.items.some((item) => pathname === item.href);
            const isCatDisabled = hiddenLinks.includes(`category:${cat.title}`);

            return (
              <div key={cat.title}>
                {!q && !mixed && heads[at] && <p className="px-3 pt-4 pb-1 text-xs font-semibold text-slate-500">{heads[at]}</p>}
                <button
                  onClick={() => toggleCategory(cat.title)}
                  aria-expanded={isCatOpen}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl group focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                    isCatActive ? "bg-emerald-50/70" : "hover:bg-slate-50"
                  } ${isCatDisabled ? "opacity-60" : ""}`}
                >
                  <span className="flex items-center gap-3">
                    <span
                      className={`h-7 w-7 rounded-lg flex items-center justify-center transition-colors ${
                        isCatActive ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500 group-hover:bg-white group-hover:text-slate-700"
                      }`}
                    >
                      <cat.icon className="w-4 h-4" />
                    </span>
                    <span className={`text-[13px] font-semibold ${isCatActive ? "text-slate-900" : "text-slate-700"}`}>
                      {cat.title}
                    </span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform duration-300 text-slate-400 ${isCatOpen ? "rotate-180" : ""}`}
                  />
                </button>

                <div
                  className={`grid transition-all duration-300 ease-in-out ${
                    isCatOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="space-y-0.5 pl-3 ml-5 my-1 border-l border-slate-200">
                      {cat.items.map((item, i) => (
                        <div key={i}>{renderLink(item, cat.title)}</div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {q && filteredCategories.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-slate-400">No menu items match “{filter}”.</p>
          )}

          {!q && visibleBottomLinks.length > 0 && (
            <>
              <p className="px-3 pt-4 pb-1 text-xs font-semibold text-slate-500">Account</p>
              <div className="space-y-0.5">
                {visibleBottomLinks.map((item, i) => (
                  <div key={i}>{renderLink(item)}</div>
                ))}
              </div>
            </>
          )}
        </nav>

        {isTRLAdmin && (
          <div className="px-3 pb-2">
            <Link
              href="/admin/billing"
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border ${
                pathname?.startsWith("/admin/")
                  ? "bg-amber-50 text-amber-700 font-semibold border-amber-200"
                  : "bg-white text-amber-600 hover:bg-amber-50 border-slate-100"
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span className="text-[13px] font-semibold">Admin Panel</span>
            </Link>
          </div>
        )}

        {/* A reseller gets its own Admin Panel here: only its own customers */}
        {!isTRLAdmin && isReseller && (
          <div className="px-3 pb-2">
            <Link
              href="/reseller"
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border ${
                pathname === "/reseller"
                  ? "bg-emerald-50 text-emerald-700 font-semibold border-emerald-200"
                  : "bg-white text-emerald-600 hover:bg-emerald-50 border-slate-100"
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span className="text-[13px] font-semibold">Admin Panel</span>
            </Link>
          </div>
        )}

        {/* User card */}
        <div className="p-3 border-t border-slate-200">
          <Link href="/settings" className="flex items-center gap-3 rounded-xl p-2 hover:bg-slate-50">
            <span className="relative h-9 w-9 shrink-0 rounded-full bg-gradient-to-br from-emerald-400 to-sky-500 text-white text-xs font-bold flex items-center justify-center">
              {initials}
              <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white" />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-slate-900 truncate">{userName}</span>
              <span className="block text-[11px] text-slate-500 truncate">{userEmail}</span>
            </span>
          </Link>
        </div>
      </aside>
    </>
  );
}
