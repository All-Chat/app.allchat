"use client";

/** Which country are these numbers from? The same list everywhere numbers are typed or uploaded (lib/phone.ts). */
import { useEffect, useRef, useState } from "react";
import { ALL_COUNTRIES, type CountryChoice } from "@/lib/phone";

export type PricedCountry = CountryChoice & { priceMarketing?: number; priceUtility?: number; priceAuthentication?: number };

/** The countries this account may message, with its prices. Starts with the country of its own WhatsApp number. */
export function useCountries(onStart?: (code: string) => void) {
  const [countries, setCountries] = useState<PricedCountry[]>(ALL_COUNTRIES);
  const [code, setState] = useState("91");
  const chosen = useRef(false);
  const start = useRef(onStart);
  useEffect(() => {
    let gone = false;
    fetch("/api/user/pricing", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (gone || !d.success || !d.enabledCountries?.length) return;
        const list: PricedCountry[] = d.enabledCountries;
        setCountries(list);
        const has = (c: string) => list.some((x) => x.code === c);
        const first = has(d.own) ? d.own : has("91") ? "91" : list[0].code;
        if (chosen.current) return;
        setState(first);
        start.current?.(first);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, []);
  const setCode = (c: string) => {
    chosen.current = true;
    setState(c);
  };
  return { countries, code, setCode };
}

export default function CountrySelect({ value, onChange, countries = ALL_COUNTRIES, className = "", disabled }: { value: string; onChange: (code: string) => void; countries?: CountryChoice[]; className?: string; disabled?: boolean }) {
  return (
    <select aria-label="Country of the numbers" title="Click, then type the first letters of the country" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={className}>
      {!countries.some((c) => c.code === value) && <option value={value}>+{value}</option>}
      {countries.map((c) => <option key={c.code} value={c.code}>{c.name} (+{c.code})</option>)}
    </select>
  );
}
