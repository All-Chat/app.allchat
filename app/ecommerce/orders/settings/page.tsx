/* eslint-disable @typescript-eslint/no-explicit-any */
 
'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import Sidebar from '@/components/Sidebar'
import { AlertCircle, ArrowLeft, CheckCircle2, Copy, Loader2, Save, X } from 'lucide-react'

const input =
  'w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20'
const card = 'rounded-2xl border border-gray-200 bg-white p-5 shadow-sm'

export default function OrderSettingsPage() {
  const [s, setS] = useState<any>(null)
  const [keySecret, setKeySecret] = useState('')
  const [webhookSecret, setWebhookSecret] = useState('')
  const [saving, setSaving] = useState(false)
  const [creating, setCreating] = useState(false)
  const [results, setResults] = useState<any[]>([])
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    fetch('/api/ecommerce/orders/settings')
      .then((r) => r.json())
      .then((d) => (d.success ? setS(d.settings) : setError(d.message)))
      .catch(() => setError('Could not load settings.'))
  }, [])

  const save = async () => {
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const res = await fetch('/api/ecommerce/orders/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...s, razorpayKeySecret: keySecret, razorpayWebhookSecret: webhookSecret }),
      })
      const d = await res.json()
      if (!d.success) throw new Error(d.message)
      setS(d.settings)
      setKeySecret('')
      setWebhookSecret('')
      setSuccess('Settings saved.')
    } catch (e: any) {
      setError(e?.message || 'Could not save.')
    } finally {
      setSaving(false)
    }
  }

  const createTemplates = async () => {
    setCreating(true)
    setError('')
    try {
      const res = await fetch('/api/ecommerce/orders/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'createTemplates', language: s.templateLanguage || 'en' }),
      })
      const d = await res.json()
      if (!d.success) throw new Error(d.message)
      setResults(d.results || [])
      setS(d.settings)
    } catch (e: any) {
      setError(e?.message || 'Could not create templates.')
    } finally {
      setCreating(false)
    }
  }

  const toggle = (key: string, label: string, desc: string) => (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-gray-200 p-3">
      <input type="checkbox" className="mt-1" checked={!!s[key]} onChange={(e) => setS({ ...s, [key]: e.target.checked })} />
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-xs text-gray-500">{desc}</span>
      </span>
    </label>
  )

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <Sidebar />
      <main className="min-h-screen min-w-0 md:ml-64">
        <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8 sm:py-8">
          <Link href="/ecommerce/orders" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-emerald-600">
            <ArrowLeft size={14} /> Orders
          </Link>
          <h1 className="text-2xl font-bold">Order settings</h1>
          <p className="mt-1 mb-6 text-sm text-gray-500">How the checkout runs in WhatsApp after a customer sends a cart.</p>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle size={18} className="mt-0.5 shrink-0" /> {error}
              <button onClick={() => setError('')} className="ml-auto">
                <X size={16} />
              </button>
            </div>
          )}
          {success && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-700">
              <CheckCircle2 size={18} /> {success}
            </div>
          )}

          {!s && error ? null : !s ? (
            <div className="flex items-center justify-center gap-3 py-24 text-sm text-gray-500">
              <Loader2 className="animate-spin text-emerald-600" /> Loading…
            </div>
          ) : (
            <div className="space-y-6">
              <section className={card}>
                <h2 className="mb-3 text-sm font-bold">Order numbers</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-gray-600">Prefix</label>
                    <input className={input} maxLength={6} value={s.orderPrefix} onChange={(e) => setS({ ...s, orderPrefix: e.target.value.toUpperCase() })} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-gray-600">Next order</label>
                    <p className="rounded-xl bg-gray-50 px-3 py-2 text-sm font-semibold">
                      #{s.orderPrefix}-{s.nextOrderNumber}
                    </p>
                  </div>
                </div>
              </section>

              <section className={card}>
                <h2 className="mb-3 text-sm font-bold">Checkout in chat</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {toggle('autoReplyOnOrder', 'Order received reply', 'Instantly send the order number, items and total.')}
                  {toggle('askAddress', 'Ask for delivery address', "The customer&apos;s next message is saved as the address.")}
                  {toggle('codEnabled', 'Cash on delivery', 'Offer COD as a payment option.')}
                  {toggle('onlineEnabled', 'Pay online (Razorpay link)', 'Offer a Razorpay payment link. Needs keys below.')}
                  {toggle('blockOutOfStock', 'Block confirming without stock', 'Warn before confirming an order with too little stock.')}
                </div>
                <p className="mt-3 text-xs text-gray-500">
                  With both payment options on, customers get two buttons: <b>Cash on delivery</b> and <b>Pay online</b>.
                </p>
              </section>

              <section className={card}>
                <h2 className="mb-1 text-sm font-bold">Razorpay</h2>
                <p className="mb-3 text-xs text-gray-500">
                  Razorpay Dashboard → Account &amp; Settings → API Keys. Secrets are stored on the server and never shown again.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-gray-600">Key ID</label>
                    <input className={input} value={s.razorpayKeyId} placeholder="rzp_live_…" onChange={(e) => setS({ ...s, razorpayKeyId: e.target.value })} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-gray-600">Key secret</label>
                    <input
                      className={input}
                      type="password"
                      autoComplete="new-password"
                      value={keySecret}
                      placeholder={s.hasRazorpaySecret ? '•••••••• saved — leave blank to keep' : 'Paste key secret'}
                      onChange={(e) => setKeySecret(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-gray-600">Webhook URL (add in Razorpay → Webhooks, event “payment_link.paid”)</label>
                    <div className="flex gap-2">
                      <input className={`${input} font-mono text-xs`} readOnly value={s.razorpayWebhookUrl} />
                      <button
                        onClick={() => navigator.clipboard.writeText(s.razorpayWebhookUrl)}
                        className="rounded-xl border border-gray-200 px-3 text-gray-500 hover:bg-gray-50"
                        title="Copy"
                      >
                        <Copy size={15} />
                      </button>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-gray-600">Webhook secret (the one you set in Razorpay)</label>
                    <input
                      className={input}
                      type="password"
                      autoComplete="new-password"
                      value={webhookSecret}
                      placeholder={s.hasWebhookSecret ? '•••••••• saved — leave blank to keep' : 'Paste webhook secret'}
                      onChange={(e) => setWebhookSecret(e.target.value)}
                    />
                  </div>
                </div>
              </section>

              <section className={card}>
                <h2 className="mb-1 text-sm font-bold">Status updates after 24 hours</h2>
                <p className="mb-3 text-xs text-gray-500">
                  WhatsApp only allows free-text messages within 24 hours of the customer&apos;s last message. After that, status
                  updates use these approved Utility templates.
                </p>
                <div className="space-y-2">
                  {['CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map((status) => (
                    <div key={status} className="grid grid-cols-1 gap-2 rounded-xl border border-gray-100 p-3 sm:grid-cols-[110px_1fr]">
                      <span className="text-xs font-bold text-gray-500">{status}</span>
                      <div>
                        <input
                          className={input}
                          value={s.statusTemplates?.[status] || ''}
                          placeholder="Template name"
                          onChange={(e) => setS({ ...s, statusTemplates: { ...s.statusTemplates, [status]: e.target.value } })}
                        />
                        <p className="mt-1 text-[11px] text-gray-400">{s.templateDefs?.[status]?.text}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button
                    onClick={createTemplates}
                    disabled={creating}
                    className="inline-flex items-center gap-2 rounded-xl border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                  >
                    {creating && <Loader2 size={15} className="animate-spin" />} Create these templates in Meta
                  </button>
                  <span className="text-xs text-gray-500">Meta usually approves Utility templates within minutes.</span>
                </div>
                {results.length > 0 && (
                  <ul className="mt-3 space-y-1 text-xs">
                    {results.map((r) => (
                      <li key={r.name} className={r.ok ? 'text-emerald-700' : 'text-red-600'}>
                        {r.ok ? '✓' : '✗'} {r.name}: {r.message}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <div className="flex justify-end">
                <button
                  onClick={save}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save settings
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
