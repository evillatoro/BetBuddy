package com.betbuddy.chat.collegefootball;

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
                                  List<KeyEvent> keyEvents) {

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
    public record Type(String detail, String shortDetail, String state, Boolean completed) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Competitor(String homeAway, String score, Team team) {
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
