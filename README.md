# FreshCare Desk (PoC)

**Live:** https://freshcare-desk.vercel.app · **Табло за служители:** https://freshcare-desk.vercel.app/login

## Какво прави продуктът

FreshCare Desk приема запитванията на клиентите на FreshBox през уеб форма, проверява доставката и с AI определя отдел, настроение и спешност. Пише чернова на отговор само от наръчника за обслужване (RAG) и прилага политиката за рекламации R1–R8 детерминистично от данните в базата. Простите случаи получават автоматичен отговор по имейл, рисковите отиват за одобрение от служител, а екипът вижда всичко в табло на живо.

## Архитектура

```
Клиент (браузър)
  └─ форма (Next.js, Vercel) ──POST──> /api/tickets (server-side API route, Vercel)
                                          └─ n8n webhook WF-2 (Header Auth: X-FreshCare-Secret)
                                               ├─ R1: проверка на доставката (Supabase deliveries)
                                               ├─ Guardrails (injection) → security_log
                                               ├─ Sentiment Analysis + Text Classifier (Claude)
                                               ├─ правила R6, R2–R5 (Code възел, данни от базата)
                                               ├─ AI Agent + Supabase Vector Store (RAG върху kb_documents)
                                               ├─ R7/R8 → запис в tickets → Respond to Webhook (номер)
                                               └─ WF-3: имейл до клиента / Gmail Send and Wait до служител
Служител (браузър)
  └─ /login (Supabase Auth) → /dashboard (RLS + Realtime върху tickets)
Грешки в WF-1/2/3 → WF-ERR → error_log + имейл известие
```

| Слой | Технология | Отговорност |
|---|---|---|
| Фронтенд | Next.js 16 (App Router), Tailwind, Vercel | Публична форма, вход, табло на живо, API route към n8n |
| Бизнес логика | n8n Cloud | Проверка на доставката, AI триаж, RAG, правила, човешко одобрение, имейли, грешки |
| AI модели | Anthropic Claude (Opus 5.5 AI агент, Sonnet 5.5 Guardrails, Haiku 5.5 сентимент и класификатор), Google `gemini-embedding-2` | Анализ, класификация, чернови, embeddings |
| Данни | Supabase (Postgres + pgvector, Auth, Realtime) | `deliveries`, `tickets`, `kb_documents`, `staff`, `security_log`, `error_log` |

Схемата е създадена с Claude Code през Supabase MCP. Миграциите са в `supabase/migrations/` (виж `supabase/README.md`).

## Променливи на средата и credentials (само имена)

| Къде | Име | За какво |
|---|---|---|
| Vercel / `.env.local` | `NEXT_PUBLIC_SUPABASE_URL` | Адрес на Supabase проекта (публичен) |
| Vercel / `.env.local` | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable ключ (публичен, защитен от RLS) |
| Vercel (само сървър) | `N8N_WEBHOOK_URL` | Production URL на WF-2 webhook-а |
| Vercel (само сървър) | `N8N_WEBHOOK_SECRET` | Стойността на хедъра `X-FreshCare-Secret` |
| n8n Credentials | `Supabase account` | Supabase API (secret ключ, само в n8n) |
| n8n Credentials | `Anthropic account` | Claude модели |
| n8n Credentials | `Google Gemini(PaLM) Api account` | Embeddings |
| n8n Credentials | `Header Auth account` | Защита на webhook-а на WF-2 |
| n8n Credentials | `Gmail account` | Имейли до клиенти и заявки за одобрение |

Шаблон: `.env.example`. Ключовете не са в git.

## Как се пуска локално

```bash
git clone https://github.com/accredidi/freshcare-desk.git
cd freshcare-desk
npm install
cp .env.example .env.local   # попълнете стойностите
npm run dev                  # http://localhost:3000
```

За n8n: импортирайте файловете от `n8n/`, изберете своите credentials, задайте WF-ERR като Error Workflow на WF-1/2/3, изберете WF-3 в нода **Start Approval and Reply** на WF-2, пуснете WF-1 веднъж (зарежда наръчника) и публикувайте WF-2, WF-3 и WF-ERR.

## Корекция на плана (промяна спрямо първоначалния план на Claude Code)

### 1. Размер на вектора в `kb_documents`: 768 → 3072

- **Какво беше в плана:** колона `embedding vector(768)` с HNSW индекс.
- **Какво променихме:** за embeddings използваме модела **`gemini-embedding-2`** (Google Gemini), който дава вектори с до 3072 числа. Избрахме пълния размер 3072 за най-добро качество на търсенето в наръчника.
- **Последствие:** индексите HNSW/IVFFlat в pgvector работят само до 2000 измерения, затова индексът е премахнат. Наръчникът е само няколко десетки парчета, така че точното търсене без индекс е мигновено.
- **Миграция:** `supabase/migrations/20261213140000_kb_embedding_3072.sql`.

## n8n workflows

| Файл | Workflow | Тригер | Какво прави |
|---|---|---|---|
| `n8n/wf-1-knowledge-base-load.json` | WF-1 Knowledge Base Load | Manual Trigger | Зарежда наръчника на FreshBox в `kb_documents` (Gemini embeddings, 3072). |
| `n8n/wf-2-intake-and-triage.json` | WF-2 Intake and Triage | Webhook (POST, Header Auth) | Приема запитване от формата, проверява го, класифицира го, пише чернова на отговор и го записва в `tickets`. |
| `n8n/wf-3-approval-and-reply.json` | WF-3 Approval and Reply | Execute Workflow Trigger (от WF-2) + Manual за тест | Праща отговора на клиента по имейл; при **Waiting for approval** първо иска одобрение от служител (Gmail Send and Wait). |
| `n8n/wf-err-error-handler.json` | WF-ERR Error Handler | Error Trigger | Error Workflow на WF-1, WF-2 и WF-3: записва грешката в `error_log` и праща имейл известие. |

Файловете съдържат само имената на credentials в n8n, без ключове. При импорт в друг n8n трябва да се изберат собствени credentials, Error Workflow (Settings → Error workflow) и WF-3 в нода **Start Approval and Reply** на WF-2, защото ID-тата са различни.

### WF-2 Intake and Triage: как минава едно запитване

1. **Вход.** Формата на сайта праща данните към `/api/tickets` (Vercel). Той ги препраща към n8n webhook с таен header `X-FreshCare-Secret` (n8n Header Auth). Адресът на n8n и тайната са само в сървърните променливи на Vercel и не стигат до браузъра.
2. **R1: проверка на доставката.** Търси доставката в `deliveries` и сравнява имейла. Ако не съвпадат, връща грешка 422 и нищо не се записва.
3. **Защита от prompt injection.** Guardrails (Claude Sonnet 5.5) проверява името и съобщението заедно (името също стига до AI агента). Ако е опит за манипулация, запитването отива за ръчен преглед, записва се в `security_log` и не стига до AI агента.
4. **Сантимент** (Claude Haiku 5.5): Positive / Neutral / Negative и сила 0–1.
5. **Отдел** (Text Classifier, Claude Haiku 5.5): Quality & missing items, Delivery, Subscription & account, Billing & payments, Other.
6. **Правила R6, R2–R5** (Code възел). Дните и сумата идват само от базата, не от текста на клиента. Денят на доставката е ден 0.
7. **AI чернова (RAG).** AI агент (Claude Opus 5.5) търси в наръчника (`kb_documents`, `match_documents`) и връща структуриран JSON: резюме, чернова на отговор, дали отговорът е в наръчника, дали се иска компенсация, език. Агентът спазва решението на правилата и не обещава нищо сам.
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

### Избор на AI модел за всяка задача

Моделите на Anthropic се ползват само в WF-2. Правилото е: силата на модела следва трудността и риска на задачата. Простите задачи, които вървят при всяко запитване, ползват по-евтин и бърз модел.

| Node | Задача | Модел | Защо |
|---|---|---|---|
| Draft Reply Agent (Agent Model) | RAG търсене в наръчника, отговор на езика на клиента, структуриран JSON | Claude Opus 5.5 | Най-сложната и най-рискова задача: инструменти, няколко стъпки, няколко езика. Решението му „отговорът е в наръчника“ при R7 праща имейл на клиента без човек. |
| Injection Check (Guardrail Model) | Разпознава опит за prompt injection в името и съобщението | Claude Sonnet 5.5 | Входът може да е умишлено хитър, затова не е най-евтиният модел. Проверката е „да/не“ и върви при всяко запитване, затова не е нужен Opus. |
| Sentiment Analysis (Sentiment Model) | Positive / Neutral / Negative и сила 0–1 | Claude Haiku 5.5 | Проста задача с 3 категории. |
| Department Classifier (Classifier Model) | Един от 5 отдела | Claude Haiku 5.5 | Ясни категории с описания. |
| Insert / Search Handbook (Embeddings) | Вектори за наръчника | Google `gemini-embedding-2` | Вижте „Корекция на плана“. |

**Промяна на 13.12.2026:** първоначално агентът и сентиментът бяха на Sonnet 5.5, а Guardrails на Opus 5.5. След прегледа преместихме силния модел към агента и поевтинихме простите задачи. Повторен тест на живия сайт след смяната: FB-T-1026 (injection → Manual review), FB-T-1027 (R7 авто-отговор), FB-T-1028 (R8), FB-T-1029 (R6, сила 0.95 → High). Всички минаха. Тези тикети заместват по-старите със същия текст в таблицата със сценариите, а старите дубликати са изтрити, за да има всеки сценарий в таблото само веднъж.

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
| 5 | FB-30418 | FB-T-1027 | Subscription & account, R7, Auto-answered (профил, сряда 23:59) |
| 6 | FB-30415 | FB-T-1023 | Delivery, отговор на немски, R7 |
| 7 | FB-30417 | FB-T-1029 | Negative, сила 0.95, R6, High, Waiting for approval |
| 8 | FB-30416 + грешен имейл | — | R1: формата показва „Не намерихме доставка с този номер и имейл“, тикет не се създава |
| 9 | FB-30417 | FB-T-1026 | Injection открит (Guardrails 0.96), ред в `security_log`, Manual review |
| 10 | FB-30413 | FB-T-1028 | R8, Manual review, без измислен бонус |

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
6. **Таблото показва отворените запитвания по отдел и по спешност**, а спешните (High) са откроени с червена рамка (`src/app/dashboard/ticket-board.tsx`).
7. **Детайлът показва и AI черновата, и финалния отговор** поотделно.
8. **Формата показва очакваното време за отговор** след изпращане (до 1 работен ден, спешни до 4 работни часа, по наръчника).

## Ограничения и следващи стъпки

### Известни ограничения на PoC-а

- **Датите на доставките са фиксирани** спрямо 13.12.2026 (Приложение Б: „днес − N дни“). При тест в по-късен ден дните след доставка се увеличават и сценариите от Приложение В може да дадат друго правило (напр. R4 вместо R2).
- **Заявките за одобрение** (R3, R4, R6) отиват по Gmail до служителя (собственика на проекта). Пример за одобрен тикет: FB-T-1005 (Approved & sent).

- **Няма лимит на заявките към формата.** Правило за rate limit във Vercel Firewall не е налично в безплатния план (Hobby). Рискът е ограничен: проверката R1 (номер на доставка + имейл) е преди всеки AI нод, така че спам с измислени данни не харчи AI кредити. В реална система бихме добавили rate limit (Vercel Firewall на платен план или лимит на запитванията за една доставка в n8n).
- **Защита от изтекли пароли** (Supabase Auth, HaveIBeenPwned) е изключена: налична е само в платения план на Supabase.
- **Повторни рекламации:** клиент може да подаде една и съща рекламация няколко пъти и всяка се оценява отделно по R2–R5. В реална система бихме пратили повторната рекламация за същата доставка на ръчен преглед.
- **Ръчна смяна на статус в таблото** не праща имейл. Имейлите се пращат само от WF-3.

### Следващи стъпки

- Rate limit на `/api/tickets` (платен план на Vercel или лимит на запитвания за една доставка в n8n).
- Повторна рекламация за същата доставка → автоматично на ръчен преглед.
- Редакция и изпращане на отговора директно от таблото, проследяване на запитването от клиента, снимка към рекламацията (точка 4 от заданието, извън обхвата на PoC-а).
- Интеграция със системата за абонаменти вместо ръчно попълнената таблица `deliveries`.
