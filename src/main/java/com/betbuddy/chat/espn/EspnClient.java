package com.betbuddy.chat.espn;

import com.betbuddy.chat.gamechat.GameEvent;
import com.betbuddy.chat.gamechat.GameOdds;
import com.betbuddy.chat.gamechat.GameSchedule;
import com.betbuddy.chat.gamechat.GameScore;
import com.betbuddy.chat.league.League;
import com.betbuddy.chat.league.TeamInfo;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Supplier;

/**
 * Client for ESPN's unofficial ("hidden") college football scoreboard API,
 * as documented in https://gist.github.com/akeaswaran/b48b02f1c94f873c6655e7129910fc3b
 *
 * Endpoint:
 *   GET https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard
 *       ?dates=YYYYMMDD&groups=80&limit=400
 *
 * No API key is required. This is not an official ESPN API, so it can
 * change, throttle, or disappear without notice — cache results and
 * don't hammer it.
 */
@Component
public class EspnClient {

    /**
     * Our own sentinel for all of NCAA Division I (FBS + FCS).
     * ESPN has no single group id for that: 80 is FBS and 81 is FCS,
     * so Division I is fetched as two requests and merged below.
     * (An earlier version of this code sent groups=90 to ESPN,
     * which is not a documented Division I id.)
     */
    public static final int GROUP_DIVISION_I = 90;
    /** ESPN group id for FBS only. */
    public static final int GROUP_FBS = 80;
    /** ESPN group id for FCS only. */
    public static final int GROUP_FCS = 81;

    static final Duration SCHEDULE_TTL = Duration.ofSeconds(60);
    static final Duration SUMMARY_TTL = Duration.ofSeconds(15);

    private final RestClient restClient;
    private final TtlCache<Object> cache = new TtlCache<>();

    @SuppressWarnings("unchecked")
    private <T> T cached(String url, Duration ttl, Supplier<T> loader) {
        return (T) cache.get(url, ttl, loader::get);
    }

    public EspnClient(RestClient.Builder builder) {
        this.restClient = builder
                .baseUrl("https://site.api.espn.com/apis/site/v2/sports")
                .defaultHeader(HttpHeaders.USER_AGENT,
                        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                                + "AppleWebKit/537.36 (KHTML, like Gecko) "
                                + "Chrome/131.0.0.0 Safari/537.36")
                .defaultHeader(HttpHeaders.ACCEPT, "application/json")
                .defaultHeader(HttpHeaders.ACCEPT_LANGUAGE, "en-US,en;q=0.9")
                .build();
    }

    /**
     * All Division I games scheduled on one date.
     *
     * Both {@code groups} and {@code limit} matter: without them ESPN
     * silently returns only a small "featured" subset of the slate.
     */
    public List<GameSchedule> getGamesOn(LocalDate date) {
        return getGamesOn(date, GROUP_DIVISION_I);
    }

    public List<GameSchedule> getGamesOn(LocalDate date, int groups) {
        return getGamesOn(League.COLLEGE_FOOTBALL, date, groups);
    }

    public List<GameSchedule> getGamesOn(League league, LocalDate date, int groups) {
        return getGamesOn(league, date, groups, ZoneId.of("America/New_York"));
    }

    /**
     * Games whose kickoff falls on {@code date} in {@code zone}.
     * ESPN files a postponed game under its ORIGINAL date even
     * after kickoff moves (Texas-Wake Forest stayed in the Jan 1
     * bucket with a Jan 2 kickoff and a plain scheduled status),
     * so fetch the neighbouring buckets too, dedupe by id, keep
     * only games kicking off on the requested local date, and
     * flag games ESPN filed under an earlier date as moved.
     * Neighbour fetches hit the TTL cache, so repeat views of
     * adjacent days reuse them.
     */
    public List<GameSchedule> getGamesOn(League league, LocalDate date,
                                         int groups, ZoneId zone) {
        if (league == League.COLLEGE_FOOTBALL && groups == GROUP_DIVISION_I) {
            Map<String, GameSchedule> gamesById = new LinkedHashMap<>();
            getGamesOn(league, date, GROUP_FBS, zone)
                    .forEach(g -> gamesById.putIfAbsent(g.id(), g));
            getGamesOn(league, date, GROUP_FCS, zone)
                    .forEach(g -> gamesById.putIfAbsent(g.id(), g));
            return gamesById.values().stream()
                    .sorted(Comparator.comparing(GameSchedule::kickoff,
                            Comparator.nullsLast(Comparator.naturalOrder())))
                    .toList();
        }
        Map<LocalDate, List<GameSchedule>> buckets = new LinkedHashMap<>();
        for (int offset = -1; offset <= 1; offset++) {
            LocalDate bucket = date.plusDays(offset);
            buckets.put(bucket, fetchBucket(league, bucket, groups));
        }
        return mergeBuckets(buckets, date, zone);
    }

    /**
     * Dedupe neighbouring ESPN date buckets and keep the games
     * kicking off on {@code date} in {@code zone}. A game ESPN
     * filed under an earlier bucket whose kickoff is on/after
     * {@code date} at a normal hour was moved (postponed); the
     * 6am guard avoids flagging late-night games that merely
     * cross midnight in the viewer's zone. Games with no kickoff
     * (postponed, date TBD) stay on their bucket date.
     */
    static List<GameSchedule> mergeBuckets(
            Map<LocalDate, List<GameSchedule>> buckets,
            LocalDate date, ZoneId zone) {
        Map<String, GameSchedule> gamesById = new LinkedHashMap<>();
        buckets.forEach((bucket, games) -> games.forEach(game -> {
            boolean onDate = game.kickoff() == null
                    ? bucket.equals(date)
                    : LocalDate.ofInstant(game.kickoff(), zone).equals(date);
            if (!onDate) {
                return;
            }
            boolean moved = game.kickoff() != null
                    && bucket.isBefore(LocalDate.ofInstant(game.kickoff(), zone))
                    && game.kickoff().atZone(zone).getHour() >= 6
                    && !isFinalOrLive(game.status());
            GameSchedule kept = moved && !game.moved()
                    ? withMoved(game) : game;
            // Prefer the moved-flagged copy if buckets disagree.
            gamesById.merge(game.id(), kept,
                    (a, b) -> a.moved() ? a : b);
        }));
        return gamesById.values().stream()
                .sorted(Comparator.comparing(GameSchedule::kickoff,
                        Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
    }

    private static boolean isFinalOrLive(String status) {
        if (status == null) return false;
        String s = status.toLowerCase(Locale.ROOT);
        return s.contains("final") || s.contains("quarter")
                || s.contains("half") || s.contains("overtime");
    }

    private static GameSchedule withMoved(GameSchedule g) {
        return new GameSchedule(g.id(), g.name(), g.shortName(),
                g.kickoff(), g.status(), g.homeTeam(), g.awayTeam(),
                g.homeScore(), g.awayScore(), g.venue(), g.city(),
                g.state(), g.neutralSite(), g.homeLogo(), g.awayLogo(),
                g.homeColor(), g.awayColor(), g.homeRank(), g.awayRank(),
                g.homeAbbr(), g.awayAbbr(), true);
    }

    /** One raw ESPN date bucket, unfiltered. */
    private List<GameSchedule> fetchBucket(League league, LocalDate date,
                                           int groups) {
        String url = league.path() + "/scoreboard?dates="
                + date.format(DateTimeFormatter.BASIC_ISO_DATE)
                + "&limit=400&groups=" + groups;
        EspnScoreboardResponse response = cached(url, SCHEDULE_TTL, () -> restClient.get()
                .uri(uri -> {
                    uri.path(league.path() + "/scoreboard")
                            .queryParam("dates", date.format(DateTimeFormatter.BASIC_ISO_DATE))
                            .queryParam("limit", 400);
                    if (league == League.COLLEGE_FOOTBALL) {
                        uri.queryParam("groups", groups);
                    }
                    return uri.build();
                })
                .retrieve()
                .body(EspnScoreboardResponse.class));

        if (response == null || response.events() == null) {
            return List.of();
        }
        return response.events().stream()
                .map(this::toGameSchedule)
                .toList();
    }


    /**
     * All games in a calendar month via ESPN's dates=YYYYMM form.
     * Used by Elo replay: ~5 calls cover 120 days instead of 120.
     */
    public List<GameSchedule> getGamesInMonth(League league, java.time.YearMonth month) {
        if (league == League.COLLEGE_FOOTBALL) {
            Map<String, GameSchedule> gamesById = new LinkedHashMap<>();
            fetchMonth(league, month, GROUP_FBS).forEach(g -> gamesById.putIfAbsent(g.id(), g));
            fetchMonth(league, month, GROUP_FCS).forEach(g -> gamesById.putIfAbsent(g.id(), g));
            return gamesById.values().stream()
                    .sorted(Comparator.comparing(GameSchedule::kickoff,
                            Comparator.nullsLast(Comparator.naturalOrder())))
                    .toList();
        }
        return fetchMonth(league, month, GROUP_DIVISION_I);
    }

    private List<GameSchedule> fetchMonth(League league, java.time.YearMonth month, int groups) {
        String url = league.path() + "/scoreboard?dates="
                + month.format(DateTimeFormatter.ofPattern("yyyyMM"))
                + "&limit=1000&groups=" + groups;
        EspnScoreboardResponse response = cached(url, SCHEDULE_TTL, () -> restClient.get()
                .uri(uri -> {
                    uri.path(league.path() + "/scoreboard")
                            .queryParam("dates", month.format(
                                    DateTimeFormatter.ofPattern("yyyyMM")))
                            .queryParam("limit", 1000);
                    if (league == League.COLLEGE_FOOTBALL) {
                        uri.queryParam("groups", groups);
                    }
                    return uri.build();
                })
                .retrieve()
                .body(EspnScoreboardResponse.class));
        if (response == null || response.events() == null) {
            return List.of();
        }
        return response.events().stream()
                .map(this::toGameSchedule)
                .sorted(Comparator.comparing(GameSchedule::kickoff,
                        Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
    }

    /**
     * The next date on/after {@code from} that has games in this
     * league, scanning forward up to {@code maxDays}. Returns the
     * start date with an empty list if nothing is found (offseason).
     * Each empty day costs one ESPN request, so keep maxDays modest.
     */
    public NextGames getNextGames(League league, LocalDate from, int groups, int maxDays) {
        return getNextGames(league, from, groups, maxDays,
                ZoneId.of("America/New_York"));
    }

    public NextGames getNextGames(League league, LocalDate from, int groups,
                                  int maxDays, ZoneId zone) {
        for (int i = 0; i <= maxDays; i++) {
            LocalDate date = from.plusDays(i);
            List<GameSchedule> games = getGamesOn(league, date, groups, zone);
            if (!games.isEmpty()) {
                return new NextGames(date, games);
            }
        }
        return new NextGames(from, List.of());
    }


    /** Nicknames fans type that are not substrings of the team name. */
    static final Map<String, String> SEARCH_ALIASES = Map.of(
            // Full enough to not also match Georgia Southern, UAB, NC State...
            "uga", "georgia bulldogs",
            "bama", "alabama crimson",
            "unc", "north carolina tar",
            "barca", "barcelona");

    /** Lowercase, trim, and strip accents ("Barça" -> "barca"). */
    static String normalizeSearch(String text) {
        if (text == null) {
            return "";
        }
        return java.text.Normalizer.normalize(text.trim().toLowerCase(Locale.ROOT),
                        java.text.Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "");
    }

    /**
     * Does a team match a typed query? Name substring, abbreviation
     * exact/prefix, or a known nickname alias (uga, bama, ...).
     */
    static boolean teamMatches(TeamInfo team, String query) {
        String q = normalizeSearch(query);
        if (q.isEmpty() || team == null) {
            return false;
        }
        String name = normalizeSearch(team.displayName());
        String abbr = normalizeSearch(team.abbreviation());
        String alias = SEARCH_ALIASES.get(q);
        return name.contains(q)
                || (!abbr.isEmpty() && (abbr.equals(q) || abbr.startsWith(q)))
                || (alias != null && name.contains(alias));
    }

    /** Lower is a better match: exact abbreviation/name first. */
    private static int matchScore(TeamInfo team, String query) {
        String q = normalizeSearch(query);
        String name = normalizeSearch(team.displayName());
        String abbr = normalizeSearch(team.abbreviation());
        if (abbr.equals(q)) return 0;
        if (name.equals(q)) return 1;
        if (name.startsWith(q)) return 2;
        String alias = SEARCH_ALIASES.get(q);
        if (alias != null && name.contains(alias)) return 3;
        return 4;
    }

    /** Kickoff inside [now - 6h, from + days]: live games count. */
    static boolean withinSearchWindow(Instant kickoff, Instant now,
                                      LocalDate from, int days) {
        if (kickoff == null) {
            return false;
        }
        Instant start = now.minus(Duration.ofHours(6));
        Instant end = from.plusDays(days + 1L)
                .atStartOfDay(java.time.ZoneOffset.UTC).toInstant();
        return !kickoff.isBefore(start) && kickoff.isBefore(end);
    }

    /**
     * Multi-date team search: games in the next {@code days} days in
     * this league involving a team matching the query (name,
     * abbreviation, or nickname), oldest kickoff first. Reuses the
     * cached teams list + per-team schedules, so a search costs at
     * most a handful of ESPN calls and repeats are cache hits.
     * Matching teams are capped so a broad query ("state") stays cheap.
     */
    public List<GameSchedule> searchUpcomingGames(League league, String query,
                                                  LocalDate from, int days) {
        if (normalizeSearch(query).isEmpty()) {
            return List.of();
        }
        List<TeamInfo> teams = getTeams(league).stream()
                .filter(team -> teamMatches(team, query))
                .sorted(Comparator.comparingInt(
                                (TeamInfo team) -> matchScore(team, query))
                        .thenComparing(TeamInfo::displayName))
                .limit(8)
                .toList();
        Instant now = Instant.now();
        Map<String, GameSchedule> gamesById = new LinkedHashMap<>();
        for (TeamInfo team : teams) {
            for (GameSchedule game : getTeamSchedule(league, team.id())) {
                if (withinSearchWindow(game.kickoff(), now, from, days)) {
                    gamesById.putIfAbsent(game.id(), game);
                }
            }
        }
        return gamesById.values().stream()
                .sorted(Comparator.comparing(GameSchedule::kickoff))
                .limit(50)
                .toList();
    }

    /** All teams in a league, for team-name search/autocomplete. */
    public List<TeamInfo> getTeams(League league) {
        EspnTeamsResponse response = cached(league.path() + "/teams?limit=1000",
                SCHEDULE_TTL, () -> restClient.get()
                .uri(uri -> uri.path(league.path() + "/teams")
                        .queryParam("limit", 1000)
                        .build())
                .retrieve()
                .body(EspnTeamsResponse.class));
        if (response == null || response.sports() == null || response.sports().isEmpty()
                || response.sports().get(0).leagues() == null
                || response.sports().get(0).leagues().isEmpty()
                || response.sports().get(0).leagues().get(0).teams() == null) {
            return List.of();
        }
        return response.sports().get(0).leagues().get(0).teams().stream()
                .map(EspnTeamsResponse.TeamEntry::team)
                .filter(t -> t != null && t.id() != null && t.displayName() != null)
                .map(t -> new TeamInfo(t.id(), t.displayName(), t.abbreviation()))
                .sorted(Comparator.comparing(TeamInfo::displayName))
                .toList();
    }

    /**
     * A team's current/upcoming games: its season schedule filtered
     * to kickoffs from 6 hours ago onward (keeps live games), oldest
     * first.
     */
    public List<GameSchedule> getTeamSchedule(League league, String teamId) {
        int season = currentSeasonYear(league);
        EspnScoreboardResponse response = cached(
                league.path() + "/teams/" + teamId + "/schedule?season=" + season,
                SCHEDULE_TTL, () -> restClient.get()
                .uri(uri -> uri.path(league.path() + "/teams/" + teamId + "/schedule")
                        .queryParam("season", season)
                        .build())
                .retrieve()
                .body(EspnScoreboardResponse.class));
        if (response == null || response.events() == null) {
            return List.of();
        }
        Instant cutoff = Instant.now().minus(java.time.Duration.ofHours(6));
        List<GameSchedule> upcoming = response.events().stream()
                .map(this::toGameSchedule)
                .filter(g -> g.kickoff() != null && !g.kickoff().isBefore(cutoff))
                .sorted(Comparator.comparing(GameSchedule::kickoff))
                .toList();
        if (!upcoming.isEmpty()) {
            return upcoming;
        }
        // ESPN's soccer team-schedule endpoint can return only past
        // matches. Fall back to scanning the scoreboard forward and
        // picking out this team's games.
        return scanScoreboardForTeam(league, teamId, 45);
    }

    private List<GameSchedule> scanScoreboardForTeam(League league, String teamId, int days) {
        // ESPN scoreboard accepts a whole month as dates=YYYYMM
        // (with a raised limit), so ~45 days of fixtures is two
        // requests instead of one per day.
        Map<String, GameSchedule> gamesById = new LinkedHashMap<>();
        LocalDate today = LocalDate.now();
        Instant cutoff = Instant.now().minus(java.time.Duration.ofHours(6));
        for (int m = 0; m < 2; m++) {
            LocalDate month = today.plusMonths(m);
            String yearMonth = month.format(DateTimeFormatter.ofPattern("yyyyMM"));
            EspnScoreboardResponse response = cached(
                    league.path() + "/scoreboard?dates=" + yearMonth
                            + "&limit=1000&groups=" + GROUP_FBS,
                    SCHEDULE_TTL, () -> restClient.get()
                    .uri(uri -> {
                        uri.path(league.path() + "/scoreboard")
                                .queryParam("dates", yearMonth)
                                .queryParam("limit", 1000);
                        if (league == League.COLLEGE_FOOTBALL) {
                            uri.queryParam("groups", GROUP_FBS);
                        }
                        return uri.build();
                    })
                    .retrieve()
                    .body(EspnScoreboardResponse.class));
            if (response == null || response.events() == null) {
                continue;
            }
            for (EspnScoreboardResponse.Event event : response.events()) {
                if (event.competitions() == null || event.competitions().isEmpty()
                        || event.competitions().get(0).competitors() == null) {
                    continue;
                }
                boolean involvesTeam = event.competitions().get(0).competitors().stream()
                        .anyMatch(c -> c.team() != null && teamId.equals(c.team().id()));
                if (involvesTeam) {
                    GameSchedule game = toGameSchedule(event);
                    if (game.kickoff() != null && !game.kickoff().isBefore(cutoff)) {
                        gamesById.putIfAbsent(game.id(), game);
                    }
                }
            }
        }
        return gamesById.values().stream()
                .sorted(Comparator.comparing(GameSchedule::kickoff))
                .toList();
    }

    /**
     * ESPN identifies a season by its starting year: the 2026-27
     * La Liga / NFL / college season is season=2026. Without the
     * parameter, the team-schedule endpoint can default to a stale
     * season whose games are all in the past.
     */
    private int currentSeasonYear(League league) {
        LocalDate today = LocalDate.now();
        int seasonStartMonth = league.isSoccer() ? 8 : 8;
        return today.getMonthValue() >= seasonStartMonth
                ? today.getYear()
                : today.getYear() - 1;
    }

    /**
     * The full season schedule (late August through the January bowls/playoff).
     *
     * ESPN rejects date ranges ({@code dates=YYYYMMDD-YYYYMMDD}) with HTTP 400,
     * so the season has to be read one day at a time and de-duplicated by
     * event id. That is ~330 requests (FBS + FCS per day): run this on a schedule and cache/store
     * the result, rather than calling it on every user request.
     */
    public List<GameSchedule> getSeasonSchedule(int seasonYear) {
        LocalDate start = LocalDate.of(seasonYear, 8, 20);
        // Through Jan 31: the CFP title game can fall in late January
        // (Jan 25 for the 2026 season), so a Jan 20 cutoff would drop it.
        LocalDate end = LocalDate.of(seasonYear + 1, 1, 31);

        Map<String, GameSchedule> gamesById = new LinkedHashMap<>();
        for (LocalDate date = start; !date.isAfter(end); date = date.plusDays(1)) {
            getGamesOn(date).forEach(game -> gamesById.putIfAbsent(game.id(), game));
        }

        return gamesById.values().stream()
                .sorted(Comparator.comparing(GameSchedule::kickoff,
                        Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
    }

    /**
     * Current or final score for one game, by ESPN event id.
     * Uses the summary endpoint: GET /summary?event={gameId}
     */
    public GameScore getGameScore(String gameId) {
        return getGameScore(League.COLLEGE_FOOTBALL, gameId);
    }

    public GameScore getGameScore(League league, String gameId) {
        EspnSummaryResponse response = fetchSummary(league, gameId);

        EspnSummaryResponse.Competition competition = null;
        if (response != null && response.header() != null
                && response.header().competitions() != null
                && !response.header().competitions().isEmpty()) {
            competition = response.header().competitions().get(0);
        }
        if (competition == null) {
            return new GameScore(gameId, null, null, null, null, null, null, false);
        }

        EspnSummaryResponse.Competitor home = summaryCompetitor(competition, "home");
        EspnSummaryResponse.Competitor away = summaryCompetitor(competition, "away");
        EspnSummaryResponse.Type type = competition.status() == null
                ? null
                : competition.status().type();

        String status = type == null ? null
                : statusLabel(type.name(), type.detail(), type.description());
        boolean postponedOrCancelled = isPostponedOrCancelled(status);
        return new GameScore(
                gameId,
                summaryTeamName(home),
                summaryTeamName(away),
                home == null ? null : scoreText(home.score()),
                away == null ? null : scoreText(away.score()),
                status,
                // A postponed game has not been played: keep it "pre"
                // so chat/Predict stay open and no recap is graded.
                postponedOrCancelled ? "pre"
                        : type == null ? null : type.state(),
                !postponedOrCancelled && type != null
                        && Boolean.TRUE.equals(type.completed())
        );
    }

    /** Market odds from the summary's pickcenter; nulls if no line. */
    public GameOdds getGameOdds(League league, String gameId) {
        EspnSummaryResponse response = fetchSummary(league, gameId);
        if (response == null || response.pickcenter() == null
                || response.pickcenter().isEmpty()) {
            return new GameOdds(gameId, null, null, null, null, null, null, null);
        }
        EspnSummaryResponse.Pickcenter line = response.pickcenter().get(0);
        return new GameOdds(
                gameId,
                line.provider() == null ? null : line.provider().name(),
                line.details(),
                line.spread(),
                line.overUnder(),
                line.homeTeamOdds() == null ? null : line.homeTeamOdds().moneyLine(),
                line.awayTeamOdds() == null ? null : line.awayTeamOdds().moneyLine(),
                line.drawOdds() == null ? null : line.drawOdds().moneyLine());
    }

    /**
     * Event timeline for one game: scoring plays (with how they were
     * scored), penalties, and turnovers, oldest first. Built from
     * the summary endpoint's scoringPlays and drives.*.plays[].
     * Injuries are not in this feed in a reliable form, so they are
     * not included.
     */
    public List<GameEvent> getGameTimeline(String gameId) {
        return getGameTimeline(League.COLLEGE_FOOTBALL, gameId);
    }

    public List<GameEvent> getGameTimeline(League league, String gameId) {
        EspnSummaryResponse response = fetchSummary(league, gameId);
        if (response == null) {
            return List.of();
        }
        if (league.isSoccer()) {
            return soccerTimeline(response);
        }

        List<GameEvent> events = new java.util.ArrayList<>();
        java.util.Set<String> seen = new java.util.HashSet<>();

        if (response.scoringPlays() != null) {
            for (EspnSummaryResponse.ScoringPlay play : response.scoringPlays()) {
                if (play.text() == null || !seen.add("score:" + play.text())) {
                    continue;
                }
                events.add(new GameEvent(
                        "score",
                        play.text(),
                        play.team() == null ? null : play.team().abbreviation(),
                        play.period() == null ? null : play.period().number(),
                        play.clock() == null ? null : play.clock().displayValue(),
                        play.awayScore(),
                        play.homeScore()));
            }
        }

        List<EspnSummaryResponse.Drive> drives = new java.util.ArrayList<>();
        if (response.drives() != null) {
            if (response.drives().previous() != null) {
                drives.addAll(response.drives().previous());
            }
            if (response.drives().current() != null) {
                drives.add(response.drives().current());
            }
        }
        for (EspnSummaryResponse.Drive drive : drives) {
            if (drive.plays() == null) {
                continue;
            }
            for (EspnSummaryResponse.Play play : drive.plays()) {
                String kind = classify(play);
                String key = kind + ":" + (play.id() != null
                        ? play.id()
                        : play.text() + "|" + play.period() + "|" + play.clock());
                if (kind == null || play.text() == null || !seen.add(key)) {
                    continue;
                }
                events.add(new GameEvent(
                        kind,
                        play.text(),
                        null,
                        play.period() == null ? null : play.period().number(),
                        play.clock() == null ? null : play.clock().displayValue(),
                        play.awayScore(),
                        play.homeScore()));
            }
        }

        // Oldest first: period ascending, clock descending within it.
        events.sort(Comparator
                .comparing(GameEvent::period,
                        Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(e -> clockSeconds(e.clock()),
                        Comparator.reverseOrder()));
        return events;
    }

    /**
     * Soccer timeline from the summary's keyEvents: goals, cards,
     * and substitutions, oldest first (ESPN sends them in order).
     */
    private List<GameEvent> soccerTimeline(EspnSummaryResponse response) {
        if (response.keyEvents() == null) {
            return List.of();
        }
        List<GameEvent> events = new java.util.ArrayList<>();
        for (EspnSummaryResponse.KeyEvent event : response.keyEvents()) {
            String kind = classifySoccer(event);
            if (kind == null) {
                continue;
            }
            String text = event.text();
            if (text == null || text.isBlank()) {
                text = event.type() == null ? kind : event.type().text();
            }
            events.add(new GameEvent(
                    kind,
                    text,
                    event.team() == null ? null : event.team().abbreviation(),
                    event.period() == null ? null : event.period().number(),
                    event.clock() == null ? null : event.clock().displayValue(),
                    null,
                    null));
        }
        return events;
    }

    private String classifySoccer(EspnSummaryResponse.KeyEvent event) {
        String type = event.type() == null || event.type().text() == null
                ? ""
                : event.type().text();
        if (Boolean.TRUE.equals(event.scoringPlay()) || type.contains("Goal")) {
            return "goal";
        }
        if (type.contains("Yellow Card")) {
            return "yellow-card";
        }
        if (type.contains("Red Card")) {
            return "red-card";
        }
        if (type.contains("Substitution")) {
            return "substitution";
        }
        return null;
    }

    private String classify(EspnSummaryResponse.Play play) {
        String type = play.type() == null || play.type().text() == null
                ? ""
                : play.type().text();
        String text = play.text() == null ? "" : play.text();
        if (type.contains("Penalty") || text.contains("PENALTY")) {
            return "penalty";
        }
        if (type.contains("Interception") || type.contains("Fumble Recovery")
                || text.contains("INTERCEPTED") || text.contains("FUMBLE")) {
            return "turnover";
        }
        return null;
    }

    private int clockSeconds(String clock) {
        if (clock == null || !clock.contains(":")) {
            return 0;
        }
        try {
            String[] parts = clock.split(":");
            return Integer.parseInt(parts[0]) * 60 + Integer.parseInt(parts[1]);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private EspnSummaryResponse fetchSummary(League league, String gameId) {
        return cached(league.path() + "/summary?event=" + gameId,
                SUMMARY_TTL, () -> restClient.get()
                .uri(uri -> uri.path(league.path() + "/summary")
                        .queryParam("event", gameId)
                        .build())
                .retrieve()
                .body(EspnSummaryResponse.class));
    }

    private EspnSummaryResponse.Competitor summaryCompetitor(
            EspnSummaryResponse.Competition competition, String homeAway) {
        if (competition.competitors() == null) {
            return null;
        }
        return competition.competitors().stream()
                .filter(c -> homeAway.equals(c.homeAway()))
                .findFirst()
                .orElse(null);
    }

    /**
     * ESPN sends score as a string on scoreboards ("24") but as an
     * object on soccer team schedules ({"value":2,"displayValue":"2"}).
     */
    private String scoreText(Object score) {
        if (score == null) {
            return null;
        }
        if (score instanceof Map<?, ?> map) {
            Object display = map.get("displayValue");
            if (display != null) {
                return display.toString();
            }
            Object value = map.get("value");
            return value == null ? null : value.toString();
        }
        return score.toString();
    }

    private String summaryTeamName(EspnSummaryResponse.Competitor competitor) {
        return competitor == null || competitor.team() == null
                ? null
                : competitor.team().displayName();
    }


    /**
     * Canonical status label. ESPN's detail for a postponed game is
     * not reliable (it may show the new date or "Postponed"), but
     * type.name is ("STATUS_POSTPONED"), so normalize from the name
     * and fall back to detail/description for everything else.
     */
    static String statusLabel(String name, String detail, String description) {
        String n = name == null ? "" : name.toUpperCase(Locale.ROOT);
        if (n.contains("POSTPONED")) return "Postponed";
        if (n.contains("CANCEL")) return "Cancelled";
        if (detail != null && !detail.isBlank()) return detail;
        if (description != null && !description.isBlank()) return description;
        return name;
    }

    static boolean isPostponedOrCancelled(String status) {
        return status != null
                && (status.equalsIgnoreCase("Postponed")
                || status.equalsIgnoreCase("Cancelled"));
    }

    private static String statusLabel(EspnScoreboardResponse.Event event,
                                      EspnScoreboardResponse.Competition competition) {
        // Status appears at event level and inside the competition;
        // either may be the only one present.
        EspnScoreboardResponse.StatusType type =
                event.status() != null && event.status().type() != null
                        ? event.status().type()
                        : competition != null && competition.status() != null
                                ? competition.status().type() : null;
        return type == null ? null
                : statusLabel(type.name(), type.detail(), type.description());
    }

    private GameSchedule toGameSchedule(EspnScoreboardResponse.Event event) {
        EspnScoreboardResponse.Competition competition =
                (event.competitions() == null || event.competitions().isEmpty())
                        ? null
                        : event.competitions().get(0);

        EspnScoreboardResponse.Competitor home = competitor(competition, "home");
        EspnScoreboardResponse.Competitor away = competitor(competition, "away");
        EspnScoreboardResponse.Venue venue = competition == null ? null : competition.venue();

        return new GameSchedule(
                event.id(),
                event.name(),
                event.shortName(),
                // ESPN moves event.date to the rescheduled kickoff, so
                // grouping/sorting by kickoff uses the actual date.
                parseKickoff(event.date()),
                statusLabel(event, competition),
                teamName(home),
                teamName(away),
                home == null ? null : scoreText(home.score()),
                away == null ? null : scoreText(away.score()),
                venue == null ? null : venue.fullName(),
                venue == null || venue.address() == null ? null : venue.address().city(),
                venue == null || venue.address() == null ? null : venue.address().state(),
                competition != null && Boolean.TRUE.equals(competition.neutralSite()),
                home == null || home.team() == null ? null : home.team().logo(),
                away == null || away.team() == null ? null : away.team().logo(),
                home == null || home.team() == null ? null : home.team().color(),
                away == null || away.team() == null ? null : away.team().color(),
                rank(home),
                rank(away),
                home == null || home.team() == null ? null : home.team().abbreviation(),
                away == null || away.team() == null ? null : away.team().abbreviation()
        );
    }

    /**
     * ESPN sometimes omits the seconds: "2026-09-05T16:30Z".
     * Instant.parse requires them, so insert ":00" when they're missing.
     */
    private Integer rank(EspnScoreboardResponse.Competitor competitor) {
        if (competitor == null || competitor.curatedRank() == null
                || competitor.curatedRank().current() == null
                || competitor.curatedRank().current() >= 99) {
            return null;
        }
        return competitor.curatedRank().current();
    }

    private Instant parseKickoff(String date) {
        if (date == null) {
            return null;
        }
        String normalized = date.replaceFirst("(T\\d{2}:\\d{2})(Z|[+-].*)$", "$1:00$2");
        return Instant.parse(normalized);
    }

    private EspnScoreboardResponse.Competitor competitor(
            EspnScoreboardResponse.Competition competition, String homeAway) {
        if (competition == null || competition.competitors() == null) {
            return null;
        }
        return competition.competitors().stream()
                .filter(c -> homeAway.equals(c.homeAway()))
                .findFirst()
                .orElse(null);
    }

    private String teamName(EspnScoreboardResponse.Competitor competitor) {
        return competitor == null || competitor.team() == null
                ? null
                : competitor.team().displayName();
    }
}
