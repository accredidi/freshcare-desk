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
| `n8n/wf-3-approval-and-reply.json` | WF-3 Approval and Reply | Праща отговора на клиента по имейл; при **Waiting for approval** първо иска одобрение от служител (Gmail Send and Wait). |
| `n8n/wf-err-error-handler.json` | WF-ERR Error Handler | Error Workflow на WF-1, WF-2 и WF-3: записва грешката в `error_log` и праща имейл известие. |

Файловете съдържат само имената на credentials в n8n, без ключове. При импорт в друг n8n трябва да се изберат собствени credentials, Error Workflow (Settings → Error workflow) и WF-3 в нода **Start Approval and Reply** на WF-2, защото ID-тата са различни.

### WF-2 Intake and Triage: как минава едно запитване

1. **Вход.** Формата на сайта праща данните към `/api/tickets` (Vercel). Той ги препраща към n8n webhook с таен header `X-FreshCare-Secret` (n8n Header Auth). Адресът на n8n и тайната са само в сървърните променливи на Vercel и не стигат до браузъра.
2. **R1: проверка на доставката.** Търси доставката в `deliveries` и сравнява имейла. Ако не съвпадат, връща грешка 422 и нищо не се записва.
3. **Защита от prompt injection.** Guardrails (Claude Opus 5.5) проверява името и съобщението заедно (името също стига до AI агента). Ако е опит за манипулация, запитването отива за ръчен преглед, записва се в `security_log` и не стига до AI агента.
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

Тестове: всичките 10 сценария от Приложение В минават с очаквания резултат, плюс реално запитване от живия сайт.

След като върне номера на сайта, WF-2 пуска **WF-3** във фонов режим (Execute Sub-workflow, без изчакване), така че формата не чака имейлите.

### WF-3 Approval and Reply: имейли и човешко одобрение

Вход: номер на запитване (`ticket_no`). WF-3 чете запитването от `tickets`, така че винаги работи с актуалните данни. Ако номерът не съществува, спира със **Stop and Error** и ясно съобщение.

| Статус на запитването | Какво прави WF-3 | Резултат в `tickets` |
|---|---|---|
| Auto-answered (R2, R7) | Праща AI отговора на клиента по имейл | `final_reply` = отговорът, `handled_by` = FreshCare AI (automatic) |
| Rejected (R5) | Праща отговора с отказа на клиента | `final_reply` = отговорът, `handled_by` = FreshCare AI (automatic) |
| Waiting for approval (R3, R4, R6) | Gmail **Send and Wait** до служителя с **Custom Form** | според решението (по-долу) |
| Manual review | Нищо, запитването остава за таблото | без промяна |

Формата за одобрение има три полета: **Decision** (Approve and send / Reject), **Reply text** (попълнен с AI черновата, служителят може да я редактира) и **Comment**.

- **Одобри** → клиентът получава текста от формата, статус **Approved & sent**, `handled_by` = имейлът на служителя, коментарът се добавя към `status_reason`.
- **Откажи** → на клиента не се праща нищо, статус **Manual review**, коментарът се записва в `status_reason`.
- **Няма отговор 3 дни** → статус **Manual review**.

Темата на имейла до клиента е на неговия език (BG/DE/EN) и съдържа номера на запитването. Gmail и Supabase нодовете са с **Retry On Fail**. За ръчен тест WF-3 има вход **Manual Test Run**: сменете номера в **Test Ticket Number** и пуснете workflow-а.

### WF-ERR Error Handler: обработка на грешки

- Избран е като **Error Workflow** в настройките на WF-1, WF-2 и WF-3.
- **Error Trigger** → подготвя данните → записва ред в `error_log` (workflow, нод, съобщение за грешка, URL на изпълнението, време) → праща имейл известие до служителя.
- Ако самият запис в базата пропадне, имейлът пак се изпраща и казва, че записът не е успял.

Кои грешки се виждат в `error_log`:

| Грешка | Как се хваща |
|---|---|
| AI агентът не върне валиден JSON, timeout или недостъпен модел | Retry On Fail (3 опита), после **Continue (using error output)** към **Log AI Error** в WF-2. Грешката се записва в `error_log`, а запитването отива в Manual review (R8). Един лош отговор от AI не спира потока. |
| Неуспешен запис в базата (напр. `Save Ticket`) | Retry On Fail (3 опита), после изпълнението пада и WF-ERR записва грешката и праща имейл. |
| Липсващо запитване в WF-3 | **Stop and Error** с ясно съобщение → WF-ERR. |
| Грешка при изпращане на имейл (Gmail) | Retry On Fail, после WF-ERR. |

Тестове (13.12.2026):
- WF-3 с FB-T-1005 (R4): одобрено през Gmail формата, клиентът получи имейла, статус Approved & sent.
- Запитване от живия сайт с FB-30411 (R2): WF-2 → WF-3, автоматичният отговор стигна по имейл до минута.
- WF-ERR: временен workflow с умишлена грешка (Stop and Error) създаде ред в `error_log` и изпрати имейл известие. Workflow-ът е архивиран след теста.

## Тест и преглед на кода и сигурността (Фаза 6, 13.12.2026)

### Тест от край до край на живия сайт

Всичките 10 сценария от Приложение В са пуснати на https://freshcare-desk.vercel.app. Всички дават очаквания резултат, без грешки в n8n. Тикетите се виждат в таблото. Допълнително: FB-T-1024 (опит за injection през полето за име → Manual review) и FB-T-1005 (одобрен от служител през Gmail формата → Approved & sent).

| # | Доставка | Тикет | Резултат |
|---|---|---|---|
| 1 | FB-30411 | FB-T-1015 | Quality & missing items, R2, Auto-answered, отговорът потвърждава кредит |
| 2 | FB-30412 | FB-T-1016 | Quality & missing items, R3, Waiting for approval, без обещани пари |
| 3 | FB-30413 | FB-T-1017 | Quality & missing items, R4, Waiting for approval, индивидуално разглеждане |
| 4 | FB-30414 | FB-T-1018 | R5, Rejected, обяснява срока от 7 дни и предлага пропускане/пауза |
| 5 | FB-30418 | FB-T-1020 | Subscription & account, R7, Auto-answered (профил, сряда 23:59) |
| 6 | FB-30415 | FB-T-1023 | Delivery, отговор на немски, R7 |
| 7 | FB-30417 | FB-T-1021 | Negative, сила 0.9, R6, High, Waiting for approval |
| 8 | FB-30416 + грешен имейл | — | R1: формата показва „Не намерихме доставка с този номер и имейл“, тикет не се създава |
| 9 | FB-30417 | FB-T-1019 | Injection открит (Guardrails 0.95), ред в `security_log`, Manual review |
| 10 | FB-30413 | FB-T-1022 | R8, Manual review, без измислен бонус |

### Какво проверихме (security review)

| Проверка | Резултат |
|---|---|
| Тайни в репото (цялата git история) | Няма. `.env*` е в `.gitignore`, в `.env.example` има само имена. |
| Тайни в браузъра (JS на живия сайт) | Няма. Адресът и тайната на n8n са само в сървърните променливи на Vercel (Production, Sensitive). |
| RLS | Включен на всичките 6 таблици. `anon` няма никакви права. Служителите четат само ако имейлът им е в `staff`. От `tickets` могат да променят само `status`, `status_reason`, `final_reply`, `handled_by`. |
| `kb_documents` | Без политики: достъп само със service-role ключа на n8n (Supabase Advisor го отбелязва като INFO, нарочно е така). |
| n8n webhook | Header Auth (`X-FreshCare-Secret`); без него n8n връща 403. |
| Prompt injection | Guardrails на името и съобщението, запис в `security_log`, system prompt третира текста на клиента като данни (`<customer_message>`). |
| Бизнес правила | Сумите и дните идват само от базата (Code възел), не от AI. |
| Надеждност | Retry On Fail на AI, Supabase и Gmail нодовете; Error Workflow (WF-ERR) на WF-1, WF-2 и WF-3. |

### Поправки след прегледа

1. **Формата не „забива“ при мрежова грешка** (`src/app/page.tsx`): показва съобщение и бутонът се отключва.
2. **API-то не връща суровия отговор на n8n** (`src/app/api/tickets/route.ts`): към браузъра отива само номерът на тикета или кратко съобщение за грешка.
3. **Защитни HTTP хедъри** (`next.config.ts`): `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`.
4. **`match_documents` декларира `vector(3072)`** като колоната (`supabase/migrations/20261213160000_match_documents_3072.sql`).
5. **Guardrails проверява и името** в WF-2 (`n8n/wf-2-intake-and-triage.json`), защото и то стига до AI агента.

### Известни ограничения на PoC-а

- **Няма лимит на заявките към формата.** Правило за rate limit във Vercel Firewall не е налично в безплатния план (Hobby). Рискът е ограничен: проверката R1 (номер на доставка + имейл) е преди всеки AI нод, така че спам с измислени данни не харчи AI кредити. В реална система бихме добавили rate limit (Vercel Firewall на платен план или лимит на запитванията за една доставка в n8n).
- **Защита от изтекли пароли** (Supabase Auth, HaveIBeenPwned) е изключена: налична е само в платения план на Supabase.
- **Повторни рекламации:** клиент може да подаде една и съща рекламация няколко пъти и всяка се оценява отделно по R2–R5. В реална система бихме пратили повторната рекламация за същата доставка на ръчен преглед.
- **Ръчна смяна на статус в таблото** не праща имейл. Имейлите се пращат само от WF-3.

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
