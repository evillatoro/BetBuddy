import { t, getLang, initI18n, translateStatus, translateEventText,
  translateFactorName } from "./i18n.js";

// The game id in the URL is the chatroom key: ?gameId=401628334&title=...
const params = new URLSearchParams(location.search);
const gameId = params.get("gameId");
const title = params.get("title");
const league = params.get("league") ?? "college-football";
// Prefix soccer room keys so ESPN event ids can't collide
// across leagues in topics or stored history.
const roomId = league === "college-football" ? gameId : `${league}-${gameId}`;

const titleEl = document.querySelector("#title");
const statusEl = document.querySelector("#status");
const messagesEl = document.querySelector("#messages");
const form = document.querySelector("#send-form");
const usernameInput = document.querySelector("#username");
const textInput = document.querySelector("#text");
const sendButton = document.querySelector("#send");
const scoreboardEl = document.querySelector("#scoreboard");
const scoreStatusEl = document.querySelector("#score-status");
let scoreTimer = null;
const timelineListEl = document.querySelector("#timeline-list");
const timelineEmptyEl = document.querySelector("#timeline-empty");
let timelineTimer = null;
const chatTabButton = document.querySelector("#tab-chat");
const timelineTabButton = document.querySelector("#tab-timeline");
const predictTabButton = document.querySelector("#tab-predict");
const timelineEl = document.querySelector("#timeline");
const predictEl = document.querySelector("#predict");
let activeTab = "chat";
let stompClient = null;
let knownEventCount = 0;
const seenMessageIds = new Set();
const postedScenarios = [];
let finalScore = null;
let lastScore = null;
let lastEvents = null;
let connectionState = "connecting";
let remixUsername = null;
let myScenarioSnapshot = null;
let presenceCount = null;
let chatErrorMessage = null;

function storageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* ignore */ }
}
function applyTitle() {
  if (titleEl) titleEl.textContent = title ?? t("gameChat");
  document.title = title ? t("gameChatTitle", { title }) : t("gameChat");
}
applyTitle();
if (usernameInput) usernameInput.value = storageGet("chat-username") ?? "";

function renderStatus() {
  if (!statusEl) return;
  statusEl.textContent =
    connectionState === "no-game" ? t("noGameSelected") :
    connectionState === "connected" && presenceCount === 1 ? t("connectedAlone") :
    connectionState === "connected" && presenceCount != null
      ? t("connectedCount", { count: presenceCount }) :
    connectionState === "connected" ? t("connected") :
    connectionState === "disconnected" ? t("disconnected") :
    connectionState === "error"
      ? t("chatError", { message: chatErrorMessage ?? t("unknown") }) :
    t("connecting");
}

// Last 50 stored messages, so late joiners aren't staring at an
// empty room. Live messages carry the same database id, and
// renderMessage de-duplicates, so overlap is harmless.
async function loadHistory() {
  try {
    const response = await fetch(
      `/api/espn-data/games/${encodeURIComponent(roomId)}/chat/history`);
    if (!response.ok) return;
    const messages = await response.json();
    if (!Array.isArray(messages)) return;
    for (const message of messages) {
      // One malformed stored message must not truncate the rest.
      try { renderMessage(message); } catch { /* skip bad message */ }
    }
  } catch {
    // History is a nice-to-have; live chat still works without it.
  } finally {
    document.querySelector("#chat-skeleton")?.remove();
    const emptyEl = messagesEl?.querySelector(".empty");
    if (emptyEl && !messagesEl.querySelector(".msg")) emptyEl.hidden = false;
  }
}

// --- Tabs -----------------------------------------------------------
// Chat and timeline share the space below the scoreboard; the
// scoreboard and composer stay visible either way. A red dot marks
// the inactive tab when something new lands there.

const TAB_BUTTONS = { chat: chatTabButton, timeline: timelineTabButton, predict: predictTabButton };
const TAB_PANELS = { chat: messagesEl, timeline: timelineEl, predict: predictEl };

function showTab(tab) {
  if (!TAB_BUTTONS[tab] || !TAB_PANELS[tab]) return;
  activeTab = tab;
  for (const [name, button] of Object.entries(TAB_BUTTONS)) {
    button?.setAttribute("aria-selected", String(name === tab));
    if (TAB_PANELS[name]) TAB_PANELS[name].hidden = name !== tab;
  }
  TAB_BUTTONS[tab].classList?.remove("has-new");
  renderMyScenarioChip();
  if (tab === "chat" && messagesEl) {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }
  updateScrollHint();
}
chatTabButton?.addEventListener("click", () => showTab("chat"));
timelineTabButton?.addEventListener("click", () => showTab("timeline"));
predictTabButton?.addEventListener("click", () => {
  showTab("predict");
  loadMarketOdds().catch(() => {});
  loadEloBaseline().catch(() => {});
});

// --- Scroll hint ----------------------------------------------------
// Small screens only (CSS gates display to <=600px): the Predict
// and chat panels scroll internally with no visible scrollbar, so
// a bottom fade + chevron overlays the panel while more content
// sits below. It hides at the bottom, when everything fits, on
// the timeline tab, and while the new-messages pill is up (the
// pill already says "more below"). It catches taps itself and
// scrolls only the active panel: pointer-events none let taps
// fall through to a scenario card under the fade in Chat, whose
// click remixes and jumps to Predict.

// 24px of slack so "close enough to the bottom" counts as bottom.
function hasMoreBelow(panel) {
  return Boolean(panel) && !panel.hidden
    && panel.scrollHeight - panel.scrollTop - panel.clientHeight > 24;
}

function updateScrollHint() {
  const hint = document.querySelector("#scroll-hint");
  if (!hint) return;
  const panel = activeTab === "predict" ? predictEl
    : activeTab === "chat" ? messagesEl : null;
  const pill = document.querySelector(".new-messages-pill");
  const show = hasMoreBelow(panel) && (!pill || pill.hidden);
  hint.hidden = !show;
  if (!show) return;
  // Overlay the panel's bottom edge, inside its 1px border. The
  // hint is 56px tall in CSS; keep the 57 in sync with that.
  hint.style.left = `${panel.offsetLeft + 1}px`;
  hint.style.width = `${Math.max(0, panel.offsetWidth - 2)}px`;
  hint.style.top = `${panel.offsetTop + panel.offsetHeight - 57}px`;
}

// Tap target is the hint itself, never whatever sits under the
// fade. Scroll the active tab's panel only; never switch tabs.
function scrollHintClick(event) {
  event?.preventDefault();
  event?.stopPropagation();
  const panel = activeTab === "predict" ? predictEl
    : activeTab === "chat" ? messagesEl : null;
  if (!panel || panel.hidden) return;
  if (typeof panel.scrollTo === "function") {
    panel.scrollTo({ top: panel.scrollHeight, behavior: "smooth" });
  } else {
    panel.scrollTop = panel.scrollHeight;
  }
}
document.querySelector("#scroll-hint")
  ?.addEventListener("click", scrollHintClick);

let scrollHintQueued = false;
function scheduleScrollHint() {
  if (scrollHintQueued) return;
  scrollHintQueued = true;
  requestAnimationFrame(() => {
    scrollHintQueued = false;
    updateScrollHint();
  });
}
messagesEl?.addEventListener("scroll", scheduleScrollHint, { passive: true });
predictEl?.addEventListener("scroll", scheduleScrollHint, { passive: true });
window.addEventListener("resize", scheduleScrollHint);
// Panel size changes (scoreboard appears, keyboard opens, rotate)
// and content changes (history loads, sliders build, remix note
// toggles) can all flip whether more sits below.
if (typeof ResizeObserver !== "undefined") {
  const panelResize = new ResizeObserver(scheduleScrollHint);
  if (messagesEl) panelResize.observe(messagesEl);
  if (predictEl) panelResize.observe(predictEl);
}
if (typeof MutationObserver !== "undefined") {
  const panelContent = new MutationObserver(scheduleScrollHint);
  const observeOpts = { childList: true, subtree: true,
    attributes: true, attributeFilter: ["hidden"] };
  if (messagesEl) panelContent.observe(messagesEl, observeOpts);
  if (predictEl) panelContent.observe(predictEl, observeOpts);
}

// --- Predict tab ---------------------------------------------------
// Tab panel: facts x belief weights -> win probability, shown
// three ways (fair/no-vig market, standard model, your model).
// Market odds (home, away, and draw for soccer) auto-fill from
// ESPN pickcenter via the odds endpoint.

let oddsLoaded = false;
let oddsSourceParts = null; // {provider, details, overUnder} once loaded
let eloState = null; // "calculating" | "unavailable" | {away,home,...}
function renderOddsSource() {
  const el = document.querySelector("#predict-odds-source");
  const parts = [];
  if (oddsSourceParts) {
    parts.push(...[oddsSourceParts.provider, oddsSourceParts.details,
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
    const response = await fetch(
      `/api/espn-data/games/${encodeURIComponent(gameId)}/odds?league=${encodeURIComponent(league)}`);
    if (!response.ok) {
      oddsLoaded = false; // allow retry on next Predict visit
      return;
    }
    const odds = await response.json();
    if (odds && typeof odds === "object") {
      // Both sides are needed to strip the vig; draw too for soccer.
      const fill = (selector, value) => {
        if (value == null || !Number.isFinite(Number(value))) return false;
        const el = document.querySelector(selector);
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
        const wrap = document.querySelector("#predict-market-draw-wrap");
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
  const home = document.querySelector("#home-name")?.textContent;
  const away = document.querySelector("#away-name")?.textContent;
  if (!home || !away || home === t("home") || away === t("away")) {
    eloLoaded = false;
    setTimeout(loadEloBaseline, 2000); // scoreboard not ready yet
    return;
  }
  eloState = "calculating";
  try {
    renderOddsSource();
    const params = new URLSearchParams({ league, home, away });
    const response = await fetch(`/api/espn-data/elo?${params}`);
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
    predictFacts[0] = edge;
    const slider = predictFactSliders[0];
    if (slider) {
      slider.value = edge;
      slider.dispatchEvent(new Event("input"));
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
const PREDICT_FACTORS = [
  ["factorStrength", "Team strength edge", 0, -200, 200, 5, (v) => v],
  ["factorHomeAdvantage", "Home advantage", 2.5, 0, 6, 0.5, (v) => v],
  ["factorWeather", "Bad weather severity", 0, 0, 10, 1, (v) => v + "/10"],
  ["factorInjuries", "Key injuries", 0, 0, 5, 1, (v) => v],
  ["factorRest", "Rest advantage", 0, -7, 7, 1, (v) => v],
];
const predictFacts = PREDICT_FACTORS.map((f) => f[2]);
const predictWeights = PREDICT_FACTORS.map(() => 1);

function predictRow(parent, labelKey, value, min, max, step, format, onInput) {
  if (!parent) return;
  const row = document.createElement("div");
  row.className = "predict-row";
  const head = document.createElement("div");
  const name = document.createElement("span");
  name.dataset.i18n = labelKey;
  name.textContent = t(labelKey);
  const val = document.createElement("b");
  val.textContent = format(value);
  head.append(name, val);
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = min; slider.max = max; slider.step = step; slider.value = value;
  slider.addEventListener("input", () => {
    const v = parseFloat(slider.value);
    if (!Number.isFinite(v)) return;
    val.textContent = format(v);
    onInput(v);
  });
  row.append(head, slider);
  parent.append(row);
}

const predictFactsEl = document.querySelector("#predict-facts");
const predictWeightsEl = document.querySelector("#predict-weights");
PREDICT_FACTORS.forEach((f, i) =>
predictRow(predictFactsEl, f[0], f[2], f[3], f[4], f[5], f[6],
  (v) => { predictFacts[i] = v; updatePredict(); }));
const predictFactSliders =
  predictFactsEl?.querySelectorAll('input[type="range"]') ?? [];
PREDICT_FACTORS.forEach((f, i) =>
predictRow(predictWeightsEl, f[0] + "Short", 1, 0, 3, 0.1,
  (v) => v.toFixed(1) + "×",
  (v) => { predictWeights[i] = v; updatePredict(); }));

const predictWeightSliders =
  predictWeightsEl?.querySelectorAll('input[type="range"]') ?? [];
function renderRemixNote() {
  const el = document.querySelector("#predict-remix");
  if (!el) return;
  el.hidden = !remixUsername;
  el.replaceChildren();
  if (!remixUsername) return;
  // Build the note from text nodes so a username can never inject
  // markup. The sentinel only splits the trusted translation; the
  // untrusted username itself is assigned through textContent.
  const [before = "", after = ""] =
    t("remixNote", { username: "\u0000" }).split("\u0000");
  const possessive = after.startsWith("'s") ? "'s"
    : after.startsWith("’s") ? "’s" : "";
  const name = document.createElement("strong");
  name.className = "remix-username";
  name.textContent = String(remixUsername) + possessive;
  el.append(
    document.createTextNode(before),
    name,
    document.createTextNode(after.slice(possessive.length)));
}
function renderMyScenarioChip() {
  const chip = document.querySelector("#my-scenario-chip");
  if (!chip) return;
  chip.hidden = !myScenarioSnapshot || activeTab !== "predict";
  chip.textContent = t("myScenario");
}
function snapshotScenario() {
  return {
    facts: [...predictFacts],
    weights: [...predictWeights],
    market: document.querySelector("#predict-market")?.value ?? null,
    marketAway: document.querySelector("#predict-market-away")?.value ?? null,
    marketDraw: document.querySelector("#predict-market-draw")?.value ?? null,
    spread: document.querySelector("#predict-spread")?.value ?? null,
    total: document.querySelector("#predict-total")?.value ?? null,
  };
}
function setPredictValues(facts, weights) {
  PREDICT_FACTORS.forEach((factor, i) => {
    const fact = parseFloat(facts?.[i]);
    if (!Number.isNaN(fact)) {
      predictFacts[i] = fact;
      if (predictFactSliders[i]) predictFactSliders[i].value = fact;
      const factVal = predictFactSliders[i]?.closest(".predict-row")?.querySelector("b");
      if (factVal) factVal.textContent = factor[6](fact);
    }
    const w = parseFloat(weights?.[i]);
    if (!Number.isNaN(w)) {
      predictWeights[i] = w;
      if (predictWeightSliders[i]) predictWeightSliders[i].value = w;
      const weightVal = predictWeightSliders[i]?.closest(".predict-row")?.querySelector("b");
      if (weightVal) weightVal.textContent = w.toFixed(1) + "×";
    }
  });
}
function restoreMyScenario() {
  if (!myScenarioSnapshot) return;
  const snapshot = myScenarioSnapshot;
  myScenarioSnapshot = null;
  remixUsername = null;
  setPredictValues(snapshot.facts, snapshot.weights);
  const restoreOdds = (selector, value) => {
    const el = document.querySelector(selector);
    if (el && value != null) el.value = value;
  };
  restoreOdds("#predict-market", snapshot.market);
  restoreOdds("#predict-market-away", snapshot.marketAway);
  restoreOdds("#predict-market-draw", snapshot.marketDraw);
  restoreOdds("#predict-spread", snapshot.spread);
  restoreOdds("#predict-total", snapshot.total);
  renderRemixNote();
  updatePredict();
  showTab("predict");
  renderMyScenarioChip();
}
document.querySelector("#my-scenario-chip")
  ?.addEventListener("click", restoreMyScenario);
function remixScenario(data, username) {
  if (predictTabButton?.hidden || !data || typeof data !== "object") return;
  // Snapshot my scenario before the first remix overwrites it.
  // Remixing a second scenario keeps the original snapshot, so
  // "My scenario" always returns to where I started.
  if (!myScenarioSnapshot) myScenarioSnapshot = snapshotScenario();
  const factors = Array.isArray(data.factors) ? data.factors : [];
  setPredictValues(
    factors.map((f) => (f && typeof f === "object" ? f.fact : null)),
    factors.map((f) => (f && typeof f === "object" ? f.weight : null)));
  remixUsername = username || t("guest");
  renderRemixNote();
  updatePredict();
  showTab("predict");
  renderMyScenarioChip();
}
function relabelPredictRows() {
  document.querySelectorAll(".predict-row span[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
}
function predictProb(w) {
  const fact = (i) => Number.isFinite(predictFacts[i]) ? predictFacts[i] : 0;
  const weight = (i) => Number.isFinite(w?.[i]) ? w[i] : 1;
  const elo = fact(0) * weight(0) + fact(1) * 25 * weight(1)
  - fact(3) * 18 * weight(3) + fact(4) * 6 * weight(4);
  let p = 1 / (1 + Math.pow(10, -elo / 400));
  p = p + (0.5 - p) * Math.min(Math.max(fact(2) * weight(2) / 40, 0), 0.45);
  return Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0.5;
}
function americanOdds(p) {
  const prob = Math.min(0.9999, Math.max(0.0001, Number(p) || 0.5));
  return prob >= 0.5
    ? Math.round(-100 * prob / (1 - prob))
    : "+" + Math.round(100 * (1 - prob) / prob);
}
function impliedProb(odds) {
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
function noVigProb(homeOdds, awayOdds, drawOdds) {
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
function impliedScore(spread, total) {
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
function normInv(p) {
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
function yourImpliedScore(spread, total, you, fair) {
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
function formatScore(score, total) {
  if (!score || !Number.isFinite(score.home) || !Number.isFinite(score.away)) {
    return "";
  }
  const digits = Number(total) <= 10 ? 1 : 0;
  return score.home.toFixed(digits) + "–" + score.away.toFixed(digits);
}

let predictSummary = "";
function setText(selector, value) {
  const el = document.querySelector(selector);
  if (el) el.textContent = value;
}
function setWidth(selector, value) {
  const el = document.querySelector(selector);
  if (el) el.style.width = value;
}
function updatePredict() {
  const marketOdds = parseFloat(document.querySelector("#predict-market")?.value);
  const awayOdds = parseFloat(document.querySelector("#predict-market-away")?.value);
  const drawOdds = parseFloat(document.querySelector("#predict-market-draw")?.value);
  const rawMarket = impliedProb(marketOdds);
  const market = noVigProb(marketOdds, awayOdds, drawOdds);
  const std = predictProb([1, 1, 1, 1, 1]);
  const you = predictProb(predictWeights);
  setText("#predict-mkt", market == null ? "–" : (market * 100).toFixed(1) + "%");
  // Teach the gap: fair % up top, raw % small underneath.
  setText("#predict-mkt-raw", market == null ? ""
    : impliedProb(awayOdds) == null ? t("marketRawOnly")
    : t("marketRaw", { pct: (rawMarket * 100).toFixed(1) }));
  setText("#predict-std", (std * 100).toFixed(1) + "%");
  setText("#predict-std-odds", t("fair", { odds: americanOdds(std) }));
  setText("#predict-you", (you * 100).toFixed(1) + "%");
  setText("#predict-you-odds", t("fair", { odds: americanOdds(you) }));
  setWidth("#bar-mkt", market == null ? "0%" : (market * 100) + "%");
  setWidth("#bar-std", (std * 100) + "%");
  setWidth("#bar-you", (you * 100) + "%");
  const verdict = document.querySelector("#predict-verdict");
  if (market == null) {
    if (verdict) verdict.textContent = t("verdictEnterOdds");
  } else {
    const edge = (you - market) * 100;
    if (verdict) verdict.textContent = Math.abs(edge) < 0.5
    ? t("verdictAgree")
    : edge > 0
    ? t("verdictUnderpriced", { points: edge.toFixed(1) })
    : t("verdictOverpriced", { points: Math.abs(edge).toFixed(1) });
  }
  // Implied raw score, market vs yours (option B): one clean line
  // under the three numbers, hidden until a spread + total exist
  // (auto-filled from ESPN or typed in by hand).
  const spread = parseFloat(document.querySelector("#predict-spread")?.value);
  const total = parseFloat(document.querySelector("#predict-total")?.value);
  const marketScore = impliedScore(spread, total);
  const yourScore = yourImpliedScore(spread, total, you, market);
  const scoreEl = document.querySelector("#predict-score");
  if (scoreEl) {
    scoreEl.hidden = !(marketScore && yourScore);
    if (marketScore && yourScore) {
      setText("#predict-score-line", t("impliedScoreLine", {
        market: formatScore(marketScore, total),
        yours: formatScore(yourScore, total),
      }));
    }
  }
  // Structured payload (marker + JSON) so chat renders a neat card
  // instead of a wall of text. Stored as-is in history; old plain
  // messages still render as text. Keep under the 500-char limit.
  // `fairMarket` is the no-vig %; cards posted before no-vig
  // shipped hold the raw % under `market` and keep that label.
  predictSummary = "📊SCENARIO|" + JSON.stringify({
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
      fact: f[6](predictFacts[i]),
      weight: predictWeights[i],
    })),
  });
}
for (const selector of ["#predict-market", "#predict-market-away",
    "#predict-market-draw", "#predict-spread", "#predict-total"]) {
  document.querySelector(selector)?.addEventListener("input", updatePredict);
}
// Soccer is three-way: show the draw odds input up front (the odds
// feed also unhides it if draw odds arrive for any league).
if (league === "la-liga") {
  const wrap = document.querySelector("#predict-market-draw-wrap");
  if (wrap) wrap.hidden = false;
}
try { updatePredict(); } catch { /* predict must not block startup */ }

document.querySelector("#predict-post")?.addEventListener("click", () => {
  if (!stompClient?.connected) return;
  try { stompClient.publish({
    destination: `/app/games/${roomId}/chat`,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username: usernameInput?.value.trim() || t("guest"),
      text: predictSummary,
    }),
  }); } catch { return; }
  showTab("chat");
});


// --- Scoreboard -----------------------------------------------------
// Polls the score endpoint every 30 seconds and stops once the game
// is final, so the header always shows the current or final score
// without anyone refreshing.

function startScoreboard() {
  loadScore();
  scoreTimer = setInterval(loadScore, 30_000);
}

async function loadScore() {
  try {
    const response = await fetch(`/api/espn-data/games/${encodeURIComponent(gameId)}/score?league=${encodeURIComponent(league)}`);
    if (!response.ok) {
      throw new Error(t("scoreFailed", { status: response.status }));
    }
    renderScore(await response.json());
  } catch {
    // Keep whatever is already shown; the next poll may succeed.
    if (scoreboardEl?.hidden) {
      scoreboardEl.hidden = false;
      if (scoreStatusEl) scoreStatusEl.textContent = t("scoreUnavailable");
    }
  }
}

function isPostponedOrCancelled(status) {
  return /postpon|cancel/i.test(status ?? "");
}

function renderScore(score) {
  if (!score || typeof score !== "object") return;
  lastScore = score;
  if (scoreboardEl) scoreboardEl.hidden = false;
  setText("#away-name", score.awayTeam ?? t("away"));
  setText("#home-name", score.homeTeam ?? t("home"));

  // Postponed/cancelled is not final: Predict stays open, no recap.
  const isFinal = score.completed && !isPostponedOrCancelled(score.status);
  const started = score.state === "in" || isFinal;
  setText("#away-score", started ? (score.awayScore ?? "0") : "–");
  setText("#home-score", started ? (score.homeScore ?? "0") : "–");

  // Highlight the winner once it's final.
  const away = Number(score.awayScore);
  const home = Number(score.homeScore);
  document.querySelector("#away-team")?.classList.toggle(
    "winner", isFinal && away > home);
  document.querySelector("#home-team")?.classList.toggle(
    "winner", isFinal && home > away);

  if (scoreStatusEl) {
    scoreStatusEl.textContent =
    score.state === "in" ? `${t("live")} — ${translateStatus(score.status) ?? ""}` :
    isFinal ? (translateStatus(score.status) ?? t("final")) :
    (translateStatus(score.status) ?? t("scheduled"));
    scoreStatusEl.className =
    score.state === "in" ? "live" : isFinal ? "final" : "";
  }

  if (isFinal) {
    finalScore = score;
    renderRecap();
    // No predicting a finished game: hide the Predict button and
    // close the drawer if it happens to be open at the final whistle.
    if (predictTabButton) predictTabButton.hidden = true;
    if (activeTab === "predict") showTab("chat");
  }
  if (isFinal && scoreTimer !== null) {
    clearInterval(scoreTimer);
    scoreTimer = null;
    // One last timeline fetch so the final events land, then stop.
    loadTimeline();
    if (timelineTimer !== null) {
      clearInterval(timelineTimer);
      timelineTimer = null;
    }
  }
}

// --- Event timeline -------------------------------------------------
// Scoring plays, flags, and turnovers, newest first — the football
// version of a LoL kill/objective feed. Polls on the same 30s beat
// as the scoreboard and stops when the game is final.

function startTimeline() {
  loadTimeline();
  timelineTimer = setInterval(loadTimeline, 30_000);
}

async function loadTimeline() {
  try {
    const response = await fetch(`/api/espn-data/games/${encodeURIComponent(gameId)}/timeline?league=${encodeURIComponent(league)}`);
    if (!response.ok) {
      throw new Error(t("timelineFailed", { status: response.status }));
    }
    renderTimeline(await response.json());
  } catch {
    // Keep whatever is already shown; the next poll may succeed.
  }
}

const EVENT_ICONS = {
  score: "🏈", penalty: "🚩", turnover: "🔁",
  goal: "⚽", "yellow-card": "🟨", "red-card": "🟥", substitution: "🔄",
};

function renderTimeline(events) {
  if (!Array.isArray(events)) return;
  events = events.filter((e) => e && typeof e === "object");
  lastEvents = events;
  if (events.length > knownEventCount && activeTab !== "timeline"
  && knownEventCount > 0) {
    timelineTabButton?.classList.add("has-new");
  }
  knownEventCount = events.length;
  if (timelineEmptyEl) timelineEmptyEl.hidden = events.length > 0;
  // Server sends oldest first; display newest at the top.
  timelineListEl?.replaceChildren(...[...events].reverse().map(eventRow));
}

// Clicking a timeline event quotes it in the chat composer so
// users can reference the exact play without retyping it. The
// label prefix follows the UI language; the event text itself
// is quoted as-is.
function quoteTimelineEvent(event, whenText) {
  if (!event || typeof event !== "object" || !textInput) return;
  const eventText = typeof event.text === "string" ? event.text : "";
  const parts = [whenText,
    event.team && eventText ? `${event.team} — ${eventText}` : eventText || event.team,
    event.awayScore != null && event.homeScore != null
      ? `${event.awayScore}–${event.homeScore}` : null,
  ].filter(Boolean);
  const draft = textInput.value.trim();
  const max = Number(textInput.maxLength) > 0 ? Number(textInput.maxLength) : 500;
  let quote = t("timelineQuote", { event: parts.join(" · ") });
  if (quote.length + draft.length > max) {
    quote = quote.slice(0, Math.max(0, max - draft.length - 1)) + " ";
  }
  textInput.value = draft ? quote + draft : quote;
  showTab("chat");
  textInput.focus?.();
  try {
    textInput.setSelectionRange(textInput.value.length, textInput.value.length);
  } catch { /* some input types reject selection ranges */ }
}

function eventRow(event) {
  if (!event || typeof event !== "object") event = {};
  const row = document.createElement("li");
  row.title = t("timelineQuoteHint");
  row.tabIndex = 0;
  row.setAttribute("role", "button");

  const icon = document.createElement("span");
  icon.className = "icon";
  icon.textContent = EVENT_ICONS[event.kind] ?? "•";

  const when = document.createElement("span");
  when.className = "when";
  when.textContent = league === "la-liga"
  ? (event.clock ?? "")
  : event.period
  ? `${t("quarter", { period: event.period })} ${event.clock ?? ""}`.trim()
  : (event.clock ?? "");

  const what = document.createElement("span");
  what.className = "what";
  const eventText = typeof event.text === "string" ? event.text : "";
  what.textContent = event.team && eventText
    ? `${event.team} — ${translateEventText(eventText)}`
    : translateEventText(eventText) || event.team || "";

  row.append(icon, when, what);

  if (event.awayScore != null && event.homeScore != null) {
    const scoreAfter = document.createElement("span");
    scoreAfter.className = "score-after";
    scoreAfter.textContent = `${event.awayScore}–${event.homeScore}`;
    row.append(scoreAfter);
  }
  row.addEventListener("click", () => quoteTimelineEvent(event, when.textContent));
  row.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      quoteTimelineEvent(event, when.textContent);
    }
  });
  return row;
}

async function connect() {
  let Client;
  try {
    ({ Client } = await import(
      "https://cdn.jsdelivr.net/npm/@stomp/stompjs/+esm"));
  } catch {
    // Chat transport down; history/score/timeline/predict still work.
    connectionState = "disconnected";
    renderStatus();
    return;
  }
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  const client = stompClient = new Client({
    brokerURL: `${protocol}://${location.host}/ws`,
    reconnectDelay: 3000,
    onConnect: () => {
      connectionState = "connected";
      renderStatus();
      if (sendButton) sendButton.disabled = false;
      client.subscribe(`/topic/games/${roomId}/presence`, (frame) => {
        try {
          const { count } = JSON.parse(frame.body);
          presenceCount = count;
          renderStatus();
        } catch { /* ignore malformed presence frame */ }
      });
      client.subscribe(`/topic/games/${roomId}`, (frame) => {
        try { renderMessage(JSON.parse(frame.body)); }
        catch { /* ignore malformed chat frame */ }
      });
    },
    onDisconnect: () => {
      connectionState = "disconnected";
      renderStatus();
      if (sendButton) sendButton.disabled = true;
    },
    onStompError: (frame) => {
      connectionState = "error";
      chatErrorMessage = frame?.headers?.message ?? null;
      renderStatus();
    },
  });
  try { client.activate(); } catch {
    connectionState = "disconnected";
    renderStatus();
  }
}

form?.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = textInput?.value.trim();
  if (!text || !stompClient?.connected) return;
  storageSet("chat-username", usernameInput?.value.trim() ?? "");
  try {
    stompClient.publish({
      destination: `/app/games/${roomId}/chat`,
      // Without this header Spring won't convert the JSON body into
      // the ChatMessageRequest record and silently drops the message.
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        username: usernameInput?.value.trim() ?? "", text }),
    });
  } catch { return; }
  textInput.value = "";
  textInput.focus?.();
});

function brier(probPct, outcome) {
  if (probPct == null || !Number.isFinite(Number(probPct))) return null;
  const p = probPct / 100;
  return (p - outcome) ** 2;
}

function renderRecap() {
  if (!finalScore || postedScenarios.length === 0 || !messagesEl) return;
  const home = Number(finalScore.homeScore);
  const away = Number(finalScore.awayScore);
  const outcome = home > away ? 1 : home < away ? 0 : 0.5;
  document.querySelector("#recap")?.remove();
  const panel = document.createElement("div");
  panel.id = "recap";
  panel.className = "recap";
  const title = document.createElement("strong");
  title.textContent = t("recapTitle");
  panel.append(title);
  const note = document.createElement("div");
  note.textContent = t("recapNote") + " ";
  const tip = document.createElement("abbr");
  tip.textContent = "Brier";
  tip.title = t("brierTip");
  tip.style.textDecoration = "underline dotted";
  tip.style.cursor = "help";
  note.append(tip);
  // Market here is graded on its fair (no-vig) %; same dotted
  // tooltip as Predict explains what "fair" means.
  const fairTip = document.createElement("abbr");
  fairTip.textContent = t("recapMarket");
  fairTip.title = t("noVigTip");
  fairTip.style.textDecoration = "underline dotted";
  fairTip.style.cursor = "help";
  note.append(document.createTextNode(" · "), fairTip);
  panel.append(note);
  for (const sc of postedScenarios) {
    const row = document.createElement("div");
    const fmt = (v) => v == null || !Number.isFinite(v) ? "—" : v.toFixed(3);
    row.textContent =
      `${sc.username}: ${t("recapYou")} ${fmt(brier(sc.home, outcome))}` +
      ` · ${t("recapStandard")} ${fmt(brier(sc.std, outcome))}` +
      ` · ${t("recapMarket")} ${fmt(brier(sc.fairMarket ?? sc.market, outcome))}`;
    panel.append(row);
  }
  messagesEl.prepend(panel);
}

function renderMessage(message) {
  if (!message || typeof message !== "object" || !messagesEl) return;
  if (message.id != null) {
    if (seenMessageIds.has(message.id)) return;
    seenMessageIds.add(message.id);
  }
  const text = typeof message.text === "string" ? message.text : "";
  if (text.startsWith("📊SCENARIO|")) {
    try {
      const data = JSON.parse(text.slice("📊SCENARIO|".length));
      if (data && typeof data === "object") {
        postedScenarios.push({ username: message.username, ...data });
        renderRecap();
      }
    } catch { /* malformed scenario still renders as card/text */ }
  }
  messagesEl.querySelector(".empty")?.remove();
  document.querySelector("#chat-skeleton")?.remove();

  const row = document.createElement("div");
  row.className = "msg";

  const who = document.createElement("span");
  who.className = "who";
  who.textContent = message.username ?? "";

  const when = document.createElement("span");
  when.className = "when";
  const sentAt = new Date(message.sentAt);
  when.textContent = Number.isNaN(sentAt.getTime()) ? ""
    : sentAt.toLocaleTimeString(getLang() === "es" ? "es" : [], {
        hour: "numeric",
        minute: "2-digit",
      });

  const body = document.createElement("div");
  if (text.startsWith("📊SCENARIO|")) {
    body.append(scenarioCard(text.slice("📊SCENARIO|".length), message.username));
  } else {
    body.textContent = text;
  }

  row.append(who, when, body);
  const nearBottom = messagesEl.scrollHeight - messagesEl.scrollTop
      - messagesEl.clientHeight < 120;
  const mine = message.username != null
    && message.username === usernameInput?.value.trim();
  messagesEl.append(row);
  if (nearBottom || mine) {
    messagesEl.scrollTop = messagesEl.scrollHeight;
    hideNewPill();
  } else if (activeTab === "chat") {
    unreadBelow += 1;
    showNewPill();
  }
  if (activeTab !== "chat") {
    chatTabButton?.classList.add("has-new");
  }
}

let unreadBelow = 0;
const newPill = document.createElement("button");
newPill.className = "new-messages-pill";
newPill.hidden = true;
newPill.addEventListener("click", () => {
  if (messagesEl) messagesEl.scrollTop = messagesEl.scrollHeight;
  hideNewPill();
});
(messagesEl?.parentElement ?? document.body)?.append(newPill);
function showNewPill() {
  newPill.textContent = t("newMessages", { count: unreadBelow });
  newPill.hidden = false;
  updateScrollHint();
}
function hideNewPill() {
  unreadBelow = 0; newPill.hidden = true;
  updateScrollHint();
}
messagesEl?.addEventListener("scroll", () => {
  if (messagesEl.scrollHeight - messagesEl.scrollTop
      - messagesEl.clientHeight < 120) hideNewPill();
});

function weightPhrase(w) {
  w = Number(w);
  if (!Number.isFinite(w)) return t("weightStandardRest");
  if (w === 0) return t("weightNone");
  if (w === 0.5) return t("weightHalf");
  if (w === 2) return t("weightTwice");
  if (w === 3) return t("weightThree");
  const n = Number(w.toFixed(2)).toString();
  return w > 1 ? t("weightMore", { n }) : t("weightLess", { n });
}

function scenarioCard(json, username) {
  const card = document.createElement("div");
  card.className = "scenario-card";
  card.dataset.json = json;
  if (username) card.dataset.username = username;
  card.style.cursor = "pointer";
  card.title = t("remixHint");
  let data;
  try { data = JSON.parse(json); } catch { card.textContent = json; return card; }
  if (!data || typeof data !== "object") {
    card.textContent = typeof json === "string" ? json : "";
    return card;
  }
  if (username) {
    const label = document.createElement("div");
    label.className = "scenario-label";
    label.textContent = t("scenarioLabel", { username });
    card.append(label);
  }
  const head = document.createElement("div");
  head.className = "scenario-head";
  head.textContent = t("scenarioHead", { home: data.home, fair: data.fair })
  + (data.fairMarket != null
      ? t("scenarioVsMarket", { market: data.fairMarket })
      : data.market != null
      ? t("scenarioVsMarketRaw", { market: data.market }) : "")
  + t("scenarioStandard", { std: data.std });
  // Hovering the head explains the fair-market % (beginner tooltip).
  if (data.fairMarket != null) head.title = t("noVigTip");
  card.append(head);
  const scorePair = (value) => Array.isArray(value) && value.length === 2
    && value.every((n) => Number.isFinite(Number(n)))
    ? { home: Number(value[0]), away: Number(value[1]) } : null;
  const yourScore = scorePair(data.yScore);
  const marketScore = scorePair(data.mScore);
  if (yourScore && marketScore) {
    const score = document.createElement("div");
    score.className = "scenario-score";
    score.title = t("impliedScoreTip");
    score.textContent = t("scenarioScore", {
      yours: formatScore(yourScore, yourScore.home + yourScore.away),
      market: formatScore(marketScore, marketScore.home + marketScore.away),
    });
    card.append(score);
  }
  const table = document.createElement("table");
  const header = table.insertRow();
  [t("factor"), t("fact"), t("myWeight")].forEach((t) => {
    const th = document.createElement("th"); th.textContent = t; header.append(th);
  });
  const factors = (Array.isArray(data.factors) ? data.factors : [])
    .filter((f) => f && typeof f === "object")
    .map((f) => ({ ...f, weight: Number.isFinite(Number(f.weight))
      ? Number(f.weight) : 1 }));
  const changed = factors.filter((f) => f.weight !== 1)
    .sort((a, b) => Math.abs(b.weight - 1) - Math.abs(a.weight - 1));
  changed.forEach((f) => {
    const row = table.insertRow();
    row.className = "scenario-belief";
    [translateFactorName(f.name ?? ""), String(f.fact ?? ""), weightPhrase(f.weight)].forEach((t) => {
      const td = row.insertCell(); td.textContent = t;
    });
  });
  if (changed.length < factors.length) {
    const row = table.insertRow();
    const td = row.insertCell();
    td.colSpan = 3;
    td.textContent = t("weightStandardRest");
  }
  card.append(table);
  card.addEventListener("click", () => remixScenario(data, username));
  return card;
}

// --- Startup ------------------------------------------------------
// Everything above must be initialized before any async work starts:
// a throw during module init previously left timers/history running
// against uninitialized consts (TDZ), truncating history to one
// message and blanking the timeline. Each subsystem is isolated so
// one failure cannot take down the others.
try { initI18n(() => {
  const rerenders = [
    applyTitle, renderStatus, relabelPredictRows, renderRemixNote,
    renderMyScenarioChip,
    renderOddsSource, updatePredict, renderRecap,
    () => { if (lastScore) renderScore(lastScore); },
    () => { if (lastEvents) renderTimeline(lastEvents); },
    () => document.querySelectorAll(".scenario-card[data-json]")
      .forEach((card) => {
        card.replaceWith(scenarioCard(card.dataset.json, card.dataset.username));
      }),
    () => { if (!newPill.hidden) showNewPill(); },
  ];
  for (const rerender of rerenders) {
    try { rerender(); } catch { /* keep re-rendering the rest */ }
  }
}); } catch { /* language init must not block startup */ }
applyTitle();
renderStatus();
updateScrollHint();
if (!gameId) {
  connectionState = "no-game";
  renderStatus();
} else {
  for (const start of [loadHistory, connect, startScoreboard, startTimeline]) {
    try {
      const result = start();
      if (result?.catch) result.catch(() => {});
    } catch { /* other subsystems still start */ }
  }
}
