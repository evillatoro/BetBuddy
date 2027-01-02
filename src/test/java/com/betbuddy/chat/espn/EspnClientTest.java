package com.betbuddy.chat.espn;

import com.betbuddy.chat.gamechat.GameEvent;
import com.betbuddy.chat.gamechat.GameOdds;
import com.betbuddy.chat.gamechat.GameSchedule;
import com.betbuddy.chat.gamechat.GameScore;
import com.betbuddy.chat.league.League;
import com.betbuddy.chat.league.TeamInfo;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.ExpectedCount;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

/**
 * ESPN payload parsing tests. The JSON samples are trimmed copies of
 * real ESPN shapes, including the quirks that broke us in production:
 * kickoff timestamps without seconds, soccer scores as objects, and
 * missing neutralSite on soccer competitions.
 */
class EspnClientTest {

    private MockRestServiceServer server;
    private EspnClient client;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        client = new EspnClient(builder);
    }

    private void respond(String urlPart, String json) {
        // Schedule reads fetch neighbouring date buckets too
        // (postponed-game fix), so one stub may serve 1-6 calls.
        server.expect(ExpectedCount.between(1, 10),
                        requestTo(containsString(urlPart)))
                .andRespond(withSuccess(json, MediaType.APPLICATION_JSON));
    }

    @Test
    void parsesFootballScoreboardWithoutSecondsInKickoff() {
        respond("groups=80", """
                {"events":[{"id":"401874429","name":"BYU Cougars vs Georgia Bulldogs",
                 "shortName":"BYU vs UGA","date":"2027-01-01T21:00Z",
                 "competitions":[{"neutralSite":true,
                   "status":{"type":{"detail":"Fri, January 1st at 4:00 PM EST"}},
                   "venue":{"fullName":"Mercedes-Benz Stadium",
                            "address":{"city":"Atlanta","state":"GA"}},
                   "competitors":[
                     {"homeAway":"home","score":"0","team":{"id":"61","displayName":"Georgia Bulldogs","abbreviation":"UGA"}},
                     {"homeAway":"away","score":"0","team":{"id":"252","displayName":"BYU Cougars","abbreviation":"BYU"}}]}]}]}
                """);

        List<GameSchedule> games =
                client.getGamesOn(League.COLLEGE_FOOTBALL, LocalDate.of(2027, 1, 1), 80);

        assertThat(games).hasSize(1);
        GameSchedule game = games.get(0);
        assertThat(game.homeTeam()).isEqualTo("Georgia Bulldogs");
        assertThat(game.awayTeam()).isEqualTo("BYU Cougars");
        assertThat(game.neutralSite()).isTrue();
        assertThat(game.kickoff()).isNotNull();
        server.verify();
    }

    @Test
    void divisionIMergesFbsAndFcsAndDeduplicates() {
        String oneGame = """
                {"events":[{"id":"1","name":"A at B","shortName":"A @ B",
                 "date":"2026-09-05T16:30Z","competitions":[{"neutralSite":false,
                   "status":{"type":{"detail":"Scheduled"}},
                   "competitors":[
                     {"homeAway":"home","score":"0","team":{"id":"2","displayName":"B","abbreviation":"B"}},
                     {"homeAway":"away","score":"0","team":{"id":"3","displayName":"A","abbreviation":"A"}}]}]}]}
                """;
        respond("groups=80", oneGame);
        respond("groups=81", oneGame);

        List<GameSchedule> games = client.getGamesOn(LocalDate.of(2026, 9, 5));

        assertThat(games).hasSize(1);
        server.verify();
    }

    @Test
    void parsesSoccerScoreObjectAndMissingNeutralSite() {
        respond("esp.1/scoreboard", """
                {"events":[{"id":"704843","name":"Barcelona vs Espanyol",
                 "shortName":"BAR vs ESP","date":"2027-01-02T20:00Z",
                 "competitions":[{
                   "status":{"type":{"detail":"Sat, January 2nd"}},
                   "competitors":[
                     {"homeAway":"home","score":{"value":2,"displayValue":"2"},
                      "team":{"id":"83","displayName":"Barcelona","abbreviation":"BAR"}},
                     {"homeAway":"away","score":{"value":1,"displayValue":"1"},
                      "team":{"id":"80","displayName":"Espanyol","abbreviation":"ESP"}}]}]}]}
                """);

        List<GameSchedule> games =
                client.getGamesOn(League.LA_LIGA, LocalDate.of(2027, 1, 2), 90);

        assertThat(games).hasSize(1);
        assertThat(games.get(0).homeScore()).isEqualTo("2");
        assertThat(games.get(0).awayScore()).isEqualTo("1");
        assertThat(games.get(0).neutralSite()).isFalse();
        server.verify();
    }

    @Test
    void parsesTeamsSortedByName() {
        respond("esp.1/teams", """
                {"sports":[{"leagues":[{"teams":[
                  {"team":{"id":"86","displayName":"Real Madrid","abbreviation":"RMA"}},
                  {"team":{"id":"83","displayName":"Barcelona","abbreviation":"BAR"}}]}]}]}
                """);

        List<TeamInfo> teams = client.getTeams(League.LA_LIGA);

        assertThat(teams).extracting(TeamInfo::displayName)
                .containsExactly("Barcelona", "Real Madrid");
        server.verify();
    }

    private static final String SUMMARY = """
            {"header":{"id":"401874429","competitions":[{
               "status":{"type":{"detail":"Final","state":"post","completed":true}},
               "competitors":[
                 {"homeAway":"home","score":"24","team":{"id":"61","displayName":"Georgia Bulldogs","abbreviation":"UGA"}},
                 {"homeAway":"away","score":"10","team":{"id":"252","displayName":"BYU Cougars","abbreviation":"BYU"}}]}]},
             "scoringPlays":[{"id":"p1","type":{"text":"Rushing Touchdown"},
               "text":"Nate Frazier 12 Yd Run","team":{"displayName":"Georgia Bulldogs","abbreviation":"UGA"},
               "period":{"number":3},"clock":{"displayValue":"8:41"},
               "awayScore":10,"homeScore":24}],
             "pickcenter":[{"provider":{"name":"DraftKings"},
               "details":"UGA -7.5","spread":-7.5,"overUnder":52.5,
               "homeTeamOdds":{"moneyLine":-290},
               "awayTeamOdds":{"moneyLine":235}}]}
            """;

    @Test
    void parsesSummaryScore() {
        respond("summary?event=401874429", SUMMARY);

        GameScore score = client.getGameScore(League.COLLEGE_FOOTBALL, "401874429");

        assertThat(score.homeScore()).isEqualTo("24");
        assertThat(score.completed()).isTrue();
        server.verify();
    }

    @Test
    void parsesSummaryTimeline() {
        respond("summary?event=401874429", SUMMARY);

        List<GameEvent> timeline =
                client.getGameTimeline(League.COLLEGE_FOOTBALL, "401874429");

        assertThat(timeline).hasSize(1);
        assertThat(timeline.get(0).kind()).isEqualTo("score");
        server.verify();
    }

    @Test
    void soccerTimelineClassifiesKeyEvents() {
        respond("summary?event=704843", """
                {"header":{"id":"704843","competitions":[]},
                 "keyEvents":[
                   {"id":"k1","type":{"text":"Goal"},"text":"Goal! Barcelona 1-0",
                    "team":{"displayName":"Barcelona"},"period":{"number":1},
                    "clock":{"displayValue":"29'"},"scoringPlay":true},
                   {"id":"k2","type":{"text":"Yellow Card"},"text":"Booking",
                    "team":{"displayName":"Espanyol"},"period":{"number":2},
                    "clock":{"displayValue":"63'"},"scoringPlay":false}]}
                """);

        List<GameEvent> timeline = client.getGameTimeline(League.LA_LIGA, "704843");

        assertThat(timeline).extracting(GameEvent::kind)
                .containsExactlyInAnyOrder("goal", "yellow-card");
        server.verify();
    }


    @Test
    void parsesSummaryOdds() {
        respond("summary?event=401874429", SUMMARY);

        GameOdds odds = client.getGameOdds(League.COLLEGE_FOOTBALL, "401874429");

        assertThat(odds.provider()).isEqualTo("DraftKings");
        assertThat(odds.details()).isEqualTo("UGA -7.5");
        assertThat(odds.spread()).isEqualTo(-7.5);
        assertThat(odds.overUnder()).isEqualTo(52.5);
        assertThat(odds.homeMoneyline()).isEqualTo(-290);
        assertThat(odds.awayMoneyline()).isEqualTo(235);
        assertThat(odds.drawMoneyline()).isNull();
        server.verify();
    }

    @Test
    void oddsAreNullWhenPickcenterMissing() {
        // Finished games and some soccer matches have no line; the
        // drawer falls back to manual entry, so nulls not exceptions.
        respond("summary?event=401874429",
                "{\"header\":{\"id\":\"401874429\",\"competitions\":[]}}");

        GameOdds odds = client.getGameOdds(League.COLLEGE_FOOTBALL, "401874429");

        assertThat(odds.gameId()).isEqualTo("401874429");
        assertThat(odds.provider()).isNull();
        assertThat(odds.homeMoneyline()).isNull();
        server.verify();
    }

    @Test
    void parsesSoccerDrawOdds() {
        respond("summary?event=704843", """
                {"header":{"id":"704843","competitions":[]},
                 "pickcenter":[{"provider":{"name":"DraftKings"},
                   "details":"BAR -250","spread":-1.5,"overUnder":3.5,
                   "homeTeamOdds":{"moneyLine":-250},
                   "awayTeamOdds":{"moneyLine":650},
                   "drawOdds":{"moneyLine":380}}]}
                """);

        GameOdds odds = client.getGameOdds(League.LA_LIGA, "704843");

        assertThat(odds.homeMoneyline()).isEqualTo(-250);
        assertThat(odds.drawMoneyline()).isEqualTo(380);
        server.verify();
    }

    @Test
    void teamMatchesNameAbbreviationAndAliases() {
        TeamInfo georgia = new TeamInfo("61", "Georgia Bulldogs", "UGA");
        assertThat(EspnClient.teamMatches(georgia, "georgia")).isTrue();
        assertThat(EspnClient.teamMatches(georgia, "geo")).isTrue();
        assertThat(EspnClient.teamMatches(georgia, "UGA")).isTrue();
        assertThat(EspnClient.teamMatches(georgia, "ug")).isTrue();
        assertThat(EspnClient.teamMatches(georgia, "uga ")).isTrue();
        assertThat(EspnClient.teamMatches(georgia, "byu")).isFalse();
        assertThat(EspnClient.teamMatches(georgia, "")).isFalse();
        assertThat(EspnClient.teamMatches(georgia, null)).isFalse();

        assertThat(EspnClient.teamMatches(
                new TeamInfo("333", "Alabama Crimson Tide", "ALA"), "bama")).isTrue();
        assertThat(EspnClient.teamMatches(
                new TeamInfo("153", "North Carolina Tar Heels", "UNC"), "unc")).isTrue();
        // Accents are stripped, and the barca alias hits Barcelona.
        assertThat(EspnClient.teamMatches(
                new TeamInfo("83", "Barcelona", "BAR"), "barça")).isTrue();
        assertThat(EspnClient.teamMatches(
                new TeamInfo("83", "Barcelona", "BAR"), "barca")).isTrue();
    }

    @Test
    void searchWindowCoversLiveThroughThirtyDays() {
        Instant now = Instant.parse("2027-01-01T17:00:00Z");
        LocalDate from = LocalDate.of(2027, 1, 1);
        assertThat(EspnClient.withinSearchWindow(
                Instant.parse("2027-01-01T21:00:00Z"), now, from, 30)).isTrue();
        // Live game kicked off 3 hours ago: still shown.
        assertThat(EspnClient.withinSearchWindow(
                Instant.parse("2027-01-01T14:00:00Z"), now, from, 30)).isTrue();
        assertThat(EspnClient.withinSearchWindow(
                Instant.parse("2026-12-30T21:00:00Z"), now, from, 30)).isFalse();
        assertThat(EspnClient.withinSearchWindow(
                Instant.parse("2027-01-31T21:00:00Z"), now, from, 30)).isTrue();
        assertThat(EspnClient.withinSearchWindow(
                Instant.parse("2027-02-15T21:00:00Z"), now, from, 30)).isFalse();
        assertThat(EspnClient.withinSearchWindow(null, now, from, 30)).isFalse();
    }

    @Test
    void statusLabelNormalizesPostponedAndCancelledFromName() {
        // Detail may carry the new date instead of the word.
        assertThat(EspnClient.statusLabel("STATUS_POSTPONED",
                "Sat, January 2nd at 4:00 PM EST", "Postponed"))
                .isEqualTo("Postponed");
        assertThat(EspnClient.statusLabel("STATUS_CANCELED",
                "Canceled", "Canceled")).isEqualTo("Cancelled");
        assertThat(EspnClient.statusLabel("STATUS_SCHEDULED",
                "Fri, January 1st at 4:00 PM EST", "Scheduled"))
                .isEqualTo("Fri, January 1st at 4:00 PM EST");
        assertThat(EspnClient.statusLabel(null, null, "Scheduled"))
                .isEqualTo("Scheduled");
        assertThat(EspnClient.isPostponedOrCancelled("Postponed")).isTrue();
        assertThat(EspnClient.isPostponedOrCancelled("Final")).isFalse();
    }

    @Test
    void postponedGameUsesRescheduledKickoffAndStatus() {
        respond("groups=80", """
                {"events":[{"id":"401874342","name":"Texas Longhorns vs Wake Forest Demon Deacons",
                 "shortName":"TEX vs WAKE","date":"2027-01-02T21:00Z",
                 "competitions":[{"neutralSite":true,
                   "status":{"type":{"name":"STATUS_POSTPONED",
                     "detail":"Sat, January 2nd at 4:00 PM EST",
                     "description":"Postponed","state":"pre","completed":false}},
                   "venue":{"fullName":"Rose Bowl",
                            "address":{"city":"Pasadena","state":"CA"}},
                   "competitors":[
                     {"homeAway":"home","score":"0","team":{"id":"154","displayName":"Wake Forest Demon Deacons","abbreviation":"WAKE"}},
                     {"homeAway":"away","score":"0","team":{"id":"251","displayName":"Texas Longhorns","abbreviation":"TEX"}}]}]}]}
                """);

        List<GameSchedule> games =
                client.getGamesOn(League.COLLEGE_FOOTBALL, LocalDate.of(2027, 1, 2), 80);

        assertThat(games).hasSize(1);
        assertThat(games.get(0).status()).isEqualTo("Postponed");
        assertThat(games.get(0).kickoff())
                .isEqualTo(Instant.parse("2027-01-02T21:00:00Z"));
        server.verify();
    }

    @Test
    void movedGameShowsOnlyOnKickoffDateWithMovedFlag() {
        // Texas-Wake Forest, Jan 2027: ESPN filed it under Jan 1
        // with a Jan 2 kickoff and a plain scheduled status.
        GameSchedule texas = new GameSchedule("401874321", "Texas at Wake",
                "TEX vs WAKE", Instant.parse("2027-01-02T21:00:00Z"),
                "Sat, January 2nd at 4:00 PM EST", "Wake Forest", "Texas",
                "0", "0", "Rose Bowl", "Pasadena", "CA", true);
        GameSchedule georgia = new GameSchedule("401874342", "BYU at Georgia",
                "BYU vs UGA", Instant.parse("2027-01-01T21:00:00Z"),
                "Final", "Georgia", "BYU", "31", "15", null, null, null,
                false);
        Map<LocalDate, List<GameSchedule>> buckets = Map.of(
                LocalDate.of(2027, 1, 1), List.of(georgia, texas),
                LocalDate.of(2027, 1, 2), List.of(),
                LocalDate.of(2027, 1, 3), List.of());
        ZoneId et = ZoneId.of("America/New_York");

        List<GameSchedule> jan1 = EspnClient.mergeBuckets(
                buckets, LocalDate.of(2027, 1, 1), et);
        assertThat(jan1).extracting(GameSchedule::id)
                .containsExactly("401874342");

        List<GameSchedule> jan2 = EspnClient.mergeBuckets(
                buckets, LocalDate.of(2027, 1, 2), et);
        assertThat(jan2).hasSize(1);
        assertThat(jan2.get(0).moved()).isTrue();

        // A late-night game crossing midnight is not "moved".
        GameSchedule late = new GameSchedule("9", "A at B", "A @ B",
                Instant.parse("2027-01-02T05:30:00Z"), "Scheduled",
                "B", "A", "0", "0", null, null, null, false);
        List<GameSchedule> lateJan2 = EspnClient.mergeBuckets(
                Map.of(LocalDate.of(2027, 1, 1), List.of(late)),
                LocalDate.of(2027, 1, 2), et);
        assertThat(lateJan2.get(0).moved()).isFalse();
    }

    @Test
    void postponedSummaryIsNotCompleted() {
        respond("summary?event=401874342", """
                {"header":{"id":"401874342","competitions":[{
                   "status":{"type":{"name":"STATUS_POSTPONED",
                     "detail":"Postponed","description":"Postponed",
                     "state":"post","completed":true}},
                   "competitors":[
                     {"homeAway":"home","score":"0","team":{"id":"154","displayName":"Wake Forest Demon Deacons","abbreviation":"WAKE"}},
                     {"homeAway":"away","score":"0","team":{"id":"251","displayName":"Texas Longhorns","abbreviation":"TEX"}}]}]}}
                """);

        GameScore score = client.getGameScore(League.COLLEGE_FOOTBALL, "401874342");

        assertThat(score.status()).isEqualTo("Postponed");
        assertThat(score.state()).isEqualTo("pre");
        assertThat(score.completed()).isFalse();
        server.verify();
    }
}
