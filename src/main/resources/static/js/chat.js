import { Client } from "https://cdn.jsdelivr.net/npm/@stomp/stompjs/+esm";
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
let activeTab = "chat";
let stompClient = null;
let knownEventCount = 0;
const seenMessageIds = new Set();
const postedScenarios = [];
let finalScore = null;
let lastScore = null;
let lastEvents = null;
let connectionState = "connecting";
let presenceCount = null;
let chatErrorMessage = null;

function applyTitle() {
  titleEl.textContent = title ?? t("gameChat");
  document.title = title ? t("gameChatTitle", { title }) : t("gameChat");
}
applyTitle();
usernameInput.value = localStorage.getItem("chat-username") ?? "";

if (!gameId) {
  connectionState = "no-game"; renderStatus();
} else {
  loadHistory();
  connect();
  startScoreboard();
  startTimeline();
}

function renderStatus() {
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
initI18n(() => {
  applyTitle();
  renderStatus();
  relabelPredictRows();
  renderRemixNote();
  renderOddsSource();
  updatePredict();
  if (lastScore) renderScore(lastScore);
  if (lastEvents) renderTimeline(lastEvents);
  renderRecap();
  document.querySelectorAll(".scenario-card[data-json]").forEach((card) => {
    card.replaceWith(scenarioCard(card.dataset.json, card.dataset.username));
  });
  if (!newPill.hidden) showNewPill();
});
applyTitle();
renderStatus();

// Last 50 stored messages, so late joiners aren't staring at an
// empty room. Live messages carry the same database id, and
// renderMessage de-duplicates, so overlap is harmless.
async function loadHistory() {
  try {
    const response = await fetch(
      `/api/espn-data/games/${roomId}/chat/history`);
    if (!response.ok) {
      return;
    }
    for (const message of await response.json()) {
      renderMessage(message);
    }
    document.querySelector("#chat-skeleton")?.remove();
    const emptyEl = messagesEl.querySelector(".empty");
    if (emptyEl) emptyEl.hidden = false;
  } catch {
    // History is a nice-to-have; live chat still works without it.
  }
}

// --- Tabs -----------------------------------------------------------
// Chat and timeline share the space below the scoreboard; the
// scoreboard and composer stay visible either way. A red dot marks
// the inactive tab when something new lands there.

const TAB_BUTTONS = { chat: chatTabButton, timeline: timelineTabButton, predict: predictTabButton };
const TAB_PANELS = { chat: messagesEl, timeline: timelineEl, predict: document.querySelector("#predict") };

function showTab(tab) {
  activeTab = tab;
  for (const [name, button] of Object.entries(TAB_BUTTONS)) {
    button.setAttribute("aria-selected", String(name === tab));
    TAB_PANELS[name].hidden = name !== tab;
  }
  TAB_BUTTONS[tab].classList.remove("has-new");
  if (tab === "chat") {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }
}
chatTabButton.addEventListener("click", () => showTab("chat"));
timelineTabButton.addEventListener("click", () => showTab("timeline"));
predictTabButton.addEventListener("click", () => {
  showTab("predict"); loadMarketOdds(); loadEloBaseline();
});

// --- Predict tab ---------------------------------------------------
// Tab panel: facts x belief weights -> win probability, shown
// three ways (market-implied, standard model, your model). Market
// odds auto-fill from ESPN pickcenter via the odds endpoint.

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
  el.textContent = parts.join(" · ");
}
async function loadMarketOdds() {
  if (oddsLoaded) return;
  oddsLoaded = true;
  renderOddsSource();
  try {
    const response = await fetch(
      `/api/espn-data/games/${gameId}/odds?league=${league}`);
    if (!response.ok) {
      eloLoaded = false;
      setTimeout(loadEloBaseline, 5000);
      return;
    }
    const odds = await response.json();
    if (odds.homeMoneyline != null) {
      document.querySelector("#predict-market").value = odds.homeMoneyline;
      oddsSourceParts = odds;
      renderOddsSource();
      updatePredict();
    }
  } catch {
    // Manual odds entry still works without the feed.
  }
}

let eloLoaded = false;
async function loadEloBaseline() {
  if (eloLoaded) return;
  eloLoaded = true;
  const home = document.querySelector("#home-name").textContent;
  const away = document.querySelector("#away-name").textContent;
  if (!home || !away || home === t("home") || away === t("away")) {
    eloLoaded = false;
    setTimeout(loadEloBaseline, 2000); // scoreboard not ready yet
    return;
  }
  eloState = "calculating";
  renderOddsSource();
  try {
    const params = new URLSearchParams({ league, home, away });
    const response = await fetch(`/api/espn-data/elo?${params}`);
    if (!response.ok) {
      eloLoaded = false;
      setTimeout(loadEloBaseline, 5000);
      return;
    }
    const elo = await response.json();
    const edge = Math.max(-200, Math.min(200, Math.round(elo.edge)));
    predictFacts[0] = edge;
    const slider = predictFactSliders[0];
    if (slider) {
      slider.value = edge;
      slider.dispatchEvent(new Event("input"));
    }
    eloState = (elo.homeGames === 0 && elo.awayGames === 0)
      ? "unavailable"
      : { away, home, awayRating: Math.round(elo.awayRating),
          homeRating: Math.round(elo.homeRating),
          awayGames: elo.awayGames, homeGames: elo.homeGames };
    renderOddsSource();
    updatePredict();
  } catch {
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
  predictFactsEl.querySelectorAll('input[type="range"]');
PREDICT_FACTORS.forEach((f, i) =>
predictRow(predictWeightsEl, f[0] + "Short", 1, 0, 3, 0.1,
  (v) => v.toFixed(1) + "×",
  (v) => { predictWeights[i] = v; updatePredict(); }));

const predictWeightSliders =
  predictWeightsEl.querySelectorAll('input[type="range"]');
let remixUsername = null;
function renderRemixNote() {
  const el = document.querySelector("#predict-remix");
  if (!el) return;
  el.hidden = !remixUsername;
  if (remixUsername) el.textContent = t("remixNote", { username: remixUsername });
}
function remixScenario(data, username) {
  if (predictTabButton.hidden) return;
  (data.factors ?? []).forEach((f, i) => {
    if (i >= PREDICT_FACTORS.length) return;
    const fact = parseFloat(f.fact);
    if (!Number.isNaN(fact)) {
      predictFacts[i] = fact;
      predictFactSliders[i].value = fact;
      predictFactSliders[i].closest(".predict-row").querySelector("b").textContent =
        PREDICT_FACTORS[i][6](fact);
    }
    const w = parseFloat(f.weight);
    if (!Number.isNaN(w)) {
      predictWeights[i] = w;
      predictWeightSliders[i].value = w;
      predictWeightSliders[i].closest(".predict-row").querySelector("b").textContent =
        w.toFixed(1) + "×";
    }
  });
  remixUsername = username || t("guest");
  renderRemixNote();
  updatePredict();
  showTab("predict");
}
function relabelPredictRows() {
  document.querySelectorAll(".predict-row span[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
}
function predictProb(w) {
  const elo = predictFacts[0] * w[0] + predictFacts[1] * 25 * w[1]
  - predictFacts[3] * 18 * w[3] + predictFacts[4] * 6 * w[4];
  let p = 1 / (1 + Math.pow(10, -elo / 400));
  p = p + (0.5 - p) * Math.min(predictFacts[2] * w[2] / 40, 0.45);
  return p;
}
function americanOdds(p) {
  return p >= 0.5 ? Math.round(-100 * p / (1 - p)) : "+" + Math.round(100 * (1 - p) / p);
}
function impliedProb(odds) {
  return odds < 0 ? (-odds) / (-odds + 100) : 100 / (odds + 100);
}

let predictSummary = "";
function updatePredict() {
  const marketOdds = parseFloat(document.querySelector("#predict-market").value);
  const market = marketOdds ? impliedProb(marketOdds) : null;
  const std = predictProb([1, 1, 1, 1, 1]);
  const you = predictProb(predictWeights);
  document.querySelector("#predict-mkt").textContent =
  market == null ? "–" : (market * 100).toFixed(1) + "%";
  document.querySelector("#predict-std").textContent = (std * 100).toFixed(1) + "%";
  document.querySelector("#predict-std-odds").textContent = t("fair", { odds: americanOdds(std) });
  document.querySelector("#predict-you").textContent = (you * 100).toFixed(1) + "%";
  document.querySelector("#predict-you-odds").textContent = t("fair", { odds: americanOdds(you) });
  document.querySelector("#bar-mkt").style.width =
    market == null ? "0%" : (market * 100) + "%";
  document.querySelector("#bar-std").style.width = (std * 100) + "%";
  document.querySelector("#bar-you").style.width = (you * 100) + "%";
  const verdict = document.querySelector("#predict-verdict");
  if (market == null) {
    verdict.textContent = t("verdictEnterOdds");
  } else {
    const edge = (you - market) * 100;
    verdict.textContent = Math.abs(edge) < 0.5
    ? t("verdictAgree")
    : edge > 0
    ? t("verdictUnderpriced", { points: edge.toFixed(1) })
    : t("verdictOverpriced", { points: Math.abs(edge).toFixed(1) });
  }
  // Structured payload (marker + JSON) so chat renders a neat card
  // instead of a wall of text. Stored as-is in history; old plain
  // messages still render as text. Keep under the 500-char limit.
  predictSummary = "📊SCENARIO|" + JSON.stringify({
    home: +(you * 100).toFixed(1),
    fair: americanOdds(you),
    market: market == null ? null : +(market * 100).toFixed(1),
    std: +(std * 100).toFixed(1),
    factors: PREDICT_FACTORS.map((f, i) => ({
      name: f[1],
      fact: f[6](predictFacts[i]),
      weight: predictWeights[i],
    })),
  });
}
document.querySelector("#predict-market").addEventListener("input", updatePredict);
updatePredict();

document.querySelector("#predict-post").addEventListener("click", () => {
  if (!stompClient?.connected) return;
  stompClient.publish({
    destination: `/app/games/${roomId}/chat`,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username: usernameInput.value.trim() || t("guest"),
      text: predictSummary,
    }),
  });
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
    const response = await fetch(`/api/espn-data/games/${gameId}/score?league=${league}`);
    if (!response.ok) {
      throw new Error(t("scoreFailed", { status: response.status }));
    }
    renderScore(await response.json());
  } catch {
    // Keep whatever is already shown; the next poll may succeed.
    if (scoreboardEl.hidden) {
      scoreboardEl.hidden = false;
      scoreStatusEl.textContent = t("scoreUnavailable");
    }
  }
}

function isPostponedOrCancelled(status) {
  return /postpon|cancel/i.test(status ?? "");
}

function renderScore(score) {
  lastScore = score;
  scoreboardEl.hidden = false;
  document.querySelector("#away-name").textContent = score.awayTeam ?? t("away");
  document.querySelector("#home-name").textContent = score.homeTeam ?? t("home");

  // Postponed/cancelled is not final: Predict stays open, no recap.
  const isFinal = score.completed && !isPostponedOrCancelled(score.status);
  const started = score.state === "in" || isFinal;
  document.querySelector("#away-score").textContent =
  started ? (score.awayScore ?? "0") : "–";
  document.querySelector("#home-score").textContent =
  started ? (score.homeScore ?? "0") : "–";

  // Highlight the winner once it's final.
  const away = Number(score.awayScore);
  const home = Number(score.homeScore);
  document.querySelector("#away-team").classList.toggle(
    "winner", isFinal && away > home);
  document.querySelector("#home-team").classList.toggle(
    "winner", isFinal && home > away);

  scoreStatusEl.textContent =
  score.state === "in" ? `${t("live")} — ${translateStatus(score.status) ?? ""}` :
  isFinal ? (translateStatus(score.status) ?? t("final")) :
  (translateStatus(score.status) ?? t("scheduled"));
  scoreStatusEl.className =
  score.state === "in" ? "live" : isFinal ? "final" : "";

  if (isFinal) {
    finalScore = score;
    renderRecap();
    // No predicting a finished game: hide the Predict button and
    // close the drawer if it happens to be open at the final whistle.
    predictTabButton.hidden = true;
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
    const response = await fetch(`/api/espn-data/games/${gameId}/timeline?league=${league}`);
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
  lastEvents = events;
  if (events.length > knownEventCount && activeTab !== "timeline"
  && knownEventCount > 0) {
    timelineTabButton.classList.add("has-new");
  }
  knownEventCount = events.length;
  timelineEmptyEl.hidden = events.length > 0;
  // Server sends oldest first; display newest at the top.
  timelineListEl.replaceChildren(...[...events].reverse().map(eventRow));
}

// Clicking a timeline event quotes it in the chat composer so
// users can reference the exact play without retyping it. The
// label prefix follows the UI language; the event text itself
// is quoted as-is.
function quoteTimelineEvent(event, whenText) {
  const parts = [whenText,
    event.team ? `${event.team} — ${event.text}` : event.text,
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
  textInput.focus();
  textInput.setSelectionRange(textInput.value.length, textInput.value.length);
}

function eventRow(event) {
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
  what.textContent = event.team ? `${event.team} — ${translateEventText(event.text)}` : translateEventText(event.text);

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

function connect() {
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  const client = stompClient = new Client({
    brokerURL: `${protocol}://${location.host}/ws`,
    reconnectDelay: 3000,
    onConnect: () => {
      connectionState = "connected";
      renderStatus();
      sendButton.disabled = false;
      // Presence first, so the headcount broadcast triggered by
      // joining the room below reaches us too.
      client.subscribe(`/topic/games/${roomId}/presence`, (frame) => {
        const { count } = JSON.parse(frame.body);
        presenceCount = count;
        renderStatus();
      });
      // Subscribe to this game's topic. Everyone who opens the same
      // game subscribes to the same topic, so they all see each
      // other's messages — and no other game's.
      client.subscribe(`/topic/games/${roomId}`, (frame) => {
        renderMessage(JSON.parse(frame.body));
      });
    },
    onDisconnect: () => {
      connectionState = "disconnected";
      renderStatus();
      sendButton.disabled = true;
    },
    onStompError: (frame) => {
      connectionState = "error";
      chatErrorMessage = frame.headers.message ?? null;
      renderStatus();
    },
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = textInput.value.trim();
    if (!text || !client.connected) {
      return;
    }
    localStorage.setItem("chat-username", usernameInput.value.trim());
    client.publish({
      destination: `/app/games/${roomId}/chat`,
      // Without this header Spring won't convert the JSON body into
      // the ChatMessageRequest record and silently drops the message.
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: usernameInput.value.trim(), text }),
    });
    textInput.value = "";
    textInput.focus();
  });

  client.activate();
}

function brier(probPct, outcome) {
  if (probPct == null) return null;
  const p = probPct / 100;
  return (p - outcome) ** 2;
}

function renderRecap() {
  if (!finalScore || postedScenarios.length === 0) return;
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
  panel.append(note);
  for (const sc of postedScenarios) {
    const row = document.createElement("div");
    const fmt = (v) => v == null ? "—" : v.toFixed(3);
    row.textContent =
      `${sc.username}: ${t("recapYou")} ${fmt(brier(sc.home, outcome))}` +
      ` · ${t("recapStandard")} ${fmt(brier(sc.std, outcome))}` +
      ` · ${t("recapMarket")} ${fmt(brier(sc.market, outcome))}`;
    panel.append(row);
  }
  messagesEl.prepend(panel);
}

function renderMessage(message) {
  if (typeof message.text === "string" && message.text.startsWith("📊SCENARIO|")) {
    try {
      const data = JSON.parse(message.text.slice("📊SCENARIO|".length));
      postedScenarios.push({ username: message.username, ...data });
      renderRecap();
    } catch { /* malformed scenario still renders as card/text */ }
  }
  if (message.id != null) {
    if (seenMessageIds.has(message.id)) {
      return;
    }
    seenMessageIds.add(message.id);
  }
  messagesEl.querySelector(".empty")?.remove();
  document.querySelector("#chat-skeleton")?.remove();

  const row = document.createElement("div");
  row.className = "msg";

  const who = document.createElement("span");
  who.className = "who";
  who.textContent = message.username;

  const when = document.createElement("span");
  when.className = "when";
  when.textContent = new Date(message.sentAt).toLocaleTimeString(getLang() === "es" ? "es" : [], {
    hour: "numeric",
    minute: "2-digit",
  });

  const body = document.createElement("div");
  if (message.text.startsWith("📊SCENARIO|")) {
    body.append(scenarioCard(message.text.slice("📊SCENARIO|".length), message.username));
  } else {
    body.textContent = message.text;
  }

  row.append(who, when, body);
  const nearBottom = messagesEl.scrollHeight - messagesEl.scrollTop
      - messagesEl.clientHeight < 120;
  const mine = message.username === usernameInput.value.trim();
  messagesEl.append(row);
  if (nearBottom || mine) {
    messagesEl.scrollTop = messagesEl.scrollHeight;
    hideNewPill();
  } else if (activeTab === "chat") {
    unreadBelow += 1;
    showNewPill();
  }
  if (activeTab !== "chat") {
    chatTabButton.classList.add("has-new");
  }
}

let unreadBelow = 0;
const newPill = document.createElement("button");
newPill.className = "new-messages-pill";
newPill.hidden = true;
newPill.addEventListener("click", () => {
  messagesEl.scrollTop = messagesEl.scrollHeight;
  hideNewPill();
});
messagesEl.parentElement.append(newPill);
function showNewPill() {
  newPill.textContent = t("newMessages", { count: unreadBelow });
  newPill.hidden = false;
}
function hideNewPill() { unreadBelow = 0; newPill.hidden = true; }
messagesEl.addEventListener("scroll", () => {
  if (messagesEl.scrollHeight - messagesEl.scrollTop
      - messagesEl.clientHeight < 120) hideNewPill();
});

function weightPhrase(w) {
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
  if (username) {
    const label = document.createElement("div");
    label.className = "scenario-label";
    label.textContent = t("scenarioLabel", { username });
    card.append(label);
  }
  const head = document.createElement("div");
  head.className = "scenario-head";
  head.textContent = t("scenarioHead", { home: data.home, fair: data.fair })
  + (data.market != null ? t("scenarioVsMarket", { market: data.market }) : "")
  + t("scenarioStandard", { std: data.std });
  card.append(head);
  const table = document.createElement("table");
  const header = table.insertRow();
  [t("factor"), t("fact"), t("myWeight")].forEach((t) => {
    const th = document.createElement("th"); th.textContent = t; header.append(th);
  });
  const factors = data.factors ?? [];
  const changed = factors.filter((f) => f.weight !== 1)
    .sort((a, b) => Math.abs(b.weight - 1) - Math.abs(a.weight - 1));
  changed.forEach((f) => {
    const row = table.insertRow();
    row.className = "scenario-belief";
    [translateFactorName(f.name), String(f.fact), weightPhrase(f.weight)].forEach((t) => {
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
