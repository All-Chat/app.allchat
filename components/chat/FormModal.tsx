"use client";

/** Live Chat: send a form that opens inside WhatsApp. */
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import { Box, field, label } from "@/components/chat/ShareModals";

type F = { _id: string; name: string; questions: number };
export default function FormModal({ phone, number, open24, onClose, onSent }: { phone: string; number: string; open24: boolean; onClose: () => void; onSent: () => void }) {
  const [forms, setForms] = useState<F[] | null>(null);
  const [formId, setFormId] = useState("");
  useEffect(() => { call<{ success: boolean; forms: F[] }>("/api/chat/form").then((r) => { setForms(r.forms); setFormId(r.forms[0]?._id || ""); }).catch((e) => { toast.error(e.message); setForms([]); }); }, []);
  return (
    <Box title="Send a form" sub={`To +${phone}. It opens inside WhatsApp.`} open24={open24} onClose={onClose} ready={!!formId} onSend={async () => { await call("/api/chat/form", "POST", { phone, number, formId }); toast.success("The form was sent"); onSent(); }}>
      {forms && !forms.length ? <p className="mt-3 text-sm text-gray-700">You have no forms yet. <Link href="/forms" className="font-bold text-emerald-700 underline">Make your first form</Link></p>
        : <label className={label}>Form<select value={formId} onChange={(e) => setFormId(e.target.value)} className={field}>{!forms && <option>Loading…</option>}{forms?.map((f) => <option key={f._id} value={f._id}>{f.name} ({f.questions} questions)</option>)}</select></label>}
      <p className="mt-3 text-xs text-gray-600">You see the answers in this chat and in Form Responses.</p>
    </Box>
  );
}
