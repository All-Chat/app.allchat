"use client";

/** Live Chat: make a ticket for this customer. */
import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { call } from "@/components/chat/ChatTools";
import { Box, field, label } from "@/components/chat/ShareModals";

type Person = { id: string; name: string };
export default function TicketModal({ phone, number, name, open24, first = "", onClose, onSaved }: { first?: string; phone: string; number: string; name: string; open24: boolean; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(first.replace(/\s+/g, " ").slice(0, 200));
  const [urgent, setUrgent] = useState(false);
  const [tell, setTell] = useState(false);
  const [assignedTo, setAssigned] = useState("");
  const [team, setTeam] = useState<Person[]>([]);
  useEffect(() => { call<{ success: boolean; team: Person[] }>("/api/tickets?status=mine").then((r) => setTeam(r.team)).catch(() => {}); }, []);
  const tick = "mt-3 flex items-center gap-2 text-sm text-gray-800";
  return (
    <Box title="Make a ticket" sub={`For ${name || `+${phone}`}`} button="Make the ticket" open24 onClose={onClose} ready={!!title.trim()} onSend={async () => {
      const r = await call<{ success: boolean; no: number; told: boolean }>("/api/tickets", "POST", { phone, number, name, title, urgent, assignedTo, tell: tell && open24 });
      toast.success(`Ticket ${r.no} is made${r.told ? " and the customer knows the number" : ""}`);
      onSaved();
    }}>
      <label className={label}>What does the customer need?<textarea autoFocus rows={3} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="The washing machine makes a noise, wants a repair" className={field} /></label>
      {team.length > 1 && <label className={label}>Who takes care of it?<select value={assignedTo} onChange={(e) => setAssigned(e.target.value)} className={field}><option value="">Nobody yet</option>{team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <label className={tick}><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="h-4 w-4 accent-emerald-600" /> Urgent</label>
      <label className={`${tick} ${open24 ? "" : "opacity-60"}`}><input type="checkbox" disabled={!open24} checked={tell && open24} onChange={(e) => setTell(e.target.checked)} className="h-4 w-4 accent-emerald-600" /> Send the ticket number to the customer</label>
    </Box>
  );
}
