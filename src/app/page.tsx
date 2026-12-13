"use client";

import { useState } from "react";
import Link from "next/link";

export default function Home() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ticketNo, setTicketNo] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const f = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(f)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return setError(data.error ?? "Нещо се обърка. Опитайте пак.");
      setTicketNo(data.ticket_no ?? "—");
    } catch {
      // Мрежова грешка: бутонът не трябва да остава „Изпращане…“ завинаги.
      setError("Няма връзка със сървъра. Проверете интернета и опитайте пак.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 p-6">
      <h1 className="text-3xl font-semibold text-green-800">FreshBox поддръжка</h1>
      {ticketNo ? (
        <div className="rounded border border-green-700 bg-green-50 p-4">
          <p className="font-medium">Благодарим! Запитването е получено.</p>
          <p>Номер: <strong>{ticketNo}</strong></p>
          <p className="mt-2 text-sm">
            Ще получите отговор по имейл до 1 работен ден (при спешни случаи до 4 работни часа).
            Работим от понеделник до петък, 09:00–18:00.
          </p>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <input name="name" required maxLength={100} placeholder="Име" className="rounded border p-3" />
          <input name="email" type="email" required maxLength={200} placeholder="Имейл" className="rounded border p-3" />
          <input name="delivery_no" required maxLength={30} placeholder="Номер на доставка (напр. FB-30411)" className="rounded border p-3" />
          <textarea name="message" required maxLength={2000} rows={6} placeholder="Опишете проблема или въпроса си" className="rounded border p-3" />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button disabled={busy} className="rounded bg-green-700 p-3 text-white disabled:opacity-50">
            {busy ? "Изпращане…" : "Изпрати"}
          </button>
        </form>
      )}
      <Link href="/login" className="text-sm text-zinc-500 underline">Вход за служители</Link>
    </main>
  );
}
