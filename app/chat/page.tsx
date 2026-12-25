/* eslint-disable react/no-unescaped-entities */
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/set-state-in-effect */
/* =====================================================================
   LIVE CHAT PAGE - MULTI-WABA SUPPORT & CHAT TRANSFER & DELETE
   ✅ FIX: Only shows contacts who have replied (3 layers of filtering)
   ✅ FIX: Global server-side search for name & number
   ===================================================================== */

"use client";

import { useBrand } from "@/components/BrandProvider";
import { useEffect, useMemo, useState, useRef, useCallback } from "react";
import Sidebar from "@/components/Sidebar";
import { ChatMenu, DoneButton, setChatState } from "@/components/chat/ChatMenu";
import PageLoader from "@/components/ui/PageLoader";
import {
  Search, Send, Loader2, MessageSquare, CheckCheck,
  MoreVertical, Paperclip, Smile, Mic, Phone, Video,
  FileText, ArrowDown, X, Lock, Tag, ExternalLink,
  Image as ImageIcon, ArrowLeft, ChevronDown, Radio, AlertCircle,
  Check, Forward, Pin, Star, UserCheck, Users, Trash2, ShoppingBag,
} from "lucide-react";
import ProductMessageModal from "@/components/ProductMessageModal";
import { renderWhatsApp } from "@/components/WhatsAppText";
import { fillName, fillTemplate, needsPreview } from "@/components/chat/fill";
import EmojiPicker from "@/components/chat/EmojiPicker";
import VoiceRecorder from "@/components/chat/VoiceRecorder";
import { PaymentModal, SendLaterModal, WaitingList } from "@/components/chat/LaterAndPay";
import { ChatFind, Marks, MessageHits, MessageMenu, Quote, ReplyBar, type Hit } from "@/components/chat/MessageTools";
import { AiSwitch, call, ChatBanners, ComposerTools, NoteBubble, TemplateModal, useChatContext, windowText, type ChatNote } from "@/components/chat/ChatTools";
import { toast } from "react-toastify";
import { useSession } from "next-auth/react";

/* ========================================================= *
   TYPES
 * ========================================================= */

type TemplateButton = {
  type: "quick_reply" | "url" | "phone_number";
  text: string;
  url?: string;
  phone_number?: string;
  index?: number;
};

type Message = {
  _id: string;
  phone: string;
  text: string;
  direction: "in" | "out";
  createdAt?: string;
  timestamp?: string;
  messageType?: "text" | "image" | "video" | "document" | "audio" | "sticker" | "template";
  mediaUrl?: string | null;
  contactName?: string;
  whatsappMessageId?: string;
  status?: "sent" | "delivered" | "read" | "failed";
  templateName?: string;
  templateHeaderType?: "text" | "image" | "video" | "document" | "none";
  templateHeaderText?: string;
  templateBodyText?: string;
  templateVariables?: string[];
  templateFooter?: string;
  templateButtons?: TemplateButton[] | string;
  templateLanguage?: string;
  whatsappPhoneNumberId?: string;
  fromPhone?: string;
  senderNumber?: string;
  error?: string;
  replyToId?: string;
  reactionIn?: string;
  reactionOut?: string;
  starred?: boolean;
  /** Private team note shown between the messages */
  note?: ChatNote;
};

type Chat = {
  _id: string;
  name?: string;
  phone?: string;
  lastMessage: string;
  lastDirection?: string;
  lastMessageType?: string;
  updatedAt: string;
  whatsappPhoneNumberId?: string;
  done?: boolean;
  blocked?: boolean;
  pinned?: boolean;
};
/** Pinned chats first, then the newest */
const inOrder = (a: Chat, b: Chat) => Number(!!b.pinned) - Number(!!a.pinned) || new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();

type ChatFilter = "all" | "open" | "done" | "blocked";
const FILTERS: [ChatFilter, string][] = [["all", "All"], ["open", "Open"], ["done", "Done"], ["blocked", "Blocked"]];

type WhatsappNumber = {
  _id: string;
  name: string;
  wabaId?: string;
  whatsappPhoneNumberId?: string;
  whatsappAccessToken?: string;
  isActive?: boolean;
};

type ContactDetails = {
  name?: string;
  profilePicUrl?: string;
};

type TeamMember = {
  _id: string;
  name: string;
};

/* ========================================================= *
   HELPER FUNCTIONS
 * ========================================================= */

const getAvatarGradient = (id: string) => {
  const colors = [
    "from-pink-500 to-rose-500",
    "from-violet-500 to-purple-600",
    "from-blue-500 to-cyan-500",
    "from-emerald-500 to-teal-500",
    "from-amber-500 to-orange-500",
    "from-indigo-500 to-blue-600",
  ];
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = id.charCodeAt(i) + ((hash << 5) - hash);
  return colors[Math.abs(hash) % colors.length];
};

const getAvatarText = (name: string | undefined, id: string | undefined) => {
  if (name && name.trim() !== "" && name !== "Unknown") {
    const letters = name.trim().substring(0, 2).toUpperCase();
    if (/^[A-Z]+$/.test(letters)) return letters;
  }
  if (id) {
    const digits = id.replace(/\D/g, "").substring(0, 2);
    if (digits) return digits;
  }
  return "?";
};

const getMessageDate = (msg: Message) => msg.createdAt || msg.timestamp || "";

const parseTemplateButtons = (buttons: TemplateButton[] | string | undefined): TemplateButton[] => {
  if (!buttons) return [];
  if (typeof buttons === "string") {
    try { return JSON.parse(buttons); } catch { return []; }
  }
  return Array.isArray(buttons) ? buttons : [];
};

const handleUnauthorized = (res: Response) => {
  if (res.status === 401) { window.location.href = "/"; return true; }
  return false;
};

/* ========================================================= *
   MAIN COMPONENT
 * ========================================================= */

export default function ChatPage() {
  const brand = useBrand();
  const { data: session, status } = useSession();

  /* -------------------- STATE -------------------- */

  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChat, setActiveChat] = useState<string | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [noteMode, setNoteMode] = useState(false);
  const [voiceFor, setVoiceFor] = useState<string | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [showFind, setShowFind] = useState(false);
  const [showStars, setShowStars] = useState(false);
  /** The message that was jumped to, marked for a moment */
  const [flash, setFlash] = useState("");
  /** A message to show as soon as its chat is loaded */
  const jumpTo = useRef("");
  const messageBox = useRef<HTMLTextAreaElement>(null);
  const [extra, setExtra] = useState<"later" | "payment" | null>(null);
  const [activeChatData, setActiveChatData] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  const [contactDetails, setContactDetails] = useState<Record<string, ContactDetails>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [chatFilter, setChatFilter] = useState<ChatFilter>("all");
  const chatFilterRef = useRef<ChatFilter>("all");
  const [stateBusy, setStateBusy] = useState(false);

  const [whatsappNumbers, setWhatsappNumbers] = useState<WhatsappNumber[]>([]);
  const [selectedWabaId, setSelectedWabaId] = useState<string>("");
  const [loadingNumbers, setLoadingNumbers] = useState(true);
  const { context: chatContext, reload: reloadContext } = useChatContext(activeChat ? activeChat.replace(/\D/g, "") : null, selectedWabaId);

  const [mediaErrors, setMediaErrors] = useState<Record<string, boolean>>({});
  const [fetchedTemplateData, setFetchedTemplateData] = useState<Record<string, any>>({});
  const fetchedTemplates = useRef<Set<string>>(new Set());

  const [picErrors, setPicErrors] = useState<Record<string, boolean>>({});
  const [showChatList, setShowChatList] = useState(true);

  const [_chatPage, setChatPage] = useState(1);
  const [hasMoreChats, setHasMoreChats] = useState(true);
  const [loadingMoreChats, setLoadingMoreChats] = useState(false);

  // Transfer Chat States
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [selectedTransferUser, setSelectedTransferUser] = useState<string | null>(null);
  const [transferStatus, setTransferStatus] = useState<{ isTransferred: boolean; transferredToName?: string; transferredToId?: string } | null>(null);
  const [currentUserInfo, setCurrentUserInfo] = useState<{ id: string; isTenant: boolean } | null>(null);

  /* -------------------- REFS -------------------- */

  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevMessageCount = useRef(0);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const chatListRef = useRef<HTMLDivElement>(null);
  const fetchedContacts = useRef<Set<string>>(new Set());
  const isFetchingChats = useRef(false);
  const isFetchingMessages = useRef(false);
  const isInitialLoad = useRef(false);

  const activeChatRef = useRef<string | null>(null);
  const contactDetailsRef = useRef<Record<string, ContactDetails>>({});
  const activeChatDataRef = useRef<Chat | null>(null);
  const selectedWabaRef = useRef("");
  const searchQueryRef = useRef<string>(""); // ✅ Ref to hold current search for polling

  useEffect(() => { activeChatRef.current = activeChat; }, [activeChat]);
  useEffect(() => { contactDetailsRef.current = contactDetails; }, [contactDetails]);
  useEffect(() => { activeChatDataRef.current = activeChatData; }, [activeChatData]);
  useEffect(() => { searchQueryRef.current = searchQuery; }, [searchQuery]);
  useEffect(() => { selectedWabaRef.current = selectedWabaId; }, [selectedWabaId]);

  /* -------------------- FETCH CURRENT USER INFO -------------------- */

  useEffect(() => {
    if (status === "authenticated" && session?.user?.id) {
      setCurrentUserInfo({ id: session.user.id, isTenant: (session.user as any).isTenant || false });
    }
  }, [status, session]);

  /* -------------------- FETCH WHATSAPP NUMBERS -------------------- */

  const fetchWhatsappNumbers = useCallback(async () => {
    setLoadingNumbers(true);
    try {
      const res = await fetch("/api/user/whatsapp-numbers", { cache: "no-store" });
      if (!res.ok) { setLoadingNumbers(false); return; }
      const data = await res.json();

      let numbers: WhatsappNumber[] = [];
      if (data.success && Array.isArray(data.numbers)) numbers = data.numbers;
      else if (Array.isArray(data)) numbers = data;
      else if (data.user?.whatsappNumbers) numbers = data.user.whatsappNumbers;
      else if (Array.isArray(data.whatsappNumbers)) numbers = data.whatsappNumbers;

      setWhatsappNumbers(numbers);

      let startNumber = numbers[0]?.whatsappPhoneNumberId || "";

      // "Message" button: /chat?phone=91XXXXXXXXXX&number=… opens that person, even if they never replied.
      const params = new URLSearchParams(window.location.search);
      const wanted = (params.get("phone") || "").replace(/\D/g, "");
      if (wanted && numbers.length > 0) {
        let name = "";
        try {
          const found = await call<{ success: boolean; name: string; number: string | null }>(
            `/api/chat/open?phone=${wanted}&number=${encodeURIComponent(params.get("number") || "")}`
          );
          name = found.name;
          const last = numbers.find((n) => n.whatsappPhoneNumberId && n.whatsappPhoneNumberId === found.number);
          startNumber = (last || numbers.find((n) => n.isActive && n.whatsappPhoneNumberId))?.whatsappPhoneNumberId || startNumber;
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Could not open this chat");
        }
        const chat: Chat = { _id: wanted, phone: wanted, name, lastMessage: "", updatedAt: new Date().toISOString() };
        setActiveChat(wanted);
        setActiveChatData(chat);
        activeChatDataRef.current = chat;
        setShowChatList(false);
      }
      if (startNumber) setSelectedWabaId(startNumber);
    } catch (err) {
      console.error("Failed to fetch WhatsApp numbers:", err);
    } finally {
      setLoadingNumbers(false);
    }
  }, []);

  /* -------------------- FETCH TEAM MEMBERS -------------------- */

  const fetchTeamMembers = useCallback(async () => {
    try {
      const res = await fetch("/api/chat/team", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.success) setTeamMembers(data.members);
      }
    } catch (err) {
      console.error("Failed to fetch team members:", err);
    }
  }, []);

  /* -------------------- HELPER FUNCTIONS -------------------- */

  const getSenderName = useCallback((msg: Message): string | null => {
    if (msg.direction !== "out") return null;
    if (msg.whatsappPhoneNumberId) {
      const match = whatsappNumbers.find((n) => n.whatsappPhoneNumberId === msg.whatsappPhoneNumberId);
      if (match?.name) return match.name;
    }
    if (selectedWabaId) {
      const sel = whatsappNumbers.find((n) => n.whatsappPhoneNumberId === selectedWabaId);
      if (sel?.name) return sel.name;
    }
    if (whatsappNumbers.length === 1 && whatsappNumbers[0]?.name) return whatsappNumbers[0].name;
    return null;
  }, [whatsappNumbers, selectedWabaId]);

  const fetchContactDetails = useCallback(async (phoneId: string) => {
    if (fetchedContacts.current.has(phoneId)) return;
    fetchedContacts.current.add(phoneId);
    try {
      const cleanPhone = phoneId.replace(/\D/g, "");
      if (!cleanPhone) return;

      const res = await fetch(`/api/contacts?phone=${encodeURIComponent(cleanPhone)}`, { cache: "no-store" });
      if (handleUnauthorized(res)) return;

      const data = await res.json();
      if (data.success && data.contact && data.contact.name) {
        const newName = data.contact.name.trim();
        if (newName && newName !== "Unknown") {
          const newPic = data.contact.profilePicUrl || undefined;
          setContactDetails((prev) => ({
            ...prev,
            [phoneId]: { name: newName, profilePicUrl: newPic },
          }));
        }
      }
    } catch { /* silent */ }
  }, []);

  const getResolvedName = useCallback((chat: Chat): string => {
    const contactName = contactDetails[chat._id]?.name;
    if (contactName && contactName.trim()) return contactName;
    if (chat.name?.trim() && chat.name !== "Unknown") return chat.name;
    if (chat.phone?.trim() && chat.phone !== "Unknown") return chat.phone;
    return chat._id;
  }, [contactDetails]);

  const getDisplayName = (chat: Chat | null) => {
    if (!chat) return "";
    const name = getResolvedName(chat);
    return name !== "Unknown" ? name : chat._id;
  };

  /** Name of the person in the open chat, or "" when we only know the number. */
  const openName = activeChat ? getResolvedName(activeChatData?._id === activeChat ? activeChatData : ({ _id: activeChat } as Chat)) : "";
  const activeName = /^unknown$|^\+?\d+$/i.test(openName.trim()) ? "" : openName.trim();

  const getAvatarLabel = (chat: Chat) => getAvatarText(getResolvedName(chat), chat.phone || chat._id);

  const renderAvatar = (chatId: string, sizeClass: string, textClass: string) => {
    const picUrl = contactDetails[chatId]?.profilePicUrl;
    if (picUrl && !picErrors[chatId]) {
      return (
        <img
          src={picUrl}
          alt="avatar"
          className={`${sizeClass} rounded-full object-cover shadow-md flex-shrink-0`}
          onError={() => setPicErrors((prev) => ({ ...prev, [chatId]: true }))}
        />
      );
    }
    return (
      <div className={`${sizeClass} rounded-full bg-gradient-to-br ${getAvatarGradient(chatId)} flex items-center justify-center font-bold text-white ${textClass} shadow-md flex-shrink-0`}>
        {getAvatarLabel({ _id: chatId, name: contactDetails[chatId]?.name } as Chat)}
      </div>
    );
  };

  const checkScrollPosition = () => {
    const c = chatContainerRef.current;
    if (!c) return;
    setShowScrollBtn(c.scrollHeight - c.scrollTop - c.clientHeight >= 120);
  };

  const showMessage = (id: string) => {
    document.getElementById(`msg-${id}`)?.scrollIntoView({ block: "center" });
    setFlash(id);
    setTimeout(() => setFlash((f) => (f === id ? "" : f)), 2500);
  };

  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    chatContainerRef.current?.scrollTo({ top: chatContainerRef.current?.scrollHeight, behavior });
  };

  useEffect(() => {
    const c = chatContainerRef.current;
    if (!c || messages.length === 0) return;

    if (isInitialLoad.current) {
      scrollToBottom("instant");
      isInitialLoad.current = false;
      const want = jumpTo.current;
      jumpTo.current = "";
      const m = want && messages.find((x) => x._id === want || x.whatsappMessageId === want);
      if (m) setTimeout(() => showMessage(m._id), 60);
    } else {
      if (c.scrollHeight - c.scrollTop - c.clientHeight < 200) {
        scrollToBottom("smooth");
      }
    }
  }, [messages]);

  /* -------------------- FETCH TRANSFERRED CHATS -------------------- */

  const fetchTransferredChats = useCallback(async () => {
    // Transferred chats are shown in the full list only
    if (chatFilterRef.current !== "all") return;
    try {
      const res = await fetch("/api/chat/transfer/chats", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.chats.length > 0) {
          setChats((prev) => {
            const map = new Map(prev.map((c) => [c._id, c]));
            data.chats.forEach((c: any) => {
              const cleanId = c._id.replace(/\D/g, "");
              if (!map.has(cleanId)) {
                map.set(cleanId, { ...c, _id: cleanId, phone: (c.phone || cleanId).replace(/\D/g, "") });
              }
            });
            return Array.from(map.values()).sort(inOrder);
          });
        }
      }
    } catch { /* silent */ }
  }, []);

  /* -------------------- LOAD CHATS -------------------- */
  // ✅ ADDED: searchTerm parameter to send to API

  const loadChats = useCallback(async (pageNum = 1, isPolling = false, searchTerm = "") => {
    if (isFetchingChats.current || !selectedWabaId) return;
    isFetchingChats.current = true;

    if (pageNum > 1) setLoadingMoreChats(true);

    try {
      const params = new URLSearchParams();
      params.set("page", String(pageNum));
      params.set("limit", "20");
      params.set("whatsappPhoneNumberId", selectedWabaId);
      params.set("repliedOnly", "true");
      const filter = chatFilterRef.current;
      if (filter !== "all") params.set("state", filter);
      
      // ✅ Send search query to API
      if (searchTerm) {
        params.set("search", searchTerm);
      }

      const res = await fetch(`/api/chats?${params.toString()}`, { cache: "no-store" });
      if (handleUnauthorized(res)) return;
      const data = await res.json();
      // The number was switched while this was loading: these chats belong to the old one.
      if (selectedWabaRef.current !== selectedWabaId || chatFilterRef.current !== filter) return;

      if (data.success && Array.isArray(data.chats)) {
        const normalizedChats = data.chats.map((c: Chat) => ({
          ...c,
          _id: c._id.replace(/\D/g, ""),
          phone: (c.phone || c._id).replace(/\D/g, ""),
        }));

        setChats((prev) => {
          if (pageNum === 1 && !isPolling) {
            const map = new Map<string, Chat>();
            normalizedChats.forEach((c: Chat) => map.set(c._id, c));
            return Array.from(map.values());
          }

          // In Open, Done or Blocked a chat can also leave the list
          if (isPolling && filter !== "all" && prev.length <= 20) return normalizedChats;

          if (isPolling) {
            const existingMap = new Map(prev.map((c) => [c._id, c]));
            let hasChanged = false;

            normalizedChats.forEach((c: Chat) => {
              if (existingMap.has(c._id)) {
                const old = existingMap.get(c._id);
                if (old && (old.lastMessage !== c.lastMessage || old.updatedAt !== c.updatedAt || old.done !== c.done || old.blocked !== c.blocked || old.pinned !== c.pinned)) {
                  existingMap.set(c._id, c);
                  hasChanged = true;
                }
              } else {
                existingMap.set(c._id, c);
                hasChanged = true;
              }
            });

            if (!hasChanged) return prev;
            return Array.from(existingMap.values()).sort(inOrder);
          }

          const map = new Map<string, Chat>(prev.map((c: Chat) => [c._id, c] as [string, Chat]));
          normalizedChats.forEach((c: Chat) => map.set(c._id, c));
          return Array.from(map.values());
        });

        if (pageNum > 1) setChatPage(pageNum);
        setHasMoreChats(data.hasMore !== false);

        const currentContactDetails = contactDetailsRef.current;
        normalizedChats.forEach((chat: Chat) => {
          if (!currentContactDetails[chat._id]) {
            fetchContactDetails(chat._id);
          }
        });

        const currentActiveChat = activeChatRef.current;
        if (currentActiveChat) {
          const cleanActive = currentActiveChat.replace(/\D/g, "");
          const current = normalizedChats.find((c: Chat) => c._id === cleanActive);
          if (current) {
            setActiveChatData(current);
            activeChatDataRef.current = current;
          }
        }
      } else {
        setHasMoreChats(false);
      }
    } catch (err) {
      console.error("Failed to load chats:", err);
    } finally {
      setLoading(false);
      setLoadingMoreChats(false);
      isFetchingChats.current = false;
    }
  }, [selectedWabaId, fetchContactDetails]);

  const handleChatListScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    const { scrollTop, scrollHeight, clientHeight } = target;

    if (scrollHeight - scrollTop - clientHeight < 100 && !loadingMoreChats && hasMoreChats) {
      setLoadingMoreChats(true);
      setChatPage((prev) => {
        const next = prev + 1;
        // ✅ Pass searchQuery when scrolling for pagination
        loadChats(next, false, searchQuery);
        return next;
      });
    }
  };

  /* -------------------- LOAD MESSAGES -------------------- */

  const loadMessages = useCallback(async () => {
    const currentActiveChat = activeChatRef.current;
    if (!currentActiveChat || isFetchingMessages.current || !selectedWabaId) return;
    isFetchingMessages.current = true;
    try {
      const cleanPhone = currentActiveChat.replace(/\+/g, "");
      const params = new URLSearchParams({ phone: cleanPhone, whatsappPhoneNumberId: selectedWabaId, all: "1" });

      const res = await fetch(`/api/chat?${params.toString()}`, { cache: "no-store" });
      if (handleUnauthorized(res)) { isFetchingMessages.current = false; return; }
      const data = await res.json();

      // Another chat was opened while this one was loading.
      if (activeChatRef.current !== currentActiveChat) return;

      if (data.success) {
        const newMessages: Message[] = data.messages || [];

        if (newMessages.length > prevMessageCount.current) {
          const latest = newMessages[newMessages.length - 1];
          if (latest.direction === "in") {
            setIsTyping(true);
            setTimeout(() => setIsTyping(false), 1500);
          }
        }
        prevMessageCount.current = newMessages.length;
        setMessages(newMessages);

        for (const msg of newMessages) {
          const templateName = msg.templateName;
          if (templateName && !msg.templateBodyText && !fetchedTemplates.current.has(templateName)) {
            fetchedTemplates.current.add(templateName);

            const tplUrl = `/api/chat/template-data?name=${encodeURIComponent(templateName)}&language=${msg.templateLanguage || "en"}&whatsappPhoneNumberId=${selectedWabaId}`;

            fetch(tplUrl)
              .then((res) => (res.ok ? res.json() : null))
              .then((tplData) => {
                if (tplData?.success && tplData.template) {
                  setFetchedTemplateData((prev) => ({ ...prev, [templateName]: tplData.template }));
                } else {
                  setFetchedTemplateData((prev) => ({
                    ...prev,
                    [templateName]: { templateBodyText: msg.text || "Template content unavailable.", templateButtons: [] },
                  }));
                }
              })
              .catch(() => {
                setFetchedTemplateData((prev) => ({
                  ...prev,
                  [templateName]: { templateBodyText: "Failed to load template.", templateButtons: [] },
                }));
              });
          }
        }

        for (const msg of newMessages) {
          if (msg.contactName?.trim() && msg.contactName !== "Unknown") {
            const key = currentActiveChat.replace(/\D/g, "");
            const contactName = msg.contactName.trim();
            setContactDetails((prev) => ({ ...prev, [key]: { ...prev[key], name: contactName } }));
            break;
          }
        }
      }
    } catch (err) {
      console.error("Failed to load messages:", err);
    } finally {
      isFetchingMessages.current = false;
    }
  }, [selectedWabaId]);

  /* -------------------- TRANSFER CHAT -------------------- */

  const checkTransferStatus = useCallback(async () => {
    if (!activeChat) { setTransferStatus(null); return; }
    try {
      const cleanPhone = activeChat.replace(/\+/g, "");
      const res = await fetch(`/api/chat/transfer?phone=${cleanPhone}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.success) setTransferStatus(data);
        else setTransferStatus({ isTransferred: false });
      }
    } catch (err) {
      console.error("Failed to check transfer status:", err);
    }
  }, [activeChat]);

  useEffect(() => {
    if (activeChat) checkTransferStatus();
  }, [activeChat, checkTransferStatus]);

  const handleTransferChat = async () => {
    if (!activeChat || !selectedTransferUser) return;
    try {
      const res = await fetch("/api/chat/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: activeChat, targetUserId: selectedTransferUser }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Chat transferred successfully!");
        setShowTransferModal(false);
        setSelectedTransferUser(null);
        checkTransferStatus();
        fetchTransferredChats();
      } else { toast.error("Failed to transfer chat."); }
    } catch { toast.error("Error transferring chat"); }
  };

  const handleReclaimChat = async () => {
    if (!activeChat) return;
    try {
      const res = await fetch(`/api/chat/transfer?phone=${activeChat.replace(/\+/g, "")}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) { toast.success("Chat reclaimed!"); checkTransferStatus(); }
    } catch { toast.error("Error reclaiming chat"); }
  };

  /* -------------------- DELETE CHAT -------------------- */

  const handleDeleteChat = async (chatId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm("Delete this chat? This will remove the message history for everyone in your team.")) return;

    try {
      const params = new URLSearchParams();
      params.set("phone", chatId.replace(/\+/g, ""));
      if (selectedWabaId) params.set("whatsappPhoneNumberId", selectedWabaId);

      const res = await fetch(`/api/chat/delete?${params.toString()}`, { method: "DELETE" });
      const data = await res.json();

      if (data.success) {
        toast.success("Chat deleted");
        setChats((prev) => prev.filter((c) => c._id !== chatId));
        if (activeChat === chatId) {
          setActiveChat(null);
          setActiveChatData(null);
          activeChatDataRef.current = null;
          setMessages([]);
        }
      } else { toast.error("Failed to delete chat"); }
    } catch { toast.error("Error deleting chat"); }
  };

  /* -------------------- INPUT DISABLE LOGIC -------------------- */

  const isInputDisabled =
    transferStatus?.isTransferred &&
    transferStatus?.transferredToId !== currentUserInfo?.id &&
    !currentUserInfo?.isTenant;

  /* -------------------- WABA CHANGE -------------------- */

  const handleWabaChange = (newId: string) => {
    setSelectedWabaId(newId);
    setSearchQuery(""); // ✅ Clear search when changing numbers
    setActiveChat(null);
    setActiveChatData(null);
    activeChatDataRef.current = null;
    setMessages([]);
    setMediaErrors({});
    fetchedTemplates.current.clear();
    setFetchedTemplateData({});
    prevMessageCount.current = 0;
    setShowChatList(true);
    fetchedContacts.current.clear();
    setContactDetails({});
    setChatPage(1);
    setHasMoreChats(true);
    setChats([]);
  };

  /* -------------------- EFFECTS -------------------- */

  useEffect(() => {
    if (status === "authenticated") {
      fetchWhatsappNumbers();
      fetchTeamMembers();
    } else if (status === "unauthenticated") {
      window.location.href = "/";
    }
  }, [status, fetchWhatsappNumbers, fetchTeamMembers]);

  useEffect(() => {
    if (status === "authenticated" && !loadingNumbers && selectedWabaId) {
      setChatPage(1);
      setHasMoreChats(true);
      loadChats(1, false, "");
      fetchTransferredChats();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, loadingNumbers, selectedWabaId]);

  // ✅ ADDED: Debounce search effect (Sped up to 300ms)
  useEffect(() => {
    if (!selectedWabaId) return;
    
    const timer = setTimeout(() => {
      setChatPage(1);
      setHasMoreChats(true);
      loadChats(1, false, searchQuery);
    }, 300); // Changed from 500 to 300 for instant feel

    return () => clearTimeout(timer);
  }, [searchQuery, selectedWabaId, loadChats]);

  useEffect(() => {
    prevMessageCount.current = 0;
    setMessages([]);
    setShowProfile(false);
    setNoteMode(false);
    setShowEmoji(false);
    setReplyTo(null);
    setShowFind(false);
    setText("");
    isInitialLoad.current = true;
    if (activeChat) {
      loadMessages();
      fetchContactDetails(activeChat.replace(/\D/g, ""));
    }
  }, [activeChat, loadMessages, fetchContactDetails]);

  useEffect(() => {
    if (status !== "authenticated" || loadingNumbers || !selectedWabaId) return;
    let busy = false;
    let last = 0;
    const pollData = async () => {
      // One at a time, and only now and then while another tab is in front
      if (busy || (document.hidden && Date.now() - last < 30_000)) return;
      busy = true;
      last = Date.now();
      // ✅ Pass the current search query to the polling so it doesn't overwrite search results
      await Promise.allSettled([
        loadChats(1, true, searchQueryRef.current),
        fetchTransferredChats(),
        activeChatRef.current ? loadMessages() : null,
      ]);
      busy = false;
    };
    const onShow = () => {
      if (!document.hidden) pollData();
    };
    document.addEventListener("visibilitychange", onShow);
    const interval = setInterval(pollData, 3000);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [status, loadingNumbers, loadChats, loadMessages, selectedWabaId, fetchTransferredChats]);

  /* -------------------- SEND MESSAGE -------------------- */

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setSelectedFile(file);
  };

  const sendMessage = async () => {
    if (isInputDisabled) { toast.error("Chat is transferred. Reclaim to send messages."); return; }
    if ((!text && !selectedFile) || !activeChat || !selectedWabaId) return;
    setSending(true);
    try {
      const cleanPhone = activeChat.replace(/\+/g, "");
      const baseBody: Record<string, string> = { phone: cleanPhone, text: fillName(text || "", activeName), whatsappPhoneNumberId: selectedWabaId, ...(replyTo?.whatsappMessageId ? { replyTo: replyTo.whatsappMessageId } : {}) };

      let data;
      if (selectedFile) {
        const formData = new FormData();
        Object.entries(baseBody).forEach(([k, v]) => formData.append(k, v));
        formData.append("file", selectedFile);
        const res = await fetch("/api/whatsapp", { method: "POST", body: formData });
        if (handleUnauthorized(res)) return;
        data = await res.json();
      } else {
        const res = await fetch("/api/whatsapp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(baseBody),
        });
        if (handleUnauthorized(res)) return;
        data = await res.json();
      }

      if (data.success) {
        setText("");
        setReplyTo(null);
        setSelectedFile(null);
        loadMessages();
        fetchContactDetails(activeChat.replace(/\D/g, ""));
        setTimeout(() => loadChats(1, true, searchQueryRef.current), 500);
      } else { toast.error(data.message || "Failed to send"); }
    } catch { toast.error("Error sending message"); }
    finally { setSending(false); }
  };

  /* -------------------- CHAT SELECTION -------------------- */

  const handleChatSelect = (chat: Chat) => {
    setActiveChat(chat._id);
    setActiveChatData(chat);
    activeChatDataRef.current = chat;
    setShowChatList(false);
  };

  /** From the found or starred messages: opens the chat at this message */
  const openHit = (h: Hit) => {
    if (activeChat === h.phone) {
      setShowChatList(false);
      const m = messages.find((x) => x._id === h.id || (!!h.key && x.whatsappMessageId === h.key));
      if (m) requestAnimationFrame(() => showMessage(m._id));
      else toast.info("This message is not in the chat any more.");
      return;
    }
    jumpTo.current = h.key || h.id;
    handleChatSelect(chats.find((c) => c._id === h.phone) || { _id: h.phone, phone: h.phone, name: h.name, lastMessage: "", updatedAt: h.at });
  };
  const togglePin = async (chat: Chat) => {
    const pin = !chat.pinned;
    try {
      await setChatState(chat._id.replace(/\D/g, ""), selectedWabaId, pin ? "pin" : "unpin");
      setChats((list) => list.map((c) => (c._id === chat._id ? { ...c, pinned: pin } : c)).sort(inOrder));
      setActiveChatData((c) => (c && c._id === chat._id ? { ...c, pinned: pin } : c));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save this. Please try again.");
    }
  };

  const handleBackToChats = () => setShowChatList(true);

  /* -------------------- OPEN / DONE, BLOCK -------------------- */

  const chooseFilter = (f: ChatFilter) => {
    if (f === chatFilter) return;
    chatFilterRef.current = f;
    isFetchingChats.current = false; // the answer of the old filter is thrown away
    setChatFilter(f);
    setChats([]);
    setLoading(true);
    setChatPage(1);
    setHasMoreChats(true);
    loadChats(1, false, searchQuery);
    fetchTransferredChats();
  };
  const changeState = async (action: "done" | "open" | "block" | "unblock") => {
    if (!activeChat) return;
    const id = activeChat;
    setStateBusy(true);
    try {
      await setChatState(id.replace(/\D/g, ""), selectedWabaId, action);
      toast.success({ done: "Marked as Done", open: "The chat is open again", block: "Customer blocked", unblock: "Customer unblocked" }[action]);
      const change = action === "done" ? { done: true } : action === "open" ? { done: false } : { blocked: action === "block", ...(action === "block" ? { done: true } : {}) };
      setChats((list) => list.map((c) => (c._id === id ? { ...c, ...change } : c)).filter((c) => c._id !== id || chatFilterRef.current === "all" || chatFilterRef.current === (c.blocked ? "blocked" : c.done ? "done" : "open")));
      await reloadContext();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save this. Please try again.");
    }
    setStateBusy(false);
  };

  /* -------------------- PRIVATE NOTES, VOICE -------------------- */

  const saveNote = async () => {
    if (!activeChat || !text.trim() || sending) return;
    setSending(true);
    try {
      await call("/api/chat/notes", "POST", { phone: activeChat, text });
      setText("");
      setNoteMode(false);
      await reloadContext();
      scrollToBottom("smooth");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the note");
    } finally {
      setSending(false);
    }
  };

  const deleteNote = async (id: string) => {
    if (!window.confirm("Delete this private note?")) return;
    try {
      await call(`/api/chat/notes?id=${id}`, "DELETE");
      reloadContext();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete the note");
    }
  };

  /** Puts an emoji where the cursor is */
  const addEmoji = (emoji: string) => {
    const box = messageBox.current;
    const from = box?.selectionStart ?? text.length;
    const to = box?.selectionEnd ?? text.length;
    setText(text.slice(0, from) + emoji + text.slice(to));
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(from + emoji.length, from + emoji.length);
    });
  };

  /** Nothing typed or attached: the round button records a voice note */
  const canRecord = !noteMode && !text && !selectedFile;

  const sendVoice = async (file: File) => {
    if (!activeChat || !selectedWabaId) return false;
    try {
      const form = new FormData();
      form.append("phone", activeChat.replace(/\+/g, ""));
      form.append("whatsappPhoneNumberId", selectedWabaId);
      form.append("voice", "1");
      if (replyTo?.whatsappMessageId) form.append("replyTo", replyTo.whatsappMessageId);
      form.append("file", file);
      const res = await fetch("/api/whatsapp", { method: "POST", body: form });
      if (handleUnauthorized(res)) return false;
      const data = await res.json();
      if (!data.success) throw new Error(data.message || "Failed to send");
      setReplyTo(null);
      loadMessages();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The voice note could not be sent");
      return false;
    }
  };

  const submitComposer = () => (noteMode ? saveNote() : sendMessage());

  /* -------------------- FORMATTING HELPERS -------------------- */

  const formatTime = (d: string | undefined) => {
    if (!d) return "";
    const date = new Date(d);
    return isNaN(date.getTime()) ? "" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  const formatDate = (d: string | undefined) => {
    if (!d) return "UNKNOWN";
    const date = new Date(d);
    if (isNaN(date.getTime())) return "UNKNOWN";
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return "TODAY";
    if (date.toDateString() === yesterday.toDateString()) return "YESTERDAY";
    return date.toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" }).toUpperCase();
  };

  const byId = useMemo(() => new Map(messages.filter((m) => m.whatsappMessageId).map((m) => [m.whatsappMessageId!, m])), [messages]);

  const groupedMessages = () => {
    const groups: { date: string; messages: Message[] }[] = [];
    const notes: Message[] = (chatContext?.notes || []).map((n) => ({ _id: `note-${n._id}`, phone: "", text: n.text, direction: "out", createdAt: n.createdAt, note: n }));
    const all = notes.length
      ? [...messages, ...notes].sort((a, b) => new Date(getMessageDate(a)).getTime() - new Date(getMessageDate(b)).getTime())
      : messages;
    all.forEach((msg) => {
      const dateStr = formatDate(getMessageDate(msg));
      const existing = groups.find((g) => g.date === dateStr);
      if (existing) existing.messages.push(msg);
      else groups.push({ date: dateStr, messages: [msg] });
    });
    return groups;
  };

  const getMediaSrc = (url: string | null | undefined) => {
    if (!url) return null;
    if (url.startsWith("http://") || url.startsWith("https://")) return url;
    return `/api/chat-media?id=${url}`;
  };

  /* -------------------- RENDER HELPERS -------------------- */

  const renderStatusIcon = (msg: Message) => {
    if (msg.direction !== "out") return null;
    if (msg.status === "failed" || (msg.status as string) === "undelivered" || (msg.status as string) === "invalid")
      return (
        <span title={msg.error || "WhatsApp could not deliver this message"} className="flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-red-600">
          <AlertCircle className="h-3.5 w-3.5" /> Not delivered
        </span>
      );
    if (msg.status === "read") return <CheckCheck className="w-[18px] h-[18px] text-blue-500 shrink-0" />;
    if (msg.status === "delivered") return <CheckCheck className="w-[18px] h-[18px] text-gray-400 shrink-0" />;
    return <Check className="w-[18px] h-[18px] text-gray-400 shrink-0" />;
  };

  const renderPlaceholder = (type: string | undefined) => {
    const t = (type || "image").toLowerCase();
    return (
      <div className="w-40 h-40 bg-gray-200 rounded-xl flex flex-col items-center justify-center text-gray-500 uppercase font-bold tracking-wide">
        {t === "image" && <ImageIcon size={32} className="mb-2" />}
        {t === "video" && <Video size={32} className="mb-2" />}
        {(t === "document" || t === "pdf") && <FileText size={32} className="mb-2" />}
        <span>{t === "document" ? "PDF" : t}</span>
      </div>
    );
  };

  const renderButtonRow = (msg: Message) => {
    const buttons = parseTemplateButtons(msg.templateButtons);
    if (buttons.length === 0) return null;
    return (
      <div className="mt-2 border-t border-gray-200/80 pt-1">
        {buttons.map((btn, idx) => (
          <button
            key={idx}
            onClick={(e) => {
              e.stopPropagation();
              if (btn.type === "url" && btn.url) window.open(btn.url, "_blank");
              if (btn.type === "phone_number" && btn.phone_number) window.open(`tel:${btn.phone_number}`);
            }}
            className="w-full py-2 text-indigo-600 hover:bg-indigo-50 rounded-lg text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors border-t border-gray-100 first:border-t-0"
          >
            {btn.type === "url" && <ExternalLink size={14} />}
            {btn.type === "phone_number" && <Phone size={14} />}
            {btn.type === "quick_reply" && <MessageSquare size={14} />}
            {btn.text}
          </button>
        ))}
      </div>
    );
  };

  const renderMediaContent = (msg: Message) => {
    const type = msg.messageType || "text";
    const src = getMediaSrc(msg.mediaUrl);
    const hasError = mediaErrors[msg._id];

    if (hasError) {
      return (
        <div className="mb-1">
          {renderPlaceholder(type)}
          {msg.text && <p className="text-[14px] leading-relaxed text-gray-800 whitespace-pre-wrap break-words mt-1.5">{renderWhatsApp(msg.text)}</p>}
          {renderButtonRow(msg)}
        </div>
      );
    }

    if (type === "image" && src)
      return (
        <div className="mb-1 max-w-[220px] sm:max-w-[300px]">
          <img src={src} alt="Image" className="rounded-xl max-w-full object-cover shadow-sm" onError={() => setMediaErrors((prev) => ({ ...prev, [msg._id]: true }))} />
          {msg.text && <p className="text-[14px] leading-relaxed text-gray-800 whitespace-pre-wrap break-words mt-1.5">{renderWhatsApp(msg.text)}</p>}
          {renderButtonRow(msg)}
        </div>
      );
    if (type === "video" && src)
      return (
        <div className="mb-1 max-w-[220px] sm:max-w-[300px]">
          <video src={src} controls className="rounded-xl max-w-full object-cover shadow-sm" onError={() => setMediaErrors((prev) => ({ ...prev, [msg._id]: true }))} />
          {msg.text && <p className="text-[14px] leading-relaxed text-gray-800 whitespace-pre-wrap break-words mt-1.5">{renderWhatsApp(msg.text)}</p>}
          {renderButtonRow(msg)}
        </div>
      );
    if (type === "audio" && src)
      return (
        <div className="mb-1 w-56 sm:w-72">
          <audio controls src={src} className="w-full outline-none" onError={() => setMediaErrors((prev) => ({ ...prev, [msg._id]: true }))} />
          {msg.text && <p className="mt-1.5 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-gray-800">{msg.text}</p>}
          {renderButtonRow(msg)}
        </div>
      );
    if (type === "document" && src)
      return (
        <div className="mb-1">
          <a href={src} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 bg-white/80 rounded-xl p-3 hover:bg-white transition-colors shadow-sm">
            <FileText className="w-8 h-8 text-red-500 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-900 truncate">{msg.text || "Document.pdf"}</p>
              <p className="text-[11px] text-indigo-600 font-medium">Click to download</p>
            </div>
          </a>
          {renderButtonRow(msg)}
        </div>
      );
    return (
      <>
        <p className="text-[14px] leading-relaxed text-gray-800 whitespace-pre-wrap break-words">{renderWhatsApp(msg.text || "")}</p>
        {renderButtonRow(msg)}
      </>
    );
  };

  const renderTemplateContent = (msg: Message) => {
    const src = getMediaSrc(msg.mediaUrl);
    const tplData = msg.templateName ? fetchedTemplateData[msg.templateName] || {} : {};
    const headerType = msg.templateHeaderType || tplData.templateHeaderType || (msg.messageType === "image" || msg.messageType === "video" || msg.messageType === "document" ? msg.messageType : undefined);
    const hasError = mediaErrors[msg._id];

    const bodyText = fillTemplate(msg.templateBodyText || tplData.templateBodyText || "Loading template...", msg.templateVariables, activeName);
    const headerText = fillTemplate(msg.templateHeaderText || tplData.templateHeaderText || "", undefined, activeName);
    const footer = msg.templateFooter || tplData.templateFooter;

    const msgButtons = parseTemplateButtons(msg.templateButtons);
    const buttons = msgButtons.length > 0 ? msgButtons : parseTemplateButtons(tplData.templateButtons);

    return (
      <>
        <div className="flex items-center gap-1.5 mb-1.5">
          <Tag size={10} className="text-emerald-600 shrink-0" />
          <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-700 whitespace-nowrap">{msg.templateName}</span>
        </div>

        {!hasError && (headerType === "image" || msg.messageType === "image") && src && (
          <div className="mb-2 -mx-2.5 -mt-0.5 overflow-hidden rounded-t-xl">
            <img src={src!} alt="" className="w-full max-h-56 sm:max-h-72 object-cover" onError={() => setMediaErrors((prev) => ({ ...prev, [msg._id]: true }))} />
          </div>
        )}
        {!hasError && (headerType === "video" || msg.messageType === "video") && src && (
          <div className="mb-2">
            <video src={src!} controls className="rounded-xl max-w-full max-h-56 sm:max-h-72 object-cover" onError={() => setMediaErrors((prev) => ({ ...prev, [msg._id]: true }))} />
          </div>
        )}
        {!hasError && (headerType === "document" || msg.messageType === "document") && src && (
          <a href={src!} target="_blank" rel="noopener noreferrer" className="mb-2 flex items-center gap-3 bg-white/80 rounded-xl p-3 hover:bg-white transition-colors shadow-sm">
            <FileText className="w-8 h-8 text-red-500 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-900 truncate">{headerText || "Document"}</p>
              <p className="text-[11px] text-indigo-600 font-medium">Tap to download</p>
            </div>
          </a>
        )}

        {hasError && (headerType === "image" || headerType === "video" || headerType === "document") && (
          <div className="mb-2">{renderPlaceholder(headerType || msg.messageType)}</div>
        )}

        {headerType === "text" && headerText && (
          <p className="text-[14px] font-bold text-gray-900 whitespace-pre-wrap break-words mb-1">{headerText}</p>
        )}

        <p className="text-[14px] leading-relaxed text-gray-800 whitespace-pre-wrap break-words">{renderWhatsApp(bodyText)}</p>

        {footer && <p className="text-[11px] text-gray-500 mt-1.5 leading-snug">{footer}</p>}

        {buttons.length > 0 && (
          <div className="mt-2 border-t border-gray-200/80 pt-1">
            {buttons.map((btn, idx) => (
              <button
                key={idx}
                onClick={(e) => {
                  e.stopPropagation();
                  if (btn.type === "url" && btn.url) window.open(btn.url, "_blank");
                  if (btn.type === "phone_number" && btn.phone_number) window.open(`tel:${btn.phone_number}`);
                }}
                className="w-full py-2 text-indigo-600 hover:bg-indigo-50 rounded-lg text-[13px] font-semibold flex items-center justify-center gap-2 transition-colors border-t border-gray-100 first:border-t-0"
              >
                {btn.type === "url" && <ExternalLink size={14} />}
                {btn.type === "phone_number" && <Phone size={14} />}
                {btn.text}
              </button>
            ))}
          </div>
        )}
      </>
    );
  };

  const renderMessageContent = (msg: Message) => {
    if (msg.templateName) return renderTemplateContent(msg);
    return renderMediaContent(msg);
  };

  /* -------------------- LOADING STATE -------------------- */

  if (status === "loading") {
    return (
      <PageLoader />
    );
  }

  if (status === "unauthenticated") {
    return (
      <div className="flex min-h-screen bg-slate-50 items-center justify-center">
        <p className="text-gray-500">Redirecting to sign in...</p>
      </div>
    );
  }

  /* ========================================================= *
     UI RENDER
   * ========================================================= */

  return (
    <>
      <Sidebar />

      <div className="flex flex-col md:flex-row h-[calc(100dvh-4rem)] bg-[#f0f2f5] text-gray-900 font-sans overflow-hidden">
        <div className="flex-1 md:ml-64 flex overflow-hidden">

          {/* ═══════ LEFT PANEL: CHAT LIST ═══════ */}
          <div className={`w-full md:w-[380px] bg-white md:border-r border-gray-200 flex flex-col flex-shrink-0 ${showChatList ? "flex" : "hidden md:flex"}`}>
            <div className="hidden md:flex h-[60px] bg-[#f0f2f5] items-center justify-between px-4 text-gray-600 z-10 flex-shrink-0 border-b border-gray-200">
              <span className="font-bold text-gray-800 text-lg tracking-tight">Chats</span>
              <div className="flex gap-1">
                <button className="p-2 hover:bg-gray-200 rounded-full transition-colors"><MessageSquare className="w-5 h-5" /></button>
                <button className="p-2 hover:bg-gray-200 rounded-full transition-colors"><MoreVertical className="w-5 h-5" /></button>
              </div>
            </div>

            <div className="px-3 py-2 bg-white border-b border-gray-100 flex-shrink-0">
              {loadingNumbers ? (
                <div className="flex items-center gap-2 text-xs text-gray-400 py-1">
                  <Loader2 className="w-3 h-3 animate-spin" /> Loading numbers...
                </div>
              ) : whatsappNumbers.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-amber-600 bg-amber-50 px-3 py-2 rounded-lg border border-amber-100">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>No WhatsApp numbers added yet.</span>
                </div>
              ) : (
                <div className="relative">
                  <div className="flex items-center gap-2 mb-1">
                    <Radio size={11} className="text-emerald-600 shrink-0" />
                    <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">WhatsApp Number</span>
                  </div>
                  <div className="relative">
                    <select
                      value={selectedWabaId}
                      onChange={(e) => handleWabaChange(e.target.value)}
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-400 transition appearance-none cursor-pointer pr-8 text-gray-800"
                    >
                      {whatsappNumbers.filter((n) => n.whatsappPhoneNumberId && n.whatsappPhoneNumberId.trim() !== "").map((n) => (
                        <option key={n._id} value={n.whatsappPhoneNumberId}>{n.name}</option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                  </div>
                  {selectedWabaId && (
                    <p className="text-[10px] text-gray-400 mt-1 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full inline-block" />
                      Viewing: <span className="font-semibold text-gray-600">{whatsappNumbers.find((n) => n.whatsappPhoneNumberId === selectedWabaId)?.name || "Selected"}</span>
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="px-3 py-2 bg-[#f0f2f5] flex-shrink-0">
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search name, number or message"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-white rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 shadow-sm transition-all border border-gray-100"
                />
              </div>
            </div>

            <div className="flex flex-shrink-0 gap-1.5 overflow-x-auto border-b border-gray-100 bg-white px-3 py-2 [scrollbar-width:none]" role="group" aria-label="Which chats">
              {FILTERS.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={!showStars && chatFilter === id} onClick={() => { setShowStars(false); chooseFilter(id); }} className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${!showStars && chatFilter === id ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}>{label}</button>
              ))}
              <button type="button" aria-pressed={showStars} onClick={() => setShowStars(true)} className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${showStars ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}><Star size={12} /> Starred</button>
            </div>

            <div ref={chatListRef} onScroll={handleChatListScroll} className="flex-1 overflow-y-auto scrollbar-hide bg-white">
              {loading || loadingNumbers || !selectedWabaId ? (
                <div className="p-6 text-center">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto text-emerald-600" />
                </div>
              ) : whatsappNumbers.length === 0 ? (
                <div className="p-6 text-center">
                  <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-3">
                    <Radio className="w-7 h-7 text-gray-300" />
                  </div>
                  <p className="text-sm font-semibold text-gray-500">No WhatsApp Numbers</p>
                  <p className="text-xs text-gray-400 mt-1 px-4">Add a WhatsApp Business Account to start.</p>
                </div>
              ) : showStars ? (
                <MessageHits key={`stars:${selectedWabaId}`} number={selectedWabaId} q="" starred onOpen={openHit} />
              ) : (
                <>
                  {/* ✅ REMOVED Client Side filter. Rendering directly from server response array */}
                  {chats.map((chat) => (
                    <div
                      key={chat._id}
                      onClick={() => handleChatSelect(chat)}
                      className={`group flex items-center gap-3 px-3 sm:px-4 py-3 cursor-pointer transition-all duration-150 border-b border-gray-50 ${
                        activeChat === chat._id ? "bg-emerald-50 border-l-4 border-l-emerald-500" : "hover:bg-gray-50 border-l-4 border-l-transparent"
                      }`}
                    >
                      {renderAvatar(chat._id, "w-11 h-11 sm:w-12 sm:h-12", "text-sm")}
                      <div className="flex-1 min-w-0 overflow-hidden">
                        <div className="flex justify-between items-center">
                          <h3 className="font-semibold text-[14px] sm:text-[15px] text-gray-900 truncate">{getDisplayName(chat)}</h3>
                          <div className="flex items-center gap-2 ml-2 flex-shrink-0">
                            <button type="button" onClick={(e) => { e.stopPropagation(); togglePin(chat); }} aria-label={chat.pinned ? "Unpin this chat" : "Pin this chat"} title={chat.pinned ? "Unpin" : "Pin to the top"} className={`rounded-full p-0.5 hover:text-emerald-700 focus-visible:opacity-100 ${chat.pinned ? "text-emerald-700" : "text-gray-400 opacity-0 group-hover:opacity-100"}`}><Pin size={14} className={chat.pinned ? "fill-emerald-600" : ""} /></button>
                            {(chat.blocked || chat.done) && <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${chat.blocked ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-600"}`}>{chat.blocked ? "Blocked" : "Done"}</span>}
                            <span className={`text-[11px] font-medium ${chat.lastDirection === "out" ? "text-gray-400" : "text-emerald-600"}`}>
                              {formatTime(chat.updatedAt)}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {chat.lastDirection === "out" && <CheckCheck className="w-4 h-4 text-blue-500 shrink-0" />}
                          <p className="text-sm text-gray-500 truncate leading-tight">
                            {chat.lastMessageType === "template" ? "[Template]" : renderWhatsApp(chat.lastMessage || "")}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}

                  {loadingMoreChats && (
                    <div className="py-4 flex justify-center">
                      <Loader2 className="w-5 h-5 animate-spin text-emerald-500" />
                    </div>
                  )}
                  {!hasMoreChats && chats.length > 0 && (
                    <div className="py-4 text-center text-xs text-gray-400">No more chats to load.</div>
                  )}
                  {!loadingMoreChats && chats.length === 0 && !searchQuery && chatFilter !== "all" && (
                    <div className="py-10 text-center text-sm text-gray-500">{chatFilter === "open" ? "No open chats. Well done!" : chatFilter === "done" ? "No chat is marked as Done." : "You have not blocked anyone."}</div>
                  )}
                  {!loadingMoreChats && chats.length === 0 && searchQuery && (
                     <div className="py-4 text-center text-xs text-gray-400">No name or number with "{searchQuery}"</div>
                  )}
                  <MessageHits number={selectedWabaId} q={searchQuery} onOpen={openHit} />
                </>
              )}
            </div>
          </div>

          {/* ═══════ RIGHT PANEL: CHAT WINDOW ═══════ */}
          <div className={`flex-1 flex flex-col relative bg-[#efeae2] overflow-hidden ${!showChatList ? "flex" : "hidden md:flex"}`}>
            <div
              className="absolute inset-0 opacity-5 pointer-events-none z-0"
              style={{
                backgroundImage: "url('https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png')",
                backgroundRepeat: "repeat",
              }}
            />

            <div className="h-14 md:h-[60px] bg-[#f0f2f5] border-b border-gray-200 flex items-center px-2 md:px-4 z-20 shadow-sm flex-shrink-0">
              {activeChatData ? (
                <>
                  <button onClick={handleBackToChats} className="md:hidden p-2 hover:bg-gray-200 rounded-full transition-colors mr-1 flex-shrink-0">
                    <ArrowLeft className="w-5 h-5 text-gray-600" />
                  </button>
                  <div onClick={() => setShowProfile(true)} className="flex items-center gap-2 md:gap-3 cursor-pointer hover:bg-gray-200 rounded-lg px-1 md:px-2 py-1 -ml-1 md:-ml-2 transition-colors flex-1 min-w-0">
                    {renderAvatar(activeChatData._id, "w-9 h-9 md:w-10 md:h-10", "text-xs")}
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-[14px] md:text-[15px] text-gray-900 truncate">{getDisplayName(activeChatData)}</p>
                      <div className="h-4 flex items-center gap-1">
                        {isTyping ? (
                          <div className="flex items-center gap-1 text-emerald-600">
                            <span className="text-xs font-medium">typing</span>
                            <div className="flex gap-0.5">
                              <span className="w-1 h-1 bg-emerald-600 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                              <span className="w-1 h-1 bg-emerald-600 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                              <span className="w-1 h-1 bg-emerald-600 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                            </div>
                          </div>
                        ) : (<p className="truncate text-[12px] text-gray-500">{windowText(chatContext)}</p>)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 md:gap-1 text-gray-500 flex-shrink-0">
                    <AiSwitch context={chatContext} phone={activeChatData._id} number={selectedWabaId} onChange={reloadContext} />
                    <button onClick={() => setShowTransferModal(true)} className="p-2 md:p-2.5 hover:bg-gray-200 rounded-full transition-colors" title="Transfer Chat">
                      <Forward className="w-5 h-5" />
                    </button>
                    {chatContext && !chatContext.blocked && <DoneButton done={!!chatContext.done} busy={stateBusy} onClick={() => changeState(chatContext.done ? "open" : "done")} />}
                    <ChatMenu key={activeChatData._id} phone={activeChatData._id.replace(/\D/g, "")} number={selectedWabaId} name={getDisplayName(activeChatData)} blocked={!!chatContext?.blocked} pinned={!!activeChatData.pinned} onPin={() => togglePin(activeChatData)} onFind={() => setShowFind(true)} onInfo={() => setShowProfile(true)} onBlock={() => changeState(chatContext?.blocked ? "unblock" : "block")} />
                  </div>
                </>
              ) : (<div className="text-gray-400 mx-auto font-medium text-sm md:text-base">Select a chat to start messaging</div>)}
            </div>

            {transferStatus?.isTransferred && (
              <div className="bg-blue-50 border-b border-blue-200 px-4 py-2 flex items-center justify-between z-20">
                <div className="flex items-center gap-2 text-blue-700 text-sm font-medium">
                  <UserCheck className="w-4 h-4" />
                  <span>This chat is transferred to {transferStatus.transferredToName}</span>
                </div>
                {transferStatus.transferredToId !== currentUserInfo?.id && !currentUserInfo?.isTenant && (
                  <button onClick={handleReclaimChat} className="text-xs font-bold text-white bg-blue-600 px-3 py-1 rounded-full hover:bg-blue-700">Reclaim Chat</button>
                )}
              </div>
            )}

            {activeChat && showFind && <ChatFind messages={messages} onShow={showMessage} onClose={() => setShowFind(false)} />}
            {activeChat && <ChatBanners context={chatContext} onTemplate={() => setShowTemplateModal(true)} />}

            <div className="flex-1 relative z-10 overflow-hidden">
              <div ref={chatContainerRef} onScroll={checkScrollPosition} className="h-full overflow-y-auto overflow-x-hidden px-3 sm:px-[6%] py-4">
                {!activeChat ? (
                  <div className="h-full flex flex-col items-center justify-center text-gray-500 px-4">
                    <div className="w-48 h-48 sm:w-[300px] sm:h-[300px] bg-emerald-100 rounded-full flex items-center justify-center mb-6 opacity-10 shadow-inner">
                      <MessageSquare className="w-20 h-20 sm:w-32 sm:h-32 text-emerald-800" />
                    </div>
                    <h2 className="text-2xl sm:text-4xl font-light mb-2 text-transparent bg-clip-text bg-gradient-to-r from-emerald-600 to-teal-500 text-center">{brand.name} Web</h2>
                    <p className="text-sm text-gray-400 flex items-center gap-1.5 mt-1"><Lock size={12} /> End-to-end encrypted</p>
                  </div>
                ) : messages.length === 0 && !chatContext?.notes.length ? (
                  <div className="h-full flex items-center justify-center text-gray-400 text-sm flex-col gap-2 mt-10"><Lock size={16} /> No messages yet. Send one!</div>
                ) : (
                  <div className="space-y-1 max-w-full overflow-hidden">
                    {groupedMessages().map((group, gIndex) => (
                      <div key={gIndex}>
                        <div className="flex justify-center my-5">
                          <div className="bg-white/90 text-gray-500 px-3 sm:px-4 py-1.5 rounded-xl text-[11px] font-bold shadow-sm flex items-center gap-1.5 backdrop-blur-sm uppercase tracking-wide"><Lock size={9} /> {group.date}</div>
                        </div>
                        {group.messages.map((msg, mIndex) => {
                          if (msg.note) return <NoteBubble key={msg._id} note={msg.note} onDelete={deleteNote} />;
                          const nextMsg = group.messages[mIndex + 1];
                          const showTail = !nextMsg || nextMsg.direction !== msg.direction;
                          const senderName = getSenderName(msg);
                          const prevMsg = group.messages[mIndex - 1];
                          const showSenderName = msg.direction === "out" && senderName && (!prevMsg || prevMsg.direction !== "out" || getSenderName(prevMsg) !== senderName);

                          return (
                            <div key={msg._id || mIndex} id={`msg-${msg._id}`} className={`flex w-full rounded-xl transition-colors duration-500 ${flash === msg._id ? "bg-emerald-300/50" : ""} relative group ${msg.direction === "out" ? "justify-end" : "justify-start"}`}>
                              <div className={`relative max-w-[85%] sm:max-w-[65%] px-2.5 py-1.5 shadow-sm mt-0.5 min-w-0 transition-shadow hover:shadow-md ${
                                msg.direction === "out" ? `bg-[#D9FDD3] ${showTail ? "rounded-t-2xl rounded-l-2xl rounded-br-sm" : "rounded-2xl"}` : `bg-white ${showTail ? "rounded-t-2xl rounded-r-2xl rounded-bl-sm" : "rounded-2xl"}`
                              }`}>
                                {showTail && (
                                  <span className={`absolute bottom-0 w-4 h-4 ${msg.direction === "out" ? "right-0 translate-x-1 bg-[#D9FDD3]" : "left-0 -translate-x-1 bg-white"}`}
                                    style={{ clipPath: msg.direction === "out" ? "polygon(100% 0, 0 100%, 100% 100%)" : "polygon(0 0, 100% 100%, 0 100%)" }}
                                  />
                                )}
                                <div className="min-w-0 overflow-hidden">
                                  {showSenderName && (
                                    <div className="flex items-center gap-1.5 mb-1 pb-1 border-b border-emerald-200/60">
                                      <div className={`w-5 h-5 rounded-full bg-gradient-to-br ${getAvatarGradient(senderName!)} flex items-center justify-center font-bold text-white text-[9px] shadow-sm shrink-0`}>{senderName!.charAt(0).toUpperCase()}</div>
                                      <span className="text-[11px] font-bold text-emerald-700 truncate">{senderName}</span>
                                    </div>
                                  )}
                                  <Quote msg={msg} found={byId.get(msg.replyToId || "")} who={activeName} onOpen={showMessage} />
                                  {renderMessageContent(msg)}
                                  <Marks msg={msg} />
                                  <div className="flex items-center justify-end gap-1 ml-3 float-right mt-1 translate-y-1">
                                    <span className="text-[10px] text-gray-500 font-light whitespace-nowrap">{formatTime(getMessageDate(msg))}</span>
                                    {renderStatusIcon(msg)}
                                  </div>
                                  <div className="clear-both" />
                                </div>
                              </div>
                              {!isInputDisabled && (
                                <MessageMenu
                                  msg={msg} phone={(activeChat || "").replace(/\D/g, "")} number={selectedWabaId} open24={!!chatContext?.windowEndsAt && !chatContext.blocked}
                                  onReply={() => { setReplyTo(msg); setNoteMode(false); messageBox.current?.focus(); }}
                                  onChange={(change) => setMessages((list) => list.map((m) => (m._id === msg._id ? { ...m, ...change } : m)))}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {showScrollBtn && activeChat && (
                <button onClick={() => scrollToBottom("smooth")} className="absolute bottom-6 right-4 sm:right-6 w-10 h-10 sm:w-12 sm:h-12 bg-white rounded-full shadow-xl flex items-center justify-center text-gray-500 hover:text-emerald-600 hover:bg-gray-50 transition-all z-20 border border-gray-100 hover:scale-105">
                  <ArrowDown className="w-5 h-5" />
                </button>
              )}
            </div>

            {activeChat && (
              <div className={`bg-[#f0f2f5] px-2 sm:px-4 pt-2 pb-2.5 z-20 border-t border-gray-200 flex-shrink-0 ${isInputDisabled || chatContext?.blocked ? "opacity-50 pointer-events-none" : ""}`}>
                {selectedFile && (
                  <div className="flex items-center gap-2 bg-emerald-50 text-emerald-700 px-3 py-1.5 rounded-full text-xs font-medium border border-emerald-200 w-fit mb-2 shadow-sm">
                    <ImageIcon size={14} className="shrink-0" />
                    <span className="truncate max-w-[120px] sm:max-w-[200px]">{selectedFile.name}</span>
                    <button onClick={() => setSelectedFile(null)} className="ml-1 hover:bg-emerald-200 rounded-full p-0.5 transition-colors"><X size={12} /></button>
                  </div>
                )}
                {replyTo && !noteMode && <ReplyBar msg={replyTo} who={activeName} onClose={() => setReplyTo(null)} />}
                <WaitingList context={chatContext} onChange={reloadContext} />
                <ComposerTools
                  key={`${selectedWabaId}:${activeChat}`}
                  context={chatContext}
                  phone={activeChat}
                  number={selectedWabaId}
                  contactName={activeName}
                  text={text}
                  setText={setText}
                  noteMode={noteMode}
                  setNoteMode={setNoteMode}
                  onTemplate={() => setShowTemplateModal(true)}
                  onLater={() => setExtra("later")}
                  onPayment={() => setExtra("payment")}
                />
                {!noteMode && !text.startsWith("/") && needsPreview(text) && (
                  <div className="mb-2 rounded-xl rounded-br-sm bg-[#d9fdd3] px-3 py-2 shadow-sm">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Preview, as the customer will see it</p>
                    <p className="mt-0.5 max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-[14px] leading-relaxed text-gray-800">{renderWhatsApp(fillName(text, activeName))}</p>
                  </div>
                )}
                {showEmoji && voiceFor !== activeChat && !isInputDisabled && <EmojiPicker onPick={addEmoji} onClose={() => setShowEmoji(false)} />}
                {voiceFor === activeChat ? (
                  <VoiceRecorder key={activeChat} onSend={sendVoice} onClose={() => setVoiceFor(null)} />
                ) : (
                <div className="flex items-center gap-1.5 sm:gap-2.5">
                  <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/*,video/*,audio/*,.pdf" disabled={isInputDisabled} />
                  <button type="button" onClick={() => setShowEmoji((v) => !v)} aria-expanded={showEmoji} aria-label="Emojis" title="Emojis" disabled={isInputDisabled} className={`p-2 transition-colors hover:text-emerald-600 ${showEmoji ? "text-emerald-600" : "text-gray-500"}`}><Smile className="w-5 h-5 sm:w-6 sm:h-6" /></button>
                  <button onClick={() => fileInputRef.current?.click()} className="p-2 text-gray-500 hover:text-emerald-600 transition-colors"><Paperclip className="w-5 h-5 sm:w-6 sm:h-6 rotate-45" /></button>
                  <button onClick={() => setShowProductModal(true)} title="Send products" className="p-2 text-gray-500 hover:text-emerald-600 transition-colors"><ShoppingBag className="w-5 h-5 sm:w-6 sm:h-6" /></button>
                  <div className={`flex-1 flex items-center rounded-2xl px-3 sm:px-5 shadow-sm border transition-all min-w-0 focus-within:ring-2 ${noteMode ? "bg-yellow-50 border-yellow-300 focus-within:ring-yellow-400/30" : "bg-white border-gray-100 focus-within:ring-emerald-500/40"}`}>
                    <textarea
                      ref={messageBox}
                      rows={Math.min(5, Math.max(1, text.split("\n").length, Math.ceil(text.length / 70)))}
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                        e.preventDefault();
                        if (!sending) submitComposer();
                      }}
                      aria-label={noteMode ? "Private note" : "Message"}
                      style={{ outline: "none", boxShadow: "none" }} // the round box around it shows the focus instead
                      placeholder={isInputDisabled ? "Chat transferred. Reclaim to send messages." : noteMode ? "Private note, only your team sees this" : "Type a message"}
                      className="flex-1 resize-none py-2.5 bg-transparent border-none focus:outline-none text-[14px] sm:text-[15px] text-gray-800 placeholder:text-gray-400 min-w-0"
                      disabled={isInputDisabled}
                    />
                  </div>
                  <button
                    onClick={() => (canRecord ? setVoiceFor(activeChat) : submitComposer())}
                    aria-label={noteMode ? "Save note" : canRecord ? "Record a voice note" : "Send message"}
                    title={canRecord ? "Record a voice note" : undefined}
                    disabled={sending || (noteMode && !text.trim()) || isInputDisabled}
                    className={`p-2 sm:p-2.5 rounded-full transition-all duration-300 flex-shrink-0 ${text || selectedFile ? "bg-emerald-500 hover:bg-emerald-600 text-white shadow-lg scale-105" : "bg-transparent hover:bg-gray-200 text-gray-500"}`}
                  >
                    {sending ? <Loader2 className="w-5 h-5 sm:w-6 sm:h-6 animate-spin" /> : text || selectedFile ? <Send className="w-5 h-5 sm:w-6 sm:h-6" /> : <Mic className="w-5 h-5 sm:w-6 sm:h-6" />}
                  </button>
                </div>
                )}
              </div>
            )}

            {/* Profile Panel */}
            <div className={`absolute right-0 top-0 h-full w-full sm:w-[380px] bg-[#f0f2f5] shadow-2xl z-30 transition-transform duration-300 ease-in-out flex flex-col ${showProfile ? "translate-x-0" : "translate-x-full"}`}>
              <div className="h-14 md:h-[60px] bg-[#00a884] flex items-center px-4 text-white shadow-sm gap-4 md:gap-6 flex-shrink-0">
                <button onClick={() => setShowProfile(false)} className="hover:bg-white/10 rounded-full p-1.5 transition-colors"><ArrowLeft className="w-5 h-5" /></button>
                <p className="font-medium text-lg">Contact info</p>
              </div>
              <div className="flex-1 overflow-y-auto">
                <div className="bg-white p-6 sm:p-8 flex flex-col items-center shadow-sm">
                  {activeChatData && renderAvatar(activeChatData._id, "w-24 h-24 sm:w-32 sm:h-32", "text-3xl sm:text-5xl")}
                  <h2 className="text-lg sm:text-xl font-semibold text-gray-900 mt-4">{getDisplayName(activeChatData)}</h2>
                  <p className="text-sm text-gray-600 mt-1 font-medium">+{activeChatData?._id}</p>
                </div>
                <div className="bg-white mt-3 p-4 sm:p-5 shadow-sm">
                  <p className="text-sm text-emerald-700 font-medium mb-1">About</p>
                  <p className="text-sm text-gray-600">Hey there! I am using WhatsApp.</p>
                </div>
                <div className="bg-white mt-3 p-4 sm:p-5 shadow-sm flex items-center gap-4">
                  <Lock size={18} className="text-gray-400 shrink-0" />
                  <div>
                    <p className="text-sm text-gray-800 font-medium">Encryption</p>
                    <p className="text-xs text-gray-500">Messages are end-to-end encrypted.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ═══════ TRANSFER CHAT MODAL ═══════ */}
        {showTransferModal && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2"><Users className="w-5 h-5 text-emerald-600" /> Transfer Chat</h3>
                <button onClick={() => setShowTransferModal(false)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
              </div>
              <p className="text-sm text-gray-500 mb-4">Select a team member to transfer this chat to. They will be able to send and receive messages for this contact.</p>
              <div className="max-h-64 overflow-y-auto space-y-2 mb-4 border border-gray-100 rounded-xl p-2">
                {teamMembers.length === 0 ? (
                  <div className="text-center text-gray-400 text-sm py-4">No team members found.</div>
                ) : (
                  teamMembers.map((member) => (
                    <label key={member._id} className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors ${selectedTransferUser === member._id ? "bg-emerald-50" : "hover:bg-gray-50"}`}>
                      <input type="radio" name="transferUser" value={member._id} checked={selectedTransferUser === member._id} onChange={(e) => setSelectedTransferUser(e.target.value)} className="w-4 h-4 text-emerald-600 focus:ring-emerald-500" />
                      <div className={`w-9 h-9 rounded-full bg-gradient-to-br ${getAvatarGradient(member._id)} flex items-center justify-center font-bold text-white text-sm`}>{member.name.charAt(0).toUpperCase()}</div>
                      <span className="font-medium text-gray-800">{member.name}</span>
                    </label>
                  ))
                )}
              </div>
              <button onClick={handleTransferChat} disabled={!selectedTransferUser} className={`w-full py-2.5 rounded-xl font-semibold text-white transition-colors ${selectedTransferUser ? "bg-emerald-500 hover:bg-emerald-600" : "bg-gray-300 cursor-not-allowed"}`}>Transfer Chat</button>
            </div>
          </div>
        )}

        {showTemplateModal && activeChat && (
          <TemplateModal
            phone={activeChat.replace(/\D/g, "")}
            number={selectedWabaId}
            contactName={activeName}
            onClose={() => setShowTemplateModal(false)}
            onSent={() => {
              toast.success("Template sent");
              loadMessages();
            }}
          />
        )}
        {extra === "later" && activeChat && (
          <SendLaterModal
            phone={activeChat.replace(/\D/g, "")}
            number={selectedWabaId}
            name={activeName}
            text={noteMode ? "" : text}
            windowEndsAt={chatContext?.windowEndsAt || null}
            onClose={() => setExtra(null)}
            onSaved={() => {
              if (!noteMode) setText("");
              reloadContext();
            }}
          />
        )}
        {extra === "payment" && activeChat && (
          <PaymentModal
            phone={activeChat.replace(/\D/g, "")}
            number={selectedWabaId}
            name={activeName}
            windowEndsAt={chatContext?.windowEndsAt || null}
            onClose={() => setExtra(null)}
            onSent={() => {
              reloadContext();
              loadMessages();
            }}
          />
        )}
        {showProductModal && activeChat && (
          <ProductMessageModal
            phone={activeChat.replace(/\D/g, "")}
            whatsappPhoneNumberId={selectedWabaId}
            onClose={() => setShowProductModal(false)}
            onSent={() => {
              toast.success("Products sent");
              loadMessages();
            }}
          />
        )}
      </div>
    </>
  );
}
