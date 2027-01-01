package com.betbuddy.chat.espn;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.List;

/**
 * Only the fields we need from ESPN's unofficial scoreboard JSON.
 * Everything else in the (very large) response is ignored.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record EspnScoreboardResponse(List<Event> events) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Event(
            String id,
            String name,
            String shortName,
            String date,
            Status status,
            List<Competition> competitions
    ) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Status(StatusType type) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record StatusType(String name, String detail, String description,
                             String state, Boolean completed) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Competition(Boolean neutralSite, Venue venue, Status status,
                              List<Competitor> competitors) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Venue(String fullName, Address address) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Address(String city, String state) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Competitor(String homeAway, Object score, Team team,
                             CuratedRank curatedRank) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record CuratedRank(Integer current) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Team(String id, String displayName, String abbreviation,
                       String logo, String color) {
    }
}
