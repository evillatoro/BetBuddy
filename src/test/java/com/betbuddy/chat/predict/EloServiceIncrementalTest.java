package com.betbuddy.chat.predict;

import com.betbuddy.chat.espn.EspnClient;
import com.betbuddy.chat.gamechat.GameSchedule;
import com.betbuddy.chat.league.League;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class EloServiceIncrementalTest {

    @Test
    void incrementalRefreshOnlyReplaysRecentDays() {
        EspnClient client = mock(EspnClient.class);
        EloRatingRepository repository = mock(EloRatingRepository.class);
        Instant builtAt = Instant.now().minus(1, ChronoUnit.DAYS);
        when(repository.findByLeague("COLLEGE_FOOTBALL")).thenReturn(List.of(
                new EloRating("COLLEGE_FOOTBALL", "Georgia Bulldogs",
                        1800.0, 13, builtAt),
                new EloRating("COLLEGE_FOOTBALL", "BYU Cougars",
                        1700.0, 13, builtAt)));
        when(repository.findByLeague("NFL")).thenReturn(List.of());
        when(repository.findByLeague("LA_LIGA")).thenReturn(List.of());
        when(client.getGamesOn(any(), any(), anyInt()))
                .thenReturn(List.of());
        GameSchedule finalGame = new GameSchedule("1", "BYU at Georgia",
                "BYU @ UGA", Instant.now(), "Final",
                "Georgia Bulldogs", "BYU Cougars", "35", "14",
                null, null, null, true);
        when(client.getGamesOn(eq(League.COLLEGE_FOOTBALL),
                eq(LocalDate.now().minusDays(1)), anyInt()))
                .thenReturn(List.of(finalGame));

        EloService service = new EloService(client, repository);
        service.loadPersisted();
        service.refreshAll();

        assertTrue(service.rating(League.COLLEGE_FOOTBALL,
                "Georgia Bulldogs") > 1800.0);
        assertEquals(14, service.gamesCounted(
                League.COLLEGE_FOOTBALL, "Georgia Bulldogs"));
        // Incremental: a couple of day-queries, not 240.
        verify(client, times(1)).getGamesOn(
                eq(League.COLLEGE_FOOTBALL), any(), anyInt());
    }
}
