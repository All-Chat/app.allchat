"use client";

import { createContext, useContext } from "react";
import { DEFAULT_BRAND, type Brand } from "@/lib/brand";

const BrandContext = createContext<Brand>(DEFAULT_BRAND);

/** The brand chosen by the server for this request (see lib/whitelabel.ts). */
export function BrandProvider({ brand, children }: { brand: Brand; children: React.ReactNode }) {
  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

/** Current brand: name, logo, color, support email… Use instead of hard-coding "AllChat". */
export function useBrand(): Brand {
  return useContext(BrandContext);
}
