package com.betbuddy.chat.buddy;

import com.betbuddy.chat.chat.ChatMessageRepository;
import com.betbuddy.chat.chat.StoredChatMessage;
import com.betbuddy.chat.espn.EspnClient;
import com.betbuddy.chat.gamechat.GameOdds;
import com.betbuddy.chat.gamechat.GameSchedule;
import com.betbuddy.chat.league.League;
import com.betbuddy.chat.predict.EloService;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class BuddyServiceTest {

    private static final ZoneId ET = ZoneId.of("America/New_York");
    // Sat 2027-01-02 14:00 ET, two hours before a 16:00 kickoff.
    private static final Instant NOW =
            LocalDate.of(2027, 1, 2).atTime(14, 0).atZone(ET).toInstant();

    private final EspnClient espn = mock(EspnClient.class);
    private final EloService elo = mock(EloService.class);
    private final ChatMessageRepository repo = mock(ChatMessageRepository.class);
    private final SimpMessagingTemplate messaging = mock(SimpMessagingTemplate.class);
    private final BuddyService buddy =
            new BuddyService(espn, elo, repo, messaging, true);

    private static GameSchedule game(String id, Instant kickoff, String status,
                                     Integer homeRank, Integer awayRank,
                                     boolean neutral) {
        return new GameSchedule(id, "Away at Home", "AWY @ HOM", kickoff,
                status, "Home Team", "Away Team", "0", "0",
                "Stadium", "City", "ST", neutral,
                null, null, null, null, homeRank, awayRank, "HOM", "AWY",
                false);
    }

    private void slate(GameSchedule... games) {
        when(espn.getGamesOn(eq(League.COLLEGE_FOOTBALL), any(LocalDate.class),
                anyInt(), eq(ET))).thenReturn(List.of(games));
        when(repo.countByGameIds(anyList())).thenReturn(List.of());
        when(repo.findByUsernameAndTextStartingWithAndCreatedAtAfter(
                eq(BuddyService.USERNAME), eq(BuddyService.SCENARIO_PREFIX),
                any(Instant.class))).thenReturn(List.of());
        when(elo.rating(any(), eq("Home Team"))).thenReturn(1615.0);
        when(elo.rating(any(), eq("Away Team"))).thenReturn(1500.0);
        when(espn.getGameOdds(any(), any())).thenReturn(new GameOdds(
                "401", "DraftKings", "HOME -6.5", -6.5, 43.5, -312, 253, null));
        when(repo.save(any(StoredChatMessage.class)))
                .thenAnswer(inv -> inv.getArgument(0));
    }

    @Test
    void mathParityWithPredictJs() {
        // Values from js/predict-math.js predictProb/noVigProb.
        assertThat(BuddyMath.predictProb(
                new double[]{115, 2.5, 0, 0, 0}, new double[]{1, 1, 1, 1, 1}))
                .isCloseTo(0.7353176461161302, within(1e-12));
        assertThat(BuddyMath.predictProb(
                new double[]{115, 2.5, 0, 0, 0}, new double[]{1, 2, 1, 1, 1}))
                .isCloseTo(0.7992399910868982, within(1e-12));
        assertThat(BuddyMath.predictProb(
                new double[]{-40, 2.5, 0, 1, 1}, new double[]{1, 1, 1, 0.5, 2}))
                .isCloseTo(0.5366316975147021, within(1e-12));
        // Coaching edge parity: +1 pt = +20 Elo, -2 pts at 2x.
        assertThat(BuddyMath.predictProb(
                new double[]{0, 0, 0, 0, 0, 1},
                new double[]{1, 1, 1, 1, 1, 1}))
                .isCloseTo(0.5287505638922686, within(1e-12));
        assertThat(BuddyMath.predictProb(
                new double[]{0, 0, 0, 0, 0, -2},
                new double[]{1, 1, 1, 1, 1, 2}))
                .isCloseTo(0.3868631798468569, within(1e-12));
        // Old 5-factor arrays still work (coaching = 0).
        assertThat(BuddyMath.predictProb(
                new double[]{115, 2.5, 0, 0, 0},
                new double[]{1, 1, 1, 1, 1}))
                .isCloseTo(0.7353176461161302, within(1e-12));
        assertThat(BuddyMath.noVigProb(-900, 600, null))
                .isCloseTo(0.863013698630137, within(1e-12));
        assertThat(BuddyMath.noVigProb(142, -170, null))
                .isCloseTo(0.3962430290578221, within(1e-12));
        assertThat(BuddyMath.americanOddsJson(0.735)).isEqualTo("-277");
        assertThat(BuddyMath.americanOddsJson(0.396)).isEqualTo("\"+153\"");
    }

    @Test
    void featuredPickMirrorsHomepageScoring() {
        GameSchedule ranked = game("1", NOW.plusSeconds(3600),
                "Sat, January 2nd at 3:00 PM EST", 4, 5, false);
        GameSchedule unranked = game("2", NOW.plusSeconds(3600),
                "Sat, January 2nd at 3:00 PM EST", null, null, false);
        GameSchedule finalGame = game("3", NOW.minusSeconds(3600),
                "Final", 1, 2, false);
        var picked = BuddyService.pickFeatured(League.COLLEGE_FOOTBALL,
                List.of(unranked, finalGame, ranked), Map.of(), NOW);
        assertThat(picked).contains(ranked);

        // Comment heat is log-capped: a hot unranked room can tip a
        // close call but not bury a both-ranked marquee game.
        assertThat(BuddyService.featuredScore(unranked, 999, NOW))
                .isLessThan(BuddyService.featuredScore(ranked, 0, NOW));
    }

    @Test
    void postsThesisAndScenarioInWindow() {
        slate(game("401", NOW.plusSeconds(2 * 3600),
                "Sat, January 2nd at 4:00 PM EST", 4, 5, true));
        var result = buddy.maybePost(League.COLLEGE_FOOTBALL, NOW, false);
        assertThat(result.posted()).isTrue();
        assertThat(result.roomId()).isEqualTo("401");

        ArgumentCaptor<StoredChatMessage> saved =
                ArgumentCaptor.forClass(StoredChatMessage.class);
        verify(repo, times(2)).save(saved.capture());
        List<StoredChatMessage> messages = saved.getAllValues();
        assertThat(messages.get(0).getUsername()).isEqualTo("Buddy (AI)");
        assertThat(messages.get(0).getText()).contains("Buddy (AI)");
        String scenario = messages.get(1).getText();
        assertThat(scenario).startsWith(BuddyService.SCENARIO_PREFIX);
        assertThat(scenario.length()).isLessThan(500);
        // Neutral site: rotation must skip home opinions.
        assertThat(scenario).doesNotContain(
                "\"name\":\"Home advantage\",\"fact\":\"0\",\"weight\":2");
        // -312/+253: raw home 75.7%, no-vig fair 72.8%.
        assertThat(scenario).contains("\"fairMarket\":72.8");
        assertThat(scenario).contains("\"std\":");
        assertThat(scenario).contains("\"yScore\":");
        verify(messaging, times(2)).convertAndSend(
                eq("/topic/games/401"), any(Object.class));
    }

    @Test
    void outsideWindowDoesNotPostButForceDoes() {
        slate(game("401", NOW.plusSeconds(6 * 3600),
                "Sat, January 2nd at 8:00 PM EST", 4, 5, true));
        assertThat(buddy.maybePost(League.COLLEGE_FOOTBALL, NOW, false)
                .posted()).isFalse();
        verify(repo, never()).save(any());
        assertThat(buddy.maybePost(League.COLLEGE_FOOTBALL, NOW, true)
                .posted()).isTrue();
    }

    @Test
    void oncePerGameIsIdempotent() {
        slate(game("401", NOW.plusSeconds(3600),
                "Sat, January 2nd at 3:00 PM EST", 4, 5, true));
        when(repo.existsByGameIdAndUsernameAndTextStartingWith(
                "401", BuddyService.USERNAME, BuddyService.SCENARIO_PREFIX))
                .thenReturn(true);
        var result = buddy.maybePost(League.COLLEGE_FOOTBALL, NOW, true);
        assertThat(result.posted()).isFalse();
        assertThat(result.reason()).contains("already posted");
        verify(repo, never()).save(any());
    }

    @Test
    void dailyCapBlocksFourthPostInLeague() {
        slate(game("401", NOW.plusSeconds(3600),
                "Sat, January 2nd at 3:00 PM EST", 4, 5, true));
        List<StoredChatMessage> today = List.of(
                new StoredChatMessage("101", BuddyService.USERNAME,
                        BuddyService.SCENARIO_PREFIX + "{}", NOW),
                new StoredChatMessage("102", BuddyService.USERNAME,
                        BuddyService.SCENARIO_PREFIX + "{}", NOW),
                new StoredChatMessage("103", BuddyService.USERNAME,
                        BuddyService.SCENARIO_PREFIX + "{}", NOW),
                // Another league does not count toward college's cap.
                new StoredChatMessage("nfl-201", BuddyService.USERNAME,
                        BuddyService.SCENARIO_PREFIX + "{}", NOW));
        when(repo.findByUsernameAndTextStartingWithAndCreatedAtAfter(
                eq(BuddyService.USERNAME), eq(BuddyService.SCENARIO_PREFIX),
                any(Instant.class))).thenReturn(today);
        var result = buddy.maybePost(League.COLLEGE_FOOTBALL, NOW, false);
        assertThat(result.posted()).isFalse();
        assertThat(result.reason()).contains("daily cap");
        verify(repo, never()).save(any());
    }

    @Test
    void startedFeaturedGameDoesNotPost() {
        slate(game("401", NOW.minusSeconds(600), "5:00 - 1st Quarter",
                4, 5, true));
        assertThat(buddy.maybePost(League.COLLEGE_FOOTBALL, NOW, true)
                .posted()).isFalse();
        verify(repo, never()).save(any());
    }

    @Test
    void opinionRotationIsDeterministicAndSkipsNeutralHome() {
        GameSchedule neutral = game("401", NOW.plusSeconds(3600),
                "Sat, January 2nd at 3:00 PM EST", 4, 5, true);
        var first = buddy.pickOpinion(League.COLLEGE_FOOTBALL, neutral, NOW);
        var second = buddy.pickOpinion(League.COLLEGE_FOOTBALL, neutral, NOW);
        assertThat(first).isEqualTo(second);
        assertThat(first.factorIndex()).isNotEqualTo(1);
        assertThat(first.thesis()).contains("Remix my scenario");
    }

    @Test
    void scenarioJsonParsesLikePredictPayload() {
        String json = BuddyService.scenarioJson(
                new double[]{115, 0, 2, 0, 0, -1.5},
                new double[]{1, 1, 2, 1, 1, 2},
                0.71, 0.735, 0.396,
                new GameOdds("401", "DK", "AWAY -3", 3.0, 54.0,
                        142, -170, null),
                "Wake Forest Demon Deacons", "Texas Longhorns");
        assertThat(json).contains("\"ht\":\"Wake Forest Demon Deacons\"");
        assertThat(json).contains("\"at\":\"Texas Longhorns\"");
        assertThat(json).contains("\"home\":71");
        // Like predict.js americanOdds: negative fair odds are a
        // JSON number, positive are a "+153" string.
        assertThat(json).contains("\"fair\":-245");
        assertThat(json).contains("\"fairMarket\":39.6");
        assertThat(json).contains("\"std\":73.5");
        assertThat(json).contains(
                "{\"name\":\"Bad weather severity\",\"fact\":\"2/10\",\"weight\":2}");
        assertThat(json).contains(
                "{\"name\":\"Coaching edge\",\"fact\":\"-1.5\",\"weight\":2}");
        assertThat((BuddyService.SCENARIO_PREFIX + json).length())
                .isLessThan(500);
    }
}
