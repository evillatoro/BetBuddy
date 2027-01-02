package com.betbuddy.chat.buddy;

import com.betbuddy.chat.chat.ChatMessageRepository;
import com.betbuddy.chat.chat.StoredChatMessage;
import com.betbuddy.chat.espn.EspnClient;
import com.betbuddy.chat.gamechat.GameChatController.ChatMessage;
import com.betbuddy.chat.gamechat.GameOdds;
import com.betbuddy.chat.gamechat.GameSchedule;
import com.betbuddy.chat.league.League;
import com.betbuddy.chat.predict.EloService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Buddy (AI): one clearly-labeled AI student who posts its own
 * scenario in the featured game room ~2h before kickoff, so the
 * room never opens empty and beginners have a call to remix.
 *
 * Personality: standard model + ONE rotating plain-words opinion
 * per game (home / injuries / rest / weather / strength /
 * coaching), stated
 * humbly in a thesis message. Graded in the postgame recap like
 * everyone, because the scenario is an ordinary chat message
 * under username "Buddy (AI)".
 *
 * Snapshot rule: Buddy posts once per game and never moves or
 * deletes if the featured game flips afterwards; the new featured
 * game gets its own post in its window, capped per day/league.
 * Deterministic Java, no LLM. Kill switch: BUDDY_ENABLED=false
 * (the admin manual trigger still works as an explicit override).
 */
@Service
public class BuddyService {

    private static final Logger log = LoggerFactory.getLogger(BuddyService.class);

    public static final String USERNAME = "Buddy (AI)";
    public static final String SCENARIO_PREFIX = "📊SCENARIO|";
    static final Duration WINDOW = Duration.ofHours(2);
    static final int DAILY_CAP_PER_LEAGUE = 3;
    static final ZoneId ZONE = ZoneId.of("America/New_York");

    private static final Pattern POSTPONED =
            Pattern.compile("postponed|cancelled|canceled");
    private static final Pattern LIVE =
            Pattern.compile("quarter|half|live|in progress|end of|overtime|ot\\b|\\d+'");

    private final EspnClient espn;
    private final EloService elo;
    private final ChatMessageRepository repository;
    private final SimpMessagingTemplate messaging;
    private final boolean enabled;

    public BuddyService(EspnClient espn, EloService elo,
                        ChatMessageRepository repository,
                        SimpMessagingTemplate messaging,
                        @Value("${BUDDY_ENABLED:true}") boolean enabled) {
        this.espn = espn;
        this.elo = elo;
        this.repository = repository;
        this.messaging = messaging;
        this.enabled = enabled;
    }

    /** Result of one post attempt, for the admin trigger + logs. */
    public record BuddyResult(boolean posted, String league, String gameId,
                              String roomId, String reason) {
    }

    /**
     * Periodic entry point, triggered by BuddyScheduler (its own
     * conditional bean so BUDDY_ENABLED=false unschedules it).
     */
    public void scheduledPost() {
        if (!enabled) {
            return;
        }
        for (League league : League.values()) {
            try {
                BuddyResult result = maybePost(league, Instant.now(), false);
                if (result.posted()) {
                    log.info("Buddy posted scenario for {} game {}",
                            league, result.gameId());
                }
            } catch (RuntimeException e) {
                // ESPN/Elo hiccup in one league must not stop the rest.
                log.warn("Buddy check failed for {}: {}", league, e.getMessage());
            }
        }
    }

    /**
     * Post Buddy's scenario for the league's featured game if due.
     * force=true (admin trigger) skips the 2h window and daily cap
     * but never the once-per-game rule or a started/final game.
     */
    @Transactional
    public BuddyResult maybePost(League league, Instant now, boolean force) {
        List<GameSchedule> slate = todaysSlate(league, now);
        Map<String, Long> counts = chatCounts(league, slate);
        Optional<GameSchedule> featured = pickFeatured(league, slate, counts, now);
        if (featured.isEmpty()) {
            return result(false, league, null, "no featured game today");
        }
        GameSchedule game = featured.get();
        String roomId = roomId(league, game.id());
        if (game.kickoff() == null || !game.kickoff().isAfter(now)
                || phase(game) != 1) {
            return result(false, league, game, "featured game already started");
        }
        if (!force && game.kickoff().isAfter(now.plus(WINDOW))) {
            return result(false, league, game, "kickoff more than 2h away");
        }
        if (repository.existsByGameIdAndUsernameAndTextStartingWith(
                roomId, USERNAME, SCENARIO_PREFIX)) {
            return result(false, league, game, "Buddy already posted in this room");
        }
        if (!force && postsToday(league, now) >= DAILY_CAP_PER_LEAGUE) {
            return result(false, league, game, "daily cap reached for league");
        }

        Opinion opinion = pickOpinion(league, game, now);
        double[] facts = facts(league, game, opinion);
        double[] weights = {1, 1, 1, 1, 1, 1};
        weights[opinion.factorIndex()] = opinion.weight();
        double std = BuddyMath.predictProb(facts, new double[]{1, 1, 1, 1, 1, 1});
        double you = BuddyMath.predictProb(facts, weights);

        GameOdds odds = safeOdds(league, game.id());
        Double fairMarket = odds == null ? null : BuddyMath.noVigProb(
                odds.homeMoneyline(), odds.awayMoneyline(), odds.drawMoneyline());
        String scenario = SCENARIO_PREFIX + scenarioJson(
                facts, weights, you, std, fairMarket, odds,
                game.homeTeam(), game.awayTeam());

        postMessage(roomId, opinion.thesis(), now);
        postMessage(roomId, scenario, now.plusMillis(1));
        return result(true, league, game, "posted: " + opinion.name());
    }

    // ---- featured pick (mirror of main.js featuredScore) ----

    /** 0 live, 1 upcoming, 2 final, 3 postponed/cancelled. */
    static int phase(GameSchedule game) {
        String status = game.status() == null
                ? "" : game.status().toLowerCase(Locale.ROOT);
        if (POSTPONED.matcher(status).find()) {
            return 3;
        }
        if (status.contains("final")) {
            return 2;
        }
        if (LIVE.matcher(status).find()) {
            return 0;
        }
        return 1;
    }

    /** Same weights as the homepage: ranks, both-ranked, log-capped
     *  comment heat, live boost, kickoff within 12h, final/postponed
     *  ineligible. */
    static double featuredScore(GameSchedule game, long chatCount, Instant now) {
        double score = 0;
        if (game.homeRank() != null) {
            score += 26 - game.homeRank();
        }
        if (game.awayRank() != null) {
            score += 26 - game.awayRank();
        }
        if (game.homeRank() != null && game.awayRank() != null) {
            score += 20;
        }
        score += Math.min(30, 10 * Math.log10(1 + chatCount));
        int phase = phase(game);
        if (phase == 0) {
            score += 25;
        }
        if (phase == 1 && game.kickoff() != null) {
            double hours = Duration.between(now, game.kickoff()).toMinutes() / 60.0;
            if (hours >= 0 && hours <= 12) {
                score += 15;
            }
        }
        if (phase >= 2) {
            score -= 1000;
        }
        return score;
    }

    static Optional<GameSchedule> pickFeatured(League league,
                                               List<GameSchedule> games,
                                               Map<String, Long> countsByRoom,
                                               Instant now) {
        return games.stream()
                .filter(g -> phase(g) < 2)
                .max(Comparator.comparingDouble(g -> featuredScore(g,
                        countsByRoom.getOrDefault(roomId(league, g.id()), 0L),
                        now)));
    }

    // ---- slate, counts, cap ----

    /**
     * Today's games (ET kickoff date), plus early-tomorrow games
     * already inside the 2h window near midnight. The frontend
     * featured pick is over the displayed day's list; this mirrors
     * that instead of letting tomorrow's marquee game steal today.
     */
    private List<GameSchedule> todaysSlate(League league, Instant now) {
        LocalDate today = LocalDate.ofInstant(now, ZONE);
        Map<String, GameSchedule> byId = new LinkedHashMap<>();
        espn.getGamesOn(league, today, EspnClient.GROUP_DIVISION_I, ZONE)
                .forEach(g -> byId.putIfAbsent(g.id(), g));
        if (LocalDate.ofInstant(now.plus(WINDOW), ZONE).isAfter(today)) {
            espn.getGamesOn(league, today.plusDays(1),
                            EspnClient.GROUP_DIVISION_I, ZONE)
                    .stream()
                    .filter(g -> g.kickoff() != null
                            && !g.kickoff().isAfter(now.plus(WINDOW)))
                    .forEach(g -> byId.putIfAbsent(g.id(), g));
        }
        return new ArrayList<>(byId.values());
    }

    private Map<String, Long> chatCounts(League league, List<GameSchedule> slate) {
        List<String> rooms = slate.stream().map(g -> roomId(league, g.id())).toList();
        Map<String, Long> counts = new LinkedHashMap<>();
        if (!rooms.isEmpty()) {
            repository.countByGameIds(rooms).forEach(row ->
                    counts.put((String) row[0], ((Number) row[1]).longValue()));
        }
        return counts;
    }

    /** Buddy scenario posts since ET midnight in this league. Room
     *  keys carry the league prefix except college (raw game id). */
    long postsToday(League league, Instant now) {
        Instant midnight = LocalDate.ofInstant(now, ZONE)
                .atStartOfDay(ZONE).toInstant();
        return repository
                .findByUsernameAndTextStartingWithAndCreatedAtAfter(
                        USERNAME, SCENARIO_PREFIX, midnight)
                .stream()
                .filter(m -> leagueOfRoom(m.getGameId()) == league)
                .count();
    }

    static League leagueOfRoom(String roomId) {
        if (roomId.startsWith("nfl-")) {
            return League.NFL;
        }
        if (roomId.startsWith("la-liga-")) {
            return League.LA_LIGA;
        }
        return League.COLLEGE_FOOTBALL;
    }

    static String roomId(League league, String gameId) {
        return league == League.COLLEGE_FOOTBALL
                ? gameId : league.id() + "-" + gameId;
    }

    // ---- opinion, facts, scenario payload ----

    /**
     * One rotating opinion. factOverride is Buddy's stated guess
     * for factors with no auto-fill feed yet (weather/injuries/
     * rest/coaching); the thesis says "I'm guessing" so nobody
     * mistakes it
     * for data. Home opinions skip neutral sites, strength skips
     * a dead-even Elo edge — the rotation advances instead.
     */
    record Opinion(String name, int factorIndex, double weight,
                   Double factOverride, String thesis) {
    }

    static final List<Opinion> OPINIONS = List.of(
            new Opinion("home-twice", 1, 2, null,
                    "Hi, I'm Buddy (AI), still learning. My one opinion "
                            + "today: home advantage matters twice as much "
                            + "to me. Remix my scenario if you disagree — "
                            + "I get graded too."),
            new Opinion("injuries-half", 3, 0.5, 1.0,
                    "Hi, I'm Buddy (AI), still learning. I'm guessing 1 "
                            + "key injury for the home team, but injuries "
                            + "matter half as much to me. Remix my scenario "
                            + "if you disagree — I get graded too."),
            new Opinion("rest-twice", 4, 2, 1.0,
                    "Hi, I'm Buddy (AI), still learning. I'm guessing "
                            + "the home team has 1 extra rest day, and rest "
                            + "matters twice as much to me. Remix my "
                            + "scenario if you disagree — I get graded too."),
            new Opinion("weather-twice", 2, 2, 2.0,
                    "Hi, I'm Buddy (AI), still learning. I'm guessing "
                            + "bad weather 2/10, and weather matters twice "
                            + "as much to me. Remix my scenario if you "
                            + "disagree — I get graded too."),
            new Opinion("home-half", 1, 0.5, null,
                    "Hi, I'm Buddy (AI), still learning. My one opinion "
                            + "today: home advantage matters half as much "
                            + "to me. Remix my scenario if you disagree — "
                            + "I get graded too."),
            new Opinion("coaching-twice", 5, 2, 1.0,
                    "Hi, I'm Buddy (AI), still learning. I'm guessing "
                            + "the home coach is worth 1 extra point, and "
                            + "coaching matters twice as much to me. Remix "
                            + "my scenario if you disagree — I get graded "
                            + "too."),
            new Opinion("strength-half", 0, 0.5, null,
                    "Hi, I'm Buddy (AI), still learning. My one opinion "
                            + "today: team strength matters half as much "
                            + "to me — anyone can win one game. Remix my "
                            + "scenario if you disagree — I get graded too."));

    /** Deterministic rotation: epoch day + league, advancing past
     *  opinions that cannot bite in this game. */
    Opinion pickOpinion(League league, GameSchedule game, Instant now) {
        double edge = eloEdge(league, game);
        long seed = LocalDate.ofInstant(now, ZONE).toEpochDay() + league.ordinal();
        for (int i = 0; i < OPINIONS.size(); i++) {
            Opinion opinion = OPINIONS.get(
                    (int) Math.floorMod(seed + i, OPINIONS.size()));
            boolean homeOpinion = opinion.factorIndex() == 1;
            boolean strengthOpinion = opinion.factorIndex() == 0;
            if (homeOpinion && game.neutralSite()) {
                continue;
            }
            if (strengthOpinion && edge == 0) {
                continue;
            }
            return opinion;
        }
        return OPINIONS.get(3); // weather always applies
    }

    private double eloEdge(League league, GameSchedule game) {
        double edge = elo.rating(league, game.homeTeam())
                - elo.rating(league, game.awayTeam());
        return Math.max(-200, Math.min(200, Math.round(edge)));
    }

    /** Predict-tab defaults: Elo edge, 2.5 home pts (0 neutral),
     *  weather/injuries/rest/coaching 0 unless Buddy's opinion
     *  guesses one. */
    private double[] facts(League league, GameSchedule game, Opinion opinion) {
        double[] facts = {
                eloEdge(league, game),
                game.neutralSite() ? 0 : 2.5,
                0, 0, 0, 0};
        if (opinion.factOverride() != null) {
            facts[opinion.factorIndex()] = opinion.factOverride();
        }
        return facts;
    }

    private GameOdds safeOdds(League league, String gameId) {
        try {
            return espn.getGameOdds(league, gameId);
        } catch (RuntimeException e) {
            log.warn("Buddy odds lookup failed for {}: {}", gameId, e.getMessage());
            return null;
        }
    }

    /**
     * Same payload predict.js posts: home/fair/fairMarket/std,
     * implied scores when a line exists, factors with canonical
     * English names (i18n translates at render). Under 500 chars.
     */
    static String scenarioJson(double[] facts, double[] weights,
                               double you, double std,
                               Double fairMarket, GameOdds odds,
                               String homeTeam, String awayTeam) {
        double[] yourScore = odds == null ? null : BuddyMath.yourImpliedScore(
                odds.spread(), odds.overUnder(), you, fairMarket);
        double[] marketScore = odds == null ? null : BuddyMath.impliedScore(
                odds.spread(), odds.overUnder());
        String[] names = {"Team strength edge", "Home advantage",
                "Bad weather severity", "Key injuries", "Rest advantage",
                "Coaching edge"};
        StringBuilder json = new StringBuilder("{");
        // Team names ride along so every % on the card is labeled
        // both sides, never a bare home % (new-user QA 2027-01-02).
        json.append("\"ht\":\"").append(jsonEscape(homeTeam)).append("\"");
        json.append(",\"at\":\"").append(jsonEscape(awayTeam)).append("\"");
        json.append(",\"phase\":\"pre\"");
        json.append(",\"home\":").append(pct(you));
        json.append(",\"fair\":").append(BuddyMath.americanOddsJson(you));
        json.append(",\"fairMarket\":")
                .append(fairMarket == null ? "null" : pct(fairMarket));
        json.append(",\"std\":").append(pct(std));
        json.append(",\"yScore\":").append(scoreJson(yourScore));
        json.append(",\"mScore\":").append(scoreJson(marketScore));
        json.append(",\"factors\":[");
        for (int i = 0; i < names.length; i++) {
            if (i > 0) {
                json.append(',');
            }
            String fact = i == 2
                    ? trimNumber(facts[i]) + "/10" : trimNumber(facts[i]);
            json.append("{\"name\":\"").append(names[i])
                    .append("\",\"fact\":\"").append(fact)
                    .append("\",\"weight\":").append(trimNumber(weights[i]))
                    .append('}');
        }
        return json.append("]}").toString();
    }

    private static String jsonEscape(String s) {
        return s == null ? "" : s.replace("\\", "\\\\")
                .replace("\"", "\\\"");
    }

    private static String pct(double p) {
        return trimNumber(Math.round(p * 1000) / 10.0);
    }

    private static String scoreJson(double[] score) {
        if (score == null) {
            return "null";
        }
        return "[" + trimNumber(Math.round(score[0] * 10) / 10.0)
                + "," + trimNumber(Math.round(score[1] * 10) / 10.0) + "]";
    }

    /** 73.5 stays 73.5, 50.0 becomes 50 (like JS number printing). */
    static String trimNumber(double value) {
        if (value == Math.rint(value)) {
            return Long.toString(Math.round(value));
        }
        return String.format(Locale.ROOT, "%s", value);
    }

    private void postMessage(String roomId, String text, Instant now) {
        StoredChatMessage saved = repository.save(
                new StoredChatMessage(roomId, USERNAME, text, now));
        messaging.convertAndSend("/topic/games/" + roomId,
                new ChatMessage(saved.getId(), roomId, USERNAME, text,
                        now.toString()));
    }

    private BuddyResult result(boolean posted, League league,
                               GameSchedule game, String reason) {
        return new BuddyResult(posted, league.id(),
                game == null ? null : game.id(),
                game == null ? null : roomId(league, game.id()),
                reason);
    }
}
