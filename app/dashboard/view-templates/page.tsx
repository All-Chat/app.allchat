/* eslint-disable react-hooks/set-state-in-effect, @next/next/no-img-element */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useEffect, useState } from "react";
import Sidebar from "@/components/Sidebar";
import { renderWhatsApp } from "@/components/WhatsAppText";
import PageHeader, { headerBtn } from "@/components/ui/PageHeader";
import PageLoader from "@/components/ui/PageLoader";
import Link from "next/link";
import {
  FileText, PlusCircle, RefreshCw, CheckCircle, XCircle, Clock,
  Eye, X, Search, Loader2, Tag, Globe, LayoutGrid, List, 
  Image as ImageIcon, Video, File, Phone, ExternalLink, CheckCheck,
  ArrowLeft, MoreVertical, ScanEye, Pencil, Trash2, AlertTriangle } from "lucide-react";
import { toast } from "react-toastify";
import { buttonText, canEditButton, FILLED_KINDS } from "@/lib/template-kinds";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";

/** Why a template can't be opened in the editor, or null if it can. */
function templateEditBlocker(tpl: any): string | null {
  const comps: any[] = tpl?.components || [];
  // Commerce templates created in AllChat open in E-commerce → WhatsApp Templates instead.
  if (tpl?.commerce?.kind === "LTO") return "A limited-time offer can't be changed. Please make a new one in Campaign Tools → Limited-time Offer.";
  if (FILLED_KINDS.includes(tpl?.commerce?.kind)) return "Form, payment and order templates can't be changed. Please make a new one in Create Templates.";
  if (tpl?.commerce) return null;
  if (tpl?.library) return "Templates from Meta's library can't be changed. Please choose another one in Template Library.";
  if (comps.some((c) => String(c.type).toUpperCase() === "CALL_PERMISSION_REQUEST")) return "Calling permission templates can't be changed. Please make a new one in Create Templates.";
  if (comps.some((c) => !["HEADER", "BODY", "FOOTER", "BUTTONS"].includes(c.type)))
    return "This carousel wasn't created in this app, so it can't be edited here.";
  if (comps.some((c) => c.type === "HEADER" && c.format && !["TEXT", "IMAGE", "VIDEO", "DOCUMENT"].includes(c.format)))
    return "This header type can't be edited here.";
  if (tpl?.parameter_format === "NAMED") return "Templates with named variables can't be edited here.";
  const buttons: any[] = comps.find((c) => c.type === "BUTTONS")?.buttons || [];
  const isAuth = String(tpl?.category || "").toUpperCase() === "AUTHENTICATION";
  if (!isAuth && buttons.some((b) => !canEditButton(b.type)))
    return "Templates with this kind of button can't be edited here.";
  return null;
}

export default function AllTemplatesPage() {
  const { status } = useSession();
  const router = useRouter();
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // View Mode State
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");
  
  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 6;

  // View Modal State
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [viewingTemplate, setViewingTemplate] = useState<any>(null);

  // Delete (goes to Meta)
  const [deletingTemplate, setDeletingTemplate] = useState<any>(null);
  const [deleting, setDeleting] = useState(false);

  // ✅ NEW: Bulletproof Date Formatter
  const formatDateTime = (dateInput: any) => {
    if (!dateInput) return "N/A";
    
    try {
      let date: Date;
      
      // If it's already a Date object
      if (dateInput instanceof Date) {
        date = dateInput;
      } 
      // If it's a number (Unix timestamp)
      else if (typeof dateInput === 'number') {
        // If it's a 10-digit number, it's in seconds. If 13-digit, milliseconds.
        date = new Date(dateInput < 10000000000 ? dateInput * 1000 : dateInput);
      } 
      // If it's a string
      else if (typeof dateInput === 'string') {
        date = new Date(dateInput);
      } 
      else {
        return "N/A";
      }

      // Check if valid
      if (isNaN(date.getTime())) return "N/A";
      
      return date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "N/A";
    }
  };

  // ✅ NEW: Bulletproof Date Extractor (Created At)
  const getCreatedAt = (tpl: any) => {
    if (tpl.createdAt) return tpl.createdAt;
    if (tpl.created_at) return tpl.created_at;
    if (tpl.date_created) return tpl.date_created;

    if (tpl.history && Array.isArray(tpl.history) && tpl.history.length > 0) {
      if (tpl.history[0].created_at) return tpl.history[0].created_at;
    }

    let objId = tpl._id || tpl.id;
    if (objId && typeof objId === 'object' && typeof objId.toString === 'function') {
      objId = objId.toString();
    }
    
    if (objId && typeof objId === 'string' && objId.length === 24) {
      try {
        if (/^[0-9a-fA-F]{24}$/.test(objId)) {
          const timestamp = parseInt(objId.substring(0, 8), 16);
          return new Date(timestamp * 1000);
        }
      } catch (e) {}
    }

    return null;
  };

  // ✅ NEW: Bulletproof Date Extractor (Approved At / Updated At)
  const getApprovedAt = (tpl: any) => {
    if (tpl.updatedAt) return tpl.updatedAt;
    if (tpl.updated_at) return tpl.updated_at;
    if (tpl.approvedAt) return tpl.approvedAt;
    if (tpl.approved_at) return tpl.approved_at;
    
    // Fallback to Meta history if available
    if (tpl.history && Array.isArray(tpl.history) && tpl.history.length > 0) {
      // Look for an approval event in history
      const approvalEvent = tpl.history.find((h: any) => h.event === "APPROVED");
      if (approvalEvent?.created_at) return approvalEvent.created_at;
    }
    
    return null;
  };

  // Load view preference from localStorage
  useEffect(() => {
    const savedView = localStorage.getItem("templateViewMode");
    if (savedView === "grid" || savedView === "list") {
      setViewMode(savedView);
    }
  }, []);

  // Save view preference to localStorage
  useEffect(() => {
    localStorage.setItem("templateViewMode", viewMode);
  }, [viewMode]);

  const fetchTemplates = async () => {
    try {
      const res = await fetch("/api/templates/list", { cache: "no-store" });
      if (res.status === 401) return;
      const data = await res.json();
      if (data.success) setTemplates(data.templates);
    } catch (error) {
      console.error("Failed to fetch templates", error);
      toast.error("Failed to load templates");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (status === "authenticated") {
      fetchTemplates();
    } else if (status === "unauthenticated") {
      window.location.href = "/";
    }
  }, [status]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/templates/sync", { method: "POST" });
      if (res.ok) {
        toast.success("Synced with Meta successfully 🔄");
        fetchTemplates();
      } else {
        toast.error("Sync failed. Make sure your WhatsApp number is connected.");
      }
    } catch (err) {
      toast.error("Sync error");
    } finally {
      setSyncing(false);
    }
  };

  const openViewModal = (template: any) => {
    setViewingTemplate(template);
    setIsViewModalOpen(true);
  };

  const openEdit = (tpl: any) => {
    const blocker = templateEditBlocker(tpl);
    if (blocker) return toast.info(blocker);
    // A carousel without products opens on its own page, which every plan has
    const plainCarousel = tpl.commerce?.kind === "MEDIA_CAROUSEL" && !tpl.commerce.catalogueId && !tpl.commerce.cards?.some((c: any) => c.productId);
    const editor = plainCarousel ? "/dashboard/carousel-template" : tpl.commerce ? "/ecommerce/templates" : "/dashboard/templates";
    router.push(`${editor}?edit=${encodeURIComponent(String(tpl.id))}`);
  };

  const confirmDelete = async () => {
    if (!deletingTemplate) return;
    setDeleting(true);
    try {
      const params = new URLSearchParams({ id: String(deletingTemplate.id), name: deletingTemplate.name });
      const res = await fetch(`/api/templates/delete?${params}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.message || "Meta could not delete this template.");
        return;
      }
      toast.success(`"${deletingTemplate.name}" deleted from Meta`);
      setTemplates((prev) => prev.filter((t) => t.id !== deletingTemplate.id));
      setDeletingTemplate(null);
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setDeleting(false);
    }
  };

  // Edit + delete buttons, shared by the grid and list views.
  const actionButtons = (tpl: any, compact: boolean) => {
    const blocker = templateEditBlocker(tpl);
    const cls = compact
      ? "p-2 rounded-lg transition-colors"
      : "flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg transition-colors";
    return (
      <>
        <button
          onClick={() => openEdit(tpl)}
          className={`${cls} ${blocker ? "text-slate-300 cursor-not-allowed" : compact ? "text-slate-400 hover:text-blue-600 hover:bg-blue-50" : "text-blue-600 hover:bg-blue-50"}`}
          title={blocker || "Edit template"}
          aria-disabled={!!blocker}
        >
          <Pencil size={compact ? 15 : 13} />{!compact && " Edit"}
        </button>
        <button
          onClick={() => setDeletingTemplate(tpl)}
          className={`${cls} ${compact ? "text-slate-400 hover:text-red-600 hover:bg-red-50" : "text-red-600 hover:bg-red-50"}`}
          title="Delete template"
        >
          <Trash2 size={compact ? 15 : 13} />{!compact && " Delete"}
        </button>
      </>
    );
  };

  const getStatusConfig = (status: string) => {
    const s = status?.toLowerCase();
    if (s === 'approved' || s === 'completed') return { text: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200", dot: "bg-emerald-500", icon: CheckCircle };
    if (s === 'rejected' || s === 'failed') return { text: "text-red-700", bg: "bg-red-50", border: "border-red-200", dot: "bg-red-500", icon: XCircle };
    return { text: "text-amber-700", bg: "bg-amber-50", border: "border-amber-200", dot: "bg-amber-500", icon: Clock };
  };

  const filteredTemplates = templates
    .filter(t => {
      if (statusFilter === "all") return true;
      const st = String(t.status || "").toUpperCase();
      if (statusFilter === "approved") return st === "APPROVED";
      if (statusFilter === "pending") return ["PENDING", "IN_APPEAL", "PENDING_DELETION"].includes(st);
      return ["REJECTED", "DISABLED", "PAUSED", "DELETED", "LIMIT_EXCEEDED"].includes(st);
    })
    .filter(t => {
      if (!searchTerm) return true;
      return t.name?.toLowerCase().includes(searchTerm.toLowerCase());
    });

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter]);

  const totalPages = Math.ceil(filteredTemplates.length / itemsPerPage);
  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentTemplates = filteredTemplates.slice(indexOfFirstItem, indexOfLastItem);

  if (status === "loading") {
    return (
      <PageLoader />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-gray-900 font-sans">
      <Sidebar />

      <main className="md:ml-64 flex flex-col min-h-screen">
        <div className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6">
          
          {/* Header */}
          <PageHeader
            icon={ScanEye}
            title="Message Templates"
            description="Create and manage your WhatsApp templates."
            actions={<>
              <button onClick={handleSync} disabled={syncing} className={headerBtn.secondary}>
                <RefreshCw className={`w-4 h-4 text-emerald-600 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? "Syncing..." : "Sync Meta"}
              </button>
              <Link href="/dashboard/templates" className={headerBtn.primary}>
                <PlusCircle className="w-4 h-4" /> New Template
              </Link>
            </>}
          >
            {(() => {
              const count = (st: string[]) => templates.filter((t: any) => st.includes(String(t.status || "").toUpperCase())).length;
              const items = [
                { label: "Total", value: templates.length, dot: "bg-slate-400" },
                { label: "Approved", value: count(["APPROVED"]), dot: "bg-emerald-500" },
                { label: "Pending", value: count(["PENDING", "IN_APPEAL", "PENDING_DELETION"]), dot: "bg-amber-500" },
                { label: "Rejected", value: count(["REJECTED", "DISABLED", "PAUSED"]), dot: "bg-rose-500" },
              ];
              return (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {items.map((i) => (
                    <div key={i.label} className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3">
                      <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <span className={`h-2 w-2 rounded-full ${i.dot}`} /> {i.label}
                      </p>
                      <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">{i.value}</p>
                    </div>
                  ))}
                </div>
              );
            })()}
          </PageHeader>

          {/* Toolbar */}
          <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 sm:gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by template name..."
                className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:bg-white outline-none transition-all"
              />
            </div>
            
            <div className="flex items-center justify-between sm:justify-end gap-3">
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                <button
                  onClick={() => setViewMode("list")}
                  className={`p-2 rounded-lg transition-all ${viewMode === "list" ? "bg-white shadow-sm text-emerald-600" : "text-slate-500 hover:bg-slate-200"}`}
                  title="List View"
                >
                  <List size={16} />
                </button>
                <button
                  onClick={() => setViewMode("grid")}
                  className={`p-2 rounded-lg transition-all ${viewMode === "grid" ? "bg-white shadow-sm text-emerald-600" : "text-slate-500 hover:bg-slate-200"}`}
                  title="Grid View"
                >
                  <LayoutGrid size={16} />
                </button>
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none appearance-none cursor-pointer"
              >
                <option value="all">All Status</option>
                <option value="approved">Approved</option>
                <option value="pending">In review</option>
                <option value="rejected">Rejected / Paused / Disabled</option>
              </select>
            </div>
          </div>

          {/* Content Area */}
          {loading ? (
            <div className="p-16 text-center text-slate-500 bg-white rounded-2xl border border-slate-200">
              <RefreshCw className="w-8 h-8 mx-auto animate-spin text-emerald-500 mb-3" />
              <p className="text-sm font-medium">Loading templates...</p>
            </div>
          ) : filteredTemplates.length === 0 ? (
            <div className="p-12 text-center bg-white rounded-2xl border border-dashed border-slate-300">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-slate-50 flex items-center justify-center">
                <FileText className="w-8 h-8 text-slate-300" />
              </div>
              <h3 className="text-lg font-bold text-slate-800">No templates found</h3>
              <p className="text-sm text-slate-500 mt-1 mb-5">Try adjusting your search or create a new template.</p>
            </div>
          ) : (
            <>
              {/* GRID VIEW */}
              {viewMode === "grid" ? (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {currentTemplates.map((tpl: any) => {
                    const status = getStatusConfig(tpl.status);
                    const StatusIcon = status.icon;
                    const bodyText = tpl.body || tpl.components?.find((c: any) => c.type === "BODY")?.text || "No body text available.";

                    return (
                      <div key={tpl.id || tpl._id} className="bg-white border border-slate-200 rounded-2xl shadow-sm hover:shadow-lg hover:border-emerald-200 transition-all duration-300 flex flex-col group">
                        <div className="p-5 flex-1">
                          <div className="flex items-start justify-between mb-4">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${status.bg} border ${status.border} transition-transform group-hover:scale-110`}>
                                <FileText className={`w-5 h-5 ${status.text}`} />
                              </div>
                              <h3 className="font-bold text-slate-900 text-base truncate" title={tpl.name}>{tpl.name}</h3>
                            </div>
                            <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${status.bg} ${status.border} shrink-0`}>
                              <StatusIcon className={`w-3 h-3 ${status.text}`} />
                              <span className={`text-[10px] font-bold ${status.text}`}>{tpl.status?.toUpperCase() || "PENDING"}</span>
                            </div>
                          </div>

                          <p className="text-sm text-slate-500 line-clamp-3 mb-5 min-h-[60px] leading-relaxed">
                            {renderWhatsApp(bodyText)}
                          </p>

                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600">
                            <span className="flex items-center gap-1 px-2.5 py-1 bg-slate-50 rounded-lg border border-slate-100">
                              <Tag size={11} className="text-slate-400" /> {tpl.category || "MARKETING"}
                            </span>
                            <span className="flex items-center gap-1 px-2.5 py-1 bg-slate-50 rounded-lg border border-slate-100">
                              <Globe size={11} className="text-slate-400" /> {tpl.language || "en_US"}
                            </span>
                            {/* ✅ Created At */}
                            <span className="flex items-center gap-1 px-2.5 py-1 bg-slate-50 rounded-lg border border-slate-100">
                              <Clock size={11} className="text-slate-400" /> {formatDateTime(getCreatedAt(tpl))}
                            </span>
                            {/* ✅ Approved At */}
                            {getApprovedAt(tpl) && (
                              <span className="flex items-center gap-1 px-2.5 py-1 bg-emerald-50 rounded-lg border border-emerald-100 text-emerald-700">
                                <CheckCircle size={11} className="text-emerald-500" /> {formatDateTime(getApprovedAt(tpl))}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="border-t border-slate-100 p-3 flex flex-wrap items-center justify-end gap-2 bg-slate-50/50 rounded-b-2xl">
                          <button
                            onClick={() => openViewModal(tpl)}
                            className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                          >
                            <Eye size={13} /> View Template
                          </button>
                          {actionButtons(tpl, false)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* LIST VIEW */
                <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                  <div className="divide-y divide-slate-100">
                    {currentTemplates.map((tpl: any) => {
                      const status = getStatusConfig(tpl.status);
                      const StatusIcon = status.icon;
                      const bodyText = tpl.body || tpl.components?.find((c: any) => c.type === "BODY")?.text || "No body text available.";

                      return (
                        <div key={tpl.id || tpl._id} className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 hover:bg-slate-50/80 transition-colors duration-150 group">
                          <div className="flex items-center gap-3 flex-1 min-w-0">
                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${status.bg} border ${status.border}`}>
                              <FileText className={`w-5 h-5 ${status.text}`} />
                            </div>
                            <div className="min-w-0">
                              <h3 className="font-bold text-slate-900 text-sm truncate">{tpl.name}</h3>
                              <div className="flex items-center flex-wrap gap-2 mt-1">
                                <span className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                  <Tag size={9} /> {tpl.category || "MARKETING"}
                                </span>
                                <span className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                  <Globe size={9} /> {tpl.language || "en_US"}
                                </span>
                                {/* ✅ Created At */}
                                <span className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                  <Clock size={9} />Created At: {formatDateTime(getCreatedAt(tpl))}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="hidden lg:block flex-1 min-w-0 px-4">
                            <p className="text-xs text-slate-500 line-clamp-1">{renderWhatsApp(bodyText)}</p>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-4 sm:gap-3">
                            <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${status.bg} ${status.border} shrink-0`}>
                              <StatusIcon className={`w-3 h-3 ${status.text}`} />
                              <span className={`text-[10px] font-bold ${status.text}`}>{tpl.status?.toUpperCase() || "PENDING"}</span>
                            </div>
                            
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => openViewModal(tpl)}
                                className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                                title="View Template"
                              >
                                <Eye size={15} />
                              </button>
                              {actionButtons(tpl, true)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex justify-center items-center gap-4 mt-8">
                  <button
                    onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                    disabled={currentPage === 1}
                    className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 transition-colors"
                  >
                    Previous
                  </button>
                  <span className="text-sm font-bold text-slate-700">
                    Page {currentPage} of {totalPages}
                  </span>
                  <button
                    onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                    disabled={currentPage === totalPages}
                    className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-50 transition-colors"
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {/* ✅ BEAUTIFUL WHATSAPP VIEW MODAL */}
      {isViewModalOpen && viewingTemplate && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setIsViewModalOpen(false)}>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col md:flex-row max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
            
            {/* Modal Header (Left/Top side) */}
            <div className="p-6 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50 md:w-64 shrink-0 flex flex-col">
              <div className="flex items-center justify-between mb-6">
                <div className="p-2 bg-emerald-100 rounded-lg">
                  <Eye className="w-5 h-5 text-emerald-600" />
                </div>
                <button onClick={() => setIsViewModalOpen(false)} className="p-2 hover:bg-slate-200 rounded-lg transition-colors">
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
              <h2 className="text-sm font-bold text-slate-900 mb-1">Template Details</h2>
              <p className="text-xs text-slate-500 mb-6 break-all">{viewingTemplate.name}</p>
              
              <div className="space-y-3">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Status</span>
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold w-fit ${getStatusConfig(viewingTemplate.status).bg} ${getStatusConfig(viewingTemplate.status).border} ${getStatusConfig(viewingTemplate.status).text}`}>
                    {viewingTemplate.status?.toUpperCase() || "PENDING"}
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Category</span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white rounded-lg border border-slate-200 text-xs font-semibold w-fit">
                    <Tag size={11} className="text-slate-400" /> {viewingTemplate.category || "MARKETING"}
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Language</span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white rounded-lg border border-slate-200 text-xs font-semibold w-fit">
                    <Globe size={11} className="text-slate-400" /> {viewingTemplate.language || "en_US"}
                  </span>
                </div>
                {/* ✅ Created At in Modal */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Created On</span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white rounded-lg border border-slate-200 text-xs font-semibold w-fit">
                    <Clock size={11} className="text-slate-400" /> {formatDateTime(getCreatedAt(viewingTemplate))}
                  </span>
                </div>
              </div>
            </div>

            {/* WhatsApp Phone Mockup (Right/Bottom side) */}
            <div className="flex-1 flex items-center justify-center p-6 bg-slate-100 overflow-y-auto">
              <div className="bg-slate-900 rounded-[2rem] p-2 shadow-xl w-full max-w-[340px] border-[6px] border-slate-800">
                <div className="bg-[#efeae2] rounded-[1.5rem] overflow-hidden flex flex-col h-[600px] relative">
                  
                  {/* WhatsApp Chat Header */}
                  <div className="bg-[#008069] text-white px-3 py-2.5 flex items-center gap-3 z-10 shrink-0">
                    <ArrowLeft size={18} className="text-white/90" />
                    <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center font-bold text-sm">U</div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm leading-tight truncate">User Name</p>
                      <p className="text-[10px] text-white/80">online</p>
                    </div>
                    <Video size={16} className="text-white/90" />
                    <Phone size={14} className="text-white/90" />
                    <MoreVertical size={18} className="text-white/90" />
                  </div>

                  {/* Chat Area */}
                  <div className="flex-1 overflow-y-auto p-4 relative">
                    <div 
                      className="absolute inset-0 opacity-5 pointer-events-non " 
                      style={{ backgroundImage: "url('https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png')", backgroundSize: '260px' }}
                    ></div>
                    
                    {/* Chat Bubble */}
                    <div className="relative ml-auto max-w-[85%] bg-[#d9fdd3] rounded-lg rounded-tr-none shadow-sm overflow-hidden border border-[#c8fdc6]">
                      
                      {/* Bubble Tail */}
                      <div className="absolute -top-2 right-0 w-4 h-4 bg-[#d9fdd3] border-l border-t border-[#c8fdc6]" style={{ clipPath: 'polygon(100% 0, 0 0, 100% 100%)' }}></div>

                      <div className="relative z-10 p-2">
                        {/* Render Header */}
                        {(() => {
                          const header = viewingTemplate.components?.find((c: any) => c.type === "HEADER");
                          if (!header) return null;

                          if (header.format === "TEXT") {
                            return <p className="font-bold text-gray-900 text-sm mb-1 px-1">{header.text}</p>;
                          }
                          if (header.format === "IMAGE") {
                            return (
                              <div className="w-100 h-40 -m-2 mb-1 bg-slate-200 flex items-center justify-center overflow-hidden">
                                <ImageIcon className="w-20 h-20 mr-40 text-slate-400" />
                              </div>
                            );
                          }
                          if (header.format === "VIDEO") {
                            return (
                              <div className="w-100 h-40 -m-2 mb-1 bg-slate-800 flex items-center justify-center overflow-hidden">
                                <Video className="w-20 h-20 mr-40 text-slate-400" />
                              </div>
                            );
                          }
                          if (header.format === "DOCUMENT") {
                            return (
                              <div className="m-1 mb-2 p-2.5 bg-white/60 rounded-lg flex items-center gap-3 border border-slate-200">
                                <File className="w-8 h-8 text-red-500" />
                                <div className="text-sm font-medium text-slate-700">document.pdf</div>
                              </div>
                            );
                          }
                          return null;
                        })()}

                        {/* Render Body */}
                        {(() => {
                          const body = viewingTemplate.components?.find((c: any) => c.type === "BODY");
                          if (!body || !body.text) return null;
                          return <p className="text-gray-800 text-sm mb-1 px-1 whitespace-pre-wrap">{renderWhatsApp(body.text)}</p>;
                        })()}

                        {/* Render Footer */}
                        {(() => {
                          const footer = viewingTemplate.components?.find((c: any) => c.type === "FOOTER");
                          if (!footer || !footer.text) return null;
                          return <p className="text-[11px] text-gray-500 px-1 mb-1">{footer.text}</p>;
                        })()}

                        {/* Rejection reason */}
                        {viewingTemplate.rejected_reason && viewingTemplate.rejected_reason !== "NONE" && (
                          <p className="mx-1 mb-1 rounded bg-red-50 px-2 py-1 text-[11px] text-red-700">
                            Rejected: {String(viewingTemplate.rejected_reason).replace(/_/g, " ")}
                          </p>
                        )}

                        {/* Time and Ticks */}
                        <div className="flex items-center justify-end gap-1 text-[10px] text-gray-500 px-1">
                          12:00 PM
                          <CheckCheck size={12} className="text-blue-500" />
                        </div>
                      </div>

                      {/* Render Buttons */}
                      {(() => {
                        const buttonsComp = viewingTemplate.components?.find((c: any) => c.type === "BUTTONS");
                        if (!buttonsComp || !buttonsComp.buttons || buttonsComp.buttons.length === 0) return null;

                        return (
                          <div className="border-t border-[#c8fdc6] mt-1 bg-[#d9fdd3]">
                            {buttonsComp.buttons.map((btn: any, idx: number) => (
                              <div key={idx} className="flex items-center justify-center gap-1.5 text-[#00a5f4] font-medium text-sm py-2.5 border-b border-[#c8fdc6] last:border-b-0 cursor-pointer hover:bg-black/5 transition-colors">
                                {btn.type === "URL" && <ExternalLink size={14} />}
                                {["PHONE_NUMBER", "VOICE_CALL"].includes(btn.type) && <Phone size={14} />}
                                {buttonText(btn)}
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Carousel cards (media / product carousel templates) */}
                    {(() => {
                      const carousel = viewingTemplate.components?.find((c: any) => c.type === "CAROUSEL");
                      if (!carousel?.cards?.length) return null;
                      return (
                        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                          {carousel.cards.map((card: any, ci: number) => {
                            const comps = card.components || [];
                            const h = comps.find((c: any) => c.type === "HEADER");
                            const b = comps.find((c: any) => c.type === "BODY");
                            const btns = comps.find((c: any) => c.type === "BUTTONS")?.buttons || [];
                            const sample = h?.example?.header_handle?.[0];
                            return (
                              <div key={ci} className="w-44 shrink-0 overflow-hidden rounded-lg bg-white shadow-sm">
                                <div className={`flex h-24 items-center justify-center ${h?.format === "VIDEO" ? "bg-slate-800" : "bg-slate-200"}`}>
                                  {h?.format === "IMAGE" && typeof sample === "string" && sample.startsWith("http") ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={sample} alt="" className="h-full w-full object-cover" />
                                  ) : h?.format === "VIDEO" ? (
                                    <Video className="h-8 w-8 text-slate-400" />
                                  ) : h?.format === "PRODUCT" ? (
                                    <span className="text-[11px] font-semibold text-slate-500">Product {ci + 1}</span>
                                  ) : (
                                    <ImageIcon className="h-8 w-8 text-slate-400" />
                                  )}
                                </div>
                                {b?.text && <p className="whitespace-pre-wrap px-2 py-1.5 text-xs text-gray-800">{renderWhatsApp(b.text)}</p>}
                                {btns.map((btn: any, bi: number) => (
                                  <div key={bi} className="border-t border-slate-100 py-1.5 text-center text-xs font-medium text-[#00a5f4]">
                                    {btn.type === "SPM" ? btn.text || "View" : btn.text}
                                  </div>
                                ))}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
            </div>

          </div>
        </div>
      )}

      {deletingTemplate && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => !deleting && setDeletingTemplate(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              <div className="p-2 bg-red-100 rounded-lg">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <h2 className="text-base font-bold text-slate-900">Delete this template?</h2>
            </div>
            <p className="text-sm text-slate-600">
              <span className="font-semibold text-slate-900 break-all">{deletingTemplate.name}</span> ({deletingTemplate.language}) will be
              deleted from Meta permanently. This can&apos;t be undone.
            </p>
            <ul className="text-xs text-slate-500 list-disc pl-5 space-y-1">
              <li>Campaigns, drips, workflows and reminders using it will stop sending it.</li>
              <li>Meta won&apos;t let you create a new template with this name for 30 days.</li>
            </ul>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setDeletingTemplate(null)}
                disabled={deleting}
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 rounded-lg disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                disabled={deleting}
                className="flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-50"
              >
                {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                {deleting ? "Deleting…" : "Delete from Meta"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
