/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { mediaSrc } from "@/components/meta/mediaSrc";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Rocket, MousePointerClick, Megaphone, Heart, UserPlus, Wallet, Users, LayoutTemplate, Image as ImageIcon, ClipboardCheck, Check, ChevronLeft,
  ChevronRight, Search, X, MapPin, Sparkles, Info, AlertTriangle, ImagePlus, Globe, MoreHorizontal, ThumbsUp, MessageCircle, Share2, PauseCircle,
  PartyPopper, ShieldAlert, Hash, Languages, Ban, Eye, RotateCcw, Link2, Crosshair, ShieldCheck, Film, GalleryHorizontal, Repeat2, Store,
} from "lucide-react";
import { MetaPage, useMetaStatus, useToast, api, card, btn, input, Spinner, fmtMoney, fmtNum, AccountAvatar, accountLabel } from "@/components/meta/MetaUI";
import { useAdAccount, AdAccountPicker } from "@/components/meta/AdsBar";
import MediaCheck from "@/components/meta/MediaCheck";
import { FacebookIcon, InstagramIcon, MessengerIcon } from "@/components/meta/BrandIcons";

const OBJECTIVES = [
  { id: "OUTCOME_TRAFFIC", label: "Traffic", icon: MousePointerClick, text: "Send people to your website or WhatsApp link.", tone: "from-sky-500 to-blue-600" },
  { id: "OUTCOME_LEADS", label: "Leads", icon: UserPlus, text: "Collect names & phone numbers with an instant form. Leads land in your CRM.", tone: "from-emerald-500 to-teal-600" },
  { id: "OUTCOME_ENGAGEMENT", label: "Engagement", icon: Heart, text: "Get more likes, comments and shares.", tone: "from-pink-500 to-rose-600" },
  { id: "OUTCOME_AWARENESS", label: "Awareness", icon: Megaphone, text: "Show your ad to as many people as possible.", tone: "from-violet-500 to-purple-600" },
  { id: "MESSAGES", label: "Messages", icon: MessageCircle, text: "Start chats on WhatsApp, Messenger or Instagram. New chats land in AllChat.", tone: "from-[#25D366] to-emerald-600" },
] as const;

type Format = "image" | "video" | "carousel" | "existing";
type Destination = "website" | "whatsapp" | "messenger" | "instagram";
type Card = { imageUrl: string; headline: string; description: string; link: string };
const newCard = (): Card => ({ imageUrl: "", headline: "", description: "", link: "" });

const STEPS = [
  { label: "Goal", icon: Rocket },
  { label: "Budget", icon: Wallet },
  { label: "Audience", icon: Users },
  { label: "Placements", icon: LayoutTemplate },
  { label: "Ad", icon: ImageIcon },
  { label: "Review", icon: ClipboardCheck },
];

const FB_POS = [
  ["feed", "Facebook Feed"],
  ["story", "Facebook Stories"],
  ["facebook_reels", "Facebook Reels"],
  ["video_feeds", "Video feeds"],
  ["marketplace", "Marketplace"],
  ["right_hand_column", "Right column"],
  ["search", "Search results"],
];
const IG_POS = [
  ["stream", "Instagram Feed"],
  ["story", "Instagram Stories"],
  ["reels", "Instagram Reels"],
  ["explore", "Explore"],
  ["explore_home", "Explore home"],
  ["profile_feed", "Profile feed"],
];
const CTAS: [string, string][] = [
  ["LEARN_MORE", "Learn more"],
  ["SHOP_NOW", "Shop now"],
  ["SIGN_UP", "Sign up"],
  ["CONTACT_US", "Contact us"],
  ["BOOK_TRAVEL", "Book now"],
  ["GET_OFFER", "Get offer"],
  ["GET_QUOTE", "Get quote"],
  ["APPLY_NOW", "Apply now"],
  ["ORDER_NOW", "Order now"],
  ["SUBSCRIBE", "Subscribe"],
  ["DOWNLOAD", "Download"],
  ["WHATSAPP_MESSAGE", "Send WhatsApp message"],
];
const QUICK_COUNTRIES: [string, string][] = [
  ["IN", "India"],
  ["US", "United States"],
  ["GB", "United Kingdom"],
  ["AE", "UAE"],
  ["CA", "Canada"],
  ["AU", "Australia"],
  ["SG", "Singapore"],
];
const SPECIAL = [
  ["HOUSING", "Housing"],
  ["EMPLOYMENT", "Employment"],
  ["FINANCIAL_PRODUCTS_SERVICES", "Credit / financial"],
  ["ISSUES_ELECTIONS_POLITICS", "Social issues, elections or politics"],
];

type Loc = { key: string; type: string; name: string; label?: string; radius?: number; exclude?: boolean; countryCode?: string; lat?: number; lng?: number };

// The map uses browser-only APIs, so it is loaded on the client only
const TargetMap = dynamic(() => import("@/components/meta/TargetMap"), {
  ssr: false,
  loading: () => <div className="flex h-[340px] items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-xs text-slate-400">Loading map…</div>,
});
const PIN_RADII = [1, 2, 3, 5, 8, 10, 15, 20, 25, 40, 50, 80];

const LOC_TYPE: Record<string, string> = {
  country: "Country",
  region: "State",
  city: "City",
  zip: "PIN code",
  subcity: "Area",
  neighborhood: "Neighbourhood",
  geo_market: "Market",
  custom: "Pinned area",
};
/** Meta accepts 17–80 km around a city. */
const RADII = [17, 20, 25, 30, 40, 50, 60, 80];

const todayLocal = () => {
  const d = new Date(Date.now() + 15 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export default function CreateAdPage() {
  const { status, loading } = useMetaStatus();
  const [toast, show] = useToast();
  const { act, setAct, account } = useAdAccount(status);
  const cur = account?.currency || "INR";
  const [step, setStep] = useState(0);
  const [mountedAt] = useState(() => Date.now());

  // Draft
  const [objective, setObjective] = useState<string>("OUTCOME_TRAFFIC");
  const [name, setName] = useState("");
  const [special, setSpecial] = useState<string[]>([]);
  const [budgetType, setBudgetType] = useState<"daily" | "lifetime">("daily");
  const [budget, setBudget] = useState<number>(500);
  const [startTime, setStartTime] = useState(todayLocal());
  const [endTime, setEndTime] = useState("");
  const [countries, setCountries] = useState<string[]>(["IN"]);
  const [locations, setLocations] = useState<Loc[]>([]);
  const [locales, setLocales] = useState<{ key: number; name: string }[]>([]);
  const [addMode, setAddMode] = useState<"include" | "exclude">("include");
  const [pinMode, setPinMode] = useState(false);
  const [coordCache, setCoordCache] = useState<Record<string, { lat: number; lng: number }>>({});
  /** Google search + map; undefined while asking */
  const [gmap, setGmap] = useState<{ google: boolean; problem?: string } | undefined>();
  useEffect(() => {
    api("/api/meta/ads/map?type=config").then(setGmap).catch(() => setGmap({ google: false }));
  }, []);
  const [advantage, setAdvantage] = useState(false);
  const [urlTags, setUrlTags] = useState("");
  const [suggestions, setSuggestions] = useState<{ id: string; name: string; size: number }[]>([]);
  const [savedDraft, setSavedDraft] = useState<any | null>(null);
  const [ageMin, setAgeMin] = useState(18);
  const [ageMax, setAgeMax] = useState(65);
  const [gender, setGender] = useState<0 | 1 | 2>(0);
  const [interests, setInterests] = useState<{ id: string; name: string }[]>([]);
  const [autoPlacements, setAutoPlacements] = useState(true);
  const [fbPos, setFbPos] = useState<string[]>(["feed", "story", "facebook_reels"]);
  const [igPos, setIgPos] = useState<string[]>(["stream", "story", "reels"]);
  const [pageId, setPageId] = useState("");
  const [igId, setIgId] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [primaryText, setPrimaryText] = useState("");
  const [headline, setHeadline] = useState("");
  const [description, setDescription] = useState("");
  const [link, setLink] = useState("");
  const [cta, setCta] = useState("LEARN_MORE");
  const [leadFormId, setLeadFormId] = useState("");
  const [format, setFormat] = useState<Format>("image");
  const [destination, setDestination] = useState<Destination>("website");
  const [videoUrl, setVideoUrl] = useState("");
  const [thumbUrl, setThumbUrl] = useState("");
  const [cards, setCards] = useState<Card[]>([newCard(), newCard()]);
  const [existingPostId, setExistingPostId] = useState("");
  const [existingPlatform, setExistingPlatform] = useState<"facebook" | "instagram">("facebook");
  const [bidStrategy, setBidStrategy] = useState<"LOWEST_COST_WITHOUT_CAP" | "COST_CAP">("LOWEST_COST_WITHOUT_CAP");
  const [bidAmount, setBidAmount] = useState<number>(0);
  const [previews, setPreviews] = useState<{ format: string; label: string; src: string | null; error?: string | null }[] | null>(null);
  const [previewTab, setPreviewTab] = useState(0);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState("");

  const [forms, setForms] = useState<any[] | null>(null);
  const [estimate, setEstimate] = useState<{
    lower: number;
    upper: number;
    error?: string;
    daily?: { reach: number; impressions: number; results: number } | null;
    minDailyBudget?: number | null;
    sentences?: { title: string; lines: string[] }[];
    droppedCountries?: string[];
  } | null>(null);
  const [estimating, setEstimating] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const uploading = uploadingKey === "main";
  const [creating, setCreating] = useState(false);
  const [done, setDone] = useState<any | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const pages = useMemo(() => (status?.accounts || []).filter((a) => a.platform === "facebook" && a.enabled), [status]);
  const igForPage = (status?.accounts || []).find((a) => a.platform === "instagram" && a.pageId === pageId);

  useEffect(() => {
    if (!pageId && pages.length) setPageId(pages[0].id);
  }, [pages, pageId]);
  useEffect(() => setIgId(igForPage?.id || ""), [igForPage]);
  useEffect(() => {
    if (objective === "OUTCOME_LEADS") setCta((c) => (c === "LEARN_MORE" ? "SIGN_UP" : c));
  }, [objective]);
  useEffect(() => {
    if (!name) setName(`${OBJECTIVES.find((o) => o.id === objective)?.label} · ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lead forms for the chosen Page
  useEffect(() => {
    if (objective !== "OUTCOME_LEADS" || forms) return;
    api("/api/meta/leads/forms")
      .then((r) => setForms(r.forms))
      .catch(() => setForms([]));
  }, [objective, forms]);

  const draft = () => ({
    act,
    name,
    objective,
    specialAdCategories: special,
    budgetType,
    budget,
    startTime: startTime ? new Date(startTime).toISOString() : undefined,
    endTime: endTime ? new Date(endTime).toISOString() : undefined,
    audience: { countries, locations, ageMin, ageMax, genders: gender ? [gender] : [], interests, locales, advantageAudience: advantage },
    placements: { automatic: autoPlacements, facebook: fbPos, instagram: igForPage ? igPos : [] },
    creative: {
      pageId, instagramId: igId || undefined, imageUrl, primaryText, headline, description, link, cta, leadFormId: leadFormId || undefined, urlTags,
      format, destination, videoUrl, thumbUrl: thumbUrl || undefined, cards: format === "carousel" ? cards : undefined,
      existingPostId: format === "existing" ? existingPostId : undefined, existingPlatform,
    },
    bid: bidStrategy === "COST_CAP" && bidAmount > 0 ? { strategy: bidStrategy, amount: bidAmount } : { strategy: "LOWEST_COST_WITHOUT_CAP" as const },
  });

  // ---- Auto-save the unfinished campaign in this browser ----
  const DRAFT_KEY = "allchat:meta-ad-draft";
  const snapshot = () => ({
    step, objective, name, special, budgetType, budget, startTime, endTime, countries, locations, ageMin, ageMax, gender, interests, locales, advantage,
    autoPlacements, fbPos, igPos, pageId, imageUrl, primaryText, headline, description, link, cta, leadFormId, urlTags,
    format, destination, videoUrl, thumbUrl, cards, existingPostId, existingPlatform, bidStrategy, bidAmount, savedAt: Date.now(),
  });
  const restore = (d: any) => {
    setObjective(d.objective); setName(d.name); setSpecial(d.special || []); setBudgetType(d.budgetType); setBudget(d.budget);
    setStartTime(d.startTime && new Date(d.startTime).getTime() > Date.now() ? d.startTime : todayLocal()); setEndTime(d.endTime || "");
    setCountries(d.countries || []); setLocations(d.locations || []); setAgeMin(d.ageMin); setAgeMax(d.ageMax); setGender(d.gender || 0);
    setInterests(d.interests || []); setLocales(d.locales || []); setAdvantage(!!d.advantage); setAutoPlacements(d.autoPlacements !== false);
    setFbPos(d.fbPos || []); setIgPos(d.igPos || []); if (d.pageId) setPageId(d.pageId); setImageUrl(d.imageUrl || ""); setPrimaryText(d.primaryText || "");
    setHeadline(d.headline || ""); setDescription(d.description || ""); setLink(d.link || ""); setCta(d.cta || "LEARN_MORE");
    setLeadFormId(d.leadFormId || ""); setUrlTags(d.urlTags || ""); setStep(Math.min(5, d.step || 0));
    setFormat(d.format || "image"); setDestination(d.destination || "website"); setVideoUrl(d.videoUrl || ""); setThumbUrl(d.thumbUrl || "");
    setCards(d.cards?.length ? d.cards : [newCard(), newCard()]); setExistingPostId(d.existingPostId || ""); setExistingPlatform(d.existingPlatform || "facebook");
    setBidStrategy(d.bidStrategy || "LOWEST_COST_WITHOUT_CAP"); setBidAmount(d.bidAmount || 0);
  };
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (d && Date.now() - d.savedAt < 14 * 86400000 && (d.primaryText || d.headline || d.imageUrl || d.step > 0)) setSavedDraft(d);
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const touched = !!(primaryText || headline || imageUrl || step > 0);
  useEffect(() => {
    if (savedDraft || done || !touched) return;
    const t = setTimeout(() => localStorage.setItem(DRAFT_KEY, JSON.stringify(snapshot())), 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, objective, name, special, budgetType, budget, startTime, endTime, countries, locations, ageMin, ageMax, gender, interests, locales, advantage, autoPlacements, fbPos, igPos, pageId, imageUrl, primaryText, headline, description, link, cta, leadFormId, urlTags, format, destination, videoUrl, thumbUrl, cards, existingPostId, existingPlatform, bidStrategy, bidAmount, savedDraft, done]);

  // "Boost post" from the Content Calendar: /meta-ads/create?boost=<post id>&platform=facebook|instagram&page=<page id>
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const boost = q.get("boost");
    if (!boost) return;
    setObjective("OUTCOME_ENGAGEMENT");
    setFormat("existing");
    setExistingPostId(boost);
    setExistingPlatform(q.get("platform") === "instagram" ? "instagram" : "facebook");
    if (q.get("page")) setPageId(q.get("page")!);
    setName(`Boost · ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`);
    setSavedDraft(null);
  }, []);

  // Messages goal always uses a chat; Leads never boosts an old post
  useEffect(() => {
    if (objective === "MESSAGES" && destination === "website") setDestination("whatsapp");
    if (objective !== "MESSAGES" && objective !== "OUTCOME_TRAFFIC" && destination !== "website") setDestination("website");
    if (objective === "OUTCOME_TRAFFIC" && (destination === "messenger" || destination === "instagram")) setDestination("website");
    if (objective === "OUTCOME_LEADS" && format === "existing") setFormat("image");
  }, [objective, destination, format]);
  useEffect(() => setPreviews(null), [format, destination, imageUrl, cards, existingPostId, primaryText, headline, description, cta, pageId]);

  // Map positions for the chosen places (asked from Meta once per place)
  useEffect(() => {
    if (!act) return;
    const want = [
      ...countries.map((c) => ({ type: "country", key: c, label: QUICK_COUNTRIES.find(([q]) => q === c)?.[1] || c, countryCode: c })),
      ...locations.filter((l) => l.type !== "custom").map((l) => ({ type: l.type, key: l.key, label: l.label || l.name, countryCode: l.countryCode || "" })),
    ].filter((x) => !coordCache[`${x.type}:${x.key}`] && x.type !== "geo_market");
    if (!want.length) return;
    const t = setTimeout(() => {
      api(`/api/meta/ads/targeting?type=coords&act=${act}&items=${encodeURIComponent(JSON.stringify(want))}`)
        .then((r) => {
          const got = r.coords || {};
          // remember misses too, so we don't ask again
          const miss = Object.fromEntries(want.filter((x) => !got[`${x.type}:${x.key}`]).map((x) => [`${x.type}:${x.key}`, { lat: NaN, lng: NaN }]));
          setCoordCache((c) => ({ ...c, ...miss, ...got }));
        })
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [act, countries, locations, coordCache]);

  const countryName = (c: string) => QUICK_COUNTRIES.find(([q]) => q === c)?.[1] || c;
  const mapLocs = [
    ...countries.map((c) => ({ key: c, type: "country", name: countryName(c), ...(coordCache[`country:${c}`] || {}) })),
    ...locations.map((l) => (l.type === "custom" ? l : { ...l, ...(coordCache[`${l.type}:${l.key}`] || {}) })),
  ];
  // A business typed without a city is searched around the last place added
  const lastPlace = mapLocs.filter((l: any) => ["custom", "city", "zip", "subcity", "neighborhood"].includes(l.type) && Number.isFinite(l.lat) && Number.isFinite(l.lng)).pop() as any;
  const nearPlace = lastPlace ? `${lastPlace.lat.toFixed(2)},${lastPlace.lng.toFixed(2)}` : undefined;
  /** Adds a found place to the ad (search box and pasted link) */
  const addPlace = (r: any) => {
    if (r.placeId && r.type === "custom" && r.radius && r.radius !== 5) show(`Meta has no exact match for ${r.name}, so a ${r.radius} km circle around it is used. You can change the size.`);
    if (r.type === "country" && addMode === "include") return setCountries((s) => (s.includes(r.key) ? s : [...s, r.key]));
    const cc = String(r.countryCode || (r.type === "zip" ? String(r.key).split(":")[0] : "")).toUpperCase();
    if (addMode === "include" && r.type !== "country" && cc && countries.includes(cc)) {
      setCountries((s) => s.filter((c) => c !== cc));
      show(`${QUICK_COUNTRIES.find(([q]) => q === cc)?.[1] || cc} was removed, so the ad runs only in the places you pick (not the whole country).`);
    }
    setLocations((s) =>
      s.some((x) => x.key === r.key && x.type === r.type)
        ? s
        : [...s, { key: r.key, type: r.type, name: r.name, label: r.label, countryCode: r.countryCode, radius: r.type === "city" ? 25 : r.type === "custom" ? r.radius || 5 : undefined, lat: r.lat, lng: r.lng, exclude: addMode === "exclude" }]
    );
  };
  const dropPin = (lat: number, lng: number) => {
    setLocations((s) => [
      ...s,
      {
        key: `custom:${lat.toFixed(5)},${lng.toFixed(5)}:${Date.now().toString(36)}`,
        type: "custom",
        name: `Pin ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        radius: 5,
        lat,
        lng,
        exclude: addMode === "exclude",
      },
    ]);
    setPinMode(false);
  };
  const movePin = (mapIndex: number, lat: number, lng: number) => {
    const i = mapIndex - countries.length;
    setLocations((s) => s.map((x, j) => (j === i && x.type === "custom" ? { ...x, lat, lng, label: undefined, name: `Pin ${lat.toFixed(4)}, ${lng.toFixed(4)}` } : x)));
  };

  // Interest ideas based on the ones already picked
  useEffect(() => {
    if (!act || !interests.length) return setSuggestions([]);
    const t = setTimeout(() => {
      api(`/api/meta/ads/targeting?type=suggest&act=${act}&names=${encodeURIComponent(interests.map((i) => i.name).join(","))}`)
        .then((r) => setSuggestions((r.results || []).filter((x: any) => !interests.some((i) => i.id === x.id)).slice(0, 8)))
        .catch(() => setSuggestions([]));
    }, 500);
    return () => clearTimeout(t);
  }, [act, interests]);

  // Audience size, a moment after the audience changes
  useEffect(() => {
    if (!act || (step !== 1 && step !== 2 && step !== 5) || (!countries.length && !locations.some((l) => !l.exclude))) return;
    setEstimating(true);
    const t = setTimeout(async () => {
      try {
        setEstimate(await api("/api/meta/ads/targeting", { method: "POST", json: draft() }));
      } catch (e: any) {
        setEstimate({ lower: 0, upper: 0, error: e.message });
      } finally {
        setEstimating(false);
      }
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [act, step, countries, locations, ageMin, ageMax, gender, interests, locales, advantage, objective, budget, budgetType, endTime]);

  /** Upload any ad file; `want` checks it is a photo or a video. */
  const uploadFile = async (f: File, want: "image" | "video", onUrl: (url: string) => void, key = "main") => {
    setUploadingKey(key);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await api("/api/meta/media", { method: "POST", body: fd });
      if (r.kind !== want) throw new Error(want === "image" ? "Please choose a photo (JPG or PNG)." : "Please choose a video (MP4 or MOV).");
      onUrl(r.url);
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setUploadingKey(null);
    }
  };
  const uploadImage = (f: File) => uploadFile(f, "image", setImageUrl, "main");

  // Recent posts to boost
  const [posts, setPosts] = useState<any[] | null>(null);
  const postAccount = existingPlatform === "instagram" ? igForPage?.id : pageId;
  useEffect(() => {
    if (format !== "existing" || !postAccount) return;
    setPosts(null);
    api(`/api/meta/feed?accountId=${postAccount}`)
      .then((r) => setPosts(r.posts || []))
      .catch((e) => {
        setPosts([]);
        show(e.message, "error");
      });
  }, [format, postAccount, show]);

  const loadPreviews = async () => {
    setPreviewing(true);
    setPreviewError("");
    try {
      const r = await api("/api/meta/ads/preview", { method: "POST", json: draft() });
      setPreviews(r.previews || []);
      if (r.error) setPreviewError(r.error);
      setPreviewTab(0);
    } catch (e: any) {
      setPreviewError(e.message);
    } finally {
      setPreviewing(false);
    }
  };

  // Per-step checks
  const stepErrors = (s: number): string[] => {
    const e: string[] = [];
    if (s === 0 && !name.trim()) e.push("Give your campaign a name.");
    if (s === 1) {
      if (!(budget > 0)) e.push("Enter a budget.");
      if (budgetType === "daily" && estimate?.minDailyBudget != null && budget < estimate.minDailyBudget) e.push(`Minimum daily budget is ${fmtMoney(estimate.minDailyBudget, cur)}.`);
      if (budgetType === "lifetime" && !endTime) e.push("A lifetime budget needs an end date.");
      if (endTime && new Date(endTime) <= new Date(startTime || mountedAt)) e.push("The end date must be after the start.");
    }
    if (s === 2 && !countries.length && !locations.some((l) => !l.exclude)) e.push("Choose at least one place to show the ad.");
    if (s === 2 && ageMin > ageMax) e.push("Minimum age is above maximum age.");
    if (s === 3 && !autoPlacements && !fbPos.length && !igPos.length) e.push("Pick at least one placement.");
    if (s === 4) {
      if (!pageId) e.push("Choose the Facebook Page the ad runs from.");
      if (format === "existing") {
        if (!existingPostId) e.push("Choose the post to boost.");
      } else {
        if (format === "image" && !imageUrl) e.push("Add an image.");
        if (format === "video" && !videoUrl) e.push("Add a video.");
        if (format === "carousel") {
          const filled = cards.filter((c) => c.imageUrl);
          if (filled.length < 2) e.push("Add images to at least 2 carousel cards.");
          if (filled.some((c) => !c.headline.trim())) e.push("Give every carousel card a headline.");
        }
        if (!primaryText.trim()) e.push("Write the primary text.");
        if (format !== "carousel" && !headline.trim()) e.push("Write a headline.");
        if (objective === "OUTCOME_LEADS" && !leadFormId) e.push("Choose an instant form.");
        if (objective !== "OUTCOME_LEADS" && destination === "website" && !/^https?:\/\//.test(link)) e.push("Add the website link (https://…).");
      }
      if (destination === "instagram" && !igForPage) e.push("Instagram Direct needs an Instagram account linked to this Page.");
    }
    if (s === 1 && bidStrategy === "COST_CAP" && !(bidAmount > 0)) e.push("Enter your cost per result goal.");
    return e;
  };
  const errs = stepErrors(step);
  const allErrs = [0, 1, 2, 3, 4].flatMap(stepErrors);

  const create = async () => {
    setCreating(true);
    try {
      const r = await api("/api/meta/ads/campaigns", { method: "POST", json: draft() });
      localStorage.removeItem(DRAFT_KEY);
      setDone(r);
    } catch (e: any) {
      show(e.message, "error");
    } finally {
      setCreating(false);
    }
  };

  const goLiveNow = async () => {
    try {
      await api(`/api/meta/ads/campaigns/${done.campaignId}`, { method: "PATCH", json: { act, status: "ACTIVE" } });
      setDone({ ...done, live: true });
      show("Campaign is live. Meta will review the ad first (usually within a day).");
    } catch (e: any) {
      show(e.message, "error");
    }
  };

  const days = endTime ? Math.max(1, Math.ceil((new Date(endTime).getTime() - new Date(startTime || mountedAt).getTime()) / 86400000)) : null;
  const pageAcc = pages.find((p) => p.id === pageId);
  const objectiveInfo = OBJECTIVES.find((o) => o.id === objective)!;
  const pageForms = (forms || []).filter((f) => f.pageId === pageId && f.status === "ACTIVE");

  return (
    <MetaPage
      icon={Rocket}
      title="Create Ad Campaign"
      description="Build a Facebook & Instagram campaign step by step. It's created paused — nothing is spent until you turn it on."
      status={status}
      loading={loading}
      need="ads"
      wide
      permission="manageAds"
      actions={status ? <AdAccountPicker status={status} act={act} onChange={setAct} /> : undefined}
    >
      {toast}
      {savedDraft && !done && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          <RotateCcw className="h-4 w-4 shrink-0" />
          <span className="flex-1">
            You have an unfinished campaign{savedDraft.name ? <> — <b>{savedDraft.name}</b></> : null}, saved {new Date(savedDraft.savedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.
          </span>
          <button onClick={() => (restore(savedDraft), setSavedDraft(null))} className="font-semibold underline">
            Continue it
          </button>
          <button onClick={() => (localStorage.removeItem(DRAFT_KEY), setSavedDraft(null))} className="text-sky-700">
            Start fresh
          </button>
        </div>
      )}
      {done ? (
        <div className={`${card} mx-auto max-w-xl p-8 text-center`}>
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            {done.live ? <Rocket className="h-7 w-7" /> : <PartyPopper className="h-7 w-7" />}
          </div>
          <h2 className="text-xl font-bold text-slate-900">{done.live ? "Your campaign is live!" : "Campaign created — paused"}</h2>
          <p className="mt-2 text-sm text-slate-600">
            {done.live
              ? "Meta reviews every new ad before it starts showing. You'll see results in Ad Campaigns."
              : `"${name}" is ready in ${account?.name}. Nothing has been spent. Turn it on when you're happy with it.`}
          </p>
          {done.confirmed?.length > 0 && (
            <div className="mx-auto mt-5 max-w-md rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-left text-sm">
              <p className="mb-2 flex items-center gap-1.5 font-semibold text-emerald-900">
                <ShieldCheck className="h-4 w-4" /> Meta saved this targeting
              </p>
              {done.confirmed
                .filter((x: any) => /location|age|gender|language|interest/i.test(x.title))
                .map((x: any) => (
                  <p key={x.title} className="text-slate-700">
                    <b className="text-slate-900">{x.title}:</b> {x.lines.join(" · ")}
                  </p>
                ))}
              <p className="mt-2 text-[11px] text-slate-500">After it runs, Ad Campaigns shows where it was actually shown, by state.</p>
            </div>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {!done.live && (
              <button onClick={goLiveNow} className={btn.primary}>
                <Rocket className="h-4 w-4" /> Turn on now ({fmtMoney(budget, cur)}
                {budgetType === "daily" ? "/day" : " total"})
              </button>
            )}
            <Link href="/meta-ads" className={btn.secondary}>
              Go to Ad Campaigns
            </Link>
            <button onClick={() => (localStorage.removeItem(DRAFT_KEY), setDone(null), setStep(0), setName(""))} className={btn.secondary}>
              Create another
            </button>
          </div>
        </div>
      ) : pages.length === 0 ? (
        <div className={`${card} p-8 text-center text-sm text-slate-600`}>Ads run from a Facebook Page. Connect a Page in Social Media → Connected Accounts first.</div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[220px_minmax(0,1fr)_340px]">
          {/* Steps */}
          <nav className={`${card} h-fit p-3`}>
            {STEPS.map((s, i) => {
              const ok = i < step && stepErrors(i).length === 0;
              return (
                <button
                  key={s.label}
                  onClick={() => i <= step + 1 && (i <= step || errs.length === 0) && setStep(i)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${
                    i === step ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs ${
                      ok ? "bg-emerald-600 text-white" : i === step ? "bg-white text-emerald-700 ring-2 ring-emerald-500" : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {ok ? <Check className="h-3.5 w-3.5" /> : i + 1}
                  </span>
                  {s.label}
                </button>
              );
            })}
          </nav>

          {/* Step body */}
          <section className={`${card} p-6`}>
            {step === 0 && (
              <div className="space-y-6">
                <H t="What do you want from this campaign?" />
                <div className="grid gap-3 sm:grid-cols-2">
                  {OBJECTIVES.map((o) => (
                    <button
                      key={o.id}
                      onClick={() => setObjective(o.id)}
                      className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition ${
                        objective === o.id ? "border-emerald-400 bg-emerald-50/50 ring-4 ring-emerald-500/10" : "border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${o.tone} text-white`}>
                        <o.icon className="h-5 w-5" />
                      </span>
                      <span>
                        <span className="block font-semibold text-slate-900">{o.label}</span>
                        <span className="text-xs text-slate-500">{o.text}</span>
                      </span>
                    </button>
                  ))}
                </div>
                <Field label="Campaign name">
                  <input value={name} onChange={(e) => setName(e.target.value)} className={input} maxLength={200} />
                </Field>
                <Field label="Special ad category" hint="Required by Meta if your ad is about these topics. Targeting options become limited.">
                  <div className="flex flex-wrap gap-2">
                    {SPECIAL.map(([v, l]) => (
                      <Chip key={v} on={special.includes(v)} onClick={() => setSpecial((s) => (s.includes(v) ? s.filter((x) => x !== v) : [...s, v]))}>
                        {l}
                      </Chip>
                    ))}
                  </div>
                </Field>
              </div>
            )}

            {step === 1 && (
              <div className="space-y-6">
                <H t="How much do you want to spend?" />
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    ["daily", "Daily budget", "An average amount each day. Easy to control."],
                    ["lifetime", "Lifetime budget", "A total for the whole campaign. Needs an end date."],
                  ].map(([v, l, t]) => (
                    <button
                      key={v}
                      onClick={() => setBudgetType(v as any)}
                      className={`rounded-2xl border p-4 text-left ${budgetType === v ? "border-emerald-400 bg-emerald-50/50 ring-4 ring-emerald-500/10" : "border-slate-200"}`}
                    >
                      <p className="font-semibold text-slate-900">{l}</p>
                      <p className="text-xs text-slate-500">{t}</p>
                    </button>
                  ))}
                </div>
                <Field label={`Amount (${cur})`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <input type="number" min={1} value={budget} onChange={(e) => setBudget(Number(e.target.value))} className={`${input} max-w-[200px] text-lg font-semibold`} />
                    {(cur === "INR" ? [300, 500, 1000, 2500] : [10, 20, 50, 100]).map((v) => (
                      <Chip key={v} on={budget === v} onClick={() => setBudget(v)}>
                        {fmtMoney(v, cur).replace(/\.00$/, "")}
                      </Chip>
                    ))}
                  </div>
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Start">
                    <input type="datetime-local" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={input} />
                  </Field>
                  <Field label={budgetType === "lifetime" ? "End (required)" : "End (optional)"}>
                    <input type="datetime-local" value={endTime} min={startTime} onChange={(e) => setEndTime(e.target.value)} className={input} />
                  </Field>
                </div>
                <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">
                  {budgetType === "daily" ? (
                    <>
                      You&apos;ll spend about <b>{fmtMoney(budget, cur)}</b> a day{days ? <> — around <b>{fmtMoney(budget * days, cur)}</b> over {days} days</> : <> (≈ <b>{fmtMoney(budget * 30.4, cur)}</b> a month) until you pause it</>}.
                      Meta may spend up to 75% more on good days, but never more than 7× the daily budget in a week.
                    </>
                  ) : (
                    <>
                      You&apos;ll spend at most <b>{fmtMoney(budget, cur)}</b> in total{days ? <> — about {fmtMoney(budget / days, cur)} a day over {days} days</> : null}.
                    </>
                  )}
                </div>
                {estimate?.daily && estimate.daily.reach > 0 && (
                  <div className="flex items-center gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4 text-sm text-emerald-900">
                    <Eye className="h-5 w-5 shrink-0 text-emerald-600" />
                    <span>
                      With this budget Meta estimates about <b>{fmtNum(estimate.daily.reach)} people a day</b>
                      {estimate.daily.results > 0 && (
                        <>
                          {" "}
                          and around <b>{fmtNum(estimate.daily.results)}</b> {objective === "OUTCOME_LEADS" ? "leads" : objective === "OUTCOME_TRAFFIC" ? "link clicks" : "results"} a day
                        </>
                      )}
                      . Real numbers depend on your ad and competition.
                    </span>
                  </div>
                )}
                {budgetType === "daily" && estimate?.minDailyBudget != null && budget < estimate.minDailyBudget && (
                  <p className="flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
                    <AlertTriangle className="h-4 w-4" /> Meta&apos;s minimum daily budget for this ad account is {fmtMoney(estimate.minDailyBudget, cur)}.
                    <button onClick={() => setBudget(Math.ceil(estimate.minDailyBudget!))} className="font-semibold underline">
                      Use minimum
                    </button>
                  </p>
                )}
                <Field label="Bid strategy" hint="How Meta spends your budget in the ad auction.">
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(
                      [
                        ["LOWEST_COST_WITHOUT_CAP", "Highest volume", "Get the most results for your budget. Recommended for most ads."],
                        ["COST_CAP", "Cost per result goal", "Keep the average cost of a result near an amount you choose. May spend less."],
                      ] as const
                    ).map(([v, l, t]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setBidStrategy(v)}
                        className={`rounded-2xl border p-4 text-left ${bidStrategy === v ? "border-emerald-400 bg-emerald-50/50 ring-4 ring-emerald-500/10" : "border-slate-200"}`}
                      >
                        <p className="font-semibold text-slate-900">{l}</p>
                        <p className="text-xs text-slate-500">{t}</p>
                      </button>
                    ))}
                  </div>
                  {bidStrategy === "COST_CAP" && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="text-sm text-slate-600">Average cost per {objective === "OUTCOME_LEADS" ? "lead" : objective === "MESSAGES" ? "conversation" : objective === "OUTCOME_TRAFFIC" ? "link click" : "result"}</span>
                      <input type="number" min={1} value={bidAmount || ""} onChange={(e) => setBidAmount(Number(e.target.value))} className={`${input} w-32`} placeholder={cur === "INR" ? "e.g. 50" : "e.g. 2"} />
                      <span className="text-sm text-slate-500">{cur}</span>
                    </div>
                  )}
                </Field>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-6">
                <H t="Who should see your ad?" />
                <Field label="Locations" hint="Type a city, area, PIN code, or a business with its city, like “Tata Motors Ambala”. Small spelling mistakes are fine. If a company is not found, paste its Google Maps link. Any place can be excluded.">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    {QUICK_COUNTRIES.map(([c, l]) => (
                      <Chip key={c} on={countries.includes(c)} onClick={() => setCountries((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]))}>
                        {l}
                      </Chip>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-[240px] flex-1">
                      <TargetSearch
                        act={act}
                        type="location"
                        cc={countries[0] || locations.find((l) => l.countryCode)?.countryCode || "IN"}
                        near={nearPlace}
                        google={!!gmap?.google}
                        placeholder="Search city, PIN code, business or place…"
                        onPick={addPlace}
                      />
                    </div>
                    <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
                      <button onClick={() => setAddMode("include")} className={`rounded-lg px-3 py-1.5 ${addMode === "include" ? "bg-white text-emerald-700 shadow" : "text-slate-500"}`}>
                        Include
                      </button>
                      <button onClick={() => setAddMode("exclude")} className={`rounded-lg px-3 py-1.5 ${addMode === "exclude" ? "bg-white text-rose-600 shadow" : "text-slate-500"}`}>
                        Exclude
                      </button>
                    </div>
                  </div>

                  <MapLinkAdd act={act} onPick={addPlace} />
                  {gmap?.problem && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">{gmap.problem} (Only you, the admin, see this.)</p>}

                  <div className="mt-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs text-slate-500">
                        <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-600 align-middle" /> included{" "}
                        <span className="ml-2 inline-block h-2.5 w-2.5 rounded-full bg-rose-600 align-middle" /> excluded · dashed = approximate PIN-code area
                      </p>
                      <button
                        type="button"
                        onClick={() => setPinMode((v) => !v)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${pinMode ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
                      >
                        <Crosshair className="h-3.5 w-3.5" /> {pinMode ? "Cancel pin" : `Drop a pin${addMode === "exclude" ? " (exclude)" : ""}`}
                      </button>
                    </div>
                    <TargetMap locations={mapLocs} pinMode={pinMode} onPin={dropPin} onMove={movePin} google={gmap?.google} />
                    {mapLocs.some((l: any) => l.type !== "custom" && l.type !== "geo_market" && !coordCache[`${l.type}:${l.key}`]) && (
                      <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Spinner className="h-3 w-3" /> Finding places on the map…
                      </p>
                    )}
                    {mapLocs.some((l: any) => l.type !== "custom" && Number.isNaN(coordCache[`${l.type}:${l.key}`]?.lat)) && (
                      <p className="text-[11px] text-slate-400">Some places couldn&apos;t be shown on the map — they are still targeted.</p>
                    )}
                  </div>

                  {(countries.some((c) => !QUICK_COUNTRIES.some(([q]) => q === c)) || locations.length > 0) && (
                    <div className="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-200">
                      {countries
                        .filter((c) => !QUICK_COUNTRIES.some(([q]) => q === c))
                        .map((c) => (
                          <LocRow key={`cc-${c}`} icon={<Globe className="h-4 w-4 text-sky-600" />} title={c} type="Country" onRemove={() => setCountries((s) => s.filter((x) => x !== c))} />
                        ))}
                      {locations.map((l, i) => (
                        <LocRow
                          key={`${l.type}-${l.key}`}
                          icon={
                            l.type === "zip" ? (
                              <Hash className="h-4 w-4 text-violet-600" />
                            ) : l.type === "country" ? (
                              <Globe className="h-4 w-4 text-sky-600" />
                            ) : l.type === "custom" ? (
                              <Crosshair className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <MapPin className="h-4 w-4 text-emerald-600" />
                            )
                          }
                          title={l.label || l.name}
                          type={LOC_TYPE[l.type] || l.type}
                          exclude={!!l.exclude}
                          onToggleExclude={() => setLocations((s) => s.map((x, j) => (j === i ? { ...x, exclude: !x.exclude } : x)))}
                          onRemove={() => setLocations((s) => s.filter((_, j) => j !== i))}
                        >
                          {l.type === "custom" && (
                            <select
                              value={l.radius || 5}
                              onChange={(e) => setLocations((s) => s.map((x, j) => (j === i ? { ...x, radius: Number(e.target.value) } : x)))}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                              title="Size of the circle"
                            >
                              {PIN_RADII.map((r) => (
                                <option key={r} value={r}>
                                  {r} km
                                </option>
                              ))}
                            </select>
                          )}
                          {l.type === "city" && !l.exclude && (
                            <select
                              value={l.radius || 25}
                              onChange={(e) => setLocations((s) => s.map((x, j) => (j === i ? { ...x, radius: Number(e.target.value) } : x)))}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                              title="Distance around the city"
                            >
                              {RADII.map((r) => (
                                <option key={r} value={r}>
                                  +{r} km
                                </option>
                              ))}
                            </select>
                          )}
                        </LocRow>
                      ))}
                    </div>
                  )}
                  {!!estimate?.droppedCountries?.length && (
                    <p className="mt-2 flex items-start gap-2 rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-800">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        {estimate.droppedCountries.map((c) => QUICK_COUNTRIES.find(([q]) => q === c)?.[1] || c).join(", ")} won&apos;t be targeted as a whole, because you chose
                        places inside it — the ad runs only in those places.
                      </span>
                    </p>
                  )}
                  {countries.length > 0 && locations.some((l) => !l.exclude && l.type === "custom") && (
                    <p className="mt-2 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        {countries.map((c) => QUICK_COUNTRIES.find(([q]) => q === c)?.[1] || c).join(", ")} {countries.length > 1 ? "are" : "is"} still selected, so the ad runs in the
                        whole country as well as your pin. Untick it above to show the ad only inside the pinned circle.
                      </span>
                    </p>
                  )}
                  {locations.some((l) => l.type === "zip") && (
                    <p className="mt-2 text-[11px] text-slate-500">PIN codes target the whole postal area. Meta needs enough people there, so add a few nearby PIN codes if the audience is too small.</p>
                  )}
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={`Age: ${ageMin} – ${ageMax === 65 ? "65+" : ageMax}`}>
                    <div className="flex items-center gap-2">
                      <select value={ageMin} onChange={(e) => setAgeMin(Number(e.target.value))} className={input}>
                        {Array.from({ length: 48 }, (_, i) => i + 18).map((a) => (
                          <option key={a}>{a}</option>
                        ))}
                      </select>
                      <span className="text-slate-400">to</span>
                      <select value={ageMax} onChange={(e) => setAgeMax(Number(e.target.value))} className={input}>
                        {Array.from({ length: 48 }, (_, i) => i + 18).map((a) => (
                          <option key={a} value={a}>
                            {a === 65 ? "65+" : a}
                          </option>
                        ))}
                      </select>
                    </div>
                  </Field>
                  <Field label="Gender">
                    <div className="flex gap-2">
                      {[
                        [0, "All"],
                        [1, "Men"],
                        [2, "Women"],
                      ].map(([v, l]) => (
                        <Chip key={v} on={gender === v} onClick={() => setGender(v as any)}>
                          {l}
                        </Chip>
                      ))}
                    </div>
                  </Field>
                </div>
                <Field label="Interests (optional)" hint="People who match any of these. Leave empty for broad targeting — often cheapest.">
                  <TargetSearch act={act} type="interest" placeholder="e.g. Fitness, Real estate, Cars…" onPick={(r) => setInterests((s) => (s.some((x) => x.id === r.id) ? s : [...s, { id: r.id, name: r.name }]))} />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {interests.map((i) => (
                      <Tag key={i.id} onRemove={() => setInterests((s) => s.filter((x) => x.id !== i.id))}>
                        <Sparkles className="h-3 w-3" /> {i.name}
                      </Tag>
                    ))}
                  </div>
                  {suggestions.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-500">Suggested:</span>
                      {suggestions.map((x) => (
                        <button
                          key={x.id}
                          onClick={() => setInterests((s) => (s.some((i) => i.id === x.id) ? s : [...s, { id: x.id, name: x.name }]))}
                          className="rounded-full border border-dashed border-emerald-300 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                          title={x.size ? `${fmtNum(x.size)} people` : ""}
                        >
                          + {x.name}
                        </button>
                      ))}
                    </div>
                  )}
                </Field>
                <Field label="Languages (optional)" hint="Only people who use Facebook in these languages. Leave empty for everyone in the locations.">
                  <TargetSearch act={act} type="locale" placeholder="e.g. Hindi, English, Punjabi…" onPick={(r) => setLocales((s) => (s.some((x) => x.key === r.key) ? s : [...s, { key: r.key, name: r.name }]))} />
                  {locales.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {locales.map((l) => (
                        <Tag key={l.key} onRemove={() => setLocales((s) => s.filter((x) => x.key !== l.key))}>
                          <Languages className="h-3 w-3" /> {l.name}
                        </Tag>
                      ))}
                    </div>
                  )}
                </Field>
                <label className="flex cursor-pointer items-start justify-between gap-4 rounded-2xl border border-slate-200 p-4">
                  <span>
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                      <Sparkles className="h-4 w-4 text-emerald-600" /> Advantage+ audience
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      Let Meta also show the ad to people outside your age, gender and interest choices when it expects better results. Locations and languages stay fixed. Age
                      becomes a suggestion (Meta needs it to start at 25 or younger).
                    </span>
                  </span>
                  <input type="checkbox" checked={advantage} onChange={(e) => setAdvantage(e.target.checked)} className="mt-1 h-4 w-4 accent-emerald-600" />
                </label>
                {special.length > 0 && (
                  <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> With a special ad category, Meta ignores age, gender and some interest choices.
                  </p>
                )}
              </div>
            )}

            {step === 3 && (
              <div className="space-y-6">
                <H t="Where should the ad appear?" />
                <div className="grid gap-3 sm:grid-cols-2">
                  <button onClick={() => setAutoPlacements(true)} className={`rounded-2xl border p-4 text-left ${autoPlacements ? "border-emerald-400 bg-emerald-50/50 ring-4 ring-emerald-500/10" : "border-slate-200"}`}>
                    <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                      <Sparkles className="h-4 w-4 text-emerald-600" /> Advantage+ placements
                    </p>
                    <p className="text-xs text-slate-500">Recommended. Meta shows the ad wherever it performs best.</p>
                  </button>
                  <button onClick={() => setAutoPlacements(false)} className={`rounded-2xl border p-4 text-left ${!autoPlacements ? "border-emerald-400 bg-emerald-50/50 ring-4 ring-emerald-500/10" : "border-slate-200"}`}>
                    <p className="font-semibold text-slate-900">Manual placements</p>
                    <p className="text-xs text-slate-500">Choose exactly where the ad shows.</p>
                  </button>
                </div>
                {!autoPlacements && (
                  <div className="grid gap-6 sm:grid-cols-2">
                    <PosGroup title="Facebook" icon={<FacebookIcon className="h-4 w-4 text-[#1877F2]" />} options={FB_POS} value={fbPos} onChange={setFbPos} />
                    {igForPage ? (
                      <PosGroup title="Instagram" icon={<InstagramIcon className="h-4 w-4 text-pink-600" />} options={IG_POS} value={igPos} onChange={setIgPos} />
                    ) : (
                      <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">Link an Instagram account to the chosen Page to also place ads on Instagram.</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {step === 4 && (
              <div className="space-y-5">
                <H t="Design your ad" />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Facebook Page">
                    <select value={pageId} onChange={(e) => setPageId(e.target.value)} className={input}>
                      {pages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Instagram account">
                    <div className={`${input} flex items-center gap-2 bg-slate-50`}>
                      {igForPage ? (
                        <>
                          <InstagramIcon className="h-4 w-4 text-pink-600" /> {accountLabel(igForPage)}
                        </>
                      ) : (
                        <span className="text-slate-400">Uses the Page (no Instagram linked)</span>
                      )}
                    </div>
                  </Field>
                </div>

                {/* Where people go */}
                {(objective === "OUTCOME_TRAFFIC" || objective === "MESSAGES") && (
                  <Field label={objective === "MESSAGES" ? "Where should chats start?" : "Where should people go?"}>
                    <div className="grid gap-2 sm:grid-cols-3">
                      {(
                        [
                          ...(objective === "OUTCOME_TRAFFIC" ? ([["website", "Website", Globe, "Your site or landing page"]] as const) : []),
                          ["whatsapp", "WhatsApp", MessageCircle, "Opens a WhatsApp chat — lands in Live Chat"],
                          ...(objective === "MESSAGES"
                            ? ([
                                ["messenger", "Messenger", MessengerIcon, "Opens Messenger — lands in Social Inbox"],
                                ["instagram", "Instagram Direct", InstagramIcon, igForPage ? "Opens an Instagram DM" : "Link an Instagram account first"],
                              ] as const)
                            : []),
                        ] as [Destination, string, any, string][]
                      ).map(([v, l, I, t]) => (
                        <button
                          key={v}
                          type="button"
                          disabled={v === "instagram" && !igForPage}
                          onClick={() => setDestination(v)}
                          className={`flex items-start gap-2.5 rounded-2xl border p-3 text-left transition disabled:opacity-40 ${
                            destination === v ? "border-emerald-400 bg-emerald-50/60 ring-4 ring-emerald-500/10" : "border-slate-200 hover:border-slate-300"
                          }`}
                        >
                          <I className={`mt-0.5 h-4 w-4 shrink-0 ${v === "whatsapp" ? "text-[#25D366]" : v === "messenger" ? "text-[#0084FF]" : v === "instagram" ? "text-pink-600" : "text-sky-600"}`} />
                          <span>
                            <span className="block text-sm font-semibold text-slate-800">{l}</span>
                            <span className="text-[11px] text-slate-500">{t}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                    {destination === "whatsapp" && (
                      <p className="mt-2 text-[11px] text-slate-500">Your Facebook Page must be connected to your WhatsApp Business number (Page settings → Linked accounts → WhatsApp).</p>
                    )}
                  </Field>
                )}

                {/* Format */}
                <Field label="Ad format">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        ["image", "Single image", ImageIcon],
                        ["video", "Video", Film],
                        ["carousel", "Carousel", GalleryHorizontal],
                        ...(objective !== "OUTCOME_LEADS" ? ([["existing", "Use existing post", Repeat2]] as const) : []),
                      ] as [Format, string, any][]
                    ).map(([v, l, I]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setFormat(v)}
                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                          format === v ? "border-emerald-400 bg-emerald-600 text-white shadow-md shadow-emerald-600/20" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        <I className="h-4 w-4" /> {l}
                      </button>
                    ))}
                  </div>
                </Field>

                {format === "image" && (
                  <Field label="Image" hint="1080×1080 (1:1) works everywhere; 1080×1350 (4:5) takes more space in feeds. Keep text on the image short.">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 hover:border-emerald-300"
                      >
                        {uploading ? (
                          <Spinner className="h-5 w-5 text-emerald-600" />
                        ) : imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={mediaSrc(imageUrl)} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <ImagePlus className="h-6 w-6 text-slate-400" />
                        )}
                      </button>
                      <div className="flex-1 space-y-2">
                        <input value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="…or paste a public image link" className={input} />
                        {imageUrl && <MediaCheck url={imageUrl} kind="image" />}
                        {imageUrl && (
                          <button type="button" onClick={() => setImageUrl("")} className="text-xs text-slate-500 hover:text-rose-600">
                            Remove image
                          </button>
                        )}
                      </div>
                      <input ref={fileRef} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => e.target.files?.[0] && uploadImage(e.target.files[0])} />
                    </div>
                  </Field>
                )}

                {format === "video" && (
                  <Field label="Video" hint="MP4 or MOV. Vertical 9:16 works best for Reels and Stories; square 1:1 or 4:5 for feeds. Shorter than 15 s gets watched most.">
                    <div className="flex flex-wrap items-start gap-4">
                      {videoUrl ? (
                        <video src={mediaSrc(videoUrl)} controls className="h-40 w-auto max-w-[220px] rounded-2xl bg-black" />
                      ) : (
                        <label className="flex h-40 w-32 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500 hover:border-emerald-300">
                          {uploadingKey === "video" ? <Spinner className="h-5 w-5 text-emerald-600" /> : <Film className="h-6 w-6 text-slate-400" />}
                          Upload video
                          <input type="file" accept="video/mp4,video/quicktime" className="hidden" onChange={(e) => e.target.files?.[0] && uploadFile(e.target.files[0], "video", setVideoUrl, "video")} />
                        </label>
                      )}
                      <div className="min-w-[200px] flex-1 space-y-2">
                        <input value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="…or paste a public video link (https://)" className={input} />
                        {videoUrl && <MediaCheck url={videoUrl} kind="video" />}
                        <div className="flex items-center gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                            {uploadingKey === "thumb" ? <Spinner className="h-3.5 w-3.5" /> : <ImagePlus className="h-3.5 w-3.5" />} {thumbUrl ? "Change cover" : "Custom cover (optional)"}
                            <input type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => e.target.files?.[0] && uploadFile(e.target.files[0], "image", setThumbUrl, "thumb")} />
                          </label>
                          {thumbUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={mediaSrc(thumbUrl)} alt="" className="h-9 w-9 rounded-lg object-cover" />
                          )}
                          {videoUrl && (
                            <button type="button" onClick={() => (setVideoUrl(""), setThumbUrl(""))} className="text-xs text-slate-500 hover:text-rose-600">
                              Remove
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400">Without a cover, Meta picks a frame from the video.</p>
                      </div>
                    </div>
                  </Field>
                )}

                {format === "carousel" && (
                  <Field label={`Carousel cards (${cards.length}/10)`} hint="2–10 cards, each with its own image and headline. Square 1080×1080 images. Meta can show the best-performing card first.">
                    <div className="space-y-3">
                      {cards.map((card, i) => (
                        <div key={i} className="flex flex-wrap items-start gap-3 rounded-2xl border border-slate-200 p-3">
                          <div className="flex flex-col items-center gap-1">
                            <span className="text-[10px] font-bold text-slate-400">CARD {i + 1}</span>
                            <label className="flex h-20 w-20 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 hover:border-emerald-300">
                              {uploadingKey === `card${i}` ? (
                                <Spinner className="h-4 w-4 text-emerald-600" />
                              ) : card.imageUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={mediaSrc(card.imageUrl)} alt="" className="h-full w-full object-cover" />
                              ) : (
                                <ImagePlus className="h-5 w-5 text-slate-400" />
                              )}
                              <input
                                type="file"
                                accept="image/jpeg,image/png"
                                className="hidden"
                                onChange={(e) =>
                                  e.target.files?.[0] && uploadFile(e.target.files[0], "image", (url) => setCards((cs) => cs.map((c, j) => (j === i ? { ...c, imageUrl: url } : c))), `card${i}`)
                                }
                              />
                            </label>
                          </div>
                          <div className="grid min-w-[220px] flex-1 gap-2 sm:grid-cols-2">
                            <input value={card.headline} onChange={(e) => setCards((cs) => cs.map((c, j) => (j === i ? { ...c, headline: e.target.value } : c)))} placeholder="Headline" maxLength={60} className={`${input} py-2`} />
                            <input value={card.description} onChange={(e) => setCards((cs) => cs.map((c, j) => (j === i ? { ...c, description: e.target.value } : c)))} placeholder="Description (optional)" className={`${input} py-2`} />
                            {destination === "website" && objective !== "OUTCOME_LEADS" && (
                              <input value={card.link} onChange={(e) => setCards((cs) => cs.map((c, j) => (j === i ? { ...c, link: e.target.value } : c)))} placeholder="Card link (optional, uses the main link)" className={`${input} py-2 sm:col-span-2`} />
                            )}
                          </div>
                          <div className="flex flex-col gap-1">
                            <button type="button" disabled={i === 0} onClick={() => setCards((cs) => { const n = [...cs]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })} className={btn.ghost} title="Move up">
                              ↑
                            </button>
                            <button type="button" disabled={i === cards.length - 1} onClick={() => setCards((cs) => { const n = [...cs]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })} className={btn.ghost} title="Move down">
                              ↓
                            </button>
                            <button type="button" disabled={cards.length <= 2} onClick={() => setCards((cs) => cs.filter((_, j) => j !== i))} className={`${btn.ghost} hover:text-rose-600`} title="Remove card">
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                      {cards.length < 10 && (
                        <button type="button" onClick={() => setCards((cs) => [...cs, newCard()])} className={btn.secondary}>
                          + Add card
                        </button>
                      )}
                    </div>
                  </Field>
                )}

                {format === "existing" && (
                  <Field label="Choose a post to boost" hint="Likes, comments and shares the post already has stay on it. Boosted Instagram posts need their original caption and media.">
                    {igForPage && (
                      <div className="mb-3 flex w-fit rounded-xl bg-slate-100 p-1 text-xs font-semibold">
                        {(["facebook", "instagram"] as const).map((pl) => (
                          <button
                            key={pl}
                            type="button"
                            onClick={() => (setExistingPlatform(pl), setExistingPostId(""))}
                            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${existingPlatform === pl ? "bg-white shadow" : "text-slate-500"}`}
                          >
                            {pl === "facebook" ? <FacebookIcon className="h-3.5 w-3.5 text-[#1877F2]" /> : <InstagramIcon className="h-3.5 w-3.5 text-pink-600" />}
                            {pl === "facebook" ? "Facebook posts" : "Instagram posts"}
                          </button>
                        ))}
                      </div>
                    )}
                    {posts === null ? (
                      <Spinner className="h-5 w-5 text-emerald-600" />
                    ) : posts.length === 0 ? (
                      <p className="text-xs text-slate-500">No posts found on this account yet.</p>
                    ) : (
                      <div className="grid max-h-[420px] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3">
                        {posts.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setExistingPostId(p.id)}
                            className={`overflow-hidden rounded-xl border text-left transition ${existingPostId === p.id ? "border-emerald-500 ring-4 ring-emerald-500/15" : "border-slate-200 hover:border-slate-300"}`}
                          >
                            <div className="relative aspect-square bg-slate-100">
                              {p.image ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={p.image} alt="" className="h-full w-full object-cover" />
                              ) : (
                                <p className="line-clamp-6 p-2 text-[11px] text-slate-600">{p.text}</p>
                              )}
                              {existingPostId === p.id && (
                                <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white">
                                  <Check className="h-3.5 w-3.5" />
                                </span>
                              )}
                            </div>
                            <div className="p-2">
                              <p className="truncate text-[11px] text-slate-700">{p.text || "No caption"}</p>
                              <p className="text-[10px] text-slate-400">
                                ❤ {fmtNum(p.likes)} · 💬 {fmtNum(p.comments)} · {new Date(p.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                              </p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </Field>
                )}

                {format !== "existing" && (
                  <>
                    <Field label="Primary text" hint={`${primaryText.length} characters · the first ~125 show before "See more"`}>
                      <textarea value={primaryText} onChange={(e) => setPrimaryText(e.target.value)} rows={3} className={input} placeholder="Tell people what you offer and why they should act now." />
                    </Field>
                    {format !== "carousel" && (
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Headline" hint={`${headline.length}/40 recommended`}>
                          <input value={headline} onChange={(e) => setHeadline(e.target.value)} className={input} placeholder="e.g. 20% off this week" />
                        </Field>
                        <Field label="Description (optional)" hint="Shown under the headline on some placements">
                          <input value={description} onChange={(e) => setDescription(e.target.value)} className={input} placeholder="e.g. Free delivery across India" />
                        </Field>
                      </div>
                    )}
                    {objective === "OUTCOME_LEADS" ? (
                      <Field label="Instant form" hint="Leads from this form sync into AllChat → Lead Ads automatically.">
                        {forms === null ? (
                          <Spinner className="h-4 w-4 text-emerald-600" />
                        ) : pageForms.length === 0 ? (
                          <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
                            No active instant forms on {pageAcc?.name}. Create one in Meta Business Suite → Instant forms, then come back.
                          </p>
                        ) : (
                          <select value={leadFormId} onChange={(e) => setLeadFormId(e.target.value)} className={input}>
                            <option value="">Choose a form…</option>
                            {pageForms.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </Field>
                    ) : destination === "website" ? (
                      <>
                        <Field label="Website link" hint="The page people land on after tapping the ad.">
                          <input value={link} onChange={(e) => setLink(e.target.value)} className={input} placeholder="https://yourwebsite.com/offer" />
                        </Field>
                        <Field label="Tracking parameters (optional)" hint="Added to the link so Google Analytics shows these visits came from this ad.">
                          <div className="flex flex-wrap gap-2">
                            <input value={urlTags} onChange={(e) => setUrlTags(e.target.value)} className={`${input} flex-1`} placeholder="utm_source=facebook&utm_medium=paid" />
                            {!urlTags && (
                              <button
                                type="button"
                                onClick={() => setUrlTags(`utm_source=facebook&utm_medium=paid&utm_campaign=${encodeURIComponent((name || "allchat").toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "").slice(0, 40))}`)}
                                className={btn.secondary}
                              >
                                <Link2 className="h-4 w-4" /> Add UTM tags
                              </button>
                            )}
                          </div>
                        </Field>
                      </>
                    ) : (
                      <p className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
                        <MessageCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        The button opens a {destination === "whatsapp" ? "WhatsApp chat with your business — it shows up in Live Chat" : destination === "messenger" ? "Messenger chat with your Page — it shows up in Social Inbox" : "DM to your Instagram account — it shows up in Social Inbox"}.
                      </p>
                    )}
                    {(objective === "OUTCOME_LEADS" || destination === "website") && (
                      <Field label="Button">
                        <select value={cta} onChange={(e) => setCta(e.target.value)} className={input}>
                          {CTAS.filter(([v]) => v !== "WHATSAPP_MESSAGE").map(([v, l]) => (
                            <option key={v} value={v}>
                              {l}
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                  </>
                )}
              </div>
            )}

            {step === 5 && (
              <div className="space-y-5">
                <H t="Check everything" />
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
                  <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                    <ShieldCheck className="h-4 w-4" /> How Meta reads your audience
                  </p>
                  {estimating && !estimate?.sentences?.length ? (
                    <Spinner className="mt-2 h-4 w-4 text-emerald-600" />
                  ) : estimate?.sentences?.length ? (
                    <dl className="mt-2 space-y-1.5 text-sm">
                      {estimate.sentences.map((x) => (
                        <div key={x.title} className="flex gap-3">
                          <dt className={`w-28 shrink-0 ${/location/i.test(x.title) ? "font-semibold text-emerald-800" : "text-slate-500"}`}>{x.title}</dt>
                          <dd className="text-slate-800">{x.lines.join(" · ")}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p className="mt-1 text-xs text-slate-500">{estimate?.error || "Meta's summary appears here."}</p>
                  )}
                  <p className="mt-2 text-[11px] text-emerald-800/70">This is Meta&apos;s own description — the ad is delivered exactly to these places.</p>
                </div>
                <div className="rounded-2xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <Eye className="h-4 w-4 text-sky-600" /> Preview made by Meta
                    </p>
                    <button type="button" onClick={loadPreviews} disabled={previewing || format === "video"} className={btn.secondary}>
                      {previewing ? <Spinner /> : <Eye className="h-4 w-4" />} {previews ? "Refresh previews" : "Show previews"}
                    </button>
                  </div>
                  {format === "video" ? (
                    <p className="mt-2 text-xs text-slate-500">Video previews are made by Meta after the video is uploaded — open the campaign in Meta Ads Manager once it&apos;s created.</p>
                  ) : previewError && !previews?.some((x) => x.src) ? (
                    <p className="mt-2 text-xs text-rose-600">{previewError}</p>
                  ) : previews ? (
                    <>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {previews.map((pv, i) => (
                          <button
                            key={pv.format}
                            type="button"
                            onClick={() => setPreviewTab(i)}
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${previewTab === i ? "bg-slate-900 text-white" : pv.src ? "bg-slate-100 text-slate-600" : "bg-slate-50 text-slate-300"}`}
                          >
                            {pv.label}
                          </button>
                        ))}
                      </div>
                      <div className="mt-3 flex justify-center rounded-2xl bg-slate-50 p-3">
                        {previews[previewTab]?.src ? (
                          <iframe
                            key={previews[previewTab].src!}
                            src={previews[previewTab].src!}
                            title={previews[previewTab].label}
                            className="h-[620px] w-[340px] rounded-xl border-0 bg-white"
                            sandbox="allow-scripts allow-same-origin allow-popups"
                            loading="lazy"
                          />
                        ) : (
                          <p className="py-10 text-xs text-slate-500">{previews[previewTab]?.error || "Meta has no preview for this placement with this ad."}</p>
                        )}
                      </div>
                      <p className="mt-2 text-[11px] text-slate-400">Exactly how Meta will show the ad. You may need to be logged in to Facebook in this browser to see it.</p>
                    </>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">See the ad as it will look in Facebook and Instagram feeds, Stories and Reels — nothing is created.</p>
                  )}
                </div>
                <dl className="divide-y divide-slate-100 rounded-2xl border border-slate-200 text-sm">
                  <RV k="Ad account" v={`${account?.name} (${cur})`} />
                  <RV k="Goal" v={`${objectiveInfo.label} · "${name}"`} onEdit={() => setStep(0)} />
                  <RV
                    k="Budget"
                    v={`${fmtMoney(budget, cur)} ${budgetType === "daily" ? "per day" : "total"} · from ${new Date(startTime).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}${endTime ? ` to ${new Date(endTime).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ", no end date"}`}
                    onEdit={() => setStep(1)}
                  />
                  <RV
                    k="Audience"
                    v={[
                      [...countries, ...locations.filter((l) => !l.exclude).map((l) => `${l.label || l.name}${l.type === "city" ? ` (+${l.radius || 25} km)` : l.type === "custom" ? ` (${l.radius || 5} km)` : ""}`)].join(", "),
                      locations.some((l) => l.exclude) ? `excluding ${locations.filter((l) => l.exclude).map((l) => l.label || l.name).join(", ")}` : "",
                      `age ${ageMin}-${ageMax === 65 ? "65+" : ageMax}`,
                      ["everyone", "men", "women"][gender],
                      interests.length ? interests.map((i) => i.name).join(", ") : "",
                      locales.length ? `languages: ${locales.map((l) => l.name).join(", ")}` : "",
                      advantage ? "Advantage+ audience on" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    onEdit={() => setStep(2)}
                  />
                  <RV k="Placements" v={autoPlacements ? "Advantage+ (automatic)" : [...fbPos.map((p) => `FB ${p}`), ...(igForPage ? igPos.map((p) => `IG ${p}`) : [])].join(", ")} onEdit={() => setStep(3)} />
                  <RV
                    k="Ad"
                    v={[
                      { image: "Single image", video: "Video", carousel: `Carousel · ${cards.filter((c) => c.imageUrl).length} cards`, existing: `Boosting an existing ${existingPlatform === "instagram" ? "Instagram" : "Facebook"} post` }[format],
                      objective === "OUTCOME_LEADS" ? "Instant form" : destination === "website" ? link.replace(/^https?:\/\//, "").split("/")[0] : { whatsapp: "Opens WhatsApp", messenger: "Opens Messenger", instagram: "Opens Instagram Direct" }[destination],
                      format !== "existing" && format !== "carousel" ? headline : "",
                      bidStrategy === "COST_CAP" ? `cost goal ${fmtMoney(bidAmount, cur)}` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    onEdit={() => setStep(4)}
                  />
                </dl>
                {allErrs.length > 0 ? (
                  <ul className="space-y-1">
                    {allErrs.map((e) => (
                      <li key={e} className="flex items-center gap-2 text-sm text-rose-600">
                        <AlertTriangle className="h-4 w-4" /> {e}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="flex items-start gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                    <PauseCircle className="mt-0.5 h-4 w-4 shrink-0" /> The campaign, ad set and ad are created <b>paused</b>. No money is spent until you turn it on.
                  </p>
                )}
              </div>
            )}

            {/* Footer */}
            <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5">
              <button onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0} className={btn.secondary}>
                <ChevronLeft className="h-4 w-4" /> Back
              </button>
              <div className="flex items-center gap-3">
                {errs.length > 0 && step < 5 && <span className="hidden text-xs text-rose-600 sm:block">{errs[0]}</span>}
                {step < 5 ? (
                  <button onClick={() => setStep((s) => s + 1)} disabled={errs.length > 0} className={btn.primary}>
                    Next <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button onClick={create} disabled={creating || allErrs.length > 0} className={btn.primary}>
                    {creating ? <Spinner /> : <Rocket className="h-4 w-4" />} Create campaign (paused)
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Side: audience + preview */}
          <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
            <div className={`${card} p-4`}>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Estimated audience</p>
              {estimating ? (
                <Spinner className="mt-2 h-4 w-4 text-emerald-600" />
              ) : estimate && estimate.upper ? (
                <>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {fmtNum(estimate.lower)} – {fmtNum(estimate.upper)}
                  </p>
                  <p className="text-xs text-slate-500">people a month · {estimate.upper < 50000 ? "narrow" : estimate.upper > 20000000 ? "very broad" : "good size"}</p>
                  {estimate.daily && estimate.daily.reach > 0 && <p className="mt-1 text-xs font-semibold text-emerald-700">≈ {fmtNum(estimate.daily.reach)} reached a day with your budget</p>}
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 via-emerald-500 to-sky-500"
                      style={{ width: `${Math.min(100, Math.max(6, (Math.log10(estimate.upper || 1) / 8) * 100))}%` }}
                    />
                  </div>
                </>
              ) : (
                <p className="mt-1 text-xs text-slate-500">{estimate?.error || "Shown on the Budget and Audience steps."}</p>
              )}
            </div>
            <div className={`${card} p-4`}>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Ad preview · Facebook Feed</p>
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex items-center gap-2 px-3 py-2.5">
                  {pageAcc ? <AccountAvatar account={pageAcc} size={34} /> : <div className="h-8 w-8 rounded-full bg-slate-200" />}
                  <div className="flex-1">
                    <p className="text-xs font-semibold">{pageAcc?.name || "Your Page"}</p>
                    <p className="text-[10px] text-slate-500">Sponsored · <Globe className="inline h-2.5 w-2.5" /></p>
                  </div>
                  <MoreHorizontal className="h-4 w-4 text-slate-400" />
                </div>
                {format === "existing" ? (
                  (() => {
                    const p = (posts || []).find((x) => x.id === existingPostId);
                    return p ? (
                      <>
                        <p className="line-clamp-3 whitespace-pre-wrap px-3 pb-2 text-[13px] leading-snug">{p.text}</p>
                        {p.image && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.image} alt="" className="aspect-square w-full object-cover" />
                        )}
                      </>
                    ) : (
                      <div className="flex aspect-square w-full items-center justify-center bg-slate-100 text-xs text-slate-400">Choose a post to boost</div>
                    );
                  })()
                ) : (
                  <>
                    <p className="whitespace-pre-wrap px-3 pb-2 text-[13px] leading-snug">{primaryText || <span className="text-slate-400">Your primary text…</span>}</p>
                    {format === "video" && videoUrl ? (
                      <video src={mediaSrc(videoUrl)} poster={thumbUrl ? mediaSrc(thumbUrl) : undefined} muted autoPlay loop playsInline className="aspect-square w-full bg-black object-cover" />
                    ) : format === "carousel" ? (
                      <div className="flex gap-1.5 overflow-x-auto px-3 pb-1">
                        {cards.map((c, i) => (
                          <div key={i} className="w-[70%] shrink-0 overflow-hidden rounded-lg border border-slate-200">
                            {c.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={mediaSrc(c.imageUrl)} alt="" className="aspect-square w-full object-cover" />
                            ) : (
                              <div className="flex aspect-square w-full items-center justify-center bg-slate-100 text-slate-300">
                                <ImageIcon className="h-8 w-8" />
                              </div>
                            )}
                            <p className="truncate bg-slate-50 px-2 py-1.5 text-xs font-semibold">{c.headline || `Card ${i + 1}`}</p>
                          </div>
                        ))}
                      </div>
                    ) : imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={mediaSrc(imageUrl)} alt="" className="aspect-square w-full object-cover" />
                    ) : (
                      <div className="flex aspect-square w-full items-center justify-center bg-slate-100 text-slate-300">
                        <ImageIcon className="h-10 w-10" />
                      </div>
                    )}
                  </>
                )}
                <div className="flex items-center gap-3 bg-slate-50 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[10px] uppercase text-slate-500">
                      {objective === "OUTCOME_LEADS" ? "Instant form" : destination === "whatsapp" ? "WhatsApp" : destination === "messenger" ? "Messenger" : destination === "instagram" ? "Instagram" : link.replace(/^https?:\/\//, "").split("/")[0] || "yourwebsite.com"}
                    </p>
                    <p className="truncate text-sm font-semibold">{headline || "Your headline"}</p>
                    {description && <p className="truncate text-xs text-slate-500">{description}</p>}
                  </div>
                  <span className="shrink-0 rounded-md bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800">
                    {objective !== "OUTCOME_LEADS" && destination === "whatsapp" ? "Send WhatsApp message" : objective !== "OUTCOME_LEADS" && destination === "messenger" ? "Send message" : objective !== "OUTCOME_LEADS" && destination === "instagram" ? "Send message" : format === "existing" ? "Boost post" : CTAS.find((c) => c[0] === cta)?.[1]}
                  </span>
                </div>
                <div className="flex justify-around border-t border-slate-100 py-1.5 text-xs font-semibold text-slate-500">
                  <span className="flex items-center gap-1">
                    <ThumbsUp className="h-3.5 w-3.5" /> Like
                  </span>
                  <span className="flex items-center gap-1">
                    <MessageCircle className="h-3.5 w-3.5" /> Comment
                  </span>
                  <span className="flex items-center gap-1">
                    <Share2 className="h-3.5 w-3.5" /> Share
                  </span>
                </div>
              </div>
            </div>
            <p className="flex items-start gap-1.5 px-1 text-[11px] text-slate-500">
              <Info className="mt-0.5 h-3 w-3 shrink-0" /> Every new ad is reviewed by Meta before it runs, usually within 24 hours.
            </p>
          </aside>
        </div>
      )}
    </MetaPage>
  );
}

function H({ t }: { t: string }) {
  return <h2 className="text-lg font-bold text-slate-900">{t}</h2>;
}
function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-semibold text-slate-700">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${on ? "border-emerald-500 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}
    >
      {children}
    </button>
  );
}
function Tag({ children, onRemove }: { children: React.ReactNode; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-2.5 pr-1 text-xs font-semibold text-slate-700">
      {children}
      <button onClick={onRemove} className="rounded-full p-0.5 hover:bg-slate-200">
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}
function RV({ k, v, onEdit }: { k: string; v: string; onEdit?: () => void }) {
  return (
    <div className="flex gap-4 px-4 py-3">
      <dt className="w-28 shrink-0 text-slate-500">{k}</dt>
      <dd className="flex-1 text-slate-800">{v}</dd>
      {onEdit && (
        <button onClick={onEdit} className="text-xs font-semibold text-emerald-700 hover:underline">
          Edit
        </button>
      )}
    </div>
  );
}
function PosGroup({ title, icon, options, value, onChange }: { title: string; icon: React.ReactNode; options: string[][]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-800">
        {icon} {title}
      </p>
      <div className="space-y-1.5">
        {options.map(([v, l]) => (
          <label key={v} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
            <input type="checkbox" checked={value.includes(v)} onChange={() => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])} className="h-4 w-4 accent-emerald-600" />
            {l}
          </label>
        ))}
      </div>
    </div>
  );
}

function LocRow({
  icon,
  title,
  type,
  exclude,
  onToggleExclude,
  onRemove,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  type: string;
  exclude?: boolean;
  onToggleExclude?: () => void;
  onRemove: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-3 px-3 py-2.5 ${exclude ? "bg-rose-50/50" : ""}`}>
      {exclude ? <Ban className="h-4 w-4 text-rose-500" /> : icon}
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-semibold ${exclude ? "text-rose-700 line-through decoration-rose-300" : "text-slate-800"}`}>{title}</p>
        <p className="text-[11px] text-slate-500">
          {type}
          {exclude && " · excluded"}
        </p>
      </div>
      {children}
      {onToggleExclude && (
        <button onClick={onToggleExclude} className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${exclude ? "text-emerald-700 hover:bg-emerald-50" : "text-rose-600 hover:bg-rose-50"}`}>
          {exclude ? "Include" : "Exclude"}
        </button>
      )}
      <button onClick={onRemove} className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Remove">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/** A PIN / ZIP code, e.g. 135001 */
const CODE_RE = /^[A-Za-z]?\d[\dA-Za-z -]{2,9}$/;
/** A pasted link, or "30.37, 76.78" */
const MAPLINK_RE = /^\s*(https?:\/\/|-?\d{1,3}\.\d+\s*,\s*-?\d{1,3}\.\d+\s*$)/i;
/** What a Google result is */
const KIND: Record<string, string> = { country: "Country", region: "State", city: "City", zip: "PIN code", area: "Area" };
const newSession = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;

/** Remember a company, so its name finds it next time (Google's search results may not be stored) */
function remember(p: any, fromLink: boolean) {
  if (p.type !== "custom" || p.placeId || p.approximate || p.source === "saved" || /^Pin -?\d/.test(p.name)) return;
  // For a link without an address the detail is only the position
  const detail = fromLink && /^-?\d/.test(p.detail || "") ? "" : p.detail;
  api("/api/meta/ads/places", { method: "POST", json: { name: p.name, detail, lat: p.lat, lng: p.lng } }).catch(() => {});
}

/** Add a company from its Google Maps link */
function MapLinkAdd({ act, onPick }: { act: string | null; onPick: (r: any) => void }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const add = async () => {
    if (!url.trim() || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await api(`/api/meta/ads/targeting?type=maplink&act=${act || ""}&url=${encodeURIComponent(url.trim())}`);
      const p = r.results[0];
      remember(p, true);
      onPick(p);
      setUrl("");
      setMsg({ ok: true, text: p.approximate ? `${p.name} was added, but this link only has its address. Check the pin on the map and drag it if needed.` : `${p.name} was added.` });
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
      <label className="block text-xs font-semibold text-slate-700" htmlFor="map-link">
        Add a company from its Google Maps link
      </label>
      <div className="mt-1.5 flex flex-wrap gap-2">
        <input
          id="map-link"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            void add();
          }}
          placeholder="https://maps.app.goo.gl/…"
          className={`${input} min-w-[200px] !w-auto flex-1`}
        />
        <button type="button" onClick={add} disabled={!url.trim() || busy} className={btn.primary}>
          {busy ? <Spinner className="h-4 w-4" /> : <MapPin className="h-4 w-4" />} Add location
        </button>
      </div>
      <p className={`mt-1.5 text-xs ${msg ? (msg.ok ? "text-emerald-700" : "text-rose-600") : "text-slate-500"}`} role={msg ? "status" : undefined}>
        {msg ? msg.text : "In Google Maps, open the company, tap Share, copy the link and paste it here."}
      </p>
    </div>
  );
}

function TargetSearch({ act, type, placeholder, onPick, cc, near, google }: { act: string | null; type: "interest" | "location" | "locale"; placeholder: string; onPick: (r: any) => void; cc?: string; near?: string; google?: boolean }) {
  const [q, setQ] = useState("");
  const [areas, setAreas] = useState<any[]>([]);
  const [places, setPlaces] = useState<any[]>([]);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [guide, setGuide] = useState(false);
  const session = useRef(newSession());
  const request = useRef(0);

  const term = q.trim();
  const isLink = type === "location" && MAPLINK_RE.test(term);
  const looksLikeCode = type === "location" && !isLink && CODE_RE.test(term) && /\d{3,}/.test(term);
  const res = [...areas, ...places];
  const tail = `&act=${act || ""}${cc ? `&cc=${cc}` : ""}`;
  const base = "/api/meta/ads/targeting?type=";

  useEffect(() => {
    const id = ++request.current;
    const current = () => request.current === id;
    setError("");
    setHint("");
    if (term.length < 2) {
      setAreas([]);
      setPlaces([]);
      setSearched(false);
      setBusy(false);
      return;
    }
    setBusy(true);
    const t = setTimeout(async () => {
      const get = (url: string) =>
        api(url).catch((e: any) => {
          if (current()) setError(e.message);
          return { results: [] };
        });
      // Show each list as soon as it arrives: the first business search in a new city takes a few seconds
      const show = (r: any, put: (list: any[]) => void) => {
        if (!current()) return;
        put(r.results || []);
        if (r.hint) setHint(r.hint);
        if (r.results?.length) {
          setSearched(true);
          setOpen(true);
        }
        return !!r.results?.length;
      };
      setHi(0);
      setPlaces([]);
      const placeUrl = `${base}place&q=${encodeURIComponent(term)}&session=${session.current}${near ? `&near=${near}` : ""}${tail}`;
      if (google && type === "location" && !isLink && !looksLikeCode) {
        const r = await get(placeUrl);
        if (!current()) return;
        if (r.google) {
          setAreas([]);
          show(r, setPlaces);
          setBusy(false);
          return;
        }
        // Google found nothing: look in the other lists
        setError("");
      }
      const jobs = isLink ? [get(`${base}maplink&url=${encodeURIComponent(term)}${tail}`).then((r) => show(r, setPlaces))] : [get(`${base}${type}&q=${encodeURIComponent(term)}${tail}`).then((r) => show(r, setAreas))];
      if (isLink) setAreas([]);
      else if (type === "location" && !looksLikeCode && term.length > 1)
        jobs.push(get(placeUrl).then((r) => show(r, setPlaces)));
      const [first] = await Promise.all(jobs);
      // A PIN code Meta doesn't know: Google still finds where it is
      if (google && looksLikeCode && current() && !first) await get(placeUrl).then((r) => show(r, setPlaces));
      if (!current()) return;
      setSearched(true);
      setOpen(true);
      setBusy(false);
    }, 350);
    return () => clearTimeout(t);
  }, [term, type, isLink, looksLikeCode, tail, near, google]);

  const pick = async (r: any) => {
    let chosen = r;
    if (r.placeId) {
      const id = ++request.current;
      setBusy(true);
      setError("");
      try {
        chosen = { ...r, ...(await api(`${base}placepos&id=${encodeURIComponent(r.placeId)}&session=${session.current}${tail}`)) };
      } catch (e: any) {
        if (request.current === id) {
          setError(e.message);
          setBusy(false);
        }
        return;
      }
      if (request.current !== id) return;
      session.current = newSession();
    }
    remember(chosen, isLink);
    onPick(chosen);
    setGuide(false);
    setQ("");
    setAreas([]);
    setPlaces([]);
    setBusy(false);
    setOpen(false);
  };

  const showList = open && term.length >= 2 && searched;
  return (
    // The open list must cover the search boxes below it
    <div className={`relative ${showList ? "z-30" : "z-10"}`}>
      {looksLikeCode ? <Hash className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-500" /> : <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />}
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (!showList) return;
          if (e.key === "Enter") {
            e.preventDefault();
            if (res[hi]) pick(res[hi]);
          }
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHi((h) => Math.max(0, Math.min(res.length - 1, h + 1)));
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setHi((h) => Math.max(0, h - 1));
          }
        }}
        placeholder={placeholder}
        className={`${input} px-9`}
      />
      {busy && <Spinner className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />}
      {showList && (
        <div onMouseDown={(e) => e.preventDefault()} className="absolute z-[1100] mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          {res.map((r, i) => (
            <button
              type="button"
              key={`${r.type || ""}-${r.id || r.key}`}
              onMouseEnter={() => setHi(i)}
              onClick={() => pick(r)}
              className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm ${i === hi ? "bg-slate-50" : ""}`}
            >
              <span className="flex min-w-0 items-center gap-2">
                {type === "location" &&
                  (r.type === "zip" ? (
                    <Hash className="h-3.5 w-3.5 shrink-0 text-violet-500" />
                  ) : r.type === "country" ? (
                    <Globe className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                  ) : r.type === "custom" && (!r.kind || r.kind === "place") ? (
                    <Store className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  ) : (
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  ))}
                <span className="min-w-0">
                  <span className="block truncate font-medium text-slate-800">{r.type === "custom" ? r.name : r.label || r.name}</span>
                  {(r.path || r.detail) && <span className="block truncate text-[11px] text-slate-500">{r.path || r.detail}</span>}
                </span>
              </span>
              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                {r.type === "custom" ? KIND[r.kind] || "Place" : type === "location" ? LOC_TYPE[r.type] || r.type : type === "locale" ? "Language" : r.size ? `${fmtNum(r.size)} people` : "Interest"}
              </span>
            </button>
          ))}
          {error ? (
            <p className="px-3 py-2 text-xs text-rose-600">{error}</p>
          ) : (
            res.length === 0 &&
            !busy && (
              <p className="px-3 py-3 text-xs text-slate-500">
                {looksLikeCode ? `No PIN / ZIP code "${term}" found${cc ? ` in ${cc}` : ""}. Check the number, or search the town name instead.` : hint || "Nothing found. Try another spelling."}
              </p>
            )
          )}
          {busy && type === "location" && (
            <p className="flex items-center gap-1.5 px-3 py-2 text-xs text-slate-500">
              <Spinner className="h-3 w-3" /> Looking for businesses…
            </p>
          )}
          {!isLink && places.some((p) => p.source !== "saved") && (
            <p translate="no" className="px-3 pb-1 pt-1.5 text-right text-[11px] text-slate-500">
              {places.some((p) => p.placeId) ? "Google Maps" : places.some((p) => p.source === "osm") ? "© OpenStreetMap contributors" : "© Overture Maps Foundation"}
            </p>
          )}
          {type === "location" && !isLink && !looksLikeCode && !google && term.length > 2 && (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(term)}`}
              target="_blank"
              rel="noreferrer"
              onClick={() => setGuide(true)}
              className="flex items-center gap-2 border-t border-slate-100 px-3 py-2.5 text-sm font-semibold text-sky-700 hover:bg-sky-50"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">Not here? Find “{term}” on Google Maps (free)</span>
            </a>
          )}
        </div>
      )}
      {guide && !showList && (
        <p className="mt-2 rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-800">
          In Google Maps, open the company, click Share, copy the link and paste it in the box below. AllChat remembers it, so next time you can just type its name.
        </p>
      )}
    </div>
  );
}
