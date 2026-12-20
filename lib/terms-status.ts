/* eslint-disable @typescript-eslint/no-explicit-any */
import { RESELLER_TERMS_VERSION, TERMS_VERSION } from "@/lib/legal";
import { isPlatformAdmin } from "@/lib/platform-admin";

/** Which documents this account still has to accept (the AllChat owner account never has to). */
export function termsNeeded(user: any): { terms: boolean; reseller: boolean } {
  if (!user || isPlatformAdmin(user.name)) return { terms: false, reseller: false };
  return {
    terms: user.termsAccepted?.version !== TERMS_VERSION,
    reseller: !!user.isReseller && user.resellerTermsAccepted?.version !== RESELLER_TERMS_VERSION,
  };
}
