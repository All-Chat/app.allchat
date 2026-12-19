/**
 * The AllChat platform admin account(s): they see the Admin Panel link and may
 * sign in on any white label domain. Change the name here if the admin account changes.
 */
export const PLATFORM_ADMIN_NAMES = ["AllChat"];

export function isPlatformAdmin(name: unknown): boolean {
  return typeof name === "string" && PLATFORM_ADMIN_NAMES.includes(name);
}
