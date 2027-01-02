import { t, translateFactorName } from "./i18n.js";
import { formatScore } from "./predict-math.js";

// Scenario cards: a posted prediction rendered as a full-width
// embedded text-message bubble in chat. Data in, card out.
//
// Extracted from chat.js as a native ES module. The only way
// back into chat is the onRemix callback (clicking a card loads
// that scenario into Predict); remix state, the "My scenario"
// snapshot, and Predict wiring stay in chat.js, so there are
// no circular imports.

// Structured payload marker: predict posts marker + JSON so chat
// renders a card instead of a wall of text. Stored as-is in
// history; old plain messages still render as text.
export const SCENARIO_PREFIX = "📊SCENARIO|";

// Parse a chat message into scenario data, or null when it is
// not a (well-formed) scenario. Malformed payloads still render
// as a card/text via scenarioCard; they just never reach recap.
export function parseScenario(text) {
  if (typeof text !== "string" || !text.startsWith(SCENARIO_PREFIX)) {
    return null;
  }
  try {
    const data = JSON.parse(text.slice(SCENARIO_PREFIX.length));
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

// Beginner plain words for a belief weight instead of a bare
// multiplier: "matters twice as much to me" needs no math.
export function weightPhrase(w) {
  w = Number(w);
  if (!Number.isFinite(w)) return t("weightStandardRest");
  if (w === 0) return t("weightNone");
  if (w === 0.5) return t("weightHalf");
  if (w === 2) return t("weightTwice");
  if (w === 3) return t("weightThree");
  const n = Number(w.toFixed(2)).toString();
  return w > 1 ? t("weightMore", { n }) : t("weightLess", { n });
}

// Both sides, named: "Wake Forest 42.5% · Texas 57.5%". A lone
// home % at a neutral site made users post the opposite belief.
export function teamPercentages(homePct, homeTeam, awayTeam) {
  const home = Number(homePct);
  if (!Number.isFinite(home)) return "";
  const away = Math.round((100 - home) * 10) / 10;
  return `${homeTeam} ${home}% · ${awayTeam} ${away}%`;
}

export function scenarioCard(json, username, onRemix, teams = {}, doc = document) {
  const card = doc.createElement("div");
  card.className = "scenario-card";
  card.dataset.json = json;
  if (username) card.dataset.username = username;
  card.style.cursor = "pointer";
  let data;
  try { data = JSON.parse(json); } catch { card.textContent = json; return card; }
  if (!data || typeof data !== "object") {
    card.textContent = typeof json === "string" ? json : "";
    return card;
  }
  if (username) {
    const label = doc.createElement("div");
    label.className = "scenario-label";
    label.textContent = t("scenarioLabel", { username }) + (data.phase === "live" ? " · " + t("liveCall") : data.phase === "pre" ? " · " + t("pregameCall") : "");
    card.append(label);
  }
  const head = doc.createElement("div");
  head.className = "scenario-head";
  const homeTeam = data.ht || teams.homeTeam || t("home");
  const awayTeam = data.at || teams.awayTeam || t("away");
  const complement = (v) => Math.round((100 - Number(v)) * 10) / 10;
  // Headline = the call itself; market/standard demoted to a
  // 14px meta line so the card reads at a glance.
  head.textContent = t("scenarioHead", { homeTeam, awayTeam,
      home: data.home, away: complement(data.home), fair: data.fair });
  card.append(head);
  const meta = doc.createElement("div");
  meta.className = "scenario-meta";
  meta.textContent = ((data.fairMarket != null
      ? t("scenarioVsMarket", { homeTeam, awayTeam,
          market: data.fairMarket, awayMarket: complement(data.fairMarket) })
      : data.market != null
      ? t("scenarioVsMarketRaw", { homeTeam, awayTeam,
          market: data.market, awayMarket: complement(data.market) }) : "")
  + t("scenarioStandard", { homeTeam, awayTeam,
      std: data.std, awayStd: complement(data.std) }))
      .replace(/^\s*(?:·|vs)\s*/, "").trim();
  if (meta.textContent) card.append(meta);
  const scorePair = (value) => Array.isArray(value) && value.length === 2
    && value.every((n) => Number.isFinite(Number(n)))
    ? { home: Number(value[0]), away: Number(value[1]) } : null;
  const yourScore = scorePair(data.yScore);
  const marketScore = scorePair(data.mScore);
  if (yourScore && marketScore) {
    const score = doc.createElement("div");
    score.className = "scenario-score";
    const named = (s) => `${homeTeam} ${formatScore(s, s.home + s.away).split("–")[0]}`
      + `–${awayTeam} ${formatScore(s, s.home + s.away).split("–")[1]}`;
    score.textContent = t("scenarioScore", {
      yours: named(yourScore), market: named(marketScore),
    });
    card.append(score);
  }
  const table = doc.createElement("table");
  const header = table.insertRow();
  [t("factor"), t("fact"), t("myWeight")].forEach((t) => {
    const th = doc.createElement("th"); th.textContent = t; header.append(th);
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
  // No visible Remix button (Eddie, 2027-01-02): tapping the
  // card remixes; first-visit room onboarding teaches that.
  // The hint is visible text (never hover-only) and the card is
  // keyboard-operable: focusable, Enter/Space remixes.
  if (typeof onRemix === "function") {
    const hint = doc.createElement("div");
    hint.className = "scenario-hint";
    hint.textContent = t("remixHint");
    card.append(hint);
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label",
      `${t("remixHint")}: ${head.textContent}`);
    card.addEventListener("click", () => onRemix(data, username));
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onRemix(data, username);
      }
    });
  }
  return card;
}
