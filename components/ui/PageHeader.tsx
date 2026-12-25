"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { pageMeta } from "@/components/navConfig";

type IconType = React.ComponentType<{ className?: string; size?: number }>;

/**
 * Shared, consistent page header used across the dashboard.
 * Icon tile · section label · title · description, with actions on the right
 * and an optional row of extra content (stats, notices) underneath.
 */
export default function PageHeader({
  icon: Icon,
  title,
  description,
  eyebrow,
  actions,
  back,
  children,
  className = "",
}: {
  icon?: IconType;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Small label above the title. Defaults to the page's sidebar section. */
  eyebrow?: string | false;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
  children?: React.ReactNode;
  className?: string;
}) {
  const pathname = usePathname();
  const section = eyebrow === false ? null : eyebrow ?? pageMeta(pathname || "")?.category ?? null;

  return (
    <header
      className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,.04),0_8px_24px_-12px_rgba(15,23,42,.10)] ac-animate-fade-up ${className}`}
    >
      {/* Subtle brand wash */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(600px_160px_at_100%_0%,rgba(16,185,129,0.08),transparent_70%)]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-emerald-500 via-teal-400 to-sky-400" />

      <div className="@container relative px-5 py-5 sm:px-7 sm:py-6">
        {back && (
          <Link
            href={back.href}
            className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-600"
          >
            <ArrowLeft size={14} /> {back.label}
          </Link>
        )}

        <div className="flex flex-col gap-4 @2xl:flex-row @2xl:flex-wrap @2xl:items-center @2xl:justify-between">
          <div className="flex min-w-0 items-center gap-4 @2xl:flex-1 @2xl:basis-72">
            {Icon && (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/25">
                <Icon size={22} />
              </div>
            )}
            <div className="min-w-0">
              {section && (
                <p className="mb-0.5 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-600">{section}</p>
              )}
              <h1 className="break-words">{title}</h1>
              {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
            </div>
          </div>

          {actions && (
            <div className="flex flex-wrap items-center gap-2 [&>*]:flex-1 [&>*]:justify-center @md:[&>*]:flex-none @2xl:shrink-0 @2xl:justify-end">
              {actions}
            </div>
          )}
        </div>

        {children && <div className="mt-5 border-t border-slate-100 pt-5">{children}</div>}
      </div>
    </header>
  );
}

/** Standard button styles so header actions match everywhere. */
export const headerBtn = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-emerald-200 hover:bg-emerald-50/50 hover:text-emerald-700 disabled:opacity-50",
};
