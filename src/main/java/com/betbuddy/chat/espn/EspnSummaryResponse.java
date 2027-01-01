package com.betbuddy.chat.espn;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.List;

/**
 * The parts of ESPN's summary response we need:
 * GET /summary?event={gameId}
 * header.competitions[0] for the score, scoringPlays and
 * drives.*.plays[] for the event timeline. Everything else is
 * ignored. Fields are treated as optional — unofficial API.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record EspnSummaryResponse(Header header,
                                  List<ScoringPlay> scoringPlays,
                                  Drives drives,
                                  List<KeyEvent> keyEvents,
                                  List<Pickcenter> pickcenter) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Header(String id, List<Competition> competitions) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Competition(Status status, List<Competitor> competitors) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Status(Type type) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Type(String name, String detail, String shortDetail,
                       String description, String state, Boolean completed) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Competitor(String homeAway, Object score, Team team) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Team(String id, String displayName, String abbreviation) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record ScoringPlay(String id, PlayType type, String text,
                              Team team, Period period, Clock clock,
                              Integer awayScore, Integer homeScore) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Drives(Drive current, List<Drive> previous) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Drive(List<Play> plays) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Play(String id, PlayType type, String text,
                       Period period, Clock clock,
                       Integer awayScore, Integer homeScore,
                       Boolean scoringPlay, Boolean priority) {
    }

    /** Soccer key event: goal, card, substitution, etc. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record KeyEvent(String id, PlayType type, String text,
                           Team team, Period period, Clock clock,
                           Boolean scoringPlay) {
    }

    /** Betting line from ESPN's pickcenter block. */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Pickcenter(Provider provider, String details,
                             Double spread, Double overUnder,
                             TeamOdds homeTeamOdds, TeamOdds awayTeamOdds,
                             TeamOdds drawOdds) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Provider(String name) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record TeamOdds(Integer moneyLine) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record PlayType(String text) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Period(Integer number) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Clock(String displayValue) {
    }
}
