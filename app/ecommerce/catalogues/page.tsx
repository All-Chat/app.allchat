/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/immutability */
/* eslint-disable react-hooks/set-state-in-effect */

'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  ImagePlus,
  Search,
  X,
  Package,
  Save,
  Loader2,
  ChevronDown,
} from 'lucide-react'
import Sidebar from '@/components/Sidebar'

type Product = {
  _id: string
  name: string
  description?: string
  price?: number
  currency?: string
  sku?: string
  imageUrl?: string
  images?: Array<{
    data?: string
    url?: string
    mimeType?: string
  }>
}

type Catalogue = {
  _id: string
  name: string
  description?: string
  slug?: string
  status: 'DRAFT' | 'PUBLISHED'
  productIds?: Array<string | { _id: string }>
}

const GREEN = '#0CCB66'

function getId(value: any): string {
  return String(value?._id || value || '')
}

function getProductImage(product: Product): string {
  if (product.imageUrl) return product.imageUrl

  const firstImage = product.images?.[0]

  return firstImage?.data || firstImage?.url || ''
}

export default function CatalogueFormPage() {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [catalogueId, setCatalogueId] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  const [products, setProducts] = useState<Product[]>([])
  const [selectedProducts, setSelectedProducts] = useState<Product[]>([])

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [slug, setSlug] = useState('')
  const [status, setStatus] = useState<'DRAFT' | 'PUBLISHED'>('DRAFT')

  const [coverImage, setCoverImage] = useState<File | null>(null)
  const [coverPreview, setCoverPreview] = useState('')
  const [removeCoverImage, setRemoveCoverImage] = useState(false)

  const [search, setSearch] = useState('')
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    setCatalogueId(params.get('id') || '')
  }, [])

  useEffect(() => {
    loadProducts()
  }, [])

  useEffect(() => {
    if (catalogueId) {
      loadCatalogue(catalogueId)
    }
  }, [catalogueId])

  useEffect(() => {
    return () => {
      if (coverPreview.startsWith('blob:')) {
        URL.revokeObjectURL(coverPreview)
      }
    }
  }, [coverPreview])

  async function loadProducts() {
    try {
      const response = await fetch('/api/ecommerce/products', {
        cache: 'no-store',
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Unable to load products.')
      }

      setProducts(Array.isArray(result.products) ? result.products : [])
    } catch (err: any) {
      setError(err.message || 'Unable to load products.')
    }
  }

  async function loadCatalogue(id: string) {
    try {
      setLoading(true)

      const response = await fetch(`/api/ecommerce/catalogues/${id}`, {
        cache: 'no-store',
      })

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Unable to load catalogue.')
      }

      const catalogue: Catalogue = result.catalogue

      setName(catalogue.name || '')
      setDescription(catalogue.description || '')
      setSlug(catalogue.slug || '')
      setStatus(catalogue.status || 'DRAFT')

      const ids = (catalogue.productIds || []).map(getId)

      // Product data is loaded separately from the existing Product API.
      const currentProductsResponse = await fetch('/api/ecommerce/products', {
        cache: 'no-store',
      })

      const currentProductsResult = await currentProductsResponse.json()
      const allProducts: Product[] = currentProductsResult.products || []

      setProducts(allProducts)
      setSelectedProducts(
        allProducts.filter((product) => ids.includes(product._id)),
      )

      setCoverPreview(`/api/ecommerce/catalogues/${id}/image`)
    } catch (err: any) {
      setError(err.message || 'Unable to load catalogue.')
    } finally {
      setLoading(false)
    }
  }

  const filteredProducts = useMemo(() => {
    const selectedIds = new Set(selectedProducts.map((p) => p._id))

    return products.filter((product) => {
      const matchesSearch = product.name
        .toLowerCase()
        .includes(search.toLowerCase())

      return matchesSearch && !selectedIds.has(product._id)
    })
  }, [products, selectedProducts, search])

  function addProduct(product: Product) {
    setSelectedProducts((previous) => {
      if (previous.some((item) => item._id === product._id)) {
        return previous
      }

      return [...previous, product]
    })

    setSearch('')
    setDropdownOpen(false)
  }

  function removeProduct(productId: string) {
    setSelectedProducts((previous) =>
      previous.filter((product) => product._id !== productId),
    )
  }

  function handleCoverChange(file?: File) {
    if (!file) return

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']

    if (!allowedTypes.includes(file.type)) {
      setError('Only JPG, PNG, and WebP images are supported.')
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Cover image must be 5 MB or smaller.')
      return
    }

    setError('')
    setCoverImage(file)
    setRemoveCoverImage(false)
    setCoverPreview(URL.createObjectURL(file))
  }

  function makeSlug(value: string) {
    return value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    if (!name.trim()) {
      setError('Please enter a catalogue name.')
      return
    }

    if (selectedProducts.length === 0) {
      setError('Please select at least one product.')
      return
    }

    try {
      setSaving(true)

      const formData = new FormData()

      formData.append('name', name.trim())
      formData.append('description', description.trim())
      formData.append('slug', slug.trim() || makeSlug(name))
      formData.append('status', status)

      formData.append(
        'productIds',
        JSON.stringify(selectedProducts.map((product) => product._id)),
      )

      if (coverImage) {
        formData.append('coverImage', coverImage)
      }

      if (removeCoverImage) {
        formData.append('removeCoverImage', 'true')
      }

      const isEditing = Boolean(catalogueId)

      const response = await fetch(
        isEditing
          ? `/api/ecommerce/catalogues/${catalogueId}`
          : '/api/ecommerce/catalogues',
        {
          method: isEditing ? 'PUT' : 'POST',
          body: formData,
        },
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Unable to save catalogue.')
      }

      alert(
        isEditing
          ? 'Catalogue updated successfully.'
          : 'Catalogue created successfully.',
      )

      router.push('/ecommerce/catalogues/list')
      router.refresh()
    } catch (err: any) {
      setError(err.message || 'Unable to save catalogue.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f9f8]">
      <Sidebar />

      <main className="min-h-screen px-4 py-6 md:ml-64 md:px-8">
        <div className="mx-auto max-w-6xl">
          <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Link
                href="/ecommerce/catalogues/list"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
              >
                <ArrowLeft size={19} />
              </Link>

              <div>
                <h1 className="text-2xl font-bold text-gray-900">
                  {catalogueId ? 'Edit Catalogue' : 'Create Catalogue'}
                </h1>
                <p className="mt-1 text-sm text-gray-500">
                  Organise your products into a WhatsApp catalogue.
                </p>
              </div>
            </div>

            <Link
              href="/ecommerce/catalogues/list"
              className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              View Catalogues
            </Link>
          </div>

          {error && (
            <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex min-h-64 items-center justify-center">
              <Loader2 className="animate-spin text-[#0CCB66]" size={32} />
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <div className="space-y-6 lg:col-span-2">
                  <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <h2 className="mb-5 text-base font-bold text-gray-900">
                      Catalogue Details
                    </h2>

                    <div className="space-y-5">
                      <div>
                        <label className="mb-2 block text-sm font-semibold text-gray-700">
                          Catalogue Name *
                        </label>
                        <input
                          value={name}
                          onChange={(e) => {
                            setName(e.target.value)
                            if (!slug) setSlug(makeSlug(e.target.value))
                          }}
                          placeholder="e.g. Summer Collection"
                          className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-[#0CCB66] focus:ring-2 focus:ring-[#0CCB66]/10"
                          required
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-sm font-semibold text-gray-700">
                          Short Description
                        </label>
                        <textarea
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          placeholder="Write a short description about this catalogue..."
                          rows={4}
                          className="w-full resize-none rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-[#0CCB66] focus:ring-2 focus:ring-[#0CCB66]/10"
                        />
                      </div>

                      <div>
                        <label className="mb-2 block text-sm font-semibold text-gray-700">
                          Catalogue Slug
                        </label>
                        <input
                          value={slug}
                          onChange={(e) => setSlug(makeSlug(e.target.value))}
                          placeholder="summer-collection"
                          className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-[#0CCB66]"
                        />
                        <p className="mt-1 text-xs text-gray-400">
                          A URL-friendly identifier for your catalogue.
                        </p>
                      </div>
                    </div>
                  </section>

                  <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <div className="mb-5 flex items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-gray-900">
                          Select Products
                        </h2>
                        <p className="mt-1 text-xs text-gray-500">
                          Search and add products to this catalogue.
                        </p>
                      </div>

                      <span className="rounded-full bg-[#e9fff3] px-3 py-1 text-xs font-bold text-[#079b4d]">
                        {selectedProducts.length} Selected
                      </span>
                    </div>

                    <div className="relative">
                      <div className="flex items-center gap-2 rounded-xl border border-gray-200 px-4 focus-within:border-[#0CCB66]">
                        <Search size={18} className="text-gray-400" />
                        <input
                          value={search}
                          onChange={(e) => {
                            setSearch(e.target.value)
                            setDropdownOpen(true)
                          }}
                          onFocus={() => setDropdownOpen(true)}
                          placeholder="Search products by name..."
                          className="w-full py-3 text-sm outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setDropdownOpen(!dropdownOpen)}
                          className="text-gray-400"
                        >
                          <ChevronDown size={18} />
                        </button>
                      </div>

                      {dropdownOpen && (
                        <div className="absolute z-20 mt-2 max-h-64 w-full overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-xl">
                          {filteredProducts.length === 0 ? (
                            <div className="px-4 py-6 text-center text-sm text-gray-500">
                              {products.length === 0
                                ? 'No products available.'
                                : 'No matching products found.'}
                            </div>
                          ) : (
                            filteredProducts.map((product) => (
                              <button
                                type="button"
                                key={product._id}
                                onClick={() => addProduct(product)}
                                className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-3 text-left last:border-0 hover:bg-[#f2fff7]"
                              >
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100">
                                  {getProductImage(product) ? (
                                    <img
                                      src={getProductImage(product)}
                                      alt={product.name}
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <Package
                                      size={20}
                                      className="text-gray-400"
                                    />
                                  )}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-semibold text-gray-800">
                                    {product.name}
                                  </p>
                                  <p className="text-xs text-gray-500">
                                    {product.sku || 'No SKU'}
                                  </p>
                                </div>

                                <span className="text-sm font-semibold text-[#079b4d]">
                                  + Add
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mt-5">
                      <h3 className="mb-3 text-sm font-semibold text-gray-700">
                        Selected Products
                      </h3>

                      {selectedProducts.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-gray-300 px-4 py-10 text-center">
                          <Package
                            size={30}
                            className="mx-auto mb-2 text-gray-300"
                          />
                          <p className="text-sm font-medium text-gray-600">
                            No products selected yet
                          </p>
                          <p className="mt-1 text-xs text-gray-400">
                            Search above to add products.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {selectedProducts.map((product) => (
                            <div
                              key={product._id}
                              className="flex items-center gap-3 rounded-xl border border-gray-100 p-3"
                            >
                              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100">
                                {getProductImage(product) ? (
                                  <img
                                    src={getProductImage(product)}
                                    alt={product.name}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <Package
                                    size={22}
                                    className="text-gray-400"
                                  />
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-gray-800">
                                  {product.name}
                                </p>
                                <p className="mt-1 text-xs text-gray-500">
                                  {product.sku || 'No SKU'}
                                </p>
                                {typeof product.price === 'number' && (
                                  <p className="mt-1 text-xs font-semibold text-gray-700">
                                    {product.currency || 'INR'}{' '}
                                    {product.price.toLocaleString()}
                                  </p>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => removeProduct(product._id)}
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-red-500 hover:bg-red-50"
                                title="Remove product"
                              >
                                <X size={18} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                </div>

                <div className="space-y-6">
                  <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <h2 className="mb-4 text-base font-bold text-gray-900">
                      Cover Image
                    </h2>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) =>
                        handleCoverChange(e.target.files?.[0])
                      }
                    />

                    {coverPreview && !removeCoverImage ? (
                      <div className="relative overflow-hidden rounded-xl border border-gray-200">
                        <img
                          src={coverPreview}
                          alt="Catalogue cover"
                          className="h-48 w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setCoverImage(null)
                            setCoverPreview('')
                            setRemoveCoverImage(true)
                            if (fileInputRef.current) {
                              fileInputRef.current.value = ''
                            }
                          }}
                          className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white text-red-500 shadow"
                        >
                          <X size={17} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300 px-4 py-10 text-center hover:border-[#0CCB66] hover:bg-[#f5fff9]"
                      >
                        <ImagePlus
                          size={32}
                          className="mb-3 text-[#0CCB66]"
                        />
                        <span className="text-sm font-semibold text-gray-700">
                          Upload Cover Image
                        </span>
                        <span className="mt-1 text-xs text-gray-400">
                          JPG, PNG or WebP · Max 5 MB
                        </span>
                      </button>
                    )}

                    {coverPreview && !removeCoverImage && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="mt-3 w-full rounded-lg border border-gray-200 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50"
                      >
                        Change Image
                      </button>
                    )}
                  </section>

                  <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <h2 className="mb-4 text-base font-bold text-gray-900">
                      Catalogue Status
                    </h2>

                    <div className="space-y-3">
                      <label
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${
                          status === 'DRAFT'
                            ? 'border-[#0CCB66] bg-[#f2fff7]'
                            : 'border-gray-200'
                        }`}
                      >
                        <input
                          type="radio"
                          name="status"
                          value="DRAFT"
                          checked={status === 'DRAFT'}
                          onChange={() => setStatus('DRAFT')}
                          className="mt-1 accent-[#0CCB66]"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-gray-800">
                            Draft
                          </span>
                          <span className="mt-1 block text-xs text-gray-500">
                            Save without publishing.
                          </span>
                        </span>
                      </label>

                      <label
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${
                          status === 'PUBLISHED'
                            ? 'border-[#0CCB66] bg-[#f2fff7]'
                            : 'border-gray-200'
                        }`}
                      >
                        <input
                          type="radio"
                          name="status"
                          value="PUBLISHED"
                          checked={status === 'PUBLISHED'}
                          onChange={() => setStatus('PUBLISHED')}
                          className="mt-1 accent-[#0CCB66]"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-gray-800">
                            Published
                          </span>
                          <span className="mt-1 block text-xs text-gray-500">
                            Mark this catalogue as published.
                          </span>
                        </span>
                      </label>
                    </div>
                  </section>

                  <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <div className="mb-4 flex items-center justify-between">
                      <span className="text-sm text-gray-500">
                        Selected Products
                      </span>
                      <span className="text-xl font-bold text-gray-900">
                        {selectedProducts.length}
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={saving}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0CCB66] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#08b45a] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {saving ? (
                        <Loader2 size={18} className="animate-spin" />
                      ) : (
                        <Save size={18} />
                      )}
                      {saving
                        ? 'Saving...'
                        : catalogueId
                          ? 'Update Catalogue'
                          : 'Create Catalogue'}
                    </button>

                    <Link
                      href="/ecommerce/catalogues/list"
                      className="mt-3 block w-full rounded-xl border border-gray-200 px-4 py-3 text-center text-sm font-semibold text-gray-600 hover:bg-gray-50"
                    >
                      Cancel
                    </Link>
                  </section>
                </div>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}
