package com.betbuddy.chat.predict;

import com.betbuddy.chat.espn.EspnClient;
import com.betbuddy.chat.gamechat.GameSchedule;
import com.betbuddy.chat.league.League;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Computed Elo ratings: replay recent final results from ESPN
 * scoreboards oldest-first, starting every team at 1500.
 * Ratings are cached per league for 12 hours; the first request
 * for a league pays the scan cost.
 *
 * This is the fallback source while ClubElo's API is unreachable.
 * Swap implementations behind this class's rating() method if a
 * better source appears.
 */
@Service
public class EloService {

    private static final int LOOKBACK_DAYS = 120;
    private static final Duration CACHE_TTL = Duration.ofHours(12);

    private final EspnClient client;
    private final Map<League, CachedRatings> cache = new ConcurrentHashMap<>();

    private record CachedRatings(Map<String, Double> ratings, Instant builtAt) {
    }

    public EloService(EspnClient client) {
        this.client = client;
    }

    /** Rating for a team by display name; 1500 if unknown. */
    public double rating(League league, String teamName) {
        if (teamName == null) {
            return EloCalculator.DEFAULT_RATING;
        }
        return ratings(league).getOrDefault(teamName, EloCalculator.DEFAULT_RATING);
    }

    private Map<String, Double> ratings(League league) {
        CachedRatings cached = cache.get(league);
        if (cached != null
                && cached.builtAt().plus(CACHE_TTL).isAfter(Instant.now())) {
            return cached.ratings();
        }
        Map<String, Double> built = buildRatings(league);
        cache.put(league, new CachedRatings(built, Instant.now()));
        return built;
    }

    private Map<String, Double> buildRatings(League league) {
        Map<String, Double> ratings = new HashMap<>();
        LocalDate today = LocalDate.now();
        for (int daysAgo = LOOKBACK_DAYS; daysAgo >= 1; daysAgo--) {
            List<GameSchedule> games;
            try {
                games = client.getGamesOn(league, today.minusDays(daysAgo), 90);
            } catch (RuntimeException e) {
                continue; // one bad day should not sink the whole build
            }
            for (GameSchedule game : games) {
                applyResult(ratings, game);
            }
        }
        return ratings;
    }

    private void applyResult(Map<String, Double> ratings, GameSchedule game) {
        Integer home = parseScore(game.homeScore());
        Integer away = parseScore(game.awayScore());
        if (home == null || away == null
                || game.homeTeam() == null || game.awayTeam() == null
                || game.status() == null
                || !game.status().toLowerCase().contains("final")) {
            return;
        }
        double homeRating = ratings.getOrDefault(
                game.homeTeam(), EloCalculator.DEFAULT_RATING);
        double awayRating = ratings.getOrDefault(
                game.awayTeam(), EloCalculator.DEFAULT_RATING);
        double score = home > away ? 1.0 : home < away ? 0.0 : 0.5;
        double[] updated = EloCalculator.update(homeRating, awayRating, score);
        ratings.put(game.homeTeam(), updated[0]);
        ratings.put(game.awayTeam(), updated[1]);
    }

    private Integer parseScore(String score) {
        try {
            return score == null ? null : Integer.valueOf(score.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
