package com.betbuddy.chat.collegefootball;

import com.betbuddy.chat.gamechat.GameSchedule;
import com.betbuddy.chat.gamechat.GameScore;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;

@Component
public class EspnCollegeFootballClient {

    /** ESPN group id for all of NCAA Division I (FBS + FCS). */
    public static final int GROUP_DIVISION_I = 90;
    /** ESPN group id for FBS only. */
    public static final int GROUP_FBS = 80;
    /** ESPN group id for FCS only. */
    public static final int GROUP_FCS = 81;
    /** ESPN group id for all NCAA football, including Division II/III. */
    public static final int GROUP_ALL_NCAA = 99;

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
        EspnSummaryResponse response = restClient.get()
                .uri(uri -> uri.path("/summary")
                        .queryParam("event", gameId)
                        .build())
                .retrieve()
                .body(EspnSummaryResponse.class);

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

    private String summaryTeamName(EspnSummaryResponse.Competitor competitor) {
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
}
