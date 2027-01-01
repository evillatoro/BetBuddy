// If index.html is served by Spring Boot (src/main/resources/static),
// this relative URL works as-is. If you run a separate frontend dev
// server (e.g. Vite on http://localhost:5173), change this to
// "http://localhost:8080" and add @CrossOrigin to the controller.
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

const ALIASES = { uga: "georgia", bama: "alabama", unc: "north carolina",
  barca: "barcelona" };
let allGames = [];

const kickoffFormat = new Intl.DateTimeFormat(undefined, {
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
    showMessage("Finding next games…"); showSkeletons();
    try {
        const params = new URLSearchParams({
            league: leagueSelect.value,
            groups: groupsSelect.value,
            // Browser-local date: server is UTC and would skip tonight.
            date: todayAsInputValue(),
        });
        const response = await fetch(`${API_BASE}/api/espn-data/schedule/next?${params}`);
        if (!response.ok) {
            throw new Error(`Next games request failed: ${response.status}`);
        }
        const next = await response.json();
        dateInput.value = next.date;
        allGames = next.games;
        renderGames();
        if (allGames.length === 0) {
            showMessage("No games in the next 30 days — offseason?");
        }
    } catch (error) {
        showMessage(`Could not load games. Is the Spring Boot app running? (${error.message})`, true);
    } finally {
    }
}

async function loadTeams() {
    const params = new URLSearchParams({ league: leagueSelect.value });
    const response = await fetch(`${API_BASE}/api/espn-data/teams?${params}`);
    if (!response.ok) {
        throw new Error(`Teams request failed: ${response.status}`);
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
        showMessage("Type a team name first.", true);
        return;
    }
    if (leagueTeams.length === 0) {
        await loadTeams();
    }
    const team = leagueTeams.find((t) => t.displayName.toLowerCase() === query)
    ?? leagueTeams.find((t) => t.displayName.toLowerCase().includes(query));
    if (!team) {
        showMessage(`No team matching "${teamInput.value.trim()}" in this league.`, true);
        return;
    }
    teamInput.value = team.displayName;
    if (!quiet) {
        showMessage(`Loading ${team.displayName} games…`); showSkeletons();
    }
    try {
        const params = new URLSearchParams({ league: leagueSelect.value });
        const response = await fetch(
            `${API_BASE}/api/espn-data/teams/${team.id}/schedule?${params}`);
        if (!response.ok) {
            throw new Error(`Team schedule request failed: ${response.status}`);
        }
        allGames = await response.json();
        renderGames();
        if (allGames.length === 0 && !quiet) {
            showMessage(`No upcoming games for ${team.displayName}.`);
        }
    } catch (error) {
        if (!quiet) {
            showMessage(`Could not load games. Is the Spring Boot app running? (${error.message})`, true);
        }
    } finally {
    }
}

async function loadSchedule(quiet = false) {
    const date = dateInput.value;
    if (!date) {
        showMessage("Pick a date first.", true);
        return;
    }

    if (!quiet) {
        showMessage("Loading games…"); showSkeletons();
    }

    try {
        const params = new URLSearchParams({ date, groups: groupsSelect.value, league: leagueSelect.value });
        const response = await fetch(`${API_BASE}/api/espn-data/schedule?${params}`);
        if (!response.ok) {
            throw new Error(`Schedule request failed: ${response.status}`);
        }
        allGames = await response.json();
        renderGames();
    } catch (error) {
        if (!quiet) {
            allGames = [];
            gamesSection.replaceChildren();
            showMessage(`Could not load games. Is the Spring Boot app running? (${error.message})`, true);
        }
    } finally {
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

let splashHidden = false;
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

function renderGames() {
    hideSplash();
    const filter = modeSelect.value === "team" ? "" : filterInput.value.trim().toLowerCase();
    const games = allGames
        .filter((game) =>
    !filter ||
    game.homeTeam?.toLowerCase().includes(filter) ||
    game.awayTeam?.toLowerCase().includes(filter) ||
    game.homeAbbr?.toLowerCase() === filter ||
    game.awayAbbr?.toLowerCase() === filter ||
    (ALIASES[filter] && (game.homeTeam?.toLowerCase().includes(ALIASES[filter]) ||
      game.awayTeam?.toLowerCase().includes(ALIASES[filter]))))
        .sort((a, b) => gamePhase(a) - gamePhase(b)
            || new Date(a.kickoff) - new Date(b.kickoff));
    featuredId = games.length
        ? games.reduce((best, g) =>
            featuredScore(g) > featuredScore(best) ? g : best).id
        : null;
    games.sort((a, b) =>
        (b.id === featuredId) - (a.id === featuredId));

    gamesSection.replaceChildren(...games.map(gameCard));
    loadChatCounts();

    if (allGames.length === 0) {
        showMessage("No games scheduled on this date.");
    } else if (games.length === 0) {
        showMessage(`No games match "${filterInput.value.trim()}".`);
    } else {
        showMessage(`${games.length} game${games.length === 1 ? "" : "s"}`);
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
                ? `${count} comment${count === 1 ? "" : "s"}`
                : "Be the first to comment";
        }
    } catch { /* hints stay generic */ }
}

function gamePhase(game) {
    const status = (game.status ?? "").toLowerCase();
    if (/postponed|cancelled|canceled/.test(status)) return 3;
    if (status.includes("final")) return 2;
    if (/quarter|half|live|in progress|end of|overtime|ot\b|\d+'/.test(status)) return 0;
    return 1;
}

function gameCard(game) {
    // The whole card is a link into that game's chatroom. The ESPN
    // event id is the room key, so everyone who clicks the same game
    // lands in the same room.
    const card = document.createElement("a");
    card.className = "game";
    const separator = game.neutralSite ? "vs." : "at";
    const ranked = (rank, name) => rank ? `#${rank} ${name ?? "TBD"}` : (name ?? "TBD");
    const matchupText = `${ranked(game.awayRank, game.awayTeam)} ${separator} ${ranked(game.homeRank, game.homeTeam)}`;
    const chatParams = new URLSearchParams({ gameId: game.id, title: matchupText, league: leagueSelect.value });
    card.href = `chat.html?${chatParams}`;
    if (gamePhase(game) === 0) card.classList.add("live");
    if (gamePhase(game) >= 2) card.classList.add("final");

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
        badge.textContent = "Featured";
        logos.append(badge);
        card.classList.add("featured");
    }
    if (gamePhase(game) === 0) {
        const badge = document.createElement("span");
        badge.className = "live-badge";
        badge.textContent = "● LIVE";
        logos.append(badge);
    }
    card.append(logos, matchup);

    const meta = document.createElement("div");
    meta.className = "meta";

    const parts = [];
    if (game.kickoff) {
        parts.push(kickoffFormat.format(new Date(game.kickoff)));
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
    const phase = gamePhase(game);
    let statusText = game.status;
    if (phase === 1 && game.kickoff) {
        const mins = Math.round((new Date(game.kickoff) - Date.now()) / 60000);
        if (mins > 0) {
            const d = Math.floor(mins / 1440);
            const h = Math.floor((mins % 1440) / 60);
            const m = mins % 60;
            statusText = "starts in " + (d ? d + "d " : "")
                + (h ? h + "h " : "") + m + "m";
        }
    }
    if (statusText) {
        const status = document.createElement("span");
        status.className = "status";
        status.textContent = statusText;
        meta.append(meta.textContent ? " · " : "", status);
    }

    // Scores are only meaningful once a game has started; ESPN sends
    // "0" for both teams before kickoff, so only show them when the
    // status is no longer a scheduled kickoff time.
    const hasScore = game.homeScore != null && game.awayScore != null &&
    (Number(game.homeScore) > 0 || Number(game.awayScore) > 0);
    if (hasScore) {
        const score = document.createElement("div");
        score.className = "meta";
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
    return card;
}

function showMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle("error", isError);
}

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
        showMessage("Type a team name to see its games.");
        try {
            await loadTeams();
        } catch (error) {
            showMessage(`Could not load teams. (${error.message})`, true);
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
                loadSchedule(true);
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
dateInput.addEventListener("change", loadSchedule);
groupsSelect.addEventListener("change", loadSchedule);
const LEAGUE_UI = {
    "college-football": { title: "College Football Schedule", placeholder: "e.g. Georgia", division: true },
    "nfl": { title: "NFL Schedule", placeholder: "e.g. Falcons", division: false },
    "la-liga": { title: "La Liga Schedule", placeholder: "e.g. Barcelona", division: false },
};

leagueSelect.addEventListener("change", () => {
    const ui = LEAGUE_UI[leagueSelect.value];
    divisionLabel.hidden = modeSelect.value === "team" || !ui.division;
    leagueTeams = [];
    teamInput.value = "";
    heading.textContent = ui.title;
    document.title = ui.title;
    filterInput.placeholder = ui.placeholder;
    if (modeSelect.value === "team") {
        loadTeams().catch((error) => showMessage(`Could not load teams. (${error.message})`, true));
        showMessage("Type a team name to see its games.");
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
                loadSchedule(true);
            }
        }, 30000);
    }
});
filterInput.addEventListener("input", () => { savePrefs(); renderGames(); });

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

const I18N = {
    en: { league: "League", view: "View", date: "Date", team: "Team",
        division: "Division", filter: "Search games", byDate: "By date",
        byTeam: "By team", language: "Language" },
    es: { league: "Liga", view: "Vista", date: "Fecha", team: "Equipo",
        division: "División", filter: "Buscar partidos", byDate: "Por fecha",
        byTeam: "Por equipo", language: "Idioma" },
};
const languageSelect = document.querySelector("#language");
function applyLanguage(lang) {
    const dict = I18N[lang] ?? I18N.en;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
        const text = dict[el.dataset.i18n];
        if (text) el.textContent = text;
    });
    document.documentElement.lang = lang;
    try { localStorage.setItem("betbuddy-lang", lang); } catch { /* ignore */ }
}
let savedLang = null;
try { savedLang = localStorage.getItem("betbuddy-lang"); } catch { /* ignore */ }
const initialLang = savedLang
    ?? (navigator.language?.toLowerCase().startsWith("es") ? "es" : "en");
languageSelect.value = initialLang;
applyLanguage(initialLang);
languageSelect.addEventListener("change", () => applyLanguage(languageSelect.value));
const settingsMenu = document.querySelector("#settings-menu");
document.querySelector("#settings-button").addEventListener("click", () => {
    settingsMenu.hidden = !settingsMenu.hidden;
});
document.addEventListener("click", (event) => {
    if (!event.target.closest(".settings")) settingsMenu.hidden = true;
});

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
        loadSchedule(true);
    }
}, 30000);
