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

function renderMessage(message) {
  if (message.id != null) {
    if (seenMessageIds.has(message.id)) {
      return;
    }
    seenMessageIds.add(message.id);
  }
  messagesEl.querySelector(".empty")?.remove();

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
  body.textContent = message.text;

  row.append(who, when, body);
  messagesEl.append(row);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  if (activeTab !== "chat") {
    chatTabButton.classList.add("has-new");
  }
}
