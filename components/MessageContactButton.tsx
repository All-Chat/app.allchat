"use client";

import Link from "next/link";
import { MessageCircle } from "lucide-react";

/** Full number with country code; a 10-digit number is treated as Indian, like the campaign sender does. */
export function chatPhone(raw: unknown): string {
  let d = String(raw ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (d.length === 10) d = `91${d}`;
  return d.length >= 8 && d.length <= 15 ? d : "";
}

/** "Message" button used next to contacts in every report: opens the person in Live Chat. */
export default function MessageContactButton({
  phone,
  numberId,
  iconOnly = false,
  className = "",
}: {
  phone: unknown;
  /** The WhatsApp number (phone number ID) to chat from. Default: the number they last talked to. */
  numberId?: string | null;
  iconOnly?: boolean;
  className?: string;
}) {
  const to = chatPhone(phone);
  if (!to) return null;
  return (
    <Link
      href={`/chat?phone=${to}${numberId ? `&number=${encodeURIComponent(numberId)}` : ""}`}
      target="_blank"
      onClick={(e) => e.stopPropagation()}
      title={`Message +${to} in Live Chat`}
      aria-label={`Message +${to} in Live Chat`}
      className={`inline-flex w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-100 ${className}`}
    >
      <MessageCircle size={13} />
      {!iconOnly && "Message"}
    </Link>
  );
}
