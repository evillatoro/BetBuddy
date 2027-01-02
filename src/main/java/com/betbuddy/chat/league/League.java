package com.betbuddy.chat.league;

/**
 * Supported leagues and their ESPN sport/league path segments:
 * https://site.api.espn.com/apis/site/v2/sports/{sport}/{league}/...
 */
public enum League {
    COLLEGE_FOOTBALL("college-football", "football", "college-football"),
    NFL("nfl", "football", "nfl"),
    LA_LIGA("la-liga", "soccer", "esp.1");

    private final String id;
    private final String sport;
    private final String espnLeague;

    League(String id, String sport, String espnLeague) {
        this.id = id;
        this.sport = sport;
        this.espnLeague = espnLeague;
    }

    public String id() {
        return id;
    }

    public String path() {
        return "/" + sport + "/" + espnLeague;
    }

    public boolean isSoccer() {
        return "soccer".equals(sport);
    }

    public static League fromId(String id) {
        for (League league : values()) {
            if (league.id.equals(id)) {
                return league;
            }
        }
        return COLLEGE_FOOTBALL;
    }
}
