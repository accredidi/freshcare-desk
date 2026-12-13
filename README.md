# FreshCare Desk (PoC)

Пълното README ще бъде допълнено във Фаза 7 (предаване).

## Промени спрямо първоначалния план

### 1. Размер на вектора в `kb_documents`: 768 → 3072

- **Какво беше в плана:** колона `embedding vector(768)` с HNSW индекс.
- **Какво променихме:** за embeddings използваме модела **`gemini-embedding-2`** (Google Gemini), който дава вектори с до 3072 числа. Избрахме пълния размер 3072 за най-добро качество на търсенето в наръчника.
- **Последствие:** индексите HNSW/IVFFlat в pgvector работят само до 2000 измерения, затова индексът е премахнат. Наръчникът е само няколко десетки парчета, така че точното търсене без индекс е мигновено.
- **Миграция:** `supabase/migrations/20261213140000_kb_embedding_3072.sql`.

## n8n workflows

| Файл | Workflow | Какво прави |
|---|---|---|
| `n8n/wf-1-knowledge-base-load.json` | WF-1 Knowledge Base Load | Зарежда наръчника на FreshBox в `kb_documents` (Gemini embeddings, 3072). |
| `n8n/wf-2-intake-and-triage.json` | WF-2 Intake and Triage | Приема запитване от формата, проверява го, класифицира го, пише чернова на отговор и го записва в `tickets`. |

Файловете съдържат само имената на credentials в n8n, без ключове. При импорт в друг n8n трябва да се изберат собствени credentials.

### WF-2 Intake and Triage: как минава едно запитване

1. **Вход.** Формата на сайта праща данните към `/api/tickets` (Vercel). Той ги препраща към n8n webhook с таен header `X-FreshCare-Secret` (n8n Header Auth). Адресът на n8n и тайната са само в сървърните променливи на Vercel и не стигат до браузъра.
2. **R1: проверка на доставката.** Търси доставката в `deliveries` и сравнява имейла. Ако не съвпадат, връща грешка 422 и нищо не се записва.
3. **Защита от prompt injection.** Guardrails (Claude Opus 5.5) проверява съобщението. Ако е опит за манипулация, запитването отива за ръчен преглед, записва се в `security_log` и не стига до AI агента.
4. **Сантимент** (Claude Sonnet 5.5): Positive / Neutral / Negative и сила 0–1.
5. **Отдел** (Text Classifier, Claude Haiku 5.5): Quality & missing items, Delivery, Subscription & account, Billing & payments, Other.
6. **Правила R6, R2–R5** (Code възел). Дните и сумата идват само от базата, не от текста на клиента. Денят на доставката е ден 0.
7. **AI чернова (RAG).** AI агент (Claude Sonnet 5.5) търси в наръчника (`kb_documents`, `match_documents`) и връща структуриран JSON: резюме, чернова на отговор, дали отговорът е в наръчника, дали се иска компенсация, език. Агентът спазва решението на правилата и не обещава нищо сам.
8. **Правила R7/R8**, запис в `tickets` и отговор към сайта с номер `FB-T-…`. Таблото го показва на живо (Supabase Realtime).

| Правило | Условие | Статус |
|---|---|---|
| R1 | Номерът на доставката и имейлът не съвпадат | Грешка 422 към формата |
| R2 | Рекламация до ден 2, кутия ≤ €40 | Auto-answered (кредит в профила) |
| R3 | Рекламация до ден 2, кутия > €40 | Waiting for approval |
| R4 | Рекламация ден 3–7 | Waiting for approval |
| R5 | Рекламация след ден 7 | Rejected |
| R6 | Силно негативно настроение (сила ≥ 0.8) | Waiting for approval, спешност High |
| R7 | Доставка или абонамент и отговорът е в наръчника | Auto-answered |
| R8 | Всичко останало (или грешка в AI) | Manual review |

Тестове: всичките 10 сценария от Приложение C минават с очаквания резултат, плюс реално запитване от живия сайт.

---

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
