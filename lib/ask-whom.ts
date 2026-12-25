/** Who adds balance and renews the plan when an account can't pay itself. Client-safe. */
type Account = { resellerId?: string | null; isReseller?: boolean } | null | undefined;
/** Customers of a reseller pay the reseller, and the reseller pays AllChat. */
export const underReseller = (u: Account) => !!(u?.resellerId || u?.isReseller);
export const askWhom = (u: Account) => (u?.resellerId ? "your provider" : u?.isReseller ? "AllChat" : "your admin");
