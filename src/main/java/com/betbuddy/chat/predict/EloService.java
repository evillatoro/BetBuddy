package com.betbuddy.chat.predict;

import com.betbuddy.chat.espn.EspnClient;
import com.betbuddy.chat.gamechat.GameSchedule;
import com.betbuddy.chat.league.League;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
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

    private static final int LOOKBACK_DAYS = 240;
    private static final Duration CACHE_TTL = Duration.ofHours(12);
    private static final Duration FULL_REBUILD_AFTER = Duration.ofDays(7);
    // Bump when model math changes (prior/K/window) to force a
    // full rebuild instead of incrementally updating stale math.
    static final int MODEL_VERSION = 2;

    private static final Logger log = LoggerFactory.getLogger(EloService.class);

    private final EspnClient client;
    private final EloRatingRepository repository;
    private final Map<League, CachedRatings> cache = new ConcurrentHashMap<>();

    private record CachedRatings(Map<String, Double> ratings,
                                 Map<String, Integer> games, Instant builtAt) {
    }

    public EloService(EspnClient client, EloRatingRepository repository) {
        this.client = client;
        this.repository = repository;
    }


    /** Build all leagues in the background once the app is up. */
    @EventListener(ApplicationReadyEvent.class)
    public void warmCache() {
        loadPersisted();
        Thread warmUp = new Thread(this::refreshAll, "elo-warm-up");
        warmUp.setDaemon(true);
        warmUp.start();
    }

    /** Keep the cache warm so TTL expiry never lands on a user. */
    @Scheduled(fixedRate = 6, timeUnit = java.util.concurrent.TimeUnit.HOURS)
    public void refreshAll() {
        for (League league : League.values()) {
            try {
                CachedRatings built = buildOrUpdate(league);
                cache.put(league, built);
                persist(league, built);
                log.info("Elo ratings refreshed for {}", league);
            } catch (RuntimeException e) {
                log.warn("Elo refresh failed for {}: {}", league, e.getMessage());
            }
        }
    }


    /** Load last saved ratings so Predict is instant after restart. */
    void loadPersisted() {
        try {
            for (League league : League.values()) {
                List<EloRating> rows = repository.findByLeague(league.name());
                if (rows.isEmpty()) {
                    continue;
                }
                Map<String, Double> ratings = new HashMap<>();
                Map<String, Integer> games = new HashMap<>();
                Instant builtAt = Instant.EPOCH;
                for (EloRating row : rows) {
                    if (row.getModelVersion() != MODEL_VERSION) {
                        continue;
                    }
                    ratings.put(row.getTeam(), row.getRating());
                    games.put(row.getTeam(), row.getGames());
                    if (row.getBuiltAt().isAfter(builtAt)) {
                        builtAt = row.getBuiltAt();
                    }
                }
                if (!ratings.isEmpty()) {
                    cache.put(league,
                            new CachedRatings(ratings, games, builtAt));
                }
                log.info("Loaded {} persisted Elo ratings for {}",
                        rows.size(), league);
            }
        } catch (RuntimeException e) {
            log.warn("Could not load persisted Elo ratings: {}",
                    e.getMessage());
        }
    }

    private void persist(League league, CachedRatings built) {
        try {
            List<EloRating> rows = built.ratings().entrySet().stream()
                    .map(e -> new EloRating(league.name(), e.getKey(),
                            e.getValue(),
                            built.games().getOrDefault(e.getKey(), 0),
                            built.builtAt()))
                    .toList();
            repository.deleteByLeague(league.name());
            repository.saveAll(rows);
        } catch (RuntimeException e) {
            log.warn("Could not persist Elo ratings for {}: {}",
                    league, e.getMessage());
        }
    }

    /** Rating for a team by display name; 1500 if unknown. */
    public double rating(League league, String teamName) {
        if (teamName == null) {
            return EloCalculator.DEFAULT_RATING;
        }
        return cached(league).ratings()
                .getOrDefault(teamName, EloCalculator.DEFAULT_RATING);
    }

    /** Final games counted toward a team's rating; 0 means defaulted. */
    public int gamesCounted(League league, String teamName) {
        if (teamName == null) {
            return 0;
        }
        return cached(league).games().getOrDefault(teamName, 0);
    }

    private CachedRatings cached(League league) {
        CachedRatings cached = cache.get(league);
        if (cached != null
                && cached.builtAt().plus(CACHE_TTL).isAfter(Instant.now())) {
            return cached;
        }
        CachedRatings built = buildRatings(league);
        cache.put(league, built);
        return built;
    }

    /**
     * Incremental when possible: persisted/cached ratings younger
     * than a week and built with current model math only need
     * finals since the build date replayed (usually one day).
     * Full 240-day rebuild weekly or after a model change.
     */
    CachedRatings buildOrUpdate(League league) {
        CachedRatings cached = cache.get(league);
        Instant now = Instant.now();
        if (cached == null || cached.ratings().isEmpty()
                || cached.builtAt().plus(FULL_REBUILD_AFTER).isBefore(now)) {
            return buildRatings(league);
        }
        Map<String, Double> ratings = new HashMap<>(cached.ratings());
        Map<String, Integer> gamesCounted = new HashMap<>(cached.games());
        LocalDate from = LocalDate.ofInstant(
                cached.builtAt(), ZoneId.systemDefault());
        LocalDate yesterday = LocalDate.now().minusDays(1);
        replay(league, ratings, gamesCounted, from, yesterday);
        return new CachedRatings(ratings, gamesCounted, now);
    }

    private void replay(League league, Map<String, Double> ratings,
                        Map<String, Integer> gamesCounted,
                        LocalDate from, LocalDate to) {
        for (LocalDate date = from; !date.isAfter(to);
             date = date.plusDays(1)) {
            List<GameSchedule> games;
            try {
                games = client.getGamesOn(league, date, 90);
            } catch (RuntimeException e) {
                continue;
            }
            if (games == null) {
                continue;
            }
            for (GameSchedule game : games) {
                applyResult(league, ratings, gamesCounted, game);
            }
        }
    }

    private CachedRatings buildRatings(League league) {
        Map<String, Double> ratings = new HashMap<>();
        Map<String, Integer> gamesCounted = new HashMap<>();
        // Daily queries, not month form: dates=YYYYMM returns a
        // capped subset for college football (verified 2026-12-31:
        // Georgia 0 games, BYU 6). Slow, but warm-up runs it in the
        // background so users never wait on it.
        LocalDate today = LocalDate.now();
        replay(league, ratings, gamesCounted,
                today.minusDays(LOOKBACK_DAYS), today.minusDays(1));
        return new CachedRatings(ratings, gamesCounted, Instant.now());
    }

    private void applyResult(League league, Map<String, Double> ratings,
                             Map<String, Integer> games, GameSchedule game) {
        Integer home = parseScore(game.homeScore());
        Integer away = parseScore(game.awayScore());
        if (home == null || away == null
                || game.homeTeam() == null || game.awayTeam() == null
                || game.status() == null
                || !game.status().toLowerCase().contains("final")) {
            return;
        }
        double homeRating = ratings.getOrDefault(
                game.homeTeam(), priorFor(game.homeRank()));
        double awayRating = ratings.getOrDefault(
                game.awayTeam(), priorFor(game.awayRank()));
        double score = home > away ? 1.0 : home < away ? 0.0 : 0.5;
        double[] updated = EloCalculator.update(homeRating, awayRating, score,
                        Math.abs(home - away), kFor(league));
        ratings.put(game.homeTeam(), updated[0]);
        ratings.put(game.awayTeam(), updated[1]);
        games.merge(game.homeTeam(), 1, Integer::sum);
        games.merge(game.awayTeam(), 1, Integer::sum);
    }

    /**
     * Preseason prior: ranked teams start above 1500 so elite
     * programs do not have to earn their reputation from scratch
     * every replay. #1 seeds 1750, #25 seeds 1510, unranked 1500.
     * Independent of market odds by design.
     */
    static double priorFor(Integer rank) {
        if (rank == null || rank < 1 || rank > 25) {
            return EloCalculator.DEFAULT_RATING;
        }
        return EloCalculator.DEFAULT_RATING + (26 - rank) * 10.0;
    }

    /** College seasons are short, so ratings must move faster. */
    private static double kFor(League league) {
        return switch (league) {
            case COLLEGE_FOOTBALL -> 35.0;
            case NFL, LA_LIGA -> 20.0;
        };
    }

    private Integer parseScore(String score) {
        try {
            return score == null ? null : Integer.valueOf(score.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
