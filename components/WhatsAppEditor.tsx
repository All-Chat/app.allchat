'use client'

import { useRef } from 'react'
import { Bold, Braces, Code2, Italic, List, ListOrdered, Quote, Strikethrough } from 'lucide-react'

/**
 * A textarea with a WhatsApp formatting toolbar: bold, italic, strikethrough,
 * monospace, lists, quote, and "add variable" ({{1}}, {{2}}, ...).
 * WhatsApp has no underline, so there is no underline button.
 */
export default function WhatsAppEditor({
  value,
  onChange,
  maxLength,
  placeholder,
  className = '',
  minHeight = 96,
  disabled,
  showVariable = true,
}: {
  value: string
  onChange: (next: string) => void
  maxLength?: number
  placeholder?: string
  className?: string
  minHeight?: number
  disabled?: boolean
  showVariable?: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  const commit = (next: string, selStart: number, selEnd: number) => {
    if (maxLength && next.length > maxLength) return
    const ta = ref.current
    const scroll = ta?.scrollTop ?? 0
    const winX = window.scrollX
    const winY = window.scrollY
    onChange(next)
    requestAnimationFrame(() => {
      if (!ta) return
      ta.focus({ preventScroll: true })
      ta.setSelectionRange(selStart, selEnd)
      ta.scrollTop = scroll
      window.scrollTo(winX, winY)
    })
  }

  const wrap = (marker: string) => {
    const ta = ref.current
    if (!ta) return
    const start = ta.selectionStart
    const end = ta.selectionEnd
    if (start === end) {
      commit(value.slice(0, start) + marker + marker + value.slice(end), start + marker.length, start + marker.length)
      return
    }
    const selected = value.slice(start, end)
    const lines = selected.split('\n').map((line) => {
      const m = /^(\s*(?:>\s?|[-*]\s+|\d+\.\s+)?\s*)(.*?)(\s*)$/.exec(line)!
      return { pre: m[1], core: m[2], post: m[3] }
    })
    const isWrapped = (c: string) => c.length > marker.length * 2 && c.startsWith(marker) && c.endsWith(marker)
    const filled = lines.filter((l) => l.core)
    const unwrap = filled.length > 0 && filled.every((l) => isWrapped(l.core))
    const formatted = lines
      .map(({ pre, core, post }) =>
        !core ? pre + post : pre + (unwrap ? core.slice(marker.length, -marker.length) : marker + core + marker) + post,
      )
      .join('\n')
    commit(value.slice(0, start) + formatted + value.slice(end), start, start + formatted.length)
  }

  /** Adds (or removes) a prefix such as "- ", "1. " or "> " on every selected line. */
  const prefixLines = (kind: 'bullet' | 'number' | 'quote') => {
    const ta = ref.current
    if (!ta) return
    const lineStart = value.lastIndexOf('\n', ta.selectionStart - 1) + 1
    let lineEnd = value.indexOf('\n', ta.selectionEnd)
    if (lineEnd === -1) lineEnd = value.length
    const lines = value.slice(lineStart, lineEnd).split('\n')
    const re = kind === 'bullet' ? /^- / : kind === 'number' ? /^\d+\. / : /^> /
    const remove = lines.every((l) => re.test(l))
    const block = lines
      .map((l, i) => {
        if (remove) return l.replace(re, '')
        const clean = l.replace(/^(- |\d+\. |> )/, '')
        return (kind === 'bullet' ? '- ' : kind === 'number' ? `${i + 1}. ` : '> ') + clean
      })
      .join('\n')
    commit(value.slice(0, lineStart) + block + value.slice(lineEnd), lineStart, lineStart + block.length)
  }

  const addVariable = () => {
    const ta = ref.current
    if (!ta) return
    const nums = (value.match(/\{\{(\d+)\}\}/g) || []).map((m) => Number(m.replace(/\D/g, '')))
    const token = `{{${(nums.length ? Math.max(...nums) : 0) + 1}}}`
    const start = ta.selectionStart
    const end = ta.selectionEnd
    commit(value.slice(0, start) + token + value.slice(end), start + token.length, start + token.length)
  }

  const btn =
    'rounded p-1.5 text-gray-600 transition hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-40'

  return (
    <div className={className}>
      <div className="mb-1.5 flex flex-wrap items-center gap-0.5 rounded-lg border border-gray-100 bg-gray-50 p-1">
        <button type="button" disabled={disabled} onClick={() => wrap('*')} className={btn} title="Bold (*text*)">
          <Bold size={14} />
        </button>
        <button type="button" disabled={disabled} onClick={() => wrap('_')} className={btn} title="Italic (_text_)">
          <Italic size={14} />
        </button>
        <button type="button" disabled={disabled} onClick={() => wrap('~')} className={btn} title="Strikethrough (~text~)">
          <Strikethrough size={14} />
        </button>
        <button type="button" disabled={disabled} onClick={() => wrap('```')} className={btn} title="Monospace (```text```)">
          <Code2 size={14} />
        </button>
        <div className="mx-1 h-4 w-px bg-gray-200" />
        <button type="button" disabled={disabled} onClick={() => prefixLines('bullet')} className={btn} title="Bulleted list">
          <List size={14} />
        </button>
        <button type="button" disabled={disabled} onClick={() => prefixLines('number')} className={btn} title="Numbered list">
          <ListOrdered size={14} />
        </button>
        <button type="button" disabled={disabled} onClick={() => prefixLines('quote')} className={btn} title="Quote">
          <Quote size={14} />
        </button>
        {showVariable && (
          <>
            <div className="mx-1 h-4 w-px bg-gray-200" />
            <button
              type="button"
              disabled={disabled}
              onClick={addVariable}
              className={`${btn} flex items-center gap-1 px-2 text-[11px] font-bold`}
              title="Add variable"
            >
              <Braces size={14} /> Variable
            </button>
          </>
        )}
      </div>
      <textarea
        ref={ref}
        className="w-full resize-y rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
        style={{ minHeight }}
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
      />
      <div className="mt-1 flex justify-between text-[11px] text-gray-400">
        <span>
          {showVariable ? 'Use {{1}}, {{2}} for variables · ' : ''}
          *bold* _italic_ ~strike~
        </span>
        {maxLength ? (
          <span>
            {value.length}/{maxLength}
          </span>
        ) : null}
      </div>
    </div>
  )
}
