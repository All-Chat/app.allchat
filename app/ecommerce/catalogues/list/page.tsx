/* eslint-disable react-hooks/set-state-in-effect */

/* eslint-disable @next/next/no-img-element */
'use client'

import { useBrand } from "@/components/BrandProvider";
import { useCallback, useEffect, useMemo, useState } from 'react'
import MetaSyncButton from '@/components/ecommerce/MetaSyncButton'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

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
  Boxes,
  Globe,
  CalendarDays,
  ExternalLink,
  CloudUpload,
  FileText,
  AlertTriangle,
} from 'lucide-react'

type Product = {
  _id: string
  name: string
  description?: string
  sku?: string
  price?: number
  currency?: string
  status?: string
  imageUrl?: string | null
  images?: {
    url?: string | null
    alt?: string
  }[]
}

type Catalogue = {
  _id: string
  name: string
  description?: string
  slug?: string
  status: 'DRAFT' | 'PUBLISHED'
  productIds: (string | Product)[]
  coverImageUrl?: string
  coverImageMimeType?: string
  createdAt?: string
  updatedAt?: string
  metaCatalogId?: string
  metaSyncStatus?: 'NOT_CONNECTED' | 'PENDING' | 'SYNCED' | 'ERROR'
  metaSyncError?: string
  metaSyncedAt?: string
}

type ApiResponse = {
  success: boolean
  message?: string
  catalogues?: Catalogue[]
  products?: Product[]
  catalogue?: Partial<Catalogue>
}

function getProductId(value: string | Product): string {
  if (typeof value === 'string') return value
  return value?._id || ''
}

function getProductImage(product: Product): string {
  if (product.imageUrl) return product.imageUrl

  if (Array.isArray(product.images)) {
    const image = product.images.find((item) => item?.url)
    if (image?.url) return image.url
  }

  return ''
}

function formatPrice(price?: number, currency = 'INR') {
  if (price === undefined || price === null || !Number.isFinite(Number(price))) {
    return '—'
  }

  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      maximumFractionDigits: 2,
    }).format(Number(price))
  } catch {
    return `${currency} ${Number(price).toFixed(2)}`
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
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function getStatusClass(status?: string) {
  switch (status) {
    case 'PUBLISHED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-100'

    case 'DRAFT':
      return 'bg-amber-50 text-amber-700 border-amber-100'

    default:
      return 'bg-gray-100 text-gray-600 border-gray-200'
  }
}

function getMetaStatus(status?: string) {
  switch (status) {
    case 'SYNCED':
      return {
        label: 'Synced to Meta',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-100',
        icon: CheckCircle2,
      }

    case 'PENDING':
      return {
        label: 'Sync Pending',
        className: 'bg-amber-50 text-amber-700 border-amber-100',
        icon: Loader2,
      }

    case 'ERROR':
      return {
        label: 'Sync Failed',
        className: 'bg-red-50 text-red-700 border-red-100',
        icon: AlertCircle,
      }

    default:
      return {
        label: 'Not Synced',
        className: 'bg-gray-100 text-gray-600 border-gray-200',
        icon: Globe,
      }
  }
}

export default function CatalogueListPage() {
  const brand = useBrand();
  const router = useRouter()

  const [catalogues, setCatalogues] = useState<Catalogue[]>([])
  const [products, setProducts] = useState<Product[]>([])

  const [loading, setLoading] = useState(true)
  const [deleting, setDeleting] = useState(false)
  // Set when Meta refuses the delete because the catalogue is still connected (WhatsApp / shop)
  const [unlinkHelp, setUnlinkHelp] = useState<{ metaCatalogId: string; linkedAccounts: { wabaId: string; name: string }[] } | null>(null)

  const [syncingCatalogueId, setSyncingCatalogueId] = useState<string | null>(
    null
  )

  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [metaFilter, setMetaFilter] = useState('ALL')

  const [selected, setSelected] = useState<Catalogue | null>(null)
  const [modal, setModal] = useState<'view' | 'delete' | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const [catalogueResponse, productResponse] = await Promise.all([
        fetch('/api/ecommerce/catalogues', {
          cache: 'no-store',
        }),

        fetch('/api/ecommerce/products', {
          cache: 'no-store',
        }),
      ])

      const catalogueResult =
        (await catalogueResponse.json()) as ApiResponse

      const productResult =
        (await productResponse.json()) as ApiResponse

      if (!catalogueResponse.ok || !catalogueResult.success) {
        throw new Error(
          catalogueResult.message || 'Could not load catalogues.'
        )
      }

      if (!productResponse.ok || !productResult.success) {
        throw new Error(
          productResult.message || 'Could not load products.'
        )
      }

      setCatalogues(catalogueResult.catalogues || [])
      setProducts(productResult.products || [])
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not load catalogue data.'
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
  }, [loadMetaState, catalogues.length])

  const filteredCatalogues = useMemo(() => {
    const term = search.trim().toLowerCase()

    return catalogues.filter((catalogue) => {
      const matchesSearch =
        !term ||
        (catalogue.name || '').toLowerCase().includes(term) ||
        (catalogue.description || '').toLowerCase().includes(term) ||
        (catalogue.slug || '').toLowerCase().includes(term) ||
        (catalogue.metaCatalogId || '').toLowerCase().includes(term)

      const matchesStatus =
        statusFilter === 'ALL' ||
        catalogue.status === statusFilter

      const matchesMeta =
        metaFilter === 'ALL' ||
        (catalogue.metaSyncStatus || 'NOT_CONNECTED') === metaFilter

      return matchesSearch && matchesStatus && matchesMeta
    })
  }, [catalogues, search, statusFilter, metaFilter])

  const totalCatalogues = catalogues.length

  const publishedCount = catalogues.filter(
    (item) => item.status === 'PUBLISHED'
  ).length

  const draftCount = catalogues.filter(
    (item) => item.status === 'DRAFT'
  ).length

  const totalProductsAdded = catalogues.reduce(
    (total, item) => total + (item.productIds?.length || 0),
    0
  )

  const syncedCount = catalogues.filter(
    (item) => item.metaSyncStatus === 'SYNCED'
  ).length

  function getCatalogueProducts(catalogue: Catalogue): Product[] {
    const ids = (catalogue.productIds || []).map(getProductId)

    return ids
      .map((id) => products.find((product) => product._id === id))
      .filter((product): product is Product => Boolean(product))
  }

  function openView(catalogue: Catalogue) {
    setSelected(catalogue)
    setModal('view')
    setError('')
  }

  function openDelete(catalogue: Catalogue) {
    setSelected(catalogue)
    setModal('delete')
    setError('')
  }

  function closeModal() {
    if (deleting) return

    setModal(null)
    setSelected(null)
    setError('')
    setUnlinkHelp(null)
  }

  function openEdit(catalogue: Catalogue) {
    router.push(
      `/ecommerce/catalogues?id=${encodeURIComponent(catalogue._id)}`
    )
  }

  async function syncCatalogue(catalogueId: string) {
    if (syncingCatalogueId) return

    setSyncingCatalogueId(catalogueId)
    setError('')
    setNotice('')

    try {
      const response = await fetch(
        `/api/ecommerce/catalogues/${encodeURIComponent(catalogueId)}/sync`,
        {
          method: 'POST',
          cache: 'no-store',
        }
      )

      const result = await response.json()

      // HTTP 207 means some products synced and some failed.
      if (!response.ok && response.status !== 207) {
        throw new Error(
          result.message || 'Could not sync catalogue with Meta.'
        )
      }

      if (result.catalogue) {
        setCatalogues((previous) =>
          previous.map((item) =>
            item._id === catalogueId
              ? {
                  ...item,
                  ...result.catalogue,
                }
              : item
          )
        )

        setSelected((previous) =>
          previous?._id === catalogueId
            ? {
                ...previous,
                ...result.catalogue,
              }
            : previous
        )
      }

      if (result.success) {
        setNotice(
          result.message || 'Catalogue synced successfully with Meta.'
        )
      } else {
        setError(
          result.message || 'Some products could not be synced with Meta.'
        )
      }

      // Reload latest catalogue and product sync information.
      await loadData()

      if (selected?._id === catalogueId) {
        setSelected((previous) => {
          if (!previous) return previous

          const updated = catalogues.find(
            (item) => item._id === catalogueId
          )

          return updated || previous
        })
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not sync catalogue with Meta.'
      )
    } finally {
      setSyncingCatalogueId(null)
    }
  }

  async function deleteCatalogue() {
    if (!selected) return

    setDeleting(true)
    setError('')
    setNotice('')

    try {
      const response = await fetch(
        `/api/ecommerce/catalogues/${encodeURIComponent(selected._id)}`,
        {
          method: 'DELETE',
        }
      )

      const result = await response.json()

      if (!response.ok || !result.success) {
        setUnlinkHelp(
          result.needsUnlink
            ? { metaCatalogId: String(result.metaCatalogId || ''), linkedAccounts: result.linkedAccounts || [] }
            : null
        )
        throw new Error(
          result.message || 'Could not delete catalogue.'
        )
      }

      setUnlinkHelp(null)
      setCatalogues((previous) =>
        previous.filter((item) => item._id !== selected._id)
      )

      setNotice('Catalogue deleted successfully.')
      setModal(null)
      setSelected(null)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not delete catalogue.'
      )
    } finally {
      setDeleting(false)
    }
  }

  const selectedProducts = selected
    ? getCatalogueProducts(selected)
    : []

  const inputClass =
    'w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100'

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <Sidebar />

      <main className="min-h-screen min-w-0 md:ml-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">

          {/* Header */}
          <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600">
                <Package size={16} />
                WhatsApp Commerce
              </div>

              <h1 className="text-2xl font-bold tracking-tight text-gray-900">
                Product Catalogues
              </h1>

              <p className="mt-2 text-sm text-gray-500">
                Create and manage product catalogues and sync them with Meta.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <MetaSyncButton onDone={() => { void loadData(); void loadMetaState() }} />
              <button
                type="button"
                onClick={() => void loadData()}
                disabled={loading || Boolean(syncingCatalogueId)}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                <RefreshCw
                  size={16}
                  className={loading ? 'animate-spin' : ''}
                />
                Refresh
              </button>

              <Link
                href="/ecommerce/catalogues"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
              >
                <Plus size={17} />
                Create Catalogue
              </Link>
            </div>
          </div>

          {/* Error */}
          {error && !modal && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              <span>{error}</span>

              <button
                type="button"
                onClick={() => setError('')}
                className="ml-auto rounded p-1 hover:bg-red-100"
                aria-label="Dismiss error"
              >
                <X size={15} />
              </button>
            </div>
          )}

          {/* Success */}
          {notice && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-700">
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
          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">

            <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm text-gray-500">Total Catalogues</p>
                <Boxes size={19} className="text-gray-400" />
              </div>
              <p className="mt-2 text-2xl font-bold text-gray-900">
                {totalCatalogues}
              </p>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm text-gray-500">Published</p>
                <CheckCircle2 size={19} className="text-emerald-500" />
              </div>
              <p className="mt-2 text-2xl font-bold text-emerald-600">
                {publishedCount}
              </p>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm text-gray-500">Drafts</p>
                <FileText size={19} className="text-amber-500" />
              </div>
              <p className="mt-2 text-2xl font-bold text-amber-600">
                {draftCount}
              </p>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm text-gray-500">Products Added</p>
                <Package size={19} className="text-gray-400" />
              </div>
              <p className="mt-2 text-2xl font-bold text-gray-900">
                {totalProductsAdded}
              </p>
            </div>

            <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm text-gray-500">Synced to Meta</p>
                <Globe size={19} className="text-emerald-500" />
              </div>
              <p className="mt-2 text-2xl font-bold text-emerald-600">
                {syncedCount}
              </p>
            </div>

          </div>

          {/* Catalogue section */}
          <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">

            <div className="flex flex-col gap-3 border-b border-gray-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div>
                <h2 className="text-sm font-bold text-gray-900">
                  All Catalogues
                </h2>

                <p className="mt-1 text-xs text-gray-500">
                  {filteredCatalogues.length} catalogue
                  {filteredCatalogues.length === 1 ? '' : 's'} found
                </p>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">

                <div className="relative">
                  <Search
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                  />

                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search catalogues..."
                    className={`${inputClass} pl-9 sm:w-64`}
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  className={inputClass}
                >
                  <option value="ALL">All statuses</option>
                  <option value="PUBLISHED">Published</option>
                  <option value="DRAFT">Draft</option>
                </select>

                <select
                  value={metaFilter}
                  onChange={(event) => setMetaFilter(event.target.value)}
                  className={inputClass}
                >
                  <option value="ALL">All Meta statuses</option>
                  <option value="SYNCED">Synced</option>
                  <option value="PENDING">Pending</option>
                  <option value="ERROR">Failed</option>
                  <option value="NOT_CONNECTED">Not Synced</option>
                </select>

              </div>
            </div>

            {/* Loading */}
            {loading ? (
              <div className="flex items-center justify-center gap-3 py-20 text-sm text-gray-500">
                <Loader2
                  size={20}
                  className="animate-spin text-emerald-600"
                />
                Loading catalogues...
              </div>
            ) : filteredCatalogues.length === 0 ? (

              /* Empty state */
              <div className="px-5 py-16 text-center">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-100 text-gray-400">
                  <Package size={26} />
                </div>

                <h3 className="font-semibold text-gray-900">
                  {catalogues.length
                    ? 'No matching catalogues'
                    : 'No catalogues yet'}
                </h3>

                <p className="mt-1 text-sm text-gray-500">
                  {catalogues.length
                    ? 'Try changing your search or filters.'
                    : 'Create your first catalogue and add products to it.'}
                </p>

                {!catalogues.length && (
                  <Link
                    href="/ecommerce/catalogues"
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    <Plus size={16} />
                    Create Catalogue
                  </Link>
                )}
              </div>

            ) : (

              <>
                {/* Desktop table */}
                <div className="hidden overflow-x-auto lg:block">
                  <table className="w-full min-w-[1050px] text-left text-sm">

                    <thead className="bg-gray-50 text-xs font-semibold uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-5 py-4">Catalogue</th>
                        <th className="px-5 py-4">Products</th>
                        <th className="px-5 py-4">Status</th>
                        <th className="px-5 py-4">Meta Sync</th>
                        <th className="px-5 py-4">Created</th>
                        <th className="px-5 py-4 text-right">Actions</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-gray-100">
                      {filteredCatalogues.map((catalogue) => {
                        const meta = getMetaStatus(catalogue.metaSyncStatus)
                        const MetaIcon = meta.icon
                        const isSyncing =
                          syncingCatalogueId === catalogue._id

                        return (
                          <tr
                            key={catalogue._id}
                            className="transition hover:bg-gray-50/70"
                          >
                            <td className="px-5 py-4">
                              <div className="flex min-w-0 items-center gap-3">
                                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-100 bg-gray-50">
                                  {catalogue.coverImageUrl ? (
                                    <img
                                      src={catalogue.coverImageUrl}
                                      alt={catalogue.name}
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <ImageIcon
                                      size={21}
                                      className="text-gray-400"
                                    />
                                  )}
                                </div>

                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-gray-900">
                                    {catalogue.name}
                                  </p>

                                  <p className="mt-1 max-w-[260px] truncate text-xs text-gray-500">
                                    {catalogue.description || catalogue.slug || 'No description'}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="px-5 py-4">
                              <span className="inline-flex items-center gap-1.5 rounded-lg bg-gray-100 px-2.5 py-1.5 text-xs font-semibold text-gray-700">
                                <Package size={13} />
                                {catalogue.productIds?.length || 0} products
                              </span>
                            </td>

                            <td className="px-5 py-4">
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${getStatusClass(catalogue.status)}`}
                              >
                                {catalogue.status}
                              </span>
                            </td>

                            <td className="px-5 py-4">
                              <div className="flex flex-col items-start gap-1.5">
                                <span
                                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${meta.className}`}
                                >
                                  <MetaIcon size={13} />
                                  {meta.label}
                                </span>

                                {catalogue.metaCatalogId && metaState?.catalogues?.[catalogue._id] && (
                                  metaState.catalogues[catalogue._id].onMeta ? (
                                    <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                      Live on Meta · {metaState.catalogues[catalogue._id].productCount ?? 0} products
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600">
                                      Deleted on Meta
                                    </span>
                                  )
                                )}

                                {catalogue.metaSyncError && (
                                  <span
                                    title={catalogue.metaSyncError}
                                    className="max-w-[180px] truncate text-xs text-red-600"
                                  >
                                    {catalogue.metaSyncError}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="px-5 py-4 text-xs text-gray-500">
                              {formatDate(catalogue.createdAt)}
                            </td>

                            <td className="px-5 py-4">
                              <div className="flex items-center justify-end gap-1.5">

                                <button
                                  type="button"
                                  onClick={() => openView(catalogue)}
                                  title="View catalogue"
                                  className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                                >
                                  <Eye size={17} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => openEdit(catalogue)}
                                  title="Edit catalogue"
                                  className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                                >
                                  <Pencil size={16} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => openDelete(catalogue)}
                                  title="Delete catalogue"
                                  disabled={Boolean(syncingCatalogueId)}
                                  className="rounded-lg p-2 text-red-500 hover:bg-red-50 disabled:opacity-40"
                                >
                                  <Trash2 size={16} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => void syncCatalogue(catalogue._id)}
                                  disabled={
                                    Boolean(syncingCatalogueId) ||
                                    !catalogue.productIds?.length
                                  }
                                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {isSyncing ? (
                                    <>
                                      <Loader2
                                        size={14}
                                        className="animate-spin"
                                      />
                                      Syncing
                                    </>
                                  ) : (
                                    <>
                                      <CloudUpload size={14} />
                                      Sync to Meta
                                    </>
                                  )}
                                </button>

                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <div className="grid gap-3 p-4 lg:hidden">
                  {filteredCatalogues.map((catalogue) => {
                    const meta = getMetaStatus(catalogue.metaSyncStatus)
                    const MetaIcon = meta.icon
                    const isSyncing =
                      syncingCatalogueId === catalogue._id

                    return (
                      <div
                        key={catalogue._id}
                        className="rounded-xl border border-gray-200 bg-white p-4"
                      >
                        <div className="flex items-start gap-3">
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-100 bg-gray-50">
                            {catalogue.coverImageUrl ? (
                              <img
                                src={catalogue.coverImageUrl}
                                alt={catalogue.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <ImageIcon
                                size={23}
                                className="text-gray-400"
                              />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <h3 className="truncate font-semibold text-gray-900">
                              {catalogue.name}
                            </h3>

                            <p className="mt-1 line-clamp-2 text-xs text-gray-500">
                              {catalogue.description || 'No description'}
                            </p>

                            <p className="mt-2 text-xs font-medium text-gray-600">
                              {catalogue.productIds?.length || 0} products
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${getStatusClass(catalogue.status)}`}
                          >
                            {catalogue.status}
                          </span>

                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${meta.className}`}
                          >
                            <MetaIcon size={12} />
                            {meta.label}
                          </span>

                          {catalogue.metaCatalogId && metaState?.catalogues?.[catalogue._id] && (
                            metaState.catalogues[catalogue._id].onMeta ? (
                              <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                Live on Meta · {metaState.catalogues[catalogue._id].productCount ?? 0} products
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-600">
                                Deleted on Meta
                              </span>
                            )
                          )}
                        </div>

                        {catalogue.metaSyncError && (
                          <p className="mt-2 text-xs text-red-600">
                            {catalogue.metaSyncError}
                          </p>
                        )}

                        <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-3">
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => openView(catalogue)}
                              title="View"
                              className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
                            >
                              <Eye size={17} />
                            </button>

                            <button
                              type="button"
                              onClick={() => openEdit(catalogue)}
                              title="Edit"
                              className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
                            >
                              <Pencil size={16} />
                            </button>

                            <button
                              type="button"
                              onClick={() => openDelete(catalogue)}
                              title="Delete"
                              disabled={Boolean(syncingCatalogueId)}
                              className="rounded-lg p-2 text-red-500 hover:bg-red-50 disabled:opacity-40"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => void syncCatalogue(catalogue._id)}
                            disabled={
                              Boolean(syncingCatalogueId) ||
                              !catalogue.productIds?.length
                            }
                            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isSyncing ? (
                              <>
                                <Loader2
                                  size={14}
                                  className="animate-spin"
                                />
                                Syncing...
                              </>
                            ) : (
                              <>
                                <CloudUpload size={14} />
                                Sync to Meta
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
          </section>

        </div>
      </main>

      {/* View catalogue modal */}
      {modal === 'view' && selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal()
          }}
        >
          <div className="max-h-[92vh] w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl">

            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  Catalogue Details
                </h2>
                <p className="mt-0.5 text-xs text-gray-500">
                  View catalogue information and added products
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <div className="max-h-[calc(92vh-75px)] space-y-5 overflow-y-auto p-5">

              {/* Catalogue heading */}
              <div className="flex flex-col gap-4 sm:flex-row">
                <div className="flex h-28 w-full shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-100 bg-gray-50 sm:w-36">
                  {selected.coverImageUrl ? (
                    <img
                      src={selected.coverImageUrl}
                      alt={selected.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImageIcon size={32} className="text-gray-400" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="text-xl font-bold text-gray-900">
                    {selected.name}
                  </h3>

                  <p className="mt-2 whitespace-pre-wrap text-sm text-gray-500">
                    {selected.description || 'No description available.'}
                  </p>

                  {selected.slug && (
                    <p className="mt-2 text-xs text-gray-400">
                      Slug: {selected.slug}
                    </p>
                  )}
                </div>
              </div>

              {/* Details */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">

                <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                  <p className="text-xs text-gray-500">Catalogue Status</p>
                  <span
                    className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${getStatusClass(selected.status)}`}
                  >
                    {selected.status}
                  </span>
                </div>

                <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                  <p className="text-xs text-gray-500">Total Products</p>
                  <p className="mt-2 text-xl font-bold text-gray-900">
                    {selected.productIds?.length || 0}
                  </p>
                </div>

                <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                  <p className="text-xs text-gray-500">Meta Sync Status</p>
                  <span
                    className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${getMetaStatus(selected.metaSyncStatus).className}`}
                  >
                    {getMetaStatus(selected.metaSyncStatus).label}
                  </span>
                </div>

                <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                  <p className="text-xs text-gray-500">Last Meta Sync</p>
                  <p className="mt-2 text-sm font-semibold text-gray-900">
                    {formatDate(selected.metaSyncedAt)}
                  </p>
                </div>

              </div>

              {/* Meta ID */}
              <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
                <p className="text-xs text-gray-500">Meta Catalogue ID</p>
                <p className="mt-2 break-all text-sm font-semibold text-gray-900">
                  {selected.metaCatalogId || 'Not connected'}
                </p>
              </div>

              {/* Meta sync error */}
              {selected.metaSyncError && (
                <div className="rounded-xl border border-red-100 bg-red-50 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-red-700">
                    <AlertTriangle size={17} />
                    Meta Sync Error
                  </div>

                  <p className="mt-2 whitespace-pre-wrap break-words text-sm text-red-600">
                    {selected.metaSyncError}
                  </p>
                </div>
              )}

              {/* Product list */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-gray-900">
                      Products in this Catalogue
                    </h3>
                    <p className="mt-1 text-xs text-gray-500">
                      All products added to this catalogue
                    </p>
                  </div>

                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                    {selected.productIds?.length || 0} Products
                  </span>
                </div>

                {selectedProducts.length > 0 ? (
                  <div className="overflow-hidden rounded-xl border border-gray-200">
                    <div className="divide-y divide-gray-100">
                      {selectedProducts.map((product, index) => {
                        const image = getProductImage(product)

                        return (
                          <div
                            key={product._id}
                            className="flex items-center gap-3 p-3"
                          >
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-xs font-bold text-gray-500">
                              {index + 1}
                            </span>

                            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
                              {image ? (
                                <img
                                  src={image}
                                  alt={product.name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <ImageIcon
                                  size={19}
                                  className="text-gray-400"
                                />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-gray-900">
                                {product.name}
                              </p>

                              <p className="mt-1 truncate text-xs text-gray-500">
                                {product.sku
                                  ? `SKU: ${product.sku}`
                                  : 'No SKU'}
                              </p>
                            </div>

                            <div className="shrink-0 text-right">
                              <p className="text-sm font-semibold text-gray-900">
                                {formatPrice(
                                  product.price,
                                  product.currency || 'INR'
                                )}
                              </p>
                              <p className="mt-1 text-xs text-gray-400">
                                {product.status || '—'}
                              </p>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-center">
                    <Package
                      size={27}
                      className="mx-auto text-gray-400"
                    />

                    <p className="mt-2 text-sm font-semibold text-gray-700">
                      No product details found
                    </p>

                    <p className="mt-1 text-xs text-gray-500">
                      The catalogue has {selected.productIds?.length || 0} saved product IDs, but none matched the products returned by the Products API.
                    </p>
                  </div>
                )}
              </div>

              {/* Dates */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <CalendarDays size={15} />
                  Created: {formatDate(selected.createdAt)}
                </div>

                <div className="flex items-center gap-2 text-xs text-gray-500">
                  <CalendarDays size={15} />
                  Updated: {formatDate(selected.updatedAt)}
                </div>
              </div>

              {/* Modal buttons */}
              <div className="flex flex-col-reverse justify-between gap-2 border-t border-gray-100 pt-4 sm:flex-row">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Close
                </button>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => void syncCatalogue(selected._id)}
                    disabled={
                      Boolean(syncingCatalogueId) ||
                      !selected.productIds?.length
                    }
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {syncingCatalogueId === selected._id ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Syncing...
                      </>
                    ) : (
                      <>
                        <CloudUpload size={16} />
                        Sync to Meta
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEdit(selected)}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    <Pencil size={15} />
                    Edit Catalogue
                  </button>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {modal === 'delete' && selected && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal()
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">

            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
              <Trash2 size={22} />
            </div>

            <h2 className="mt-4 text-center text-lg font-bold text-gray-900">
              Delete Catalogue?
            </h2>

            <p className="mt-2 text-center text-sm leading-6 text-gray-500">
              Are you sure you want to delete{' '}
              <span className="font-semibold text-gray-900">
                {selected.name}
              </span>
              ? It is deleted on Meta first, then from {brand.name}. Your products will
              not be deleted.
            </p>

            {error && (
              <div className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {error}
              </div>
            )}

            {unlinkHelp && (
              <div className="mt-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-semibold">Unlink it on Meta first</p>
                <p className="text-xs leading-5">
                  Meta won&apos;t delete a catalogue that is still connected to a WhatsApp account or a shop, and it
                  doesn&apos;t let apps disconnect it for you. It takes a minute:
                </p>
                <ol className="list-decimal space-y-1 pl-5 text-xs leading-5">
                  <li>
                    Open WhatsApp Manager{unlinkHelp.linkedAccounts.length ? ` for ${unlinkHelp.linkedAccounts.map((a) => a.name).join(', ')}` : ''}.
                  </li>
                  <li>Go to <b>Account tools → Catalog</b> and choose <b>Disconnect catalog</b>.</li>
                  <li>If it is also used by a Facebook or Instagram shop, remove it there in Commerce Manager.</li>
                  <li>Come back and click <b>Delete again</b>.</li>
                </ol>
                <div className="flex flex-wrap gap-2">
                  {(unlinkHelp.linkedAccounts.length ? unlinkHelp.linkedAccounts : [{ wabaId: '', name: '' }]).map((a) => (
                    <a
                      key={a.wabaId || 'wa'}
                      href={`https://business.facebook.com/wa/manage/home/${a.wabaId ? `?waba_id=${encodeURIComponent(a.wabaId)}` : ''}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      <ExternalLink size={12} /> WhatsApp Manager{a.name ? ` · ${a.name}` : ''}
                    </a>
                  ))}
                  {unlinkHelp.metaCatalogId && (
                    <a
                      href={`https://business.facebook.com/commerce/catalogs/${encodeURIComponent(unlinkHelp.metaCatalogId)}/`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      <ExternalLink size={12} /> Commerce Manager
                    </a>
                  )}
                </div>
              </div>
            )}

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={closeModal}
                disabled={deleting}
                className="flex-1 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => void deleteCatalogue()}
                disabled={deleting}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 size={16} />
                    {unlinkHelp ? 'Delete again' : 'Delete'}
                  </>
                )}
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  )
}
