/* eslint-disable @typescript-eslint/no-explicit-any */
 
'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Sidebar from '@/components/Sidebar'
import MessageContactButton from '@/components/MessageContactButton'
import { AlertCircle, ChevronRight, Loader2, MapPin, Package, RefreshCw, Search, Settings, Truck, ShoppingCart, X } from 'lucide-react'

type Order = {
  _id: string
  orderNumber?: string
  phone: string
  customerName?: string
  items: { productId: string; name: string; quantity: number; itemPrice: number; currency: string }[]
  total: number
  currency: string
  status: 'NEW' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED'
  checkoutStep?: 'ADDRESS' | 'PAYMENT' | 'DONE'
  paymentMethod?: 'COD' | 'ONLINE' | null
  paymentStatus?: 'UNPAID' | 'PENDING' | 'PAID' | 'REFUNDED'
  address?: string
  stockIssues?: any[]
  createdAt: string
}

const STATUSES: Order['status'][] = ['NEW', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED']

const STATUS_STYLE: Record<string, string> = {
  NEW: 'bg-sky-50 text-sky-700 border-sky-100',
  CONFIRMED: 'bg-violet-50 text-violet-700 border-violet-100',
  SHIPPED: 'bg-amber-50 text-amber-700 border-amber-100',
  DELIVERED: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  CANCELLED: 'bg-red-50 text-red-700 border-red-100',
}

const PAY_STYLE: Record<string, string> = {
  PAID: 'bg-emerald-50 text-emerald-700',
  PENDING: 'bg-amber-50 text-amber-700',
  UNPAID: 'bg-gray-100 text-gray-600',
  REFUNDED: 'bg-red-50 text-red-700',
}

function fmt(amount: number, currency: string) {
  const symbol = ({ INR: '₹', USD: '$', EUR: '€', GBP: '£' } as Record<string, string>)[currency] ?? `${currency} `
  return `${symbol}${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}

function checkoutLabel(o: Order) {
  if (o.status === 'CANCELLED') return null
  if (o.checkoutStep === 'ADDRESS') return 'Waiting for address'
  if (o.checkoutStep === 'PAYMENT') return 'Choosing payment'
  return null
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([])
  const [filter, setFilter] = useState('')
  const [payment, setPayment] = useState('')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (payment) params.set('payment', payment)
      if (query.trim()) params.set('q', query.trim())
      const res = await fetch(`/api/ecommerce/orders?${params}`)
      const data = await res.json()
      if (!data.success) throw new Error(data.message)
      setOrders(data.orders || [])
    } catch (e: any) {
      setError(e?.message || 'Could not load orders.')
    } finally {
      setLoading(false)
    }
  }, [payment, query])

  useEffect(() => {
    const t = setTimeout(load, query ? 300 : 0)
    return () => clearTimeout(t)
  }, [load, query])

  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    orders.forEach((o) => (c[o.status] = (c[o.status] || 0) + 1))
    return c
  }, [orders])

  const active = orders.filter((o) => o.status !== 'CANCELLED')
  const revenue = active.reduce((s, o) => s + Number(o.total || 0), 0)
  const collected = active.filter((o) => o.paymentStatus === 'PAID').reduce((s, o) => s + Number(o.total || 0), 0)
  const currency = orders[0]?.currency || 'INR'
  const shown = filter ? orders.filter((o) => o.status === filter) : orders

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <Sidebar />
      <main className="min-h-screen min-w-0 md:ml-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
          <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-600">
                <ShoppingCart size={14} /> E-commerce
              </div>
              <h1 className="text-2xl font-bold tracking-tight">WhatsApp orders</h1>
              <p className="mt-2 text-sm text-gray-500">
                Orders from the WhatsApp cart. Customers share their address and choose COD or online payment in chat.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/ecommerce/shipping"
                className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                <Truck size={16} /> Shipping apps
              </Link>
              <Link
                href="/ecommerce/orders/settings"
                className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                <Settings size={16} /> Order settings
              </Link>
              <button
                onClick={load}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
              >
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
              </button>
            </div>
          </div>

          {error && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle size={18} className="mt-0.5 shrink-0" /> {error}
              <button onClick={() => setError('')} className="ml-auto">
                <X size={16} />
              </button>
            </div>
          )}

          <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Orders" value={String(orders.length)} />
            <Stat label="New (to confirm)" value={String(counts.NEW || 0)} />
            <Stat label="Order value" value={fmt(revenue, currency)} hint="excl. cancelled" />
            <Stat label="Collected" value={fmt(collected, currency)} hint="paid orders" />
          </div>

          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2">
              {['', ...STATUSES].map((s) => (
                <button
                  key={s || 'all'}
                  onClick={() => setFilter(s)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                    filter === s ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-gray-200 bg-white text-gray-600'
                  }`}
                >
                  {s ? `${s.charAt(0)}${s.slice(1).toLowerCase()} (${counts[s] || 0})` : `All (${orders.length})`}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Order #, phone or name"
                  className="w-56 rounded-xl border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <select
                value={payment}
                onChange={(e) => setPayment(e.target.value)}
                className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">All payments</option>
                <option value="PAID">Paid</option>
                <option value="PENDING">Link sent</option>
                <option value="UNPAID">Unpaid / COD</option>
              </select>
            </div>
          </div>

          <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            {loading && orders.length === 0 ? (
              <div className="flex items-center justify-center gap-3 py-20 text-sm text-gray-500">
                <Loader2 className="animate-spin text-emerald-600" /> Loading orders…
              </div>
            ) : shown.length === 0 ? (
              <div className="px-5 py-16 text-center">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gray-100 text-gray-400">
                  <Package />
                </div>
                <p className="font-semibold">No orders here</p>
                <p className="mt-1 text-sm text-gray-500">
                  Turn on the cart in{' '}
                  <Link href="/ecommerce/whatsapp" className="font-semibold text-emerald-600 underline">
                    WhatsApp Shop
                  </Link>{' '}
                  so customers can order from chat.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {shown.map((o) => {
                  const step = checkoutLabel(o)
                  const count = o.items.reduce((s, i) => s + i.quantity, 0)
                  return (
                    <div key={o._id} className="flex items-center gap-2 pr-5 hover:bg-gray-50">
                    <Link
                      href={`/ecommerce/orders/${o._id}`}
                      className="flex min-w-0 flex-1 flex-col gap-3 p-5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold">#{o.orderNumber || o._id.slice(-6)}</span>
                          <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${STATUS_STYLE[o.status]}`}>{o.status}</span>
                          <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${PAY_STYLE[o.paymentStatus || 'UNPAID']}`}>
                            {o.paymentMethod === 'COD' ? 'COD · ' : o.paymentMethod === 'ONLINE' ? 'Online · ' : ''}
                            {o.paymentStatus === 'PENDING' ? 'LINK SENT' : o.paymentStatus || 'UNPAID'}
                          </span>
                          {step && <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">{step}</span>}
                          {!!o.stockIssues?.length && o.status === 'NEW' && (
                            <span className="rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">Stock issue</span>
                          )}
                        </div>
                        <p className="mt-1 text-sm text-gray-700">
                          {o.customerName || `+${o.phone}`}
                          {o.customerName && <span className="text-gray-400"> · +{o.phone}</span>}
                          <span className="text-gray-400"> · {new Date(o.createdAt).toLocaleString('en-IN')}</span>
                        </p>
                        <p className="mt-0.5 truncate text-xs text-gray-500">
                          {count} item{count === 1 ? '' : 's'}: {o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                        </p>
                        {o.address && (
                          <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-gray-400">
                            <MapPin size={11} /> {o.address}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <p className="text-lg font-bold">{fmt(o.total, o.currency)}</p>
                        <ChevronRight size={18} className="text-gray-300" />
                      </div>
                    </Link>
                    <MessageContactButton phone={o.phone} />
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-sm text-gray-500">{label}</p>
      <p className="mt-2 text-2xl font-bold">{value}</p>
      {hint && <p className="text-[11px] text-gray-400">{hint}</p>}
    </div>
  )
}
