/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Which sidebar links a user may see. Three sources are combined:
 *  - what the admin set on this user (hiddenSidebarLinks = disabled, removedSidebarLinks = hidden);
 *  - what the user's tenant set on it (tenantHiddenSidebarLinks / tenantRemovedSidebarLinks);
 *  - for a sub-user, everything the admin turned off for its tenant (a tenant can't give
 *    its sub-users pages it doesn't have itself).
 * A link that is hidden anywhere is hidden; otherwise disabled anywhere means disabled.
 */
/** Dropdowns that were divided. A lock saved for the old one still closes everything that was in it. */
const DIVIDED: Record<string, string[]> = {
  "category:Messaging": ["category:Chats", "category:Templates", "/dashboard/flows", "/dashboard/flows/responses"],
  "category:Social Media": ["category:Social Media", "category:Social Tools"],
  "category:Contacts": ["category:Customers", "/forms", "/forms/responses"],
};
export const currentLocks = (v: any): string[] => [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === "string" && x).flatMap((x: string) => DIVIDED[x] || [x]))];
const list = currentLocks;

export function effectiveSidebar(user: any, parent?: any | null) {
  const removed = new Set<string>([
    ...list(user?.removedSidebarLinks),
    ...list(user?.tenantRemovedSidebarLinks),
    ...list(parent?.removedSidebarLinks),
  ]);
  const disabled = new Set<string>(
    [...list(user?.hiddenSidebarLinks), ...list(user?.tenantHiddenSidebarLinks), ...list(parent?.hiddenSidebarLinks)].filter(
      (l) => !removed.has(l)
    )
  );
  return { hiddenSidebarLinks: [...disabled], removedSidebarLinks: [...removed] };
}

/** Clean a {disabled, removed} pair from a request: strings only, no duplicates, hidden wins. */
export function cleanSidebarLists(disabled: any, removed: any) {
  const r = Array.from(new Set(list(removed))).slice(0, 300);
  const d = Array.from(new Set(list(disabled))).filter((l) => !r.includes(l)).slice(0, 300);
  return { disabled: d, removed: r };
}
