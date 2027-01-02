package com.betbuddy.chat.gamechat;

import java.time.Instant;

public record GameSchedule(
        String id,
        String name,
        String shortName,
        Instant kickoff,
        String status,
        String homeTeam,
        String awayTeam,
        String homeScore,
        String awayScore,
        String venue,
        String city,
        String state,
        boolean neutralSite,
        String homeLogo,
        String awayLogo,
        String homeColor,
        String awayColor,
        Integer homeRank,
        Integer awayRank,
        String homeAbbr,
        String awayAbbr,
        // True when ESPN still files the game under its original
        // date but kickoff moved to a later date (postponement).
        boolean moved
) {
    /** Compatibility constructor without the moved flag. */
    public GameSchedule(String id, String name, String shortName,
                        Instant kickoff, String status, String homeTeam,
                        String awayTeam, String homeScore, String awayScore,
                        String venue, String city, String state,
                        boolean neutralSite, String homeLogo, String awayLogo,
                        String homeColor, String awayColor, Integer homeRank,
                        Integer awayRank, String homeAbbr, String awayAbbr) {
        this(id, name, shortName, kickoff, status, homeTeam, awayTeam,
                homeScore, awayScore, venue, city, state, neutralSite,
                homeLogo, awayLogo, homeColor, awayColor, homeRank,
                awayRank, homeAbbr, awayAbbr, false);
    }

    /** Compatibility constructor without logo/color fields. */
    public GameSchedule(String id, String name, String shortName,
                        Instant kickoff, String status, String homeTeam,
                        String awayTeam, String homeScore, String awayScore,
                        String venue, String city, String state,
                        boolean neutralSite) {
        this(id, name, shortName, kickoff, status, homeTeam, awayTeam,
                homeScore, awayScore, venue, city, state, neutralSite,
                null, null, null, null, null, null, null, null, false);
    }
}
