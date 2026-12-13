import { NextResponse } from "next/server";

const MAX = { name: 100, email: 200, delivery: 30, message: 2000 };

// Единственото място, което знае тайния header за n8n.
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Невалидна заявка." }, { status: 400 });
  }
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const name = str(body.name);
  const email = str(body.email).toLowerCase();
  const deliveryNo = str(body.delivery_no).toUpperCase();
  const message = str(body.message);

  if (!name || !email || !deliveryNo || !message) {
    return NextResponse.json({ error: "Моля, попълнете всички полета." }, { status: 400 });
  }
  if (
    name.length > MAX.name || email.length > MAX.email ||
    deliveryNo.length > MAX.delivery || message.length > MAX.message ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return NextResponse.json({ error: "Невалидни данни." }, { status: 400 });
  }

  const url = process.env.N8N_WEBHOOK_URL;
  const secret = process.env.N8N_WEBHOOK_SECRET;
  if (!url || !secret) {
    return NextResponse.json({ error: "Услугата временно не е достъпна." }, { status: 503 });
  }

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-FreshCare-Secret": secret },
      body: JSON.stringify({ name, email, delivery_no: deliveryNo, message }),
      signal: AbortSignal.timeout(60_000),
    });
    const data = (await res.json().catch(() => ({}))) as { ticket_no?: unknown; error?: unknown };
    // Към браузъра връщаме само нужното, никога суровия отговор на n8n.
    if (res.ok && typeof data.ticket_no === "string") {
      return NextResponse.json({ ticket_no: data.ticket_no });
    }
    if (res.status === 422) {
      const error = typeof data.error === "string" ? data.error : "Не намерихме доставка с този номер и имейл.";
      return NextResponse.json({ error }, { status: 422 });
    }
    return NextResponse.json({ error: "Услугата временно не е достъпна." }, { status: 502 });
  } catch {
    return NextResponse.json({ error: "Услугата временно не е достъпна." }, { status: 502 });
  }
}
