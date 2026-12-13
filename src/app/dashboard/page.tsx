import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import TicketBoard, { type Ticket } from "./ticket-board";

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="p-6">Зареждане…</p>}>
      <Board />
    </Suspense>
  );
}

async function Board() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const email = claims?.claims?.email as string | undefined;
  if (!email) redirect("/login");

  const { data: staff } = await supabase.from("staff").select("email, full_name").maybeSingle();
  if (!staff) {
    return (
      <main className="mx-auto max-w-md p-6">
        <h1 className="text-xl font-semibold">Нямате достъп</h1>
        <p className="mt-2">Акаунтът {email} не е в списъка на служителите.</p>
        <form action="/api/auth/logout" method="post" className="mt-4">
          <button className="rounded border px-3 py-2">Изход</button>
        </form>
      </main>
    );
  }

  const { data: tickets } = await supabase
    .from("tickets")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  return <TicketBoard initial={(tickets ?? []) as Ticket[]} staffEmail={email} />;
}
