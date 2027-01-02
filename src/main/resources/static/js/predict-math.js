// Pure prediction math: no DOM, no state, no i18n. Extracted from
// chat.js so the formulas can be unit-tested by direct import
// (tests/logic.test.mjs) instead of extracted/eval'd out of the
// page script. chat.js owns all UI/state and passes facts/weights
// in. weightPhrase stays in chat.js: it renders EN/ES strings via
// i18n t(), so it is presentation, not math.

export function predictProb(facts, w) {
  const fact = (i) => Number.isFinite(facts?.[i]) ? facts[i] : 0;
  const weight = (i) => Number.isFinite(w?.[i]) ? w[i] : 1;
  // Coaching edge (index 5, appended so old 5-factor scenarios
  // still parse): ~20 Elo per point, home perspective.
  const elo = fact(0) * weight(0) + fact(1) * 25 * weight(1)
  - fact(3) * 18 * weight(3) + fact(4) * 6 * weight(4)
  + fact(5) * 20 * weight(5);
  let p = 1 / (1 + Math.pow(10, -elo / 400));
  p = p + (0.5 - p) * Math.min(Math.max(fact(2) * weight(2) / 40, 0), 0.45);
  return Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0.5;
}
export function americanOdds(p) {
  const prob = Math.min(0.9999, Math.max(0.0001, Number(p) || 0.5));
  return prob >= 0.5
    ? Math.round(-100 * prob / (1 - prob))
    : "+" + Math.round(100 * (1 - prob) / prob);
}
export function impliedProb(odds) {
  const value = Number(odds);
  if (!Number.isFinite(value) || value === 0) return null;
  return value < 0 ? (-value) / (-value + 100) : 100 / (value + 100);
}
// Fair (no-vig) home probability: raw implied %s for every outcome
// add to more than 100% because of the bookmaker's cut, so divide
// the home raw % by the total. Georgia -900 (90.0% raw) vs BYU
// +600 (14.3% raw) -> 90 / 104.3 = 86.3% fair. Draw odds join the
// total for soccer when present. Without away odds there is no
// vig to strip, so fall back to the raw home % (the UI labels it
// "raw only" so nobody mistakes it for the fair number).
export function noVigProb(homeOdds, awayOdds, drawOdds) {
  const home = impliedProb(homeOdds);
  if (home == null) return null;
  const away = impliedProb(awayOdds);
  if (away == null) return home;
  const draw = impliedProb(drawOdds);
  return home / (home + away + (draw ?? 0));
}

// Implied (raw) score from spread + total. ESPN's spread is from
// the home team's perspective: negative = home favored by that
// margin, total = expected combined points. Splitting the total
// by the margin gives each team's implied score: spread -14,
// total 54 -> home (54 + 14) / 2 = 34, away (54 - 14) / 2 = 20.
// Null when the line is missing or impossible (|spread| > total
// would give a negative score), so the UI just hides the line.
export function impliedScore(spread, total) {
  if (spread == null || spread === "" || total == null || total === "") {
    return null;
  }
  const margin = -Number(spread);
  const combined = Number(total);
  if (!Number.isFinite(margin) || !Number.isFinite(combined)
      || combined <= 0 || Math.abs(margin) > combined) return null;
  return { home: (combined + margin) / 2, away: (combined - margin) / 2 };
}
// Inverse normal CDF (Acklam's approximation): win % -> how many
// standard deviations of margin it implies. 50% -> 0, 86.3% -> ~1.1.
export function normInv(p) {
  const prob = Math.min(0.99, Math.max(0.01, Number(p) || 0.5));
  const a = [-3.969683028665376e+01, 2.209460984245205e+02,
    -2.759285984469534e+02, 1.383577518672690e+02,
    -3.066479806614716e+01, 2.506628277459239e+00];
  const b = [-5.447609879822406e+01, 1.615858368580409e+02,
    -1.556989798598866e+02, 6.680131188771972e+01,
    -1.328068155288572e+01];
  const c = [-7.784894002430293e-03, -3.223964580411365e-01,
    -2.400758277161838e+00, -2.549732539343734e+00,
    4.374664141464968e+00, 2.938163982698783e+00];
  const d = [7.784695709041462e-03, 3.224671290700398e-01,
    2.445134137142996e+00, 3.754408661907416e+00];
  const plow = 0.02425;
  let q, r;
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
// Your implied score: same total as the market (same scoring
// environment), margin moved by your belief. Scaling the market
// margin by normInv(you) / normInv(fair market) means agreeing
// with the market reproduces its score exactly, and a smaller
// home % pulls the score closer: you 73.5% vs fair 86.3% on
// -14 / 54 -> margin ~8 -> 31-23 vs market 34-20. Near a coin
// flip the ratio is unstable (and the spread is ~0 anyway), so
// fall back to a typical margin spread: ~13.5 pts football,
// ~1.35 goals soccer (small totals).
export function yourImpliedScore(spread, total, you, fair) {
  const market = impliedScore(spread, total);
  if (!market || !Number.isFinite(Number(you))) return null;
  const combined = Number(total);
  const marketMargin = market.home - market.away;
  const zFair = fair == null ? 0 : normInv(fair);
  const margin = Math.abs(zFair) >= 0.1
    ? marketMargin * normInv(you) / zFair
    : (combined <= 10 ? 1.35 : 13.5) * normInv(you);
  const clamped = Math.min(combined, Math.max(-combined, margin));
  return { home: (combined + clamped) / 2, away: (combined - clamped) / 2 };
}
// Whole points for football, one decimal for soccer totals where
// rounding to integers would erase the difference (2.5-1.0).
export function formatScore(score, total) {
  if (!score || !Number.isFinite(score.home) || !Number.isFinite(score.away)) {
    return "";
  }
  const digits = Number(total) <= 10 ? 1 : 0;
  return score.home.toFixed(digits) + "–" + score.away.toFixed(digits);
}


export function brier(probPct, outcome) {
  if (probPct == null || !Number.isFinite(Number(probPct))) return null;
  const p = probPct / 100;
  return (p - outcome) ** 2;
}
