/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/set-state-in-effect */
'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import Sidebar from '@/components/Sidebar'
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  Loader2,
  RefreshCw,
  ShoppingCart,
  Store,
  Unlink,
  X,
} from 'lucide-react'

type State = {
  wabaId: string
  phoneNumberId: string
  phoneNumbers: { phoneNumberId: string; label: string }[]
  catalogues: {
    _id: string
    name: string
    metaCatalogId: string | null
    metaSyncStatus?: string
    productCount: number
  }[]
  connectedCatalogs: { id: string; name: string }[]
  commerceSettings: { isCartEnabled: boolean; isCatalogVisible: boolean } | null
  errors: string[]
}

export default function WhatsAppShopPage() {
  const [data, setData] = useState<State | null>(null)
  const [phoneId, setPhoneId] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const load = useCallback(async (pid?: string) => {
    setLoading(true)
    try {
      const res = await fetch(`/api/ecommerce/whatsapp-commerce${pid ? `?phoneNumberId=${pid}` : ''}`)
      const json = await res.json()
      if (!json.success) throw new Error(json.message)
      setData(json)
      setPhoneId(json.phoneNumberId || '')
    } catch (e: any) {
      setError(e?.message || 'Could not load WhatsApp shop settings.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const post = async (body: any, key: string) => {
    setBusy(key)
    setError('')
    setSuccess('')
    try {
      const res = await fetch('/api/ecommerce/whatsapp-commerce', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, phoneNumberId: phoneId }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.message)
      setSuccess(json.message)
      await load(phoneId)
    } catch (e: any) {
      setError(e?.message || 'Request failed.')
    } finally {
      setBusy('')
    }
  }

  const connectedIds = new Set((data?.connectedCatalogs || []).map((c) => c.id))
  const settings = data?.commerceSettings

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <Sidebar />
      <main className="min-h-screen min-w-0 md:ml-64">
        <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-8">
          <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600">
                <Store size={14} /> E-commerce
              </div>
              <h1 className="text-2xl font-bold tracking-tight">WhatsApp Shop</h1>
              <p className="mt-2 text-sm text-gray-500">
                Connect a synced catalogue to your WhatsApp number so customers can browse products, add them to a
                cart and send you orders.
              </p>
            </div>
            <button
              onClick={() => load(phoneId)}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>

          {error && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle size={18} className="mt-0.5 shrink-0" /> <span>{error}</span>
              <button onClick={() => setError('')} className="ml-auto">
                <X size={16} />
              </button>
            </div>
          )}
          {success && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-700">
              <CheckCircle2 size={18} className="mt-0.5 shrink-0" /> <span>{success}</span>
              <button onClick={() => setSuccess('')} className="ml-auto">
                <X size={16} />
              </button>
            </div>
          )}

          {loading && !data ? (
            <div className="flex items-center justify-center gap-3 py-24 text-sm text-gray-500">
              <Loader2 className="animate-spin text-emerald-600" /> Loading…
            </div>
          ) : data ? (
            <div className="space-y-6">
              {data.errors.length > 0 && (
                <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 text-xs text-amber-800">
                  {data.errors.map((e, i) => (
                    <p key={i}>{e}</p>
                  ))}
                </div>
              )}

              {/* phone + settings */}
              <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="text-sm font-bold">Shop settings for your number</h2>
                    <p className="mt-1 text-xs text-gray-500">WABA {data.wabaId || '—'}</p>
                  </div>
                  {data.phoneNumbers.length > 1 && (
                    <select
                      className="rounded-xl border border-gray-200 px-3 py-2 text-sm"
                      value={phoneId}
                      onChange={(e) => {
                        setPhoneId(e.target.value)
                        load(e.target.value)
                      }}
                    >
                      {data.phoneNumbers.map((n) => (
                        <option key={n.phoneNumberId} value={n.phoneNumberId}>
                          {n.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {settings ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Toggle
                      icon={<Store size={18} />}
                      title="Show catalog"
                      desc="Shop icon and catalog button appear in your chat header and business profile."
                      on={settings.isCatalogVisible}
                      busy={busy === 'visible'}
                      onClick={() =>
                        post(
                          { action: 'settings', isCatalogVisible: !settings.isCatalogVisible, isCartEnabled: settings.isCartEnabled },
                          'visible',
                        )
                      }
                    />
                    <Toggle
                      icon={<ShoppingCart size={18} />}
                      title="Enable cart"
                      desc="Customers can add products to a cart and send you an order."
                      on={settings.isCartEnabled}
                      busy={busy === 'cart'}
                      onClick={() =>
                        post(
                          { action: 'settings', isCartEnabled: !settings.isCartEnabled, isCatalogVisible: settings.isCatalogVisible },
                          'cart',
                        )
                      }
                    />
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">Commerce settings are not available for this number.</p>
                )}
              </section>

              {/* catalogues */}
              <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
                <div className="border-b border-gray-100 p-5">
                  <h2 className="text-sm font-bold">Catalogue connected to WhatsApp</h2>
                  <p className="mt-1 text-xs text-gray-500">
                    WhatsApp allows one connected catalogue per business account. Catalog and multi-product messages use
                    it.
                  </p>
                </div>

                {data.connectedCatalogs.length > 0 && (
                  <div className="border-b border-gray-100 bg-emerald-50/50 px-5 py-3 text-sm">
                    Connected:{' '}
                    {data.connectedCatalogs.map((c) => (
                      <span key={c.id} className="font-semibold text-emerald-700">
                        {c.name} ({c.id}){' '}
                      </span>
                    ))}
                  </div>
                )}

                {data.catalogues.length === 0 ? (
                  <p className="p-10 text-center text-sm text-gray-500">
                    No catalogues yet.{' '}
                    <Link href="/ecommerce/catalogues" className="font-semibold text-emerald-600 underline">
                      Create one
                    </Link>
                  </p>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {data.catalogues.map((c) => {
                      const connected = !!c.metaCatalogId && connectedIds.has(c.metaCatalogId)
                      return (
                        <div key={c._id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold">{c.name}</p>
                            <p className="text-xs text-gray-500">
                              {c.productCount} products ·{' '}
                              {c.metaCatalogId ? `Meta catalog ${c.metaCatalogId}` : 'Not synced to Meta'}
                              {c.metaSyncStatus === 'ERROR' && <span className="text-red-600"> · last sync had errors</span>}
                            </p>
                          </div>
                          {!c.metaCatalogId ? (
                            <Link
                              href="/ecommerce/catalogues/list"
                              className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                            >
                              Sync to Meta first
                            </Link>
                          ) : connected ? (
                            <button
                              onClick={() => post({ action: 'unlink', metaCatalogId: c.metaCatalogId }, c._id)}
                              disabled={!!busy}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              {busy === c._id ? <Loader2 size={13} className="animate-spin" /> : <Unlink size={13} />}
                              Disconnect
                            </button>
                          ) : (
                            <button
                              onClick={() => post({ action: 'link', metaCatalogId: c.metaCatalogId }, c._id)}
                              disabled={!!busy}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              {busy === c._id ? <Loader2 size={13} className="animate-spin" /> : <Link2 size={13} />}
                              {data.connectedCatalogs.length ? 'Connect (replaces current)' : 'Connect'}
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>

              <p className="text-xs text-gray-500">
                Orders customers send from the cart appear in{' '}
                <Link href="/ecommerce/orders" className="font-semibold text-emerald-600 underline">
                  Orders
                </Link>
                . If connecting fails, check that your access token has the <code>catalog_management</code> permission and
                that the catalogue belongs to the same Business as your WhatsApp account.
              </p>
            </div>
          ) : null}
        </div>
      </main>
    </div>
  )
}

function Toggle({
  icon,
  title,
  desc,
  on,
  busy,
  onClick,
}: {
  icon: React.ReactNode
  title: string
  desc: string
  on: boolean
  busy: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className="flex items-start gap-3 rounded-xl border border-gray-200 p-4 text-left hover:border-gray-300 disabled:opacity-60"
    >
      <span className={`mt-0.5 ${on ? 'text-emerald-600' : 'text-gray-400'}`}>{icon}</span>
      <span className="flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="mt-0.5 block text-xs text-gray-500">{desc}</span>
      </span>
      <span className={`relative mt-1 h-5 w-9 shrink-0 rounded-full transition ${on ? 'bg-emerald-600' : 'bg-gray-300'}`}>
        {busy ? (
          <Loader2 size={12} className="absolute left-3 top-1 animate-spin text-white" />
        ) : (
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${on ? 'left-4' : 'left-0.5'}`} />
        )}
      </span>
    </button>
  )
}
