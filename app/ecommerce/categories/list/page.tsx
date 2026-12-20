/* eslint-disable react-hooks/set-state-in-effect */

/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import MetaSyncButton from "@/components/ecommerce/MetaSyncButton";
import { useRouter } from "next/navigation";

import Sidebar from "@/components/Sidebar";

import {
  Plus,
  Search,
  Tag,
  Eye,
  Pencil,
  Trash2,
  X,
  Loader2,
  ImageIcon,
  Filter,
  ArrowUpDown,
  Package,
  AlertTriangle,
  CalendarDays,
} from "lucide-react";

import { toast } from "react-toastify";

type Category = {
  _id: string;
  name: string;
  description: string;
  image: string;
  createdAt?: string;
  updatedAt?: string;
};

export default function CategoryListPage() {
  const router = useRouter();

  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [sortOrder, setSortOrder] = useState("newest");

  const [selectedCategory, setSelectedCategory] =
    useState<Category | null>(null);

  const [deleteCategory, setDeleteCategory] =
    useState<Category | null>(null);

  const [deleting, setDeleting] = useState(false);

  // LOAD CATEGORIES
  const loadCategories = useCallback(async () => {
    setLoading(true);

    try {
      const response = await fetch("/api/ecommerce/categories", {
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to load categories.");
      }

      setCategories(data.categories || []);
    } catch (error: any) {
      toast.error(error.message || "Failed to load categories.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  // SEARCH AND SORT
  const filteredCategories = useMemo(() => {
    const query = search.trim().toLowerCase();

    const filtered = categories.filter((category) => {
      return (
        category.name.toLowerCase().includes(query) ||
        category.description.toLowerCase().includes(query)
      );
    });

    return [...filtered].sort((a, b) => {
      const dateA = new Date(a.createdAt || 0).getTime();
      const dateB = new Date(b.createdAt || 0).getTime();

      if (sortOrder === "oldest") return dateA - dateB;
      if (sortOrder === "name-asc") {
        return a.name.localeCompare(b.name);
      }
      if (sortOrder === "name-desc") {
        return b.name.localeCompare(a.name);
      }

      return dateB - dateA;
    });
  }, [categories, search, sortOrder]);

  // DELETE CATEGORY
  const handleDelete = async () => {
    if (!deleteCategory) return;

    setDeleting(true);

    try {
      const response = await fetch(
        `/api/ecommerce/categories/${deleteCategory._id}`,
        {
          method: "DELETE",
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to delete category.");
      }

      toast.success(data.message);

      setCategories((previous) =>
        previous.filter((item) => item._id !== deleteCategory._id)
      );

      setDeleteCategory(null);

      if (selectedCategory?._id === deleteCategory._id) {
        setSelectedCategory(null);
      }
    } catch (error: any) {
      toast.error(error.message || "Failed to delete category.");
    } finally {
      setDeleting(false);
    }
  };

  const primaryButtonClass =
    "inline-flex items-center justify-center gap-2 rounded-xl bg-[#0CCB66] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-green-600 disabled:cursor-not-allowed disabled:opacity-50";

  const secondaryButtonClass =
    "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50";

  const formatDate = (date?: string) => {
    if (!date) return "—";

    return new Date(date).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar />

      <main className="min-w-0 flex-1 overflow-x-hidden px-4 py-5 sm:px-6 lg:px-8 md:ml-64">
        <div className="mx-auto w-full max-w-[1600px]">

          {/* HEADER */}
          <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-50 text-[#0CCB66]">
                <Tag size={21} />
              </div>

              <div>
                <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
                  Categories
                </h1>

                <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                  Create and manage your ecommerce product categories.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <MetaSyncButton onDone={() => void loadCategories()} />
              <button
                type="button"
                onClick={() => router.push("/ecommerce/categories")}
                className={primaryButtonClass}
              >
                <Plus size={17} />
                Create Category
              </button>
            </div>
          </div>

          {/* SUMMARY */}
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Total Categories
                  </p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {categories.length}
                  </p>
                </div>

                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-green-50 text-[#0CCB66]">
                  <Package size={21} />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Showing Categories
                  </p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">
                    {filteredCategories.length}
                  </p>
                </div>

                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Tag size={21} />
                </div>
              </div>
            </div>
          </div>

          {/* SEARCH AND FILTER */}
          <div className="mb-5 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-3 md:flex-row">
              <div className="relative flex-1">
                <Search
                  size={17}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />

                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search categories by name or description..."
                  className="w-full rounded-xl border border-slate-200 py-3 pl-10 pr-4 text-sm outline-none transition focus:border-[#0CCB66] focus:ring-4 focus:ring-green-500/10"
                />
              </div>

              <div className="flex items-center gap-2">
                <Filter size={17} className="text-slate-400" />

                <select
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                  className="min-w-[180px] rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700 outline-none focus:border-[#0CCB66]"
                >
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                  <option value="name-asc">Name: A to Z</option>
                  <option value="name-desc">Name: Z to A</option>
                </select>
              </div>
            </div>
          </div>

          {/* CATEGORY LIST */}
          <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  All Categories
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Manage your existing categories.
                </p>
              </div>

              <span className="rounded-lg bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700">
                {filteredCategories.length} Categories
              </span>
            </div>

            {loading ? (
              <div className="flex min-h-[300px] items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-[#0CCB66]" />
              </div>
            ) : filteredCategories.length === 0 ? (
              <div className="px-5 py-16 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                  <ImageIcon size={26} />
                </div>

                <h3 className="mt-4 text-base font-bold text-slate-800">
                  {search
                    ? "No matching categories"
                    : "No categories created yet"}
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  {search
                    ? "Try searching with another name or description."
                    : "Create your first category to get started."}
                </p>

                {!search && (
                  <button
                    type="button"
                    onClick={() => router.push("/ecommerce/categories")}
                    className={`${primaryButtonClass} mt-5`}
                  >
                    <Plus size={16} />
                    Create Category
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* TABLE HEADER */}
                <div className="hidden grid-cols-[minmax(0,1fr)_160px_130px] items-center gap-4 border-b border-slate-100 bg-slate-50/80 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 sm:grid">
                  <span>Category</span>
                  <span>Created Date</span>
                  <span className="text-right">Actions</span>
                </div>

                <div className="divide-y divide-slate-100">
                  {filteredCategories.map((category) => (
                    <div
                      key={category._id}
                      className="grid grid-cols-1 items-center gap-3 px-4 py-4 transition hover:bg-slate-50/70 sm:grid-cols-[minmax(0,1fr)_160px_130px] sm:gap-4 sm:px-5"
                    >
                      {/* IMAGE AND NAME */}
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="h-[68px] w-[68px] shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                          {category.image ? (
                            <img
                              src={category.image}
                              alt={category.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-xl font-bold text-slate-400">
                              {String(category.name || "?").charAt(0).toUpperCase()}
                            </div>
                          )}
                        </div>

                        <div className="min-w-0">
                          <h3 className="break-words text-sm font-bold text-slate-900">
                            {category.name}
                          </h3>

                          <p className="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-slate-500">
                            {category.description || "No description"}
                          </p>

                          <span className="mt-1.5 inline-flex rounded-md bg-green-50 px-2 py-1 text-[10px] font-semibold text-green-700 sm:hidden">
                            {formatDate(category.createdAt)}
                          </span>
                        </div>
                      </div>

                      {/* DATE */}
                      <div className="hidden sm:block">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <CalendarDays size={14} />
                          {formatDate(category.createdAt)}
                        </div>
                      </div>

                      {/* ACTIONS */}
                      <div className="flex items-center justify-end gap-1.5 border-t border-slate-100 pt-3 sm:border-0 sm:pt-0">
                        <button
                          type="button"
                          onClick={() => setSelectedCategory(category)}
                          title="View Category"
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-green-50 hover:text-[#0CCB66]"
                        >
                          <Eye size={17} />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            router.push(
                              `/ecommerce/categories?id=${category._id}`
                            )
                          }
                          title="Edit Category"
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-blue-50 hover:text-blue-600"
                        >
                          <Pencil size={17} />
                        </button>

                        <button
                          type="button"
                          onClick={() => setDeleteCategory(category)}
                          title="Delete Category"
                          className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      {/* VIEW CATEGORY MODAL */}
      {selectedCategory && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/50 p-4"
          onClick={() => setSelectedCategory(null)}
        >
          <div
            className="my-auto w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Category Details
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Complete category information
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100"
              >
                <X size={19} />
              </button>
            </div>

            <div className="max-h-[75vh] overflow-y-auto p-5">
              {selectedCategory.image ? (
                <div className="mb-5 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  <img
                    src={selectedCategory.image}
                    alt={selectedCategory.name}
                    className="max-h-[280px] w-full object-contain"
                  />
                </div>
              ) : null}

              <div className="space-y-4">
                <div>
                  <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Category Name
                  </label>

                  <h3 className="mt-1 break-words text-base font-bold text-slate-900">
                    {selectedCategory.name}
                  </h3>
                </div>

                <div>
                  <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Description
                  </label>

                  <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600">
                    {selectedCategory.description || "No description available."}
                  </p>
                </div>

                <div>
                  <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    Created Date
                  </label>

                  <p className="mt-1 text-sm text-slate-600">
                    {formatDate(selectedCategory.createdAt)}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-100 p-4">
              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className={secondaryButtonClass}
              >
                Close
              </button>

              <button
                type="button"
                onClick={() => {
                  const id = selectedCategory._id;
                  setSelectedCategory(null);
                  router.push(`/ecommerce/categories?id=${id}`);
                }}
                className={primaryButtonClass}
              >
                <Pencil size={15} />
                Edit Category
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteCategory && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4"
          onClick={() => !deleting && setDeleteCategory(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-500">
              <AlertTriangle size={27} />
            </div>

            <h2 className="mt-4 text-center text-lg font-bold text-slate-900">
              Delete Category?
            </h2>

            <p className="mt-2 text-center text-sm leading-relaxed text-slate-500">
              Are you sure you want to delete{" "}
              <strong className="text-slate-800">
                {deleteCategory.name}
              </strong>
              ? This action cannot be undone.
            </p>

            <div className="mt-6 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => setDeleteCategory(null)}
                disabled={deleting}
                className={secondaryButtonClass}
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-600 disabled:opacity-50"
              >
                {deleting ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Trash2 size={16} />
                )}

                {deleting ? "Deleting..." : "Yes, Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
