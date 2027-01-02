import {
  LayoutGrid,
  MessageCircle,
  LayoutTemplate,
  LibraryBig,
  FlaskConical,
  Megaphone,
  PlusCircle,
  ListChecks,
  BarChart3,
  Workflow,
  GitBranch,
  Tags,
  BookUser,
  Ban,
  ScanEye,
  FormInput,
  ClipboardCheck,
  Cog,
  Inbox,
  ReceiptText,
  Users,
  ContactRound,
  UserCog,
  Kanban,
  Bot,
  MessagesSquare,
  FileSpreadsheet,
  MessageSquareText,
  CalendarDays,
  Database,
  SlidersHorizontal,
  FilePlus2,
  ListTree,
  Droplets,
  CirclePlus,
  ListOrdered,
  ChartPie,
  CalendarClock,
  CalendarCheck,
  ShoppingBag,
  Package,
  FolderOpen,
  PanelsTopLeft,
  FolderTree,
  Boxes,
  GalleryHorizontal,
  Store,
  ShoppingCart,
  Blocks,
  Filter,
  ListFilter,
  QrCode,
  Sparkles,
  ScanLine,
  Contact,
  Share2,
  Link2,
  PenSquare,
  CalendarRange,
  MessageSquareMore,
  ChartLine,
  Hash,
  PartyPopper,
  UserRoundSearch,
  BellRing,
  BadgeIndianRupee,
  Target,
  Rocket,
  Gauge,
  UserPlus,
  ClipboardList,
  RefreshCcw,
  CreditCard,
  MessageCircleCode,
  Send,
  RadioTower,
  Settings2,
  IndianRupee,
  Timer,
  Star,
  Gift,
  Scissors,
  Moon,
  TicketCheck,
  Phone,
  Split,
  Headset,
  HandCoins,
  WandSparkles,
  CalendarSync,
  Smartphone,
} from "lucide-react";
import { MetaIcon } from "@/components/meta/BrandIcons";

export type IconType = React.ComponentType<{ className?: string }>;

export interface NavLink {
  name: string;
  icon: IconType;
  href: string;
}

export interface NavCategory {
  title: string;
  /** The small heading it stands under in the menu */
  under: string;
  icon: IconType;
  items: NavLink[];
}

export const topLinks: NavLink[] = [
  { name: "Overview", icon: LayoutGrid, href: "/dashboard" },
];

export const categories: NavCategory[] = [
  {
    title: "Chats",
    under: "Talk to customers",
    icon: MessagesSquare,
    items: [
      { name: "Live Chat", icon: MessageCircle, href: "/chat" },
      { name: "Website Chat Widget", icon: MessageCircleCode, href: "/web-widget" },
      { name: "Send Test Message", icon: FlaskConical, href: "/send-message" },
      { name: "Test Message Report", icon: MessageSquareText, href: "/test-messages" },
    ],
  },
  {
    title: "Customer Support",
    under: "Talk to customers",
    icon: Headset,
    items: [
      { name: "Chat Settings", icon: SlidersHorizontal, href: "/chat-settings" },
      { name: "Phone App", icon: Smartphone, href: "/phone-app" },
      { name: "Tickets", icon: TicketCheck, href: "/tickets" },
      { name: "WhatsApp Calls", icon: Phone, href: "/calls" },
      { name: "Away Message", icon: Moon, href: "/away" },
      { name: "Chat Ratings", icon: Star, href: "/ratings" },
    ],
  },
  {
    title: "Templates",
    under: "Send and automate",
    icon: LayoutTemplate,
    items: [
      { name: "Create Templates", icon: LayoutTemplate, href: "/dashboard/templates" },
      { name: "View Templates", icon: ScanEye, href: "/dashboard/view-templates" },
      { name: "Template Library", icon: LibraryBig, href: "/dashboard/template-library" },
      { name: "Carousel Template", icon: GalleryHorizontal, href: "/dashboard/carousel-template" },
      { name: "Template Groups", icon: FolderOpen, href: "/dashboard/template-groups" },
    ],
  },
  {
    title: "Flows & Forms",
    under: "Send and automate",
    icon: PanelsTopLeft,
    items: [
      { name: "Flows", icon: PanelsTopLeft, href: "/dashboard/flows" },
      { name: "Flow Responses", icon: ListChecks, href: "/dashboard/flows/responses" },
      { name: "Create Form", icon: FormInput, href: "/forms" },
      { name: "Form Responses", icon: ClipboardCheck, href: "/forms/responses" },
    ],
  },
  {
    title: "Campaigns",
    under: "Send and automate",
    icon: Megaphone,
    items: [
      { name: "Create Campaign", icon: PlusCircle, href: "/campaigns/create" },
      { name: "Campaign Lists", icon: ListChecks, href: "/campaigns/list" },
      { name: "Reports & Analytics", icon: BarChart3, href: "/campaigns/reports" },
    ],
  },
  {
    title: "Campaign Tools",
    under: "Send and automate",
    icon: WandSparkles,
    items: [
      { name: "Repeating Campaigns", icon: CalendarSync, href: "/campaigns/repeat" },
      { name: "Campaign Test (A/B)", icon: Split, href: "/campaigns/ab-test" },
      { name: "Limited-time Offer", icon: Timer, href: "/dashboard/offer-template" },
      { name: "Link Shortener", icon: Scissors, href: "/links" },
    ],
  },
  {
    title: "Drip Campaigns",
    under: "Send and automate",
    icon: Droplets,
    items: [
      { name: "Create Drip Campaign", icon: CirclePlus, href: "/drip-campaigns/create" },
      { name: "Drip Campaign List", icon: ListOrdered, href: "/drip-campaigns" },
      { name: "Drip Reports", icon: ChartPie, href: "/drip-campaigns/reports" },
    ],
  },
  {
    title: "Automation",
    under: "Send and automate",
    icon: Workflow,
    items: [
      { name: "Workflows", icon: GitBranch, href: "/workflows" },
      { name: "AI Agent", icon: Bot, href: "/agents" },
      { name: "Tags", icon: Tags, href: "/tags" },
    ],
  },
  {
    title: "Sheets",
    under: "Send and automate",
    icon: FileSpreadsheet,
    items: [
      { name: "Sheet Sync Manager", icon: Database, href: "/dashboard/google-sheet-manager" },
      { name: "Sheet Configurations", icon: SlidersHorizontal, href: "/dashboard/sheet-sync-list" },
      { name: "Create Campaign", icon: FilePlus2, href: "/dashboard/sheet-sync-campaign" },
      { name: "Campaign List", icon: ListTree, href: "/dashboard/sheet-sync-campaign/list" },
      { name: "Sheet Reports", icon: BarChart3, href: "/dashboard/sheet-sync-reports" },
    ],
  },
  {
    title: "Customers",
    under: "Your customers",
    icon: BookUser,
    items: [
      { name: "All Contacts", icon: Contact, href: "/contacts" },
      { name: "Opted-Out Numbers", icon: Ban, href: "/opt-numbers" },
    ],
  },
  {
    title: "Segments",
    under: "Your customers",
    icon: Filter,
    items: [
      { name: "Create Segment", icon: CirclePlus, href: "/segments/create" },
      { name: "Segment List", icon: ListFilter, href: "/segments" },
    ],
  },
  {
    title: "Leads",
    under: "Your customers",
    icon: ContactRound,
    items: [
      { name: "Lead Pipeline", icon: Kanban, href: "/lead-management" },
      { name: "Calendar", icon: CalendarDays, href: "/calendar" },
    ],
  },
  {
    title: "Appointments",
    under: "Your customers",
    icon: CalendarClock,
    items: [{ name: "Appointments", icon: CalendarCheck, href: "/appointments" }],
  },
  {
    title: "E-commerce",
    under: "Sell",
    icon: ShoppingBag,
    items: [
      { name: "Products", icon: Package, href: "/ecommerce/products/list" },
      { name: "Categories", icon: FolderTree, href: "/ecommerce/categories/list" },
      { name: "Catalogues", icon: Boxes, href: "/ecommerce/catalogues/list" },
      { name: "WhatsApp Templates", icon: GalleryHorizontal, href: "/ecommerce/templates" },
      { name: "WhatsApp Shop", icon: Store, href: "/ecommerce/whatsapp" },
      { name: "Orders", icon: ShoppingCart, href: "/ecommerce/orders" },
      { name: "Online Stores", icon: ShoppingBag, href: "/stores" },
    ],
  },
  {
    title: "Sales & Reviews",
    under: "Sell",
    icon: HandCoins,
    items: [
      { name: "Quotations", icon: ReceiptText, href: "/quotations" },
      { name: "Loyalty Points", icon: Gift, href: "/loyalty" },
    ],
  },
  {
    title: "QR Codes",
    under: "Sell",
    icon: QrCode,
    items: [
      { name: "QR Generator", icon: QrCode, href: "/qr-generator" },
      { name: "Create Smart QR", icon: Sparkles, href: "/smart-qr/create" },
      { name: "Smart QR List", icon: ScanLine, href: "/smart-qr" },
    ],
  },
  {
    title: "Social Media",
    under: "Social Accounts",
    icon: Share2,
    items: [
      { name: "Connected Accounts", icon: Link2, href: "/social/accounts" },
      { name: "Create Post", icon: PenSquare, href: "/social/publish" },
      { name: "Content Calendar", icon: CalendarRange, href: "/social/calendar" },
      { name: "Social Inbox", icon: MessageSquareMore, href: "/social/inbox" },
      { name: "Comments", icon: MessageCircle, href: "/social/comments" },
      { name: "Social Insights", icon: ChartLine, href: "/social/insights" },
    ],
  },
  {
    title: "Social Tools",
    under: "Social Accounts",
    icon: Hash,
    items: [
      { name: "Hashtag Search", icon: Hash, href: "/social/hashtags" },
      { name: "Influencers", icon: UserRoundSearch, href: "/social/influencers" },
      { name: "Instagram Events", icon: PartyPopper, href: "/social/events" },
      { name: "Messenger Offers & Updates", icon: BellRing, href: "/social/messenger" },
      { name: "Sales Tracking", icon: BadgeIndianRupee, href: "/social/sales" },
    ],
  },
  {
    title: "Telegram",
    under: "Social Accounts",
    icon: Send,
    items: [
      { name: "Telegram Inbox", icon: Inbox, href: "/telegram" },
      { name: "Telegram Broadcasts", icon: RadioTower, href: "/telegram/broadcasts" },
      { name: "Broadcast Reports", icon: ChartPie, href: "/telegram/broadcasts/reports" },
      { name: "Bot Settings", icon: Settings2, href: "/telegram/settings" },
    ],
  },
  {
    title: "Meta Ads",
    under: "Social Accounts",
    icon: MetaIcon,
    items: [
      { name: "Ad Campaigns", icon: Target, href: "/meta-ads" },
      { name: "Create Ad Campaign", icon: Rocket, href: "/meta-ads/create" },
      { name: "Ad Performance", icon: Gauge, href: "/meta-ads/performance" },
      { name: "Ad to Sale", icon: IndianRupee, href: "/meta-ads/results" },
      { name: "Billing & Payments", icon: CreditCard, href: "/meta-ads/billing" },
    ],
  },
  {
    title: "Lead Ads",
    under: "Social Accounts",
    icon: UserPlus,
    items: [
      { name: "Lead Submissions", icon: Inbox, href: "/lead-ads" },
      { name: "Lead Forms", icon: ClipboardList, href: "/lead-ads/forms" },
      { name: "Lead Sync Settings", icon: RefreshCcw, href: "/lead-ads/settings" },
    ],
  },
  {
    title: "Team",
    under: "Your team",
    icon: Users,
    items: [
      { name: "Users", icon: UserCog, href: "/tenant/users" },
      { name: "Team Inbox", icon: Inbox, href: "/tenant/inbox" },
      { name: "Team Report", icon: Gauge, href: "/tenant/report" },
    ],
  },
];

export const bottomLinks: NavLink[] = [
  { name: "Integrations", icon: Blocks, href: "/integrations" },
  { name: "Transactions", icon: ReceiptText, href: "/billing/history" },
  { name: "Settings", icon: Cog, href: "/settings" },
];

/** Flat list with category for search + breadcrumbs. */
export const allNavLinks: (NavLink & { category?: string })[] = [
  ...topLinks,
  ...categories.flatMap((c) => c.items.map((i) => ({ ...i, category: c.title }))),
  ...bottomLinks.map((l) => ({ ...l, category: "Account" })),
];

/** Extra pages not in the sidebar, for breadcrumbs. */
export const extraTitles: Record<string, { name: string; category?: string }> = {
  "/campaigns/edit": { name: "Edit Campaign", category: "Campaigns" },
  "/dashboard/sheet-sync-manage": { name: "Manage Sheet Sync", category: "Sheets" },
  "/ecommerce/catalogues": { name: "Catalogue", category: "E-commerce" },
  "/ecommerce/categories": { name: "Category", category: "E-commerce" },
  "/ecommerce/products": { name: "Product", category: "E-commerce" },
  "/admin/billing": { name: "Admin Panel", category: "Admin" },
  "/reseller": { name: "Admin Panel", category: "Admin" },
  "/admin/menu": { name: "Menu order", category: "Admin" },
  "/admin/workers": { name: "Workers", category: "Admin" },
  "/admin/number-setup": { name: "Number Setup", category: "Admin" },
  "/admin/onboarding": { name: "Onboarding forms", category: "Admin" },
  "/admin/reseller-reports": { name: "Reseller Reports", category: "Admin" },
  "/sync-campaign": { name: "Sync Campaign", category: "Campaigns" },
};

export function pageMeta(pathname: string) {
  const hit = allNavLinks.find((l) => l.href === pathname);
  if (hit) return { name: hit.name, category: hit.category };
  return extraTitles[pathname] || null;
}
