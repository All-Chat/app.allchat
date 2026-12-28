/* eslint-disable @next/next/no-img-element */
import type { Brand } from "@/lib/brand";

/** The logo, and in the dark look the one made for it (public/logo-dark.svg). Without that file it stands on a white plate. */
export default function BrandLogo({ brand, className }: { brand: Brand; className: string }) {
  return (
    <>
      <img src={brand.logoUrl} alt={brand.appTitle} className={`ac-logo ${brand.logoDarkUrl ? "ac-logo-light" : ""} ${className}`} />
      {brand.logoDarkUrl && <img src={brand.logoDarkUrl} alt={brand.appTitle} className={`ac-logo-dark ${className}`} />}
    </>
  );
}
