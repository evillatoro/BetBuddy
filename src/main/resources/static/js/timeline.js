import { t, translateEventText } from "./i18n.js";

// Event timeline: scoring plays, flags, and turnovers, newest
// first — the football version of a LoL kill/objective feed.
// Polls on the same 30s beat as the scoreboard and stops when
// the game is final.
//
// Extracted from chat.js as a native ES module. Everything it
// needs from the page arrives as explicit deps; the only way
// back into chat is the onQuote callback (quote this play in
// the composer), so there are no circular imports.

export const EVENT_ICONS = {
  score: "🏈", penalty: "🚩", turnover: "🔁",
  goal: "⚽", "yellow-card": "🟨", "red-card": "🟥", substitution: "🔄",
};

// The quote text for a timeline event: when, team — play, and
// the score after it, wrapped in the localized label. The event
// text itself is quoted as-is; only the label follows the UI
// language.
export function buildTimelineQuote(event, whenText) {
  const eventText = typeof event.text === "string" ? event.text : "";
  const parts = [whenText,
    event.team && eventText ? `${event.team} — ${eventText}` : eventText || event.team,
    event.awayScore != null && event.homeScore != null
      ? `${event.awayScore}–${event.homeScore}` : null,
  ].filter(Boolean);
  return t("timelineQuote", { event: parts.join(" · ") });
}

export function createTimeline({
  gameId, league, apiBase = "/api/espn-data",
  listEl, emptyEl, tabButton, isActive, onQuote,
  fetchFn = (...args) => fetch(...args),
}) {
  let timer = null;
  let knownEventCount = 0;
  let lastEvents = null;

  function start() {
    load();
    timer = setInterval(load, 30_000);
  }

  // Game went final: one last fetch so the final events land,
  // then stop polling.
  function finish() {
    load();
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  async function load() {
    try {
      const response = await fetchFn(`${apiBase}/games/${encodeURIComponent(gameId)}/timeline?league=${encodeURIComponent(league)}`);
      if (!response.ok) {
        throw new Error(t("timelineFailed", { status: response.status }));
      }
      render(await response.json());
    } catch {
      // Keep whatever is already shown; the next poll may succeed.
    }
  }

  function render(events) {
    if (!Array.isArray(events)) return;
    events = events.filter((e) => e && typeof e === "object");
    lastEvents = events;
    if (events.length > knownEventCount && !isActive?.()
    && knownEventCount > 0) {
      tabButton?.classList.add("has-new");
    }
    knownEventCount = events.length;
    if (emptyEl) emptyEl.hidden = events.length > 0;
    // Server sends oldest first; display newest at the top.
    listEl?.replaceChildren(...[...events].reverse().map(eventRow));
  }

  // Language toggle: re-render the last events so when/labels
  // follow the new language without refetching.
  function rerender() {
    if (lastEvents) render(lastEvents);
  }

  // Clicking a timeline event quotes it in the chat composer so
  // users can reference the exact play without retyping it.
  function quote(event, whenText) {
    if (!event || typeof event !== "object") return;
    onQuote?.(buildTimelineQuote(event, whenText));
  }

  function eventRow(event) {
    if (!event || typeof event !== "object") event = {};
    const row = document.createElement("li");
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
    row.setAttribute("aria-label",
      `${t("timelineQuoteHint")}: ${when.textContent} ${what.textContent}`.trim());
    row.addEventListener("click", () => quote(event, when.textContent));
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        quote(event, when.textContent);
      }
    });
    return row;
  }

  return { start, finish, load, render, rerender, quote, eventRow };
}
