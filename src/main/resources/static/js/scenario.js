import { t, translateFactorName } from "./i18n.js";
import { formatScore, brier } from "./predict-math.js";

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

// --- Recap return ---------------------------------------------------
// Posting a scenario records the game on this device (no accounts
// yet, so device + username is the identity). When that game goes
// final, the homepage banner brings the fan back to the graded
// recap instead of letting the payoff moment be forgotten.
export const MY_CALLS_KEY = "betbuddy-my-calls";
const MY_CALLS_CAP = 100;

export function readMyCalls(storage) {
  try {
    const parsed = JSON.parse(storage?.getItem(MY_CALLS_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((c) => c && typeof c === "object"
      && c.gameId != null && c.league);
  } catch { return []; }
}

function writeMyCalls(storage, calls) {
  try { storage?.setItem(MY_CALLS_KEY, JSON.stringify(calls)); }
  catch { /* private mode: banner just never shows */ }
}

export function recordMyCall(storage, call) {
  if (!call?.gameId || !call?.league) return;
  const calls = readMyCalls(storage);
  const existing = calls.find((c) => String(c.gameId) === String(call.gameId)
    && c.league === call.league);
  const scenarios = Array.isArray(existing?.scenarios)
    ? [...existing.scenarios] : [];
  if (call.scenario && Number.isFinite(Number(call.scenario.home))) {
    scenarios.push({
      postedAt: Number(call.postedAt) || Date.now(),
      phase: call.scenario.phase === "live" ? "live" : "pre",
      home: Number(call.scenario.home),
      fairMarket: Number.isFinite(Number(call.scenario.fairMarket))
        ? Number(call.scenario.fairMarket)
        : Number.isFinite(Number(call.scenario.market))
          ? Number(call.scenario.market) : null,
      ht: call.scenario.ht ?? "", at: call.scenario.at ?? "",
    });
  }
  const entry = {
    gameId: String(call.gameId), league: call.league,
    title: call.title ?? existing?.title ?? "",
    username: call.username ?? existing?.username ?? "",
    neutral: Boolean(call.neutral ?? existing?.neutral),
    postedAt: Number(call.postedAt) || Date.now(),
    scenarios,
    result: existing?.result ?? null,
    // Dismissal is permanent for the game, even if recorded again.
    dismissed: Boolean(existing?.dismissed),
  };
  const rest = calls.filter((c) => c !== existing);
  rest.push(entry);
  rest.sort((a, b) => (b.postedAt ?? 0) - (a.postedAt ?? 0));
  writeMyCalls(storage, rest.slice(0, MY_CALLS_CAP));
}

export function dismissRecapReturn(storage, league, gameId) {
  const calls = readMyCalls(storage);
  for (const call of calls) {
    if (call.league === league && String(call.gameId) === String(gameId)) {
      call.dismissed = true;
    }
  }
  writeMyCalls(storage, calls);
}

// Postponed/cancelled is not final: no grade exists yet.
export function isFinalScore(score) {
  return Boolean(score?.completed)
    && !/postpon|cancel/i.test(score?.status ?? "");
}

// One banner at a time: the most recently posted final game that
// was not dismissed. scoresByKey maps "league:gameId" -> score.
export function pickRecapReturn(calls, scoresByKey) {
  const candidates = (calls ?? [])
    .filter((c) => !c.dismissed
      && isFinalScore(scoresByKey?.[`${c.league}:${c.gameId}`]))
    .sort((a, b) => (b.postedAt ?? 0) - (a.postedAt ?? 0));
  return candidates[0] ?? null;
}

// --- My calls track record ---------------------------------------
// Storage decision (issue #175): no accounts yet, so the durable
// record lives on this device in localStorage, extending the
// recap-return store with the full scenario payload at post time
// and the final result once graded. It never reconstructs history
// from the last-50/72h chat window, and the UI labels the scope
// honestly: this device only, no cross-device sync. Server-side
// records wait for accounts (a username alone can be spoofed).
export function gradeMyCalls(storage, scoresByKey) {
  const calls = readMyCalls(storage);
  for (const call of calls) {
    const score = scoresByKey?.[`${call.league}:${call.gameId}`];
    if (!isFinalScore(score)) continue;
    const home = Number(score.homeScore), away = Number(score.awayScore);
    if (!Number.isFinite(home) || !Number.isFinite(away)) continue;
    call.result = { homeScore: home, awayScore: away,
      homeTeam: score.homeTeam ?? "", awayTeam: score.awayTeam ?? "",
      outcome: home > away ? 1 : home < away ? 0 : 0.5 };
  }
  writeMyCalls(storage, calls);
  return calls;
}

export function trackRecordSummary(calls) {
  const blank = () => ({ count: 0, brier: null, marketBrier: null });
  const groups = { pregame: blank(), live: blank() };
  const sums = { pregame: [0,0,0], live: [0,0,0] };
  for (const call of calls ?? []) {
    if (!call?.result) continue;
    for (const sc of call.scenarios ?? []) {
      const key = sc.phase === "live" ? "live" : "pregame";
      const b = brier(sc.home, call.result.outcome);
      if (b == null) continue;
      sums[key][0] += b; sums[key][2] += 1;
      const mb = brier(sc.fairMarket, call.result.outcome);
      if (mb != null) sums[key][1] += mb;
    }
  }
  let graded = 0;
  for (const key of ["pregame","live"]) {
    const [b, mb, n] = sums[key];
    groups[key] = { count: n, brier: n ? b/n : null,
      marketBrier: n ? mb/n : null };
    graded += n;
  }
  return { graded, ...groups, smallSample: graded < 20 };
}
