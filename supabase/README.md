# Supabase

Схемата е създадена през Supabase MCP (проект `jomvthasnxsfszwqbjhl`, eu-west-1). Файловете в `migrations/` са точно приложените миграции.

- `schema` – таблици (staff, deliveries, tickets, kb_documents, security_log, error_log), pgvector (първоначално 768 измерения, после 3072), `match_documents`
- `rls_realtime` – RLS на всички таблици, достъп само за служители от `staff`, Realtime за `tickets`
- `seed_deliveries` – 8-те доставки от Приложение Б (дати спрямо деня на прилагане)
- `harden_rls_auto_enable` – поправка от Security Advisor
- `kb_embedding_3072` – векторът става 3072 (gemini-embedding-2), HNSW индексът е премахнат
- `match_documents_3072` – `match_documents` декларира `vector(3072)` като колоната (Фаза 6)

`kb_documents` е без политики: достъпна е само със service-role ключ (n8n).
Auth: служителите влизат с имейл; достъпът им се определя от реда в `staff`. Storage не се ползва (няма снимки в обхвата).
