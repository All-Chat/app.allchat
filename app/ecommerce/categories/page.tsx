
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useEffect, useState, ChangeEvent, FormEvent, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import Sidebar from "@/components/Sidebar";
import PageLoader from "@/components/ui/PageLoader";

import {
  ArrowLeft,
  ImagePlus,
  Upload,
  X,
  Save,
  Loader2,
  Tag,
  FileText,
} from "lucide-react";

import { toast } from "react-toastify";

function CategoryFormPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const categoryId = searchParams.get("id");
  const isEditMode = Boolean(categoryId);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const [image, setImage] = useState("");
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);

  const [dragging, setDragging] = useState(false);

  const inputClass =
    "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#0CCB66] focus:ring-4 focus:ring-green-500/10";

  const primaryButtonClass =
    "inline-flex items-center justify-center gap-2 rounded-xl bg-[#0CCB66] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-green-600 disabled:cursor-not-allowed disabled:opacity-50";

  const secondaryButtonClass =
    "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50";

  // FETCH CATEGORY FOR EDITING
  useEffect(() => {
    if (!categoryId) return;

    const fetchCategory = async () => {
      setFetching(true);

      try {
        const response = await fetch(
          `/api/ecommerce/categories/${categoryId}`
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.message || "Unable to load category.");
        }

        setName(data.category.name || "");
        setDescription(data.category.description || "");
        setImage(data.category.image || "");
      } catch (error: any) {
        toast.error(error.message || "Failed to load category.");
      } finally {
        setFetching(false);
      }
    };

    fetchCategory();
  }, [categoryId]);

  // IMAGE UPLOAD
  const handleImage = (file?: File) => {
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Only JPG, PNG and WEBP images are allowed.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image size must not exceed 5 MB.");
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      setImage(String(reader.result));
    };

    reader.onerror = () => {
      toast.error("Unable to read image.");
    };

    reader.readAsDataURL(file);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleImage(event.target.files?.[0]);
    event.target.value = "";
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!name.trim()) {
      toast.error("Please enter category name.");
      return;
    }

    if (!description.trim()) {
      toast.error("Please enter category description.");
      return;
    }

    if (!image) {
      toast.error("Please upload a category image.");
      return;
    }

    setLoading(true);

    try {
      const url = isEditMode
        ? `/api/ecommerce/categories/${categoryId}`
        : "/api/ecommerce/categories";

      const response = await fetch(url, {
        method: isEditMode ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          image,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to save category.");
      }

      toast.success(data.message);

      router.push("/ecommerce/categories/list");
      router.refresh();
    } catch (error: any) {
      toast.error(error.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  if (fetching) {
    return (
      <div className="flex min-h-screen bg-slate-50">
        <Sidebar />
        <main className="flex min-h-screen flex-1 items-center justify-center md:ml-64">
          <Loader2 className="h-9 w-9 animate-spin text-[#0CCB66]" />
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar />

      <main className="min-w-0 flex-1 overflow-x-hidden px-4 py-5 sm:px-6 lg:px-8 md:ml-64">
        <div className="mx-auto w-full max-w-[1100px]">

          {/* HEADER */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => router.push("/ecommerce/categories/list")}
                className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 transition hover:bg-slate-100"
              >
                <ArrowLeft size={19} />
              </button>

              <div>
                <div className="flex items-center gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-green-50 text-[#0CCB66]">
                    <Tag size={21} />
                  </div>

                  <div>
                    <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">
                      {isEditMode ? "Edit Category" : "Create Category"}
                    </h1>

                    <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
                      {isEditMode
                        ? "Update your category information."
                        : "Add a new category to your catalogue."}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">

              {/* CATEGORY DETAILS */}
              <div className="space-y-5 lg:col-span-2">

                <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-6">
                  <div className="mb-5">
                    <h2 className="text-base font-bold text-slate-900">
                      Category Information
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Enter the basic details of your category.
                    </p>
                  </div>

                  <div className="space-y-5">

                    {/* NAME */}
                    <div>
                      <label className="mb-2 block text-sm font-semibold text-slate-700">
                        Category Name <span className="text-red-500">*</span>
                      </label>

                      <div className="relative">
                        <Tag
                          size={17}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                        />

                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Enter category name"
                          maxLength={100}
                          className={`${inputClass} pl-10`}
                          required
                        />
                      </div>

                      <p className="mt-1.5 text-right text-xs text-slate-400">
                        {name.length}/100
                      </p>
                    </div>

                    {/* DESCRIPTION */}
                    <div>
                      <label className="mb-2 block text-sm font-semibold text-slate-700">
                        Category Description <span className="text-red-500">*</span>
                      </label>

                      <div className="relative">
                        <FileText
                          size={17}
                          className="absolute left-3.5 top-4 text-slate-400"
                        />

                        <textarea
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          placeholder="Write a brief description about this category..."
                          rows={6}
                          maxLength={1000}
                          className={`${inputClass} resize-none pl-10`}
                          required
                        />
                      </div>

                      <p className="mt-1.5 text-right text-xs text-slate-400">
                        {description.length}/1000
                      </p>
                    </div>

                  </div>
                </div>

                {/* IMAGE */}
                <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-6">
                  <div className="mb-5">
                    <h2 className="text-base font-bold text-slate-900">
                      Category Image
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Upload an image to represent this category.
                    </p>
                  </div>

                  {!image ? (
                    <label
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragging(false);
                        handleImage(e.dataTransfer.files?.[0]);
                      }}
                      className={`flex min-h-[230px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition ${
                        dragging
                          ? "border-[#0CCB66] bg-green-50"
                          : "border-slate-200 bg-slate-50 hover:border-[#0CCB66] hover:bg-green-50/50"
                      }`}
                    >
                      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-green-50 text-[#0CCB66]">
                        <ImagePlus size={27} />
                      </div>

                      <h3 className="text-sm font-semibold text-slate-800">
                        Upload Category Image
                      </h3>

                      <p className="mt-1 text-xs text-slate-500">
                        Drag and drop or click to browse
                      </p>

                      <p className="mt-2 text-[11px] text-slate-400">
                        JPG, PNG or WEBP · Maximum 5 MB
                      </p>

                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                  ) : (
                    <div className="overflow-hidden rounded-2xl border border-slate-200">
                      <div className="relative flex min-h-[220px] items-center justify-center bg-slate-50 p-4">
                        <img
                          src={image}
                          alt="Category preview"
                          className="max-h-[280px] max-w-full rounded-xl object-contain"
                        />

                        <button
                          type="button"
                          onClick={() => setImage("")}
                          className="absolute right-3 top-3 rounded-lg bg-white p-2 text-red-500 shadow-sm transition hover:bg-red-50"
                          title="Remove image"
                        >
                          <X size={17} />
                        </button>
                      </div>

                      <label className="flex cursor-pointer items-center justify-center gap-2 border-t border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-[#0CCB66] transition hover:bg-green-50">
                        <Upload size={16} />
                        Change Image

                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT PREVIEW */}
              <div className="space-y-5">
                <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                  <h2 className="mb-4 text-base font-bold text-slate-900">
                    Category Preview
                  </h2>

                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <div className="flex aspect-square items-center justify-center bg-slate-50">
                      {image ? (
                        <img
                          src={image}
                          alt="Preview"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ImagePlus size={40} className="text-slate-300" />
                      )}
                    </div>

                    <div className="p-4">
                      <h3 className="break-words text-sm font-bold text-slate-900">
                        {name || "Category Name"}
                      </h3>

                      <p className="mt-2 line-clamp-4 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-500">
                        {description || "Category description will appear here."}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-green-100 bg-green-50/70 p-4">
                  <div className="flex items-start gap-3">
                    <div className="rounded-lg bg-white p-2 text-[#0CCB66]">
                      <ImagePlus size={18} />
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold text-slate-800">
                        Image Guidelines
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Use a clear, high-quality image that represents your
                        category. Supported formats are JPG, PNG and WEBP.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ACTION BUTTONS */}
            <div className="mt-6 flex flex-wrap justify-end gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
              <button
                type="button"
                onClick={() => router.push("/ecommerce/categories/list")}
                className={secondaryButtonClass}
                disabled={loading}
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={loading}
                className={primaryButtonClass}
              >
                {loading ? (
                  <Loader2 size={17} className="animate-spin" />
                ) : (
                  <Save size={17} />
                )}

                {loading
                  ? "Saving..."
                  : isEditMode
                    ? "Update Category"
                    : "Save Category"}
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}

// useSearchParams() needs a Suspense boundary for production builds
export default function CategoryFormPage() {
  return (
    <Suspense fallback={<PageLoader />}>
      <CategoryFormPageInner />
    </Suspense>
  );
}
