# BetBuddy — Your Buddy's got a call. Beat it.

The tutor fans wish existed: predict with your beliefs, post your
scenario, discuss in the room, get graded after the game. No betting
in the app. Live: https://betbuddy-knkw.onrender.com/

The homepage keeps the BetBuddy wordmark after the splash and
explains the loop for new users in EN/ES: pick a game, make your
call, get graded — plus what the Featured badge means and that
Buddy posts its call in the featured room before kickoff. The
how-it-works card shows once per browser (`betbuddy-onboarding-seen`
in localStorage, or dismiss it with "Got it"); the wordmark stays.
First visit to a game room shows a one-time onboarding banner
(`betbuddy-room-onboarding-seen`) explaining Chat / Timeline /
Predict, tap-a-card-to-remix, and post-your-call-get-graded, in
EN/ES with a "Got it" dismiss.
My calls on the homepage is the track record: every posted
scenario is stored on this device only (no accounts yet, so no
cross-device sync and no history reconstructed from the chat
window), graded with Brier against fair market once final, with
Pregame and Live averages kept separate and a small-sample warning
under 20 graded calls, in EN/ES.
Game rooms keep a compact hierarchy within WCAG AA floors: no
redundant room title or footer — the scoreboard is the heading,
team names carry their rankings, and presence sits small below
it. The EN/ES toggle lives on the homepage only; the saved
language (`betbuddy-lang`) applies on every page, and user chat
messages are never translated. A greyscale footer
on the homepage carries the
tagline, the Socratic learning loop, and "Built by Eddie with Muse"
in EN/ES.

Spring Boot app (Java 17) covering college football, NFL, and
La Liga: schedules, live scores, per-game chatrooms, a Predict tab,
full English/Spanish UI, dark mode for everyone.

Data comes from ESPN's unofficial API as documented in
https://gist.github.com/akeaswaran/b48b02f1c94f873c6655e7129910fc3b

```
GET https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?dates=20260905&groups=80&limit=400
```

No API key is required. It is not an official ESPN API: it can change,
throttle (HTTP 403/429), or disappear without notice. All ESPN calls
go through an in-memory TTL cache (`TtlCache`): schedule/scoreboard/
teams 60s, summary (score/timeline/odds) 15s, and stale data is
served when ESPN fails or 403s after a successful fetch. The cache
is per-instance and cold-starts empty on deploy, then refills.

## User journey

```mermaid
flowchart LR
    A["Pick a game<br/>featured, date, or team search"] --> B["Open the game room"]
    B --> C["Predict: set facts<br/>and belief weights"]
    C --> D["Compare three numbers<br/>fair market, standard, yours"]
    D --> E["Post your scenario<br/>to chat"]
    E --> F["Chat with friends<br/>remix their scenarios"]
    F --> G["Follow live<br/>score and timeline"]
    G --> H["Postgame recap<br/>Brier score grading"]
    H -->|"learn and improve"| C
```

How to read it: a fan finds a game (the featured game is pinned
first, or they search by team across the next 30 days), opens its
room, and prices their beliefs in the Predict tab. The three
numbers — fair (no-vig) market, the standard model, and their own
model — make disagreement visible before they commit to a scenario
card in chat. Friends can click a card to remix those beliefs into
their own Predict tab (their own scenario is snapshotted and
restorable via the "My scenario" chip), quote timeline plays into
chat while the game is live, and after the final whistle the recap
grades every posted scenario with a Brier score. That grade is the
teaching moment: it feeds back into the next prediction, which is
the loop the whole app is built around — predict, discuss, get
graded, improve. No betting happens at any step.

## Dependency

Spring Boot 3.2+ (for `RestClient`), with the web starter, which also
brings in Jackson for JSON parsing:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-web</artifactId>
</dependency>
```

On Spring Boot 4 the Java code is unchanged, but the starters are
modular: `spring-boot-starter-web` becomes
`spring-boot-starter-webmvc`, and the auto-configured
`RestClient.Builder` bean now comes from its own starter, which must
be added explicitly:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-webmvc</artifactId>
</dependency>
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-restclient</artifactId>
</dependency>
```

Boot 4 uses Jackson 3 internally, but the annotations used here
(`@JsonIgnoreProperties`) stayed in `com.fasterxml.jackson.annotation`,
so no import changes are needed.

For the per-game chatrooms, add the WebSocket starter (same name on
Boot 3 and Boot 4):

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-websocket</artifactId>
</dependency>
```

Chat history is stored in PostgreSQL via Spring Data JPA:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-data-jpa</artifactId>
</dependency>
<dependency>
    <groupId>org.postgresql</groupId>
    <artifactId>postgresql</artifactId>
    <scope>runtime</scope>
</dependency>
```

Optional but recommended in development, for automatic restart on
classpath changes (pair it with your IDE's build-on-save):

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-devtools</artifactId>
    <optional>true</optional>
</dependency>
```

Package layout (under `com.betbuddy.chat`, main class
`ChatApplication`):

- `espn` — `EspnClient`, `EspnDataController`, ESPN DTOs
  (`EspnScoreboardResponse`, `EspnSummaryResponse`,
  `EspnTeamsResponse`), `NextGames`
- `gamechat` — `GameChatController`, `GameChatPresence`, and the
  flattened game records (`GameSchedule`, `GameScore`, `GameEvent`,
  `GameOdds`)
- `chat` — `ChatHistoryController`, `ChatMessageRepository`,
  `StoredChatMessage`
- `config` — `WebSocketConfig`
- `league` — `League`, `TeamInfo`

Spring Boot provides the `RestClient.Builder` bean the client
constructor asks for.

## Usage

Inject `EspnClient` and call:

```java
List<GameSchedule> games = client.getGamesOn(LocalDate.of(2026, 9, 5));
List<GameSchedule> season = client.getSeasonSchedule(2026);
```

Or use the included controller:

```
GET /api/espn-data/schedule?date=2026-09-05
GET /api/espn-data/schedule?date=2026-09-05&groups=80   (FBS only)
GET /api/espn-data/schedule?date=2027-01-02&league=la-liga
GET /api/espn-data/schedule/next?league=nfl
GET /api/espn-data/teams?league=la-liga
GET /api/espn-data/teams/{teamId}/schedule?league=la-liga
GET /api/espn-data/schedule/season?year=2026
GET /api/espn-data/games/{gameId}/score?league=nfl
GET /api/espn-data/games/{gameId}/timeline?league=la-liga
GET /api/espn-data/games/{gameId}/odds?league=nfl
GET /api/espn-data/games/{gameId}/chat/history
```

## Frontend

`src/main/resources/static/index.html` + `js/main.js` is the schedule
page; `chat.html` + `js/chat.js` is the game page; `js/i18n.js` is
the shared EN/ES dictionary; `js/predict-math.js` is the pure
prediction math (probability, odds/no-vig, implied score, Brier)
extracted from `chat.js` as a native ES module — no DOM/state/i18n,
so logic tests import it directly. `js/timeline.js` is the event
timeline (30s polling, rendering, quote-a-play), also extracted
from `chat.js`: `chat.js` passes page deps plus one `onQuote`
callback into `createTimeline(...)`, so there are no circular
imports and logic tests drive it with a fake DOM/fetch.
`js/scenario.js` is the scenario card (plain-word belief
weights, fair-market/implied-score lines, malformed-payload
guards), also extracted from `chat.js`: data in, card out, with
one `onRemix` callback back into chat. `js/predict.js` is the
Predict tab (fact/belief sliders, odds + Elo auto-fill,
fair/standard/your bars, implied score, post payload), also
extracted from `chat.js`: `chat.js` passes page deps plus one
`onPost` callback into `createPredict(...)`, and remix /
"My scenario" state stays in `chat.js`, crossing into Predict
only through `getState()`/`setState()` — the seam future
Predict features (new factors, saved weights, live win
probability) plug into.
`chat.js` keeps the remaining UI/state. Plain script references (no `?v=`
cache-busters; `spring.web.resources.cache.cachecontrol.no-cache=true`).

Schedule page: league selector (College Football / NFL / La Liga),
date picker that auto-jumps to the next date with games, inline
EN | ES toggle, and **multi-date team search** — type 2+ characters
(name, abbreviation, or alias like `uga`/`bama`/`barca`,
accent-insensitive) and it searches the next 30 days in the selected
league, grouped by date; clearing restores the date browse. The
search box is labeled "Searches the next 30 days" up front, the
stale list dims (and ignores clicks) while a search is in flight so
intermediate matches never read as final, a no-match empty state
offers Clear search, and whenever the date picker is not on today a
Back to today button resets it. The
featured game (ranked matchup, comment heat, live, soon kickoff) is
always pinned first, including in search. Each card's comment hint
is emphasized so the room draws the eye: **purple bold** ("12
comments") when fans are already talking, **white bold** ("Be the
first to comment") when the room is empty — purple is reserved for
activity. Kickoff countdown shows
only within 24 hours. Language, league/filter, and username persist
in `localStorage`; the date deliberately does not. The loading
splash shows once per tab session (returning home does not replay
it) and fades once the initial load settles — success, error, or
timeout — and a failed load shows the error with a Retry button
(EN/ES) instead of leaving the splash covering the page.

**Postponed/cancelled games** (`STATUS_POSTPONED`/`STATUS_CANCELED`)
show an amber Postponed/Aplazado badge with the new kickoff (or
"New date TBD"), group under their actual rescheduled date, are
never featured or graded, and keep chat/Predict open. ESPN also
files some postponed games under their original date with a plain
scheduled status (Texas-Wake Forest, Jan 2027), so schedule reads
fetch the neighbouring date buckets, dedupe by game id, keep only
games kicking off on the requested date in the viewer's timezone
(`tz` param), and flag games filed under an earlier date with a
**Moved/Movido** badge and "Moved to {date}" — they appear only
on their new date, never the original one.

## Per-game chatrooms (WebSocket/STOMP)

Each game card links to `chat.html?gameId=<ESPN event id>`. That id is
the room key — rooms need no setup; subscribing creates one.

- `WebSocketConfig` registers the STOMP endpoint at `/ws`, application
  prefix `/app`, and an in-memory broker on `/topic`
  (`registry.enableSimpleBroker("/topic")` — without it subscriptions
  are accepted but nothing is ever delivered).
- `GameChatController` handles `@MessageMapping("/games/{gameId}/chat")`,
  saves the message to Postgres, then broadcasts explicitly with
  `SimpMessagingTemplate.convertAndSend("/topic/games/{gameId}", ...)`.
  The broadcast carries the database id so clients can de-duplicate
  against loaded history.
- `chat.js` connects with `@stomp/stompjs`, subscribes to
  `/topic/games/<gameId>`, and publishes to `/app/games/<gameId>/chat`
  with a `content-type: application/json` header (required, or Spring
  silently drops the message instead of converting it).
- `GameChatPresence` counts who is in each room from subscribe /
  unsubscribe / disconnect events and broadcasts the headcount to
  `/topic/games/<gameId>/presence`; `chat.js` shows it in the status
  line. Disconnect handling matters: a closed tab sends no
  unsubscribe, so without it the count would only ever go up.

Everyone who clicks the same game subscribes to the same topic, so
they share a room; different games are isolated topics. The in-memory
broker only works on a single instance — behind a load balancer with
multiple instances, use a broker relay (e.g. RabbitMQ) or Redis
pub/sub instead.

Messages are stored in PostgreSQL (`StoredChatMessage` entity,
`ChatMessageRepository`). `chat.js` loads the last 50 from
`GET /api/espn-data/games/{gameId}/chat/history` on join, so
late joiners see recent scrollback. If the database is down, sending
fails rather than broadcasting unsaved. Consider a retention job
(e.g. delete messages a few days after the game) to keep the table
small.

Configuration (see `application.properties.example`): datasource
settings come from environment variables (`DB_HOST`, `DB_PORT`,
`DB_NAME`, `DB_USERNAME`, `DB_PASSWORD`) with local defaults, and
`server.port=${PORT:8088}` so hosts that assign a port work too.
Local Postgres via Docker:

```bash
docker run --name betbuddy-db -e POSTGRES_DB=betbuddy \
  -e POSTGRES_USER=betbuddy -e POSTGRES_PASSWORD=betbuddy \
  -p 5432:5432 -v betbuddy-data:/var/lib/postgresql/data \
  -d postgres:17
```

The chat page header shows the current/final score: `chat.js` polls
`GET /api/espn-data/games/{gameId}/score` every 30 seconds
(backed by ESPN's `summary?event={gameId}` endpoint) and stops
polling once the game is final. Live games get strong emphasis:
a filled red LIVE pill (white text, WCAG AA contrast) with the
quarter/clock grouped beside it and a big bold score on the
homepage card, and a filled larger LIVE pill with a red-accented
scoreboard in the room (EN "LIVE" / ES "EN VIVO"; pulse respects
prefers-reduced-motion). The final score stays up with the winner
highlighted.

Below the scoreboard are Chat / Timeline / Predict tabs; the
scoreboard and message composer stay visible. Timeline events are
clickable to quote the play into chat.

The event timeline (scoring plays with how they were scored,
penalties, turnovers — newest first) is polled from
`GET /api/espn-data/games/{gameId}/timeline`, built server-side
from the summary endpoint's `scoringPlays` and `drives.*.plays[]`,
on the same 30-second beat as the score. Injuries are not included:
ESPN's summary feed does not carry them in a reliable form.

No built-in dictation — users use their device keyboard's.

**Spanish:** the whole UI translates via the EN | ES toggle
(`js/i18n.js`, dictionary-parity tested), including the native
date picker's `lang` (`es-ES`/`en-US` on the date input, so its
format/calendar follow the toggle); user chat messages and
team names are never translated. ESPN free text without a
dictionary equivalent (play narrative, odds provider strings) stays
as-is.

**Admin:** `DELETE /api/admin/games/{roomId}/chat` clears a room's
stored messages. `/api/admin/**` and Swagger UI
(`/swagger-ui.html`) are HTTP-Basic protected via
`ADMIN_USERNAME`/`ADMIN_PASSWORD` env vars; with no password set,
nobody can log in.

Mobile layout: fixed app-style page (`100dvh`, internal scrolling,
composer pinned at the bottom), compact scoreboard under 600px,
16px inputs so iOS Safari doesn't auto-zoom on focus, and a
plain script references with no-cache headers so phones don't run
stale copies. Under 600px the Predict/chat panels (which scroll
internally with no visible scrollbar) get a bottom fade +
chevron scroll hint while more content sits below; it hides at
the bottom, when everything fits, on the Timeline tab, and while
the new-messages pill is up. Tapping it scrolls the active panel
(Chat or Predict) to its bottom and never switches tabs -- it
catches the tap itself, since `pointer-events: none` let taps
fall through to a scenario card under the fade in Chat, whose
click remixes and jumps to Predict. CSS chevron, reduced-motion
safe, EN/ES aria-label, and never shows on desktop widths.

## Deployment (Render)

`Dockerfile` (Java 17, multi-stage Maven build) and `render.yaml`
(Blueprint: free web service + free Postgres, credentials wired via
`fromDatabase`) are included. Both live in the repo root; the file
must be named `render.yaml` (not `.yml`) or Render won't find it.
One repo holds everything — the database is a service Render
provisions from the Blueprint, not a separate repo. In the Render
dashboard: New + → Blueprint → pick the repo; the preview should
list both the web service and the database before you apply.

Details worth knowing:

- **Region** is set to `virginia` for both the web service and the
  database. They must match or the internal database connection
  fails, and region can't be changed after creation.
- **Domain**: the service `name` becomes the free
  `<name>.onrender.com` URL (with a random suffix if taken). A
  custom domain can be declared via `domains:` in `render.yaml`
  or added in the dashboard; Render issues HTTPS automatically,
  which phones expect.
- **Cold starts**: `JAVA_TOOL_OPTIONS` in `render.yaml` sets
  `-XX:TieredStopAtLevel=1 -Xmx400m` for faster boot and a heap
  cap that fits the free instance. Free web services still sleep
  after inactivity (first load takes ~30–60s); only a paid
  always-on instance removes that.
- **Free Postgres expires** after a limited period (check the date
  on the database page) unless upgraded.
- If the app logs `Connection to localhost:5432 refused` on
  Render, the `DB_HOST`/`DB_NAME`/`DB_USERNAME`/`DB_PASSWORD`
  variables didn't reach the service — check that the Blueprint
  created the database and that the variables exist under the web
  service's Environment tab.

## Leagues: college football, NFL, La Liga

All endpoints accept `?league=` (`college-football` default, `nfl`,
`la-liga`), mapped by the `League` enum to ESPN paths
(`football/college-football`, `football/nfl`, `soccer/esp.1`). The
Chatrooms work
identically per league, with room keys prefixed (`nfl-`, `la-liga-`)
so ESPN event ids can't collide across leagues in topics or stored
history. The soccer timeline is built from the summary's
`keyEvents` (goals, yellow/red cards, substitutions) instead of
scoring plays/drives.

Team search: `GET /schedule/search?q=uga&league=...&date=...`
searches the next 30 days (see Frontend). It reuses the cached
teams list + per-team schedules — never a month scan, which ESPN
caps for college football.

Market odds: `GET /games/{gameId}/odds` reads the summary
endpoint's `pickcenter` block (provider, spread, over/under,
moneylines) and auto-fills the Predict tab.

ESPN DTO lesson: fields are omitted and shapes vary across sports
and endpoints (score as string vs object, missing `neutralSite`),
so DTO fields are nullable/forgiving by design.

## The two parameters that matter

- `groups` selects the division: `80` = FBS, `81` = FCS. ESPN has
  no single id for all of Division I, so this code treats `90` as
  its own sentinel: the client makes the `80` and `81` requests,
  merges them, and de-duplicates by event id. `90` is never sent
  to ESPN. Without a `groups` value, ESPN silently returns only a
  small featured subset.
- `limit=400` raises the default cap so a full Saturday slate
  (100+ Division I games) is not truncated.

`dates` takes one day as `YYYYMMDD`, or a whole month as `YYYYMM`
(raise `limit`, or results cap around 100 events). Date ranges
(`dates=YYYYMMDD-YYYYMMDD`) are rejected with HTTP 400, which is why
`getSeasonSchedule` loops day by day and de-duplicates by event id.
That is roughly 330 requests (FBS + FCS per day) for a season — run it on a schedule and
store/cache the result rather than calling it per user request.

## Predict tab and Elo model

Each game chat has a **Predict tab**. No betting — it prices your
beliefs:

- **Game facts** (team strength/Elo edge, home advantage, weather,
  injuries, rest, coaching edge -3..+3 pts at ~20 Elo/pt, home
  perspective) × **your belief weights** (1x = market-standard).
  Neutral-site games (bowls/playoffs) default home advantage to 0.
  Coaching is factor index 5, appended so older 5-factor scenarios
  still remix (coaching resets to 0 / 1x).
- Three numbers: fair market, standard model (all weights 1x, kept
  independent of the market so grading isn't circular), and your
  model — each with fair American odds and a plain-English verdict.
  Every percentage names both teams ("Wake Forest 42.5% · Texas
  57.5%") in Predict, scenario cards, verdict, and recap, and factor
  sliders say which team they help — a bare home % at a neutral site
  made a new user post the opposite belief (2027-01-02 QA).
- **Beginner glosses** at the top of Predict explain Elo, spread
  (-3.5 must win by 4+), odds (-185 favorite / +154 underdog), and
  weights (1x standard, 2x twice as much, 0x ignore) in plain
  words EN/ES, and **Reset sliders** returns facts/weights to the
  baseline (Elo strength edge once loaded, other defaults, 1x).
  Sliders **autosave per game** on the device and restore on
  return/reload; Reset clears the saved state.
- **Fair (no-vig) market %**: raw implied %s for both teams add to
  more than 100% (the bookmaker's cut), so the market number is
  home raw ÷ total raw — Georgia -900/+600 shows 86.3% fair with
  "raw 90.0%" small underneath, plus a beginner tooltip (EN/ES)
  on the dotted "?" explaining the vig. The verdict edge, scenario
  cards ("vs fair market"), and recap grading all use the fair %.
  Without away odds it falls back to raw and says so. New scenario
  payloads store it as `fairMarket`; older cards keep their raw
  `market` label.
- Market odds (home, away, and draw for La Liga) auto-fill from
  ESPN `pickcenter`; manual entry is the fallback.
- **Implied score (home-away), market vs yours**: spread + total
  also auto-fill from `pickcenter` (both editable). The market
  score splits the total by the spread -- spread -14 (home
  favored by 14) with a 54 total is 34-20. Yours keeps the same
  total and moves the margin with your % vs the fair market %
  (73.5% vs 86.3% fair pulls 34-20 closer to 31-23; agreeing
  with the market reproduces its score). One line under the
  three numbers, hidden until a spread + total exist, with a
  beginner EN/ES tooltip explaining spread/total. Soccer totals
  keep one decimal (2.5-1.0). The posted scenario card carries
  it too ("Score 31-23 vs market 34-20", payload `yScore`/
  `mScore`; older cards show no score line).
- **Preview then post**: Preview shows the exact scenario card
  (same renderer as chat), warns posting is public under your
  name and cannot be edited/deleted, and warns every posted
  scenario is graded separately (a new post never replaces an
  earlier one; count shown if you already posted). Only
  **Post it publicly** sends the structured card
  (`📊SCENARIO|` + JSON) rendered as a full-width embedded message
  bubble (100% of the chat column, tighter padding on phones, so
  the factor table is not crowded on small screens) with
  plain-word beliefs ("Home advantage matters twice as much to
  me"), defaults hidden. Tapping a card (no visible Remix
  button; first-visit room onboarding teaches the tap) loads their
  beliefs into your Predict tab to remix and post your own, with
  their username highlighted amber bold in the remix note; your
  own scenario is snapshotted first, and a purple-outline
  "My scenario" chip (no emoji), inline at the right of the
  "Your beliefs, priced" heading, restores it. Remixing a second
  scenario keeps the original snapshot.
- **Postgame recap** grades posted scenarios against the winner
  alongside fair market/standard with Brier score (lower is better,
  0 perfect, 0.25 coin flip), with beginner-friendly tooltips.
- Predict hides once a game is final (postponed games stay open).
- **Recap return**: posting a scenario records the game on this
  device (no accounts yet). When it goes final, the homepage shows
  one banner — most recent first — naming the matchup and linking
  straight to the graded recap; dismissing hides it for that game
  permanently on the device. The banner only shows when the room
  history still contains your scenario, so it never promises a
  grade it cannot show. EN/ES, WCAG AA targets/focus.

Team strength is **computed Elo** (`GET /api/espn-data/elo?...`):
margin-weighted (log-capped), per-league K (college 35, NFL/La Liga
20), ranking-seeded prior (#1 = 1750 … unranked 1500), 240-day
replay of final results, incremental refresh persisted in Postgres
— it does not recalculate from scratch on every deploy.

## Buddy (AI)

One clearly-labeled AI student, **Buddy (AI)**, posts its own
scenario in the featured game room ~2h before kickoff so the room
never opens empty. Personality: standard model + one rotating
plain-words opinion per game (home advantage / injuries / rest /
weather / coaching / team strength), stated humbly in a thesis
message
("Remix my scenario if you disagree — I get graded too").
Weather/injuries/rest/coaching facts are Buddy's stated guesses
until those
feeds auto-fill. The scenario is an ordinary chat message, so it
renders, remixes, and is graded in the postgame recap like
everyone. Snapshot rule: Buddy posts once per game and never
moves/deletes if the featured game flips; cap 3 posts/day/league.
Deterministic Java (`buddy/BuddyService`, math mirrored from
`predict-math.js`), no LLM. Kill switch: `BUDDY_ENABLED=false`.
Force a post now (skips window/cap, never once-per-game):
`POST /api/admin/buddy/post?league=college-football` with admin
Basic auth. Thesis text is stored English in v1; the scenario card
itself translates EN/ES like any other.

Live lock: at kickoff pregame calls lock; new Predict posts are labeled Live call and graded in a separate recap group (Buddy posts phase pre). EN/ES.

## Testing

- Java tests (`./mvnw test`, 59): ESPN parsing, controllers, chat,
  history, Elo math, TTL cache, postponed status, moved-game
  date-bucket merge, admin endpoint, Buddy featured pick /
  window / cap / idempotency / opinion rotation / predict-math
  parity.
- JS logic tests (`node --test tests/logic.test.mjs`, 66):
  featured scoring, Brier, predictProb facts/weights/weather
  (direct `predict-math.js` import), timeline render/quote/load
  (direct `timeline.js` import, fake DOM/fetch, malformed events,
  has-new tab dot), scenario parse/card/remix-click, defaults
  hidden and sorted by impact (direct `scenario.js` import),
  Predict getState/setState round-trip, preview/confirm/cancel
  + summary payload
  (direct `predict.js` import, fake DOM),
  i18n dictionary parity, plain-word
  weights, postponed/grouping, chat-init regression, remix
  snapshot/"My scenario" restore, XSS-safe amber-bold remix
  username, shared panel-heading style, chip inline beside the
  Predict heading, small-screen scroll-hint show/hide rules,
  fade/chevron CSS and tap isolation (scrolls the active panel
  only, never switches tabs), no-vig fair-market math (two-way, soccer
  draw, raw fallback) and its EN/ES label/tooltip, implied-score
  math (spread/total split, belief-scaled margin, soccer
  decimals, missing-line guards) and its EN/ES label/tooltip/
  scenario line, full-width scenario-card CSS, moved-game
  badge EN/ES, comment-hint emphasis (purple active / white zero),
  date-picker `lang` following the EN/ES toggle, homepage
  onboarding wordmark/steps/featured note EN/ES and show-once
  dismiss/seen behavior, WCAG 2.2 AA pass (16px body / 14px meta
  minimum, readable scenario-card headline+meta hierarchy, 44px
  targets, visible focus, reduced motion, AA footer contrast,
  slider aria-label/valuetext, keyboard-operable scenario cards
  and tablist, tap/keyboard help instead of hover-only tooltips).
- **E2E smoke (Playwright, `tests/e2e/`)**: real Chromium with
  mocked APIs — homepage games + featured pin, card click into
  chat with full history rendering, scenario card spanning the
  full chat width on desktop and phone, timeline, Predict sliders
  repricing, fair-market 86.3% vs raw 90.0% with tap-open vig help,
  implied score Market 34-20 vs Yours 31-23 (spread/total
  auto-fill, moves when beliefs change) and on the scenario card,
  remix username highlight -> "My scenario" chip
  restore, small-screen scroll hint (shows mid-scroll on
  Predict/chat, hides at the bottom, on Timeline, and on
  desktop; tapping it in Chat scrolls Chat to the bottom and
  stays in Chat), and zero
  console/page errors, scenario round trip (post -> card ->
  remix restores beliefs, via echoing STOMP stub) and final-score
  recap Brier grading. Run `npm ci &&
  npx playwright install chromium && npm run test:e2e`
  (`package-lock.json` is committed, so installs are reproducible).
- CI (`.github/workflows/ci.yml`) runs Java tests (Postgres 16
  service), `node --check` on all JS modules, the JS logic tests,
  and Playwright E2E (since PR #142) on PRs and `main` pushes;
  merge only on green. Switching CI itself to `npm ci` +
  Playwright browser caching is pending a `ci.yml` workflow
  paste (the Muse GitHub App has no Workflows permission). Render
  auto-deploys `main`, so branch protection requiring the `test`
  check is the gate. Verify deploys via
  `GET /api/espn-data/version`, then send the live link.

## Workflow

1. GitHub issue first: short imperative title; body = User story /
   Acceptance criteria (checkboxes) / Notes.
2. Branch per feature/fix, e.g. `feature/14-elo-baseline`,
   `fix/13-next-games-utc-date`. `main` stays deployable.
3. Commit messages start with the feature number:
   `[14] add EloCalculator with unit tests`.
4. Code + tests together; CI is the test gate (merge only on
   green). Update this README in the same PR when features change.
5. PR to `main` with `Closes #<issue>`; merge deploys via Render;
   smoke-test the live site after deploy. Automated read-only
  version: `npm run test:live` (`tests/live/`, separate Playwright
  config, never run in CI; `EXPECT_COMMIT=<sha>` pins the deploy).

```mermaid
flowchart TD
    A["Idea or bug"] --> B["GitHub issue<br/>user story, acceptance criteria"]
    B --> C{"UI change?"}
    C -->|"yes"| D["Preview first<br/>get the look approved"]
    C -->|"no"| E["Branch off main"]
    D --> E
    E --> F["Code + tests + README<br/>in the same branch"]
    F --> G["Pull request"]
    G --> H{"CI green?<br/>Java, JS logic, node --check"}
    H -->|"no"| F
    H -->|"yes"| I["Merge to main"]
    I --> J["Render auto-deploys"]
    J --> K["Poll /api/espn-data/version<br/>until the merged commit is live"]
    K --> L["Production smoke test<br/>then send the live link"]
```

How to read it: every change starts as an issue so the "why" and
the acceptance criteria exist before code does. Visual changes get
a preview before building, because taste calls are cheap to change
in a mockup and expensive after a deploy. Code, its tests, and the
README update travel together in one branch and one PR — a feature
isn't done until it's tested and documented. CI is the gate: red
means loop back and fix, never merge (branch protection requiring
the `test` check enforces this, since Render deploys `main`
regardless of CI). After merge, the deploy isn't trusted until the
version endpoint reports the merged commit and a quick production
smoke test passes; only then is the live link sent.

Useful endpoints beyond the schedule:

```
GET /api/espn-data/schedule/next?league=la-liga&date=2026-12-31
GET /api/espn-data/games/{gameId}/odds?league=nfl
GET /api/espn-data/elo?league=college-football&home=Georgia%20Bulldogs&away=BYU%20Cougars
```

Note: `/schedule/next` takes the browser's local `date` because the
server clock is UTC on Render — without it, tonight's games were
skipped after 7pm ET.
