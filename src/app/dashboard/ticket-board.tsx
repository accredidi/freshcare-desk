"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type Ticket = {
  id: string;
  ticket_no: string;
  created_at: string;
  delivery_no: string | null;
  customer_name: string;
  customer_email: string;
  message: string;
  department: string | null;
  sentiment: string | null;
  sentiment_score: number | null;
  urgency: string | null;
  ai_summary: string | null;
  ai_draft_reply: string | null;
  final_reply: string | null;
  status: string;
  status_reason: string | null;
  handled_by: string | null;
};

const STATUSES = ["New", "Auto-answered", "Waiting for approval", "Approved & sent", "Rejected", "Manual review", "Closed"];
const OPEN_STATUSES = ["New", "Waiting for approval", "Manual review"];
const DEPARTMENTS = ["Quality & missing items", "Delivery", "Subscription & account", "Billing & payments", "Other"];
const URGENCIES = ["High", "Medium", "Low"];
const URGENCY_COLOR: Record<string, string> = { High: "bg-red-100 text-red-800", Medium: "bg-amber-100 text-amber-800", Low: "bg-green-100 text-green-800" };

export default function TicketBoard({ initial, staffEmail }: { initial: Ticket[]; staffEmail: string }) {
  const [tickets, setTickets] = useState<Ticket[]>(initial);
  const [status, setStatus] = useState("");
  const [department, setDepartment] = useState("");
  const [urgency, setUrgency] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    const channel = supabase
      .channel("tickets-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "tickets" }, (p) => {
        if (p.eventType === "DELETE") {
          setTickets((t) => t.filter((x) => x.id !== (p.old as Ticket).id));
        } else {
          const row = p.new as Ticket;
          setTickets((t) => [row, ...t.filter((x) => x.id !== row.id)].sort((a, b) => b.created_at.localeCompare(a.created_at)));
        }
      })
      .subscribe((s) => setLive(s === "SUBSCRIBED"));
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  // Отворени = чакат действие от служител (New, Waiting for approval, Manual review).
  const stats = useMemo(() => {
    const open = tickets.filter((t) => OPEN_STATUSES.includes(t.status));
    return {
      total: open.length,
      byDepartment: DEPARTMENTS.map((d) => [d, open.filter((t) => (t.department ?? "Other") === d).length] as const),
      byUrgency: URGENCIES.map((u) => [u, open.filter((t) => t.urgency === u).length] as const),
    };
  }, [tickets]);

  const departments = useMemo(() => [...new Set(tickets.map((t) => t.department).filter(Boolean))] as string[], [tickets]);
  const shown = tickets.filter(
    (t) => (!status || t.status === status) && (!department || t.department === department) && (!urgency || t.urgency === urgency),
  );

  async function setTicketStatus(t: Ticket, next: string) {
    const prev = t.status;
    setTickets((all) => all.map((x) => (x.id === t.id ? { ...x, status: next } : x)));
    const { error } = await supabase.from("tickets").update({ status: next, handled_by: staffEmail }).eq("id", t.id);
    if (error) setTickets((all) => all.map((x) => (x.id === t.id ? { ...x, status: prev } : x)));
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Табло за запитвания</h1>
        <div className="flex items-center gap-3 text-sm">
          <span className={live ? "text-green-700" : "text-zinc-400"}>● {live ? "На живо" : "Свързване…"}</span>
          <span className="text-zinc-500">{staffEmail}</span>
          <form action="/api/auth/logout" method="post">
            <button className="rounded border px-2 py-1">Изход</button>
          </form>
        </div>
      </header>

      <section className="mb-4 grid gap-3 lg:grid-cols-[auto_1fr_auto]">
        <div className="rounded border p-3">
          <div className="text-2xl font-semibold">{stats.total}</div>
          <div className="text-sm text-zinc-500">Отворени запитвания</div>
        </div>
        <div className="rounded border p-3">
          <div className="mb-2 text-sm text-zinc-500">Отворени по отдел</div>
          <div className="flex flex-wrap gap-2">
            {stats.byDepartment.map(([d, n]) => (
              <span key={d} className="rounded bg-zinc-100 px-2 py-1 text-sm">{d}: <b>{n}</b></span>
            ))}
          </div>
        </div>
        <div className="rounded border p-3">
          <div className="mb-2 text-sm text-zinc-500">Отворени по спешност</div>
          <div className="flex flex-wrap gap-2">
            {stats.byUrgency.map(([u, n]) => (
              <span key={u} className={`rounded px-2 py-1 text-sm ${URGENCY_COLOR[u]}`}>{u}: <b>{n}</b></span>
            ))}
          </div>
        </div>
      </section>

      <section className="mb-4 flex flex-wrap gap-2">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded border p-2">
          <option value="">Всички статуси</option>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={department} onChange={(e) => setDepartment(e.target.value)} className="rounded border p-2">
          <option value="">Всички отдели</option>
          {departments.map((d) => <option key={d}>{d}</option>)}
        </select>
        <select value={urgency} onChange={(e) => setUrgency(e.target.value)} className="rounded border p-2">
          <option value="">Всяка спешност</option>
          {URGENCIES.map((u) => <option key={u}>{u}</option>)}
        </select>
      </section>

      {shown.length === 0 && <p className="text-zinc-500">Няма запитвания.</p>}
      <ul className="flex flex-col gap-2">
        {shown.map((t) => (
          <li key={t.id} className={t.urgency === "High" ? "rounded border-2 border-red-500 bg-red-50" : "rounded border"}>
            <button onClick={() => setOpen(open === t.id ? null : t.id)} className="flex w-full flex-wrap items-center gap-2 p-3 text-left">
              <strong>{t.ticket_no}</strong>
              <span>{t.customer_name}</span>
              <span className="text-sm text-zinc-500">{t.delivery_no}</span>
              {t.urgency && <span className={`rounded px-2 text-xs ${URGENCY_COLOR[t.urgency] ?? ""}`}>{t.urgency}</span>}
              {t.department && <span className="text-xs text-zinc-500">{t.department}</span>}
              <span className="ml-auto rounded bg-zinc-100 px-2 text-xs">{t.status}</span>
            </button>
            {open === t.id && (
              <div className="grid gap-3 border-t p-3 text-sm">
                <p className="text-zinc-500">{new Date(t.created_at).toLocaleString("bg-BG")} · {t.customer_email}</p>
                <div><b>Съобщение:</b><p className="whitespace-pre-wrap">{t.message}</p></div>
                {t.ai_summary && <div><b>AI резюме:</b> {t.ai_summary}</div>}
                {t.sentiment && <div><b>Настроение:</b> {t.sentiment} {t.sentiment_score != null && `(${t.sentiment_score})`}</div>}
                {t.status_reason && <div><b>Причина:</b> {t.status_reason}</div>}
                {t.ai_draft_reply && (
                  <div><b>AI чернова:</b><p className="whitespace-pre-wrap">{t.ai_draft_reply}</p></div>
                )}
                <div>
                  <b>Финален отговор:</b>
                  {t.final_reply ? (
                    <p className="whitespace-pre-wrap">{t.final_reply}</p>
                  ) : (
                    <p className="text-zinc-500">Още не е изпратен.</p>
                  )}
                </div>
                <label className="flex items-center gap-2">
                  Статус:
                  <select value={t.status} onChange={(e) => setTicketStatus(t, e.target.value)} className="rounded border p-1">
                    {STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </label>
              </div>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
