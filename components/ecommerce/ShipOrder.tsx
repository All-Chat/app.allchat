/* eslint-disable @typescript-eslint/no-explicit-any */
'use client'

/** Order page: book this order with a connected shipping app, print the label, follow or cancel the parcel. */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Loader2, Truck } from 'lucide-react'
import { STATES, shipApp } from '@/lib/shipping/app-list'
import type { Rate } from '@/lib/shipping/apps'

const input = 'mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
const small = 'rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:opacity-40'
const SIZE = 'allchat-parcel-size'
type App = { id: string; name: string; ready: boolean; pickup: string; note: string }

export default function ShipOrder({ order, onDone }: { order: any; onDone: () => void }) {
  const s = order.shipment
  const url = `/api/ecommerce/orders/${order._id}/shipping`
  const [apps, setApps] = useState<App[] | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [rates, setRates] = useState<Rate[] | null>(null)
  const [pick, setPick] = useState('')
  const [f, setF] = useState<Record<string, string>>({
    app: '', name: order.customerName || '', phone: String(order.phone || '').replace(/^91(?=\d{10}$)/, ''), address: order.address || '', city: '', state: '', pincode: '',
    grams: '500', length: '20', width: '15', height: '10',
  })

  const canBook = ['NEW', 'CONFIRMED'].includes(order.status) && s?.state !== 'booked' && s?.state !== 'booking'
  useEffect(() => {
    if (!canBook) return
    fetch(url)
      .then((r) => r.json())
      .then((d) => {
        if (!d.success) return
        setApps(d.apps)
        let size = {}
        try { size = JSON.parse(localStorage.getItem(SIZE) || '{}') } catch {}
        setF((v) => ({ ...v, ...size, ...d.guess, app: (d.apps.find((a: App) => a.ready) || d.apps[0])?.id || '' }))
      })
      .catch(() => {})
  }, [url, canBook])

  const post = async (action: string, body: object = {}) => {
    setBusy(action)
    setError('')
    setNotice('')
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...body }) })
      const d = await r.json()
      if (!d.success) throw new Error(d.message)
      if (d.message) setNotice(d.message)
      return d
    } catch (e: any) {
      setError(e?.message || 'It did not work.')
      return null
    } finally {
      setBusy('')
    }
  }
  // Another address, weight or app has other prices
  const set = (k: string, v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setRates(null)
    setPick('')
  }
  const box = (k: string, label: string, more: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block text-xs font-medium text-gray-600">
      {label}
      <input className={input} value={f[k]} onChange={(e) => set(k, e.target.value)} {...more} />
    </label>
  )

  const cod = order.paymentStatus !== 'PAID'
  const app = apps?.find((a) => a.id === f.app)
  const courier = rates?.find((r) => r.id === pick)

  const prices = async () => {
    const d = await post('rates', f)
    if (!d) return
    try { localStorage.setItem(SIZE, JSON.stringify({ grams: f.grams, length: f.length, width: f.width, height: f.height })) } catch {}
    setRates(d.rates)
    setPick(d.rates[0]?.id || '')
  }
  const book = async () => {
    const unsure = s?.state === 'unsure' && s.app !== f.app
    const ask = `${unsure ? `The last try with ${shipApp(s.app)?.name} got no clear answer. Did you look there, and is no parcel booked?\n\n` : ''}Book this parcel with ${app?.name}${courier ? `, ${courier.name}, about ₹${courier.price}` : ''}?\n\nThe money is taken from your own ${app?.name} account.${cod ? `\nThe courier collects ₹${order.total} in cash.` : ''}`
    if (!window.confirm(ask)) return
    await post('book', { ...f, courier, checked: unsure })
    onDone()
  }

  const messages = (
    <>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</p>}
    </>
  )
  const spin = <Loader2 size={13} className="animate-spin" />
  const shell = (children: React.ReactNode) => (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-bold"><Truck size={15} /> Courier</h2>
      {children}
      {messages}
    </section>
  )

  if (s?.state === 'booked') {
    return shell(
      <>
        <p className="text-sm">{shipApp(s.app)?.name}{s.courier ? ` · ${s.courier}` : ''}{s.price ? ` · about ₹${s.price}` : ''}</p>
        <p className="mt-1 text-sm text-gray-500">Courier says: <b className="text-gray-800">{s.status || 'Booked'}</b></p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className={small} disabled={!!busy} onClick={async () => { const d = await post('label'); if (d?.url) { setNotice('The label is ready.'); window.open(d.url, '_blank', 'noopener') } }}>{busy === 'label' ? spin : 'Print label'}</button>
          <button className={small} disabled={!!busy} onClick={async () => { if (await post('track')) onDone() }}>{busy === 'track' ? spin : 'Check now'}</button>
          {order.status !== 'DELIVERED' && (
            <button className={`${small} text-red-600`} disabled={!!busy} onClick={async () => { if (window.confirm(`Cancel parcel ${s.awb}? This works only before the courier picks it up.`) && (await post('cancel'))) onDone() }}>{busy === 'cancel' ? spin : 'Cancel parcel'}</button>
          )}
        </div>
        <p className="mt-3 text-xs text-gray-500">{shipApp(s.app)?.pickupNote} AllChat looks every 2 hours where the parcel is, and tells the customer when it is shipped and delivered.</p>
      </>
    )
  }
  if (s?.state === 'booking') return shell(<p className="text-sm text-gray-500">Booking is running. Refresh the page in a minute.</p>)
  if (!canBook || !apps) return null
  if (!apps.length) return shell(<p className="text-sm text-gray-500">Book couriers from here. <Link href="/ecommerce/shipping" className="font-semibold text-emerald-600 hover:underline">Connect a shipping app</Link></p>)
  if (!open) {
    return shell(
      <>
        {s?.state === 'unsure' && <p className="mb-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">The last booking with {shipApp(s.app)?.name} got no clear answer. Look there first if the parcel is booked.</p>}
        <button onClick={() => setOpen(true)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Ship this order</button>
      </>
    )
  }
  return shell(
    <div className="space-y-3">
      <label className="block text-xs font-medium text-gray-600">
        Shipping app
        <select className={input} value={f.app} onChange={(e) => set('app', e.target.value)}>
          {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      {app && !app.ready && <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Choose the pickup place first. <Link href="/ecommerce/shipping" className="font-semibold underline">Open shipping apps</Link></p>}
      {app?.ready && <p className="text-xs text-gray-500">Pickup from {app.pickup}</p>}
      {box('name', 'Customer name')}
      {box('phone', 'Phone (10 digits)', { inputMode: 'numeric' })}
      <label className="block text-xs font-medium text-gray-600">
        Address (at most 190 letters)
        <textarea className={`${input} min-h-[70px]`} value={f.address} maxLength={190} onChange={(e) => set('address', e.target.value)} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        {box('city', 'City')}
        {box('pincode', 'PIN code', { inputMode: 'numeric', maxLength: 6 })}
      </div>
      <label className="block text-xs font-medium text-gray-600">
        State
        <select className={input} value={f.state} onChange={(e) => set('state', e.target.value)}>
          <option value="">Choose</option>
          {STATES.map((x) => <option key={x}>{x}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        {box('grams', 'Weight (grams)', { inputMode: 'numeric' })}
        {box('length', 'Length (cm)', { inputMode: 'numeric' })}
        {box('width', 'Width (cm)', { inputMode: 'numeric' })}
        {box('height', 'Height (cm)', { inputMode: 'numeric' })}
      </div>
      <p className="text-xs text-gray-600">{cod ? `Cash on delivery: the courier collects ₹${order.total}.` : 'Already paid: the courier collects nothing.'}</p>
      <button className={small} disabled={!!busy || !app?.ready} onClick={prices}>{busy === 'rates' ? spin : 'See prices'}</button>
      {rates && !rates.length && <p className="text-xs text-amber-700">No courier brings this parcel to PIN code {f.pincode}.</p>}
      {!!rates?.length && (
        <div className="max-h-60 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200">
          {rates.map((r) => (
            <label key={r.id} className="flex cursor-pointer items-center gap-2 p-2.5 text-xs">
              <input type="radio" name="courier" checked={pick === r.id} onChange={() => setPick(r.id)} className="accent-emerald-600" />
              <span className="min-w-0 flex-1">{r.name}{r.days && <span className="text-gray-500"> · {r.days} days</span>}</span>
              <b>₹{r.price}</b>
            </label>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <button
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
          disabled={!!busy || !app?.ready || (!courier && !(f.app === 'delhivery' && (rates || error)))}
          onClick={book}
        >
          {busy === "book" && spin} Book courier
        </button>
        <button className={small} disabled={!!busy} onClick={() => setOpen(false)}>Close</button>
      </div>
    </div>
  )
}
