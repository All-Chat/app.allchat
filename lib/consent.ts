/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { clientIp } from "@/lib/login-throttle";
import { CONSENT_TEXTS, consentToken, type ConsentKind } from "@/lib/consent-text";

/** True when the request carries the ticked-boxes token for this kind. */
export function consentGiven(value: unknown, kind: ConsentKind): boolean {
  const v = String(value ?? "").trim().replace(/^"+|"+$/g, ""); // tolerate JSON-encoded form values
  return v === consentToken(kind);
}

/** 400 reply when the legal boxes weren't ticked. */
export function consentMissing(kind: ConsentKind) {
  const message = kind === "bulk"
    ? "Please tick all the legal confirmations (consent, law and responsibility) before sending."
    : "Please tick all the legal confirmations before submitting this template.";
  return NextResponse.json({ success: false, message, error: message }, { status: 400 });
}

/** Proof of the confirmation (who saw what, when, from where), saved with the record. */
export function consentRecord(req: Request, kind: ConsentKind = "bulk") {
  return {
    confirmedAt: new Date(),
    ip: clientIp(req.headers),
    userAgent: String(req.headers.get("user-agent") || "").slice(0, 300),
    text: CONSENT_TEXTS[kind].join("\n"),
    version: consentToken(kind),
  };
}
