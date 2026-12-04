"use client";

import { useEffect, useState } from "react";
import { allNavLinks, extraTitles } from "./navConfig";

/**
 * Links the admin disabled for this user (User.hiddenSidebarLinks):
 * plain hrefs ("/tags") or whole sections ("category:Sheets").
 */
export function useHiddenLinks(refreshKey?: string) {
  const [hiddenLinks, setHiddenLinks] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/settings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!alive) return;
        setHiddenLinks(Array.isArray(data?.settings?.hiddenSidebarLinks) ? data.settings.hiddenSidebarLinks : []);
        setLoaded(true);
      })
      .catch(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  return { hiddenLinks, loaded };
}

/** Pages outside the sidebar that belong to a sidebar link (create/edit/detail screens). */
const OWNER_LINK: Record<string, string> = {
  "/ecommerce/products": "/ecommerce/products/list",
  "/ecommerce/categories": "/ecommerce/categories/list",
  "/ecommerce/catalogues": "/ecommerce/catalogues/list",
  "/ecommerce/orders/settings": "/ecommerce/orders",
  "/campaigns/edit": "/campaigns/list",
  "/dashboard/sheet-sync-manage": "/dashboard/sheet-sync-list",
  "/dashboard/sheet-sync-reports": "/dashboard/sheet-sync-campaign/list",
};

/** Is this single sidebar link disabled? */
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
