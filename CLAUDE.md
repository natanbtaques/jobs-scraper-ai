# CLAUDE.md — jobs-scraper-ai

## 1. Project Snapshot

| Field | Value |
|---|---|
| Name | natan-jobs-automation |
| Type | Serverless automation (Vercel + Node.js) |
| Stack | TypeScript · Vercel Functions · Apify · Vercel Blob · OpenRouter + Gemini (free models only) · Discord Webhooks · Telegram Bot API |
| Node | ES2022, `"type": "module"` |
| Key libs | `apify-client`, `@vercel/blob` |
| Deploy | Vercel (serverless functions in `api/`) |

---

## 2. Architecture

### Folder structure

```
api/          # Vercel serverless HTTP endpoints
  jobs.ts     # GET /api/jobs — query stored jobs
  scrape.ts   # GET /api/scrape — trigger async Apify run
  collect.ts  # POST /api/collect — Apify webhook receiver; main processing
  collect-posts.ts # POST /api/collect-posts?secret= — Apify webhook for LinkedIn post search → Telegram
  telegram-webhook.ts # POST /api/telegram-webhook — Telegram button clicks (Vi / Candidatei / Não interessa)

lib/          # Business logic, no HTTP concerns
  types.ts    # All TypeScript interfaces and union types
  config.ts   # Environment variable validation + LinkedIn search URLs + all tunables
  apify.ts    # Apify client wrapper (normalize, scrape, start async)
  storage.ts  # Vercel Blob read/write + job deduplication/merge
  scoring.ts  # Keyword scoring engine + all penalty/bonus functions
  ai.ts       # AI analysis (OpenRouter → Gemini fallback) for top jobs + post classification
  discord.ts  # Embed builders + webhook sender + rate-limit handling
  telegram.ts # Post message formatter + Telegram sendMessage (posts flow)

scripts/
  test-scrape.ts  # Local CLI test — no Discord, no Blob, prints to stdout
```

### Entry/bootstrap flow

```
[Cron] GET /api/scrape
  → lib/apify.ts startAllQueriesAsync()   # fires all queries, registers webhook
  → returns immediately (~2 s)

[Apify completes] POST /api/collect
  → fetch dataset from Apify API
  → lib/apify.ts normalizeJob()           # raw → StoredJob
  → lib/storage.ts loadJobs() / mergeJobs() / saveJobs()
  → split new jobs: Brazil vs International (by location string)
  → lib/scoring.ts scoreJobs(brazilJobs, "brazil")
  → lib/scoring.ts scoreJobs(abroadJobs, "international")
  → top 15 each market
  → lib/ai.ts analyzeTopJobs()            # top 5 overall → AI embeds
  → lib/discord.ts notifyNewJobs()        # posts to Discord channel

[Apify posts task completes] POST /api/collect-posts?secret=CRON_SECRET
  → lib/apify.ts fetchPostsFromDataset()  # raw → StoredPost
  → lib/storage.ts loadPosts() / mergePosts() / savePosts()   # posts.json, saved BEFORE notifying
  → lib/scoring.ts isJobSeekerPost()      # drops "estou aberto a oportunidades", portfolios, #opentowork
  → lib/ai.ts classifyPost()              # isJobPost + matchesProfile + role/seniority/workModel/stack
  → lib/telegram.ts notifyPosts()         # matches only; posts the AI could not analyze are dropped and reported to Discord
```

### No path aliases — plain relative imports (`../lib/...`).

---

## 3. Existing Patterns

### TypeScript
- **Strict mode** enforced (`"strict": true` in tsconfig)
- No `any`, no `ts-ignore`
- All domain types live in `lib/types.ts`
- `getConfig()` validates env vars at runtime and returns a typed `Config` object — never read `process.env` directly in business logic

### Error handling
- All API handlers wrap logic in `try/catch`
- On failure: `lib/discord.ts notifyError()` posts a red embed to Discord
- `Promise.allSettled` used everywhere concurrent work can partially fail (scraping, AI analysis)

### State / storage
- No in-memory state — fully stateless serverless
- Persistent state lives in Vercel Blob as **immutable snapshots**: `state/jobs/<timestamp>.json` and `state/posts/<timestamp>.json`. Each save writes a new path and deletes all but the 3 newest; each load uses `list()` (API, not cached) to find the newest snapshot. The legacy `jobs.json` / `posts.json` are read only when no snapshot exists yet (migration)
- **Never overwrite a fixed blob path and read it back**: the public URL is CDN-cached with stale-while-revalidate and ignores query strings (`?v=` does not bust it), so each read returned the version before the latest and every save erased the previous run (Nov/2026: 32 of 72 hourly post runs lost, in alternating hours). A failed read throws instead of returning an empty database
- `mergeJobs()` owns all deduplication logic (by ID, then by title+company)
- Max 1000 jobs kept in storage; sorted by `scrapedAt` descending

### Scoring
- All weights, penalties, and bonuses are constants defined at the top of `lib/scoring.ts`
- `scoreJob()` returns `null` for jobs below `MIN_SCORE` (30) — filtered out upstream
- Market parameter (`"brazil"` | `"international"`) controls seniority bonus direction
- No global mutable state in scoring — pure functions

### Logging
- `console.log` / `console.error` only — no logging library

---

## 4. Quality Gates

| Gate | Command | Notes |
|---|---|---|
| Type-check | `npm run build` (= `tsc --noEmit`) | Covers `api/` and `lib/` only |
| Local test | `npx tsx --env-file=.env scripts/test-scrape.ts` | CLI flags: `--query <0-8>`, `--limit <n>` |

**No ESLint, Prettier, or CI pipeline configured.** Do not add them unless explicitly asked.

---

## 5. Clean Architecture Rules

- **`api/`** handles HTTP only: parse request, call `lib/`, return response. No business logic.
- **`lib/`** has no HTTP imports — pure TypeScript modules.
- **`lib/config.ts`** is the single source of truth for all tunables (limits, delays, URL lists, model names).
- **`lib/scoring.ts`** is pure logic — no I/O, no external calls.
- **`lib/apify.ts`** owns all Apify interaction — no raw `apify-client` calls outside this file.
- **`lib/storage.ts`** owns all Blob interaction — no raw `@vercel/blob` calls outside this file.
- **`lib/discord.ts`** owns all Discord interaction — embed builders and webhook sending.

---

## 6. Business Rules

### Search strategy
- **4 Brazil queries**: LinkedIn geoId for Brazil + Remote + `f_E=3,4` (Associate/Mid-Senior; `2,3` = Entry/Associate pulled graduate and intern postings) — JS/Python fullstack (Node/Nest/Python + React/Next/Vue/Angular), Fullstack + React/TS, React Native, Frontend + React. The broad PT fullstack query was replaced in Dec/2026: lowest yield, mostly .NET/Java/Sitecore
- **International queries: disabled.** Worldwide returned almost only US-only jobs; Latin America (`geoId=91000011`) returned country-restricted Spanish-speaking postings (Oct/2026: 157 jobs, 3% in Brazil). Foreign companies hiring Brazilians post with location "Brazil", so the Brazil queries already find them. The intl scoring rules stay in place for jobs located abroad
- `maxItemsPerQuery`: 6, sent to the actor as `limitPerSource` (24 items/run, 48 items/weekday ≈ $2.21/month)
- Apify free plan: $5/month, actor charges $0.002/item → `apifyMaxChargePerRunUsd` 0.15 caps each run
- Production is triggered by an **Apify Schedule → Actor Task** (Mon–Fri at 16:00 and 23:00 UTC = 12h and 19h Cuiabá, cron `0 16,23 * * 1-5`). The actor returns the newest N jobs per query, so each run covers only the last few hours of postings — two runs catch the morning and afternoon posting peaks. `/api/scrape` is not used in production. The task stores its own input: changes to search URLs in `lib/config.ts` must be mirrored in the task input on Apify
- The actor's `autoConvertToAiSearch` turns URL filters (`f_E`, `f_WT`) into AI-search text — treat them as hints, not hard filters

### Scoring philosophy
- Keywords have tiered weights: `TIER_MAIN` (20/10) > `TIER1` (10/5) > `TIER2` (6/3) > `TIER3` (3/1); first value = title match, second = description match
- "React" is disambiguated — requires programming context keywords to score
- **Market-specific seniority**:
  - Brazil: Pleno/Mid-level +60 ("pleno" anywhere; "PL", "Mid", "Middle", "Semi Senior" in the title only), Junior +5, Senior 0
  - International: Junior/Entry +60, Pleno +5, Senior -30
- **Gig platform penalty** (−80): Turing, Toptal, Lemon.io, Arc.dev, Andela, Deel. LATAM postings are **not** penalized — they are the target abroad
- **Abroad eligibility** (intl market only): LATAM/Brazil/nearshore/contractor signals +50; US-only signals (401k, 1099, W-2, "US only", "based in the US") −150; US-located with no open signal −100
- Jobs are scored on the first 5000 chars of the description — US-only signals usually sit in the benefits section at the end
- Jobs below `MIN_SCORE` 30 are dropped (Natan chose 30 over 50 to see more borderline jobs): below that a job matched only incidental keywords (SharePoint + JavaScript scored 14). Before raising it, check that good jobs are not scoring low for a detection gap (e.g. "PL" not read as pleno)
- **Work auth penalty** (−200): hard "authorized to work" requirements, citizenship/residency, no-visa-sponsorship (−100)
- **Remote bonus** +60, Onsite −15, **Hybrid −300 (excluded)** — checked first, since hybrid postings mention their "home office" days. Hybrid = the word in title/location, or work-model context in the description ("modelo híbrido", "2x por semana", "dias presenciais"); bare "híbrido" in descriptions is mobile tech ("apps híbridos"), and choice phrasing ("ou híbrido", "hybrid or") is flexible, not hybrid
- **Exclusions need −300, not a lighter penalty**: each run brings only ~8–15 new jobs, so the top 20 sends nearly every positive score — a penalty that leaves the score positive does not keep the job out of Discord
- **Stack mismatch**: frontend/mobile can be any framework, the backend must be JS/TS or Python. Off-stack (.NET/C#/Java/Spring/PHP/Laravel/Ruby/Rails/Go/Delphi/ABAP/COBOL) in the title −300; frontend/mobile-only titles skip the description check; fullstack/generic titles with off-stack in the description and no Node/Nest/Express/Fastify/Python/Django/Flask/FastAPI −300; backend-only title −50
- **Candidate requirements** −300 (from Natan's application triage): 6+ years required ("6+ anos de experiência", "at least 6 years"; ranges like "3-7 years" do not count, he has ~4.7), "necessário residir em <place other than Brazil>", PcD-exclusive postings (PcD in the title or "exclusiva para PcD"; "vagas abertas a PcD" and other affirmative postings stay). **Salary is never a filter**: he accepts offers below his target range
- **Cuiabá** (his city) in the location: hybrid/onsite count as remote (+60)
- Angular and Vue are TIER1 (he is open to Angular), plus RxJS/NgRx/Angular Material TIER2 — most Angular postings pair it with a Java/.NET/PHP backend and are dropped by the stack rule; Kotlin/native Android are welcome; LLM/RAG/OpenAI/GenAI, Cypress and Testing Library are TIER2
- **Off-role title** −300: internship/trainee/graduate, sales/marketing/GTM, Forward Deployed (FDE), Sitecore, SharePoint, Salesforce, ServiceNow, Power Platform/Apps/BI, Dynamics, SAP, OutSystems/low-code, RPA, QA/tester, DevOps/SRE, data roles — they list JavaScript in the description but are not product development
- **Foreign location** (non-remote, non-Brazil): −30

### Output
- Top 20 Brazil + top 20 International after scoring
- Top 5 overall analyzed by AI — skipped if neither `OPENROUTER_API_KEY` nor `GEMINI_API_KEY` is set. `config.aiProviders` is tried in order per call: **OpenRouter `meta/muse-ember-1.1:free`** first (1 attempt, 15 s), then **Gemini `gemini-3.5-flash-lite`** via Google AI Studio's OpenAI-compatible endpoint (2 attempts, 12 s, 3 s apart); a failed request, timeout or unparseable answer moves to the next provider. Worst case 42 s, inside the 60 s function limit. **Free only**: Natan wants no paid AI key — use only `:free` OpenRouter models (the key has $0 credit and 50 free requests/day; past that, 429 falls through to Gemini) and never link a billing account to the AI Studio project. History (Dec/2026): OpenRouter's paid model ran out of credit (HTTP 402) and unfiltered posts flooded Telegram; then Gemini alone failed in 503 "high demand" bursts that outlasted 3 retries. muse-ember is a reasoning model: `reasoningTokens` 1700 is added to `max_tokens`, or the JSON comes back cut. Rejected as fallback: `gemini-3.5-flash` (low per-minute limit, one call took 172 s), `gemma-4` (slow, prints its reasoning), `gemini-2.5-flash-lite` (404 for new keys). Providers retire models: if AI fields disappear from Discord, check the models first
- Discord: header → 🇧🇷 Brazil section → 🌎 International section; AI jobs posted first within each section
- Rate limiting: 5 jobs per batch, 1500 ms delay between messages

### LinkedIn posts flow (Telegram)
- Actor `harvestapi/linkedin-post-search` (no cookies/login), $0.002/post, $0.001 per empty search
- Query in `lib/config.ts` `POST_SEARCH_QUERY`: `(vaga OR contratando) AND ("full stack" OR fullstack OR React OR frontend)`. **LinkedIn post search returns zero results with more than 5 boolean operators** (AND/OR/NOT combined); quotes do not count
- Hourly task `linkedin-posts-telegram`: that query, `maxPosts` 6, `postedLimit` "1h", `sortBy` "date", 8h–19h Cuiabá on weekdays (cron `0 12-23 * * 1-5` UTC). With 4, 48% of runs hit the cap and dropped posts (Dec/2026)
- Morning task `linkedin-posts-telegram-morning`: same input with `maxPosts` 10, `postedLimit` "24h", at 7h Cuiabá (cron `0 11 * * 1-5` UTC) — catches posts from 19h–7h, when the hourly task does not run. Repeats from the day before are dropped by `mergePosts`
- Budget (Dec/2026): jobs ≈ $2.10 + hourly posts ≈ $1.70 + morning ≈ $0.45 ≈ $4.3–4.7 of $5/month. Hitting the limit stops all runs until the cycle resets — check usage before raising any cap
- Webhook URL must include `?secret=<CRON_SECRET>`; the endpoint returns 401 otherwise
- Notifies only `matchesProfile` posts: remote frontend/mobile with any framework, or fullstack with a Node/TS/Python backend; not 6+ years required, not PcD-exclusive, salary never rejects; hybrid and onsite are always excluded in code
- Env: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `CRON_SECRET` (letters, digits, `_` and `-` only — it is also the Telegram `secret_token`). Errors go to the Discord error embed
- Each post has inline buttons 👀 Vi / 📨 Candidatei / 🚫 Não interessa; a click swaps them for the status + ↩️ Desfazer. State lives only in the Telegram message (not persisted)
- Button clicks need a one-time `setWebhook` to `/api/telegram-webhook` with `secret_token=<CRON_SECRET>` and `allowed_updates=["callback_query"]`. Only clicks from `TELEGRAM_CHAT_ID` change anything; the endpoint always answers 200 so Telegram does not redeliver

### Deduplication
- By job ID first
- Then by `title+company` within the incoming batch (keeps highest `applicants` count)
- Already-stored jobs are skipped entirely

---

## 7. Bug Investigation Playbook

### Discord notifications not appearing
1. Check `/api/collect` logs in Vercel — did the webhook fire?
2. Check Apify run status — did it complete with status `SUCCEEDED`?
3. Verify `DISCORD_WEBHOOK_URL` and `BLOB_READ_WRITE_TOKEN` in Vercel env vars
4. Run `notifyError` path manually to confirm webhook URL works
5. Check Discord rate limit responses (429) in logs — `sendWebhook` retries once

### Jobs scraping but scoring 0 / not appearing
1. Run `scripts/test-scrape.ts --query <n>` locally
2. Check keyword matches printed — score breakdown shows `frontendScore + backendScore + bonuses`
3. Look for heavy penalties: gig platform (−80/−120), work auth (−200), location (−30)
4. Verify search URLs in `lib/config.ts` return results on LinkedIn directly

### Apify webhook not received
1. Confirm `webhookUrl` in `/api/scrape` response points to correct Vercel deployment URL
2. Check Apify run page for webhook delivery status
3. Vercel function timeout for `/api/collect` is 60 s — processing must complete within that

### TypeScript errors
- Run `npm run build` — covers only `api/` and `lib/` (`scripts/` excluded from tsconfig)
- `scripts/test-scrape.ts` is run with `tsx` directly, not via tsc

---

## 8. Workflow

### Simple tasks (rename variable, fix typo, adjust value in config)
→ Act directly. No agents.

### Complex tasks (new feature, refactor, multiple files, new endpoint)
→ Use the 5-agent pipeline:

1. **Research** — find existing patterns, endpoints, services before creating anything new
2. **Implementation** — TypeScript strict, follow architecture rules above
3. **Security & Validation** — OWASP top 10, env var validation, input sanitization at HTTP boundary
4. **Type/Quality** — `npm run build` must pass; no `any`, no `ts-ignore`
5. **Commit** — conventional commits, never commit without confirmation

---

## 9. Universal Rules

- Never commit without asking for confirmation first
- Commits: small, focused, conventional format in English (`feat`, `fix`, `refactor`, `chore`, `docs`, `perf`, `build`, `ci`)
- Never add AI as co-author or mention AI tools in commits or PRs
- No comments in code unless explaining a non-obvious *why*
- Never create what the project doesn't have (tests, CI, i18n, linting) without being asked
- Prefer self-describing code over comments
- No over-engineering: solve exactly what was asked, don't refactor the surroundings
- Always search for existing code before creating something new
- TypeScript: no `any`, no `ts-ignore`
- Never propose changes to code you haven't read
- Be direct and structured in responses
- Product language: English (commits, PRs, branch names, code)
- `CLAUDE.md` and `docs/` are globally gitignored — never add them to the project's `.gitignore`
