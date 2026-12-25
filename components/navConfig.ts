import {
  LayoutGrid,
  MessageCircle,
  LayoutTemplate,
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
  MapPinned,
  Lightbulb,
  Images,
  Trophy,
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
  icon: IconType;
  items: NavLink[];
}

export const topLinks: NavLink[] = [
  { name: "Overview", icon: LayoutGrid, href: "/dashboard" },
];

export const categories: NavCategory[] = [
  {
    title: "Messaging",
    icon: MessagesSquare,
    items: [
      { name: "Live Chat", icon: MessageCircle, href: "/chat" },
      { name: "Create Templates", icon: LayoutTemplate, href: "/dashboard/templates" },
      { name: "View Templates", icon: ScanEye, href: "/dashboard/view-templates" },
      { name: "Send Test Message", icon: FlaskConical, href: "/send-message" },
      { name: "Test Message Report", icon: MessageSquareText, href: "/test-messages" },
      { name: "Website Chat Widget", icon: MessageCircleCode, href: "/web-widget" },
    ],
  },
  {
    title: "Customer Support",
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
    title: "Sales & Reviews",
    icon: HandCoins,
    items: [
      { name: "Quotations", icon: ReceiptText, href: "/quotations" },
      { name: "Loyalty Points", icon: Gift, href: "/loyalty" },
    ],
  },
  {
    title: "Google Business",
    icon: MapPinned,
    items: [
      { name: "Overview & Tips", icon: Lightbulb, href: "/google-business" },
      { name: "Google Profile", icon: Store, href: "/google-business/profile" },
      { name: "Google Reviews", icon: Star, href: "/google-reviews" },
      { name: "Google Posts", icon: PenSquare, href: "/google-business/posts" },
      { name: "Google Photos", icon: Images, href: "/google-business/photos" },
      { name: "Nearby Comparison", icon: Trophy, href: "/google-business/compare" },
    ],
  },
  {
    title: "Telegram",
    icon: Send,
    items: [
      { name: "Telegram Inbox", icon: Inbox, href: "/telegram" },
      { name: "Telegram Broadcasts", icon: RadioTower, href: "/telegram/broadcasts" },
      { name: "Broadcast Reports", icon: ChartPie, href: "/telegram/broadcasts/reports" },
      { name: "Bot Settings", icon: Settings2, href: "/telegram/settings" },
    ],
  },
  {
    title: "Campaigns",
    icon: Megaphone,
    items: [
      { name: "Create Campaign", icon: PlusCircle, href: "/campaigns/create" },
      { name: "Campaign Lists", icon: ListChecks, href: "/campaigns/list" },
      { name: "Reports & Analytics", icon: BarChart3, href: "/campaigns/reports" },
    ],
  },
  {
    title: "Campaign Tools",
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
    icon: Droplets,
    items: [
      { name: "Create Drip Campaign", icon: CirclePlus, href: "/drip-campaigns/create" },
      { name: "Drip Campaign List", icon: ListOrdered, href: "/drip-campaigns" },
      { name: "Drip Reports", icon: ChartPie, href: "/drip-campaigns/reports" },
    ],
  },
  {
    title: "E-commerce",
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
    title: "Automation",
    icon: Workflow,
    items: [
      { name: "Workflows", icon: GitBranch, href: "/workflows" },
      { name: "AI Agent", icon: Bot, href: "/agents" },
      { name: "Tags", icon: Tags, href: "/tags" },
    ],
  },
  {
    title: "Segments",
    icon: Filter,
    items: [
      { name: "Create Segment", icon: CirclePlus, href: "/segments/create" },
      { name: "Segment List", icon: ListFilter, href: "/segments" },
    ],
  },
  {
    title: "Contacts",
    icon: BookUser,
    items: [
      { name: "All Contacts", icon: Contact, href: "/contacts" },
      { name: "Opted-Out Numbers", icon: Ban, href: "/opt-numbers" },
      { name: "Create Form", icon: FormInput, href: "/forms" },
      { name: "Form Responses", icon: ClipboardCheck, href: "/forms/responses" },
    ],
  },
  {
    title: "QR Codes",
    icon: QrCode,
    items: [
      { name: "QR Generator", icon: QrCode, href: "/qr-generator" },
      { name: "Create Smart QR", icon: Sparkles, href: "/smart-qr/create" },
      { name: "Smart QR List", icon: ScanLine, href: "/smart-qr" },
    ],
  },
  {
    title: "Sheets",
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
    title: "Leads",
    icon: ContactRound,
    items: [
      { name: "Lead Pipeline", icon: Kanban, href: "/lead-management" },
      { name: "Calendar", icon: CalendarDays, href: "/calendar" },
    ],
  },
  {
    title: "Appointments",
    icon: CalendarClock,
    items: [{ name: "Appointments", icon: CalendarCheck, href: "/appointments" }],
  },
  {
    title: "Team",
    icon: Users,
    items: [
      { name: "Users", icon: UserCog, href: "/tenant/users" },
      { name: "Team Inbox", icon: Inbox, href: "/tenant/inbox" },
      { name: "Team Report", icon: Gauge, href: "/tenant/report" },
    ],
  },
  {
    title: "Social Media",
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
    title: "Meta Ads",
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
    icon: UserPlus,
    items: [
      { name: "Lead Submissions", icon: Inbox, href: "/lead-ads" },
      { name: "Lead Forms", icon: ClipboardList, href: "/lead-ads/forms" },
      { name: "Lead Sync Settings", icon: RefreshCcw, href: "/lead-ads/settings" },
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
  "/admin/reseller-reports": { name: "Reseller Reports", category: "Admin" },
  "/sync-campaign": { name: "Sync Campaign", category: "Campaigns" },
};

export function pageMeta(pathname: string) {
  const hit = allNavLinks.find((l) => l.href === pathname);
  if (hit) return { name: hit.name, category: hit.category };
  return extraTitles[pathname] || null;
}
