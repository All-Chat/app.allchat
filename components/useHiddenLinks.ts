"use client";

import { useEffect, useState } from "react";
import type { MenuOrder } from "@/lib/menu-order";
import { allNavLinks, extraTitles } from "./navConfig";

/** The last known order of the menu, so it does not jump on every page */
const ORDER_KEY = "ac:menu-order";
const lastOrder = (): MenuOrder | null => {
  try { return JSON.parse(localStorage.getItem(ORDER_KEY) || "null"); } catch { return null; }
};

/**
 * Links the admin turned off for this user, as plain hrefs ("/tags") or whole sections ("category:Sheets").
 * - hiddenLinks  (User.hiddenSidebarLinks):  Disabled: shown greyed out with a lock, not openable.
 * - removedLinks (User.removedSidebarLinks): Hidden: not shown in the sidebar at all.
 * Both lock the page when it is opened directly; `blockedLinks` is the two lists together.
 */
export function useHiddenLinks(refreshKey?: string) {
  const [hiddenLinks, setHiddenLinks] = useState<string[]>([]);
  const [removedLinks, setRemovedLinks] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [isReseller, setIsReseller] = useState(false);
  const [termsPending, setTermsPending] = useState(false);
  /** A sub-user the main account allowed to have users of its own */
  const [canAddUsers, setCanAddUsers] = useState(false);
  /** The account has one of the yearly plans and can change it itself */
  const [canChangePlan, setCanChangePlan] = useState(false);
  const [menuOrder, setMenuOrder] = useState<MenuOrder | null>(() => (typeof window === "undefined" ? null : lastOrder()));

  // The admin saved another order on this very page
  useEffect(() => {
    const changed = (e: Event) => { const o = (e as CustomEvent<MenuOrder | null>).detail; setMenuOrder(o); try { localStorage.setItem(ORDER_KEY, JSON.stringify(o)); } catch { /* private window */ } };
    window.addEventListener("ac:menu-order", changed);
    return () => window.removeEventListener("ac:menu-order", changed);
  }, []);

  useEffect(() => {
    let alive = true;
    fetch("/api/settings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!alive) return;
        setHiddenLinks(Array.isArray(data?.settings?.hiddenSidebarLinks) ? data.settings.hiddenSidebarLinks : []);
        setRemovedLinks(Array.isArray(data?.settings?.removedSidebarLinks) ? data.settings.removedSidebarLinks : []);
        setIsReseller(data?.settings?.isReseller === true);
        setTermsPending(data?.settings?.termsPending === true);
        setCanAddUsers(data?.settings?.canAddUsers === true);
        setCanChangePlan(data?.settings?.canChangePlan === true);
        if (data?.settings) {
          setMenuOrder(data.settings.menuOrder || null);
          try { localStorage.setItem(ORDER_KEY, JSON.stringify(data.settings.menuOrder || null)); } catch { /* private window */ }
        }
        setLoaded(true);
      })
      .catch(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  return { hiddenLinks, removedLinks, blockedLinks: [...hiddenLinks, ...removedLinks], loaded, isReseller, termsPending, canAddUsers, canChangePlan, menuOrder };
}

/** Pages outside the sidebar that belong to a sidebar link (create/edit/detail screens). */
const OWNER_LINK: Record<string, string> = {
  "/ecommerce/products": "/ecommerce/products/list",
  "/ecommerce/categories": "/ecommerce/categories/list",
  "/ecommerce/catalogues": "/ecommerce/catalogues/list",
  "/ecommerce/orders/settings": "/ecommerce/orders",
  "/ecommerce/shipping": "/ecommerce/orders",
  "/campaigns/edit": "/campaigns/list",
  "/dashboard/sheet-sync-manage": "/dashboard/sheet-sync-list",
};

/** Is this link (or its whole section) in the given list? Works for both the disabled and the hidden list. */
export function isLinkDisabled(hiddenLinks: string[], href: string, category?: string) {
  if (category && hiddenLinks.includes(`category:${category}`)) return true;
  return hiddenLinks.includes(href);
}

/**
 * Is the page at `pathname` disabled? Matches the exact sidebar link, else the
 * closest parent link (so /ecommerce/orders/123 follows /ecommerce/orders),
 * else the section of a page that is not in the sidebar.
 */
export function isPathDisabled(hiddenLinks: string[], pathname: string) {
  if (!hiddenLinks.length || !pathname || pathname.startsWith("/admin")) return false;

  const exact = allNavLinks.find((l) => l.href === pathname);
  if (exact) return isLinkDisabled(hiddenLinks, exact.href, exact.category);

  const owner = OWNER_LINK[pathname];
  if (owner) {
    const link = allNavLinks.find((l) => l.href === owner);
    if (link && isLinkDisabled(hiddenLinks, link.href, link.category)) return true;
  }

  const extra = extraTitles[pathname];
  if (extra?.category && hiddenLinks.includes(`category:${extra.category}`)) return true;

  // Closest parent link; "/dashboard" (Overview) is skipped so it does not lock every /dashboard/* page.
  const parent = allNavLinks
    .filter((l) => l.href !== "/dashboard" && pathname.startsWith(l.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0];
  if (parent) return isLinkDisabled(hiddenLinks, parent.href, parent.category);

  return false;
}
