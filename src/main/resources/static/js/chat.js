import { t, getLang, initI18n, translateStatus } from "./i18n.js";
import { brier } from "./predict-math.js";
import { createPredict } from "./predict.js";
import { createTimeline } from "./timeline.js";
import { SCENARIO_PREFIX, parseScenario, scenarioCard, recordMyCall }
  from "./scenario.js";

// The game id in the URL is the chatroom key: ?gameId=401628334&title=...
const params = new URLSearchParams(location.search);
const gameId = params.get("gameId");
const title = params.get("title");
const league = params.get("league") ?? "college-football";
// Prefix soccer room keys so ESPN event ids can't collide
// across leagues in topics or stored history.
const roomId = league === "college-football" ? gameId : `${league}-${gameId}`;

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
const chatTabButton = document.querySelector("#tab-chat");
const timelineTabButton = document.querySelector("#tab-timeline");
const predictTabButton = document.querySelector("#tab-predict");
const timelineEl = document.querySelector("#timeline");
const predictEl = document.querySelector("#predict");
let activeTab = "chat";
let stompClient = null;
const seenMessageIds = new Set();
const postedScenarios = [];
let finalScore = null;
let recapLanded = false;
let lastScore = null;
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
  // No visible room title: the scoreboard is the heading. The
  // matchup title still names the browser tab and carries the
  // rankings the score endpoint does not return.
  document.title = title ? t("gameChatTitle", { title }) : t("gameChat");
}
// "#5 Texas Longhorns vs. #4 Wake Forest…" (or "at" / "en casa de")
// -> ranked scoreboard names. Rank is only applied when the title
// side actually names this team, so a stale title cannot mislabel.
function rankedTeamName(side, name) {
  if (!name || name.startsWith("#")) return name;
  const parts = (title ?? "").split(/\s+(?:vs\.?|en casa de|at)\s+/);
  const part = parts[side === "away" ? 0 : 1]?.trim() ?? "";
  const rank = part.match(/^#(\d+)\s+(.*)$/);
  if (!rank) return name;
  const titled = rank[2].trim();
  return titled === name || titled.includes(name) || name.includes(titled)
    ? `#${rank[1]} ${name}` : name;
}
applyTitle();
if (usernameInput) usernameInput.value = storageGet("chat-username") ?? "";

// One-time room onboarding: first visit explains the tabs and
// tap-to-remix (no visible Remix button); Got it / first reveal
// marks it seen so returning users never see it again.
const ROOM_ONBOARDING_SEEN_KEY = "betbuddy-room-onboarding-seen";
const roomOnboardingEl = document.querySelector("#room-onboarding");
if (roomOnboardingEl && !storageGet(ROOM_ONBOARDING_SEEN_KEY)) {
  roomOnboardingEl.hidden = false;
  storageSet(ROOM_ONBOARDING_SEEN_KEY, "1");
}
document.querySelector("#room-onboard-dismiss")
  ?.addEventListener("click", () => {
    if (roomOnboardingEl) roomOnboardingEl.hidden = true;
    storageSet(ROOM_ONBOARDING_SEEN_KEY, "1");
  });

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
  predict.start();
});
// Tablist keyboard pattern: arrows move + activate, Home/End jump.
for (const [name, button] of Object.entries(TAB_BUTTONS)) {
  button?.addEventListener("keydown", (event) => {
    const names = Object.keys(TAB_BUTTONS);
    const i = names.indexOf(name);
    const next = event.key === "ArrowRight" ? names[(i + 1) % names.length]
      : event.key === "ArrowLeft"
        ? names[(i - 1 + names.length) % names.length]
      : event.key === "Home" ? names[0]
      : event.key === "End" ? names[names.length - 1] : null;
    if (!next) return;
    event.preventDefault();
    TAB_BUTTONS[next]?.focus?.();
    TAB_BUTTONS[next]?.click?.();
  });
}

// Timeline lives in timeline.js; chat only supplies the page
// deps and the quote-into-composer callback.
function quoteIntoChat(quote) {
  if (!textInput) return;
  const draft = textInput.value.trim();
  const max = Number(textInput.maxLength) > 0 ? Number(textInput.maxLength) : 500;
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
const timeline = createTimeline({
  gameId, league,
  listEl: timelineListEl, emptyEl: timelineEmptyEl,
  tabButton: timelineTabButton,
  isActive: () => activeTab === "timeline",
  onQuote: quoteIntoChat,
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
// Predict lives in predict.js; chat supplies the page deps and
// the post-to-chat callback. Remix / "My scenario" state stays
// here and crosses into Predict only through getState/setState.
const predict = createPredict({
  gameId, league, neutralSite: params.get("neutral") === "1",
  getUsername: () => usernameInput?.value.trim() || t("guest"),
  getPhase: () => lastScore?.state === "in" ? "live" : "pre",
  getPostedCount: (username) => postedScenarios
    .filter((sc) => sc.username === username).length,
  onPost: (summary) => {
    if (!stompClient?.connected) return;
    try { stompClient.publish({
      destination: `/app/games/${roomId}/chat`,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        username: usernameInput?.value.trim() || t("guest"),
        text: summary,
      }),
    }); } catch { return; }
    // Remember this game on the device so the homepage can bring
    // the fan back to the graded recap once it is final.
    try {
      recordMyCall(localStorage, {
        gameId, league, title: title ?? "",
        username: usernameInput?.value.trim() || t("guest"),
        neutral: params.get("neutral") === "1",
        scenario: parseScenario(summary),
      });
    } catch { /* private mode */ }
    showTab("chat");
  },
});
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
function restoreMyScenario() {
  if (!myScenarioSnapshot) return;
  const snapshot = myScenarioSnapshot;
  myScenarioSnapshot = null;
  remixUsername = null;
  predict.setState(snapshot);
  renderRemixNote();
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
  if (!myScenarioSnapshot) myScenarioSnapshot = predict.getState();
  const factors = Array.isArray(data.factors) ? data.factors : [];
  predict.setState({
    facts: factors.map((f) => (f && typeof f === "object" ? f.fact : null)),
    weights: factors.map((f) => (f && typeof f === "object" ? f.weight : null)),
  });
  remixUsername = username || t("guest");
  renderRemixNote();
  showTab("predict");
  renderMyScenarioChip();
}
// Scoreboard/recap still write through these two helpers.
function setText(selector, value) {
  const el = document.querySelector(selector);
  if (el) el.textContent = value;
}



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
  scoreboardEl?.classList.toggle("live", score.state === "in");
  setText("#away-name", rankedTeamName("away", score.awayTeam ?? t("away")));
  setText("#home-name", rankedTeamName("home", score.homeTeam ?? t("home")));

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

  try { predict.update(); } catch {}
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
    timeline.finish();
  }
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

function renderRecap() {
  if (!finalScore || postedScenarios.length === 0 || !messagesEl) return;
  const home = Number(finalScore.homeScore);
  const away = Number(finalScore.awayScore);
  const outcome = home > away ? 1 : home < away ? 0 : 0.5;
  document.querySelector("#recap")?.remove();
  const panel = document.createElement("div");
  panel.id = "recap";
  panel.className = "recap";
  panel.tabIndex = -1;
  const title = document.createElement("strong");
  title.textContent = t("recapTitle");
  panel.append(title);
  const note = document.createElement("div");
  note.textContent = t("recapNote");
  panel.append(note);
  // Beginner explanations as visible 14px text, never hover-only.
  for (const key of ["brierTip", "noVigTip"]) {
    const help = document.createElement("div");
    help.className = "scenario-meta";
    help.textContent = t(key);
    panel.append(help);
  }
  for (const [phaseKey, group] of [["recapPregame", postedScenarios.filter(sc=>sc.phase!=="live")],["recapLive", postedScenarios.filter(sc=>sc.phase==="live")]]) {
    if (!group.length) continue;
    const heading=document.createElement("div"); heading.className="scenario-meta"; heading.textContent=t(phaseKey); panel.append(heading);
    for (const sc of group) {
    const row = document.createElement("div");
    const fmt = (v) => v == null || !Number.isFinite(v) ? "—" : v.toFixed(3);
    row.textContent =
      `${sc.username}: ${t("recapCall", {
          homeTeam: sc.ht || finalScore.homeTeam || t("home"),
          awayTeam: sc.at || finalScore.awayTeam || t("away"),
          home: sc.home,
          away: Math.round((100 - Number(sc.home)) * 10) / 10 })}` +
      ` · ${t("recapYou")} ${fmt(brier(sc.home, outcome))}` +
      ` · ${t("recapStandard")} ${fmt(brier(sc.std, outcome))}` +
      ` · ${t("recapMarket")} ${fmt(brier(sc.fairMarket ?? sc.market, outcome))}`;
    panel.append(row);
    }
  }
  messagesEl.prepend(panel);
  if (params.get("recap") === "1" && !recapLanded) {
    recapLanded = true;
    showTab("chat");
    panel.scrollIntoView?.();
    panel.focus?.({ preventScroll: true });
  }
}

function renderMessage(message) {
  if (!message || typeof message !== "object" || !messagesEl) return;
  if (message.id != null) {
    if (seenMessageIds.has(message.id)) return;
    seenMessageIds.add(message.id);
  }
  const text = typeof message.text === "string" ? message.text : "";
  const scenario = parseScenario(text);
  if (scenario) {
    postedScenarios.push({ username: message.username, ...scenario });
    renderRecap();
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
  if (text.startsWith(SCENARIO_PREFIX)) {
    body.append(scenarioCard(
      text.slice(SCENARIO_PREFIX.length), message.username, remixScenario,
      { homeTeam: typeof lastScore !== "undefined" ? lastScore?.homeTeam : undefined,
        awayTeam: typeof lastScore !== "undefined" ? lastScore?.awayTeam : undefined }));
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

// --- Startup ------------------------------------------------------
// Everything above must be initialized before any async work starts:
// a throw during module init previously left timers/history running
// against uninitialized consts (TDZ), truncating history to one
// message and blanking the timeline. Each subsystem is isolated so
// one failure cannot take down the others.
try { initI18n(() => {
  const rerenders = [
    applyTitle, renderStatus, renderRemixNote,
    renderMyScenarioChip,
    () => predict.rerender(), renderRecap,
    () => { if (lastScore) renderScore(lastScore); },
    () => timeline.rerender(),
    () => document.querySelectorAll(".scenario-card[data-json]")
      .forEach((card) => {
        card.replaceWith(scenarioCard(
          card.dataset.json, card.dataset.username, remixScenario));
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
  for (const start of [loadHistory, connect, startScoreboard, timeline.start]) {
    try {
      const result = start();
      if (result?.catch) result.catch(() => {});
    } catch { /* other subsystems still start */ }
  }
}
