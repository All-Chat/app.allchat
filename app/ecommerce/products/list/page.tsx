/* eslint-disable react-hooks/set-state-in-effect */

/* eslint-disable @next/next/no-img-element */
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import MetaSyncButton from '@/components/ecommerce/MetaSyncButton'
import { useRouter } from 'next/navigation'
import Sidebar from '@/components/Sidebar'
import {
  Search,
  Plus,
  Eye,
  Pencil,
  Trash2,
  Package,
  RefreshCw,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Image as ImageIcon,
  ChevronLeft,
  ChevronRight,
  Tag,
  Boxes,
  Truck,
  Globe,
} from 'lucide-react'

type Category = {
  _id: string
  name: string
  status?: string
}

type ProductImage = {
  _id?: string
  url?: string | null
  alt?: string
}

type ProductOption = {
  name: string
  values: string[]
}

type ProductVariant = {
  _id?: string
  title?: string
  sku?: string
  barcode?: string
  price?: number
  compareAtPrice?: number
  costPerItem?: number
  quantity?: number
  inventoryQuantity?: number
  options?: Record<string, string>
}

type Specification = {
  name: string
  value: string
}

type Product = {
  _id: string
  name: string
  description?: string
  categoryId: string | Category | null
  price: number
  compareAtPrice?: number
  costPerItem?: number
  currency: string
  sku?: string
  barcode?: string
  status: string
  vendor?: string
  productType?: string
  handle?: string
  tags?: string[]
  imageUrl?: string | null
  images?: ProductImage[]
  quantity?: number
  inventoryQuantity?: number
  trackInventory?: boolean
  continueSellingWhenOutOfStock?: boolean
  hasVariants?: boolean
  options?: ProductOption[]
  variants?: ProductVariant[]
  specifications?: Specification[]
  taxable?: boolean
  physicalProduct?: boolean
  weight?: number
  weightUnit?: string
  countryOfOrigin?: string
  hsCode?: string
  material?: string
  careInstructions?: string
  seoTitle?: string
  seoDescription?: string
  metaDescription?: string
  createdAt?: string
  updatedAt?: string
}

type ModalType = 'view' | 'delete' | null

function getCategoryId(value: Product['categoryId']): string {
  if (typeof value === 'string') return value
  return value?._id || ''
}

function getCategoryName(
  value: Product['categoryId'],
  categories: Category[],
): string {
  if (!value) return 'Uncategorized'

  if (typeof value !== 'string') {
    return value.name || 'Uncategorized'
  }

  return (
    categories.find((category) => category._id === value)?.name ||
    'Uncategorized'
  )
}

function formatPrice(price: number | undefined, currency: string) {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: 2,
    }).format(Number(price ?? 0))
  } catch {
    return `${currency || 'INR'} ${Number(price ?? 0).toFixed(2)}`
  }
}

function displayValue(value: unknown, fallback = '—') {
  if (value === null || value === undefined || value === '') {
    return fallback
  }

  if (typeof value === 'boolean') return value ? 'Yes' : 'No'

  return String(value)
}

function getProductImages(product: Product): ProductImage[] {
  const images = Array.isArray(product.images)
    ? product.images
        .map((image, index) => ({
          ...image,
          url:
            image?.url ||
            `/api/ecommerce/products/${product._id}/image?index=${index}`,
        }))
        .filter((image) => Boolean(image.url))
    : []

  if (images.length > 0) return images

  if (product.imageUrl) {
    return [{ url: product.imageUrl, alt: product.name }]
  }

  return []
}

function getStatusClass(status: string) {
  switch (String(status || '').toUpperCase()) {
    case 'ACTIVE':
      return 'border border-emerald-200 bg-emerald-50 text-emerald-700'
    case 'INACTIVE':
      return 'border border-slate-200 bg-slate-100 text-slate-600'
    case 'DRAFT':
      return 'border border-amber-200 bg-amber-50 text-amber-700'
    case 'ARCHIVED':
      return 'border border-purple-200 bg-purple-50 text-purple-700'
    default:
      return 'border border-slate-200 bg-slate-100 text-slate-600'
  }
}

function formatDate(value?: string) {
  if (!value) return '—'

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function InfoItem({
  label,
  value,
}: {
  label: string
  value: unknown
}) {
  const text =
    value === null || value === undefined || value === ''
      ? '—'
      : typeof value === 'boolean'
        ? value
          ? 'Yes'
          : 'No'
        : String(value)

  return (
    <div className="min-w-0 rounded-xl border border-emerald-100 bg-emerald-50/30 p-3">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 break-words text-sm font-semibold text-slate-800">
        {text}
      </p>
    </div>
  )
}

export default function ProductListPage() {
  const router = useRouter()

  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [categoryFilter, setCategoryFilter] = useState('ALL')

  const [selected, setSelected] = useState<Product | null>(null)
  const [modal, setModal] = useState<ModalType>(null)
  const [imageIndex, setImageIndex] = useState(0)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const [productResponse, categoryResponse] = await Promise.all([
        fetch('/api/ecommerce/products', { cache: 'no-store' }),
        fetch('/api/ecommerce/categories', { cache: 'no-store' }),
      ])

      const productResult = await productResponse.json()
      const categoryResult = await categoryResponse.json()

      if (!productResponse.ok || !productResult.success) {
        throw new Error(
          productResult.message || 'Could not load products.',
        )
      }

      setProducts(
        Array.isArray(productResult.products)
          ? productResult.products
          : [],
      )

      if (categoryResponse.ok && categoryResult.success) {
        setCategories(
          Array.isArray(categoryResult.categories)
            ? categoryResult.categories
            : [],
        )
      } else {
        setCategories([])
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load products.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  // Live state from Meta (which catalogues exist there, which products are in them)
  const [metaState, setMetaState] = useState<{ catalogues?: Record<string, { onMeta: boolean; productCount?: number }>; products?: Record<string, string[]> } | null>(null)
  const loadMetaState = useCallback(async () => {
    try {
      const r = await fetch('/api/ecommerce/meta/status', { cache: 'no-store' })
      const d = await r.json()
      setMetaState(d?.success ? d : null)
    } catch {
      setMetaState(null)
    }
  }, [])
  useEffect(() => {
    void loadMetaState()
  }, [loadMetaState, products.length])

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase()

    return products.filter((product) => {
      const categoryName = getCategoryName(
        product.categoryId,
        categories,
      )

      const matchesSearch =
        !term ||
        (product.name || '').toLowerCase().includes(term) ||
        (product.sku || '').toLowerCase().includes(term) ||
        (product.barcode || '').toLowerCase().includes(term) ||
        categoryName.toLowerCase().includes(term) ||
        (product.vendor || '').toLowerCase().includes(term) ||
        (product.productType || '').toLowerCase().includes(term) ||
        (product.tags || []).some((tag) =>
          tag.toLowerCase().includes(term),
        )

      const matchesStatus =
        statusFilter === 'ALL' ||
        String(product.status).toUpperCase() === statusFilter

      const matchesCategory =
        categoryFilter === 'ALL' ||
        getCategoryId(product.categoryId) === categoryFilter

      return matchesSearch && matchesStatus && matchesCategory
    })
  }, [products, categories, search, statusFilter, categoryFilter])

  const activeCount = products.filter(
    (product) =>
      String(product.status).toUpperCase() === 'ACTIVE',
  ).length

  const inactiveCount = products.filter(
    (product) =>
      String(product.status).toUpperCase() === 'INACTIVE',
  ).length

  function openView(product: Product) {
    setSelected(product)
    setImageIndex(0)
    setModal('view')
    setError('')
  }

  function openDelete(product: Product) {
    setSelected(product)
    setModal('delete')
    setError('')
  }

  function openEdit(product: Product) {
    router.push(
      `/ecommerce/products?id=${encodeURIComponent(product._id)}`,
    )
  }

  function closeModal() {
    if (busy) return

    setModal(null)
    setSelected(null)
    setImageIndex(0)
    setError('')
  }

  async function deleteProduct() {
    if (!selected) return

    setBusy(true)
    setError('')
    setNotice('')

    try {
      const response = await fetch(
        `/api/ecommerce/products/${encodeURIComponent(selected._id)}`,
        { method: 'DELETE' },
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || 'Could not delete product.',
        )
      }

      setProducts((current) =>
        current.filter((product) => product._id !== selected._id),
      )

      setNotice('Product deleted successfully.')
      setModal(null)
      setSelected(null)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not delete product.',
      )
    } finally {
      setBusy(false)
    }
  }

  const selectedImages = selected
    ? getProductImages(selected)
    : []

  const currentImage = selectedImages[imageIndex]

  const inputClass =
    'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#0CCB66] focus:ring-4 focus:ring-[#0CCB66]/10'

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#f1fff6] via-slate-50 to-white text-slate-900">
      <Sidebar />

      <main className="min-h-screen min-w-0 md:ml-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">

          {/* Page header */}
          <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
                <Package size={16} />
                WhatsApp Commerce
              </div>

              <h1 className="text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
                Products
              </h1>

              <p className="mt-2 text-sm leading-6 text-slate-500">
                Manage your catalog, product images, pricing, inventory,
                and availability.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <MetaSyncButton onDone={() => { void loadData(); void loadMetaState() }} />
              <button
                type="button"
                onClick={() => void loadData()}
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-emerald-50 disabled:opacity-50"
              >
                <RefreshCw
                  size={16}
                  className={loading ? 'animate-spin' : ''}
                />
                Refresh
              </button>

              <button
                type="button"
                onClick={() => router.push('/ecommerce/products')}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0CCB66] px-4 py-2.5 text-sm font-bold text-white shadow-sm shadow-emerald-200 transition hover:bg-[#08b85b]"
              >
                <Plus size={17} />
                Add Product
              </button>
            </div>
          </div>

          {error && !modal && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
              <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
              <span>{notice}</span>

              <button
                type="button"
                onClick={() => setNotice('')}
                className="ml-auto rounded p-1 hover:bg-emerald-100"
                aria-label="Dismiss notification"
              >
                <X size={15} />
              </button>
            </div>
          )}

          {/* Summary cards */}
          <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-500">
                  Total products
                </p>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <Package size={19} />
                </span>
              </div>
              <p className="mt-3 text-3xl font-extrabold text-slate-950">
                {products.length}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Products in your catalog
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-500">
                  Active products
                </p>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0CCB66]/10 text-emerald-700">
                  <CheckCircle2 size={19} />
                </span>
              </div>
              <p className="mt-3 text-3xl font-extrabold text-emerald-600">
                {activeCount}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Available products
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-500">
                  Inactive products
                </p>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                  <Boxes size={19} />
                </span>
              </div>
              <p className="mt-3 text-3xl font-extrabold text-slate-600">
                {inactiveCount}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Currently inactive
              </p>
            </div>
          </div>

          {/* Products table */}
          <section className="overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-sm">

            <div className="flex flex-col gap-4 border-b border-emerald-50 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-950">
                  All Products
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {filteredProducts.length} product
                  {filteredProducts.length === 1 ? '' : 's'} found
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex">
                <div className="relative">
                  <Search
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search name, SKU, barcode..."
                    className={`${inputClass} pl-9 sm:w-64`}
                  />
                </div>

                <select
                  value={categoryFilter}
                  onChange={(event) =>
                    setCategoryFilter(event.target.value)
                  }
                  className={inputClass}
                  aria-label="Filter by category"
                >
                  <option value="ALL">All categories</option>
                  {categories.map((category) => (
                    <option key={category._id} value={category._id}>
                      {category.name}
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  className={inputClass}
                  aria-label="Filter by status"
                >
                  <option value="ALL">All statuses</option>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                  <option value="DRAFT">Draft</option>
                  <option value="ARCHIVED">Archived</option>
                </select>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center gap-3 py-20 text-sm font-medium text-slate-500">
                <Loader2
                  size={20}
                  className="animate-spin text-[#0CCB66]"
                />
                Loading products...
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="px-5 py-16 text-center">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <Package size={25} />
                </div>

                <h3 className="font-bold text-slate-900">
                  {products.length
                    ? 'No matching products'
                    : 'No products yet'}
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  {products.length
                    ? 'Try changing your search or filters.'
                    : 'Add your first product to start building your catalog.'}
                </p>

                {!products.length && (
                  <button
                    type="button"
                    onClick={() => router.push('/ecommerce/products')}
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#0CCB66] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#08b85b]"
                  >
                    <Plus size={16} />
                    Add Product
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[950px] text-left text-sm">
                  <thead className="bg-emerald-50/60 text-xs font-bold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-4">Product</th>
                      <th className="px-5 py-4">Category</th>
                      <th className="px-5 py-4">SKU</th>
                      <th className="px-5 py-4">Price</th>
                      <th className="px-5 py-4">Inventory</th>
                      <th className="px-5 py-4">Status</th>
                      <th className="px-5 py-4 text-right">Actions</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-slate-100">
                    {filteredProducts.map((product) => {
                      const images = getProductImages(product)
                      const inventory = Number(
                        product.inventoryQuantity ??
                          product.quantity ??
                          0,
                      )

                      return (
                        <tr
                          key={product._id}
                          className="transition hover:bg-emerald-50/30"
                        >
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-3">
                              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-emerald-100 bg-emerald-50/40">
                                {images[0]?.url ? (
                                  <img
                                    src={images[0].url}
                                    alt={images[0].alt || product.name}
                                    loading="lazy"
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <ImageIcon
                                    size={21}
                                    className="text-emerald-300"
                                  />
                                )}
                              </div>

                              <div className="min-w-0">
                                <p className="max-w-xs truncate font-bold text-slate-900">
                                  {product.name}
                                </p>

                                {metaState && Object.keys(metaState.catalogues || {}).length > 0 && (
                                  metaState.products?.[product._id]?.length ? (
                                    <span
                                      title={`Live on Meta in: ${metaState.products[product._id].join(', ')}`}
                                      className="mt-1 inline-flex max-w-xs truncate rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700"
                                    >
                                      On Meta · {metaState.products[product._id].join(', ')}
                                    </span>
                                  ) : (
                                    <span className="mt-1 inline-flex rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                                      Not on Meta
                                    </span>
                                  )
                                )}

                                <p className="mt-1 max-w-xs truncate text-xs text-slate-500">
                                  {product.vendor ||
                                    product.productType ||
                                    product.description ||
                                    'No additional details'}
                                </p>

                                {images.length > 1 && (
                                  <p className="mt-1 text-xs font-medium text-emerald-700">
                                    {images.length} images
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="px-5 py-4 text-slate-600">
                            {getCategoryName(product.categoryId, categories)}
                          </td>

                          <td className="px-5 py-4 text-slate-500">
                            {product.sku || '—'}
                          </td>

                          <td className="px-5 py-4">
                            <div className="font-bold text-slate-800">
                              {formatPrice(product.price, product.currency)}
                            </div>

                            {Number(product.compareAtPrice) >
                              Number(product.price) && (
                              <div className="mt-1 text-xs text-slate-400 line-through">
                                {formatPrice(
                                  product.compareAtPrice,
                                  product.currency,
                                )}
                              </div>
                            )}
                          </td>

                          <td className="px-5 py-4">
                            {product.trackInventory === false ? (
                              <span className="text-slate-500">
                                Not tracked
                              </span>
                            ) : (
                              <span
                                className={
                                  inventory <= 0
                                    ? 'font-semibold text-red-600'
                                    : inventory <= 5
                                      ? 'font-semibold text-amber-600'
                                      : 'font-medium text-slate-700'
                                }
                              >
                                {inventory} in stock
                              </span>
                            )}
                          </td>

                          <td className="px-5 py-4">
                            <span
                              className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${getStatusClass(product.status)}`}
                            >
                              {product.status || 'INACTIVE'}
                            </span>
                          </td>

                          <td className="px-5 py-4">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                title="View product"
                                onClick={() => openView(product)}
                                className="rounded-lg p-2 text-slate-500 transition hover:bg-emerald-50 hover:text-emerald-700"
                              >
                                <Eye size={17} />
                              </button>

                              <button
                                type="button"
                                title="Edit product"
                                onClick={() => openEdit(product)}
                                className="rounded-lg p-2 text-slate-500 transition hover:bg-emerald-50 hover:text-emerald-700"
                              >
                                <Pencil size={16} />
                              </button>

                              <button
                                type="button"
                                title="Delete product"
                                onClick={() => openDelete(product)}
                                className="rounded-lg p-2 text-slate-500 transition hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Product details modal */}
      {modal === 'view' && selected && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/55 p-3 backdrop-blur-sm sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal()
          }}
        >
          <div className="my-auto max-h-[94vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-emerald-100 bg-white shadow-2xl">

            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-emerald-100 bg-white px-5 py-4 sm:px-7">
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-wide text-emerald-700">
                  Product information
                </div>
                <h2 className="mt-1 font-bold text-slate-950">
                  Product Details
                </h2>
                <p className="mt-1 truncate text-xs text-slate-500">
                  {selected.name}
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-emerald-50 hover:text-emerald-700"
                aria-label="Close product details"
              >
                <X size={19} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-6 p-5 sm:p-7 lg:grid-cols-2">

              {/* Image gallery */}
              <section>
                <div className="relative flex min-h-[280px] items-center justify-center overflow-hidden rounded-2xl border border-emerald-100 bg-emerald-50/30 sm:min-h-[390px]">
                  {currentImage?.url ? (
                    <img
                      src={currentImage.url}
                      alt={currentImage.alt || selected.name}
                      className="max-h-[390px] w-full object-contain"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-3 text-emerald-200">
                      <ImageIcon size={56} strokeWidth={1.2} />
                      <span className="text-sm text-slate-400">
                        No product image
                      </span>
                    </div>
                  )}

                  {selectedImages.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setImageIndex((index) =>
                            index === 0
                              ? selectedImages.length - 1
                              : index - 1,
                          )
                        }
                        aria-label="Previous image"
                        className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-emerald-100 bg-white text-slate-700 shadow-sm hover:bg-emerald-50"
                      >
                        <ChevronLeft size={20} />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setImageIndex(
                            (index) =>
                              (index + 1) % selectedImages.length,
                          )
                        }
                        aria-label="Next image"
                        className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-emerald-100 bg-white text-slate-700 shadow-sm hover:bg-emerald-50"
                      >
                        <ChevronRight size={20} />
                      </button>

                      <span className="absolute bottom-3 right-3 rounded-full bg-slate-950/70 px-3 py-1 text-xs font-medium text-white">
                        {imageIndex + 1} / {selectedImages.length}
                      </span>
                    </>
                  )}
                </div>

                {selectedImages.length > 1 && (
                  <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
                    {selectedImages.map((image, index) => (
                      <button
                        type="button"
                        key={`${image._id || image.url}-${index}`}
                        onClick={() => setImageIndex(index)}
                        className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 bg-emerald-50 ${
                          index === imageIndex
                            ? 'border-[#0CCB66]'
                            : 'border-slate-100 hover:border-emerald-300'
                        }`}
                        aria-label={`Show image ${index + 1}`}
                      >
                        <img
                          src={image.url || ''}
                          alt={image.alt || `${selected.name} ${index + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}

                <div className="mt-5 rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/70 to-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                        Product price
                      </p>
                      <p className="mt-1 text-2xl font-extrabold text-slate-950">
                        {formatPrice(selected.price, selected.currency)}
                      </p>
                    </div>

                    <span
                      className={`inline-flex rounded-full px-3 py-1.5 text-xs font-bold ${getStatusClass(selected.status)}`}
                    >
                      {selected.status}
                    </span>
                  </div>

                  {Number(selected.compareAtPrice) >
                    Number(selected.price) && (
                    <p className="mt-2 text-sm text-slate-500">
                      Compare-at price:{' '}
                      <span className="line-through">
                        {formatPrice(
                          selected.compareAtPrice,
                          selected.currency,
                        )}
                      </span>
                    </p>
                  )}

                  {Number(selected.costPerItem) > 0 && (
                    <p className="mt-1 text-sm text-slate-500">
                      Cost per item:{' '}
                      {formatPrice(
                        selected.costPerItem,
                        selected.currency,
                      )}
                    </p>
                  )}
                </div>
              </section>

              {/* Product information */}
              <section className="min-w-0 space-y-5">
                <div>
                  <div className="flex flex-wrap gap-2">
                    {selected.vendor && (
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                        {selected.vendor}
                      </span>
                    )}

                    {selected.productType && (
                      <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                        {selected.productType}
                      </span>
                    )}
                  </div>

                  <h3 className="mt-3 break-words text-2xl font-extrabold text-slate-950">
                    {selected.name}
                  </h3>

                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                    {selected.description || 'No description provided.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <InfoItem
                    label="Category"
                    value={getCategoryName(selected.categoryId, categories)}
                  />
                  <InfoItem label="SKU" value={selected.sku} />
                  <InfoItem label="Barcode" value={selected.barcode} />
                  <InfoItem label="Product handle" value={selected.handle} />
                  <InfoItem label="Created" value={formatDate(selected.createdAt)} />
                  <InfoItem label="Last updated" value={formatDate(selected.updatedAt)} />
                </div>

                {/* Inventory */}
                <div className="rounded-2xl border border-emerald-100 p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Boxes size={17} className="text-emerald-600" />
                    <h4 className="font-bold text-slate-900">
                      Inventory
                    </h4>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <InfoItem
                      label="Available quantity"
                      value={
                        selected.inventoryQuantity ??
                        selected.quantity ??
                        0
                      }
                    />
                    <InfoItem
                      label="Track inventory"
                      value={displayValue(selected.trackInventory)}
                    />
                    <InfoItem
                      label="Continue when out of stock"
                      value={displayValue(
                        selected.continueSellingWhenOutOfStock,
                      )}
                    />
                    <InfoItem
                      label="Has variants"
                      value={displayValue(
                        selected.hasVariants ||
                          (selected.variants?.length ?? 0) > 0,
                      )}
                    />
                  </div>
                </div>

                {/* Tags */}
                {Array.isArray(selected.tags) &&
                  selected.tags.length > 0 && (
                    <div>
                      <div className="mb-2 flex items-center gap-2">
                        <Tag size={16} className="text-emerald-600" />
                        <h4 className="text-sm font-bold text-slate-900">
                          Tags
                        </h4>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {selected.tags.map((tag, index) => (
                          <span
                            key={`${tag}-${index}`}
                            className="rounded-full border border-emerald-100 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Product options */}
                {Array.isArray(selected.options) &&
                  selected.options.length > 0 && (
                    <div>
                      <h4 className="mb-3 font-bold text-slate-900">
                        Product Options
                      </h4>

                      <div className="space-y-3">
                        {selected.options.map((option, index) => (
                          <div
                            key={`${option.name}-${index}`}
                            className="rounded-xl border border-emerald-100 p-3"
                          >
                            <p className="text-sm font-semibold text-slate-800">
                              {option.name}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-2">
                              {(Array.isArray(option.values)
                                ? option.values
                                : []
                              ).map((value, valueIndex) => (
                                <span
                                  key={`${value}-${valueIndex}`}
                                  className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs text-emerald-800"
                                >
                                  {value}
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </section>
            </div>

            {/* Variants */}
            {Array.isArray(selected.variants) &&
              selected.variants.length > 0 && (
                <section className="border-t border-emerald-100 px-5 py-6 sm:px-7">
                  <h3 className="mb-4 font-bold text-slate-950">
                    Variants ({selected.variants.length})
                  </h3>

                  <div className="overflow-x-auto rounded-xl border border-emerald-100">
                    <table className="w-full min-w-[600px] text-left text-sm">
                      <thead className="bg-emerald-50/70 text-xs uppercase text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Variant</th>
                          <th className="px-4 py-3">SKU</th>
                          <th className="px-4 py-3">Options</th>
                          <th className="px-4 py-3">Price</th>
                          <th className="px-4 py-3">Stock</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-slate-100">
                        {selected.variants.map((variant, index) => (
                          <tr key={variant._id || index}>
                            <td className="px-4 py-3 font-semibold text-slate-800">
                              {variant.title || `Variant ${index + 1}`}
                            </td>
                            <td className="px-4 py-3 text-slate-500">
                              {variant.sku || '—'}
                            </td>
                            <td className="px-4 py-3 text-slate-600">
                              {variant.options
                                ? Object.entries(variant.options)
                                    .map(([key, value]) => `${key}: ${value}`)
                                    .join(', ') || '—'
                                : '—'}
                            </td>
                            <td className="px-4 py-3 font-semibold text-slate-800">
                              {formatPrice(variant.price, selected.currency)}
                            </td>
                            <td className="px-4 py-3 text-slate-600">
                              {variant.inventoryQuantity ??
                                variant.quantity ??
                                0}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

            {/* Specifications */}
            {Array.isArray(selected.specifications) &&
              selected.specifications.length > 0 && (
                <section className="border-t border-emerald-100 px-5 py-6 sm:px-7">
                  <h3 className="mb-4 font-bold text-slate-950">
                    Specifications
                  </h3>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {selected.specifications.map((specification, index) => (
                      <InfoItem
                        key={`${specification.name}-${index}`}
                        label={specification.name}
                        value={specification.value}
                      />
                    ))}
                  </div>
                </section>
              )}

            {/* Shipping */}
            <section className="border-t border-emerald-100 px-5 py-6 sm:px-7">
              <div className="mb-4 flex items-center gap-2">
                <Truck size={18} className="text-emerald-600" />
                <h3 className="font-bold text-slate-950">
                  Shipping and Product Details
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <InfoItem
                  label="Physical product"
                  value={displayValue(selected.physicalProduct)}
                />
                <InfoItem
                  label="Weight"
                  value={
                    selected.weight !== undefined
                      ? `${selected.weight} ${selected.weightUnit || 'kg'}`
                      : '—'
                  }
                />
                <InfoItem
                  label="Taxable"
                  value={displayValue(selected.taxable)}
                />
                <InfoItem label="Material" value={selected.material} />
                <InfoItem
                  label="Country of origin"
                  value={selected.countryOfOrigin}
                />
                <InfoItem label="HS code" value={selected.hsCode} />
              </div>

              {selected.careInstructions && (
                <div className="mt-4">
                  <p className="text-xs font-semibold text-slate-500">
                    Care instructions
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
                    {selected.careInstructions}
                  </p>
                </div>
              )}
            </section>

            {/* SEO */}
            {(selected.seoTitle ||
              selected.seoDescription ||
              selected.metaDescription) && (
              <section className="border-t border-emerald-100 px-5 py-6 sm:px-7">
                <div className="mb-4 flex items-center gap-2">
                  <Globe size={18} className="text-emerald-600" />
                  <h3 className="font-bold text-slate-950">
                    Search Engine Optimization
                  </h3>
                </div>

                <div className="space-y-3">
                  <InfoItem label="SEO title" value={selected.seoTitle} />
                  <InfoItem
                    label="SEO description"
                    value={selected.seoDescription}
                  />
                  <InfoItem
                    label="Meta description"
                    value={selected.metaDescription}
                  />
                </div>
              </section>
            )}

            <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-emerald-100 bg-white px-5 py-4 sm:px-7">
              <button
                type="button"
                onClick={closeModal}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Close
              </button>

              <button
                type="button"
                onClick={() => openEdit(selected)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0CCB66] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#08b85b]"
              >
                <Pencil size={15} />
                Edit Product
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {modal === 'delete' && selected && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-sm">
          <div className="my-auto w-full max-w-md overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-2xl">

            <div className="flex items-center justify-between border-b border-emerald-100 px-5 py-4">
              <div>
                <h2 className="font-bold text-slate-950">
                  Delete Product
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  This action cannot be undone.
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                disabled={busy}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100"
                aria-label="Close delete dialog"
              >
                <X size={18} />
              </button>
            </div>

            {error && (
              <div className="mx-5 mt-4 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">
                <AlertCircle size={17} className="mt-0.5 shrink-0" />
                {error}
              </div>
            )}

            <div className="p-5">
              <div className="flex items-start gap-3 rounded-xl border border-red-100 bg-red-50 p-4">
                <AlertCircle
                  size={20}
                  className="mt-0.5 shrink-0 text-red-600"
                />

                <div>
                  <p className="font-bold text-red-900">
                    Delete this product?
                  </p>
                  <p className="mt-1 break-words text-sm leading-5 text-red-700">
                    “{selected.name}” will be permanently deleted, including
                    its stored product images.
                  </p>
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={closeModal}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void deleteProduct()}
                  className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
                >
                  {busy ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Trash2 size={15} />
                  )}
                  {busy ? 'Deleting...' : 'Delete Product'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
