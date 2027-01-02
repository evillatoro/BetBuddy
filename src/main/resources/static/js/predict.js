import { t, translateOddsSource } from "./i18n.js";
import { predictProb, americanOdds, impliedProb, noVigProb,
  impliedScore, yourImpliedScore, formatScore }
  from "./predict-math.js";
import { SCENARIO_PREFIX, teamPercentages, scenarioCard } from "./scenario.js";

// Predict tab: facts x belief weights -> win probability, shown
// three ways (fair/no-vig market, standard model, your model).
// Market odds (home, away, and draw for soccer) auto-fill from
// ESPN pickcenter via the odds endpoint; the team-strength fact
// auto-fills from the Elo baseline.
//
// Extracted from chat.js as a native ES module. Page deps arrive
// explicitly; the only way back into chat is onPost(summary),
// fired by the post button, so there are no circular imports.
// Remix / "My scenario" state stays in chat.js and crosses this
// boundary only through getState()/setState(), which is also
// where future features plug in: a new factor is one
// PREDICT_FACTORS entry, saved weights load via setState, and
// live win probability would pass score/time into update().

export const PREDICT_FACTORS = [
  ["factorStrength", "Team strength edge", 0, -200, 200, 5, (v) => Math.abs(v)],
  ["factorHomeAdvantage", "Home advantage", 2.5, 0, 6, 0.5, (v) => v],
  ["factorWeather", "Bad weather severity", 0, 0, 10, 1, (v) => v + "/10"],
  ["factorInjuries", "Key injuries", 0, 0, 5, 1, (v) => v],
  ["factorRest", "Rest advantage", 0, -7, 7, 1, (v) => Math.abs(v)],
  ["factorCoaching", "Coaching edge", 0, -3, 3, 0.5, (v) => Math.abs(v)],
];


export function predictRow(parent, labelKey, value, min, max, step, format, onInput,
    doc = document, directionFor = null, ariaPrefixKey = null) {
  if (!parent) return;
  const row = doc.createElement("div");
  row.className = "predict-row";
  const head = doc.createElement("div");
  const name = doc.createElement("span");
  name.dataset.i18n = labelKey;
  name.textContent = t(labelKey);
  const val = doc.createElement("b");
  val.textContent = format(value);
  const direction = doc.createElement("small");
  direction.className = "factor-direction";
  if (directionFor) direction.textContent = directionFor(value);
  head.append(name, direction, val);
  const slider = doc.createElement("input");
  slider.type = "range";
  slider.min = min; slider.max = max; slider.step = step; slider.value = value;
  // Screen readers get the factor name (and fact-vs-weight
  // context) plus the formatted value, not a bare number.
  slider.dataset.i18n = labelKey;
  if (ariaPrefixKey) slider.dataset.ariaPrefix = ariaPrefixKey;
  slider.setAttribute("aria-label", ariaPrefixKey
    ? `${t(ariaPrefixKey)}: ${t(labelKey)}` : t(labelKey));
  slider.setAttribute("aria-valuetext", String(format(value)));
  slider.addEventListener("input", () => {
    const v = parseFloat(slider.value);
    if (!Number.isFinite(v)) return;
    val.textContent = format(v);
    slider.setAttribute("aria-valuetext", String(format(v)));
    if (directionFor) direction.textContent = directionFor(v);
    onInput(v);
  });
  row.append(head, slider);
  parent.append(row);
}


export function createPredict({
  gameId, league, apiBase = "/api/espn-data", neutralSite = false,
  doc = document, onPost, getUsername, getPostedCount, getPhase,
  fetchFn = (...args) => fetch(...args),
  storage = (() => { try { return localStorage; } catch { return null; } })(),
}) {
  // Neutral site (bowls/playoffs): nobody is hosting, so home
  // advantage defaults to 0 instead of 2.5. Buddy already did
  // this server-side; the homepage passes neutralSite through.
  const defaultFacts = PREDICT_FACTORS.map((f) => f[2]);
  if (neutralSite) defaultFacts[1] = 0;
  // Slider autosave, per game on this device: leaving the room
  // or reloading must not throw away slider work. Restored
  // values are validated/clamped; corrupt saves are ignored.
  const autosaveKey = `betbuddy-predict-${league}-${gameId}`;
  let restored = null;
  try {
    const raw = storage?.getItem(autosaveKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.facts) && Array.isArray(parsed?.weights)) {
        restored = {
          facts: PREDICT_FACTORS.map((f, i) => {
            const v = parseFloat(parsed.facts[i]);
            return Number.isFinite(v)
              ? Math.max(f[3], Math.min(f[4], v)) : defaultFacts[i];
          }),
          weights: PREDICT_FACTORS.map((f, i) => {
            const v = parseFloat(parsed.weights[i]);
            return Number.isFinite(v) ? Math.max(0, Math.min(3, v)) : 1;
          }),
        };
      }
    }
  } catch { restored = null; }
  const predictFacts = restored ? [...restored.facts] : [...defaultFacts];
  // Reset target: defaults, with strength replaced by the Elo
  // baseline once it loads (that is the starting point, not 0).
  const baselineFacts = [...defaultFacts];
  const predictWeights = restored ? [...restored.weights]
    : PREDICT_FACTORS.map(() => 1);
  function autosave() {
    try {
      storage?.setItem(autosaveKey, JSON.stringify({
        facts: predictFacts, weights: predictWeights }));
    } catch { /* private mode: sliders still work */ }
  }

  let oddsLoaded = false;
  let oddsSourceParts = null; // {provider, details, overUnder} once loaded
  let eloState = null; // "calculating" | "unavailable" | {away,home,...}
  function renderOddsSource() {
    const el = doc.querySelector("#predict-odds-source");
    const parts = [];
    if (oddsSourceParts) {
      parts.push(...[oddsSourceParts.provider, translateOddsSource(oddsSourceParts.details),
        oddsSourceParts.overUnder != null
          ? t("overUnder", { value: oddsSourceParts.overUnder }) : null]
        .filter(Boolean));
    } else if (oddsLoaded) {
      parts.push(t("loadingMarketOdds"));
    }
    if (eloState === "calculating") parts.push(t("eloCalculating"));
    else if (eloState === "unavailable") parts.push(t("eloUnavailable"));
    else if (eloState) {
      parts.push(`Elo ${eloState.away} ${eloState.awayRating} (${t("eloGames", { count: eloState.awayGames })})`
        + ` @ ${eloState.home} ${eloState.homeRating} (${t("eloGames", { count: eloState.homeGames })})`);
    }
    if (el) el.textContent = parts.join(" · ");
  }
  async function loadMarketOdds() {
    if (oddsLoaded) return;
    oddsLoaded = true;
    try {
      renderOddsSource();
      const response = await fetchFn(
        `${apiBase}/games/${encodeURIComponent(gameId)}/odds?league=${encodeURIComponent(league)}`);
      if (!response.ok) {
        oddsLoaded = false; // allow retry on next Predict visit
        return;
      }
      const odds = await response.json();
      if (odds && typeof odds === "object") {
        // Both sides are needed to strip the vig; draw too for soccer.
        const fill = (selector, value) => {
          if (value == null || !Number.isFinite(Number(value))) return false;
          const el = doc.querySelector(selector);
          if (el) el.value = value;
          return true;
        };
        const filled = [
          fill("#predict-market", odds.homeMoneyline),
          fill("#predict-market-away", odds.awayMoneyline),
          fill("#predict-market-draw", odds.drawMoneyline),
          // Spread (home perspective) + total drive the implied score.
          fill("#predict-spread", odds.spread),
          fill("#predict-total", odds.overUnder),
        ].some(Boolean);
        if (odds.drawMoneyline != null) {
          const wrap = doc.querySelector("#predict-market-draw-wrap");
          if (wrap) wrap.hidden = false;
        }
        if (filled) {
          oddsSourceParts = odds;
          renderOddsSource();
          updatePredict();
        }
      }
    } catch {
      oddsLoaded = false;
      // Manual odds entry still works without the feed.
    }
  }

  let eloLoaded = false;
  async function loadEloBaseline() {
    if (eloLoaded) return;
    eloLoaded = true;
    const home = doc.querySelector("#home-name")?.textContent;
    const away = doc.querySelector("#away-name")?.textContent;
    if (!home || !away || home === t("home") || away === t("away")) {
      eloLoaded = false;
      setTimeout(loadEloBaseline, 2000); // scoreboard not ready yet
      return;
    }
    eloState = "calculating";
    try {
      renderOddsSource();
      const params = new URLSearchParams({ league, home, away });
      const response = await fetchFn(`${apiBase}/elo?${params}`);
      if (!response.ok) {
        eloLoaded = false;
        setTimeout(loadEloBaseline, 5000);
        return;
      }
      const elo = await response.json();
      if (!elo || !Number.isFinite(Number(elo.edge))) {
        eloState = "unavailable";
        renderOddsSource();
        return;
      }
      const edge = Math.max(-200, Math.min(200, Math.round(elo.edge)));
      baselineFacts[0] = edge;
      // Autosaved slider work wins over the Elo baseline fill;
      // baseline still drives Reset.
      if (!restored) {
        predictFacts[0] = edge;
        const slider = predictFactSliders[0];
        if (slider) {
          slider.value = edge;
          slider.dispatchEvent(new Event("input"));
        }
      }
      eloState = (!elo.homeGames && !elo.awayGames)
        ? "unavailable"
        : { away, home, awayRating: Math.round(elo.awayRating),
            homeRating: Math.round(elo.homeRating),
            awayGames: elo.awayGames, homeGames: elo.homeGames };
      renderOddsSource();
      updatePredict();
    } catch {
      eloLoaded = false;
      eloState = "unavailable";
      renderOddsSource();
    }
  }

  const teamNames = () => ({
    homeTeam: doc.querySelector("#home-name")?.textContent || t("home"),
    awayTeam: doc.querySelector("#away-name")?.textContent || t("away"),
  });
  // Slider direction in plain words: who does this fact help?
  // Strength/rest/coaching/home: + helps home. Injuries: + hurts
  // home. Weather pulls the % toward 50/50 either way.
  const directionFor = (i) => (v) => {
    const { homeTeam, awayTeam } = teamNames();
    if (!v) return "";
    if (i === 2) return t("pullsToFifty");
    if (i === 3) return t("hurtsTeam", { team: homeTeam });
    return t("helpsTeam", { team: v > 0 ? homeTeam : awayTeam });
  };
  const predictFactsEl = doc.querySelector("#predict-facts");
  const predictWeightsEl = doc.querySelector("#predict-weights");
  PREDICT_FACTORS.forEach((f, i) =>
  predictRow(predictFactsEl, f[0], predictFacts[i], f[3], f[4], f[5], f[6],
    (v) => { predictFacts[i] = v; autosave(); updatePredict(); }, doc, directionFor(i),
    "gameFacts"));
  const predictFactSliders =
    predictFactsEl?.querySelectorAll('input[type="range"]') ?? [];
  PREDICT_FACTORS.forEach((f, i) =>
  predictRow(predictWeightsEl, f[0] + "Short", predictWeights[i], 0, 3, 0.1,
    (v) => v.toFixed(1) + "×",
    (v) => { predictWeights[i] = v; autosave(); updatePredict(); }, doc, null,
    "beliefWeights"));

  const predictWeightSliders =
    predictWeightsEl?.querySelectorAll('input[type="range"]') ?? [];

  function setPredictValues(facts, weights) {
    PREDICT_FACTORS.forEach((factor, i) => {
      // Remixing an old 5-factor scenario: factors it never had
      // (coaching) reset to defaults instead of keeping whatever
      // the sliders happened to hold.
      const fact = Array.isArray(facts) && i >= facts.length
        ? defaultFacts[i] : parseFloat(facts?.[i]);
      if (!Number.isNaN(fact)) {
        predictFacts[i] = fact;
        if (predictFactSliders[i]) {
          predictFactSliders[i].value = fact;
          predictFactSliders[i].setAttribute("aria-valuetext",
            String(factor[6](fact)));
        }
        const factVal = predictFactSliders[i]?.closest(".predict-row")?.querySelector("b");
        if (factVal) factVal.textContent = factor[6](fact);
        const dir = predictFactSliders[i]?.closest(".predict-row")
          ?.querySelector(".factor-direction");
        if (dir) dir.textContent = directionFor(i)(fact);
      }
      const w = Array.isArray(weights) && i >= weights.length
        ? 1 : parseFloat(weights?.[i]);
      if (!Number.isNaN(w)) {
        predictWeights[i] = w;
        if (predictWeightSliders[i]) {
          predictWeightSliders[i].value = w;
          predictWeightSliders[i].setAttribute("aria-valuetext",
            w.toFixed(1) + "×");
        }
        const weightVal = predictWeightSliders[i]?.closest(".predict-row")?.querySelector("b");
        if (weightVal) weightVal.textContent = w.toFixed(1) + "×";
      }
    });
  }

  function relabelPredictRows() {
    doc.querySelectorAll(".predict-row span[data-i18n]").forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    doc.querySelectorAll('.predict-row input[type="range"][data-i18n]')
      .forEach((slider) => {
        slider.setAttribute("aria-label", slider.dataset.ariaPrefix
          ? `${t(slider.dataset.ariaPrefix)}: ${t(slider.dataset.i18n)}`
          : t(slider.dataset.i18n));
      });
    predictFactSliders.forEach((slider, i) => {
      const dir = slider?.closest(".predict-row")
        ?.querySelector(".factor-direction");
      if (dir) dir.textContent = directionFor(i)(predictFacts[i]);
    });
  }
  function labelMarketInputs() {
    const { homeTeam, awayTeam } = teamNames();
    const set = (id, key, team) => {
      const el = doc.querySelector(id);
      if (el) el.textContent = t(key, { team });
    };
    set("#predict-market-home-label", "marketOddsTeam", homeTeam);
    set("#predict-market-away-label", "marketOddsTeam", awayTeam);
    set("#predict-spread-label", "spreadTeam", homeTeam);
  }
  let predictSummary = "";
  function setText(selector, value) {
    const el = doc.querySelector(selector);
    if (el) el.textContent = value;
  }
  function setWidth(selector, value) {
    const el = doc.querySelector(selector);
    if (el) el.style.width = value;
  }
  function updatePredict() {
    labelMarketInputs();
    const marketOdds = parseFloat(doc.querySelector("#predict-market")?.value);
    const awayOdds = parseFloat(doc.querySelector("#predict-market-away")?.value);
    const drawOdds = parseFloat(doc.querySelector("#predict-market-draw")?.value);
    const rawMarket = impliedProb(marketOdds);
    const market = noVigProb(marketOdds, awayOdds, drawOdds);
    const std = predictProb(predictFacts, [1, 1, 1, 1, 1]);
    const you = predictProb(predictFacts, predictWeights);
    const { homeTeam, awayTeam } = teamNames();
    const both = (p) => teamPercentages((p * 100).toFixed(1), homeTeam, awayTeam);
    setText("#predict-mkt", market == null ? "–" : both(market));
    // Teach the gap: fair % up top, raw % small underneath.
    setText("#predict-mkt-raw", market == null ? ""
      : impliedProb(awayOdds) == null ? t("marketRawOnly")
      : t("marketRaw", { team: homeTeam, pct: (rawMarket * 100).toFixed(1) }));
    setText("#predict-std", both(std));
    setText("#predict-std-odds", t("fair", { odds: americanOdds(std) }));
    setText("#predict-you", both(you));
    setText("#predict-you-odds", t("fair", { odds: americanOdds(you) }));
    setWidth("#bar-mkt", market == null ? "0%" : (market * 100) + "%");
    setWidth("#bar-std", (std * 100) + "%");
    setWidth("#bar-you", (you * 100) + "%");
    const banner = doc.querySelector("#predict-live-banner"); if (banner) { banner.hidden = getPhase?.() !== "live"; banner.textContent = t("liveLockBanner"); }
    const verdict = doc.querySelector("#predict-verdict");
    if (market == null) {
      if (verdict) verdict.textContent = t("verdictEnterOdds");
    } else {
      const edge = (you - market) * 100;
      if (verdict) verdict.textContent = Math.abs(edge) < 0.5
      ? t("verdictAgree")
      : edge > 0
      ? t("verdictUnderpriced", { team: homeTeam, points: edge.toFixed(1) })
      : t("verdictOverpriced", { team: homeTeam, points: Math.abs(edge).toFixed(1) });
    }
    // Implied raw score, market vs yours (option B): one clean line
    // under the three numbers, hidden until a spread + total exist
    // (auto-filled from ESPN or typed in by hand).
    const spread = parseFloat(doc.querySelector("#predict-spread")?.value);
    const total = parseFloat(doc.querySelector("#predict-total")?.value);
    const marketScore = impliedScore(spread, total);
    const yourScore = yourImpliedScore(spread, total, you, market);
    const scoreEl = doc.querySelector("#predict-score");
    if (scoreEl) {
      scoreEl.hidden = !(marketScore && yourScore);
      if (marketScore && yourScore) {
        const named = (s) => {
          const [h, a] = formatScore(s, total).split("–");
          return `${homeTeam} ${h}–${awayTeam} ${a}`;
        };
        setText("#predict-score-line", t("impliedScoreLine", {
          market: named(marketScore), yours: named(yourScore),
        }));
      }
    }
    // Structured payload (marker + JSON) so chat renders a neat card
    // instead of a wall of text. Stored as-is in history; old plain
    // messages still render as text. Keep under the 500-char limit.
    // `fairMarket` is the no-vig %; cards posted before no-vig
    // shipped hold the raw % under `market` and keep that label.
    predictSummary = SCENARIO_PREFIX + JSON.stringify({
      ht: homeTeam, at: awayTeam, phase: getPhase?.() === "live" ? "live" : "pre",
      home: +(you * 100).toFixed(1),
      fair: americanOdds(you),
      fairMarket: market == null ? null : +(market * 100).toFixed(1),
      std: +(std * 100).toFixed(1),
      // Raw-score prediction travels with the card; older cards have
      // neither field and simply show no score line.
      yScore: yourScore
        ? [+yourScore.home.toFixed(1), +yourScore.away.toFixed(1)] : null,
      mScore: marketScore
        ? [+marketScore.home.toFixed(1), +marketScore.away.toFixed(1)] : null,
      factors: PREDICT_FACTORS.map((f, i) => ({
        name: f[1],
        fact: i === 2 ? f[6](predictFacts[i]) : predictFacts[i],
        weight: predictWeights[i],
      })),
    });
  }
  for (const selector of ["#predict-market", "#predict-market-away",
      "#predict-market-draw", "#predict-spread", "#predict-total"]) {
    doc.querySelector(selector)?.addEventListener("input", updatePredict);
  }
  // Soccer is three-way: show the draw odds input up front (the odds
  // feed also unhides it if draw odds arrive for any league).
  if (league === "la-liga") {
    const wrap = doc.querySelector("#predict-market-draw-wrap");
    if (wrap) wrap.hidden = false;
  }
  try { updatePredict(); } catch { /* predict must not block startup */ }

  // State crossing the chat boundary: remix snapshots this before
  // overwriting, "My scenario" restores it. Odds/spread/total are
  // the raw input strings, exactly as typed/auto-filled.
  function getState() {
    return {
      facts: [...predictFacts],
      weights: [...predictWeights],
      market: doc.querySelector("#predict-market")?.value ?? null,
      marketAway: doc.querySelector("#predict-market-away")?.value ?? null,
      marketDraw: doc.querySelector("#predict-market-draw")?.value ?? null,
      spread: doc.querySelector("#predict-spread")?.value ?? null,
      total: doc.querySelector("#predict-total")?.value ?? null,
    };
  }
  // Applies only the fields present, so remix can set facts/weights
  // without touching the market inputs, while a full snapshot
  // restore also puts the odds/spread/total back.
  function setState(state) {
    if (!state || typeof state !== "object") return;
    setPredictValues(state.facts, state.weights);
    const restore = (selector, value) => {
      const el = doc.querySelector(selector);
      if (el && value != null) el.value = value;
    };
    restore("#predict-market", state.market);
    restore("#predict-market-away", state.marketAway);
    restore("#predict-market-draw", state.marketDraw);
    restore("#predict-spread", state.spread);
    restore("#predict-total", state.total);
    autosave();
    updatePredict();
  }
  function rerender() {
    relabelPredictRows();
    renderOddsSource();
    updatePredict();
  }
  // First Predict visit: pull market odds + Elo baseline. Both
  // loaders are idempotent and retry on the next visit if the
  // feed was not ready.
  function start() {
    loadMarketOdds().catch(() => {});
    loadEloBaseline().catch(() => {});
  }
  function resetSliders() {
    hidePreview();
    restored = null;
    try { storage?.removeItem(autosaveKey); } catch { /* ignore */ }
    setPredictValues([...baselineFacts], PREDICT_FACTORS.map(() => 1));
    updatePredict();
  }
  doc.querySelector("#predict-reset")?.addEventListener("click", resetSliders);
  // Post preview/confirm: Post never publishes directly. It shows
  // the exact card (same scenarioCard renderer chat uses), warns
  // it is public under the current name, and warns every posted
  // scenario is graded separately. Only Confirm calls onPost.
  let previewSummary = null;
  function hidePreview() {
    previewSummary = null;
    const panel = doc.querySelector("#post-preview");
    if (panel) panel.hidden = true;
    const cardHost = doc.querySelector("#preview-card");
    if (cardHost) {
      if (typeof cardHost.replaceChildren === "function") cardHost.replaceChildren();
      else cardHost.children = [];
    }
  }
  function showPreview() {
    previewSummary = predictSummary;
    const panel = doc.querySelector("#post-preview");
    if (!panel) { onPost?.(previewSummary); return; }
    const username = getUsername?.() || t("guest");
    const cardHost = doc.querySelector("#preview-card");
    if (cardHost) {
      const json = previewSummary.startsWith(SCENARIO_PREFIX)
        ? previewSummary.slice(SCENARIO_PREFIX.length) : previewSummary;
      const card = scenarioCard(json, username, null, {}, doc);
      card.style.cursor = "default";
      if (typeof cardHost.replaceChildren === "function") {
        cardHost.replaceChildren(card);
      } else { cardHost.children = [card]; }
    }
    const pub = doc.querySelector("#preview-public");
    if (pub) pub.textContent = t("previewPublic", { username });
    const count = Number(getPostedCount?.(username)) || 0;
    const multi = doc.querySelector("#preview-multiple");
    if (multi) multi.textContent = count > 0
      ? t("previewMultiple", { count }) : t("previewMultipleFirst");
    panel.hidden = false;
    panel.scrollIntoView?.({ block: "nearest" });
    doc.querySelector("#preview-confirm")?.focus?.();
  }
  doc.querySelector("#predict-post")?.addEventListener("click", showPreview);
  doc.querySelector("#preview-cancel")?.addEventListener("click", hidePreview);
  doc.querySelector("#preview-confirm")?.addEventListener("click", () => {
    const summary = previewSummary ?? predictSummary;
    hidePreview();
    onPost?.(summary);
  });
  return {
    getState, setState, start, rerender, reset: resetSliders,
    update: updatePredict,
    loadOdds: loadMarketOdds,
    loadElo: loadEloBaseline,
    summary: () => predictSummary,
  };
}
