# BetBuddy — sports schedules, live scores, and per-game chatrooms

Spring Boot app covering college football, NFL, and La Liga, using
ESPN's unofficial API as documented in
https://gist.github.com/akeaswaran/b48b02f1c94f873c6655e7129910fc3b

```
GET https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?dates=20260905&groups=80&limit=400
```

No API key is required. It is not an official ESPN API: it can change,
throttle (HTTP 403/429), or disappear without notice. Cache results.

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

`src/main/resources/static/index.html` and `js/main.js` are the
schedule page: league selector (College Football / NFL / La Liga),
view selector (By date / By team), date picker that auto-jumps to
the next date with games for the league (including today), division
selector (college football only), team filter, and team search with
autocomplete for upcoming fixtures. Spring Boot serves them at
`http://localhost:8088/`, same origin as the API,
so the relative `fetch("/api/espn-data/schedule?...")` in
`main.js` works with no CORS setup. If you move the frontend to a
separate dev server, set `API_BASE` in `main.js` to your Spring Boot
origin and add `@CrossOrigin` to the controller.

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
polling once the game is final. Live games show a red LIVE status,
the final score stays up with the winner highlighted.

Below the scoreboard, Chat and Timeline are separate tabs sharing
the space; the scoreboard and message composer stay visible on
both. A red dot on the inactive tab marks new messages or events.

The event timeline (scoring plays with how they were scored,
penalties, turnovers — newest first) is polled from
`GET /api/espn-data/games/{gameId}/timeline`, built server-side
from the summary endpoint's `scoringPlays` and `drives.*.plays[]`,
on the same 30-second beat as the score. Injuries are not included:
ESPN's summary feed does not carry them in a reliable form.

The composer has a mic button for voice dictation (Web Speech API):
tap, talk, and the transcript fills the message box; the user still
hits Send. It requires HTTPS or localhost and hides itself in
unsupported browsers.

Mobile layout: fixed app-style page (`100dvh`, internal scrolling,
composer pinned at the bottom), compact scoreboard under 600px,
16px inputs so iOS Safari doesn't auto-zoom on focus, and a
cache-busting script references (`js/chat.js?v=16`,
`js/main.js?v=16` — kept in sync; bump both together whenever
either JS file changes) so phones don't run cached copies.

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
  which the mic dictation button needs on phones.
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
division selector only applies to college football. Chatrooms work
identically per league, with room keys prefixed (`nfl-`, `la-liga-`)
so ESPN event ids can't collide across leagues in topics or stored
history. The soccer timeline is built from the summary's
`keyEvents` (goals, yellow/red cards, substitutions) instead of
scoring plays/drives.

Team search: `GET /teams` lists a league's teams;
`GET /teams/{teamId}/schedule` returns upcoming games. ESPN's
team-schedule endpoint only returns past matches for soccer, so
when it yields nothing upcoming the client falls back to scanning
the scoreboard by month (`dates=YYYYMM&limit=1000`, current + next
month) and filtering by team id — that is how next-year La Liga
fixtures (e.g. Barcelona in January) are found.

Market odds: `GET /games/{gameId}/odds` reads the summary
endpoint's `pickcenter` block (provider, spread, over/under,
moneylines). The prediction panel that used it is on hold; the
endpoint stays for when it returns.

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

## Predict drawer and Elo baseline

Each game chat has a **📊 Predict** slide-over drawer. No betting in
the app — it prices your beliefs:

- **Game facts** (team strength, home advantage, weather, injuries,
  rest) × **your belief weights** (1x = market-standard; set weather
  to 2x if you think books underweight it).
- Three numbers: market-implied probability, standard model, your
  model, each with fair American odds and a plain-English verdict.
- Market odds auto-fill from ESPN summary `pickcenter`
  (`GET /api/espn-data/games/{gameId}/odds?league=...`); manual entry
  is the fallback when no line exists (finished games, some soccer).
- **Post my scenario to chat** sends a structured card
  (`📊SCENARIO|` + JSON) rendered as a factor table; belief rows
  differing from 1x are highlighted. Machine-readable on purpose —
  the future "how did your model do?" postgame recap reads these.
- The Predict button hides once a game is final.

Team strength starts from **computed Elo ratings**
(`GET /api/espn-data/elo?league=...&home=...&away=...`):

- ClubElo's API was unreachable when checked (2026-12-31) and
  eloratings.net covers national teams only, so ratings are computed
  in-house: replay the last 120 days of final results oldest-first,
  every team starting at 1500, K=20, home advantage +65 Elo points,
  draws count as half a win. Zero-sum updates; 400-point edge ≈ 91%.
- Response includes `homeGames`/`awayGames` counted; 0 means the
  rating defaulted to 1500. The drawer shows ratings with games
  counted, or "Elo unavailable — using even".
- Ratings cache in memory per league, built in the background on
  startup and refreshed every 6 hours, so users never wait on the
  120-day scan. Replay uses daily queries: ESPN's month form
  (dates=YYYYMM) returns a capped subset for college football
  (verified 2026-12-31). The drawer shows "Elo calculating…" only
  if opened before warm-up finishes, then auto-updates. Persisting
  ratings in Postgres across restarts is tracked in issue #17.
- Known limits: no margin-of-victory weighting, no preseason prior,
  same parameters for every league for now.

## Testing

Unit and integration tests are kept separate:

- `./mvnw test` — unit tests only (Surefire, `*Test.java`): ESPN
  payload parsing quirks, controller slices, chat save/broadcast,
  history ordering, cleanup cutoff, league mapping, Elo math.
- `./mvnw verify` — unit + integration tests (Failsafe, `*IT.java`).
  `GameChatWebSocketIT` boots the real app with a real Postgres via
  Testcontainers and round-trips a STOMP chat message; it catches
  wiring bugs unit tests cannot (e.g. missing
  `registry.enableSimpleBroker("/topic")`). **Docker must be running.**
- Testcontainers dependencies need explicit versions in `pom.xml`
  (not managed by the Boot parent in this project).
- Every bug gets a regression test; every new behavior gets a unit
  test. CI (GitHub Actions) is planned but not yet set up.

## Workflow

1. GitHub issue first: short imperative title; body = User story /
   Acceptance criteria (checkboxes) / Notes.
2. Branch per feature/fix, e.g. `feature/14-elo-baseline`,
   `fix/13-next-games-utc-date`. `main` stays deployable.
3. Commit messages start with the feature number:
   `[14] add EloCalculator with unit tests`.
4. Code + tests together; `./mvnw test` constantly,
   `./mvnw verify` before PR; manual smoke on phone for UI changes.
5. PR to `main` with `Closes #<issue>`; merge deploys via Render;
   smoke-test the live site after deploy.

Useful endpoints beyond the schedule:

```
GET /api/espn-data/schedule/next?league=la-liga&date=2026-12-31
GET /api/espn-data/games/{gameId}/odds?league=nfl
GET /api/espn-data/elo?league=college-football&home=Georgia%20Bulldogs&away=BYU%20Cougars
```

Note: `/schedule/next` takes the browser's local `date` because the
server clock is UTC on Render — without it, tonight's games were
skipped after 7pm ET.
