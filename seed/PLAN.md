# Nutcracker — open-source Walnut AI clone (plan rev 1, Aug 5 2026)

**One-liner:** The open-source networking agent. Walnut AI without the invite, the cloud, or the account — your rolodex never leaves your browser.

- Repo: `Blueturboguy07/nutcracker` (public, AGPL-3.0) · working dir `~/nutcracker`
- Listing: publik catalog slug `nutcracker`, `alternativeTo` Walnut AI (walnut.ai, invite-only, free-for-now, Sunnyvale)
- Ship target: functional MVP in one shot — built by workflow, verified end-to-end, published to GitHub + publik same day

## Why this clone works (defensibility recap)

Walnut's moat is the network they're still building, not the software. Their single-player half — the "network second brain" and the agentic digest — is commodity LLM orchestration over data the user already owns. Their multiplayer half (matchmaking liquidity) cannot be cloned and we don't try: we substitute **event-scoped matching** (a Luma event is a ready-made room of people — liquidity borrowed, not built) and **graph pooling** (friends share LinkedIn exports → real 2nd-degree paths, no platform needed). Privacy is the wedge and it's the strongest in the portfolio: Walnut asks you to upload your entire professional graph to a startup cloud; Nutcracker is local-first by architecture, not by promise.

**Hook:** Walnut AI is literally hosting tonight's AI Startup Pitch Night (Walnut Salon calendar). Nutcracker ships with that exact event as its featured demo — the open-source clone helps you network at the original's own event.

## Locked decisions

1. **Name/brand:** Nutcracker — cracks Walnut open. Dark charcoal + turquoise, in-style parity with walnut.ai (NOT pixel parity — their app is invite-only mobile; we clone the concept and vibe).
2. **Architecture:** 100% client-side static web app. Vite + React 18 + TypeScript + Tailwind v4. Dexie (IndexedDB) for all user data. No backend, no accounts, no telemetry. One optional Vercel serverless function (`api/luma.ts`) that proxies only public Luma event JSON — never user data.
3. **AI:** BYO key — Anthropic (API key **or** `claude setup-token` OAuth token; different headers, port the Lunara pattern) + OpenAI. Direct-from-browser calls (`anthropic-dangerous-direct-browser-access: true`). **Every agent feature must degrade to a deterministic heuristic with no key** (zero-cost directive).
4. **Scope: single-player + event matching only.** No user-to-user network, no cloud sync, no enrichment vendors, and absolutely **no LinkedIn scraping** (Proxycurl precedent). Only user-exported data.
5. **2nd-degree ("secondary connections"):** LinkedIn's export contains 1st-degree only. Two legitimate mechanisms:
   - **Graph pooling:** import friends'/teammates' `Connections.csv` exports tagged by owner → union graph → real 2nd-degree candidates with named intro paths ("reach Alice via Bob").
   - **Bridge inference:** match event guests/hosts against the pooled graph by company/school/exact-name → warm paths into the room.
6. **Coffee Chat Radar** is the hero feature: ranked list of who to coffee-chat this week = dormant strong 1st-degree ties + goal-relevant 2nd-degree candidates, each with a drafted outreach (or intro-request to the mutual).
7. **Featured event baked in:** `evt-3eXBFN9K6eBgvIb` — "AI Startup Pitch Night with Early Stage Investors", Aug 5 2026 5:00–8:30pm PT, AWS Builder Loft, 525 Market St SF. 384 guests, 28 Investor tickets, 5 hosts (incl. Walnut AI), 10 featured guests. Snapshot at `seed/featured-event.json` → app works fully offline for this event.
8. **Luma data path (from live probing today):**
   - `GET https://api.lu.ma/url?url=<slug>` → 200, no auth, full event JSON (hosts, featured_guests, guest_count, ticket_types). **No CORS headers** → browser needs the proxy; dev uses Vite proxy; static/Pages deploy falls back to snapshot + paste.
   - `GET https://api.lu.ma/event/get-guest-list?...` → **401 signed-out.** Full guest list therefore comes from the user: a **paste box** (copy names from the Luma guest modal while signed in) parsed leniently. No cookie handling in v1.
9. **Deploy:** GitHub Pages via Actions on day one (fully functional: snapshot + paste mode). `vercel.json` + proxy included, deploy to Vercel later when CLI is authed (not installed today). Publik CTA: `open_web` → Pages URL.
10. **Post-event mode:** after `endAt`, the Event screen flips from "who to meet" to "who did you meet → follow-up drafts" (tonight's event ends 8:30pm PT — the demo must survive the demo).

## Data model (Dexie `nutcracker-db`, v1)

- `profile` (single row): name, headline, about, goal (freetext), city, links
- `contacts`: `id` (auto), fullName, firstName, lastName, company, position, linkedinUrl, email, connectedOn (ISO), owner (`'me'` or pool owner name), source (`'linkedin' | 'google' | 'manual'`), tags[], notes, lastTouch (ISO), createdAt
- `pools`: ownerName, importedAt, contactCount
- `events`: apiId, slug, name, startAt, endAt, timezone, venue, city, hosts[], featuredGuests[], guestCount, ticketTypes[], raw, fetchedAt
- `guestLists`: eventApiId, names[] (parsed paste), pastedAt
- `metEntries`: eventApiId, guestName, note, createdAt (post-event mode)
- `settings`: provider (`'anthropic' | 'anthropic-oauth' | 'openai' | 'none'`), apiKey, model

Strength score (pure, `src/lib/strength.ts`): `recencyFactor(connectedOn, lastTouch)` × `seniorityBoost(position)` × `tagBoost`. Dormant = strength ≥ threshold AND no touch > 90 days.

## Module contracts (parallel agents build against these EXACTLY)

- `src/lib/` (scaffold owns): `db.ts`, `store.ts` (zustand: profile, settingsLoaded, activeEventId), `strength.ts`, `types.ts` (all interfaces above), `seed.ts` (imports `seed/featured-event.json` → events table on first run)
- `src/modules/ingest/` — `parseLinkedInCsv(text: string): ParseResult` (MUST handle LinkedIn's `Notes:` preamble block + blank line before the header row, quoted commas, missing emails), `parseGoogleCsv(text): ParseResult`, `importContacts(rows, owner: string): Promise<ImportSummary>` (dedupe by linkedinUrl → email → fullName+company; merging keeps richest record; pool imports never overwrite `owner:'me'` rows), fixtures + vitest
- `src/modules/graph/` — pure functions, no React: `secondDegree(mine: Contact[], pooled: Contact[]): SecondDegreeCandidate[]` (`{contact, via: Contact[], reason}` — in a pool but not mine; `via` = pool owner's matching identity or shared-company mutuals), `bridges(names: string[], all: Contact[]): Bridge[]` (exact-name hit = 1st/2nd degree in the room; company-overlap hit = warm path), `coffeeRadar(mine, pooled, profileGoal): RadarItem[]` (top dormant ties + top 2nd-degree by goal keyword overlap; deterministic, unit-tested)
- `src/modules/agent/` — `providers.ts`: `callLLM(settings, system, user): Promise<string>`; Anthropic key → `x-api-key` + `anthropic-version` + `anthropic-dangerous-direct-browser-access: true`; Anthropic OAuth (`claude setup-token`) → `Authorization: Bearer` + `anthropic-beta: oauth-2025-04-20` + browser-access header (NO x-api-key); OpenAI → bearer `/v1/chat/completions`. Model default `claude-sonnet-5` / `gpt-4o-mini`. Tasks in `tasks.ts`, each `(context) → {llmPrompt, heuristicFallback()}`: `weeklyDigest`, `profileDiagnosis`, `coffeeChatPlan(candidate)` (why-them, icebreaker, coffee invite draft, intro-request draft to the `via` mutual), `eventGamePlan(event, bridges, goal)` (ranked who-to-meet, openers, 30-sec pitch feedback for pitch night), `followUpDraft(met)`; `runTask(settings, task, ctx)` returns `{text, usedLLM: boolean}` — heuristic path must produce real, useful output
- `src/modules/luma/` — `fetchEvent(urlOrSlug): Promise<LumaEvent|null>` (try `/api/luma?slug=`; on failure return null so UI offers paste/snapshot), `parseEventHtmlPaste(html): LumaEvent|null` (extract `__NEXT_DATA__`), `parseGuestPaste(text): string[]` (strip counts/emoji/dupes; handles newline- and comma-separated), `api/luma.ts` Vercel fn (GET, slug allowlisted charset, forwards to `api.lu.ma/url?url=`, 10s timeout, passthrough JSON) + Vite dev proxy note
- `src/screens/` + `src/components/` — Onboard (goal → import CSV → optional key), Dashboard (stat tiles: contacts/pools/2nd-degree reach; Coffee Radar top 3 with draft buttons; featured event card w/ countdown), People (search/sort table, detail drawer: notes, lastTouch touch-log button, follow-up draft), Network (pool import UI + 2nd-degree explorer w/ intro paths), Event (hero w/ venue+countdown; hosts & featured guests w/ bridge badges; guest paste box; "Who to meet" ranked list; Game Plan panel; post-event met-log + follow-ups), Digest (generate weekly digest, history), Settings (provider/key/model, export-all JSON, erase-all). Router: react-router v7, sidebar nav.

## Design tokens (from walnut.ai, in-style)

bg `#1C1E22`, surface `#25282D`, surface-2 `#2D3138`, border `#3A3E45`, text `#F0F2F5`, muted `#909499`, accent `#40E0D0` (turquoise), accent-2 `#4A83D5`, pop `#FCC5FA` (sparingly). Poppins 600 headings, Inter body (self-hosted via @fontsource — no CDN). Rounded-2xl cards, generous whitespace, glassy hover. Dark-only v1.

## Build orchestration (workflow, ~13 agents, sonnet default / opus for wiring)

1. **Scaffold** (1): Vite app + ALL deps installed up front (react-router-dom, dexie, dexie-react-hooks, papaparse, zustand, tailwindcss v4, @fontsource/inter+poppins, vitest, @testing-library/react, jsdom, marked? no) — module agents may NOT touch package.json. `src/lib/*` complete, shell + stub screens, build green.
2. **Modules** (5 parallel, disjoint dirs, contracts above): ingest / graph / agent / luma / screens.
3. **Wire** (1, opus): integrate, fix drift, `tsc && build && vitest` green, every feature reachable by click.
4. **Verify** (3 parallel): feature-wiring audit vs checklist below (notetion P4 lesson — green tests hid dead features); code review; gate runner.
5. **Fix** (≤2 rounds) → re-gate.
6. **Docs** (1): README (publik house style: centered header, "free open-source alternative to Walnut AI", BYO-key table, privacy section), `docs/GUIDE.md`, LICENSE AGPL-3.0, `.github/workflows/pages.yml` (build → Pages), vercel.json.

**Feature checklist (audit gate):** import my LinkedIn CSV → contacts visible; import friend's CSV as pool → 2nd-degree candidates with named paths; Coffee Radar renders with drafts (no key = heuristic text, key = LLM); featured event renders from snapshot offline; paste guest names → bridges + ranked who-to-meet; game plan generates; post-event mode after endAt; profile diagnosis; digest; settings persist; export/erase work; refresh loses nothing.

## Publish

1. Repo: git init → AGPL LICENSE → push public → enable Pages (Actions) → live URL.
2. publik: clone, append catalog entry `{slug:'nutcracker', name:'Nutcracker', tagline:'The open-source networking agent — find who to coffee chat with, locally', category:'AI', ctaType:'open_web', openWebUrl:<pages url>, alternativeTo:{company:'Walnut AI', priceLabel:'invite-only', url:'https://walnut.ai'}, license:'AGPL-3.0', primaryLanguage:'TypeScript', ...}`, readmeHtml via scripts/sync-local.mts if it does that, else render locally. Push → Vercel auto-deploy.
3. Blocked-if: Vercel CLI unauthed (proxy deploy) → Pages covers v1; note `! vercel login` for later.

## Roadmap (post-MVP, not in this shot)

Google Contacts OAuth + Gmail header mining (desktop/Tauri to dodge CASA), .ics event import, opt-in public directory (the multiplayer bet), calendar-aware digest cron, iOS wrapper.

## Risks

- Luma markup/API drift → snapshot + paste keep the demo alive regardless.
- Browser CORS for OpenAI is allowed; Anthropic requires the dangerous-direct-browser-access header — key stays in IndexedDB, user is told plainly.
- Tonight's event ends 8:30pm PT — post-event mode is not optional polish, it's the demo's survival.
- Name collision: Nutcracker vs their own Nut AI — different category, fine; both nod to Walnut.
