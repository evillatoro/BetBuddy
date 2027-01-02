package com.betbuddy.chat.espn;

import com.betbuddy.chat.gamechat.GameSchedule;
import com.betbuddy.chat.gamechat.GameOdds;
import com.betbuddy.chat.espn.NextGames;
import com.betbuddy.chat.league.League;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Web-layer slice test: routing + JSON shape, client mocked. */
class EspnDataControllerTest {

    private EspnClient client;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        client = mock(EspnClient.class);
        mockMvc = MockMvcBuilders
                .standaloneSetup(new EspnDataController(client))
                .build();
    }

    @Test
    void scheduleDefaultsToCollegeFootball() throws Exception {
        when(client.getGamesOn(League.COLLEGE_FOOTBALL, LocalDate.of(2027, 1, 1), 90,
                        ZoneId.of("America/New_York")))
                .thenReturn(List.of(new GameSchedule("1", "BYU vs UGA", "BYU vs UGA",
                        Instant.parse("2027-01-01T21:00:00Z"), "Scheduled",
                        "Georgia Bulldogs", "BYU Cougars", "0", "0",
                        "Mercedes-Benz Stadium", "Atlanta", "GA", true)));

        mockMvc.perform(get("/api/espn-data/schedule").param("date", "2027-01-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].homeTeam").value("Georgia Bulldogs"))
                .andExpect(jsonPath("$[0].neutralSite").value(true));
    }

    @Test
    void schedulePassesLeagueThrough() throws Exception {
        when(client.getGamesOn(League.LA_LIGA, LocalDate.of(2027, 1, 2), 90,
                        ZoneId.of("America/New_York")))
                .thenReturn(List.of());

        mockMvc.perform(get("/api/espn-data/schedule")
                        .param("date", "2027-01-02").param("league", "la-liga"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());

        verify(client).getGamesOn(League.LA_LIGA, LocalDate.of(2027, 1, 2), 90,
                ZoneId.of("America/New_York"));
    }

    @Test
    void oddsEndpointReturnsMarketLine() throws Exception {
        when(client.getGameOdds(League.COLLEGE_FOOTBALL, "401874429"))
                .thenReturn(new GameOdds("401874429", "DraftKings", "UGA -7.5",
                        -7.5, 52.5, -290, 235, null));

        mockMvc.perform(get("/api/espn-data/games/401874429/odds"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider").value("DraftKings"))
                .andExpect(jsonPath("$.homeMoneyline").value(-290));

        verify(client).getGameOdds(League.COLLEGE_FOOTBALL, "401874429");
    }

    @Test
    void nextGamesUsesBrowserLocalDate() throws Exception {
        // Regression: server UTC date skipped tonight's games after
        // 7pm ET; the browser now sends its local date.
        when(client.getNextGames(League.COLLEGE_FOOTBALL,
                LocalDate.of(2026, 12, 31), 90, 30,
                ZoneId.of("America/New_York")))
                .thenReturn(new NextGames(LocalDate.of(2026, 12, 31), List.of()));

        mockMvc.perform(get("/api/espn-data/schedule/next")
                        .param("date", "2026-12-31"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.date").value("2026-12-31"));

        verify(client).getNextGames(League.COLLEGE_FOOTBALL,
                LocalDate.of(2026, 12, 31), 90, 30,
                ZoneId.of("America/New_York"));
    }

    @Test
    void searchEndpointPassesQueryLeagueAndDate() throws Exception {
        when(client.searchUpcomingGames(League.COLLEGE_FOOTBALL, "uga",
                LocalDate.of(2027, 1, 1), 30)).thenReturn(List.of());

        mockMvc.perform(get("/api/espn-data/schedule/search")
                        .param("q", "uga").param("date", "2027-01-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isEmpty());

        verify(client).searchUpcomingGames(League.COLLEGE_FOOTBALL, "uga",
                LocalDate.of(2027, 1, 1), 30);
    }
}
