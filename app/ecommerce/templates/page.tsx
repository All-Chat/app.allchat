/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @next/next/no-img-element, react-hooks/set-state-in-effect */
'use client'

import LanguageSelect from '@/components/LanguageSelect'
import LegalConfirm from '@/components/legal/LegalConfirm'
import { consentToken } from '@/lib/consent-text'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import Sidebar from '@/components/Sidebar'
import WhatsAppEditor from '@/components/WhatsAppEditor'
import { renderWhatsApp } from '@/components/WhatsAppText'
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GalleryHorizontal,
  Image as ImageIcon,
  LayoutList,
  Loader2,
  Package,
  Plus,
  Send,
  ShoppingBag,
  Store,
  Trash2,
  Upload,
  X,
} from 'lucide-react'

/* ------------------------------------------------------------------ types */

type Kind = 'MEDIA_CAROUSEL' | 'PRODUCT_CAROUSEL' | 'CATALOG' | 'MPM'
type ButtonType = 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER' | 'SPM'
type MediaSource = 'product' | 'upload' | 'url'

type Product = {
  _id: string
  name: string
  price?: number
  currency?: string
  imageUrl?: string
  categoryId?: { _id: string; name: string } | string | null
}

type Catalogue = {
  _id: string
  name: string
  productIds: string[]
  metaCatalogId?: string | null
  metaSyncStatus?: string
}

type CardButton = { type: ButtonType; text: string; url?: string; phone?: string; payload?: string }

type Card = {
  key: string
  productId: string
  mediaSource: MediaSource
  mediaUrl: string
  file: File | null
  previewUrl: string
  body: string
  bodyExamples: string[]
  buttons: CardButton[]
}

type Section = { key: string; title: string; productIds: string[] }

/* -------------------------------------------------------------- constants */

const KINDS: { id: Kind; title: string; desc: string; icon: any }[] = [
  {
    id: 'MEDIA_CAROUSEL',
    title: 'Media carousel',
    desc: '2–10 swipeable cards, each with an image or video, text and buttons.',
    icon: GalleryHorizontal,
  },
  {
    id: 'PRODUCT_CAROUSEL',
    title: 'Product carousel',
    desc: '2–10 product cards pulled live from your Meta catalogue.',
    icon: ShoppingBag,
  },
  {
    id: 'CATALOG',
    title: 'Catalog',
    desc: 'Message with a “View catalog” button that opens your whole shop.',
    icon: Store,
  },
  {
    id: 'MPM',
    title: 'Multi-product',
    desc: 'Up to 30 products in sections, opened with a “View items” button.',
    icon: LayoutList,
  },
]

const inputClass =
  'w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
const labelClass = 'mb-1.5 block text-xs font-semibold text-gray-600'

const uid = () => Math.random().toString(36).slice(2, 10)

function varCount(text: string): number {
  const matches = text.match(/\{\{(\d+)\}\}/g) || []
  const nums = matches.map((m) => Number(m.replace(/[{}]/g, '')))
  return nums.length ? Math.max(...nums) : 0
}

function fillVars(text: string, values: string[]) {
  return text.replace(/\{\{(\d+)\}\}/g, (m, n) => values[Number(n) - 1] || m)
}

function categoryName(p?: Product) {
  if (!p?.categoryId) return 'Products'
  return typeof p.categoryId === 'object' ? p.categoryId.name || 'Products' : 'Products'
}

function money(p?: Product) {
  if (!p || p.price == null) return ''
  const symbol = { INR: '₹', USD: '$', EUR: '€', GBP: '£' }[p.currency || 'INR'] || ''
  return `${symbol}${Number(p.price).toLocaleString()}`
}

/** First text of a button, to be changed */
const FIRST_TEXT: Record<ButtonType, string> = { URL: 'Learn more', PHONE_NUMBER: 'Call us', QUICK_REPLY: 'Interested', SPM: 'View' }

const newCard = (layout: ButtonType[], productId = ''): Card => ({
  key: uid(),
  productId,
  mediaSource: productId ? 'product' : 'upload',
  mediaUrl: '',
  file: null,
  previewUrl: '',
  body: '',
  bodyExamples: [],
  buttons: layout.map((type) => ({
    type,
    text: FIRST_TEXT[type],
    url: '',
    phone: '',
    payload: '',
  })),
})

/* ================================================================== PAGE */

export default function CommerceTemplatesPage() {
  const router = useRouter()
  /** /dashboard/carousel-template: the same page for any business, without products */
  const simple = usePathname() === '/dashboard/carousel-template'
  const [products, setProducts] = useState<Product[]>([])
  const [catalogues, setCatalogues] = useState<Catalogue[]>([])
  const [loading, setLoading] = useState(true)
  const [legalOk, setLegalOk] = useState(false)

  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [submitting, setSubmitting] = useState(false)

  /* form */
  const [kind, setKind] = useState<Kind>('MEDIA_CAROUSEL')
  const [name, setName] = useState('')
  const [language, setLanguage] = useState('en')
  const [catalogueId, setCatalogueId] = useState('')
  const [bodyText, setBodyText] = useState('')
  const [bodyExamples, setBodyExamples] = useState<string[]>([])
  const [headerText, setHeaderText] = useState('')
  const [footerText, setFooterText] = useState('')
  const [buttonText, setButtonText] = useState('')
  const [thumbnailProductId, setThumbnailProductId] = useState('')

  // carousel
  const [cardHeaderFormat, setCardHeaderFormat] = useState<'IMAGE' | 'VIDEO'>('IMAGE')
  const [buttonLayout, setButtonLayout] = useState<ButtonType[]>(['URL'])
  const [cards, setCards] = useState<Card[]>([])
  const [trackCards, setTrackCards] = useState(true)
  const [productButton, setProductButton] = useState<CardButton>({ type: 'SPM', text: 'View', url: '' })
  const [productCardIds, setProductCardIds] = useState<string[]>([])

  // mpm
  const [sections, setSections] = useState<Section[]>([])

  const [previewIndex, setPreviewIndex] = useState(0)

  // EDIT MODE (/ecommerce/templates?edit=<Meta template id>): the saved template being changed.
  const [editTarget, setEditTarget] = useState<any>(null)
  const isEditing = !!editTarget
  // Meta can't rename a template or change its language: those are saved as a new template.
  const willReplace = isEditing && (name !== editTarget.name || language !== editTarget.language)

  /* ---------------------------------------------------------- loading */

  const loadBase = useCallback(async () => {
    if (simple) return setLoading(false)
    setLoading(true)
    try {
      const [pRes, cRes] = await Promise.all([
        fetch('/api/ecommerce/products'),
        fetch('/api/ecommerce/catalogues'),
      ])
      const [pData, cData] = await Promise.all([pRes.json(), cRes.json()])
      if (pData.success) setProducts(pData.products || [])
      if (cData.success) {
        const list: Catalogue[] = cData.catalogues || []
        setCatalogues(list)
        const synced = list.find((c) => c.metaCatalogId)
        if (synced) setCatalogueId((prev) => prev || synced._id)
      }
    } catch {
      setError('Could not load products and catalogues.')
    } finally {
      setLoading(false)
    }
  }, [simple])

  useEffect(() => {
    loadBase()
  }, [loadBase])

  useEffect(() => {
    if (cards.length === 0) setCards([newCard(buttonLayout), newCard(buttonLayout)])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* Edit mode: fill every field from the saved template and its product/card setup. */
  useEffect(() => {
    const query = new URLSearchParams(window.location.search)
    const editId = query.get('edit')
    // Opened from Create Templates: ?kind=CATALOG or ?kind=MEDIA_CAROUSEL
    const wanted = KINDS.find((k) => k.id === query.get('kind'))
    if (wanted) setKind(wanted.id)
    if (!editId) return
    ;(async () => {
      try {
        const res = await fetch('/api/ecommerce/templates', { cache: 'no-store' })
        const data = await res.json()
        const tpl = data.success
          ? (data.templates || []).find((t: any) => String(t.metaTemplateId) === editId || String(t._id) === editId)
          : null
        if (!tpl?.commerce) {
          setError('Template not found. Only commerce templates created here can be edited on this page.')
          return
        }
        const c = tpl.commerce
        const comps: any[] = tpl.components || []
        const body = comps.find((x) => x.type === 'BODY')
        const header = comps.find((x) => x.type === 'HEADER')
        const footer = comps.find((x) => x.type === 'FOOTER')
        const button = comps.find((x) => x.type === 'BUTTONS')?.buttons?.[0]

        setEditTarget(tpl)
        setKind(c.kind)
        setName(tpl.name)
        setLanguage(tpl.language || 'en')
        setTrackCards(c.trackCards === true)
        if (c.catalogueId) setCatalogueId(c.catalogueId)
        setBodyText(body?.text || '')
        setBodyExamples((body?.example?.body_text?.[0] || []).map(String))
        setHeaderText(header?.format === 'TEXT' ? header.text || '' : '')
        setFooterText(footer?.text || '')
        setButtonText(button?.text || '')
        setThumbnailProductId(c.thumbnailProductId || '')

        if (c.kind === 'MEDIA_CAROUSEL') {
          setCardHeaderFormat(c.cardHeaderFormat === 'VIDEO' ? 'VIDEO' : 'IMAGE')
          const saved: any[] = c.cards || []
          setButtonLayout((saved[0]?.buttons || []).map((b: any) => b.type))
          setCards(
            saved.map((sc) => ({
              key: uid(),
              productId: sc.productId || '',
              // A card's saved media link is reused, so its current image or video stays unless changed.
              mediaSource: sc.mediaUrl ? 'url' : sc.productId ? 'product' : 'upload',
              mediaUrl: sc.mediaUrl || '',
              file: null,
              previewUrl: '',
              body: sc.body || '',
              bodyExamples: sc.bodyExamples || [],
              buttons: (sc.buttons || []).map((b: any) => ({ type: b.type, text: b.text || '', url: b.url || '', phone: b.phone || '', payload: b.payload || '' })),
            })),
          )
        }
        if (c.kind === 'PRODUCT_CAROUSEL') {
          const saved: any[] = c.cards || []
          setProductCardIds(saved.map((sc) => String(sc.productId)))
          const b = saved[0]?.buttons?.[0]
          if (b) setProductButton({ type: b.type, text: b.text || 'View', url: b.url || '' })
        }
        if (c.kind === 'MPM') {
          setSections((c.sections || []).map((s: any) => ({ key: uid(), title: s.title, productIds: (s.productIds || []).map(String) })))
        }
      } catch {
        setError('Could not load the template.')
      }
    })()
  }, [])

  const catalogue = catalogues.find((c) => c._id === catalogueId)

  const catalogueProducts = useMemo(() => {
    if (!catalogue) return kind === 'MEDIA_CAROUSEL' ? products : []
    const ids = new Set(catalogue.productIds.map(String))
    return products.filter((p) => ids.has(String(p._id)))
  }, [catalogue, products, kind])

  const productById = useMemo(() => new Map(products.map((p) => [String(p._id), p])), [products])

  /* keep body example array sized */
  useEffect(() => {
    const n = varCount(bodyText)
    setBodyExamples((prev) => Array.from({ length: n }, (_, i) => prev[i] || ''))
  }, [bodyText])

  /* ---------------------------------------------------------- cards */

  const updateCard = (key: string, patch: Partial<Card>) =>
    setCards((prev) => prev.map((c) => (c.key === key ? { ...c, ...patch } : c)))

  const updateCardButton = (key: string, index: number, patch: Partial<CardButton>) =>
    setCards((prev) =>
      prev.map((c) =>
        c.key === key
          ? { ...c, buttons: c.buttons.map((b, i) => (i === index ? { ...b, ...patch } : b)) }
          : c,
      ),
    )

  const applyLayout = (layout: ButtonType[]) => {
    setButtonLayout(layout)
    setCards((prev) =>
      prev.map((c) => ({
        ...c,
        buttons: layout.map(
          (type, i) =>
            (c.buttons[i]?.type === type && c.buttons[i]) || {
              type,
              text: FIRST_TEXT[type],
              url: '',
              phone: '',
              payload: '',
            },
        ),
      })),
    )
  }

  const fillCardsFromProducts = () => {
    const pick = catalogueProducts.slice(0, 10)
    if (pick.length < 2) {
      setError('You need at least 2 products to fill cards automatically.')
      return
    }
    setCards(
      pick.map((p) => {
        const card = newCard(buttonLayout, String(p._id))
        card.body = `${p.name}${p.price != null ? ` – ${money(p)}` : ''}`.slice(0, 160)
        return card
      }),
    )
    setPreviewIndex(0)
  }

  /* ---------------------------------------------------------- sections */

  const groupByCategory = () => {
    const groups = new Map<string, string[]>()
    catalogueProducts.slice(0, 30).forEach((p) => {
      const title = categoryName(p).slice(0, 24)
      groups.set(title, [...(groups.get(title) || []), String(p._id)])
    })
    setSections(
      [...groups.entries()].slice(0, 10).map(([title, ids]) => ({ key: uid(), title, productIds: ids })),
    )
  }

  const totalSectionProducts = sections.reduce((s, x) => s + x.productIds.length, 0)

  /* ---------------------------------------------------------- submit */

  const resetForm = () => {
    setName('')
    setBodyText('')
    setHeaderText('')
    setFooterText('')
    setButtonText('')
    setThumbnailProductId('')
    setCards([newCard(buttonLayout), newCard(buttonLayout)])
    setProductCardIds([])
    setSections([])
    setPreviewIndex(0)
  }

  const submit = async () => {
    setError('')
    setSuccess('')

    if (!name.trim()) return setError('Give the template a name.')
    if (
      willReplace &&
      !window.confirm(
        `Meta can't rename a template or change its language.\n\n"${name}" will be submitted as a new template for review, and "${editTarget.name}" (${editTarget.language}) will be deleted from Meta permanently.\n\nContinue?`,
      )
    )
      return
    if (!bodyText.trim()) return setError('Write the message body.')
    if (bodyExamples.some((v) => !v.trim())) return setError('Add a sample value for every {{n}} variable.')
    if (kind !== 'MEDIA_CAROUSEL' && !catalogue?.metaCatalogId)
      return setError('Pick a catalogue that has been synced to Meta.')

    const form = new FormData()
    const payload: any = {
      editId: editTarget?._id,
      name,
      language,
      kind,
      trackCards,
      catalogueId: catalogueId || undefined,
      bodyText,
      bodyExamples,
    }

    if (kind === 'MEDIA_CAROUSEL') {
      if (cards.length < 2) return setError('Add at least 2 cards.')
      payload.cardHeaderFormat = cardHeaderFormat
      payload.cards = cards.map((c, i) => {
        if (c.mediaSource === 'upload' && c.file) form.append(`card_${i}`, c.file)
        return {
          productId: c.productId || undefined,
          mediaSource: c.mediaSource,
          mediaUrl: c.mediaSource === 'url' ? c.mediaUrl : undefined,
          body: c.body,
          bodyExamples: c.bodyExamples,
          buttons: c.buttons.map((b) => ({
            type: b.type,
            text: b.text,
            url: b.type === 'URL' ? b.url : undefined,
            phone: b.type === 'PHONE_NUMBER' ? b.phone : undefined,
            payload: b.type === 'QUICK_REPLY' ? b.payload || undefined : undefined,
          })),
        }
      })
    }

    if (kind === 'PRODUCT_CAROUSEL') {
      if (productCardIds.length < 2) return setError('Pick 2 to 10 products.')
      payload.cards = productCardIds.map((productId) => ({
        productId,
        buttons: [productButton],
      }))
    }

    if (kind === 'CATALOG') {
      payload.footerText = footerText
      payload.buttonText = buttonText || 'View catalog'
      payload.thumbnailProductId = thumbnailProductId || undefined
    }

    if (kind === 'MPM') {
      if (!headerText.trim()) return setError('Multi-product templates need a header.')
      if (!sections.length) return setError('Add at least one section.')
      payload.headerText = headerText
      payload.footerText = footerText
      payload.buttonText = buttonText || 'View items'
      payload.thumbnailProductId = thumbnailProductId || undefined
      payload.sections = sections.map((s) => ({ title: s.title, productIds: s.productIds }))
    }

    form.append('legalConsent', consentToken('template'))
    form.append('payload', JSON.stringify(payload))

    setSubmitting(true)
    try {
      const res = await fetch('/api/ecommerce/templates', { method: 'POST', body: form })
      const data = await res.json()
      if (!data.success) {
        setError(data.message || 'Meta rejected the template.')
        return
      }
      setSuccess(data.message || 'Template submitted to Meta.')
      if (editTarget) {
        setTimeout(() => router.push('/dashboard/view-templates'), 1800)
        return
      }
      resetForm()
    } catch {
      setError('Network error while submitting the template.')
    } finally {
      setSubmitting(false)
    }
  }

  /* ================================================================ UI */

  const syncedCatalogues = catalogues.filter((c) => c.metaCatalogId)

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <Sidebar />
      <main className="min-h-screen min-w-0 md:ml-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
          {/* header */}
          <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600">
                {simple ? <><GalleryHorizontal size={14} /> Templates</> : <><ShoppingBag size={14} /> E-commerce</>}
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-gray-900">
                {simple ? (isEditing ? 'Edit carousel template' : 'Carousel template') : isEditing ? 'Edit commerce template' : 'WhatsApp commerce templates'}
              </h1>
              <p className="mt-2 text-sm text-gray-500">
                {isEditing
                  ? `Editing "${editTarget.name}". Changes are sent to Meta for review.`
                  : simple
                  ? 'One message with 2 to 10 cards to swipe. Use your own photos or videos for anything: services, courses, rooms, events. No products needed.'
                  : 'Carousels, catalog and multi-product templates built from your products. Track approval in View Templates, then send them from Send Test Message or Campaigns.'}
              </p>
            </div>
          </div>

          {isEditing && (
            <div
              className={`mb-5 flex items-start gap-2 rounded-xl border p-4 text-sm ${
                willReplace ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-blue-200 bg-blue-50 text-blue-800'
              }`}
            >
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              {willReplace ? (
                <span>
                  <strong>Saving as a new template.</strong> Meta can&apos;t rename a template or change its language. &quot;{name}&quot; will be
                  submitted for review and &quot;{editTarget.name}&quot; will be deleted. Meta won&apos;t let you reuse the old name for 30 days.
                </span>
              ) : (
                <span>
                  <strong>Status: {String(editTarget.status).toUpperCase()}.</strong> Saving updates this template on Meta and sends it back for
                  review. Meta allows editing an approved template once every 24 hours and up to 10 times in 30 days. Cards keep their current
                  image or video unless you change it.
                </span>
              )}
            </div>
          )}

          {error && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              <span className="whitespace-pre-wrap">{error}</span>
              <button onClick={() => setError('')} className="ml-auto rounded p-1 hover:bg-red-100">
                <X size={16} />
              </button>
            </div>
          )}
          {success && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-700">
              <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
              <span>{success}</span>
              <button onClick={() => setSuccess('')} className="ml-auto rounded p-1 hover:bg-emerald-100">
                <X size={16} />
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-3 py-24 text-sm text-gray-500">
              <Loader2 className="animate-spin text-emerald-600" /> Loading products…
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
              <div className="space-y-6">
                {/* type */}
                {!simple && <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                  <h2 className="mb-4 text-sm font-bold text-gray-900">1. Template type</h2>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {KINDS.map((k) => {
                      const Icon = k.icon
                      const active = kind === k.id
                      return (
                        <button
                          key={k.id}
                          onClick={() => {
                            setKind(k.id)
                            setPreviewIndex(0)
                          }}
                          className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                            active
                              ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-500/20'
                              : 'border-gray-200 hover:border-gray-300'
                          }`}
                        >
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                              active ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-500'
                            }`}
                          >
                            <Icon size={18} />
                          </span>
                          <span>
                            <span className="block text-sm font-bold text-gray-900">{k.title}</span>
                            <span className="mt-0.5 block text-xs text-gray-500">{k.desc}</span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </section>}

                {/* basics */}
                <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                  <h2 className="mb-4 text-sm font-bold text-gray-900">{simple ? 1 : 2}. Basics</h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>Template name</label>
                      <input
                        className={inputClass}
                        value={name}
                        onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
                        placeholder="summer_sale_carousel"
                      />
                      <p className="mt-1 text-[11px] text-gray-400">Lowercase letters, numbers and _ only.</p>
                    </div>
                    <div>
                      <label className={labelClass}>Language</label>
                      <LanguageSelect className={inputClass} value={language} onChange={setLanguage} />
                    </div>
                    {!simple && <div className="sm:col-span-2">
                      <label className={labelClass}>
                        Catalogue {kind === 'MEDIA_CAROUSEL' ? '(optional, to pick card products)' : '(must be synced to Meta)'}
                      </label>
                      <select className={inputClass} value={catalogueId} onChange={(e) => setCatalogueId(e.target.value)}>
                        {kind === 'MEDIA_CAROUSEL' && <option value="">All my products</option>}
                        {kind !== 'MEDIA_CAROUSEL' && <option value="">Select a synced catalogue…</option>}
                        {catalogues.map((c) => (
                          <option key={c._id} value={c._id} disabled={kind !== 'MEDIA_CAROUSEL' && !c.metaCatalogId}>
                            {c.name} · {c.productIds.length} products
                            {c.metaCatalogId ? ' · synced' : ' · not synced'}
                          </option>
                        ))}
                      </select>
                      {kind !== 'MEDIA_CAROUSEL' && syncedCatalogues.length === 0 && (
                        <p className="mt-2 text-xs text-amber-600">
                          No catalogue is synced to Meta yet.{' '}
                          <Link href="/ecommerce/catalogues/list" className="font-semibold underline">
                            Sync one first
                          </Link>
                          , then connect it in{' '}
                          <Link href="/ecommerce/whatsapp" className="font-semibold underline">
                            WhatsApp Shop settings
                          </Link>
                          .
                        </p>
                      )}
                      {kind !== 'MEDIA_CAROUSEL' && (
                        <p className="mt-1 text-[11px] text-gray-400">
                          Catalog and multi-product templates use the catalogue connected to your WhatsApp number in{' '}
                          <Link href="/ecommerce/whatsapp" className="underline">
                            WhatsApp Shop
                          </Link>
                          .
                        </p>
                      )}
                    </div>}

                    {kind === 'MPM' && (
                      <div className="sm:col-span-2">
                        <label className={labelClass}>Header text (required, no variables)</label>
                        <input
                          className={inputClass}
                          maxLength={60}
                          value={headerText}
                          onChange={(e) => setHeaderText(e.target.value)}
                          placeholder="Our bestsellers"
                        />
                      </div>
                    )}

                    <div className="sm:col-span-2">
                      <label className={labelClass}>
                        Message body {kind.includes('CAROUSEL') ? '(shown above the cards)' : ''}
                      </label>
                      <WhatsAppEditor
                        maxLength={1024}
                        minHeight={110}
                        value={bodyText}
                        onChange={setBodyText}
                        placeholder="Hi {{1}}, check out this week's picks for you!"
                      />
                      {bodyExamples.length > 0 && (
                        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {bodyExamples.map((v, i) => (
                            <input
                              key={i}
                              className={inputClass}
                              value={v}
                              placeholder={`Sample for {{${i + 1}}}`}
                              onChange={(e) =>
                                setBodyExamples((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))
                              }
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    {(kind === 'CATALOG' || kind === 'MPM') && (
                      <>
                        <div>
                          <label className={labelClass}>Footer (optional)</label>
                          <input
                            className={inputClass}
                            maxLength={60}
                            value={footerText}
                            onChange={(e) => setFooterText(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Button text</label>
                          <input
                            className={inputClass}
                            maxLength={25}
                            value={buttonText}
                            placeholder={kind === 'CATALOG' ? 'View catalog' : 'View items'}
                            onChange={(e) => setButtonText(e.target.value)}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={labelClass}>Thumbnail product</label>
                          <select
                            className={inputClass}
                            value={thumbnailProductId}
                            onChange={(e) => setThumbnailProductId(e.target.value)}
                          >
                            <option value="">{kind === 'MPM' ? 'First product in the list' : 'Let WhatsApp choose'}</option>
                            {catalogueProducts.map((p) => (
                              <option key={p._id} value={p._id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </>
                    )}
                  </div>
                </section>

                {/* type specific */}
                {kind === 'MEDIA_CAROUSEL' && (
                  <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-sm font-bold text-gray-900">{simple ? 2 : 3}. Cards ({cards.length}/10)</h2>
                      {!simple && <button
                        type="button"
                        onClick={fillCardsFromProducts}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                      >
                        <Package size={14} /> Fill cards from products
                      </button>}
                    </div>

                    <div className="mb-5 grid grid-cols-1 gap-4 rounded-xl bg-gray-50 p-4 sm:grid-cols-2">
                      <div>
                        <label className={labelClass}>Card header (same for all cards)</label>
                        <div className="flex gap-2">
                          {(['IMAGE', 'VIDEO'] as const).map((f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => setCardHeaderFormat(f)}
                              className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold ${
                                cardHeaderFormat === f
                                  ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                                  : 'border-gray-200 bg-white text-gray-600'
                              }`}
                            >
                              {f === 'IMAGE' ? 'Image' : 'Video'}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className={labelClass}>Buttons (same for all cards)</label>
                        <select
                          className={inputClass}
                          value={buttonLayout.join(',')}
                          onChange={(e) => applyLayout(e.target.value.split(',') as ButtonType[])}
                        >
                          <option value="URL">1 link button</option>
                          <option value="QUICK_REPLY">1 quick reply</option>
                          <option value="QUICK_REPLY,URL">Quick reply + link</option>
                          <option value="URL,QUICK_REPLY">Link + quick reply</option>
                          <option value="QUICK_REPLY,QUICK_REPLY">2 quick replies</option>
                          <option value="URL,URL">2 link buttons</option>
                          <option value="PHONE_NUMBER">1 call button</option>
                          <option value="QUICK_REPLY,PHONE_NUMBER">Quick reply + call</option>
                          <option value="URL,PHONE_NUMBER">Link + call</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-4">
                      {cards.map((card, i) => (
                        <CardEditor
                          key={card.key}
                          index={i}
                          card={card}
                          format={cardHeaderFormat}
                          simple={simple}
                          products={catalogueProducts}
                          productById={productById}
                          canRemove={cards.length > 2}
                          onFocus={() => setPreviewIndex(i)}
                          onChange={(patch) => updateCard(card.key, patch)}
                          onButton={(b, patch) => updateCardButton(card.key, b, patch)}
                          onRemove={() => setCards((prev) => prev.filter((c) => c.key !== card.key))}
                        />
                      ))}
                    </div>

                    {cards.length < 10 && (
                      <button
                        type="button"
                        onClick={() => setCards((prev) => [...prev, newCard(buttonLayout)])}
                        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-200 py-3 text-sm font-semibold text-gray-500 hover:border-emerald-400 hover:text-emerald-600"
                      >
                        <Plus size={16} /> Add card
                      </button>
                    )}
                  </section>
                )}

                {kind === 'PRODUCT_CAROUSEL' && (
                  <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <h2 className="mb-1 text-sm font-bold text-gray-900">3. Products ({productCardIds.length}/10)</h2>
                    <p className="mb-4 text-xs text-gray-500">
                      Each card shows the product’s image, name and price straight from your Meta catalogue.
                    </p>
                    <div className="mb-4 grid grid-cols-1 gap-3 rounded-xl bg-gray-50 p-4 sm:grid-cols-3">
                      <div>
                        <label className={labelClass}>Card button</label>
                        <select
                          className={inputClass}
                          value={productButton.type}
                          onChange={(e) =>
                            setProductButton((b) => ({
                              ...b,
                              type: e.target.value as ButtonType,
                              text: e.target.value === 'SPM' ? 'View' : 'Buy now',
                            }))
                          }
                        >
                          <option value="SPM">View product (opens in WhatsApp)</option>
                          <option value="URL">Link to website</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Button text</label>
                        <input
                          className={inputClass}
                          maxLength={25}
                          value={productButton.text}
                          onChange={(e) => setProductButton((b) => ({ ...b, text: e.target.value }))}
                        />
                      </div>
                      {productButton.type === 'URL' && (
                        <div>
                          <label className={labelClass}>URL (use {'{{1}}'} for product id)</label>
                          <input
                            className={inputClass}
                            value={productButton.url}
                            placeholder="https://shop.com/p/{{1}}"
                            onChange={(e) => setProductButton((b) => ({ ...b, url: e.target.value }))}
                          />
                        </div>
                      )}
                    </div>
                    <ProductPicker
                      products={catalogueProducts}
                      selected={productCardIds}
                      max={10}
                      onChange={setProductCardIds}
                    />
                  </section>
                )}

                {kind === 'MPM' && (
                  <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-sm font-bold text-gray-900">
                        3. Sections ({sections.length}/10 · {totalSectionProducts}/30 products)
                      </h2>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={groupByCategory}
                          className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                        >
                          Group by category
                        </button>
                        <button
                          type="button"
                          disabled={sections.length >= 10}
                          onClick={() => setSections((s) => [...s, { key: uid(), title: '', productIds: [] }])}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Plus size={14} /> Section
                        </button>
                      </div>
                    </div>
                    {sections.length === 0 && (
                      <p className="rounded-xl bg-gray-50 p-6 text-center text-sm text-gray-500">
                        Add a section or group your catalogue products by category.
                      </p>
                    )}
                    <div className="space-y-4">
                      {sections.map((section) => (
                        <div key={section.key} className="rounded-xl border border-gray-200 p-4">
                          <div className="mb-3 flex gap-2">
                            <input
                              className={inputClass}
                              maxLength={24}
                              value={section.title}
                              placeholder="Section title (max 24)"
                              onChange={(e) =>
                                setSections((prev) =>
                                  prev.map((s) => (s.key === section.key ? { ...s, title: e.target.value } : s)),
                                )
                              }
                            />
                            <button
                              type="button"
                              onClick={() => setSections((prev) => prev.filter((s) => s.key !== section.key))}
                              className="rounded-lg border border-gray-200 px-3 text-gray-400 hover:text-red-500"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                          <ProductPicker
                            products={catalogueProducts}
                            selected={section.productIds}
                            max={30 - totalSectionProducts + section.productIds.length}
                            compact
                            onChange={(ids) =>
                              setSections((prev) =>
                                prev.map((s) => (s.key === section.key ? { ...s, productIds: ids } : s)),
                              )
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {((kind === 'MEDIA_CAROUSEL' && buttonLayout.includes('URL')) || (kind === 'PRODUCT_CAROUSEL' && productButton.type === 'URL')) && (
                  <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-gray-200 bg-white p-5 text-sm text-gray-800 shadow-sm">
                    <input type="checkbox" checked={trackCards} onChange={(e) => setTrackCards(e.target.checked)} className="mt-0.5 h-4 w-4 accent-emerald-600" />
                    <span><b>Show in the report which card&apos;s link was opened.</b> The link opens through your dashboard address first. Reply buttons are always counted. WhatsApp does not tell anyone about taps on call buttons.</span>
                  </label>
                )}
                <LegalConfirm kind="template" onChange={setLegalOk} />
                <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-gray-500">
                    {simple ? 'Carousels' : 'Commerce templates'} are submitted in the <b>Marketing</b> category. Meta usually reviews them within
                    minutes to a few hours.
                  </p>
                  <button
                    onClick={submit}
                    disabled={submitting || !legalOk}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                    {isEditing ? (willReplace ? 'Save as new template' : 'Save changes') : 'Submit to Meta'}
                  </button>
                </div>
              </div>

              {/* preview */}
              <aside className="lg:sticky lg:top-6 lg:self-start">
                <Preview
                  kind={kind}
                  headerText={headerText}
                  body={fillVars(bodyText, bodyExamples)}
                  footer={footerText}
                  buttonText={buttonText}
                  cards={cards}
                  cardHeaderFormat={cardHeaderFormat}
                  productCardIds={productCardIds}
                  productButton={productButton}
                  sections={sections}
                  thumbnailProductId={thumbnailProductId}
                  productById={productById}
                  index={previewIndex}
                  setIndex={setPreviewIndex}
                />
              </aside>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}

/* ============================================================ CARD EDITOR */

function CardEditor({
  simple,
  index,
  card,
  format,
  products,
  productById,
  canRemove,
  onChange,
  onButton,
  onRemove,
  onFocus,
}: {
  simple: boolean
  index: number
  card: Card
  format: 'IMAGE' | 'VIDEO'
  products: Product[]
  productById: Map<string, Product>
  canRemove: boolean
  onChange: (patch: Partial<Card>) => void
  onButton: (index: number, patch: Partial<CardButton>) => void
  onRemove: () => void
  onFocus: () => void
}) {
  const cardVars = varCount(card.body)

  useEffect(() => {
    if (card.bodyExamples.length !== cardVars) {
      onChange({ bodyExamples: Array.from({ length: cardVars }, (_, i) => card.bodyExamples[i] || '') })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardVars])

  const product = productById.get(card.productId)

  return (
    <div className="rounded-xl border border-gray-200 p-4" onFocusCapture={onFocus} onClick={onFocus}>
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wide text-gray-500">Card {index + 1}</span>
        {canRemove && (
          <button type="button" onClick={onRemove} className="text-gray-400 hover:text-red-500">
            <Trash2 size={15} />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {!simple && <div>
          <label className={labelClass}>Product (optional)</label>
          <select
            className={inputClass}
            value={card.productId}
            onChange={(e) => {
              const p = productById.get(e.target.value)
              onChange({
                productId: e.target.value,
                mediaSource: e.target.value && format === 'IMAGE' ? 'product' : card.mediaSource === 'product' ? 'upload' : card.mediaSource,
                body: card.body || (p ? `${p.name}${p.price != null ? ` – ${money(p)}` : ''}`.slice(0, 160) : ''),
              })
            }}
          >
            <option value="">No product</option>
            {products.map((p) => (
              <option key={p._id} value={p._id}>
                {p.name} {money(p) && `· ${money(p)}`}
              </option>
            ))}
          </select>
        </div>}
        <div>
          <label className={labelClass}>{format === 'IMAGE' ? 'Image' : 'Video'} source</label>
          <div className="flex gap-1.5">
            {(['product', 'upload', 'url'] as MediaSource[])
              .filter((s) => s !== 'product' || (format === 'IMAGE' && card.productId))
              .map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onChange({ mediaSource: s })}
                  className={`flex-1 rounded-lg border px-2 py-2 text-xs font-semibold ${
                    card.mediaSource === s
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                      : 'border-gray-200 text-gray-600'
                  }`}
                >
                  {s === 'product' ? 'Product photo' : s === 'upload' ? 'Upload' : 'URL'}
                </button>
              ))}
          </div>
        </div>

        {card.mediaSource === 'upload' && (
          <div className="sm:col-span-2">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-gray-300 p-3 text-sm text-gray-600 hover:border-emerald-400">
              <Upload size={16} />
              <span className="truncate">{card.file ? card.file.name : `Choose ${format === 'IMAGE' ? 'JPG/PNG (max 5 MB)' : 'MP4 (max 15 MB)'}`}</span>
              <input
                type="file"
                className="hidden"
                accept={format === 'IMAGE' ? 'image/jpeg,image/png' : 'video/mp4'}
                onChange={(e) => {
                  const file = e.target.files?.[0] || null
                  onChange({ file, previewUrl: file ? URL.createObjectURL(file) : '' })
                }}
              />
            </label>
          </div>
        )}
        {card.mediaSource === 'url' && (
          <div className="sm:col-span-2">
            <input
              className={inputClass}
              value={card.mediaUrl}
              placeholder={`https://… public ${format === 'IMAGE' ? 'JPG/PNG' : 'MP4'} link`}
              onChange={(e) => onChange({ mediaUrl: e.target.value })}
            />
          </div>
        )}
        {card.mediaSource === 'product' && product && (
          <p className="text-[11px] text-gray-400 sm:col-span-2">
            Uses the first photo of “{product.name}”. It must be a JPG or PNG.
          </p>
        )}

        <div className="sm:col-span-2">
          <label className={labelClass}>Card text (max 160)</label>
          <WhatsAppEditor
            maxLength={160}
            minHeight={64}
            value={card.body}
            onChange={(body) => onChange({ body })}
            placeholder={simple ? 'Weekend yoga class, Saturday 8 am' : 'Cotton tee – ₹499. Use code {{1}} for 10% off'}
          />
          {card.bodyExamples.length > 0 && (
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {card.bodyExamples.map((v, i) => (
                <input
                  key={i}
                  className={inputClass}
                  value={v}
                  placeholder={`Value for {{${i + 1}}}`}
                  onChange={(e) =>
                    onChange({ bodyExamples: card.bodyExamples.map((x, j) => (j === i ? e.target.value : x)) })
                  }
                />
              ))}
            </div>
          )}
        </div>

        {card.buttons.map((b, i) => (
          <div key={i} className="rounded-lg bg-gray-50 p-3 sm:col-span-2">
            <p className="mb-2 text-[11px] font-bold uppercase text-gray-500">
              Button {i + 1} · {b.type === 'URL' ? 'Link' : b.type === 'PHONE_NUMBER' ? 'Call' : 'Quick reply'}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                className={inputClass}
                maxLength={25}
                value={b.text}
                placeholder="Button label"
                onChange={(e) => onButton(i, { text: e.target.value })}
              />
              {b.type === 'URL' ? (
                <input
                  className={inputClass}
                  value={b.url}
                  placeholder={simple ? 'https://example.com' : 'https://shop.com/p/{{1}}'}
                  onChange={(e) => onButton(i, { url: e.target.value })}
                />
              ) : b.type === 'PHONE_NUMBER' ? (
                <input
                  type="tel"
                  aria-label="Phone number"
                  className={inputClass}
                  value={b.phone}
                  placeholder="+91 98765 43210"
                  onChange={(e) => onButton(i, { phone: e.target.value })}
                />
              ) : (
                <input
                  className={inputClass}
                  value={b.payload}
                  placeholder="Reply payload (optional)"
                  onChange={(e) => onButton(i, { payload: e.target.value })}
                />
              )}
            </div>
            {b.type === 'URL' && /\{\{1\}\}/.test(b.url || '') && (
              <p className="mt-1 text-[11px] text-gray-400">{'{{1}}'} is replaced with the card’s product id when sending.</p>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

/* ========================================================= PRODUCT PICKER */

function ProductPicker({
  products,
  selected,
  max,
  onChange,
  compact,
}: {
  products: Product[]
  selected: string[]
  max: number
  onChange: (ids: string[]) => void
  compact?: boolean
}) {
  const [q, setQ] = useState('')
  const filtered = products.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()))

  if (products.length === 0) {
    return (
      <p className="rounded-xl bg-gray-50 p-6 text-center text-sm text-gray-500">
        No products in this catalogue.{' '}
        <Link href="/ecommerce/catalogues/list" className="font-semibold text-emerald-600 underline">
          Add products
        </Link>
      </p>
    )
  }

  const toggle = (id: string) => {
    if (selected.includes(id)) onChange(selected.filter((x) => x !== id))
    else if (selected.length < max) onChange([...selected, id])
  }

  return (
    <div>
      <input className={`${inputClass} mb-3`} placeholder="Search products…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className={`grid gap-2 overflow-y-auto pr-1 ${compact ? 'max-h-56 grid-cols-2 sm:grid-cols-3' : 'max-h-80 grid-cols-2 sm:grid-cols-3'}`}>
        {filtered.map((p) => {
          const on = selected.includes(String(p._id))
          const order = selected.indexOf(String(p._id))
          return (
            <button
              key={p._id}
              type="button"
              onClick={() => toggle(String(p._id))}
              className={`relative flex items-center gap-2 rounded-xl border p-2 text-left text-xs ${
                on ? 'border-emerald-500 bg-emerald-50' : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              {p.imageUrl ? (
                <img src={p.imageUrl} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
              ) : (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-gray-400">
                  <ImageIcon size={16} />
                </span>
              )}
              <span className="min-w-0">
                <span className="block truncate font-semibold text-gray-900">{p.name}</span>
                <span className="text-gray-500">{money(p)}</span>
              </span>
              {on && (
                <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
                  {order + 1}
                </span>
              )}
            </button>
          )
        })}
      </div>
      <p className="mt-2 text-[11px] text-gray-400">
        {selected.length} selected · max {max}
      </p>
    </div>
  )
}

/* =============================================================== PREVIEW */

function Preview(props: {
  kind: Kind
  headerText: string
  body: string
  footer: string
  buttonText: string
  cards: Card[]
  cardHeaderFormat: 'IMAGE' | 'VIDEO'
  productCardIds: string[]
  productButton: CardButton
  sections: Section[]
  thumbnailProductId: string
  productById: Map<string, Product>
  index: number
  setIndex: (n: number) => void
}) {
  const { kind, productById } = props

  const carouselItems =
    kind === 'MEDIA_CAROUSEL'
      ? props.cards.map((c) => {
          const p = productById.get(c.productId)
          return {
            image: c.mediaSource === 'upload' ? c.previewUrl : c.mediaSource === 'url' ? c.mediaUrl : p?.imageUrl || '',
            title: '',
            text: fillVars(c.body, c.bodyExamples),
            buttons: c.buttons.map((b) => b.text || '…'),
            video: props.cardHeaderFormat === 'VIDEO',
          }
        })
      : props.productCardIds.map((id) => {
          const p = productById.get(id)
          return {
            image: p?.imageUrl || '',
            title: p?.name || '',
            text: money(p),
            buttons: [props.productButton.text || 'View'],
            video: false,
          }
        })

  const firstSectionProduct = props.sections[0]?.productIds[0]
  const thumb = productById.get(props.thumbnailProductId || firstSectionProduct || '')
  const idx = Math.min(props.index, Math.max(0, carouselItems.length - 1))

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
      <p className="mb-3 text-xs font-bold uppercase tracking-wide text-gray-500">Preview</p>
      <div className="rounded-xl bg-[#e5ddd5] p-3" style={{ minHeight: 360 }}>
        {/* main bubble */}
        <div className="max-w-[92%] rounded-lg rounded-tl-none bg-white p-2 text-[13px] text-gray-800 shadow-sm">
          {(kind === 'CATALOG' || kind === 'MPM') && (
            <div className="mb-2 flex items-center gap-2 rounded-md bg-gray-50 p-2">
              {thumb?.imageUrl ? (
                <img src={thumb.imageUrl} alt="" className="h-12 w-12 rounded object-cover" />
              ) : (
                <span className="flex h-12 w-12 items-center justify-center rounded bg-gray-200 text-gray-400">
                  <Store size={18} />
                </span>
              )}
              <div className="min-w-0 text-xs">
                <p className="truncate font-semibold">{kind === 'MPM' ? props.headerText || 'Header' : 'View our catalog'}</p>
                <p className="text-gray-500">
                  {kind === 'MPM'
                    ? `${props.sections.reduce((s, x) => s + x.productIds.length, 0)} items`
                    : 'Browse pictures and details of our offerings.'}
                </p>
              </div>
            </div>
          )}
          <p className="whitespace-pre-wrap">{props.body ? renderWhatsApp(props.body) : 'Your message body…'}</p>
          {props.footer && (kind === 'CATALOG' || kind === 'MPM') && (
            <p className="mt-1 text-[11px] text-gray-400">{props.footer}</p>
          )}
          {(kind === 'CATALOG' || kind === 'MPM') && (
            <div className="mt-2 border-t border-gray-100 pt-2 text-center text-[13px] font-semibold text-sky-600">
              {props.buttonText || (kind === 'CATALOG' ? 'View catalog' : 'View items')}
            </div>
          )}
        </div>

        {/* carousel */}
        {(kind === 'MEDIA_CAROUSEL' || kind === 'PRODUCT_CAROUSEL') && (
          <div className="mt-2">
            {carouselItems.length === 0 ? (
              <p className="mt-6 text-center text-xs text-gray-500">Add cards to preview them.</p>
            ) : (
              <>
                <div className="flex gap-2 overflow-hidden">
                  {carouselItems.slice(idx, idx + 2).map((item, i) => (
                    <div key={i} className="w-[72%] shrink-0 overflow-hidden rounded-lg bg-white shadow-sm">
                      <div className="flex h-32 items-center justify-center bg-gray-100">
                        {item.image && !item.video ? (
                          <img src={item.image} alt="" className="h-full w-full object-cover" />
                        ) : item.video && item.image ? (
                          <video src={item.image} className="h-full w-full object-cover" muted />
                        ) : (
                          <ImageIcon className="text-gray-300" />
                        )}
                      </div>
                      <div className="p-2 text-xs">
                        {item.title && <p className="font-semibold">{item.title}</p>}
                        <p className="whitespace-pre-wrap text-gray-700">{item.text ? renderWhatsApp(item.text) : '…'}</p>
                      </div>
                      {item.buttons.map((b, j) => (
                        <div key={j} className="border-t border-gray-100 py-1.5 text-center text-xs font-semibold text-sky-600">
                          {b}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex items-center justify-center gap-3 text-xs text-gray-600">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => props.setIndex(idx - 1)}
                    className="rounded-full bg-white p-1 shadow disabled:opacity-40"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  {idx + 1}/{carouselItems.length}
                  <button
                    type="button"
                    disabled={idx >= carouselItems.length - 1}
                    onClick={() => props.setIndex(idx + 1)}
                    className="rounded-full bg-white p-1 shadow disabled:opacity-40"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
