/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/set-state-in-effect */
'use client'

import { use, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import Sidebar from '@/components/Sidebar'
import ShipOrder from '@/components/ecommerce/ShipOrder'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  RefreshCw,
  Send,
  Truck,
  X,
  XCircle,
} from 'lucide-react'

const FLOW = ['NEW', 'CONFIRMED', 'SHIPPED', 'DELIVERED'] as const

const STATUS_STYLE: Record<string, string> = {
  NEW: 'bg-sky-50 text-sky-700 border-sky-100',
  CONFIRMED: 'bg-violet-50 text-violet-700 border-violet-100',
  SHIPPED: 'bg-amber-50 text-amber-700 border-amber-100',
  DELIVERED: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  CANCELLED: 'bg-red-50 text-red-700 border-red-100',
}

const EVENT_ICON: Record<string, any> = {
  created: Package,
  address: MapPin,
  payment: CreditCard,
  status: CheckCircle2,
  message: MessageCircle,
  stock: Package,
  note: Clock,
  error: AlertCircle,
}

function fmt(amount: number, currency = 'INR') {
  const symbol = ({ INR: '₹', USD: '$', EUR: '€', GBP: '£' } as Record<string, string>)[currency] ?? `${currency} `
  return `${symbol}${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}

const card = 'rounded-2xl border border-gray-200 bg-white p-5 shadow-sm'
const input =
  'w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [order, setOrder] = useState<any>(null)
  const [messages, setMessages] = useState<any[]>([])
  const [windowOpen, setWindowOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [notify, setNotify] = useState(true)

  const [address, setAddress] = useState('')
  const [note, setNote] = useState('')
  const [trackingNumber, setTrackingNumber] = useState('')
  const [trackingUrl, setTrackingUrl] = useState('')
  const [reply, setReply] = useState('')
  const [stockBlock, setStockBlock] = useState<{ status: string; message: string } | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/ecommerce/orders/${id}`)
      const data = await res.json()
      if (!data.success) throw new Error(data.message)
      setOrder(data.order)
      setMessages(data.messages || [])
      setWindowOpen(!!data.windowOpen)
      setAddress(data.order.address || '')
      setNote(data.order.internalNote || '')
      setTrackingNumber(data.order.trackingNumber || '')
      setTrackingUrl(data.order.trackingUrl || '')
    } catch (e: any) {
      setError(e?.message || 'Could not load the order.')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  const act = async (action: string, body: any = {}, key = action) => {
    setBusy(key)
    setError('')
    setNotice('')
    try {
      const res = await fetch(`/api/ecommerce/orders/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...body }),
      })
      const data = await res.json()
      if (!data.success) {
        if (res.status === 409 && action === 'status') {
          setStockBlock({ status: body.status, message: data.message })
          return
        }
        throw new Error(data.message)
      }
      if (data.notifyError) setNotice(`Saved, but the customer was not notified: ${data.notifyError}`)
      else if (data.notified) setNotice('Saved and the customer was notified on WhatsApp.')
      else if (data.message) setNotice(data.message)
      else if (action === 'checkPayment') setNotice(`Razorpay status: ${data.paymentStatus}`)
      else setNotice('Saved.')
      await load()
    } catch (e: any) {
      setError(e?.message || 'Action failed.')
    } finally {
      setBusy('')
    }
  }

  const setStatus = (status: string, force = false) => {
    setStockBlock(null)
    act(
      'status',
      {
        status,
        notify,
        force,
        ...(status === 'SHIPPED' ? { trackingNumber, trackingUrl } : {}),
      },
      `status-${status}`,
    )
  }

  if (loading) {
    return (
      <Shell>
        <div className="flex items-center justify-center gap-3 py-24 text-sm text-gray-500">
          <Loader2 className="animate-spin text-emerald-600" /> Loading order…
        </div>
      </Shell>
    )
  }
  if (!order) {
    return (
      <Shell>
        <p className="py-24 text-center text-sm text-gray-500">{error || 'Order not found.'}</p>
      </Shell>
    )
  }

  const stepIndex = FLOW.indexOf(order.status)
  const next = order.status !== 'CANCELLED' && stepIndex < FLOW.length - 1 ? FLOW[stepIndex + 1] : null

  return (
    <Shell>
      <Link href="/ecommerce/orders" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-emerald-600">
        <ArrowLeft size={14} /> All orders
      </Link>

      {/* header */}
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold">Order #{order.orderNumber || order._id.slice(-6)}</h1>
            <span className={`rounded-md border px-2 py-0.5 text-xs font-bold ${STATUS_STYLE[order.status]}`}>{order.status}</span>
          </div>
          <p className="mt-1 text-sm text-gray-500">
            Placed {new Date(order.createdAt).toLocaleString('en-IN')} · {fmt(order.total, order.currency)}
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-600">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          Notify customer on WhatsApp
        </label>
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle size={18} className="mt-0.5 shrink-0" /> {error}
          <button onClick={() => setError('')} className="ml-auto">
            <X size={16} />
          </button>
        </div>
      )}
      {notice && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-sky-100 bg-sky-50 p-4 text-sm text-sky-700">
          {notice}
          <button onClick={() => setNotice('')} className="ml-auto">
            <X size={16} />
          </button>
        </div>
      )}
      {stockBlock && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <p className="font-semibold">Can&apos;t mark as {stockBlock.status.toLowerCase()}</p>
          <p className="mt-1">{stockBlock.message}</p>
          <div className="mt-3 flex gap-2">
            <button onClick={() => setStatus(stockBlock.status, true)} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white">
              Continue anyway
            </button>
            <button onClick={() => setStockBlock(null)} className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* progress */}
      <div className={`${card} mb-6`}>
        {order.status === 'CANCELLED' ? (
          <p className="flex items-center gap-2 text-sm font-semibold text-red-600">
            <XCircle size={18} /> This order was cancelled{order.stockApplied ? '' : ' and stock was restored'}.
          </p>
        ) : (
          <div className="flex items-center">
            {FLOW.map((s, i) => (
              <div key={s} className="flex flex-1 items-center last:flex-none">
                <div className="flex flex-col items-center gap-1">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                      i <= stepIndex ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-400'
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span className={`text-[11px] font-semibold ${i <= stepIndex ? 'text-emerald-700' : 'text-gray-400'}`}>
                    {s.charAt(0) + s.slice(1).toLowerCase()}
                  </span>
                </div>
                {i < FLOW.length - 1 && <div className={`mx-2 h-0.5 flex-1 ${i < stepIndex ? 'bg-emerald-600' : 'bg-gray-200'}`} />}
              </div>
            ))}
          </div>
        )}

        {order.status !== 'CANCELLED' && order.status !== 'DELIVERED' && (
          <div className="mt-5 flex flex-col gap-3 border-t border-gray-100 pt-4">
            {next === 'SHIPPED' && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input className={input} placeholder="Tracking number (optional)" value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} />
                <input className={input} placeholder="Tracking link (optional)" value={trackingUrl} onChange={(e) => setTrackingUrl(e.target.value)} />
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {next && (
                <button
                  onClick={() => setStatus(next)}
                  disabled={!!busy}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busy === `status-${next}` ? <Loader2 size={15} className="animate-spin" /> : next === 'SHIPPED' ? <Truck size={15} /> : <CheckCircle2 size={15} />}
                  Mark as {next.toLowerCase()}
                </button>
              )}
              <button
                onClick={() => confirm('Cancel this order? Stock will be restored.') && setStatus('CANCELLED')}
                disabled={!!busy}
                className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                <XCircle size={15} /> Cancel order
              </button>
            </div>
            <p className="text-[11px] text-gray-400">
              Stock is reduced when you confirm, and restored if you cancel. Inside 24h of the customer&apos;s last message
              updates go as chat; after that they use your approved status templates.
            </p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          {/* items */}
          <section className={card}>
            <h2 className="mb-3 text-sm font-bold">Items</h2>
            {!!order.stockIssues?.length && order.status === 'NEW' && (
              <p className="mb-3 rounded-lg bg-red-50 p-2 text-xs text-red-700">
                Low stock: {order.stockIssues.map((s: any) => `${s.name} (${s.available} left, ${s.requested} ordered)`).join(', ')}
              </p>
            )}
            <div className="divide-y divide-gray-100">
              {order.items.map((i: any, idx: number) => (
                <div key={idx} className="flex justify-between gap-4 py-2 text-sm">
                  <span>
                    <span className="font-semibold">{i.quantity} ×</span> {i.name}
                    <span className="text-gray-400"> · {fmt(i.itemPrice, i.currency)} each</span>
                  </span>
                  <span className="shrink-0 font-semibold">{fmt(i.itemPrice * i.quantity, i.currency)}</span>
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between border-t border-gray-200 pt-3 text-base font-bold">
              <span>Total</span>
              <span>{fmt(order.total, order.currency)}</span>
            </div>
            {order.note && <p className="mt-3 rounded-lg bg-gray-50 p-2 text-xs text-gray-600">Customer note: “{order.note}”</p>}
          </section>

          {/* timeline */}
          <section className={card}>
            <h2 className="mb-4 text-sm font-bold">Timeline</h2>
            <ol className="space-y-3">
              {[...(order.events || [])].reverse().map((e: any, idx: number) => {
                const Icon = EVENT_ICON[e.type] || Clock
                return (
                  <li key={idx} className="flex gap-3 text-sm">
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                        e.type === 'error' ? 'bg-red-50 text-red-600' : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      <Icon size={14} />
                    </span>
                    <div className="min-w-0">
                      <p className={`break-words ${e.type === 'error' ? 'text-red-700' : 'text-gray-800'}`}>{e.text}</p>
                      <p className="text-[11px] text-gray-400">
                        {new Date(e.at).toLocaleString('en-IN')} · {e.by === 'system' ? 'Automatic' : e.by === 'customer' ? 'Customer' : e.by === 'razorpay' ? 'Razorpay' : 'Team'}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ol>
          </section>

          {/* chat */}
          <section className={card}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold">Conversation</h2>
              <Link href={`/chat?phone=${order.phone}`} className="text-xs font-semibold text-emerald-600 hover:underline">
                Open in Live Chat
              </Link>
            </div>
            <div className="max-h-80 space-y-2 overflow-y-auto rounded-xl bg-[#efeae2] p-3">
              {messages.length === 0 && <p className="text-center text-xs text-gray-500">No messages yet.</p>}
              {messages.map((m) => (
                <div key={m._id} className={`flex ${m.direction === 'out' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[80%] whitespace-pre-wrap rounded-lg px-3 py-1.5 text-xs shadow-sm ${
                      m.direction === 'out' ? 'bg-[#d9fdd3]' : 'bg-white'
                    }`}
                  >
                    {m.text || `[${m.messageType}]`}
                    <p className="mt-0.5 text-right text-[10px] text-gray-400">
                      {new Date(m.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                      {m.status === 'failed' && <span className="text-red-500"> · failed{m.error ? `: ${m.error}` : ''}</span>}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <input
                className={input}
                placeholder={windowOpen ? 'Message the customer…' : 'Customer is outside the 24h window'}
                disabled={!windowOpen}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
              />
              <button
                onClick={() => act('message', { text: reply }, 'message').then(() => setReply(''))}
                disabled={!windowOpen || !reply.trim() || !!busy}
                className="rounded-xl bg-emerald-600 px-3 text-white disabled:opacity-40"
              >
                {busy === 'message' ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              </button>
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          {/* customer */}
          <section className={card}>
            <h2 className="mb-3 text-sm font-bold">Customer</h2>
            <p className="font-semibold">{order.customerName || 'WhatsApp customer'}</p>
            <p className="text-sm text-gray-500">+{order.phone}</p>
            <p className={`mt-2 text-[11px] font-semibold ${windowOpen ? 'text-emerald-600' : 'text-gray-400'}`}>
              {windowOpen ? '● Chat window open' : '○ Outside 24h chat window'}
            </p>
          </section>

          {/* address */}
          <section className={card}>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-bold">Delivery address</h2>
              {order.checkoutStep === 'ADDRESS' && <span className="text-[11px] font-semibold text-amber-600">Waiting for customer</span>}
            </div>
            <textarea className={`${input} min-h-[90px]`} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="No address yet" />
            <div className="mt-2 flex gap-2">
              <button
                onClick={() => act('address', { address }, 'address')}
                disabled={!!busy || address === (order.address || '')}
                className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                Save
              </button>
              <button
                onClick={() => act('askAddress', {}, 'askAddress')}
                disabled={!!busy || !windowOpen}
                className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:opacity-40"
              >
                Ask customer again
              </button>
            </div>
          </section>

          {/* payment */}
          <section className={card}>
            <h2 className="mb-3 text-sm font-bold">Payment</h2>
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-gray-500">Method</dt>
                <dd className="font-semibold">
                  {order.paymentMethod === 'COD' ? 'Cash on delivery' : order.paymentMethod === 'ONLINE' ? 'Online (Razorpay)' : order.checkoutStep === 'DONE' ? '—' : 'Not chosen yet'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Status</dt>
                <dd className={`font-semibold ${order.paymentStatus === 'PAID' ? 'text-emerald-600' : order.paymentStatus === 'PENDING' ? 'text-amber-600' : 'text-gray-700'}`}>
                  {order.paymentStatus === 'PENDING' ? 'Link sent, not paid' : order.paymentStatus}
                </dd>
              </div>
              {order.paidAt && (
                <div className="flex justify-between">
                  <dt className="text-gray-500">Paid on</dt>
                  <dd>{new Date(order.paidAt).toLocaleString('en-IN')}</dd>
                </div>
              )}
              {order.paymentId && (
                <div className="flex justify-between gap-2">
                  <dt className="text-gray-500">Payment ID</dt>
                  <dd className="truncate font-mono text-xs">{order.paymentId}</dd>
                </div>
              )}
              {order.paymentLinkUrl && (
                <div className="flex justify-between gap-2">
                  <dt className="text-gray-500">Link</dt>
                  <dd className="truncate">
                    <a href={order.paymentLinkUrl} target="_blank" rel="noreferrer" className="text-xs text-emerald-600 underline">
                      {order.paymentLinkUrl}
                    </a>
                  </dd>
                </div>
              )}
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              {order.paymentStatus !== 'PAID' ? (
                <>
                  <button onClick={() => act('markPaid', { notify }, 'markPaid')} disabled={!!busy} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">
                    Mark as paid
                  </button>
                  <button onClick={() => act('paymentLink', {}, 'paymentLink')} disabled={!!busy} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:opacity-40">
                    {order.paymentLinkUrl ? 'New payment link' : 'Send payment link'}
                  </button>
                  {order.paymentLinkId && (
                    <button onClick={() => act('checkPayment', {}, 'checkPayment')} disabled={!!busy} className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:opacity-40">
                      <RefreshCw size={12} /> Check payment
                    </button>
                  )}
                </>
              ) : (
                <button onClick={() => act('markUnpaid', {}, 'markUnpaid')} disabled={!!busy} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 disabled:opacity-40">
                  Mark as unpaid
                </button>
              )}
            </div>
          </section>

          <ShipOrder key={`${order.shipment?.state}-${order.address}`} order={order} onDone={load} />

          {/* shipping */}
          {(order.trackingNumber || order.trackingUrl) && (
            <section className={card}>
              <h2 className="mb-2 text-sm font-bold">Shipping</h2>
              {order.trackingNumber && <p className="text-sm">Tracking: <span className="font-mono">{order.trackingNumber}</span></p>}
              {order.trackingUrl && (
                <a href={order.trackingUrl} target="_blank" rel="noreferrer" className="break-all text-xs text-emerald-600 underline">
                  {order.trackingUrl}
                </a>
              )}
            </section>
          )}

          {/* note */}
          <section className={card}>
            <h2 className="mb-2 text-sm font-bold">Internal note</h2>
            <textarea className={`${input} min-h-[70px]`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Only your team sees this" />
            <button
              onClick={() => act('note', { internalNote: note }, 'note')}
              disabled={!!busy || note === (order.internalNote || '')}
              className="mt-2 rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
            >
              Save note
            </button>
          </section>
        </aside>
      </div>
    </Shell>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <Sidebar />
      <main className="min-h-screen min-w-0 md:ml-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">{children}</div>
      </main>
    </div>
  )
}
