package com.betbuddy.chat.espn;

import com.betbuddy.chat.gamechat.GameEvent;
import com.betbuddy.chat.gamechat.GameOdds;
import com.betbuddy.chat.gamechat.GameSchedule;
import com.betbuddy.chat.gamechat.GameScore;
import com.betbuddy.chat.league.League;
import com.betbuddy.chat.league.TeamInfo;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

@RestController
@RequestMapping("/api/espn-data")
public class EspnDataController {

    private final EspnClient client;

    public EspnDataController(EspnClient client) {
        this.client = client;
    }

    /**
     * Example:
     *   GET /api/espn-data/schedule?date=2026-09-05
     *   GET /api/espn-data/schedule?date=2026-09-05&groups=80   (FBS only)
     */
    @GetMapping("/schedule")
    public List<GameSchedule> schedule(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(defaultValue = "90") int groups,
            @RequestParam(defaultValue = "college-football") String league,
            // Browser timezone: kickoff-date filtering must match
            // the viewer's calendar, not the server's (UTC).
            @RequestParam(required = false) String tz) {
        return client.getGamesOn(League.fromId(league), date, groups,
                zone(tz));
    }

    static ZoneId zone(String tz) {
        try {
            return tz == null || tz.isBlank()
                    ? ZoneId.of("America/New_York") : ZoneId.of(tz);
        } catch (RuntimeException e) {
            return ZoneId.of("America/New_York");
        }
    }

    /**
     * Next date with games in the league, for auto-setting the
     * date picker. Scans up to 30 days ahead (covers La Liga
     * international breaks); returns today + empty list in the
     * offseason.
     * Example:
     *   GET /api/espn-data/schedule/next?league=la-liga
     */
    @GetMapping("/schedule/next")
    public NextGames nextGames(
            @RequestParam(defaultValue = "college-football") String league,
            @RequestParam(defaultValue = "90") int groups,
            // Browser-local date: server is UTC on Render, so after
            // 7pm ET LocalDate.now() is already tomorrow and tonight's
            // games would be skipped.
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
            @RequestParam(required = false) String tz) {
        LocalDate from = date != null ? date : LocalDate.now();
        return client.getNextGames(League.fromId(league), from, groups, 30,
                zone(tz));
    }

    /**
     * Multi-date team search: upcoming games in the next 30 days
     * matching a team name, abbreviation, or nickname (uga, bama).
     * Example:
     *   GET /api/espn-data/schedule/search?q=uga&league=college-football
     * The optional date is the browser-local today, so the 30-day
     * window matches the user's calendar, not the server's (UTC).
     */
    @GetMapping("/schedule/search")
    public List<GameSchedule> searchSchedule(
            @RequestParam String q,
            @RequestParam(defaultValue = "college-football") String league,
            @RequestParam(required = false)
            @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        LocalDate from = date != null ? date : LocalDate.now();
        return client.searchUpcomingGames(League.fromId(league), q, from, 30);
    }

    /** All teams in a league, for team search/autocomplete. */
    @GetMapping("/teams")
    public List<TeamInfo> teams(
            @RequestParam(defaultValue = "college-football") String league) {
        return client.getTeams(League.fromId(league));
    }

    /** A team's current/upcoming games. */
    @GetMapping("/teams/{teamId}/schedule")
    public List<GameSchedule> teamSchedule(
            @PathVariable String teamId,
            @RequestParam(defaultValue = "college-football") String league) {
        return client.getTeamSchedule(League.fromId(league), teamId);
    }

    /**
     * Current or final score for one game, for the chat page header.
     * Example:
     *   GET /api/espn-data/games/401874427/score
     */
    @GetMapping("/games/{gameId}/score")
    public GameScore gameScore(@PathVariable String gameId,
                               @RequestParam(defaultValue = "college-football") String league) {
        return client.getGameScore(League.fromId(league), gameId);
    }

    /** Market odds for one game, for the Predict drawer. */
    @GetMapping("/games/{gameId}/odds")
    public GameOdds gameOdds(@PathVariable String gameId,
                             @RequestParam(defaultValue = "college-football") String league) {
        return client.getGameOdds(League.fromId(league), gameId);
    }

    /**
     * Event timeline for one game: scores, penalties, turnovers.
     * Example:
     *   GET /api/espn-data/games/401874429/timeline
     */
    @GetMapping("/games/{gameId}/timeline")
    public List<GameEvent> gameTimeline(@PathVariable String gameId,
                                        @RequestParam(defaultValue = "college-football") String league) {
        return client.getGameTimeline(League.fromId(league), gameId);
    }

    /**
     * Example:
     *   GET /api/espn-data/schedule/season?year=2026
     *
     * Slow by design (one ESPN request per day of the season).
     * Cache or persist the result instead of exposing this directly
     * to frequent traffic.
     */
    @GetMapping("/schedule/season")
    public List<GameSchedule> seasonSchedule(@RequestParam int year) {
        return client.getSeasonSchedule(year);
    }
}
