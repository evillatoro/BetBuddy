package com.betbuddy.chat.gamechat;

/**
 * Current (or final) score for one game, flattened for the chat page.
 * state is ESPN's status state: "pre", "in", or "post".
 * status is the human-readable detail, e.g. "7:30 PM ET",
 * "3rd Quarter", or "Final".
 */
public record GameScore(
        String gameId,
        String homeTeam,
        String awayTeam,
        String homeScore,
        String awayScore,
        String status,
        String state,
        boolean completed
) {
}
