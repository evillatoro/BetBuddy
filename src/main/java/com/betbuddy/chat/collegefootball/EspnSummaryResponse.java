package com.betbuddy.chat.collegefootball;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.List;

/**
 * The parts of ESPN's summary response we need:
 * GET /summary?event={gameId}
 * Only header.competitions[0] is read; everything else is ignored.
 * Fields are treated as optional — this is an unofficial API.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record EspnSummaryResponse(Header header) {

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
    public record Type(String detail, String shortDetail, String state, boolean completed) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Competitor(String homeAway, String score, Team team) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Team(String displayName) {
    }
}
