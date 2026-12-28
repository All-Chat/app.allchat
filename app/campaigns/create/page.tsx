/* eslint-disable react-hooks/purity */
/* eslint-disable react-hooks/immutability */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { CampaignLimitNotice } from "@/components/MessageLimit";
import LegalConfirm from "@/components/legal/LegalConfirm";
import { consentToken } from "@/lib/consent-text";
import { useBrand } from "@/components/BrandProvider";
import { useEffect, useState, useRef } from "react";
import { toLocalInput } from "@/lib/local-input";
import { useSession } from "next-auth/react";
import Sidebar from "@/components/Sidebar";
import CountrySelect, { useCountries } from "@/components/CountryCode";
import { fullNumber, numberOk } from "@/lib/phone";
import PageHeader from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";
import {
  Upload, FileSpreadsheet, Clock, Globe, CheckCircle2,
  Users, Sparkles, Send, RotateCcw, AlertCircle,
  FileText, Film, Image as ImageIcon, Loader2, X, Link, Tag as TagIcon,
  Ban, ShieldCheck, Plus, ChevronDown,
  Gauge, Infinity as InfinityIcon, Filter, Scissors, Megaphone } from "lucide-react";
import { toast } from "react-toastify";
import { boxesIn, buttonText, FILLED_KINDS } from "@/lib/template-kinds";

export default function CreateCampaign() {
  const brand = useBrand();
  const { data: session, status } = useSession();
  const [templates, setTemplates] = useState<any[]>([]);
  /** Accounts with several WhatsApp numbers choose which one sends; its own templates are shown */
  const [senders, setSenders] = useState<{ id: string; label: string }[]>([]);
  const [senderPhoneId, setSenderPhoneId] = useState("");
  const senderRef = useRef("");
  const [tags, setTags] = useState<any[]>([]);
  const [selectedTag, setSelectedTag] = useState("");
  const [segments, setSegments] = useState<any[]>([]);
  const [selectedSegment, setSelectedSegment] = useState("");
  const [loadingSegment, setLoadingSegment] = useState(false);
  const [optLoaded, setOptLoaded] = useState(false);

  // Exclude Tags State
  const [isExcludeDropdownOpen, setIsExcludeDropdownOpen] = useState(false);
  const [selectedExcludeTags, setSelectedExcludeTags] = useState<string[]>([]);
  const [excludedTagNumbers, setExcludedTagNumbers] = useState<Set<string>>(new Set());
  const excludeDropdownRef = useRef<HTMLDivElement>(null);
  const [isExcluding, setIsExcluding] = useState(false);

  // Track input method to reprocess correctly when exclusions change
  const [inputMethod, setInputMethod] = useState<'file' | 'text' | 'tag' | null>(null);
  const [tagContacts, setTagContacts] = useState<any[]>([]);

  const [selectedTemplate, setSelectedTemplate] = useState<any>(null);
  const [rawNumbers, setRawNumbers] = useState<string[]>([]);
  const [rawNames, setRawNames] = useState<string[]>([]);
  const [rawVariables, setRawVariables] = useState<string[][]>([]); 
  const [rawText, setRawText] = useState("");
  
  // Read by the number cleaner at once, also right after a change
  const codeRef = useRef("91");
  const { countries, code: selectedCountryCode, setCode } = useCountries((c) => { codeRef.current = c; });
  
  const [campaignName, setCampaignName] = useState("");
  const [nameStatus, setNameStatus] = useState<"idle" | "checking" | "taken" | "available">("idle");
  const nameCheckTimer = useRef<NodeJS.Timeout | null>(null);

  const [variables, setVariables] = useState<string[]>([]);
  const [bodyText, setBodyText] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaType, setMediaType] = useState("");
  const [scheduleDate, setScheduleDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [languageCode, setLanguageCode] = useState("en");

  const [showComplianceModal, setShowComplianceModal] = useState(false);
  const [pendingAction, setPendingAction] = useState<boolean>(false);
  const [consentChecked, setConsentChecked] = useState(false);
  const [responsibilityChecked, setResponsibilityChecked] = useState(false);

  const [useRandomOtp, setUseRandomOtp] = useState(false);
  const [otpLength, setOtpLength] = useState(4);
  const [selectedVarCols, setSelectedVarCols] = useState<string[]>([]);

  const [headerFormat, setHeaderFormat] = useState("TEXT");
  const [headerText, setHeaderText] = useState("");
  const [footerText, setFooterText] = useState("");
  const [buttons, setButtons] = useState<any[]>([]);

  const [fileHeaders, setFileHeaders] = useState<string[]>([]);
  const [fileRows, setFileRows] = useState<string[][]>([]);
  const [selectedPhoneCol, setSelectedPhoneCol] = useState<string>("");
  const [selectedNameCol, setSelectedNameCol] = useState<string>("");
  const [uploadStep, setUploadStep] = useState(1);
  const [fileName, setFileName] = useState("");

  const [additionalFields, setAdditionalFields] = useState<string[]>([]);
  const [additionalFieldsData, setAdditionalFieldsData] = useState<string[][]>([]);

  const [stats, setStats] = useState({ valid: 0, invalid: 0, duplicates: 0, optedOut: 0, excludedOut: 0 });
  const [optedOutNumbers, setOptedOutNumbers] = useState<string[]>([]);

  const [mediaInputType, setMediaInputType] = useState<"url" | "upload">("url");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);

  const [campaignLimit, setCampaignLimit] = useState<any>(null);
  const isLimitActive = campaignLimit && campaignLimit.limit.period !== "unlimited" && campaignLimit.limit.max !== -1;
  const usagePercent = isLimitActive ? Math.min(100, Math.round(((campaignLimit?.usage?.count || 0) / campaignLimit.limit.max) * 100)) : 0;
  const isAtLimit = isLimitActive && !campaignLimit.allowed;

  const isAuthTemplate = selectedTemplate?.category === "AUTHENTICATION";

  useEffect(() => {
    if (status === "authenticated") {
      fetchTemplates();
      fetchTags();
      fetchSegments();
      fetchOptNumbers();
      fetchLimits();
      fetchSettings();
    } else if (status === "unauthenticated") {
      window.location.href = "/";
    }
  }, [status]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (excludeDropdownRef.current && !excludeDropdownRef.current.contains(event.target as Node)) {
        setIsExcludeDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    return () => {
      if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    };
  }, [mediaPreview]);

  const fetchLimits = async () => {
    try {
      const res = await fetch("/api/user/limits?resource=campaigns");
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setCampaignLimit({
            limit: { max: data.limit, period: data.period },
            usage: { count: data.currentUsage || 0, resetAt: null },
            remaining: data.remaining,
            allowed: data.allowed,
          });
        }
      }
    } catch (error) {
      console.error("Failed to fetch limits", error);
    }
  };

  const fetchSettings = async () => {
    try {
      const res = await fetch("/api/settings");
      const data = await res.json();
      if (data.success && data.settings) {
        const connected = (data.settings.whatsappNumbers || []).filter((n: any) => n.whatsappPhoneNumberId);
        if (connected.length > 1) {
          const phone = (n: any) => (n.displayPhoneNumber && n.displayPhoneNumber !== "Unknown" ? n.displayPhoneNumber : n.whatsappPhoneNumberId);
          setSenders(connected.map((n: any) => ({ id: n.whatsappPhoneNumberId, label: `${n.name} (${phone(n)})` })));
          const first = (connected.find((n: any) => n.isActive) || connected[0]).whatsappPhoneNumberId;
          senderRef.current = first;
          setSenderPhoneId(first);
        }
      }
    } catch (error) { console.error("Failed to fetch settings", error); }
    finally { setSettingsLoaded(true); }
  };

  const chooseSender = (id: string) => {
    senderRef.current = id;
    setSenderPhoneId(id);
    // Templates belong to a WhatsApp account, so another number can have other ones
    setTemplates([]);
    setSelectedTemplate(null);
    fetchTemplates(id);
  };

  const fetchTemplates = async (number = "") => {
    try {
      const res = await fetch(`/api/campaigns/templates?all=1${number ? `&number=${encodeURIComponent(number)}` : ""}`);
      const data = await res.json();
      if (res.status === 401) { window.location.href = "/"; return; }
      if (number && senderRef.current !== number) return; // another number was chosen meanwhile
      if (data.success) setTemplates(data.templates);
      else if (number) toast.error(data.message || "Could not load the templates of this number");
    } catch (err) { console.error("Failed to fetch templates", err); }
  };

  const fetchTags = async () => {
    try {
      const res = await fetch("/api/tags");
      const data = await res.json();
      if (data.tags) setTags(data.tags);
    } catch (err) { console.error("Failed to fetch tags", err); }
  };

  const fetchSegments = async () => {
    try {
      const data = await fetch("/api/segments").then((r) => r.json());
      if (data.success) setSegments(data.segments);
    } catch (err) { console.error("Failed to fetch segments", err); }
  };

  const fetchOptNumbers = async () => {
    try {
      const res = await fetch("/api/opt-numbers");
      const data = await res.json();
      if (data.numbers) {
        const cleaned = data.numbers.map((n: any) => String(n.phoneNumber).replace(/\D/g, ""));
        setOptedOutNumbers(cleaned);
      }
    } catch (err) { console.error("Failed to fetch opt-out numbers", err); }
    finally { setOptLoaded(true); }
  };

  // Opened from the Segments page ("Send campaign") → preload that segment once opt-outs are known.
  const segmentParamDone = useRef(false);
  useEffect(() => {
    if (segmentParamDone.current || !optLoaded) return;
    const id = new URLSearchParams(window.location.search).get("segment");
    if (!id) return;
    segmentParamDone.current = true;
    handleSegmentSelect(id);
  }, [optLoaded]);

  // "Copy" on the campaign list: /campaigns/create?copy=<id> fills everything in; nothing is saved or sent yet.
  const [copyFrom, setCopyFrom] = useState<any>(null);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  useEffect(() => {
    if (status !== "authenticated") return;
    const id = new URLSearchParams(window.location.search).get("copy");
    if (!id) return;
    fetch(`/api/campaigns/list?editId=${encodeURIComponent(id)}`)
      .then((r) => r.json())
      .then(async (d) => {
        if (!d.success || !d.campaigns?.[0]) return toast.error(d.message || "The campaign could not be copied");
        const c = d.campaigns[0], people = new URLSearchParams(window.location.search).get("people");
        if (!people) return setCopyFrom(c);
        // "Send again": only the people of one group
        const g = await fetch(`/api/campaigns/again?id=${encodeURIComponent(id)}&group=${encodeURIComponent(people)}`).then((r) => r.json());
        if (!g.success) return toast.error(g.message || "The people could not be loaded");
        const wanted = new Set<string>(g.phones), places = (c.phoneNumbers as string[]).map((p, i) => (wanted.has(p) ? i : -1)).filter((i) => i >= 0);
        const pick = (list?: any[]) => (list?.length ? places.map((i) => list[i]) : list);
        setCopyFrom({ ...c, again: true, phoneNumbers: pick(c.phoneNumbers), names: pick(c.names), mappedVariables: pick(c.mappedVariables), additionalFieldsData: pick(c.additionalFieldsData) });
      })
      .catch(() => toast.error("The campaign could not be copied"));
  }, [status]);
  useEffect(() => {
    if (!copyFrom || !optLoaded || !settingsLoaded || !templates.length) return;
    // Another number can have other templates: choose it first, this runs again when they are loaded
    if (copyFrom.senderPhoneId && copyFrom.senderPhoneId !== senderRef.current && senders.some((s) => s.id === copyFrom.senderPhoneId)) return chooseSender(copyFrom.senderPhoneId);
    setCopyFrom(null);
    applyCopy(copyFrom);
  }, [copyFrom, optLoaded, settingsLoaded, templates, senders]);

  const applyCopy = async (c: any) => {
    const tpl = templates.find((t: any) => t.name === c.templateName && t.language === (c.languageCode || "en"));
    if (tpl) {
      handleTemplateSelect(c.templateName, tpl.language);
      if (c.variables?.length) setVariables((v) => v.map((_, i) => c.variables[i] || ""));
      if (c.generateOtp) { setUseRandomOtp(true); setOtpLength(c.otpLength || 4); }
      // A photo uploaded for the old campaign is only kept by WhatsApp for some weeks, so it is chosen again
      if (c.mediaUrl && !/^\d+$/.test(c.mediaUrl)) setMediaUrl(c.mediaUrl);
      else if (c.mediaUrl) setMediaInputType("upload");
    } else toast.warn(`The template "${c.templateName}" is not there any more. Please choose another one.`);
    setTrackLinks(!!c.trackLinks);

    // The people go in like an uploaded file, so tags to leave out and every other choice still work
    const boxes = Math.max(0, ...(c.mappedVariables || []).map((r: string[]) => r?.length || 0));
    const extra: string[] = c.additionalFields || [];
    const heads = ["Phone", "Name", ...Array.from({ length: boxes }, (_, i) => `Box ${i + 1}`)];
    const names = extra.map((f) => { let n = f; while (heads.includes(n)) n += " "; heads.push(n); return n; });
    const rows: string[][] = (c.phoneNumbers || []).map((p: string, i: number) => [`+${String(p).replace(/\D/g, "")}`, c.names?.[i] || "", ...Array.from({ length: boxes }, (_, j) => c.mappedVariables?.[i]?.[j] || ""), ...extra.map((_, j) => c.additionalFieldsData?.[i]?.[j] || "")]);
    const varCols = Array.from({ length: boxes }, (_, i) => `Box ${i + 1}`);
    setFileName(`People of "${c.name}"`);
    setFileHeaders(heads);
    setFileRows(rows);
    setSelectedPhoneCol("Phone");
    setSelectedNameCol("Name");
    setSelectedVarCols((old) => (boxes ? varCols : old));
    setAdditionalFields(names);
    setUploadStep(2);
    setInputMethod("file");
    const found = cleanAndValidateNumbers(rows.map((r) => r[0]), rows.map((r) => r[1]), rows, boxes ? varCols.map((h) => heads.indexOf(h)) : [], names.map((h) => heads.indexOf(h)), excludedTagNumbers);
    setRawNumbers(found.finalNumbers);
    setRawNames(found.finalNames);
    setRawVariables(boxes ? found.finalVariables : []);
    setAdditionalFieldsData(found.finalAdditionalData);

    // The first free name: "Diwali (copy)", "Diwali (copy 2)"…
    const word = c.again ? "again" : "copy", base = String(c.name).replace(/ \((?:copy|again)(?: \d+)?\)$/, "");
    for (let i = 1; i <= 20; i++) {
      const name = `${base} (${word}${i > 1 ? ` ${i}` : ""})`;
      const d = await fetch(`/api/campaigns/list?check=${encodeURIComponent(name)}`).then((r) => r.json()).catch(() => ({}));
      if (d.exists && i < 20) continue;
      setCampaignName(name);
      setNameStatus(d.success && !d.exists ? "available" : "idle");
      break;
    }
    toast.success(c.again ? `Ready for ${rows.length} people. Check everything, then save it.` : "Copied. Check everything, then save it.");
  };

  const handleCampaignNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setCampaignName(value);
    if (nameCheckTimer.current) clearTimeout(nameCheckTimer.current);
    if (!value.trim()) { setNameStatus("idle"); return; }
    setNameStatus("checking");
    nameCheckTimer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/campaigns/list?check=${encodeURIComponent(value)}`);
        const data = await res.json();
        if (data.success) setNameStatus(data.exists ? "taken" : "available");
      } catch (err) { console.error("Name check failed", err); }
    }, 400);
  };

  const normalizeNumber = (num: any) => fullNumber(num, codeRef.current);

  /** Another country: the numbers that are loaded already are worked out again. */
  const changeCountry = (code: string) => {
    codeRef.current = code;
    setCode(code);
    excludeTags(selectedExcludeTags);
  };

  // Core Logic: Reprocess existing inputs whenever excluded tags change
  const reprocessNumbers = (excludedSet: Set<string>) => {
    if (inputMethod === 'file' && fileRows.length > 0 && selectedPhoneCol && selectedPhoneCol !== "skip") {
      const phoneIdx = fileHeaders.indexOf(selectedPhoneCol);
      const nameIdx = selectedNameCol && selectedNameCol !== "skip" ? fileHeaders.indexOf(selectedNameCol) : -1;
      const varIndices = selectedVarCols.map(col => col && col !== "skip" ? fileHeaders.indexOf(col) : -1);
      const additionalIndices = additionalFields.map(col => col && col !== "skip" ? fileHeaders.indexOf(col) : -1);
      
      const numbers = fileRows.map(row => row[phoneIdx] || "");
      const names = fileRows.map(row => nameIdx !== -1 ? row[nameIdx] || "" : "");
      
      const { finalNumbers, finalNames, finalVariables, finalAdditionalData } = cleanAndValidateNumbers(
        numbers, names, fileRows, varIndices, additionalIndices, excludedSet
      );
      setRawNumbers(finalNumbers);
      setRawNames(finalNames);
      setRawVariables(finalVariables);
      setAdditionalFieldsData(finalAdditionalData);
    } else if (inputMethod === 'text' && rawText) {
      const lines = rawText.split(/[\n,;]+/).map((n) => n.trim()).filter((n) => n);
      const { finalNumbers, finalNames, finalVariables } = cleanAndValidateNumbers(lines, lines.map(() => ""), [], [], [], excludedSet);
      setRawNumbers(finalNumbers);
      setRawNames(finalNames);
      setRawVariables(finalVariables);
    } else if (inputMethod === 'tag' && tagContacts.length > 0) {
      const numbers = tagContacts.map((c: any) => c.phone);
      const names = tagContacts.map((c: any) => c.name || "");
      const { finalNumbers, finalNames, finalVariables } = cleanAndValidateNumbers(numbers, names, [], [], [], excludedSet);
      setRawNumbers(finalNumbers);
      setRawNames(finalNames);
      setRawVariables(finalVariables);
    }
  };

  const handleExcludeTagChange = async (tagName: string) => {
    let newSelectedTags: string[] = [];
    if (selectedExcludeTags.includes(tagName)) {
      newSelectedTags = selectedExcludeTags.filter(t => t !== tagName);
    } else {
      newSelectedTags = [...selectedExcludeTags, tagName];
    }
    setSelectedExcludeTags(newSelectedTags);
    await excludeTags(newSelectedTags);
  };

  /** Loads the people with these tags and leaves them out. */
  const excludeTags = async (newSelectedTags: string[]) => {
    if (newSelectedTags.length === 0) {
      const emptySet = new Set<string>();
      setExcludedTagNumbers(emptySet);
      reprocessNumbers(emptySet);
      return;
    }

    setIsExcluding(true);
    try {
      const fetchPromises = newSelectedTags.map(tag => 
        fetch(`/api/contacts?tag=${encodeURIComponent(tag)}`).then(res => res.json())
      );
      const results = await Promise.all(fetchPromises);
      
      const allExcluded = new Set<string>();
      results.forEach(data => {
        if (data.success && data.contacts) {
          data.contacts.forEach((c: any) => {
            const clean = normalizeNumber(c.phone || "");
            if (clean) allExcluded.add(clean);
          });
        }
      });
      setExcludedTagNumbers(allExcluded);
      reprocessNumbers(allExcluded);
    } catch (err) {
      toast.error("Error loading excluded contacts.");
    } finally {
      setIsExcluding(false);
    }
  };

  const handleSegmentSelect = async (segmentId: string) => {
    setSelectedSegment(segmentId);
    setSelectedTag("");
    setAdditionalFields([]);
    setAdditionalFieldsData([]);
    setInputMethod('tag');
    if (!segmentId) return;
    setLoadingSegment(true);
    try {
      const res = await fetch(`/api/segments/${segmentId}/contacts`);
      const data = await res.json();
      if (!data.success) throw new Error(data.error || "Couldn't load segment");
      if (data.contacts.length > 0) {
        setTagContacts(data.contacts);
        const numbers = data.contacts.map((c: any) => c.phone);
        const names = data.contacts.map((c: any) => c.name || "");
        const { finalNumbers, finalNames, finalVariables } = cleanAndValidateNumbers(numbers, names, [], [], [], excludedTagNumbers);
        setRawNumbers(finalNumbers);
        setRawNames(finalNames);
        setRawVariables(finalVariables);
        toast.success(`Loaded ${finalNumbers.length} valid numbers from segment: ${data.segment?.name || ""}`);
      } else {
        toast.error("No contacts match this segment right now");
        setTagContacts([]);
        setRawNumbers([]);
        setStats({ valid: 0, invalid: 0, duplicates: 0, optedOut: 0, excludedOut: 0 });
      }
    } catch (err: any) {
      toast.error(err.message || "Error loading segment");
    } finally {
      setLoadingSegment(false);
    }
  };

  const handleTagSelect = async (tagName: string) => {
    setSelectedTag(tagName);
    setSelectedSegment("");
    setAdditionalFields([]);
    setAdditionalFieldsData([]);
    setInputMethod('tag');
    if (!tagName) return;
    try {
      const res = await fetch(`/api/contacts?tag=${encodeURIComponent(tagName)}`);
      const data = await res.json();
      if (data.success && data.contacts.length > 0) {
        setTagContacts(data.contacts);
        const numbers = data.contacts.map((c: any) => c.phone);
        const names = data.contacts.map((c: any) => c.name || "");
        const { finalNumbers, finalNames, finalVariables } = cleanAndValidateNumbers(numbers, names, [], [], [], excludedTagNumbers);
        setRawNumbers(finalNumbers);
        setRawNames(finalNames);
        setRawVariables(finalVariables);
        toast.success(`Loaded ${finalNumbers.length} valid numbers from tag: ${tagName}`);
      } else {
        toast.error("No contacts found for this tag");
        setRawNumbers([]);
        setStats({ valid: 0, invalid: 0, duplicates: 0, optedOut: 0, excludedOut: 0 });
      }
    } catch (err) {
      toast.error("Error fetching contacts by tag");
    }
  };

  const handleTemplateSelect = (name: string, langOrPreserved?: string | string[]) => {
    let language: string | undefined;
    let preservedVars: string[] | undefined;
    if (Array.isArray(langOrPreserved)) preservedVars = langOrPreserved;
    else if (typeof langOrPreserved === "string" && langOrPreserved) language = langOrPreserved;

    let tmpl: any;
    if (language) tmpl = templates.find((t: any) => t.name === name && t.language === language);
    else tmpl = templates.find((t: any) => t.name === name);

    if (!tmpl) return;
    setSelectedTemplate(tmpl);

    const headerComp = tmpl.components?.find((c: any) => c.type === "HEADER");
    // An offer template brings its own photo and code (lib/offers.ts)
    const isOffer = tmpl.commerce?.kind === "LTO";
    const hFormat = (!isOffer && headerComp?.format) || "TEXT";
    setHeaderFormat(hFormat);
    setHeaderText(headerComp?.text || "");

    if (tmpl.language) setLanguageCode(tmpl.language);
    else setLanguageCode("en");

    if (["IMAGE", "VIDEO", "DOCUMENT"].includes(hFormat)) setMediaType(hFormat.toLowerCase());
    else {
      setMediaType("");
      setMediaUrl("");
      clearMediaFile();
    }

    const bodyComp = tmpl.components?.find((c: any) => c.type === "BODY");
    const text = bodyComp?.text || "";
    setBodyText(text);
    
    const varCount = tmpl.category === "AUTHENTICATION" ? Math.max(1, boxesIn(text)) : (text.match(/\{\{\d+\}\}/g) || []).length;
    setVariables(Array(varCount).fill(""));
    
    setUseRandomOtp(false);
    setOtpLength(4);
    setSelectedVarCols(Array(varCount).fill("skip"));
    setRawVariables([]);

    const footerComp = tmpl.components?.find((c: any) => c.type === "FOOTER");
    setFooterText(footerComp?.text || "");

    const buttonsComp = tmpl.components?.find((c: any) => c.type === "BUTTONS");
    setButtons(buttonsComp?.buttons || []);
  };

  const replaceVars = (text: string) => {
    let preview = text;
    variables.forEach((v, i) => {
      let displayVal = v;
      if (useRandomOtp && isAuthTemplate && i === 0) displayVal = "1234";
      else if (selectedVarCols[i] && selectedVarCols[i] !== "skip") displayVal = `[${selectedVarCols[i]}]`;
      preview = preview.replace(`{{${i + 1}}}`, displayVal || `{{${i + 1}}}`);
    });
    return preview;
  };

  const cleanAndValidateNumbers = (
    nums: string[], names: string[], rows: string[][] = [], 
    varIndices: number[] = [], additionalIndices: number[] = [], excludedSet: Set<string>
  ) => {
    const MAX_LIMIT = 50000;
    const seen = new Set();
    let valid = 0, invalid = 0, duplicates = 0, optedOut = 0, excludedOut = 0;
    const finalNumbers: string[] = [];
    const finalNames: string[] = [];
    const finalVariables: string[][] = [];
    const finalAdditionalData: string[][] = [];

    for (let index = 0; index < nums.length; index++) {
      const num = nums[index];
      if (!num || String(num).trim() === "") continue;
      
      const clean = normalizeNumber(num);
      if (!clean) continue;

      if (excludedSet.has(clean)) {
        excludedOut++;
        continue;
      }

      if (seen.has(clean)) {
        duplicates++;
        continue;
      } 
      seen.add(clean);

      if ((optedOutNumbers.includes(clean) || optedOutNumbers.includes(clean.slice(-10)))) {
        optedOut++;
        continue;
      }

      if (!numberOk(clean)) {
        invalid++;
        continue;
      }

      valid++;
      finalNumbers.push(clean);
      finalNames.push(names[index] || "");
      
      const contactVars = varIndices.map(vIdx => vIdx !== -1 ? (rows[index]?.[vIdx] || "") : "");
      finalVariables.push(contactVars);

      const contactAdditional = additionalIndices.map(aIdx => aIdx !== -1 ? (rows[index]?.[aIdx] || "") : "");
      finalAdditionalData.push(contactAdditional);

      if (finalNumbers.length >= MAX_LIMIT) {
        toast.error(`Limit of 50,000 numbers reached. Only the first 50,000 will be processed.`);
        break;
      }
    }
    setStats({ valid, invalid, duplicates, optedOut, excludedOut });
    return { finalNumbers, finalNames, finalVariables, finalAdditionalData };
  };

  const handleTextNumbers = () => {
    setInputMethod('text');
    setSelectedSegment("");
    const lines = rawText.split(/[\n,;]+/).map((n) => n.trim()).filter((n) => n);
    const { finalNumbers, finalNames, finalVariables } = cleanAndValidateNumbers(lines, lines.map(() => ""), [], [], [], excludedTagNumbers);
    setRawNumbers(finalNumbers);
    setRawNames(finalNames);
    setRawVariables(finalVariables);
    setAdditionalFields([]);
    setAdditionalFieldsData([]);
    if (finalNumbers.length > 0) toast.success(`Parsed ${finalNumbers.length} valid numbers`);
    else toast.error("No valid numbers found");
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    try {
      let rows: string[][] = [];
      if (file.name.endsWith(".xlsx") || file.name.endsWith(".xls")) {
        const XLSX = await import("xlsx");
        const data = await file.arrayBuffer();
        const workbook = XLSX.read(data, { type: "array", cellDates: false });
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: false, defval: "" });
        rows = jsonData
          .map((row: any) => row.map((cell: any) => String(cell || "").trim()))
          .filter((row: string[]) => row.length > 0 && row.some((cell) => cell !== ""));
      } else {
        const text = await file.text();
        rows = text.split(/\r?\n/).map((line) => line.split(/[,;\t]/).map((cell) => cell.trim())).filter((row) => row.length > 0 && row[0] !== "");
      }

      if (rows.length === 0) { toast.error("File is empty"); return; }

      const firstRow = rows[0] || [];
      const hasHeader = !firstRow.some((cell: any) => {
        const cleaned = String(cell).replace(/\D/g, "");
        return cleaned.length >= 7;
      });

      const headers = hasHeader ? rows[0] : rows[0].map((_, i) => `Column ${i + 1}`);
      const dataRows = hasHeader ? rows.slice(1) : rows;

      const MAX_LIMIT = 50000;
      if (dataRows.length > MAX_LIMIT) {
        toast.error(`❌ The file contains ${dataRows.length.toLocaleString()} numbers. The maximum limit is 50,000.`);
        setFileName(""); setFileHeaders([]); setFileRows([]); setUploadStep(1);
        return;
      }

      setFileHeaders(headers);
      setFileRows(dataRows);
      const phoneCol = headers.find((h) => /phone|mobile|number|cell|whatsapp/i.test(h)) || headers[0];
      const nameCol = headers.find((h) => /name|nama|nombre|first/i.test(h)) || "";
      setSelectedPhoneCol(phoneCol);
      setSelectedNameCol(nameCol || "skip");
      setAdditionalFields([]);
      setAdditionalFieldsData([]);
      setUploadStep(2);
    } catch (err) {
      toast.error("Failed to parse file.");
      setFileName("");
    }
  };

  const processFileColumns = () => {
    if (!selectedPhoneCol || selectedPhoneCol === "skip") { toast.error("Select Phone column"); return; }
    setInputMethod('file');
    setSelectedSegment("");
    
    const phoneIdx = fileHeaders.indexOf(selectedPhoneCol);
    const nameIdx = selectedNameCol && selectedNameCol !== "skip" ? fileHeaders.indexOf(selectedNameCol) : -1;
    const varIndices = selectedVarCols.map(col => col && col !== "skip" ? fileHeaders.indexOf(col) : -1);
    const additionalIndices = additionalFields.map(col => col && col !== "skip" ? fileHeaders.indexOf(col) : -1);

    const numbers: string[] = [];
    const names: string[] = [];
    fileRows.forEach(row => {
      numbers.push(row[phoneIdx] || "");
      names.push(nameIdx !== -1 ? row[nameIdx] || "" : "");
    });
    
    const { finalNumbers, finalNames, finalVariables, finalAdditionalData } = cleanAndValidateNumbers(
      numbers, names, fileRows, varIndices, additionalIndices, excludedTagNumbers
    );
    setRawNumbers(finalNumbers);
    setRawNames(finalNames);
    setRawVariables(finalVariables);
    setAdditionalFieldsData(finalAdditionalData);
    toast.success(`Extracted ${finalNumbers.length} valid numbers`);
  };

  const resetFileUpload = () => {
    setInputMethod(null);
    setSelectedSegment("");
    setUploadStep(1);
    setFileHeaders([]);
    setFileRows([]);
    setSelectedPhoneCol("");
    setSelectedNameCol("");
    setFileName("");
    setSelectedVarCols(variables.map(() => "skip"));
    setAdditionalFields([]);
    setAdditionalFieldsData([]);
  };

  const addAdditionalField = () => setAdditionalFields([...additionalFields, "skip"]);
  const removeAdditionalField = (index: number) => setAdditionalFields(additionalFields.filter((_, i) => i !== index));
  const updateAdditionalField = (index: number, value: string) => {
    const newArr = [...additionalFields];
    newArr[index] = value;
    setAdditionalFields(newArr);
  };

  const handleMediaFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error("File size exceeds the 5MB limit"); return; }
    setMediaFile(file);
    setMediaUrl("");
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    if (mediaType === "image" || mediaType === "video") setMediaPreview(URL.createObjectURL(file));
    else setMediaPreview(null);
  };

  const clearMediaFile = () => {
    if (mediaPreview) URL.revokeObjectURL(mediaPreview);
    setMediaFile(null);
    setMediaPreview(null);
  };

  const renderMediaInput = () => {
    if (!mediaType) return null;
    return (
      <div className="space-y-3">
        <div className="flex gap-2 bg-slate-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => { setMediaInputType("url"); clearMediaFile(); }}
            className={`flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${mediaInputType === "url" ? "bg-white shadow-sm text-emerald-700" : "text-slate-500 hover:text-slate-700"}`}
          >
            <Link size={14} /> URL
          </button>
          <button
            type="button"
            onClick={() => { setMediaInputType("upload"); setMediaUrl(""); }}
            className={`flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${mediaInputType === "upload" ? "bg-white shadow-sm text-emerald-700" : "text-slate-500 hover:text-slate-700"}`}
          >
            <Upload size={14} /> Upload
          </button>
        </div>
        {mediaInputType === "url" ? (
          <div className="relative">
            {mediaType === "image" && <ImageIcon className="absolute left-4 top-3.5 w-4 h-4 text-slate-400" />}
            {mediaType === "video" && <Film className="absolute left-4 top-3.5 w-4 h-4 text-slate-400" />}
            {mediaType === "document" && <FileText className="absolute left-4 top-3.5 w-4 h-4 text-slate-400" />}
            <input
              type="url"
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder={`Direct ${mediaType.charAt(0).toUpperCase() + mediaType.slice(1)} URL`}
              disabled={isAtLimit}
              className="w-full pl-10 pr-5 py-3.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-4 focus:ring-emerald-100 focus:border-emerald-500 focus:bg-white transition-all text-sm font-medium disabled:opacity-50"
            />
          </div>
        ) : (
          <div>
            {!mediaFile ? (
              <label className={`flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50 hover:bg-emerald-50/30 hover:border-emerald-300 transition-all ${isAtLimit ? "opacity-50 pointer-events-none" : "cursor-pointer"}`}>
                <div className="flex flex-col items-center justify-center pt-5 pb-6">
                  <Upload className="w-8 h-8 text-slate-400 mb-2" />
                  <p className="mb-1 text-sm text-slate-500 font-medium">Click to upload {mediaType.toLowerCase()}</p>
                  <p className="text-xs text-gray-400">
                    {mediaType === "image" && "PNG, JPG, WEBP up to 5MB"}
                    {mediaType === "video" && "MP4, 3GP up to 5MB"}
                    {mediaType === "document" && "PDF up to 5MB"}
                  </p>
                </div>
                <input type="file" className="hidden" accept={mediaType === "image" ? "image/*" : mediaType === "video" ? "video/*" : ".pdf"} onChange={handleMediaFileChange} />
              </label>
            ) : (
              <div className="relative border border-slate-200 rounded-xl overflow-hidden bg-slate-50 p-4">
                <button onClick={clearMediaFile} className="absolute top-2 right-2 z-10 p-1 bg-white/80 backdrop-blur-sm rounded-full shadow-md hover:bg-red-50 text-slate-600 hover:text-red-600 transition">
                  <X className="w-4 h-4" />
                </button>
                {mediaType === "image" && mediaPreview && <img src={mediaPreview} alt="Preview" className="w-full h-40 object-contain mx-auto rounded-lg" />}
                {mediaType === "video" && mediaPreview && <video src={mediaPreview} controls className="w-full h-40 object-contain mx-auto bg-black rounded-lg" />}
                {mediaType === "document" && (
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-red-100 rounded-lg"><FileText className="w-6 h-6 text-red-500" /></div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{mediaFile.name}</p>
                      <p className="text-xs text-slate-500">{(mediaFile.size / 1024 / 1024).toFixed(2)} MB</p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }; 

  const promptSave = (isSchedule: boolean) => {
    if (!campaignName || !selectedTemplate || rawNumbers.length === 0) { toast.error("Fill all required fields"); return; }
    if (nameStatus === "taken") { toast.error("Campaign name already exists."); return; }
    if (isAtLimit) { toast.error("Campaign limit reached."); return; }
    if (isSchedule && scheduleDate && new Date(scheduleDate).getTime() < Date.now() + 15 * 60000) { toast.error("Schedule 15 mins ahead"); return; }
    if (mediaType && mediaInputType === "url" && !mediaUrl) { toast.error("Please enter the media URL"); return; }
    if (mediaType && mediaInputType === "upload" && !mediaFile) { toast.error("Please upload the media file"); return; }

    setConsentChecked(false);
    setResponsibilityChecked(false);
    setPendingAction(isSchedule);
    setShowComplianceModal(true);
  };

  const [trackLinks, setTrackLinks] = useState(false);
  const hasLinks = !useRandomOtp && [variables, ...rawVariables].some((row) => row.some((v) => /https?:\/\//i.test(String(v ?? ""))));

  const handleSave = async () => {
    setShowComplianceModal(false);
    setSaving(true);
    try {
      let res;
      const isSchedule = pendingAction;
      const validAdditionalFields = additionalFields.filter(f => f && f !== "skip");
      const commonData = {
        legalConsent: consentToken("bulk"),
        trackLinks: hasLinks && trackLinks,
        name: campaignName,
        templateName: selectedTemplate.name,
        templateCategory: selectedTemplate.category,
        variables: useRandomOtp && variables.length < 2 ? [] : variables, 
        mappedVariables: rawVariables.length > 0 ? rawVariables : [], 
        generateOtp: useRandomOtp, 
        otpLength: useRandomOtp ? parseInt(otpLength.toString(), 10) : 0, 
        phoneNumbers: rawNumbers,
        names: rawNames,
        mediaType,
        languageCode,
        scheduledAt: isSchedule ? new Date(scheduleDate).toISOString() : null,
        additionalFields: validAdditionalFields,
        additionalFieldsData: additionalFieldsData.length > 0 ? additionalFieldsData : [],
        senderPhoneId,
      };

      if (mediaInputType === "upload" && mediaFile) {
        const formData = new FormData();
        Object.keys(commonData).forEach(key => formData.append(key, JSON.stringify((commonData as any)[key])));
        formData.append("mediaUrl", mediaUrl);
        formData.append("file", mediaFile);
        res = await fetch("/api/campaigns/save", { method: "POST", body: formData });
      } else {
        res = await fetch("/api/campaigns/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...commonData, mediaUrl }),
        });
      }

      if (res.status === 401) { toast.error("Session expired."); setTimeout(() => (window.location.href = "/"), 1500); return; }
      if (res.status === 429) {
        const data429 = await res.json();
        toast.error(data429.message || "Campaign limit reached", { autoClose: 8000 });
        if (data429.limitInfo) {
          setCampaignLimit((prev: any) => prev ? { ...prev, allowed: false, usage: { count: data429.limitInfo.currentUsage, resetAt: null }, remaining: 0 } : prev);
        }
        setSaving(false);
        return;
      }

      const data = await res.json();
      if (data.success) {
        toast.success(isSchedule ? "Scheduled!" : "Saved!");
        fetchLimits(); 
        setTimeout(() => (window.location.href = "/campaigns/list"), 1000);
      } else toast.error(data.message);
    } catch (err) {
      toast.error("Error");
    } finally {
      setSaving(false);
    }
  };

  if (status === "loading") return (
    <PageLoader />
  );
  if (status === "unauthenticated") return null;

  const previewMediaSrc = mediaInputType === "upload" && mediaPreview ? mediaPreview : mediaUrl;

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900 font-sans">
      <Sidebar />
      <div className="md:ml-64 p-4 sm:p-6 lg:p-10 overflow-y-auto min-h-screen">
        <div className="max-w-7xl mx-auto space-y-8 sm:space-y-10">
          
          {/* Header */}
          <PageHeader
            icon={Megaphone}
            title="Create Campaign"
            description="Set up your audience and broadcast WhatsApp messages instantly."
            actions={<>
                {campaignLimit && (
                  <div className={`hidden sm:flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold shrink-0 ${
                    isAtLimit ? "bg-red-50 border-red-200 text-red-700" : usagePercent >= 80 ? "bg-amber-50 border-amber-200 text-amber-700" : isLimitActive ? "bg-white border-slate-200 text-slate-600" : "bg-emerald-50 border-emerald-200 text-emerald-600"
                  }`}>
                    {isLimitActive ? (<><Gauge size={14} /> {campaignLimit.usage.count}/{campaignLimit.limit.max} {campaignLimit.limit.period !== "total" && `/${campaignLimit.limit.period}`}</>) : (<><InfinityIcon size={14} /> Unlimited</>)}
                  </div>
                )}
                {rawNumbers.length > 0 && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-700 ac-animate-scale-in">
                    <Users size={16} /> {rawNumbers.length.toLocaleString("en-IN")} Contacts
                  </div>
                )}
            </>}
          />

          {/* Limit Warning */}
          {isLimitActive && (
            <div className={`rounded-xl p-3 flex items-center gap-3 text-sm border ${isAtLimit ? "bg-red-50 border-red-200 text-red-700" : usagePercent >= 80 ? "bg-amber-50 border-amber-200 text-amber-700" : "bg-blue-50 border-blue-200 text-blue-600"}`}>
              {isAtLimit ? <AlertCircle size={16} className="shrink-0" /> : <Gauge size={16} className="shrink-0" />}
              <div className="flex-1">
                <span className="font-bold">{isAtLimit ? "Campaign limit reached!" : usagePercent >= 80 ? "Approaching campaign limit" : "Campaign usage"}</span>
                <span className="ml-2 opacity-80">{campaignLimit?.usage.count} of {campaignLimit?.limit.max} campaigns used {campaignLimit?.limit.period !== "total" && ` per ${campaignLimit?.limit.period}`}</span>
              </div>
              <div className="w-24 h-2 bg-white/60 rounded-full overflow-hidden shrink-0">
                <div className={`h-full rounded-full transition-all ${isAtLimit ? "bg-red-500" : usagePercent >= 80 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${usagePercent}%` }} />
              </div>
              <span className="text-xs font-bold shrink-0">{usagePercent}%</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 sm:gap-10">
            
            {/* Left Column */}
            <div className="lg:col-span-2 space-y-6 sm:space-y-8">
              
              {/* Campaign Details */}
              <div className="bg-white p-5 sm:p-8 rounded-3xl shadow-sm border border-slate-100 space-y-5 sm:space-y-6 hover:shadow-md transition-shadow duration-300">
                <label className="text-[11px] font-extrabold text-slate-800 uppercase tracking-widest flex items-center gap-2">
                  <Sparkles size={14} className="text-emerald-500" /> Campaign Details
                </label>
                <div>
                  <input
                    type="text"
                    value={campaignName}
                    onChange={handleCampaignNameChange}
                    placeholder="e.g. Diwali Dhamaka Offer"
                    disabled={isAtLimit}
                    className={`w-full px-5 py-3.5 bg-slate-50 border rounded-xl focus:ring-4 focus:ring-emerald-100 focus:border-emerald-500 focus:bg-white transition-all text-sm font-medium shadow-[inset_0_2px_4px_rgba(0,0,0,0.03)] disabled:opacity-50 disabled:cursor-not-allowed ${nameStatus === "taken" ? "border-red-400" : nameStatus === "available" ? "border-emerald-400" : "border-slate-200"}`}
                  />
                  {nameStatus === "taken" && <p className="text-xs text-red-600 font-medium mt-1.5 flex items-center gap-1"><AlertCircle size={12} /> This campaign name already exists. Please use another name.</p>}
                  {nameStatus === "available" && <p className="text-xs text-emerald-600 font-medium mt-1.5 flex items-center gap-1"><CheckCircle2 size={12} /> Name is available!</p>}
                  {nameStatus === "checking" && <p className="text-xs text-slate-500 font-medium mt-1.5 flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Checking availability...</p>}
                </div>

                {senders.length > 1 && (
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-slate-600">Send from</span>
                    <select value={senderPhoneId} onChange={(e) => chooseSender(e.target.value)} disabled={isAtLimit} className="w-full px-5 py-3.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-4 focus:ring-emerald-100 focus:border-emerald-500 focus:bg-white transition-all text-sm font-medium disabled:opacity-50">
                      {senders.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
                    </select>
                  </label>
                )}

                <select
                  value={selectedTemplate ? `${selectedTemplate.name}|${selectedTemplate.language}` : ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    const [name, lang] = val.split("|");
                    handleTemplateSelect(name, lang);
                  }}
                  disabled={isAtLimit}
                  className="w-full px-5 py-3.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-4 focus:ring-emerald-100 focus:border-emerald-500 focus:bg-white transition-all text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <option value="">Select Template</option>
                  {templates.map((t: any, i: number) => (
                    <option
                      key={`${t.name}-${t.language}-${i}`}
                      value={`${t.name}|${t.language}`}
                      disabled={String(t.status || "APPROVED").toUpperCase() !== "APPROVED"}
                    >
                      {t.name} ({t.language || "N/A"}){t.commerce?.kind === "LTO" ? " [OFFER]" : FILLED_KINDS.includes(t.commerce?.kind) ? "" : t.commerce?.kind ? " [SHOP]" : ""}
                      {String(t.status || "APPROVED").toUpperCase() !== "APPROVED" ? ` - ${String(t.status).replace(/_/g, " ")}` : ""}
                    </option>
                  ))}
                </select>

                {selectedTemplate && (
                  <p className="text-xs text-emerald-600 flex items-center gap-1.5 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-100">
                    🌐 Language: <span className="font-bold">{languageCode}</span>
                  </p>
                )}

                {renderMediaInput()}

                {variables.length > 0 && (
                  <div className="space-y-4 pt-5 border-t border-slate-100">
                    <label className="text-[11px] font-extrabold text-slate-700 flex items-center gap-2 uppercase tracking-widest">
                      <Sparkles size={12} className="text-indigo-500" /> Template Variables
                    </label>
                    {isAuthTemplate && (
                      <div className="bg-purple-50/50 border border-purple-100 rounded-xl p-4 space-y-3">
                        <label className="flex items-center gap-3 cursor-pointer">
                          <input type="checkbox" checked={useRandomOtp} onChange={(e) => setUseRandomOtp(e.target.checked)} className="w-4 h-4 accent-purple-600" />
                          <span className="text-sm font-bold text-purple-800 flex items-center gap-2"><ShieldCheck size={14} /> Generate Random OTP for each contact</span>
                        </label>
                        {useRandomOtp && (
                          <div className="flex items-center gap-3 pl-7">
                            <label className="text-xs font-medium text-purple-700">Number of digits:</label>
                            <input type="number" min="4" max="8" value={otpLength} onChange={(e) => setOtpLength(Math.max(4, Math.min(8, parseInt(e.target.value) || 4)))} className="w-20 px-3 py-1.5 bg-white border border-purple-200 rounded-lg text-sm focus:ring-2 focus:ring-purple-100 focus:border-purple-500" />
                          </div>
                        )}
                      </div>
                    )}
                    {(!useRandomOtp || variables.length > 1) && (
                      variables.map((v, i) => {
                        if (useRandomOtp && i === 0) return null; // the code itself
                        const isMapped = selectedVarCols[i] && selectedVarCols[i] !== "skip";
                        return (
                          <div key={i} className="relative">
                            <div className="absolute left-3 top-2.5 text-[10px] font-bold text-indigo-500 bg-indigo-50 px-1.5 py-0.5 rounded">{`{{${i + 1}}}`}</div>
                            <input
                              type="text"
                              value={isMapped ? `From Column: ${selectedVarCols[i]}` : v}
                              onChange={(e) => { const u = [...variables]; u[i] = e.target.value; setVariables(u); }}
                              placeholder="Enter static value..."
                              disabled={isMapped || isAtLimit}
                              className="w-full pl-20 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:ring-4 focus:ring-indigo-100 focus:border-indigo-500 focus:bg-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                            />
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {/* Live Preview */}
              {selectedTemplate && (
                <div className="bg-white p-5 sm:p-6 rounded-3xl shadow-sm border border-slate-100 hover:shadow-md transition-shadow duration-300">
                  <label className="text-[11px] font-extrabold text-slate-800 uppercase tracking-widest mb-5 block">Live Preview</label>
                  <div className="bg-[#efeae2] p-4 rounded-2xl w-full max-w-xs sm:max-w-sm mx-auto shadow-inner border border-slate-200 relative overflow-hidden">
                    <div className="absolute inset-0 opacity-[0.04]" style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23000000' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")" }}></div>
                    <div className="relative flex justify-end">
                      <div className="bg-white rounded-xl rounded-tr-sm shadow-sm text-sm text-gray-800 leading-relaxed max-w-[95%] overflow-hidden">
                        {mediaType === "image" && (
                          <div className="w-full bg-slate-100">
                            {previewMediaSrc ? <img src={previewMediaSrc} alt="Preview" className="w-full h-48 object-cover" /> : <div className="w-full h-48 flex items-center justify-center text-slate-400"><ImageIcon size={32} /></div>}
                          </div>
                        )}
                        {mediaType === "video" && (
                          <div className="w-full bg-slate-900 h-48 flex items-center justify-center relative">
                            <Film className="text-white/50" size={32} />
                            <div className="absolute inset-0 flex items-center justify-center"><div className="w-12 h-12 bg-white/20 rounded-full flex items-center justify-center"><div className="w-0 h-0 border-t-[8px] border-t-transparent border-b-[8px] border-b-transparent border-l-[14px] border-l-white ml-1"></div></div></div>
                          </div>
                        )}
                        {mediaType === "document" && (
                          <div className="w-full bg-slate-100 p-4 flex items-center gap-3">
                            <FileText className="text-red-500" size={28} />
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-bold text-slate-800 truncate">{mediaFile ? mediaFile.name : previewMediaSrc ? previewMediaSrc.split("/").pop() : "Document.pdf"}</p>
                              <p className="text-[10px] text-slate-500">PDF Document</p>
                            </div>
                          </div>
                        )}
                        <div className="p-3">
                          {headerFormat === "TEXT" && headerText && <p className="font-bold text-emerald-900 whitespace-pre-wrap mb-1 text-xs sm:text-sm">{replaceVars(headerText)}</p>}
                          <p className="whitespace-pre-wrap text-[12px] sm:text-[13px]">{replaceVars(bodyText)}</p>
                          {footerText && <p className="text-[10px] text-slate-500 mt-2">{footerText}</p>}
                        </div>
                        {buttons.length > 0 && (
                          <div className="border-t border-slate-100">
                            {buttons.map((btn, i) => (
                              <div key={i} className={`py-2.5 text-center text-emerald-700 font-medium text-xs hover:bg-slate-50 cursor-pointer ${i < buttons.length - 1 ? "border-b border-slate-100" : ""}`}>
                                {buttonText(btn)}
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="px-3 pb-2 flex items-center justify-end gap-1 -mt-1">
                          <p className="text-[9px] text-gray-500">12:00 PM</p>
                          <CheckCircle2 size={12} className="text-blue-500" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column */}
            <div className="lg:col-span-3 space-y-6 sm:space-y-8">
              
              {/* Audience Details */}
              <div className="bg-white p-5 sm:p-8 rounded-3xl shadow-sm border border-slate-100 space-y-5 sm:space-y-6 hover:shadow-md transition-shadow duration-300">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <label className="text-[11px] font-extrabold text-slate-800 uppercase tracking-widest">Target Audience</label>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <Globe size={14} className="text-slate-400 hidden sm:block" />
                    <CountrySelect value={selectedCountryCode} onChange={changeCountry} countries={countries} disabled={isAtLimit} className="w-full sm:w-56 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold focus:ring-4 focus:ring-emerald-100 focus:border-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed" />
                  </div>
                </div>

                {/* Load from Segment */}
                <div className="bg-indigo-50/50 border border-indigo-100 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-extrabold text-indigo-800 uppercase tracking-widest flex items-center gap-2">
                      <Filter size={14} /> Load from Segment
                    </label>
                    <a href="/segments" target="_blank" className="text-[11px] font-bold text-indigo-600 hover:underline">Manage segments</a>
                  </div>
                  <div className="relative">
                    <select value={selectedSegment} onChange={(e) => handleSegmentSelect(e.target.value)} disabled={loadingSegment} className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:ring-4 focus:ring-indigo-100 focus:border-indigo-500 transition-all font-medium disabled:opacity-60">
                      <option value="">-- Select a Segment to Load Contacts --</option>
                      {segments.map((s) => <option key={s._id} value={s._id}>{s.name}{s.lastCount != null ? ` (${Number(s.lastCount).toLocaleString()})` : ""}</option>)}
                    </select>
                    {loadingSegment && <Loader2 size={16} className="animate-spin text-indigo-500 absolute right-10 top-1/2 -translate-y-1/2" />}
                  </div>
                  {segments.length === 0 && <p className="text-xs text-slate-500">No segments yet — create one on the Segments page.</p>}
                </div>

                {/* Include Tags */}
                <div className="bg-purple-50/50 border border-purple-100 rounded-xl p-4 space-y-2">
                  <label className="text-[11px] font-extrabold text-purple-800 uppercase tracking-widest flex items-center gap-2">
                    <TagIcon size={14} /> Include Contacts from Tag
                  </label>
                  <select value={selectedTag} onChange={(e) => handleTagSelect(e.target.value)} className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:ring-4 focus:ring-purple-100 focus:border-purple-500 transition-all font-medium">
                    <option value="">-- Select a Tag to Load Contacts --</option>
                    {tags.map((t) => <option key={t._id} value={t.name}>{t.name}</option>)}
                  </select>
                </div>

                {/* Exclude Tags */}
                <div ref={excludeDropdownRef} className="bg-rose-50/50 border border-rose-100 rounded-xl p-4 space-y-2 relative">
                  <label className="text-[11px] font-extrabold text-rose-800 uppercase tracking-widest flex items-center gap-2">
                    <Scissors size={14} /> Exclude Contacts by Tags
                  </label>
                  <button type="button" onClick={() => setIsExcludeDropdownOpen(!isExcludeDropdownOpen)} className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-medium flex items-center justify-between focus:ring-4 focus:ring-rose-100 focus:border-rose-500 transition-all">
                    <span className="truncate flex items-center gap-2">
                      {isExcluding ? <Loader2 size={14} className="animate-spin" /> : <Filter size={14} className="text-slate-400" />}
                      {selectedExcludeTags.length > 0 ? `${selectedExcludeTags.length} tags selected` : "Select tags to exclude"}
                    </span>
                    <ChevronDown size={16} className={`text-slate-400 transition-transform ${isExcludeDropdownOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isExcludeDropdownOpen && (
                    <div className="absolute z-10 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                      {tags.length > 0 ? tags.map((t) => (
                        <label key={t._id} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer capitalize">
                          <input type="checkbox" checked={selectedExcludeTags.includes(t.name)} onChange={() => handleExcludeTagChange(t.name)} className="w-4 h-4 accent-rose-500" />
                          {t.name}
                        </label>
                      )) : <p className="px-4 py-2 text-xs text-slate-400 italic">No tags available</p>}
                    </div>
                  )}
                  {selectedExcludeTags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {selectedExcludeTags.map(tag => (
                        <span key={tag} className="px-2 py-1 bg-rose-100 text-rose-800 rounded-md text-[10px] font-semibold flex items-center gap-1 capitalize">
                          {tag}
                          <button type="button" onClick={() => handleExcludeTagChange(tag)} className="hover:bg-rose-200 rounded-full p-0.5"><X size={10} /></button>
                        </span>
                      ))}
                    </div>
                  )}
                  {excludedTagNumbers.size > 0 && (
                    <p className="text-xs text-rose-600 font-medium pt-1 flex items-center gap-1"><Ban size={12} /> {excludedTagNumbers.size} contacts marked for exclusion.</p>
                  )}
                </div>

                {/* Upload Section */}
                {uploadStep === 1 ? (
                  <div className="relative border-2 border-dashed border-slate-200 rounded-2xl p-6 sm:p-10 text-center hover:bg-emerald-50/30 hover:border-emerald-300 transition-all h-48 sm:h-56 flex flex-col items-center justify-center group cursor-pointer">
                    <input type="file" accept=".csv,.txt,.xlsx,.xls" onChange={handleFileUpload} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
                    <div className="w-12 h-12 sm:w-14 sm:h-14 bg-emerald-50 rounded-2xl flex items-center justify-center mb-4 group-hover:bg-emerald-100 group-hover:scale-110 transition-all duration-300 shadow-sm">
                      <Upload className="w-6 h-6 sm:w-7 sm:h-7 text-emerald-600" />
                    </div>
                    <p className="text-sm sm:text-base font-bold text-slate-700">Upload Excel or CSV File</p>
                    <p className="text-xs text-slate-400 mt-1 font-medium">Supports .xlsx, .xls, .csv, .txt (Max 50k)</p>
                  </div>
                ) : (
                  <div className="border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white rounded-2xl p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-emerald-100 shadow-sm min-w-0">
                        <FileSpreadsheet className="w-5 h-5 text-emerald-600 shrink-0" />
                        <p className="text-sm font-bold text-emerald-900 truncate">{fileName}</p>
                      </div>
                      <button onClick={resetFileUpload} className="text-xs text-red-500 hover:text-red-700 flex items-center gap-1.5 hover:underline font-bold bg-red-50 px-3 py-1.5 rounded-lg transition-colors shrink-0">
                        <RotateCcw size={12} /> Change
                      </button>
                    </div>
                    <select value={selectedPhoneCol} onChange={(e) => setSelectedPhoneCol(e.target.value)} className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:ring-4 focus:ring-emerald-100 focus:border-emerald-500 transition-all font-medium">
                      <option value="skip">-- Select Phone Column --</option>
                      {fileHeaders.map((h, i) => <option key={i} value={h}>📱 {h}</option>)}
                    </select>
                    <select value={selectedNameCol} onChange={(e) => setSelectedNameCol(e.target.value)} className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:ring-4 focus:ring-emerald-100 focus:border-emerald-500 transition-all font-medium">
                      <option value="skip">-- Select Name Column (Optional) --</option>
                      {fileHeaders.map((h, i) => <option key={i} value={h}>👤 {h}</option>)}
                    </select>

                    <div className="space-y-2 mt-2 pt-2 border-t border-emerald-100">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-extrabold text-emerald-800 uppercase tracking-widest flex items-center gap-2"><Plus size={12} /> Additional Fields (Optional)</p>
                        <button type="button" onClick={addAdditionalField} className="text-xs text-emerald-600 hover:text-emerald-700 flex items-center gap-1.5 font-bold bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg transition-colors">
                          <Plus size={12} /> Add Field
                        </button>
                      </div>
                      {additionalFields.length === 0 && <p className="text-[11px] text-slate-400 italic pl-1">Click &quot;Add Field&quot; to fetch more columns from your Excel file (e.g. Email, City, etc.). These will appear in your report.</p>}
                      {additionalFields.map((field, i) => (
                        <div key={i} className="flex gap-2 items-center">
                          <select value={field} onChange={(e) => updateAdditionalField(i, e.target.value)} className="flex-1 px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:ring-4 focus:ring-emerald-100 focus:border-emerald-500 transition-all font-medium">
                            <option value="skip">-- Select Additional Column {i + 1} --</option>
                            {fileHeaders.map((h, idx) => <option key={idx} value={h}>📋 {h}</option>)}
                          </select>
                          <button type="button" onClick={() => removeAdditionalField(i)} className="p-2.5 bg-red-50 text-red-500 hover:bg-red-100 rounded-xl transition-colors" title="Remove field">
                            <X size={16} />
                          </button>
                        </div>
                      ))}
                    </div>

                    {variables.length > 0 && !useRandomOtp && (
                      <div className="space-y-2 mt-2 pt-2 border-t border-emerald-100">
                        <p className="text-[11px] font-extrabold text-emerald-800 uppercase tracking-widest flex items-center gap-2"><Sparkles size={12} /> Map Template Variables</p>
                        {variables.map((v, i) => (
                          <select key={i} value={selectedVarCols[i] || "skip"} onChange={(e) => { const newArr = [...selectedVarCols]; newArr[i] = e.target.value; setSelectedVarCols(newArr); }} className="w-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm focus:ring-4 focus:ring-emerald-100 focus:border-emerald-500 transition-all font-medium">
                            <option value="skip">-- Variable {i + 1} Column (Optional) --</option>
                            {fileHeaders.map((h, idx) => <option key={idx} value={h}>🔗 {h}</option>)}
                          </select>
                        ))}
                      </div>
                    )}

                    <button onClick={processFileColumns} className="w-full px-5 py-3.5 bg-gradient-to-r from-emerald-500 to-teal-500 text-white rounded-xl text-sm font-bold hover:from-emerald-600 hover:to-teal-600 transition-all shadow-md flex items-center justify-center gap-2 transform hover:-translate-y-0.5">
                      <Sparkles size={16} /> Extract Audience
                    </button>
                  </div>
                )}

                {/* Manual Text Input */}
                <div className="relative">
                  <textarea
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="Or manually paste numbers (comma or newline separated)..."
                    className="w-full pl-5 pr-24 sm:pr-28 py-4 bg-slate-50 border border-slate-200 rounded-xl resize-none focus:ring-4 focus:ring-emerald-100 focus:border-emerald-500 focus:bg-white transition-all h-32 text-sm font-mono"
                  />
                  <button onClick={handleTextNumbers} className="absolute right-3 bottom-3 px-5 py-2 bg-gradient-to-r from-indigo-500 to-purple-500 text-white rounded-lg text-xs font-bold hover:from-indigo-600 hover:to-purple-600 transition-all shadow-md flex items-center gap-1.5 transform hover:-translate-y-0.5">
                    <Send size={12} /> Parse
                  </button>
                </div>

                {/* Stats UI */}
                {rawNumbers.length > 0 || stats.excludedOut > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:gap-4 text-center pt-2">
                    <div className="bg-gradient-to-br from-emerald-50 to-white p-4 rounded-2xl border border-emerald-100 shadow-sm hover:shadow-md hover:-translate-y-1 transition-all duration-200">
                      <p className="text-3xl font-extrabold text-emerald-600">{stats.valid}</p>
                      <p className="text-[10px] text-emerald-700 font-bold uppercase tracking-widest mt-1 flex items-center justify-center gap-1"><CheckCircle2 size={10} /> Valid</p>
                    </div>
                    <div className="bg-gradient-to-br from-red-50 to-white p-4 rounded-2xl border border-red-100 shadow-sm hover:shadow-md hover:-translate-y-1 transition-all duration-200">
                      <p className="text-3xl font-extrabold text-red-600">{stats.invalid}</p>
                      <p className="text-[10px] text-red-700 font-bold uppercase tracking-widest mt-1 flex items-center justify-center gap-1"><AlertCircle size={10} /> Invalid</p>
                    </div>
                    <div className="bg-gradient-to-br from-amber-50 to-white p-4 rounded-2xl border border-amber-100 shadow-sm hover:shadow-md hover:-translate-y-1 transition-all duration-200">
                      <p className="text-3xl font-extrabold text-amber-600">{stats.duplicates}</p>
                      <p className="text-[10px] text-amber-700 font-bold uppercase tracking-widest mt-1 flex items-center justify-center gap-1"><RotateCcw size={10} /> Duplicates</p>
                    </div>
                    <div className="bg-gradient-to-br from-slate-100 to-white p-4 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md hover:-translate-y-1 transition-all duration-200">
                      <p className="text-3xl font-extrabold text-slate-600">{stats.optedOut}</p>
                      <p className="text-[10px] text-slate-700 font-bold uppercase tracking-widest mt-1 flex items-center justify-center gap-1"><Ban size={10} /> Opted Out</p>
                    </div>
                    <div className="bg-gradient-to-br from-rose-50 to-white p-4 rounded-2xl border border-rose-100 shadow-sm hover:shadow-md hover:-translate-y-1 transition-all duration-200">
                      <p className="text-3xl font-extrabold text-rose-600">{stats.excludedOut}</p>
                      <p className="text-[10px] text-rose-700 font-bold uppercase tracking-widest mt-1 flex items-center justify-center gap-1"><Scissors size={10} />Excluded</p>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Schedule & Actions */}
              <div className="bg-white p-5 sm:p-8 rounded-3xl shadow-sm border border-slate-100 hover:shadow-md transition-shadow duration-300">
                <div className="flex flex-col gap-6">
                  <div className="w-full">
                    <label className="text-[11px] font-extrabold text-slate-800 flex items-center gap-2 uppercase tracking-widest mb-2">
                      <Clock size={14} className="text-indigo-500" /> Schedule Campaign (Optional)
                    </label>
                    <input type="datetime-local" value={scheduleDate} onChange={(e) => setScheduleDate(e.target.value)} min={toLocalInput(new Date(Date.now() + 15 * 60000))} className="w-full px-5 py-3.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-4 focus:ring-indigo-100 focus:border-indigo-500 focus:bg-white transition-all text-sm font-medium" />
                    <p className="text-[10px] text-amber-600 bg-amber-50 p-2 rounded-lg border border-amber-100 flex items-center gap-1.5 mt-2 font-bold"><AlertCircle size={10} /> Must be at least 15 mins in advance.</p>
                  </div>

                  <CampaignLimitNotice phones={rawNumbers} />

                  <div className="flex flex-col sm:flex-row gap-3">
                    <button onClick={() => promptSave(false)} disabled={saving || isAtLimit || nameStatus === "taken"} className="flex-1 sm:flex-none px-8 py-3.5 bg-slate-100 border border-slate-200 rounded-xl font-bold hover:bg-slate-200 flex items-center justify-center gap-2 text-sm transition-colors text-slate-700 shadow-sm disabled:opacity-40 disabled:cursor-not-allowed">
                      <FileSpreadsheet size={16} /> Save Draft
                    </button>
                    <button onClick={() => promptSave(true)} disabled={saving || !scheduleDate || isAtLimit || nameStatus === "taken"} className="flex-1 sm:flex-none px-8 py-3.5 bg-gradient-to-r from-indigo-500 to-purple-500 text-white rounded-xl font-bold hover:from-indigo-600 hover:to-purple-600 flex items-center justify-center gap-2 text-sm disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-md transform hover:-translate-y-0.5">
                      <Clock size={16} /> Schedule
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Compliance Modal */}
      {showComplianceModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-md z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-300">
          <div className="bg-white rounded-none sm:rounded-3xl shadow-2xl w-full h-full sm:w-auto sm:h-auto sm:max-w-lg sm:max-h-[70vh] flex flex-col overflow-hidden border border-slate-100">
            
            <div className="relative bg-gradient-to-br from-emerald-50 via-white to-teal-50 px-5 sm:px-6 pt-6 pb-4 text-center border-b border-slate-100 shrink-0">
              <button onClick={() => setShowComplianceModal(false)} className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors">
                <X size={18} />
              </button>
              <div className="w-14 h-14 bg-gradient-to-br from-emerald-400 to-teal-500 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-lg shadow-emerald-200/50 rotate-3">
                <ShieldCheck className="w-7 h-7 text-white -rotate-3" />
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">Compliance & Responsibility</h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1 font-medium">Please review and accept the terms to proceed.</p>
            </div>

            <div className="p-5 space-y-3 overflow-y-auto flex-1 overscroll-contain">
              {hasLinks && (
                <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 cursor-pointer">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" checked={trackLinks} onChange={(e) => setTrackLinks(e.target.checked)} />
                  <span><b>Track link clicks.</b> The links in your message will be replaced with a short link from your dashboard address, so the report can show who clicked.</span>
                </label>
              )}

              <LegalConfirm kind="bulk" onChange={(ok) => { setConsentChecked(ok); setResponsibilityChecked(ok); }} />

              <div className="bg-amber-50/80 border border-amber-200 text-amber-800 p-3 rounded-xl text-[11px] sm:text-xs font-medium flex items-start gap-2.5">
                <div className="p-1 bg-amber-100 rounded-md shrink-0"><AlertCircle size={14} className="text-amber-600" /></div>
                <span className="leading-relaxed">Please ensure you have recipient consent before sending this campaign. By continuing, you agree to the {brand.name} Terms of Service and WhatsApp Business Messaging Policies.</span>
              </div>
            </div>

            <div className="flex gap-3 p-5 bg-slate-50/50 border-t border-slate-100 shrink-0 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
              <button onClick={() => setShowComplianceModal(false)} className="flex-1 px-4 py-3 bg-white border border-slate-200 text-slate-700 rounded-xl font-bold text-xs sm:text-sm hover:bg-slate-100 transition-colors shadow-sm">Cancel</button>
              <button onClick={handleSave} disabled={!consentChecked || !responsibilityChecked || saving} className="flex-[2] px-4 py-3 bg-gradient-to-r from-emerald-500 to-teal-500 text-white rounded-xl font-bold text-xs sm:text-sm hover:from-emerald-600 hover:to-teal-600 transition-all disabled:from-slate-300 disabled:to-slate-300 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20">
                {saving ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                {saving ? "Saving..." : "I Confirm & Continue"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
