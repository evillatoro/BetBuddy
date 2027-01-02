// If index.html is served by Spring Boot (src/main/resources/static),
// this relative URL works as-is. If you run a separate frontend dev
// server (e.g. Vite on http://localhost:5173), change this to
// "http://localhost:8080" and add @CrossOrigin to the controller.
import { t, getLang, initI18n, translateStatus } from "./i18n.js";
import { parseScenario, readMyCalls, dismissRecapReturn,
  pickRecapReturn, isFinalScore, gradeMyCalls,
  trackRecordSummary } from "./scenario.js";
import { brier } from "./predict-math.js";

const API_BASE = "";

const dateInput = document.querySelector("#date");
const groupsSelect = { value: "90", addEventListener() {} };
const leagueSelect = document.querySelector("#league");
const divisionLabel = { hidden: true };
const heading = document.querySelector("#heading");
const modeSelect = { value: "date", addEventListener() {}, dispatchEvent() {} };
const dateLabel = document.querySelector("#date-label");
const teamLabel = { hidden: true };
const teamInput = { value: "", addEventListener() {} };
const teamList = { replaceChildren() {} };
let leagueTeams = [];
const filterInput = document.querySelector("#filter");
const message = document.querySelector("#message");
const gamesSection = document.querySelector("#games");
const retryButton = document.querySelector("#retry");
const clearSearchButton = document.querySelector("#clear-search");
const backToTodayButton = document.querySelector("#back-to-today");

const ALIASES = { uga: "georgia", bama: "alabama", unc: "north carolina",
  barca: "barcelona" };
let allGames = [];
let gamesLoaded = false;
// Multi-date search: typing searches the next 30 days (server-side);
// clearing restores the date-browse list saved on entry.
let searching = false;
let browseGames = null;
let searchSeq = 0;
let searchTimer = null;

// Dim the stale list while a search is in flight so intermediate
// (locally filtered) results never read as final search results.
let searchPending = false;
function setSearchPending(pending) {
    searchPending = pending;
    gamesSection.classList.toggle("searching", pending);
    gamesSection.setAttribute("aria-busy", String(pending));
}

// Reset affordances: clear-search only in a no-match empty state,
// back-to-today whenever the picker is not on today (a far-future
// date with no games must not be a dead end).
function updateResetButtons(emptySearch = false) {
    if (clearSearchButton) clearSearchButton.hidden = !emptySearch;
    if (backToTodayButton) {
        backToTodayButton.hidden = dateInput.value === todayAsInputValue();
    }
}

const kickoffFormat = () => new Intl.DateTimeFormat(
    getLang() === "es" ? "es" : undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
});

function todayAsInputValue() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${month}-${day}`;
}

// On first load and league switch: ask the API for the next date
// that has games (today counts) and set the picker to it.
async function loadNextSchedule() {
    showMessage(() => t("findingNextGames")); showSkeletons();
    try {
        const params = new URLSearchParams({
            league: leagueSelect.value,
            groups: groupsSelect.value,
            // Browser-local date: server is UTC and would skip tonight.
            date: todayAsInputValue(),
            tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
        const response = await fetchWithTimeout(
            `${API_BASE}/api/espn-data/schedule/next?${params}`);
        if (!response.ok) {
            throw new Error(t("nextGamesFailed", { status: response.status }));
        }
        const next = await response.json();
        dateInput.value = next.date;
        updateResetButtons();
        allGames = next.games;
        renderGames();
        if (filterInput.value.trim().length >= 2) {
            runSearch(false, true);
        }
        if (allGames.length === 0) {
            showMessage(() => t("noGames30Days"));
        }
    } catch (error) {
        gamesSection.replaceChildren();
        retryAction = loadNextSchedule;
        showMessage(() => t("couldNotLoadGames", { error: error.message }),
            true, true);
    } finally {
        // Splash is a loading screen, not an error screen: it
        // fades on success, error, and timeout alike so the
        // message, Retry, and controls are reachable.
        hideSplash();
    }
}

// Bounded fetch for the initial load: a hung request must not
// pin the splash (or the page) forever.
async function fetchWithTimeout(url, ms = 30000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
        return await fetch(url, { signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

async function loadTeams() {
    const params = new URLSearchParams({ league: leagueSelect.value });
    const response = await fetch(`${API_BASE}/api/espn-data/teams?${params}`);
    if (!response.ok) {
        throw new Error(t("teamsFailed", { status: response.status }));
    }
    leagueTeams = await response.json();
    // Don't dump every team into the <datalist> at once: college
    // football has 700+ teams and iOS Safari freezes rendering a
    // datalist that large. Options are filled in as the user types
    // (see the teamInput "input" listener below), capped at 20.
}

async function loadTeamSchedule(quiet = false) {
    const query = teamInput.value.trim().toLowerCase();
    if (!query) {
        showMessage(() => t("typeTeamFirst"), true);
        return;
    }
    if (leagueTeams.length === 0) {
        await loadTeams();
    }
    const team = leagueTeams.find((t) => t.displayName.toLowerCase() === query)
    ?? leagueTeams.find((t) => t.displayName.toLowerCase().includes(query));
    if (!team) {
        showMessage(() => t("noTeamMatching", { query: teamInput.value.trim() }), true);
        return;
    }
    teamInput.value = team.displayName;
    if (!quiet) {
        showMessage(() => t("loadingTeamGames", { team: team.displayName })); showSkeletons();
    }
    try {
        const params = new URLSearchParams({ league: leagueSelect.value });
        const response = await fetch(
            `${API_BASE}/api/espn-data/teams/${team.id}/schedule?${params}`);
        if (!response.ok) {
            throw new Error(t("teamScheduleFailed", { status: response.status }));
        }
        allGames = await response.json();
        renderGames();
        if (allGames.length === 0 && !quiet) {
            showMessage(() => t("noUpcomingGames", { team: team.displayName }));
        }
    } catch (error) {
        if (!quiet) {
            showMessage(() => t("couldNotLoadGames", { error: error.message }), true);
        }
    } finally {
    }
}

async function loadSchedule(quiet = false) {
    const date = dateInput.value;
    if (!date) {
        showMessage(() => t("pickDateFirst"), true);
        return;
    }

    if (!quiet) {
        showMessage(() => t("loadingGames")); showSkeletons();
    }

    try {
        const params = new URLSearchParams({ date, groups: groupsSelect.value, league: leagueSelect.value, tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
        const response = await fetch(`${API_BASE}/api/espn-data/schedule?${params}`);
        if (!response.ok) {
            throw new Error(t("scheduleFailed", { status: response.status }));
        }
        allGames = await response.json();
        renderGames();
    } catch (error) {
        if (!quiet) {
            allGames = [];
            gamesSection.replaceChildren();
            retryAction = () => loadSchedule();
            showMessage(() => t("couldNotLoadGames",
                { error: error.message }), true, true);
        }
    } finally {
        if (!quiet) hideSplash();
    }
}

function showSkeletons() {
    gamesSection.replaceChildren(...Array.from({ length: 3 }, () => {
        const card = document.createElement("div");
        card.className = "skeleton";
        card.setAttribute("aria-hidden", "true");
        card.innerHTML = '<div class="bar"></div><div class="bar short"></div>';
        return card;
    }));
}

// Splash once per session (see inline gate in index.html):
// if it was already seen this tab session, it is gone already.
let splashHidden = false;
try {
    splashHidden = sessionStorage.getItem("betbuddy-splash-seen") === "1"
        && !document.querySelector("#splash");
} catch { /* private mode */ }
function hideSplash() {
    if (splashHidden) return;
    splashHidden = true;
    const splash = document.querySelector("#splash");
    if (!splash) return;
    // Brief minimum so a fast load does not flash the brand.
    setTimeout(() => {
        splash.classList.add("done");
        setTimeout(() => splash.remove(), 600);
    }, 500);
}

let chatCounts = {};
let featuredId = null;

function featuredScore(game) {
    let score = 0;
    if (game.homeRank) score += 26 - game.homeRank;
    if (game.awayRank) score += 26 - game.awayRank;
    if (game.homeRank && game.awayRank) score += 20;
    const room = leagueSelect.value === "college-football"
        ? game.id : `${leagueSelect.value}-${game.id}`;
    score += Math.min(30, 10 * Math.log10(1 + (chatCounts[room] ?? 0)));
    const phase = gamePhase(game);
    if (phase === 0) score += 25;
    if (phase === 1 && game.kickoff) {
        const hours = (new Date(game.kickoff) - Date.now()) / 3600000;
        if (hours >= 0 && hours <= 12) score += 15;
    }
    if (phase >= 2) score -= 1000;
    return score;
}

// Group kickoff-sorted games by local calendar day, preserving
// order: [["2027-01-01", [games...]], ...]. Pure, for tests.
function groupGamesByDay(games) {
    const groups = [];
    for (const game of games) {
        const d = game.kickoff ? new Date(game.kickoff) : null;
        const key = d && !Number.isNaN(d)
            ? `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
            : "tbd";
        const last = groups[groups.length - 1];
        if (last && last[0] === key) last[1].push(game);
        else groups.push([key, [game]]);
    }
    return groups;
}

// Highest-scoring game that is not final/postponed, or null.
// Applies in every mode: browse, grouped browse, and search.
function pickFeaturedId(games) {
    const candidates = games.filter((g) => gamePhase(g) < 2);
    return candidates.length
        ? candidates.reduce((best, g) =>
            featuredScore(g) > featuredScore(best) ? g : best).id
        : null;
}

// Split out the featured game so it can pin to the top while the
// rest keep their incoming (kickoff) order for date grouping.
// Pure, for tests.
function pinFeatured(games, id) {
    const featured = id ? games.find((g) => g.id === id) ?? null : null;
    return {
        featured,
        rest: featured ? games.filter((g) => g.id !== id) : games,
    };
}

function dayHeading(game) {
    if (!game.kickoff) return t("tbd");
    return new Intl.DateTimeFormat(getLang() === "es" ? "es" : undefined, {
        weekday: "short", month: "short", day: "numeric",
    }).format(new Date(game.kickoff));
}

async function runSearch(quiet = false, freshBrowse = false) {
    const query = filterInput.value.trim();
    if (query.length < 2) { exitSearch(); return; }
    if (!searching || freshBrowse) browseGames = allGames;
    searching = true;
    const seq = ++searchSeq;
    if (!quiet) {
        setSearchPending(true);
        showMessage(() => t("searchingGames", { query }));
    }
    try {
        const params = new URLSearchParams({
            league: leagueSelect.value, q: query, date: todayAsInputValue(),
        });
        const response = await fetch(
            `${API_BASE}/api/espn-data/schedule/search?${params}`);
        if (seq !== searchSeq) return;
        if (!response.ok) {
            throw new Error(t("searchFailed", { status: response.status }));
        }
        const games = await response.json();
        if (seq !== searchSeq) return;
        allGames = games;
        setSearchPending(false);
        renderGames();
    } catch (error) {
        if (seq === searchSeq && !quiet) {
            setSearchPending(false);
            updateResetButtons(true);
            showMessage(() => t("couldNotLoadGames", { error: error.message }), true);
        }
    }
}

function exitSearch() {
    setSearchPending(false);
    if (!searching) { renderGames(); return; }
    searching = false;
    searchSeq++;
    if (browseGames) {
        allGames = browseGames;
        browseGames = null;
        renderGames();
    } else {
        loadSchedule();
    }
}

function renderGames() {
    gamesLoaded = true;
    hideSplash();
    const filter = (searching || modeSelect.value === "team") ? "" : filterInput.value.trim().toLowerCase();
    const games = allGames
        .filter((game) =>
    !filter ||
    game.homeTeam?.toLowerCase().includes(filter) ||
    game.awayTeam?.toLowerCase().includes(filter) ||
    game.homeAbbr?.toLowerCase() === filter ||
    game.awayAbbr?.toLowerCase() === filter ||
    (ALIASES[filter] && (game.homeTeam?.toLowerCase().includes(ALIASES[filter]) ||
      game.awayTeam?.toLowerCase().includes(ALIASES[filter]))))
        .sort((a, b) => (searching ? 0 : gamePhase(a) - gamePhase(b))
            || new Date(a.kickoff) - new Date(b.kickoff));
    featuredId = pickFeaturedId(games);
    // Group by actual kickoff day whenever the list spans days
    // (search always; browse when a postponed game moved dates).
    // Grouped lists sort by kickoff only, so a rescheduled game
    // sits under its new date, not the planned one. The featured
    // game always pins above the groups; its card meta already
    // shows its full kickoff date, so it needs no heading.
    const grouped = searching || groupGamesByDay(games).length > 1;
    if (grouped) {
        games.sort((a, b) =>
            (a.kickoff ? new Date(a.kickoff) : Infinity)
            - (b.kickoff ? new Date(b.kickoff) : Infinity));
    }
    const { featured, rest } = pinFeatured(games, featuredId);

    if (grouped) {
        const children = featured ? [gameCard(featured)] : [];
        for (const [, dayGames] of groupGamesByDay(rest)) {
            const headingEl = document.createElement("h2");
            headingEl.className = "date-heading";
            headingEl.textContent = dayHeading(dayGames[0]);
            children.push(headingEl, ...dayGames.map(gameCard));
        }
        gamesSection.replaceChildren(...children);
    } else {
        gamesSection.replaceChildren(
            ...[featured, ...rest].filter(Boolean).map(gameCard));
    }
    loadChatCounts();

    if (searchPending) return;
    updateResetButtons(games.length === 0
        && filterInput.value.trim().length >= 2);
    if (searching) {
        const query = filterInput.value.trim();
        showMessage(() => games.length === 0
            ? t("noGamesMatchNext30", { query })
            : t(games.length === 1 ? "searchResultsOne" : "searchResultsMany",
                { count: games.length, query }));
    } else if (allGames.length === 0) {
        showMessage(() => t("noGamesOnDate"));
    } else if (games.length === 0) {
        showMessage(() => t("noGamesMatch", { query: filterInput.value.trim() }));
    } else {
        showMessage(() => t(games.length === 1 ? "gameCountOne" : "gameCountMany", { count: games.length }));
    }
}

async function loadChatCounts() {
    const hints = [...document.querySelectorAll(".chat-hint")];
    if (hints.length === 0) return;
    try {
        const ids = hints.map((h) => h.dataset.room).join(",");
        const response = await fetch(
            `/api/espn-data/chat/counts?ids=${encodeURIComponent(ids)}`);
        if (!response.ok) return;
        const counts = await response.json();
        const changed = JSON.stringify(counts) !== JSON.stringify(chatCounts);
        chatCounts = counts;
        if (changed) { renderGames(); return; }
        for (const hint of hints) {
            const count = counts[hint.dataset.room] ?? 0;
            hint.textContent = count > 0
                ? t(count === 1 ? "commentCountOne" : "commentCountMany", { count })
                : t("beFirstToComment");
            // Purple = activity already in the room; white bold
            // invitation when empty, so both states draw the eye.
            hint.classList.toggle("has-comments", count > 0);
            hint.classList.toggle("no-comments", count === 0);
        }
    } catch { /* hints stay generic */ }
}

function isPostponed(game) {
    return /postpon/i.test(game?.status ?? "");
}

function gamePhase(game) {
    const status = (game.status ?? "").toLowerCase();
    if (/postponed|cancelled|canceled/.test(status)) return 3;
    if (status.includes("final")) return 2;
    if (/quarter|half|live|in progress|end of|overtime|ot\b|\d+'/.test(status)) return 0;
    // Kickoff passed but ESPN status still lagging (scheduled/time):
    // treat as live so featured/live treatment never goes blank.
    if (game.kickoff) {
        const age = Date.now() - new Date(game.kickoff).getTime();
        if (age > 0 && age < 12 * 3600000) return 0;
    }
    return 1;
}

function gameCard(game) {
    // The whole card is a link into that game's chatroom. The ESPN
    // event id is the room key, so everyone who clicks the same game
    // lands in the same room.
    const card = document.createElement("a");
    card.className = "game";
    const separator = game.neutralSite ? t("vs") : t("at");
    const ranked = (rank, name) => rank ? `#${rank} ${name ?? t("tbd")}` : (name ?? t("tbd"));
    const matchupText = `${ranked(game.awayRank, game.awayTeam)} ${separator} ${ranked(game.homeRank, game.homeTeam)}`;
    const chatParams = new URLSearchParams({ gameId: game.id, title: matchupText, league: leagueSelect.value });
    // Predict defaults home advantage to 0 at neutral sites.
    if (game.neutralSite) chatParams.set("neutral", "1");
    card.href = `chat.html?${chatParams}`;
    const phase = gamePhase(game);
    if (phase === 0) card.classList.add("live");
    if (phase === 2) card.classList.add("final");
    if (isPostponed(game) || game.moved) card.classList.add("postponed");

    const matchup = document.createElement("div");
    matchup.className = "matchup";
    // Bowl/playoff games are neutral-site: ESPN still labels one team
    // "home", but nobody is hosting, so say "vs." instead of "at".
    matchup.textContent = matchupText;
    const logos = document.createElement("div");
    logos.className = "team-logos";
    for (const [logo, name] of [[game.awayLogo, game.awayTeam],
                                [game.homeLogo, game.homeTeam]]) {
        if (!logo) continue;
        const img = document.createElement("img");
        img.src = logo;
        img.alt = name ?? "";
        img.loading = "lazy";
        img.onerror = () => img.remove();
        logos.append(img);
    }
    if (game.homeColor) {
        card.style.borderLeft = `6px solid #${game.homeColor}`;
    }
    if (game.id === featuredId) {
        const badge = document.createElement("span");
        badge.className = "featured-badge";
        badge.textContent = t("featured");
        logos.append(badge);
        card.classList.add("featured");
    }
    if (isPostponed(game) || game.moved) {
        const badge = document.createElement("span");
        badge.className = "postponed-badge";
        // "Moved" tells fans plainly the game changed dates, even
        // when ESPN never marks it postponed.
        badge.textContent = t(game.moved ? "moved" : "postponed");
        logos.append(badge);
    }
    card.append(logos, matchup);

    const meta = document.createElement("div");
    meta.className = "meta";

    const parts = [];
    if (isPostponed(game) || game.moved) {
        // kickoff is the rescheduled time when ESPN provides one.
        parts.push(game.kickoff
            ? t("movedTo",
                { date: kickoffFormat().format(new Date(game.kickoff)) })
            : t("postponedTbd"));
    } else if (game.kickoff && phase !== 0) {
        // Live cards skip the (past) kickoff time; the live row
        // carries the quarter/clock instead.
        parts.push(kickoffFormat().format(new Date(game.kickoff)));
    }
    const venue = [game.venue, [game.city, game.state].filter(Boolean).join(", ")]
        .filter(Boolean)
        .join(" · ");
    if (venue) {
        parts.push(venue);
    }
    meta.textContent = parts.join(" · ");

    // ESPN status for upcoming games is just the kickoff time
    // again, so show a countdown instead of duplicating it.
    let statusText = (isPostponed(game) || game.moved) && phase !== 1
        ? "" : translateStatus(game.status);
    if (phase === 1 && game.kickoff) {
        const mins = Math.round((new Date(game.kickoff) - Date.now()) / 60000);
        if (mins > 0 && mins < 1440) {
            const h = Math.floor(mins / 60);
            const m = mins % 60;
            statusText = t("startsIn", { time: (h ? h + "h " : "") + m + "m" });
        } else {
            // Kickoff already shown in meta; don't duplicate as status.
            statusText = "";
        }
    }
    if (phase === 0) {
        // Quarter/clock grouped with the filled LIVE pill, never
        // buried at the end of the gray metadata line.
        const row = document.createElement("div");
        row.className = "live-row";
        const badge = document.createElement("span");
        badge.className = "live-badge";
        badge.textContent = t("live");
        row.append(badge);
        if (!statusText || /^\d/.test(statusText) || /scheduled/i.test(statusText))
            statusText = t("kickoffPassed");
        if (statusText) {
            const status = document.createElement("span");
            status.className = "live-status";
            status.textContent = statusText;
            row.append(status);
        }
        card.append(row);
    } else if (statusText) {
        const status = document.createElement("span");
        status.className = "status";
        status.textContent = statusText;
        meta.append(meta.textContent ? " · " : "", status);
    }

    // Scores are only meaningful once a game has started; ESPN sends
    // "0" for both teams before kickoff, so only show them when the
    // status is no longer a scheduled kickoff time.
    const hasScore = game.homeScore != null && game.awayScore != null &&
    (phase === 0 || phase === 2 ||
     Number(game.homeScore) > 0 || Number(game.awayScore) > 0);
    if (hasScore) {
        const score = document.createElement("div");
        score.className = phase === 0 ? "live-score" : "meta";
        score.textContent =
        `${game.awayTeam} ${game.awayScore} — ${game.homeTeam} ${game.homeScore}`;
        card.append(score);
    }

    const hint = document.createElement("div");
    hint.className = "meta chat-hint";
    hint.dataset.room = leagueSelect.value === "college-football"
        ? game.id : `${leagueSelect.value}-${game.id}`;
    hint.textContent = "";
    card.append(meta, hint);
    if (game.id === featuredId) {
        const why = document.createElement("div");
        why.className = "meta featured-why";
        why.textContent = t("featuredWhy");
        card.append(why);
    }
    return card;
}

let lastMessage = null;
let retryAction = null;
function showMessage(text, isError = false, retry = false) {
    lastMessage = { text, isError, retry };
    message.textContent = typeof text === "function" ? text() : text;
    message.classList.toggle("error", isError);
    if (retryButton) retryButton.hidden = !retry;
}
retryButton?.addEventListener("click", () => {
    if (retryButton) retryButton.hidden = true;
    (retryAction ?? loadNextSchedule)();
});

dateInput.value = todayAsInputValue();
teamInput.addEventListener("change", () => {
    if (modeSelect.value === "team" && teamInput.value.trim()) {
        loadTeamSchedule();
    }
});
modeSelect.addEventListener("change", async () => {
    const byTeam = modeSelect.value === "team";
    dateLabel.hidden = byTeam;
    divisionLabel.hidden = byTeam || !LEAGUE_UI[leagueSelect.value].division;
    teamLabel.hidden = !byTeam;
    document.querySelector("#search").hidden = byTeam;
    if (byTeam) {
        showMessage(() => t("typeTeamToSee"));
        try {
            await loadTeams();
        } catch (error) {
            showMessage(() => t("couldNotLoadTeams", { error: error.message }), true);
        }
        // No auto-focus: on phones it pops the keyboard open and,
        // combined with the datalist, can freeze Safari.
    } else {
loadNextSchedule();

        // Live refresh: every 30 seconds, quietly reload the current view
        // if any shown game is live or about to kick off, so scores update
        // without a manual reload. Pauses while the tab is hidden, and
        // never clobbers the list on a failed refresh.
        function hasLiveOrImminentGame() {
            const now = Date.now();
            return allGames.some((game) => {
                if (!game.kickoff || /final|postponed|cancelled|canceled/i.test(game.status ?? "")) {
                    return false;
                }
                const kickoff = new Date(game.kickoff).getTime();
                return kickoff <= now + 30 * 60 * 1000 && kickoff >= now - 6 * 60 * 60 * 1000;
            });
        }

        setInterval(() => {
            if (document.hidden || !hasLiveOrImminentGame()) {
                return;
            }
            if (modeSelect.value === "team") {
                if (teamInput.value.trim()) {
                    loadTeamSchedule(true);
                }
            } else {
                if (searching) { runSearch(true); } else { loadSchedule(true); }
            }
        }, 30000);
    }
});
teamInput.addEventListener("input", () => {
    const query = teamInput.value.trim().toLowerCase();
    if (query.length < 2) {
        teamList.replaceChildren();
        return;
    }
    const matches = leagueTeams
        .filter((team) => team.displayName.toLowerCase().includes(query))
        .slice(0, 20);
    teamList.replaceChildren(...matches.map((team) => {
        const option = document.createElement("option");
        option.value = team.displayName;
        return option;
    }));
});
teamInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    loadTeamSchedule();
  }
});
dateInput.addEventListener("change", () => {
    updateResetButtons();
    if (searching) {
        searching = false;
        searchSeq++;
        browseGames = null;
        filterInput.value = "";
        savePrefs();
    }
    loadSchedule();
});
groupsSelect.addEventListener("change", loadSchedule);
const LEAGUE_UI = {
    "college-football": { title: "collegeFootballSchedule", placeholder: "placeholderGeorgia", division: true },
    "nfl": { title: "nflSchedule", placeholder: "placeholderFalcons", division: false },
    "la-liga": { title: "laLigaSchedule", placeholder: "placeholderBarcelona", division: false },
};
function applyLeagueUi() {
    const ui = LEAGUE_UI[leagueSelect.value];
    heading.textContent = t(ui.title);
    document.title = t(ui.title);
    filterInput.placeholder = t(ui.placeholder);
}

leagueSelect.addEventListener("change", () => {
    const ui = LEAGUE_UI[leagueSelect.value];
    divisionLabel.hidden = modeSelect.value === "team" || !ui.division;
    leagueTeams = [];
    teamInput.value = "";
    applyLeagueUi();
    if (modeSelect.value === "team") {
        loadTeams().catch((error) => showMessage(() => t("couldNotLoadTeams", { error: error.message }), true));
        showMessage(() => t("typeTeamToSee"));
    } else {
        loadNextSchedule();

        // Live refresh: every 30 seconds, quietly reload the current view
        // if any shown game is live or about to kick off, so scores update
        // without a manual reload. Pauses while the tab is hidden, and
        // never clobbers the list on a failed refresh.
        function hasLiveOrImminentGame() {
            const now = Date.now();
            return allGames.some((game) => {
                if (!game.kickoff || /final|postponed|cancelled|canceled/i.test(game.status ?? "")) {
                    return false;
                }
                const kickoff = new Date(game.kickoff).getTime();
                return kickoff <= now + 30 * 60 * 1000 && kickoff >= now - 6 * 60 * 60 * 1000;
            });
        }

        setInterval(() => {
            if (document.hidden || !hasLiveOrImminentGame()) {
                return;
            }
            if (modeSelect.value === "team") {
                if (teamInput.value.trim()) {
                    loadTeamSchedule(true);
                }
            } else {
                if (searching) { runSearch(true); } else { loadSchedule(true); }
            }
        }, 30000);
    }
});
filterInput.addEventListener("input", () => {
    savePrefs();
    clearTimeout(searchTimer);
    const query = filterInput.value.trim();
    if (query.length < 2) {
        // Spaces-only looks empty but is not: normalize it away.
        if (query.length === 0) filterInput.value = "";
        exitSearch();
        return;
    }
    // Enter the searching state now, not after the debounce, so a
    // re-render in between cannot locally filter the browse list
    // and present those intermediate matches as search results.
    if (!searching) browseGames = allGames;
    searching = true;
    setSearchPending(true);
    showMessage(() => t("searchingGames", { query }));
    searchTimer = setTimeout(() => runSearch(), 300);
});

clearSearchButton?.addEventListener("click", () => {
    filterInput.value = "";
    savePrefs();
    exitSearch();
    filterInput.focus();
});

backToTodayButton?.addEventListener("click", () => {
    dateInput.value = todayAsInputValue();
    filterInput.value = "";
    searching = false;
    searchSeq++;
    browseGames = null;
    setSearchPending(false);
    updateResetButtons();
    savePrefs();
    loadSchedule();
});

function savePrefs() {
    try {
        localStorage.setItem("betbuddy-prefs", JSON.stringify({
            league: leagueSelect.value, mode: modeSelect.value,
            filter: filterInput.value }));
    } catch { /* private mode */ }
}
leagueSelect.addEventListener("change", savePrefs);
modeSelect.addEventListener("change", savePrefs);
try {
    const prefs = JSON.parse(localStorage.getItem("betbuddy-prefs") ?? "{}");
    if (prefs.league) leagueSelect.value = prefs.league;
    if (prefs.mode) modeSelect.value = prefs.mode;
    if (prefs.filter) filterInput.value = prefs.filter;
    if (prefs.league) leagueSelect.dispatchEvent(new Event("change"));
    if (prefs.mode) modeSelect.dispatchEvent(new Event("change"));
} catch { /* ignore corrupt prefs */ }

// Onboarding shows once: first visit reveals it and marks it seen,
// so later visits skip straight to the schedule. The wordmark above
// stays either way. "Got it" dismisses it right away.
const ONBOARDING_SEEN_KEY = "betbuddy-onboarding-seen";
function initOnboarding() {
    const section = document.getElementById("how-it-works");
    if (!section) return;
    let seen = false;
    try { seen = localStorage.getItem(ONBOARDING_SEEN_KEY) === "1"; }
    catch { /* private mode: show it, dismiss still works */ }
    if (seen) return;
    section.hidden = false;
    try { localStorage.setItem(ONBOARDING_SEEN_KEY, "1"); }
    catch { /* private mode */ }
    document.getElementById("how-dismiss")
        ?.addEventListener("click", () => { section.hidden = true; });
}
initOnboarding();

// Recap return: if a game this device posted a scenario in is
// final, one banner brings the fan back to the graded recap.
// The grade must actually be showable: history is last-50, so a
// scenario that aged out gets no banner promising a grade.
let recapReturnPick = null;
let recapReturnScores = {};
let recapReturnGradeable = [];
function renderRecapReturn() {
    const section = document.querySelector("#recap-return");
    const link = document.querySelector("#recap-return-link");
    if (!section || !link) return;
    if (!recapReturnPick) { section.hidden = true; return; }
    const call = recapReturnPick;
    const params = new URLSearchParams({
        gameId: call.gameId, title: call.title ?? "",
        league: call.league, recap: "1" });
    if (call.neutral) params.set("neutral", "1");
    link.href = `chat.html?${params}`;
    link.textContent = t("recapReturn", { title: call.title ?? "" });
    section.hidden = false;
}
let myCallsCache = [];
function renderMyCalls() {
    const body = document.querySelector("#my-calls-body");
    if (!body) return;
    body.replaceChildren();
    const rows = [];
    for (const call of myCallsCache)
        for (const sc of call.scenarios ?? []) rows.push({ call, sc });
    const gradedCount = rows.filter(({ call }) => call.result).length;
    const counts = document.createElement("p");
    counts.textContent = t("myCallsCounts", {
        graded: gradedCount, pending: rows.length - gradedCount });
    body.append(counts);
    if (rows.length === 0) {
        const empty = document.createElement("p");
        empty.textContent = t("myCallsEmpty");
        body.append(empty);
    } else {
        const sum = trackRecordSummary(myCallsCache);
        const fmt = (v) => v == null ? "—" : v.toFixed(3);
        for (const [labelKey, group] of [["recapPregame", sum.pregame],
                ["recapLive", sum.live]]) {
            if (!group.count) continue;
            const line = document.createElement("p");
            line.textContent = t(labelKey) + ": " + t("myCallsSummary", {
                count: group.count, brier: fmt(group.brier),
                market: fmt(group.marketBrier) });
            body.append(line);
        }
        if (sum.smallSample) {
            const note = document.createElement("p");
            note.textContent = t("myCallsSmallSample");
            body.append(note);
        }
        const list = document.createElement("ul");
        for (const { call, sc } of rows.slice(0, 20)) {
            const li = document.createElement("li");
            const a = document.createElement("a");
            const params = new URLSearchParams({ gameId: call.gameId,
                title: call.title ?? "", league: call.league, recap: "1" });
            if (call.neutral) params.set("neutral", "1");
            a.href = `chat.html?${params}`;
            const date = new Date(sc.postedAt ?? call.postedAt)
                .toLocaleDateString();
            const phase = t(sc.phase === "live" ? "liveCall" : "pregameCall");
            const away = Math.round((100 - sc.home) * 10) / 10;
            let detail = t("myCallsPending");
            if (call.result) {
                detail = t("myCallsResult", {
                    homeTeam: sc.ht || call.result.homeTeam,
                    awayTeam: sc.at || call.result.awayTeam,
                    homeScore: call.result.homeScore,
                    awayScore: call.result.awayScore,
                    brier: fmt(brier(sc.home, call.result.outcome)),
                    market: fmt(brier(sc.fairMarket, call.result.outcome)) });
            }
            a.textContent = `${call.title} · ${date} · ${phase} · `
                + `${sc.ht} ${sc.home}% · ${sc.at} ${away}% · ${detail}`;
            li.append(a); list.append(li);
        }
        body.append(list);
    }
    const scope = document.createElement("p");
    scope.textContent = t("myCallsDeviceOnly");
    body.append(scope);
}
async function loadRecapReturn() {
    let storage = null;
    try { storage = localStorage; } catch { return; }
    const allCalls = readMyCalls(storage);
    myCallsCache = allCalls;
    renderMyCalls();
    const calls = allCalls.filter((c) => !c.dismissed);
    if (allCalls.length === 0) return;
    const scores = {};
    await Promise.all(allCalls.slice(0, 20).map(async (call) => {
        try {
            const response = await fetch(
                `/api/espn-data/games/${encodeURIComponent(call.gameId)}`
                + `/score?league=${encodeURIComponent(call.league)}`);
            if (response.ok) {
                scores[`${call.league}:${call.gameId}`] =
                    await response.json();
            }
        } catch { /* no banner on a failed check */ }
    }));
    // Only promise a grade the room can still show.
    const gradeable = [];
    for (const call of calls) {
        if (!isFinalScore(scores[`${call.league}:${call.gameId}`])) continue;
        try {
            const room = call.league === "college-football"
                ? call.gameId : `${call.league}-${call.gameId}`;
            const response = await fetch(
                `/api/espn-data/games/${encodeURIComponent(room)}/chat/history`);
            if (!response.ok) continue;
            const history = await response.json();
            const mine = Array.isArray(history) && history.some((m) =>
                m?.username === call.username && parseScenario(m?.text));
            if (mine) gradeable.push(call);
        } catch { /* skip: cannot verify the grade exists */ }
    }
    myCallsCache = gradeMyCalls(storage, scores);
    renderMyCalls();
    recapReturnScores = scores;
    recapReturnGradeable = gradeable;
    recapReturnPick = pickRecapReturn(gradeable, scores);
    renderRecapReturn();
}
document.querySelector("#recap-return-dismiss")
    ?.addEventListener("click", () => {
        if (!recapReturnPick) return;
        try {
            dismissRecapReturn(localStorage,
                recapReturnPick.league, recapReturnPick.gameId);
            const dismissed = new Set(readMyCalls(localStorage)
                .filter((c) => c.dismissed)
                .map((c) => `${c.league}:${c.gameId}`));
            recapReturnPick = pickRecapReturn(
                recapReturnGradeable.filter((c) =>
                    !dismissed.has(`${c.league}:${c.gameId}`)),
                recapReturnScores);
        } catch { recapReturnPick = null; }
        renderRecapReturn();
    });

loadRecapReturn();

initI18n(() => {
    applyLeagueUi();
    renderRecapReturn();
    renderMyCalls();
    if (gamesLoaded) renderGames();
    else if (lastMessage) showMessage(lastMessage.text, lastMessage.isError, lastMessage.retry);
});
applyLeagueUi();
// Failsafe: even if the initial request hangs past its timeout
// handling, the splash never covers the page indefinitely.
setTimeout(hideSplash, 10000);
if (lastMessage) showMessage(lastMessage.text, lastMessage.isError, lastMessage.retry);
loadNextSchedule();

// Live refresh: every 30 seconds, quietly reload the current view
// if any shown game is live or about to kick off, so scores update
// without a manual reload. Pauses while the tab is hidden, and
// never clobbers the list on a failed refresh.
function hasLiveOrImminentGame() {
    const now = Date.now();
    return allGames.some((game) => {
        if (!game.kickoff || /final|postponed|cancelled|canceled/i.test(game.status ?? "")) {
            return false;
        }
        const kickoff = new Date(game.kickoff).getTime();
        return kickoff <= now + 30 * 60 * 1000 && kickoff >= now - 6 * 60 * 60 * 1000;
    });
}

setInterval(() => {
    if (document.hidden || !hasLiveOrImminentGame()) {
        return;
    }
    if (modeSelect.value === "team") {
        if (teamInput.value.trim()) {
            loadTeamSchedule(true);
        }
    } else {
        if (searching) { runSearch(true); } else { loadSchedule(true); }
    }
}, 30000);
