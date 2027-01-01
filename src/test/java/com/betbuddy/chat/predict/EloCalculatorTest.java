package com.betbuddy.chat.predict;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

class EloCalculatorTest {

    @Test
    void equalTeamsFavorHome() {
        assertThat(EloCalculator.homeWinProbability(1500, 1500))
                .isGreaterThan(0.5)
                .isCloseTo(0.59, within(0.01));
    }

    @Test
    void bigEdgeIsNearCertain() {
        assertThat(EloCalculator.homeWinProbability(1900, 1500))
                .isGreaterThan(0.90);
    }

    @Test
    void upsetMovesRatingsMoreThanExpectedWin() {
        double[] expected = EloCalculator.update(1700, 1500, 1.0);
        double[] upset = EloCalculator.update(1700, 1500, 0.0);
        assertThat(Math.abs(upset[0] - 1700))
                .isGreaterThan(Math.abs(expected[0] - 1700));
    }

    @Test
    void updateIsZeroSum() {
        double[] result = EloCalculator.update(1600, 1450, 1.0);
        assertThat(result[0] + result[1]).isCloseTo(3050.0, within(0.001));
    }

    @Test
    void blowoutMovesMoreThanNarrowWin() {
        double[] narrow = EloCalculator.update(1500, 1500, 1.0, 1, 20.0);
        double[] blowout = EloCalculator.update(1500, 1500, 1.0, 35, 20.0);
        assertThat(blowout[0]).isGreaterThan(narrow[0]);
    }

    @Test
    void marginMultiplierIsCapped() {
        double[] huge = EloCalculator.update(1500, 1500, 1.0, 200, 20.0);
        double[] capped = EloCalculator.update(1500, 1500, 1.0, 60, 20.0);
        assertThat(huge[0]).isCloseTo(capped[0], within(1.0));
    }

    @Test
    void higherKMovesFaster() {
        double[] slow = EloCalculator.update(1500, 1500, 1.0, 7, 20.0);
        double[] fast = EloCalculator.update(1500, 1500, 1.0, 7, 35.0);
        assertThat(fast[0]).isGreaterThan(slow[0]);
    }

    @Test
    void drawBetweenEqualsBarelyMoves() {
        double[] result = EloCalculator.update(1500, 1500, 0.5);
        // Home was favored, so a draw costs home a little.
        assertThat(result[0]).isLessThan(1500);
        assertThat(result[0]).isGreaterThan(1495);
    }
}
