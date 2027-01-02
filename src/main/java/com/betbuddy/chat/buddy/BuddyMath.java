package com.betbuddy.chat.buddy;

/**
 * Server-side mirror of js/predict-math.js, so Buddy's posted
 * scenario prices beliefs exactly like the Predict tab does.
 * Coefficients must stay in sync with predictProb there:
 * elo = edge*w0 + homePts*25*w1 - injuries*18*w3 + rest*6*w4
 * + coaching*20*w5 (index 5 appended; old 5-factor arrays
 * still work, missing coaching counts as 0 / weight 1),
 * p = 1 / (1 + 10^(-elo/400)), weather pulls p toward 50%.
 * Parity is pinned by BuddyServiceTest against values computed
 * from the JS formulas.
 */
public final class BuddyMath {

    private BuddyMath() {
    }

    public static double predictProb(double[] facts, double[] w) {
        double elo = fact(facts, 0) * weight(w, 0)
                + fact(facts, 1) * 25 * weight(w, 1)
                - fact(facts, 3) * 18 * weight(w, 3)
                + fact(facts, 4) * 6 * weight(w, 4)
                + fact(facts, 5) * 20 * weight(w, 5);
        double p = 1 / (1 + Math.pow(10, -elo / 400));
        double weatherPull = Math.min(
                Math.max(fact(facts, 2) * weight(w, 2) / 40, 0), 0.45);
        p = p + (0.5 - p) * weatherPull;
        return Double.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0.5;
    }

    private static double fact(double[] facts, int i) {
        return facts != null && i < facts.length
                && Double.isFinite(facts[i]) ? facts[i] : 0;
    }

    private static double weight(double[] w, int i) {
        return w != null && i < w.length
                && Double.isFinite(w[i]) ? w[i] : 1;
    }

    /**
     * Fair American odds as JSON: a number when negative (-278),
     * a quoted string when positive ("+142"), matching what
     * JSON.stringify produces from predict.js americanOdds().
     */
    public static String americanOddsJson(double p) {
        double prob = Math.min(0.9999, Math.max(0.0001, p));
        if (prob >= 0.5) {
            return Long.toString(Math.round(-100 * prob / (1 - prob)));
        }
        return "\"+" + Math.round(100 * (1 - prob) / prob) + "\"";
    }

    /** Raw implied probability from American odds, or null. */
    public static Double impliedProb(Integer odds) {
        if (odds == null || odds == 0) {
            return null;
        }
        return odds < 0
                ? (-(double) odds) / (-odds + 100)
                : 100.0 / (odds + 100);
    }

    /**
     * Fair (no-vig) home probability: home raw / total raw.
     * Without away odds there is no vig to strip, so fall back
     * to the raw home % (same as predict-math.js).
     */
    public static Double noVigProb(Integer homeOdds, Integer awayOdds,
                                   Integer drawOdds) {
        Double home = impliedProb(homeOdds);
        if (home == null) {
            return null;
        }
        Double away = impliedProb(awayOdds);
        if (away == null) {
            return home;
        }
        Double draw = impliedProb(drawOdds);
        return home / (home + away + (draw == null ? 0 : draw));
    }

    /** Market implied score {home, away} from spread + total. */
    public static double[] impliedScore(Double spread, Double total) {
        if (spread == null || total == null) {
            return null;
        }
        double margin = -spread;
        if (!Double.isFinite(margin) || !Double.isFinite(total)
                || total <= 0 || Math.abs(margin) > total) {
            return null;
        }
        return new double[]{(total + margin) / 2, (total - margin) / 2};
    }

    /** Buddy's implied score: same total, margin moved by belief. */
    public static double[] yourImpliedScore(Double spread, Double total,
                                            double you, Double fair) {
        double[] market = impliedScore(spread, total);
        if (market == null || !Double.isFinite(you)) {
            return null;
        }
        double marketMargin = market[0] - market[1];
        double zFair = fair == null ? 0 : normInv(fair);
        double margin = Math.abs(zFair) >= 0.1
                ? marketMargin * normInv(you) / zFair
                : (total <= 10 ? 1.35 : 13.5) * normInv(you);
        double clamped = Math.min(total, Math.max(-total, margin));
        return new double[]{(total + clamped) / 2, (total - clamped) / 2};
    }

    /** Inverse normal CDF (Acklam), same as predict-math.js. */
    public static double normInv(double p) {
        double prob = Math.min(0.99, Math.max(0.01, p));
        double[] a = {-3.969683028665376e+01, 2.209460984245205e+02,
                -2.759285984469534e+02, 1.383577518672690e+02,
                -3.066479806614716e+01, 2.506628277459239e+00};
        double[] b = {-5.447609879822406e+01, 1.615858368580409e+02,
                -1.556989798598866e+02, 6.680131188771972e+01,
                -1.328068155288572e+01};
        double[] c = {-7.784894002430293e-03, -3.223964580411365e-01,
                -2.400758277161838e+00, -2.549732539343734e+00,
                4.374664141464968e+00, 2.938163982698783e+00};
        double[] d = {7.784695709041462e-03, 3.224671290700398e-01,
                2.445134137142996e+00, 3.754408661907416e+00};
        double plow = 0.02425;
        double q;
        double r;
        if (prob < plow) {
            q = Math.sqrt(-2 * Math.log(prob));
            return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
                    / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
        }
        if (prob > 1 - plow) {
            q = Math.sqrt(-2 * Math.log(1 - prob));
            return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
                    / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
        }
        q = prob - 0.5;
        r = q * q;
        return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
                / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    }
}
