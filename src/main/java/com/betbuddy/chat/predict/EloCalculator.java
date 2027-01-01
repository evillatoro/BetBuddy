package com.betbuddy.chat.predict;

/**
 * Pure Elo math, no I/O, so it is trivially unit-testable.
 * Standard logistic model: 400-point edge = ~91% win probability.
 */
public final class EloCalculator {

    public static final double DEFAULT_RATING = 1500.0;
    /** How fast ratings move after each game. */
    public static final double K_FACTOR = 20.0;
    /** Home-field advantage in Elo points (~2.5 points in football). */
    public static final double HOME_ADVANTAGE = 65.0;

    private EloCalculator() {
    }

    /** Probability the home team wins, given both ratings. */
    public static double homeWinProbability(double homeRating, double awayRating) {
        double edge = (homeRating + HOME_ADVANTAGE) - awayRating;
        return 1.0 / (1.0 + Math.pow(10.0, -edge / 400.0));
    }

    /**
     * New ratings after a result. score is 1.0 home win, 0.5 draw,
     * 0.0 away win. Returns {newHome, newAway}; zero-sum.
     */
    public static double[] update(double homeRating, double awayRating, double score) {
        return update(homeRating, awayRating, score, 0, K_FACTOR);
    }

    /**
     * Margin-aware update: bigger wins move ratings more, log-capped
     * so blowouts (and college OT possession scoring) cannot explode
     * ratings. margin 1 -> ~1.17x, 7 -> ~1.52x, 21 -> ~1.76x, cap 2x.
     * k lets short seasons (college) move faster than long ones.
     */
    public static double[] update(double homeRating, double awayRating,
                                  double score, int margin, double k) {
        double expected = homeWinProbability(homeRating, awayRating);
        double multiplier = Math.min(2.0,
                1.0 + 0.25 * Math.log1p(Math.max(0, margin)));
        double delta = k * multiplier * (score - expected);
        return new double[]{homeRating + delta, awayRating - delta};
    }
}
