/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import LegalConfirm from "@/components/legal/LegalConfirm";
import { consentToken } from "@/lib/consent-text";
import { useState, useMemo, useEffect, useRef } from "react";
import Sidebar from "@/components/Sidebar";
import { renderWhatsApp } from "@/components/WhatsAppText";
import PageHeader from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";
import {
  Bell, KeyRound, Megaphone, Type, Image, Video, FileText, MousePointerClick, ExternalLink, Phone,
  Trash2, Send, Loader2, Upload, X, Globe, AlertTriangle, CheckCircle2,
  Gauge, Infinity as InfinityIcon, Bold, Italic, Strikethrough, Code2, Braces, LayoutTemplate, List, ListOrdered, Quote } from "lucide-react";
import LanguageSelect from "@/components/LanguageSelect";
import { languageName, wrongLanguage } from "@/lib/template-languages";
import { toast } from "react-toastify";
import { useSession } from "next-auth/react";
import { GoogleDriveButton } from "@/components/GoogleDrivePicker";
import Link from "next/link";
import { CodePart, FlowPart, NEW_CODE, NO_PAYMENT, OrderStatePart, PaymentPart, TypePicker, type FlowRow } from "@/components/templates/TemplateParts";
import { addToButtons, BUTTON_KINDS, buttonKind, buttonText, canEditButton, cleanButtons, cleanPayment, codeComponents, CODE_WAYS, FILLED_KINDS, MOST_BUTTONS, type TemplateType } from "@/lib/template-kinds";

type HeaderType = "none" | "text" | "image" | "video" | "document";
type ButtonType = "QUICK_REPLY" | "URL" | "PHONE_NUMBER" | "VOICE_CALL" | "COPY_CODE" | "REQUEST_CONTACT_INFO" | "FLOW" | "ORDER_DETAILS";
/** Meta allows only this text on a payment button */
const PAY_TEXT = "Review and Pay";
const HINTS: Partial<Record<ButtonType, string>> = {
  VOICE_CALL: "The customer calls you inside WhatsApp. Calls must be switched on for your number under WhatsApp Calls.",
  FLOW: "Choose the flow above, under Flow.",
  COPY_CODE: "Everyone gets this code. WhatsApp writes \"Copy offer code\" on the button.",
  ORDER_DETAILS: "WhatsApp writes \"Review and Pay\" on the button.",
  REQUEST_CONTACT_INFO: "The customer shares their phone number with one tap. You see it in Live Chat.",
};
type SampleSource = "upload" | "url";
type TemplateButton = { id: string; type: ButtonType; text: string; url?: string; phone?: string; code?: string; trackClicks?: boolean };

/** The texts of a template in one language. Photo, links and kinds of buttons are the same in all of them. */
type Version = { headerText: string; bodyText: string; footerText: string; examples: Record<number, string>; labels: Record<string, string> };
const EMPTY: Version = { headerText: "", bodyText: "", footerText: "", examples: {}, labels: {} };

const uid = () => Math.random().toString(36).substr(2, 9);

export default function TemplatesPage() {
  const { data: session, status } = useSession();
  const [name, setName] = useState("");
  const [legalOk, setLegalOk] = useState(false);
  const [category, setCategory] = useState("MARKETING");
  /** The language on the screen. The others wait in `versions` until they are opened. */
  const [language, setLanguage] = useState("en");
  const [langs, setLangs] = useState<string[]>(["en"]);
  const [versions, setVersions] = useState<Record<string, Version>>({});
  const [submitting, setSubmitting] = useState(false);

  // ✅ NEW: Live Name Check States
  const [existing, setExisting] = useState<{ name: string; language: string }[]>([]);

  const [headerType, setHeaderType] = useState<HeaderType>("none");
  const [headerText, setHeaderText] = useState("");
  const [sampleSource, setSampleSource] = useState<SampleSource>("upload");
  const [sampleFile, setSampleFile] = useState<File | null>(null);
  const [sampleUrl, setSampleUrl] = useState("");

  const [bodyText, setBodyText] = useState("");
  const [footerText, setFooterText] = useState("");
  const [buttons, setButtons] = useState<TemplateButton[]>([]);

  // The other kinds of templates (components/templates/TemplateParts.tsx)
  const [type, setType] = useState<TemplateType>("DEFAULT");
  const [flows, setFlows] = useState<FlowRow[] | null>(null);
  const [flowId, setFlowId] = useState("");
  const [payment, setPayment] = useState(NO_PAYMENT);
  const [orderState, setOrderState] = useState("shipped");
  const [code, setCode] = useState(NEW_CODE);
  const codeParts = () => codeComponents([
    { type: "BODY", add_security_recommendation: code.secure },
    { type: "FOOTER", code_expiration_minutes: footerText },
    { type: "BUTTONS", buttons: [{ otp_type: code.way, text: code.text, autofill_text: code.fill, supported_apps: code.apps, zero_tap_terms_accepted: code.terms }] },
  ]);
  const chooseType = (next: TemplateType) => {
    setType(next);
    setButtons(next === "FLOW" ? [{ id: uid(), type: "FLOW", text: "Open" }] : next === "ORDER_DETAILS" ? [{ id: uid(), type: "ORDER_DETAILS", text: PAY_TEXT }] : next === "DEFAULT" ? buttons.filter((b) => !FILLED_KINDS.includes(b.type)) : []);
    const noHeader = next === "CALL" || next === "ORDER_STATUS";
    if (noHeader || (next === "ORDER_DETAILS" && ["video", "document"].includes(headerType))) { setHeaderType("none"); setHeaderText(""); setSampleFile(null); setSampleUrl(""); }
    if (next === "CALL") { setFooterText(""); setVersions((all) => Object.fromEntries(Object.entries(all).map(([l, v]) => [l, { ...v, footerText: "" }]))); }
    if (next === "FLOW") loadFlows();
  };
  const loadFlows = () => {
    if (!flows) fetch("/api/flows").then((x) => x.json()).then((d) => { setFlows(d.flows || []); if (!d.success) toast.error(d.message || "Could not load your flows."); }).catch(() => { setFlows([]); toast.error("Could not load your flows."); });
  };

  const hasFlow = buttons.some((b) => b.type === "FLOW");

  const [mediaPermissionWarning, setMediaPermissionWarning] = useState(false);
  const [mediaPreviewError, setMediaPreviewError] = useState(false);

  // EDIT MODE (/dashboard/templates?edit=<Meta template id>): the template as it is on Meta now.
  const [editTarget, setEditTarget] = useState<any>(null);
  const [loadingEdit, setLoadingEdit] = useState(false);
  const isEditing = !!editTarget;
  // Meta can't rename a template or change its language (or the category once approved),
  // so those changes are saved as a new template and the old one is deleted.
  const willReplace =
    isEditing &&
    (name !== editTarget.name ||
      language !== editTarget.language ||
      (String(editTarget.status).toUpperCase() === "APPROVED" && category !== String(editTarget.category).toUpperCase()));
  const originalMediaHeader = (() => {
    const h = editTarget?.components?.find((c: any) => c.type === "HEADER");
    return h && ["IMAGE", "VIDEO", "DOCUMENT"].includes(h.format) ? String(h.format).toLowerCase() : null;
  })();

  const [templateLimit, setTemplateLimit] = useState<any>(null);
  const isLimitActive = templateLimit && templateLimit.limit.period !== "unlimited" && templateLimit.limit.max !== -1;
  const usagePercent = isLimitActive ? Math.min(100, Math.round(((templateLimit?.usage?.count || 0) / templateLimit.limit.max) * 100)) : 0;
  // An in-place edit doesn't use up a template, so the limit only blocks new templates.
  const isAtLimit = isLimitActive && !templateLimit.allowed && (!isEditing || willReplace);

  // The same name can be used once in every language
  const ownName = isEditing && name === editTarget.name && language === editTarget.language;
  const usedIn = name ? existing.filter((t) => t.name === name).map((t) => t.language) : [];
  const takenIn = ownName ? [] : langs.filter((l) => usedIn.includes(l));
  const nameStatus = !name || ownName ? "idle" : takenIn.length ? "taken" : "available";

  const isAuthTemplate = category === "AUTHENTICATION";

  // ✅ NEW: Ref for Body Textarea to handle formatting
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const bodyVariables = useMemo(() => {
    if (isAuthTemplate) return [1]; // Auth templates always have {{1}} for the code
    const matches = bodyText.match(/\{\{(\d+)\}\}/g);
    if (!matches) return [];
    const uniqueNums = [...new Set(matches.map((m) => parseInt(m.replace(/\D/g, ""))))];
    return uniqueNums.sort((a, b) => a - b);
  }, [bodyText, isAuthTemplate]);

  const [bodyExamples, setBodyExamples] = useState<Record<number, string>>({});

  // Reset media error when URL or source changes
  useEffect(() => {
    setMediaPreviewError(false);
  }, [sampleUrl, sampleFile, headerType, sampleSource]);

  useEffect(() => {
    if (status === "unauthenticated") {
      window.location.href = "/";
    }
    if (status === "authenticated") {
      fetch("/api/user/limits?resource=templates")
        .then((res) => res.json())
        .then((data) => {
          if (data.success) {
            setTemplateLimit({
              limit: { max: data.limit, period: data.period },
              usage: { count: data.currentUsage || 0, resetAt: null },
              remaining: data.remaining,
              allowed: data.allowed,
            });
          }
        })
        .catch(console.error);

      fetch("/api/campaigns/templates?all=1")
        .then((res) => res.json())
        .then((data) => {
          if (data.success && data.templates) {
            setExisting(data.templates.map((t: any) => ({ name: t.name, language: t.language })));
          }
        })
        .catch(console.error);
    }
  }, [status]);

  // Fill every field from the template as it is on Meta.
  const loadTemplateForEdit = async (editId: string) => {
    setLoadingEdit(true);
    try {
      const res = await fetch("/api/templates/list", { cache: "no-store" });
      const data = await res.json();
      const tpl = data.success ? data.templates.find((t: any) => String(t.id) === editId) : null;
      if (!tpl) {
        toast.error("Template not found in your WhatsApp account.");
        return;
      }
      const comps: any[] = tpl.components || [];
      const header = comps.find((c) => c.type === "HEADER");
      const body = comps.find((c) => c.type === "BODY");
      const footer = comps.find((c) => c.type === "FOOTER");
      const btns: any[] = comps.find((c) => c.type === "BUTTONS")?.buttons || [];
      const cat = String(tpl.category || "MARKETING").toUpperCase();

      setEditTarget(tpl);
      setName(tpl.name);
      setCategory(cat);
      setLanguage(tpl.language || "en");
      setLangs([tpl.language || "en"]);
      setVersions({});

      if (header?.format === "TEXT") {
        setHeaderType("text");
        setHeaderText(header.text || "");
      } else if (header && ["IMAGE", "VIDEO", "DOCUMENT"].includes(header.format)) {
        setHeaderType(String(header.format).toLowerCase() as HeaderType);
      } else {
        setHeaderType("none");
      }
      setSampleFile(null);
      setSampleUrl("");
      setSampleSource("upload");

      setBodyText(cat === "AUTHENTICATION" ? "" : body?.text || "");
      const examples: string[] = body?.example?.body_text?.[0] || [];
      setBodyExamples(Object.fromEntries(examples.map((v, i) => [i + 1, String(v)])));

      if (cat === "AUTHENTICATION") {
        const b = btns[0] || {}, way = /otp_type=(\w+)/i.exec(b.url || "")?.[1]?.toUpperCase() || String(b.otp_type || "").toUpperCase();
        setCode({ ...NEW_CODE, secure: body?.add_security_recommendation !== false, way: CODE_WAYS.some((w) => w.id === way) ? way : "COPY_CODE", text: b.text || "", fill: b.autofill_text || "", apps: b.supported_apps?.length ? b.supported_apps : NEW_CODE.apps });
      }
      setFooterText(
        cat === "AUTHENTICATION"
          ? footer?.code_expiration_minutes ? String(footer.code_expiration_minutes) : ""
          : footer?.text || ""
      );
      setButtons(
        cat === "AUTHENTICATION"
          ? []
          : btns
              .filter((b) => canEditButton(b.type))
              .map((b) => ({ id: uid(), type: String(b.type).toUpperCase() as ButtonType, text: b.text || "", url: b.url, phone: b.phone_number, code: [b.example].flat()[0], trackClicks: b.trackClicks === true }))
      );
    } catch {
      toast.error("Could not load the template.");
    } finally {
      setLoadingEdit(false);
    }
  };

  useEffect(() => {
    if (status !== "authenticated") return;
    const editId = new URLSearchParams(window.location.search).get("edit");
    if (editId) loadTemplateForEdit(editId);
  }, [status]);

  const handleNameChange = (val: string) => setName(val.toLowerCase().replace(/[^a-z0-9_]/g, "_"));

  /* ---------- one template in several languages ---------- */
  const onScreen = (): Version => ({ headerText, bodyText, footerText, examples: bodyExamples, labels: Object.fromEntries(buttons.map((b) => [b.id, b.text])) });
  const versionOf = (code: string) => (code === language ? onScreen() : versions[code] || EMPTY);
  const show = (code: string, v: Version) => {
    setLanguage(code);
    setHeaderText(v.headerText);
    setBodyText(v.bodyText);
    // The minutes of a login code are the same in every language
    if (!isAuthTemplate) setFooterText(v.footerText);
    setBodyExamples(v.examples);
    setButtons((list) => list.map((b) => ({ ...b, text: b.type === "ORDER_DETAILS" ? PAY_TEXT : v.labels[b.id] || "" })));
  };
  const openLanguage = (code: string) => {
    if (code === language) return;
    const next = versionOf(code);
    setVersions((all) => ({ ...all, [language]: onScreen() }));
    show(code, next);
  };
  const addLanguage = (code: string) => {
    if (!code || langs.includes(code)) return;
    setLangs([...langs, code]);
    openLanguage(code);
  };
  const removeLanguage = (code: string) => {
    const v = versionOf(code);
    if ((v.bodyText || v.headerText) && !window.confirm(`Take out ${languageName(code)}? The text you wrote for it is lost.`)) return;
    const left = langs.filter((l) => l !== code);
    if (code === language) show(left[0], versions[left[0]] || EMPTY);
    setLangs(left);
  };
  /** The language of the open text was chosen wrong: the text stays, only its language changes. */
  const changeLanguage = (code: string) => {
    if (!code || (code !== language && langs.includes(code))) return;
    setLangs(langs.map((l) => (l === language ? code : l)));
    setLanguage(code);
  };
  /** The first other language with a text, to translate from */
  const source = langs.find((l) => l !== language && versions[l]?.bodyText);
  const wrong = isAuthTemplate ? null : wrongLanguage([headerType === "text" ? headerText : "", bodyText, footerText, ...buttons.filter((b) => !buttonKind(b.type)?.text).map((b) => b.text)].join(" "), language);

  const handleSampleFromDrive = (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      toast.error("File size must be under 5MB");
      return;
    }
    const ok = headerType === "image" ? /^image\/(jpeg|png)$/.test(file.type) : headerType === "video" ? file.type === "video/mp4" : file.type === "application/pdf";
    if (!ok) {
      toast.error(headerType === "image" ? "Choose a JPG or PNG image" : headerType === "video" ? "Choose an MP4 video" : "Choose a PDF file");
      return;
    }
    setSampleFile(file);
  };

  const handleSampleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        toast.error("File size must be under 5MB");
        e.target.value = "";
        return;
      }
      setSampleFile(file);
    }
  };

  const handleCategoryChange = (cat: string) => {
    setCategory(cat);
    // The minutes of a login code are not a footer text, and the other way round
    if ((cat === "AUTHENTICATION") !== isAuthTemplate) setFooterText("");
    if (type !== "DEFAULT") chooseType("DEFAULT");
    if (cat === "AUTHENTICATION") {
      setHeaderType("none");
      setHeaderText("");
      setSampleFile(null);
      setSampleUrl("");
      setBodyText("");
      setBodyExamples({});
      setButtons([]);
    }
  };

  const addButton = (type: ButtonType) => {
    if (type === "ORDER_DETAILS") {
      if (buttons.length) toast.error("A payment button has to be the only button. Please take the others out first.");
      else chooseType("ORDER_DETAILS");
      return;
    }
    if (type === "FLOW") loadFlows();
    setButtons(addToButtons(buttons, { id: uid(), type, text: "" }));
  };

  const updateButton = (id: string, data: Partial<TemplateButton>) =>
    setButtons(buttons.map((b) => (b.id === id ? { ...b, ...data } : b)));

  const removeButton = (id: string) =>
    setButtons(buttons.filter((b) => b.id !== id));

  const isMediaHeader = ["image", "video", "document"].includes(headerType);

  // Replace the body text and restore the caret without moving the page or the
  // textarea's own scroll. Setting a new value resets the textarea's scroll, and a
  // plain focus() scrolls the page, so before this fix the view jumped to the bottom.
  const replaceBodyKeepingScroll = (newText: string, selStart: number, selEnd: number) => {
    const textarea = bodyRef.current;
    if (!textarea) return;
    const areaScroll = textarea.scrollTop;
    const winX = window.scrollX;
    const winY = window.scrollY;

    setBodyText(newText);

    requestAnimationFrame(() => {
      textarea.focus({ preventScroll: true });
      textarea.setSelectionRange(selStart, selEnd);
      textarea.scrollTop = areaScroll;
      if (window.scrollX !== winX || window.scrollY !== winY) window.scrollTo(winX, winY);
    });
  };

  // ✅ NEW: Text Formatting Handler
  // WhatsApp formatting can't span lines, so each selected line gets its own markers.
  // Spaces and list/quote prefixes ("- ", "1. ", "> ") stay outside the markers so
  // WhatsApp still recognises them. Clicking again on already-formatted lines removes it.
  const applyFormatting = (marker: string) => {
    const textarea = bodyRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    // Nothing selected: drop an empty pair and put the cursor between it.
    if (start === end) {
      const newText = bodyText.substring(0, start) + marker + marker + bodyText.substring(end);
      replaceBodyKeepingScroll(newText, start + marker.length, start + marker.length);
      return;
    }

    const selected = bodyText.substring(start, end);
    const split = (line: string) => {
      const m = /^(\s*(?:>\s?|[-*]\s+|\d+\.\s+)?\s*)(.*?)(\s*)$/.exec(line)!;
      return { pre: m[1], core: m[2], post: m[3] };
    };
    const lines = selected.split("\n").map(split);
    const filled = lines.filter((l) => l.core);
    const isWrapped = (core: string) => core.length > marker.length * 2 && core.startsWith(marker) && core.endsWith(marker);
    const unwrap = filled.length > 0 && filled.every((l) => isWrapped(l.core));

    const formatted = lines
      .map(({ pre, core, post }) => {
        if (!core) return pre + post;
        const next = unwrap ? core.slice(marker.length, -marker.length) : marker + core + marker;
        return pre + next + post;
      })
      .join("\n");

    const newText = bodyText.substring(0, start) + formatted + bodyText.substring(end);
    replaceBodyKeepingScroll(newText, start, start + formatted.length);
  };

  // Adds (or removes) "- ", "1. " or "> " at the start of every selected line.
  const prefixLines = (kind: "bullet" | "number" | "quote") => {
    const textarea = bodyRef.current;
    if (!textarea) return;
    const lineStart = bodyText.lastIndexOf("\n", textarea.selectionStart - 1) + 1;
    let lineEnd = bodyText.indexOf("\n", textarea.selectionEnd);
    if (lineEnd === -1) lineEnd = bodyText.length;
    const lines = bodyText.substring(lineStart, lineEnd).split("\n");
    const re = kind === "bullet" ? /^- / : kind === "number" ? /^\d+\. / : /^> /;
    const remove = lines.every((l) => re.test(l));
    const block = lines
      .map((l, i) => {
        if (remove) return l.replace(re, "");
        const clean = l.replace(/^(- |\d+\. |> )/, "");
        return (kind === "bullet" ? "- " : kind === "number" ? `${i + 1}. ` : "> ") + clean;
      })
      .join("\n");
    const newText = bodyText.substring(0, lineStart) + block + bodyText.substring(lineEnd);
    if (newText.length > 1024) return;
    replaceBodyKeepingScroll(newText, lineStart, lineStart + block.length);
  };

  // ✅ NEW: Add Variable Handler
  const addVariable = () => {
    const textarea = bodyRef.current;
    if (!textarea) return;
    
    // Find the highest variable number currently in the text
    const matches = bodyText.match(/\{\{(\d+)\}\}/g);
    let maxNum = 0;
    if (matches) {
      maxNum = Math.max(...matches.map(m => parseInt(m.replace(/\D/g, ""))));
    }
    
    const nextVar = maxNum + 1;
    const insertText = `{{${nextVar}}}`;
    
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const newText = bodyText.substring(0, start) + insertText + bodyText.substring(end);
    const newCursorPos = start + insertText.length;
    replaceBodyKeepingScroll(newText, newCursorPos, newCursorPos);
  };

  const resetForm = () => {
    setLangs([language]); setVersions({});
    setType("DEFAULT"); setFlowId(""); setPayment(NO_PAYMENT); setCode(NEW_CODE);
    setName(""); setBodyText(""); setHeaderText(""); setFooterText("");
    setHeaderType("none"); setSampleFile(null); setSampleUrl("");
    setSampleSource("upload"); setButtons([]); setBodyExamples({});
    setMediaPermissionWarning(false);
  };

  const createTemplate = async () => {
    if (!name) { toast.error("Template name is required"); return; }
    if (
      willReplace &&
      !window.confirm(
        `Meta can't rename a template or change its language${String(editTarget.status).toUpperCase() === "APPROVED" ? " or approved category" : ""}.\n\n` +
          `"${name}" will be submitted as a new template for review, and "${editTarget.name}" (${editTarget.language}) will be deleted from Meta permanently.\n\nContinue?`
      )
    ) return;
    if (nameStatus === "taken") { toast.error(`You already have "${name}" in ${takenIn.map(languageName).join(", ")}. Use another name or take that language out.`); return; }
    
    const numbersIn = (text: string) => [...new Set((text.match(/\{\{(\d+)\}\}/g) || []).map((m) => Number(m.replace(/\D/g, ""))))].sort((a, b) => a - b);
    /** What is missing in the text of one language, or "" */
    const missing = (v: Version): string => {
      if (!v.bodyText) return "Body text is required";
      if (headerType === "text" && !v.headerText) return "Please enter header text";
      for (const n of numbersIn(v.bodyText)) if (!v.examples[n]?.trim()) return `Please provide a sample value for {{${n}}}`;
      for (const b of buttons) {
        const text = v.labels[b.id] || "";
        if (buttonKind(b.type)?.text) continue; // WhatsApp writes these itself
        if (!text.trim()) return "All buttons must have label text";
        if (text.length > 25) return `Button "${text.substring(0, 10)}..." exceeds 25 character limit`;
      }
      return "";
    };
    const all = langs.map((code) => ({ code, v: versionOf(code) }));
    if (isAuthTemplate) {
      const parts = codeParts();
      if (typeof parts === "string") { toast.error(parts); return; }
    } else {
      if (hasFlow && !flowId) { toast.error("Choose a flow"); return; }
      // When editing, an empty upload keeps the template's current sample (same media type only).
      const keepsCurrentSample = isEditing && originalMediaHeader === headerType;
      if (isMediaHeader && sampleSource === "upload" && !sampleFile && !keepsCurrentSample) { toast.error("Please upload a sample media file"); return; }
      if (isMediaHeader && sampleSource === "url" && !sampleUrl.trim()) { toast.error("Please provide a sample media URL"); return; }
      if (isMediaHeader && sampleSource === "url" && sampleUrl.trim()) {
        try { new URL(sampleUrl.trim()); } catch { toast.error("Please enter a valid URL (include https://)"); return; }
      }
      for (const btn of buttons) {
        if (btn.type === "URL" && !btn.url?.trim()) { toast.error("URL buttons must have a URL"); return; }
        if (btn.type === "PHONE_NUMBER" && !btn.phone?.trim()) { toast.error("Phone buttons must have a phone number"); return; }
      }
      const checked = cleanButtons(buttons.map((b) => ({ type: b.type, text: b.text || "-", example: b.code })));
      if (typeof checked === "string") { toast.error(checked); return; }
      for (const { code, v } of all) {
        const pay = type === "ORDER_DETAILS" ? cleanPayment(payment, v.bodyText) : null;
        const what = missing(v) || (typeof pay === "string" ? pay : "");
        if (!what) continue;
        openLanguage(code);
        toast.error(langs.length > 1 ? `${languageName(code)}: ${what}` : what);
        return;
      }
    }

    setSubmitting(true);

    try {
      const componentsOf = (v: Version) => {
        const components: any[] = [];
        if (isAuthTemplate) {
          return codeParts() as any[];
        }
        if (headerType !== "none") components.push({ type: "HEADER", format: headerType.toUpperCase(), ...(headerType === "text" ? { text: v.headerText } : {}) });
        const nums = numbersIn(v.bodyText);
        components.push({ type: "BODY", text: v.bodyText, ...(nums.length ? { example: { body_text: [nums.map((n) => v.examples[n])] } } : {}) });
        if (v.footerText) components.push({ type: "FOOTER", text: v.footerText });
        if (buttons.length)
          components.push({
            type: "BUTTONS",
            buttons: buttons.map((b) => ({
              type: b.type, text: buttonKind(b.type)?.text || v.labels[b.id],
              ...(b.type === "COPY_CODE" ? { example: b.code?.trim() } : {}),
              ...(b.type === "URL" ? { url: b.url, ...(b.trackClicks ? { trackClicks: true } : {}) } : {}),
              ...(b.type === "PHONE_NUMBER" ? { phone_number: b.phone } : {}),
            })),
          });
        if (type === "CALL") components.push({ type: "CALL_PERMISSION_REQUEST" });
        return components;
      };
      const submit = (lang: string, v: Version) => {
        const formData = new FormData();
        formData.append("legalConsent", consentToken("template"));
        formData.append("name", name);
        formData.append("category", category);
        formData.append("language", lang);
        formData.append("components", JSON.stringify(componentsOf(v)));
        formData.append("sampleSource", sampleSource);
        if (isAuthTemplate && code.life) formData.append("codeLife", String(code.life));
        if (hasFlow || FILLED_KINDS.includes(type)) {
          formData.append("kind", hasFlow ? "FLOW" : type);
          formData.append("setup", JSON.stringify(hasFlow ? { flowId } : type === "ORDER_DETAILS" ? { payment } : { orderState }));
        }
        if (editTarget) {
          formData.append("editId", String(editTarget.id));
          formData.append("editName", editTarget.name);
        }
        if (!isAuthTemplate && isMediaHeader && sampleSource === "upload" && sampleFile) formData.append("sampleFile", sampleFile);
        if (!isAuthTemplate && isMediaHeader && sampleSource === "url" && sampleUrl.trim()) formData.append("sampleUrl", sampleUrl.trim());
        return fetch("/api/templates/create", { method: "POST", body: formData });
      };

      // Several languages: Meta gets and checks each one on its own
      if (langs.length > 1) {
        const good: string[] = [], bad: { code: string; why: string }[] = [];
        for (const { code, v } of all) {
          const d = await submit(code, v).then((r) => r.json()).catch(() => ({ message: "No connection" }));
          if (d.success) good.push(code);
          else bad.push({ code, why: d.message || "Meta did not accept it" });
        }
        if (good.length) {
          setExisting((prev) => [...prev, ...good.map((l) => ({ name, language: l }))]);
          toast.success(`Sent to Meta in ${good.map(languageName).join(", ")}`, { autoClose: 8000 });
        }
        for (const b of bad) toast.error(`${languageName(b.code)}: ${b.why}`, { autoClose: 15000 });
        if (!bad.length) resetForm();
        else {
          // Only what was refused stays, to be corrected
          setVersions(Object.fromEntries(all.map(({ code, v }) => [code, v])));
          setLangs(bad.map((b) => b.code));
          if (!bad.some((b) => b.code === language)) show(bad[0].code, all.find((a) => a.code === bad[0].code)!.v);
        }
        return;
      }

      const res = await submit(language, onScreen());

      if (res.status === 401) {
        toast.error("Session expired. Please log in again.");
        setTimeout(() => window.location.href = "/", 1500);
        setSubmitting(false);
        return;
      }

      if (res.status === 429) {
        const data = await res.json();
        toast.error(data.message || "Template limit reached", { autoClose: 8000 });
        if (data.limitInfo) {
          setTemplateLimit((prev: any) => prev ? { ...prev, allowed: false, usage: { count: data.limitInfo.currentUsage, resetAt: null }, remaining: 0 } : prev);
        }
        setSubmitting(false);
        return;
      }

      let data;
      try {
        data = await res.json();
      } catch {
        toast.error("Server returned an invalid response.");
        setSubmitting(false);
        return;
      }

      if (!res.ok || !data.success) {
        toast.error(data.message || "Failed", { autoClose: 8000 });
        if (data.mediaWarning) {
          setMediaPermissionWarning(true);
        }
        setSubmitting(false);
        return;
      }

      if (editTarget) {
        if (data.replaced === false) toast.warning(data.message, { autoClose: 12000 });
        else toast.success(data.message || "Template updated and sent to Meta for review");
        setTimeout(() => { window.location.href = "/dashboard/view-templates"; }, 1800);
        return;
      }

      if (data.mediaWarning) {
        toast.warning(
          "Template created as TEXT-ONLY. Media headers require 'whatsapp_business_management' permission.",
          { autoClose: 10000 }
        );
        setMediaPermissionWarning(true);
      } else {
        toast.success("Template submitted! Pending Meta approval 🚀");
      }

      resetForm();
      setExisting((prev) => [...prev, { name, language }]);
      
      fetch("/api/user/limits?resource=templates")
        .then((r) => r.json())
        .then((d) => {
          if (d.success) {
            setTemplateLimit({
              limit: { max: d.limit, period: d.period },
              usage: { count: d.currentUsage || 0, resetAt: null },
              remaining: d.remaining,
              allowed: d.allowed,
            });
          }
        })
        .catch(console.error);
    } catch (err) {
      toast.error("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  const acceptTypes: Record<string, string> = {
    image: "image/png,image/jpeg,image/webp",
    video: "video/mp4,video/3gp",
    document: "application/pdf,.pdf",
  };

  if (status === "loading") {
    return (
      <PageLoader />
    );
  }

  return (
    <div className="bg-gray-50 text-gray-900">
      <Sidebar />

      <main className="md:ml-64 flex min-h-[calc(100dvh-4rem)] items-start bg-gray-50">
        <div className="flex-1 min-w-0">
          <div className="max-w-xl mx-auto p-4 sm:p-8">
            <PageHeader
              className="mb-6"
              icon={LayoutTemplate}
              title={isEditing ? "Edit Template" : "Create Template"}
              description={
                isEditing
                  ? `Editing "${editTarget.name}". Changes are sent to Meta for review.`
                  : "Design rich WhatsApp messages for Meta approval."
              }
              actions={<>
                {!isEditing && <Link href="/dashboard/template-library" className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Template library</Link>}
                {templateLimit && (
                  <div className={`hidden sm:flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold shrink-0 ${
                    isAtLimit ? "bg-red-50 border-red-200 text-red-700" :
                    usagePercent >= 80 ? "bg-amber-50 border-amber-200 text-amber-700" :
                    isLimitActive ? "bg-white border-slate-200 text-slate-600" :
                    "bg-emerald-50 border-emerald-200 text-emerald-600"
                  }`}>
                    {isLimitActive ? (
                      <><Gauge size={14} /> {templateLimit.usage.count}/{templateLimit.limit.max} {templateLimit.limit.period !== "total" && `/${templateLimit.limit.period}`}</>
                    ) : (
                      <><InfinityIcon size={14} /> Unlimited</>
                    )}
                  </div>
                )}
              </>}
            />

            {isLimitActive && (
              <div className={`mb-5 rounded-xl p-3 flex items-center gap-3 text-sm border ${
                isAtLimit ? "bg-red-50 border-red-200 text-red-700" :
                usagePercent >= 80 ? "bg-amber-50 border-amber-200 text-amber-700" :
                "bg-blue-50 border-blue-200 text-blue-600"
              }`}>
                {isAtLimit ? <AlertTriangle size={16} className="shrink-0" /> : <Gauge size={16} className="shrink-0" />}
                <div className="flex-1">
                  <span className="font-bold">
                    {isAtLimit ? "Template limit reached!" : usagePercent >= 80 ? "Approaching template limit" : "Template usage"}
                  </span>
                  <span className="ml-2 opacity-80">
                    {templateLimit?.usage.count} of {templateLimit?.limit.max} templates used
                    {templateLimit?.limit.period !== "total" && ` per ${templateLimit?.limit.period}`}
                  </span>
                </div>
                <div className="w-24 h-2 bg-white/60 rounded-full overflow-hidden shrink-0">
                  <div className={`h-full rounded-full transition-all ${isAtLimit ? "bg-red-500" : usagePercent >= 80 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${usagePercent}%` }} />
                </div>
                <span className="text-xs font-bold shrink-0">{usagePercent}%</span>
              </div>
            )}

            {mediaPermissionWarning && (
              <div className="mb-5 bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-amber-800">Media Upload Permission Missing</p>
                  <p className="text-xs text-amber-700 mt-1">
                    Your Meta token needs the <code className="bg-amber-100 px-1 py-0.5 rounded font-mono text-[10px] sm:text-xs">whatsapp_business_management</code> permission to upload media for template headers.
                  </p>
                  <p className="text-xs text-amber-600 mt-2">
                    <strong>How to fix:</strong> Go to Meta Business Settings → Apps → Your App → App Review → Request this permission. Then generate a new token with it.
                  </p>
                  <p className="text-xs text-amber-600 mt-1">
                    For now, you can still create <strong>text-only</strong> templates (no media headers).
                  </p>
                </div>
                <button onClick={() => setMediaPermissionWarning(false)} className="text-amber-400 hover:text-amber-600 shrink-0">
                  <X size={16} />
                </button>
              </div>
            )}

            {loadingEdit && (
              <div className="mb-5 rounded-xl border border-slate-200 bg-white p-3 flex items-center gap-2 text-sm text-slate-600">
                <Loader2 size={16} className="animate-spin" /> Loading template…
              </div>
            )}

            {isEditing && (
              <div className={`mb-5 rounded-xl border p-3 flex items-start gap-2 text-xs ${willReplace ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-blue-50 border-blue-200 text-blue-800"}`}>
                <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                {willReplace ? (
                  <p>
                    <strong>Saving as a new template.</strong> Meta can&apos;t rename a template, change its language, or change the category of an approved one.
                    &quot;{name}&quot; will be submitted for review and &quot;{editTarget.name}&quot; will be deleted. Meta won&apos;t let you reuse the old name for 30 days.
                  </p>
                ) : (
                  <p>
                    <strong>Status: {String(editTarget.status).toUpperCase()}.</strong> Saving updates this template on Meta and sends it back for review.
                    {String(editTarget.status).toUpperCase() === "APPROVED" && " Meta allows editing an approved template once every 24 hours and up to 10 times in 30 days."}
                    {" "}Changing the name or language saves it as a new template instead.
                  </p>
                )}
              </div>
            )}

            <div className="space-y-5">
              {/* Name & Category & Language */}
              <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 shadow-sm">
                <div className="grid grid-cols-1 sm:grid-cols-6 gap-4">
                  <div className="sm:col-span-6">
                    <label className="text-xs font-bold text-gray-800 mb-2 block">Template Name</label>
                    <input 
                      className={`w-full px-4 py-2.5 bg-gray-50 border rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 transition text-sm font-mono ${
                        nameStatus === "taken" ? "border-red-400" : nameStatus === "available" ? "border-emerald-400" : "border-gray-200"
                      }`} 
                      placeholder="welcome_message" 
                      value={name} 
                      onChange={(e) => handleNameChange(e.target.value)} 
                      disabled={isAtLimit} 
                    />
                    {nameStatus === "taken" && (
                      <p className="text-xs text-red-600 font-medium mt-1.5 flex items-center gap-1">
                        <AlertTriangle size={12} /> You already have this name in {takenIn.map(languageName).join(", ")}.
                      </p>
                    )}
                    {nameStatus === "available" && (
                      <p className="text-xs text-emerald-600 font-medium mt-1.5 flex items-center gap-1">
                        <CheckCircle2 size={12} /> {usedIn.length ? `You have it in ${usedIn.map(languageName).join(", ")}. This adds ${langs.map(languageName).join(", ")}.` : "Name is available!"}
                      </p>
                    )}
                  </div>
                  <div className="sm:col-span-6">
                    <p id="category-label" className="text-xs font-bold text-gray-800 mb-2">Category</p>
                    <div role="group" aria-labelledby="category-label" className="flex flex-wrap gap-2">
                      {[{ id: "MARKETING", label: "Marketing", icon: Megaphone }, { id: "UTILITY", label: "Utility", icon: Bell }, { id: "AUTHENTICATION", label: "Authentication", icon: KeyRound }].map((c) => (
                        <button key={c.id} type="button" aria-pressed={category === c.id} disabled={isAtLimit} onClick={() => category !== c.id && handleCategoryChange(c.id)} className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${category === c.id ? "border-emerald-500 bg-emerald-50 text-emerald-800" : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100"}`}><c.icon size={15} aria-hidden /> {c.label}</button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="mt-4 border-t border-gray-100 pt-4">
                  <p className="mb-2 text-xs font-bold text-gray-800">{langs.length > 1 ? "Languages" : "Language"}</p>
                  {langs.length > 1 && (
                    <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Languages of this template">
                      {langs.map((l) => (
                        <span key={l} className={`flex items-center rounded-lg border text-xs font-semibold ${l === language ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-gray-200 text-gray-700"}`}>
                          <button type="button" role="tab" aria-selected={l === language} onClick={() => openLanguage(l)} className="py-2 pl-3 pr-1.5">{languageName(l)}{!isAuthTemplate && !versionOf(l).bodyText && <span className="ml-1 font-normal text-amber-700">(empty)</span>}</button>
                          <button type="button" onClick={() => removeLanguage(l)} aria-label={`Take out ${languageName(l)}`} className="py-2 pl-1 pr-2 text-gray-500 hover:text-red-600"><X size={13} /></button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
                    <LanguageSelect value={language} onChange={changeLanguage} leaveOut={langs} disabled={isAtLimit} className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm focus:border-emerald-400 focus:outline-none" />
                    {!isEditing && <LanguageSelect value="" onChange={addLanguage} leaveOut={langs} disabled={isAtLimit} placeholder="+ Also send in another language (optional)" className="w-full rounded-xl border border-dashed border-emerald-500 bg-white px-3 py-2.5 text-sm font-semibold text-emerald-800 focus:outline-none" />}
                  </div>
                  {!isAuthTemplate && <p className="mt-2 text-xs text-gray-600">Write the text in {languageName(language)}. Meta refuses a template when the text is in another language.{langs.length > 1 && " Each language counts as one template."}</p>}
                  {wrong !== null && (
                    <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <AlertTriangle size={14} className="shrink-0" />
                      <span className="flex-1 basis-48">{wrong ? `This text looks like ${languageName(wrong)}, but ${languageName(language)} is chosen.` : `${languageName(language)} must be written in its own letters.`} Meta will most likely refuse it.</span>
                      {wrong && !langs.includes(wrong) && <button type="button" onClick={() => changeLanguage(wrong)} className="rounded-lg bg-amber-700 px-3 py-1.5 font-bold text-white">Use {languageName(wrong)}</button>}
                    </div>
                  )}
                  {source && !isAuthTemplate && (
                    <div className="mt-2 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-700">
                      <p className="font-semibold">Your {languageName(source)} text</p>
                      {[headerType === "text" ? versions[source].headerText : "", versions[source].bodyText, versions[source].footerText, buttons.map((b) => versions[source].labels[b.id]).filter(Boolean).join(" · ")].filter(Boolean).map((x, i) => <p key={i} dir="auto" className="mt-1 whitespace-pre-wrap break-words">{x}</p>)}
                    </div>
                  )}
                </div>
              </div>

              {!isEditing && !isAuthTemplate && <TypePicker category={category} value={type} onChange={chooseType} disabled={isAtLimit} />}
              {hasFlow && <FlowPart flows={flows} value={flowId} onChange={setFlowId} />}
              {type === "ORDER_STATUS" && <OrderStatePart value={orderState} onChange={setOrderState} />}
              {type === "CALL" && <p className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900">WhatsApp adds the question if you may call, and its buttons, by itself. Calls must be switched on for your number in WhatsApp Manager.</p>}
              {isAuthTemplate && <CodePart value={code} onChange={setCode} />}

              {/* Header */}
              {!isAuthTemplate && type !== "CALL" && type !== "ORDER_STATUS" && (
                <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 shadow-sm">
                  <h3 className="text-xs font-bold text-gray-800 mb-3">Header (Optional)</h3>
                  <div className="flex gap-2 mb-4 flex-wrap">
                    {[
                      { id: "none", label: "None", icon: Type },
                      { id: "text", label: "Text", icon: Type },
                      { id: "image", label: "Image", icon: Image },
                      { id: "video", label: "Video", icon: Video },
                      { id: "document", label: "PDF", icon: FileText },
                    ].filter((t) => type !== "ORDER_DETAILS" || ["none", "text", "image"].includes(t.id)).map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          setHeaderType(t.id as HeaderType);
                          setHeaderText("");
                          setSampleFile(null);
                          setSampleUrl("");
                        }}
                        disabled={isAtLimit}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${
                          headerType === t.id
                            ? "bg-emerald-50 border-emerald-500 text-emerald-700"
                            : "border-gray-100 text-gray-500 hover:bg-gray-50"
                        } ${isAtLimit ? "opacity-50 cursor-not-allowed" : ""}`}
                      >
                        <t.icon size={14} /> {t.label}
                      </button>
                    ))}
                  </div>

                  {headerType === "text" && (
                    <input className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition text-sm" dir="auto" placeholder="Header text..." value={headerText} onChange={(e) => setHeaderText(e.target.value)} disabled={isAtLimit} />
                  )}

                  {isMediaHeader && (
                    <div className="space-y-3">
                      <div className="flex items-start gap-2 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
                        <AlertTriangle size={14} className="text-blue-500 shrink-0 mt-0.5" />
                        <p className="text-[10px] text-blue-700">
                          Media headers require the <code className="bg-blue-100 px-1 rounded font-mono">whatsapp_business_management</code> permission on your Meta token. If you don&apos;t have it, the template will be created as text-only.
                        </p>
                      </div>

                      <div className="flex gap-2">
                        <button
                          onClick={() => { setSampleSource("upload"); setSampleUrl(""); }}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${sampleSource === "upload" ? "bg-blue-50 border-blue-400 text-blue-700" : "border-gray-100 text-gray-500 hover:bg-gray-50"}`}
                        >
                          <Upload size={12} /> Upload
                        </button>
                        <button
                          onClick={() => { setSampleSource("url"); setSampleFile(null); }}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border ${sampleSource === "url" ? "bg-blue-50 border-blue-400 text-blue-700" : "border-gray-100 text-gray-500 hover:bg-gray-50"}`}
                        >
                          <Globe size={12} /> URL
                        </button>
                      </div>

                      {sampleSource === "upload" && (
                        <label className="block">
                          <div className={`relative border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-colors ${sampleFile ? "border-emerald-300 bg-emerald-50/50" : "border-gray-200 hover:border-emerald-300 hover:bg-emerald-50/30"}`}>
                            <input key={sampleFile ? 'has-file' : 'no-file'} type="file" accept={acceptTypes[headerType]} onChange={handleSampleFileChange} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
                            {sampleFile ? (
                              <div className="flex items-center justify-center gap-2">
                                <span className="text-xs font-medium text-emerald-700 truncate">{sampleFile.name}</span>
                                <span className="text-[10px] text-gray-400">({(sampleFile.size / 1024).toFixed(0)}KB)</span>
                                <button onClick={(e) => { e.preventDefault(); setSampleFile(null); }} className="text-gray-400 hover:text-red-500"><X size={14} /></button>
                              </div>
                            ) : (
                              <div>
                                <Upload size={20} className="mx-auto text-gray-400 mb-1" />
                                <p className="text-xs text-gray-500">Click to upload sample {headerType}</p>
                                {isEditing && originalMediaHeader === headerType && (
                                  <p className="text-[10px] text-emerald-600 font-medium mt-0.5">Leave empty to keep the current {headerType}</p>
                                )}
                                <p className="text-[10px] text-gray-400 mt-0.5">Max 5MB</p>
                              </div>
                            )}
                          </div>
                        </label>
                      )}
                      {sampleSource === "upload" && !sampleFile && (
                        <div className="mt-2 flex justify-end">
                          <GoogleDriveButton
                            kind={headerType === "image" ? "image" : headerType === "video" ? "video" : "document"}
                            onPick={handleSampleFromDrive}
                          />
                        </div>
                      )}

                      {sampleSource === "url" && (
                        <div>
                          <input className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition text-sm" placeholder="https://example.com/sample-image.jpg" value={sampleUrl} onChange={(e) => setSampleUrl(e.target.value)} />
                          <p className="text-[10px] text-gray-400 mt-1.5">Paste a publicly accessible direct link (e.g. https://example.com/video.mp4). Social media links (Instagram, YouTube) will not work.</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Body - Hidden for Auth */}
              {!isAuthTemplate && (
                <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 shadow-sm">
                  <h3 className="text-xs font-bold text-gray-800 mb-3">Body</h3>
                  
                  {/* ✅ NEW: Formatting Toolbar */}
                  <div className="flex flex-wrap gap-1 mb-2 p-1 bg-gray-50 rounded-lg border border-gray-100">
                    <button type="button" onClick={() => applyFormatting("*")} className="p-1.5 rounded hover:bg-gray-200 text-gray-600 transition" title="Bold">
                      <Bold size={14} />
                    </button>
                    <button type="button" onClick={() => applyFormatting("_")} className="p-1.5 rounded hover:bg-gray-200 text-gray-600 transition" title="Italic">
                      <Italic size={14} />
                    </button>
                    <button type="button" onClick={() => applyFormatting("~")} className="p-1.5 rounded hover:bg-gray-200 text-gray-600 transition" title="Strikethrough">
                      <Strikethrough size={14} />
                    </button>
                    <button type="button" onClick={() => applyFormatting("```")} className="p-1.5 rounded hover:bg-gray-200 text-gray-600 transition" title="Monospace">
                      <Code2 size={14} />
                    </button>

                    <div className="w-px bg-gray-200 mx-1 my-0.5"></div>

                    <button type="button" onClick={() => prefixLines("bullet")} className="p-1.5 rounded hover:bg-gray-200 text-gray-600 transition" title="Bulleted list">
                      <List size={14} />
                    </button>
                    <button type="button" onClick={() => prefixLines("number")} className="p-1.5 rounded hover:bg-gray-200 text-gray-600 transition" title="Numbered list">
                      <ListOrdered size={14} />
                    </button>
                    <button type="button" onClick={() => prefixLines("quote")} className="p-1.5 rounded hover:bg-gray-200 text-gray-600 transition" title="Quote">
                      <Quote size={14} />
                    </button>
                    
                    <div className="w-px bg-gray-200 mx-1 my-0.5"></div>
                    
                    {/* ✅ NEW: Add Variable Button */}
                    <button 
                      type="button" 
                      onClick={addVariable} 
                      className="p-1.5 px-2 rounded hover:bg-gray-200 text-gray-600 transition flex items-center gap-1 text-[11px] font-bold" 
                      title="Add Variable"
                    >
                      <Braces size={14} /> Variable
                    </button>
                  </div>

                  <textarea
                    dir="auto"
                    ref={bodyRef}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 min-h-[140px] transition resize-y text-sm"
                    placeholder="Write your message here... (use {{1}} for variables)"
                    value={bodyText}
                    onChange={(e) => setBodyText(e.target.value)}
                    maxLength={1024}
                    disabled={isAtLimit}
                  />
                  <div className="flex justify-between mt-1.5 px-1">
                    <p className="text-[10px] text-gray-400">Variables: {"{{1}}"} • <span className="text-gray-300">Drag corner to resize</span></p>
                    <p className="text-[10px] text-gray-400">{bodyText.length} / 1024</p>
                  </div>
                  {bodyVariables.length > 0 && (
                    <div className="mt-3 space-y-2">
                      <p className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-1.5">
                        ⚠️ Meta requires sample values for all variables
                      </p>
                      {bodyVariables.map((varNum) => (
                        <div key={varNum} className="flex items-center gap-2">
                          <span className="text-xs font-mono text-gray-500 w-10 shrink-0">{"{{" + varNum + "}}"}</span>
                          <input className="flex-1 px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-emerald-400 transition min-w-0" placeholder={`Sample value`} value={bodyExamples[varNum] || ""} onChange={(e) => setBodyExamples((prev) => ({ ...prev, [varNum]: e.target.value }))} disabled={isAtLimit} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {type === "ORDER_DETAILS" && <PaymentPart value={payment} onChange={setPayment} body={bodyText} />}

              {/* Footer / Expiration */}
              {type !== "CALL" && <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 shadow-sm">
                <h3 className="text-xs font-bold text-gray-800 mb-3">
                  {isAuthTemplate ? "Code Expiration (Optional)" : "Footer (Optional)"}
                </h3>
                <input 
                  type={isAuthTemplate ? "number" : "text"}
                  min={isAuthTemplate ? "1" : undefined}
                  max={isAuthTemplate ? "90" : undefined}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition text-sm" 
                  placeholder={isAuthTemplate ? "e.g. 5 (minutes)" : "e.g. Reply STOP to unsubscribe"} 
                  value={footerText} 
                  onChange={(e) => setFooterText(e.target.value)} 
                  disabled={isAtLimit} 
                />
              </div>}

              {/* Buttons */}
              {!isAuthTemplate && type !== "CALL" && type !== "ORDER_STATUS" && <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 shadow-sm">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-3 gap-3">
                  <h3 className="text-xs font-bold text-gray-800">{type === "DEFAULT" ? `Buttons (${buttons.length} of ${MOST_BUTTONS})` : "Button"}</h3>
                  {type === "DEFAULT" && (
                    <select aria-label="Add a button" value="" onChange={(e) => addButton(e.target.value as ButtonType)} disabled={isAtLimit || buttons.length >= MOST_BUTTONS} className="w-full sm:w-auto rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:opacity-50">
                      <option value="" disabled>+ Add a button</option>
                      {BUTTON_KINDS.filter((k) => !isEditing || canEditButton(k.type)).map((k) => (
                        <option key={k.type} value={k.type} disabled={buttons.filter((b) => b.type === k.type).length >= k.most}>{k.label}</option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="space-y-2">
                    <>
                      {buttons.map((btn) => (
                        <div key={btn.id} className="bg-gray-50 border border-gray-200 rounded-xl p-2.5 flex items-start gap-2">
                          <div className="flex-1 space-y-1.5 min-w-0">
                            <p className="text-[11px] font-semibold text-gray-700">{buttonKind(btn.type)?.label}</p>
                            {!buttonKind(btn.type)?.text && <div className="relative">
                              <input 
                                className="w-full px-3 py-1.5 pr-12 bg-white border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-emerald-400 transition" 
                                dir="auto"
                                placeholder="Button Label" 
                                value={btn.text} 
                                onChange={(e) => updateButton(btn.id, { text: e.target.value })} 
                                disabled={isAtLimit}
                                maxLength={buttonKind(btn.type)?.letters || 25}
                              />
                              <span className={`absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-mono ${btn.text.length >= (buttonKind(btn.type)?.letters || 25) ? 'text-red-500' : 'text-gray-400'}`}>
                                {btn.text.length}/{buttonKind(btn.type)?.letters || 25}
                              </span>
                            </div>}
                            {btn.type === "COPY_CODE" && <input aria-label="Offer code" className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-emerald-400 transition" placeholder="SAVE20" maxLength={20} value={btn.code || ""} onChange={(e) => updateButton(btn.id, { code: e.target.value })} disabled={isAtLimit} />}
                            {HINTS[btn.type] && <p className="text-[11px] text-gray-600">{HINTS[btn.type]}</p>}
                            {btn.type === "URL" && <input className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-emerald-400 transition" placeholder="https://example.com" value={btn.url || ""} onChange={(e) => updateButton(btn.id, { url: e.target.value })} disabled={isAtLimit} />}
                            {btn.type === "URL" && (
                              <label className="flex items-start gap-2 text-[11px] text-gray-600 cursor-pointer">
                                <input type="checkbox" className="mt-0.5 accent-emerald-600" checked={!!btn.trackClicks} onChange={(e) => updateButton(btn.id, { trackClicks: e.target.checked })} disabled={isAtLimit} />
                                <span><b>Track clicks</b>: see who tapped this button in the campaign report. The link opens through your dashboard address first.</span>
                              </label>
                            )}
                            {btn.type === "PHONE_NUMBER" && <input className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-emerald-400 transition" placeholder="+1234567890" value={btn.phone || ""} onChange={(e) => updateButton(btn.id, { phone: e.target.value })} disabled={isAtLimit} />}
                          </div>
                          {type === "DEFAULT" && <button onClick={() => removeButton(btn.id)} className="text-gray-300 hover:text-red-500 transition mt-1.5 shrink-0"><Trash2 size={14} /></button>}
                        </div>
                      ))}
                      {buttons.length === 0 && <p className="text-[10px] text-gray-400 text-center py-2">No buttons added.</p>}
                    </>
                </div>
              </div>}

              <LegalConfirm kind="template" onChange={setLegalOk} className="mt-2" />
              <div className="flex justify-center sm:justify-end pt-2 pb-12">
                <button
                  onClick={createTemplate}
                  disabled={submitting || isAtLimit || nameStatus === "taken" || !legalOk}
                  className={`w-full sm:w-auto flex items-center justify-center gap-2 px-8 py-3 font-bold rounded-xl shadow-md transition-all disabled:opacity-50 text-sm ${
                    isAtLimit || nameStatus === "taken"
                      ? "bg-slate-400 text-white cursor-not-allowed"
                      : "bg-emerald-500 text-white hover:bg-emerald-600"
                  }`}
                >
                  {submitting ? <Loader2 size={16} className="animate-spin" /> : isAtLimit ? <AlertTriangle size={16} /> : <Send size={16} />}
                  {submitting
                    ? isEditing ? "Saving..." : "Submitting..."
                    : isAtLimit
                      ? "Limit Reached"
                      : isEditing
                        ? willReplace ? "Save as New Template" : "Save Changes"
                        : langs.length > 1 ? `Submit in ${langs.length} languages` : "Submit to Meta"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Live Preview - Hidden on mobile/tablets */}
        <div className="hidden lg:flex flex-col w-[420px] shrink-0 self-stretch bg-white border-l border-gray-100">
          <div className="sticky top-16 flex h-[calc(100dvh-4rem)] flex-col items-center overflow-y-auto p-8">
          <div className="my-auto w-[320px] min-h-[600px] shrink-0 bg-[#ECE5DD] rounded-3xl shadow-xl overflow-hidden flex flex-col border border-gray-200">
            <div className="bg-[#075E54] h-[50px] flex items-end pb-2 px-4 text-white">
              <span className="text-xs font-bold">WhatsApp Preview</span>
            </div>
            <div className="flex-1 p-3 overflow-y-auto space-y-2" style={{ backgroundImage: "url('https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png')" }}>
              <div className="flex justify-end">
                <div className="max-w-[90%] bg-[#D9FDD3] rounded-t-xl rounded-l-xl rounded-br-sm shadow-sm overflow-hidden">
                  
                  {!isAuthTemplate && headerType === "image" && (
                    <div className="w-full h-40 bg-gray-200 flex flex-col items-center justify-center gap-2 overflow-hidden">
                      {sampleFile ? (
                        <img src={URL.createObjectURL(sampleFile)} alt="Preview" className="w-full h-full object-cover" />
                      ) : sampleUrl && !mediaPreviewError ? (
                        <img src={sampleUrl} alt="Preview" className="w-full h-full object-cover" onError={() => setMediaPreviewError(true)} />
                      ) : mediaPreviewError ? (
                        <div className="text-center px-2">
                          <AlertTriangle size={24} className="text-red-500 mx-auto mb-1" />
                          <span className="text-[10px] text-red-600 font-medium">Invalid URL or link not supported.</span>
                          <span className="text-[9px] text-gray-500 block">Please use a direct image link.</span>
                        </div>
                      ) : (
                        <><Image size={32} className="text-gray-400" /><span className="text-[10px] text-gray-500 font-medium">Image Header</span></>
                      )}
                    </div>
                  )}
                  
                  {!isAuthTemplate && headerType === "video" && (
                    <div className="relative w-full h-40 bg-gray-200 flex flex-col items-center justify-center gap-2 overflow-hidden">
                      {sampleFile ? (
                        <video src={URL.createObjectURL(sampleFile)} className="w-full h-full object-cover" controls />
                      ) : sampleUrl && !mediaPreviewError ? (
                        <video src={sampleUrl} className="w-full h-full object-cover" controls onError={() => setMediaPreviewError(true)} />
                      ) : mediaPreviewError ? (
                        <div className="text-center px-2">
                          <AlertTriangle size={24} className="text-red-500 mx-auto mb-1" />
                          <span className="text-[10px] text-red-600 font-medium">Invalid URL or link not supported.</span>
                          <span className="text-[9px] text-gray-500 block">Please use a direct video link (e.g., .mp4).</span>
                        </div>
                      ) : (
                        <><Video size={32} className="text-gray-400" /><span className="text-[10px] text-gray-500 font-medium">Video Header</span></>
                      )}
                    </div>
                  )}
                  
                  {!isAuthTemplate && headerType === "document" && (
                    <div className="w-full h-24 bg-gray-200 flex flex-col items-center justify-center gap-2">
                      <FileText size={32} className="text-gray-400" /><span className="text-[10px] text-gray-500 font-medium">PDF Document</span>
                    </div>
                  )}
                  
                  <div className="p-2">
                    {!isAuthTemplate && headerType === "text" && headerText && <p className="font-bold text-[13px] text-gray-900 mb-1" dir="auto">{headerText}</p>}
                    <p dir="auto" className="text-[12px] text-gray-900 whitespace-pre-wrap">
                      {isAuthTemplate ? (
                        `${bodyExamples[1] || "1234"} is your verification code.${code.secure ? " For your security, do not share this code." : ""}`
                      ) : (
                        bodyText ? renderWhatsApp(bodyText.replace(/\{\{(\d+)\}\}/g, (_, num) => bodyExamples[parseInt(num)] || `{{${num}}}`)) : "Your message body here..."
                      )}
                    </p>
                    {footerText && <p className="text-[10px] text-gray-500 mt-1">{isAuthTemplate ? `This code expires in ${footerText} minutes.` : footerText}</p>}
                    <div className="flex justify-end items-center gap-1 mt-1">
                      <span className="text-[9px] text-gray-500">12:00 PM</span>
                      <span className="text-blue-500 text-[9px]">✓✓</span>
                    </div>
                  </div>
                </div>
              </div>
              
              <div className="flex justify-end">
                <div className="max-w-[90%] bg-white rounded-xl shadow-sm overflow-hidden border border-gray-100">
                  {isAuthTemplate ? (
                    <div className="px-3 py-2 text-center border-b border-gray-100 last:border-b-0 hover:bg-gray-50 transition cursor-pointer">
                      <span className="text-[11px] font-medium text-blue-600 flex items-center justify-center gap-1.5">
                        <MousePointerClick size={12} /> {code.way === "COPY_CODE" ? code.text || "Copy code" : code.fill || "Autofill"}
                      </span>
                    </div>
                  ) : (
                    buttons.map((btn) => (
                      <div key={btn.id} className="px-3 py-2 text-center border-b border-gray-100 last:border-b-0 hover:bg-gray-50 transition cursor-pointer">
                        <span className="text-[11px] font-medium text-blue-600 flex items-center justify-center gap-1.5">
                          {!["URL", "PHONE_NUMBER", "VOICE_CALL"].includes(btn.type) && <MousePointerClick size={12} />}
                          {btn.type === "URL" && <ExternalLink size={12} />}
                          {["PHONE_NUMBER", "VOICE_CALL"].includes(btn.type) && <Phone size={12} />}
                          {buttonText(btn)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
          </div>
        </div>
      </main>
    </div>
  );
}
