package com.betbuddy.chat.league;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class LeagueTest {

    @Test
    void mapsIdsToEspnPaths() {
        assertThat(League.fromId("college-football").path())
                .isEqualTo("/football/college-football");
        assertThat(League.fromId("nfl").path()).isEqualTo("/football/nfl");
        assertThat(League.fromId("la-liga").path()).isEqualTo("/soccer/esp.1");
    }

    @Test
    void unknownIdFallsBackToCollegeFootball() {
        assertThat(League.fromId("cricket")).isEqualTo(League.COLLEGE_FOOTBALL);
        assertThat(League.fromId(null)).isEqualTo(League.COLLEGE_FOOTBALL);
    }

    @Test
    void onlyLaLigaIsSoccer() {
        assertThat(League.LA_LIGA.isSoccer()).isTrue();
        assertThat(League.NFL.isSoccer()).isFalse();
        assertThat(League.COLLEGE_FOOTBALL.isSoccer()).isFalse();
    }
}
