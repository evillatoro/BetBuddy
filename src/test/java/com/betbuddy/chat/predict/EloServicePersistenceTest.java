package com.betbuddy.chat.predict;

import com.betbuddy.chat.espn.EspnClient;
import com.betbuddy.chat.league.League;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class EloServicePersistenceTest {

    @Test
    void loadsPersistedRatingsIntoCache() {
        EspnClient client = mock(EspnClient.class);
        EloRatingRepository repository = mock(EloRatingRepository.class);
        when(repository.findByLeague("COLLEGE_FOOTBALL")).thenReturn(List.of(
                new EloRating("COLLEGE_FOOTBALL", "Georgia Bulldogs",
                        1591.0, 13, Instant.now())));
        when(repository.findByLeague("NFL")).thenReturn(List.of());
        when(repository.findByLeague("LA_LIGA")).thenReturn(List.of());

        EloService service = new EloService(client, repository);
        service.loadPersisted();

        assertEquals(1591.0,
                service.rating(League.COLLEGE_FOOTBALL, "Georgia Bulldogs"));
        assertEquals(13,
                service.gamesCounted(League.COLLEGE_FOOTBALL,
                        "Georgia Bulldogs"));
    }
}
