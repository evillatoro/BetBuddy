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
        String awayColor
) {
}
