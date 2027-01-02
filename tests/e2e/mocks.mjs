// Deterministic API mocks for the E2E smoke tests.
//
// The frontend talks to /api/espn-data/* and dynamically imports the
// STOMP client from a CDN. Both are intercepted here so the smoke
// tests exercise the real index.html / chat.html / main.js / chat.js
// in a real browser with zero backend and zero network. If a page
// starts calling a new endpoint, add it here — the catch-all returns
// {} so an unmocked call degrades instead of erroring the console.

export const GAME_ID = "401874342";

const inHours = (h) => new Date(Date.now() + h * 3600_000).toISOString();

// Featured candidate (ranked, live) deliberately listed second and
// kicking off later: the homepage must pin it to the top.
export const GAMES = [
  {
    id: "401874001",
    homeTeam: "Miami Hurricanes",
    awayTeam: "Notre Dame Fighting Irish",
    homeAbbr: "MIA",
    awayAbbr: "ND",
    homeRank: 6,
    awayRank: 4,
    homeScore: null,
    awayScore: null,
    homeLogo: null,
    awayLogo: null,
    homeColor: null,
    neutralSite: true,
    venue: "Orange Bowl",
    city: "Miami",
    state: "FL",
    status: "Scheduled",
    kickoff: inHours(2),
  },
  {
    id: GAME_ID,
    homeTeam: "Georgia Bulldogs",
    awayTeam: "BYU Cougars",
    homeAbbr: "UGA",
    awayAbbr: "BYU",
    homeRank: 1,
    awayRank: 8,
    homeScore: "14",
    awayScore: "0",
    homeLogo: null,
    awayLogo: null,
    homeColor: null,
    neutralSite: true,
    venue: "Sugar Bowl",
    city: "New Orleans",
    state: "LA",
    status: "5:19 - 2nd Quarter",
    kickoff: inHours(-1),
  },
];

// More than one message on purpose: the 2027-01-01 regression
// truncated history to exactly one message and blanked the timeline.
// The scenario message also covers the bubble label that caused it.
export const HISTORY = [
  { id: 1, username: "eddie", text: "go dawgs!", sentAt: "2027-01-01T16:55:00Z" },
  { id: 2, username: "Gary", text: "defense looks legit", sentAt: "2027-01-01T16:58:00Z" },
  {
    id: 3,
    username: "eddie",
    text:
      "📊SCENARIO|" +
      JSON.stringify({
        home: 73.5,
        fair: -278,
        fairMarket: 86.3, // no-vig % for -900/+600
        std: 73.5,
        yScore: [31, 23], // implied score, market 34-20 below
        mScore: [34, 20],
        factors: [
          { name: "Team strength edge", fact: 115, weight: 1 },
          { name: "Home advantage", fact: 2.5, weight: 2 },
        ],
      }),
    sentAt: "2027-01-01T17:01:00Z",
  },
  { id: 4, username: "Sally Ann", text: "what a block!", sentAt: "2027-01-01T17:05:00Z" },
];

export const SCORE = {
  homeTeam: "Georgia Bulldogs",
  awayTeam: "BYU Cougars",
  homeScore: "14",
  awayScore: "0",
  status: "5:19 - 2nd Quarter",
  state: "in",
  completed: false,
};

// Server sends oldest first; the page reverses for display.
export const TIMELINE = [
  {
    kind: "turnover", period: 1, clock: "11:44", team: "Georgia Bulldogs",
    text: "BYU fumble recovered by Georgia", awayScore: 0, homeScore: 0,
  },
  {
    kind: "score", period: 2, clock: "14:48", team: "Georgia Bulldogs",
    text: "Blocked punt returned for a touchdown", awayScore: 0, homeScore: 7,
  },
  {
    kind: "score", period: 2, clock: "5:19", team: "Georgia Bulldogs",
    text: "Touchdown pass", awayScore: 0, homeScore: 14,
  },
];

const json = (route, body) =>
  route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

// Minimal STOMP stub: connects immediately, swallows subscriptions
// and publishes. Live-message delivery is out of scope for smoke.
const STOMP_STUB = `
export class Client {
  constructor(opts) { this.opts = opts; this.connected = false; this.subs = {}; this.seq = 1000; }
  activate() { this.connected = true; this.opts.onConnect?.({}); }
  deactivate() { this.connected = false; }
  subscribe(dest, cb) { this.subs[dest] = cb; return { unsubscribe() {} }; }
  publish({ destination, body }) {
    // Echo like the server broadcast: /app/games/{room}/chat -> /topic/games/{room}
    const room = destination.split("/")[3];
    const cb = this.subs["/topic/games/" + room];
    if (!cb) return;
    const msg = JSON.parse(body);
    cb({ body: JSON.stringify({ id: ++this.seq, sentAt: new Date().toISOString(), ...msg }) });
  }
}
`;

export async function mockApis(page, { final = false } = {}) {
  // Pin English so assertions don't depend on the runner's locale.
  await page.addInitScript(() => {
    try {
      // Default English per test, but never overwrite a language
      // the test itself saved (homepage -> room persistence).
      if (!localStorage.getItem("betbuddy-lang"))
        localStorage.setItem("betbuddy-lang", "en");
      localStorage.removeItem("betbuddy-prefs");
    } catch { /* storage unavailable */ }
  });

  await page.route("**/favicon.ico", (route) =>
    route.fulfill({ status: 204, body: "" }));

  await page.route("https://cdn.jsdelivr.net/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: STOMP_STUB }));

  await page.route("**/api/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith("/schedule/next")) {
      return json(route, { date: new Date().toISOString().slice(0, 10), games: GAMES });
    }
    if (pathname.endsWith("/schedule/search") || pathname.endsWith("/schedule")) {
      return json(route, GAMES);
    }
    if (pathname.endsWith("/chat/counts")) {
      return json(route, { [GAME_ID]: HISTORY.length, "401874001": 0 });
    }
    if (pathname.endsWith("/chat/history")) return json(route, HISTORY);
    if (pathname.endsWith("/score")) {
      return json(route, final
        ? { ...SCORE, homeScore: "31", awayScore: "23", status: "Final", state: "post", completed: true }
        : SCORE);
    }
    if (pathname.endsWith("/timeline")) return json(route, TIMELINE);
    if (pathname.endsWith("/odds")) {
      return json(route, {
        homeMoneyline: -900, awayMoneyline: 600, provider: "ESPN BET",
        details: "UGA -14", spread: -14, overUnder: 54,
      });
    }
    if (pathname.endsWith("/elo")) {
      return json(route, {
        edge: 115, homeRating: 1872, awayRating: 1757,
        homeGames: 13, awayGames: 13,
      });
    }
    if (pathname.endsWith("/teams")) return json(route, []);
    return json(route, {});
  });
}

// Collect console errors + uncaught page errors. The init-crash
// regression surfaced exactly this way, so every smoke test asserts
// this stays empty.
export function watchConsole(page) {
  const errors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}
