package com.betbuddy.chat.espn;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.List;

/** ESPN teams list: sports[0].leagues[0].teams[].team */
@JsonIgnoreProperties(ignoreUnknown = true)
public record EspnTeamsResponse(List<Sport> sports) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Sport(List<LeagueEntry> leagues) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record LeagueEntry(List<TeamEntry> teams) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record TeamEntry(Team team) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Team(String id, String displayName, String abbreviation) {
    }
}
