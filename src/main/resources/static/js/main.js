// If index.html is served by Spring Boot (src/main/resources/static),
// this relative URL works as-is. If you run a separate frontend dev
// server (e.g. Vite on http://localhost:5173), change this to
// "http://localhost:8080" and add @CrossOrigin to the controller.
const API_BASE = "";

const dateInput = document.querySelector("#date");
const groupsSelect = document.querySelector("#groups");
const leagueSelect = document.querySelector("#league");
const divisionLabel = document.querySelector("#division-label");
const heading = document.querySelector("#heading");
const filterInput = document.querySelector("#filter");
const loadButton = document.querySelector("#load");
const message = document.querySelector("#message");
const gamesSection = document.querySelector("#games");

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
    loadButton.disabled = true;
    showMessage("Finding next games…");
    try {
        const params = new URLSearchParams({
            league: leagueSelect.value,
            groups: groupsSelect.value,
        });
        const response = await fetch(`${API_BASE}/api/college-football/schedule/next?${params}`);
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
        loadButton.disabled = false;
    }
}

async function loadSchedule() {
    const date = dateInput.value;
    if (!date) {
        showMessage("Pick a date first.", true);
        return;
    }

    loadButton.disabled = true;
    showMessage("Loading games…");

    try {
        const params = new URLSearchParams({ date, groups: groupsSelect.value, league: leagueSelect.value });
        const response = await fetch(`${API_BASE}/api/college-football/schedule?${params}`);
        if (!response.ok) {
            throw new Error(`Schedule request failed: ${response.status}`);
        }
        allGames = await response.json();
        renderGames();
    } catch (error) {
        allGames = [];
        gamesSection.replaceChildren();
        showMessage(`Could not load games. Is the Spring Boot app running? (${error.message})`, true);
    } finally {
        loadButton.disabled = false;
    }
}

function renderGames() {
    const filter = filterInput.value.trim().toLowerCase();
    const games = allGames
        .filter((game) =>
    !filter ||
    game.homeTeam?.toLowerCase().includes(filter) ||
    game.awayTeam?.toLowerCase().includes(filter))
        .sort((a, b) => new Date(a.kickoff) - new Date(b.kickoff));

    gamesSection.replaceChildren(...games.map(gameCard));

    if (allGames.length === 0) {
        showMessage("No games scheduled on this date.");
    } else if (games.length === 0) {
        showMessage(`No games match "${filterInput.value.trim()}".`);
    } else {
        showMessage(`${games.length} game${games.length === 1 ? "" : "s"}`);
    }
}

function gameCard(game) {
    // The whole card is a link into that game's chatroom. The ESPN
    // event id is the room key, so everyone who clicks the same game
    // lands in the same room.
    const card = document.createElement("a");
    card.className = "game";
    const separator = game.neutralSite ? "vs." : "at";
    const matchupText = `${game.awayTeam ?? "TBD"} ${separator} ${game.homeTeam ?? "TBD"}`;
    const chatParams = new URLSearchParams({ gameId: game.id, title: matchupText, league: leagueSelect.value });
    card.href = `chat.html?${chatParams}`;

    const matchup = document.createElement("div");
    matchup.className = "matchup";
    // Bowl/playoff games are neutral-site: ESPN still labels one team
    // "home", but nobody is hosting, so say "vs." instead of "at".
    matchup.textContent = matchupText;
    card.append(matchup);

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

    if (game.status) {
        const status = document.createElement("span");
        status.className = "status";
        status.textContent = game.status;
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

    card.append(meta);
    return card;
}

function showMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle("error", isError);
}

dateInput.value = todayAsInputValue();
loadButton.addEventListener("click", loadSchedule);
dateInput.addEventListener("change", loadSchedule);
groupsSelect.addEventListener("change", loadSchedule);
const LEAGUE_UI = {
    "college-football": { title: "College Football Schedule", placeholder: "e.g. Georgia", division: true },
    "nfl": { title: "NFL Schedule", placeholder: "e.g. Falcons", division: false },
    "la-liga": { title: "La Liga Schedule", placeholder: "e.g. Barcelona", division: false },
};

leagueSelect.addEventListener("change", () => {
    const ui = LEAGUE_UI[leagueSelect.value];
    divisionLabel.hidden = !ui.division;
    heading.textContent = ui.title;
    document.title = ui.title;
    filterInput.placeholder = ui.placeholder;
    loadNextSchedule();
});
filterInput.addEventListener("input", renderGames);

loadNextSchedule();
