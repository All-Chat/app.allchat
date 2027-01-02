/* eslint-disable @typescript-eslint/no-explicit-any */
'use client'

/** E-commerce → Orders → Shipping apps: connect Shiprocket, Delhivery, NimbusPost or iThink Logistics. */
import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react'
import Sidebar from '@/components/Sidebar'
import PasswordInput from '@/components/ui/PasswordInput'
import { SHIP_APPS, type Field } from '@/lib/shipping/app-list'

const input = 'mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
const main = 'inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40'
const plain = 'rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 disabled:opacity-40'
type State = { id: string; connected: boolean; pickup: any }

async function call(method = 'GET', body?: object, query = '') {
  const r = await fetch(`/api/ecommerce/shipping${query}`, { method, cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) })
  const d = await r.json().catch(() => ({}))
  if (!d.success) throw new Error(d.message || 'It did not work. Try again.')
  return d
}

export default function ShippingPage() {
  const [list, setList] = useState<State[] | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => call().then((d) => setList(d.apps)).catch((e) => setError(e.message)), [])
  useEffect(() => { void load() }, [load])

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <Sidebar />
      <main className="min-h-screen min-w-0 md:ml-64">
        <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-8">
          <Link href="/ecommerce/orders" className="inline-flex items-center gap-1 text-sm font-semibold text-gray-500 hover:text-gray-800"><ArrowLeft size={15} /> Orders</Link>
          <h1 className="mt-3 text-2xl font-bold tracking-tight">Shipping apps</h1>
          <p className="mt-2 max-w-2xl text-sm text-gray-500">
            Connect the app you already use. Then open an order and press &ldquo;Ship this order&rdquo; to book a courier. The courier cost is taken from your own account in that app, not from your AllChat balance.
          </p>
          {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
          {!list && !error && <div className="flex justify-center py-16"><Loader2 className="animate-spin text-gray-400" /></div>}
          <div className="mt-6 space-y-4">
            {list?.map((s) => <AppCard key={s.id} state={s} onChange={load} />)}
          </div>
        </div>
      </main>
    </div>
  )
}

function AppCard({ state, onChange }: { state: State; onChange: () => Promise<void> }) {
  const app = SHIP_APPS.find((a) => a.id === state.id)!
  const [open, setOpen] = useState<'' | 'login' | 'pickup'>('')
  const [login, setLogin] = useState<Record<string, string>>({})
  const [pickup, setPickup] = useState<Record<string, string>>({})
  const [places, setPlaces] = useState<any[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true)
    setNote(null)
    try {
      const text = await fn()
      if (text) setNote({ ok: true, text })
    } catch (e: any) {
      setNote({ ok: false, text: e.message })
    } finally {
      setBusy(false)
    }
  }
  const openPickup = async () => {
    setPickup(state.pickup || {})
    setOpen('pickup')
    if (app.pickup === 'list') setPlaces((await call('GET', undefined, `?places=${app.id}`)).places)
  }
  const connect = () => run(async () => {
    await call('POST', { app: app.id, login })
    setLogin({})
    await onChange()
    await openPickup()
    return `${app.name} is connected. Now choose where parcels are picked up.`
  })
  const savePickup = () => run(async () => {
    await call('PUT', { app: app.id, pickup })
    await onChange()
    setOpen('')
    return 'Saved. You can ship orders now.'
  })
  const disconnect = () => {
    if (!window.confirm(`Disconnect ${app.name}? Parcels that are on the way will not be followed any more.`)) return
    void run(async () => {
      const d = await call('DELETE', undefined, `?app=${app.id}`)
      setOpen('')
      await onChange()
      return d.message
    })
  }
  const fields = (list: Field[], values: Record<string, string>, set: (v: Record<string, string>) => void) => (
    <div className="grid gap-3 sm:grid-cols-2">
      {list.map((f) => {
        const Box = f.secret ? PasswordInput : 'input'
        return (
          <label key={f.key} className="block text-xs font-medium text-gray-600">
            {f.label}{f.optional ? ' (if you have one)' : ''}
            <Box className={input} value={values[f.key] || ''} autoComplete={f.secret ? 'new-password' : 'off'} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ ...values, [f.key]: e.target.value })} />
            {f.hint && <span className="mt-1 block font-normal text-gray-500">{f.hint}</span>}
          </label>
        )
      })}
    </div>
  )

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white" style={{ background: app.color }} aria-hidden>{app.mark}</span>
        <div className="min-w-0 flex-1 basis-52">
          <h2 className="font-bold">{app.name}</h2>
          <p className="text-sm text-gray-500">{app.about}</p>
          {state.connected && (
            <p className={`mt-1 flex items-center gap-1 text-xs font-semibold ${state.pickup ? 'text-emerald-700' : 'text-amber-700'}`}>
              {state.pickup ? <><CheckCircle2 size={13} /> Pickup from {state.pickup.label}, {state.pickup.pincode}</> : 'Connected. Choose the pickup place.'}
            </p>
          )}
        </div>
        {state.connected ? (
          <div className="flex flex-wrap gap-2">
            <button className={plain} disabled={busy} onClick={() => run(openPickup)}>Pickup place</button>
            <button className={`${plain} text-red-600`} disabled={busy} onClick={disconnect}>Disconnect</button>
          </div>
        ) : open !== 'login' && <button className={main} onClick={() => setOpen('login')}>Connect</button>}
      </div>

      {open === 'login' && !state.connected && (
        <form className="mt-4 space-y-3 border-t border-gray-100 pt-4" onSubmit={(e) => { e.preventDefault(); void connect() }}>
          {fields(app.login, login, setLogin)}
          <div className="flex gap-2">
            <button className={main} disabled={busy}>{busy && <Loader2 size={15} className="animate-spin" />} Connect {app.name}</button>
            <button type="button" className={plain} onClick={() => setOpen('')}>Close</button>
          </div>
        </form>
      )}
      {open === 'pickup' && state.connected && (
        <form className="mt-4 space-y-3 border-t border-gray-100 pt-4" onSubmit={(e) => { e.preventDefault(); void savePickup() }}>
          {app.pickup !== 'list' ? fields(app.pickup, pickup, setPickup) : !places ? !note && <Loader2 className="animate-spin text-gray-400" /> : !places.length ? (
            <p className="text-sm text-amber-700">No pickup place found. Add one in {app.name} first, then open this again.</p>
          ) : (
            <label className="block text-xs font-medium text-gray-600">
              Pickup place saved in {app.name}
              <select className={input} value={pickup.id || ''} onChange={(e) => setPickup({ id: e.target.value })}>
                <option value="">Choose</option>
                {places.map((p) => <option key={p.id} value={p.id}>{p.label} ({p.address}, {p.pincode})</option>)}
              </select>
            </label>
          )}
          <div className="flex gap-2">
            <button className={main} disabled={busy || (app.pickup === 'list' && !pickup.id)}>{busy && <Loader2 size={15} className="animate-spin" />} Save</button>
            <button type="button" className={plain} onClick={() => setOpen('')}>Close</button>
          </div>
          <p className="text-xs text-gray-500">{app.pickupNote}</p>
        </form>
      )}
      {note && <p role="status" className={`mt-4 rounded-xl p-3 text-sm ${note.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{note.text}</p>}
    </section>
  )
}
