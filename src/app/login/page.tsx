"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await createClient().auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) return setError("Грешен имейл или парола.");
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">Вход за служители</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <input type="email" required placeholder="Имейл" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded border p-2" />
        <input type="password" required placeholder="Парола" value={password} onChange={(e) => setPassword(e.target.value)} className="rounded border p-2" />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button disabled={busy} className="rounded bg-green-700 p-2 text-white disabled:opacity-50">
          {busy ? "Влизане…" : "Вход"}
        </button>
      </form>
    </main>
  );
}
