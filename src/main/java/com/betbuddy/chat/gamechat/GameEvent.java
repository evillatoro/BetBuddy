package com.betbuddy.chat.gamechat;

/**
 * One entry in a game's event timeline.
 * kind is "score", "penalty", or "turnover".
 * period/clock are the game situation, e.g. period 3, clock "4:12".
 * awayScore/homeScore are the score after the play, when known.
 */
public record GameEvent(
        String kind,
        String text,
        String team,
        Integer period,
        String clock,
        Integer awayScore,
        Integer homeScore
) {
}
