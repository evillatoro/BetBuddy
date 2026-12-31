package com.betbuddy.chat.collegefootball;

import com.betbuddy.chat.collegefootball.EspnScoreboardResponse;
import com.betbuddy.chat.gamechat.GameEvent;
import com.betbuddy.chat.gamechat.GameSchedule;
import com.betbuddy.chat.gamechat.GameScore;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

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
public class EspnCollegeFootballClient {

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

    private final RestClient restClient;

    public EspnCollegeFootballClient(RestClient.Builder builder) {
        this.restClient = builder
                .baseUrl("https://site.api.espn.com/apis/site/v2/sports/football/college-football")
                .defaultHeader(HttpHeaders.USER_AGENT, "college-football-schedule/1.0")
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
        if (groups == GROUP_DIVISION_I) {
            Map<String, GameSchedule> gamesById = new LinkedHashMap<>();
            getGamesOn(date, GROUP_FBS).forEach(g -> gamesById.putIfAbsent(g.id(), g));
            getGamesOn(date, GROUP_FCS).forEach(g -> gamesById.putIfAbsent(g.id(), g));
            return gamesById.values().stream()
                    .sorted(Comparator.comparing(GameSchedule::kickoff,
                            Comparator.nullsLast(Comparator.naturalOrder())))
                    .toList();
        }
        EspnScoreboardResponse response = restClient.get()
                .uri(uri -> uri.path("/scoreboard")
                        .queryParam("dates", date.format(DateTimeFormatter.BASIC_ISO_DATE))
                        .queryParam("groups", groups)
                        .queryParam("limit", 400)
                        .build())
                .retrieve()
                .body(EspnScoreboardResponse.class);

        if (response == null || response.events() == null) {
            return List.of();
        }
        return response.events().stream()
                .map(this::toGameSchedule)
                .toList();
    }

    /**
     * Current or final score for one game, by ESPN event id.
     * Uses the summary endpoint: GET /summary?event={gameId}
     */
    public GameScore getGameScore(String gameId) {
        com.example.collegefootball.EspnSummaryResponse response = fetchSummary(gameId);

        com.example.collegefootball.EspnSummaryResponse.Competition competition = null;
        if (response != null && response.header() != null
                && response.header().competitions() != null
                && !response.header().competitions().isEmpty()) {
            competition = response.header().competitions().get(0);
        }
        if (competition == null) {
            return new GameScore(gameId, null, null, null, null, null, null, false);
        }

        com.example.collegefootball.EspnSummaryResponse.Competitor home = summaryCompetitor(competition, "home");
        com.example.collegefootball.EspnSummaryResponse.Competitor away = summaryCompetitor(competition, "away");
        com.example.collegefootball.EspnSummaryResponse.Type type = competition.status() == null
                ? null
                : competition.status().type();

        return new GameScore(
                gameId,
                summaryTeamName(home),
                summaryTeamName(away),
                home == null ? null : home.score(),
                away == null ? null : away.score(),
                type == null ? null : type.detail(),
                type == null ? null : type.state(),
                type != null && type.completed()
        );
    }

    /**
     * Event timeline for one game: scoring plays (with how they were
     * scored), penalties, and turnovers, oldest first. Built from
     * the summary endpoint's scoringPlays and drives.*.plays[].
     * Injuries are not in this feed in a reliable form, so they are
     * not included.
     */
    public List<GameEvent> getGameTimeline(String gameId) {
        com.example.collegefootball.EspnSummaryResponse response = fetchSummary(gameId);
        if (response == null) {
            return List.of();
        }

        List<GameEvent> events = new java.util.ArrayList<>();
        java.util.Set<String> seen = new java.util.HashSet<>();

        if (response.scoringPlays() != null) {
            for (com.example.collegefootball.EspnSummaryResponse.ScoringPlay play : response.scoringPlays()) {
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

        List<com.example.collegefootball.EspnSummaryResponse.Drive> drives = new java.util.ArrayList<>();
        if (response.drives() != null) {
            if (response.drives().previous() != null) {
                drives.addAll(response.drives().previous());
            }
            if (response.drives().current() != null) {
                drives.add(response.drives().current());
            }
        }
        for (com.example.collegefootball.EspnSummaryResponse.Drive drive : drives) {
            if (drive.plays() == null) {
                continue;
            }
            for (com.example.collegefootball.EspnSummaryResponse.Play play : drive.plays()) {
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

    private String classify(com.example.collegefootball.EspnSummaryResponse.Play play) {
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

    private com.example.collegefootball.EspnSummaryResponse fetchSummary(String gameId) {
        return restClient.get()
                .uri(uri -> uri.path("/summary")
                        .queryParam("event", gameId)
                        .build())
                .retrieve()
                .body(com.example.collegefootball.EspnSummaryResponse.class);
    }

    private com.example.collegefootball.EspnSummaryResponse.Competitor summaryCompetitor(
            com.example.collegefootball.EspnSummaryResponse.Competition competition, String homeAway) {
        if (competition.competitors() == null) {
            return null;
        }
        return competition.competitors().stream()
                .filter(c -> homeAway.equals(c.homeAway()))
                .findFirst()
                .orElse(null);
    }

    private String summaryTeamName(com.example.collegefootball.EspnSummaryResponse.Competitor competitor) {
        return competitor == null || competitor.team() == null
                ? null
                : competitor.team().displayName();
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
                parseKickoff(event.date()),
                event.status() == null || event.status().type() == null
                        ? null
                        : event.status().type().detail(),
                teamName(home),
                teamName(away),
                home == null ? null : home.score(),
                away == null ? null : away.score(),
                venue == null ? null : venue.fullName(),
                venue == null || venue.address() == null ? null : venue.address().city(),
                venue == null || venue.address() == null ? null : venue.address().state(),
                competition != null && competition.neutralSite()
        );
    }

    /**
     * ESPN sometimes omits the seconds: "2026-09-05T16:30Z".
     * Instant.parse requires them, so insert ":00" when they're missing.
     */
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
