"use client";

import { LANGUAGE_GROUPS, isTemplateLanguage } from "@/lib/template-languages";

/** All languages WhatsApp has for templates. Click it and type the first letters to jump to one. */
export default function LanguageSelect({ value, onChange, className, disabled, leaveOut = [], placeholder }: { value: string; onChange: (code: string) => void; className?: string; disabled?: boolean; leaveOut?: string[]; placeholder?: string }) {
  return (
    <select aria-label={placeholder || "Language"} title="Click, then type the first letters of the language" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={className}>
      {placeholder && <option value="">{placeholder}</option>}
      {!!value && !isTemplateLanguage(value) && <option value={value}>{value}</option>}
      {LANGUAGE_GROUPS.map((g) => <optgroup key={g.label} label={g.label}>{g.list.filter((l) => l.code === value || !leaveOut.includes(l.code)).map((l) => <option key={l.code} value={l.code}>{l.name} ({l.code})</option>)}</optgroup>)}
    </select>
  );
}
