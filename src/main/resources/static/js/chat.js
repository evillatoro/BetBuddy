import { Client } from "https://cdn.jsdelivr.net/npm/@stomp/stompjs/+esm";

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
const micButton = document.querySelector("#mic");
const scoreboardEl = document.querySelector("#scoreboard");
const scoreStatusEl = document.querySelector("#score-status");
let scoreTimer = null;
const timelineListEl = document.querySelector("#timeline-list");
const timelineEmptyEl = document.querySelector("#timeline-empty");
let timelineTimer = null;
const chatTabButton = document.querySelector("#tab-chat");
const timelineTabButton = document.querySelector("#tab-timeline");
const timelineEl = document.querySelector("#timeline");
let activeTab = "chat";
let stompClient = null;
let knownEventCount = 0;
const seenMessageIds = new Set();
const postedScenarios = [];
let finalScore = null;

if (title) {
  titleEl.textContent = title;
  document.title = `${title} — Game Chat`;
}
usernameInput.value = localStorage.getItem("chat-username") ?? "";

if (!gameId) {
  statusEl.textContent = "No game selected. Go back and click a game.";
} else {
  loadHistory();
  connect();
  startScoreboard();
  startTimeline();
}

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

const TAB_BUTTONS = { chat: chatTabButton, timeline: timelineTabButton };
const TAB_PANELS = { chat: messagesEl, timeline: timelineEl };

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

// --- Predict drawer ---------------------------------------------------
// Slide-over panel: facts x belief weights -> win probability, shown
// three ways (market-implied, standard model, your model). Market
// odds auto-fill from ESPN pickcenter via the odds endpoint.
const predictEl = document.querySelector("#predict");
const predictOverlay = document.querySelector("#predict-overlay");

function setPredictOpen(open) {
  predictEl.classList.toggle("open", open);
  predictOverlay.hidden = !open;
}

let oddsLoaded = false;
async function loadMarketOdds() {
  if (oddsLoaded) return;
  oddsLoaded = true;
  document.querySelector("#predict-odds-source").textContent =
    "Loading market odds…";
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
      document.querySelector("#predict-odds-source").textContent =
      [odds.provider, odds.details,
        odds.overUnder != null ? "O/U " + odds.overUnder : null]
        .filter(Boolean).join(" · ");
      updatePredict();
    }
  } catch {
    // Manual odds entry still works without the feed.
  }
}

document.querySelector("#open-predict").addEventListener("click", () => {
  setPredictOpen(true);
  loadMarketOdds();
  loadEloBaseline();
});

let eloLoaded = false;
async function loadEloBaseline() {
  if (eloLoaded) return;
  eloLoaded = true;
  const home = document.querySelector("#home-name").textContent;
  const away = document.querySelector("#away-name").textContent;
  if (!home || !away || home === "Home" || away === "Away") {
    eloLoaded = false;
    setTimeout(loadEloBaseline, 2000); // scoreboard not ready yet
    return;
  }
  const sourceEl = document.querySelector("#predict-odds-source");
  sourceEl.textContent += " · Elo calculating…";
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
    const eloNote = (elo.homeGames === 0 && elo.awayGames === 0)
      ? " · Elo unavailable — using even"
      : ` · Elo ${away} ${Math.round(elo.awayRating)} (${elo.awayGames}g)`
        + ` @ ${home} ${Math.round(elo.homeRating)} (${elo.homeGames}g)`;
    sourceEl.textContent = sourceEl.textContent
      .replace(" · Elo calculating…", "") + eloNote;
    updatePredict();
  } catch {
    sourceEl.textContent = sourceEl.textContent
      .replace(" · Elo calculating…", " · Elo unavailable — using even");
  }
}
document.querySelector("#close-predict")
  .addEventListener("click", () => setPredictOpen(false));
predictOverlay.addEventListener("click", () => setPredictOpen(false));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setPredictOpen(false);
});

const PREDICT_FACTORS = [
  ["Team strength edge (Elo)", 0, -200, 200, 5, (v) => v],
  ["Home advantage (pts)", 2.5, 0, 6, 0.5, (v) => v],
  ["Bad weather severity", 0, 0, 10, 1, (v) => v + "/10"],
  ["Key injuries (home)", 0, 0, 5, 1, (v) => v],
  ["Rest advantage (days)", 0, -7, 7, 1, (v) => v],
];
const predictFacts = PREDICT_FACTORS.map((f) => f[1]);
const predictWeights = PREDICT_FACTORS.map(() => 1);

function predictRow(parent, label, value, min, max, step, format, onInput) {
  const row = document.createElement("div");
  row.className = "predict-row";
  const head = document.createElement("div");
  const name = document.createElement("span");
  name.textContent = label;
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
predictRow(predictFactsEl, f[0], f[1], f[2], f[3], f[4], f[5],
  (v) => { predictFacts[i] = v; updatePredict(); }));
const predictFactSliders =
  predictFactsEl.querySelectorAll('input[type="range"]');
PREDICT_FACTORS.forEach((f, i) =>
predictRow(predictWeightsEl, f[0].replace(/ \(.*\)/, ""), 1, 0, 3, 0.1,
  (v) => v.toFixed(1) + "×",
  (v) => { predictWeights[i] = v; updatePredict(); }));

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
  document.querySelector("#predict-std-odds").textContent = "fair " + americanOdds(std);
  document.querySelector("#predict-you").textContent = (you * 100).toFixed(1) + "%";
  document.querySelector("#predict-you-odds").textContent = "fair " + americanOdds(you);
  document.querySelector("#bar-mkt").style.width =
    market == null ? "0%" : (market * 100) + "%";
  document.querySelector("#bar-std").style.width = (std * 100) + "%";
  document.querySelector("#bar-you").style.width = (you * 100) + "%";
  const verdict = document.querySelector("#predict-verdict");
  if (market == null) {
    verdict.textContent = "Enter market odds to see your edge.";
  } else {
    const edge = (you - market) * 100;
    verdict.textContent = Math.abs(edge) < 0.5
    ? "Your beliefs agree with the market on this game."
    : edge > 0
    ? `Your worldview says the books underprice the home team by ${edge.toFixed(1)} points.`
    : `Your worldview says the books overprice the home team by ${Math.abs(edge).toFixed(1)} points.`;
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
      name: f[0].replace(/ \(.*\)/, ""),
      fact: f[5](predictFacts[i]),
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
      username: usernameInput.value.trim() || "Guest",
      text: predictSummary,
    }),
  });
  setPredictOpen(false);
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
      throw new Error(`Score request failed: ${response.status}`);
    }
    renderScore(await response.json());
  } catch {
    // Keep whatever is already shown; the next poll may succeed.
    if (scoreboardEl.hidden) {
      scoreboardEl.hidden = false;
      scoreStatusEl.textContent = "Score unavailable right now";
    }
  }
}

function renderScore(score) {
  scoreboardEl.hidden = false;
  document.querySelector("#away-name").textContent = score.awayTeam ?? "Away";
  document.querySelector("#home-name").textContent = score.homeTeam ?? "Home";

  const started = score.state === "in" || score.state === "post";
  document.querySelector("#away-score").textContent =
  started ? (score.awayScore ?? "0") : "–";
  document.querySelector("#home-score").textContent =
  started ? (score.homeScore ?? "0") : "–";

  // Highlight the winner once it's final.
  const away = Number(score.awayScore);
  const home = Number(score.homeScore);
  document.querySelector("#away-team").classList.toggle(
    "winner", score.completed && away > home);
  document.querySelector("#home-team").classList.toggle(
    "winner", score.completed && home > away);

  scoreStatusEl.textContent =
  score.state === "in" ? `● LIVE — ${score.status ?? ""}` :
  score.completed ? (score.status ?? "Final") :
  (score.status ?? "Scheduled");
  scoreStatusEl.className =
  score.state === "in" ? "live" : score.completed ? "final" : "";

  if (score.completed) {
    finalScore = score;
    renderRecap();
    // No predicting a finished game: hide the Predict button and
    // close the drawer if it happens to be open at the final whistle.
    document.querySelector("#open-predict").hidden = true;
    setPredictOpen(false);
  }
  if (score.completed && scoreTimer !== null) {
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
      throw new Error(`Timeline request failed: ${response.status}`);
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
  if (events.length > knownEventCount && activeTab !== "timeline"
  && knownEventCount > 0) {
    timelineTabButton.classList.add("has-new");
  }
  knownEventCount = events.length;
  timelineEmptyEl.hidden = events.length > 0;
  // Server sends oldest first; display newest at the top.
  timelineListEl.replaceChildren(...[...events].reverse().map(eventRow));
}

function eventRow(event) {
  const row = document.createElement("li");

  const icon = document.createElement("span");
  icon.className = "icon";
  icon.textContent = EVENT_ICONS[event.kind] ?? "•";

  const when = document.createElement("span");
  when.className = "when";
  when.textContent = league === "la-liga"
  ? (event.clock ?? "")
  : event.period
  ? `Q${event.period} ${event.clock ?? ""}`.trim()
  : (event.clock ?? "");

  const what = document.createElement("span");
  what.className = "what";
  what.textContent = event.team ? `${event.team} — ${event.text}` : event.text;

  row.append(icon, when, what);

  if (event.awayScore != null && event.homeScore != null) {
    const scoreAfter = document.createElement("span");
    scoreAfter.className = "score-after";
    scoreAfter.textContent = `${event.awayScore}–${event.homeScore}`;
    row.append(scoreAfter);
  }
  return row;
}

// --- Voice dictation ------------------------------------------------
// Tap the mic, talk, tap again (or pause) to stop. The transcript
// fills the message box; the user still hits Send, so nothing goes
// out unreviewed. No keyboard opens. Requires HTTPS or localhost
// and a one-time microphone permission.

const SpeechRecognition =
window.SpeechRecognition || window.webkitSpeechRecognition;

if (!SpeechRecognition) {
  // Unsupported browser: hide the button rather than show a dead one.
  micButton.hidden = true;
} else {
  const recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = true;
  recognition.continuous = false;

  let listening = false;
  let textBeforeDictation = "";

  micButton.addEventListener("click", () => {
    if (listening) {
      recognition.stop();
    } else {
      textBeforeDictation = textInput.value.trim();
      recognition.start();
    }
  });

  recognition.onstart = () => {
    listening = true;
    micButton.classList.add("listening");
    micButton.textContent = "⏹";
  };

  recognition.onresult = (event) => {
    const transcript = [...event.results]
      .map((result) => result[0].transcript)
      .join("")
      .trim();
    textInput.value = textBeforeDictation
    ? `${textBeforeDictation} ${transcript}`
    : transcript;
  };

  const stopListening = () => {
    listening = false;
    micButton.classList.remove("listening");
    micButton.textContent = "🎤";
  };
  recognition.onend = stopListening;
  recognition.onerror = stopListening;
}

function connect() {
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  const client = stompClient = new Client({
    brokerURL: `${protocol}://${location.host}/ws`,
    reconnectDelay: 3000,
    onConnect: () => {
      statusEl.textContent = "Connected — you're in this game's chatroom.";
      sendButton.disabled = false;
      // Presence first, so the headcount broadcast triggered by
      // joining the room below reaches us too.
      client.subscribe(`/topic/games/${roomId}/presence`, (frame) => {
        const { count } = JSON.parse(frame.body);
        statusEl.textContent =
        count === 1
        ? "Connected — you're the only one in this game's chatroom."
        : `Connected — ${count} people in this game's chatroom.`;
      });
      // Subscribe to this game's topic. Everyone who opens the same
      // game subscribes to the same topic, so they all see each
      // other's messages — and no other game's.
      client.subscribe(`/topic/games/${roomId}`, (frame) => {
        renderMessage(JSON.parse(frame.body));
      });
    },
    onDisconnect: () => {
      statusEl.textContent = "Disconnected. Reconnecting…";
      sendButton.disabled = true;
    },
    onStompError: (frame) => {
      statusEl.textContent = `Chat error: ${frame.headers.message ?? "unknown"}`;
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
  title.textContent = "Postgame recap — how did your model do?";
  panel.append(title);
  const note = document.createElement("div");
  note.textContent = "Brier score: lower is better (0 perfect, 0.25 coin flip).";
  panel.append(note);
  for (const sc of postedScenarios) {
    const row = document.createElement("div");
    const fmt = (v) => v == null ? "—" : v.toFixed(3);
    row.textContent =
      `${sc.username}: you ${fmt(brier(sc.home, outcome))}` +
      ` · standard ${fmt(brier(sc.std, outcome))}` +
      ` · market ${fmt(brier(sc.market, outcome))}`;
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
  when.textContent = new Date(message.sentAt).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });

  const body = document.createElement("div");
  if (message.text.startsWith("📊SCENARIO|")) {
    body.append(scenarioCard(message.text.slice("📊SCENARIO|".length)));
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
  newPill.textContent = `↓ ${unreadBelow} new`;
  newPill.hidden = false;
}
function hideNewPill() { unreadBelow = 0; newPill.hidden = true; }
messagesEl.addEventListener("scroll", () => {
  if (messagesEl.scrollHeight - messagesEl.scrollTop
      - messagesEl.clientHeight < 120) hideNewPill();
});

function scenarioCard(json) {
  const card = document.createElement("div");
  card.className = "scenario-card";
  let data;
  try { data = JSON.parse(json); } catch { card.textContent = json; return card; }
  const head = document.createElement("div");
  head.className = "scenario-head";
  head.textContent = `📊 My model: home ${data.home}% (fair ${data.fair})`
  + (data.market != null ? ` vs market ${data.market}%` : "")
  + ` · standard ${data.std}%`;
  card.append(head);
  const table = document.createElement("table");
  const header = table.insertRow();
  ["Factor", "Fact", "My weight"].forEach((t) => {
    const th = document.createElement("th"); th.textContent = t; header.append(th);
  });
  (data.factors ?? []).forEach((f) => {
    const row = table.insertRow();
    if (f.weight !== 1) row.className = "scenario-belief";
    [f.name, String(f.fact), f.weight.toFixed(1) + "×"].forEach((t) => {
      const td = row.insertCell(); td.textContent = t;
    });
  });
  card.append(table);
  const share = document.createElement("button");
  share.type = "button";
  share.className = "scenario-share";
  share.textContent = "Share";
  share.addEventListener("click", async () => {
    const text = `${title ?? "BetBuddy"} — my model: home ${data.home}%`
      + (data.market != null ? ` vs market ${data.market}%` : "")
      + ` · standard ${data.std}%. Disagreement, made visible.`;
    const url = location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: "BetBuddy scenario", text, url });
      } else {
        await navigator.clipboard.writeText(text + " " + url);
        share.textContent = "Copied";
        setTimeout(() => { share.textContent = "Share"; }, 2000);
      }
    } catch { /* user cancelled share sheet */ }
  });
  card.append(share);
  return card;
}
