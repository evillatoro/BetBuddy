// Shared EN/ES dictionary for both pages. User chat messages and
// team names are never translated; only app UI strings live here.
// Language: localStorage "betbuddy-lang", else the browser language.
export const I18N = {
  en: {
    tagline: "Your Buddy's got a call. Beat it.",
    footerLearn: "Learn Socratic-style: predict, get graded, improve.",
    footerCredit: "Built by Eddie with Muse",
    language: "Language",
    league: "League",
    date: "Date",
    filter: "Search games",
    collegeFootball: "College Football",
    collegeFootballSchedule: "College Football Schedule",
    nflSchedule: "NFL Schedule",
    laLigaSchedule: "La Liga Schedule",
    placeholderGeorgia: "e.g. Georgia",
    placeholderFalcons: "e.g. Falcons",
    placeholderBarcelona: "e.g. Barcelona",
    findingNextGames: "Finding next games…",
    noGames30Days: "No games in the next 30 days — offseason?",
    couldNotLoadGames: "Could not load games. Is the Spring Boot app running? ({error})",
    nextGamesFailed: "Next games request failed: {status}",
    retry: "Retry",
    teamsFailed: "Teams request failed: {status}",
    typeTeamFirst: "Type a team name first.",
    noTeamMatching: "No team matching \"{query}\" in this league.",
    loadingTeamGames: "Loading {team} games…",
    teamScheduleFailed: "Team schedule request failed: {status}",
    noUpcomingGames: "No upcoming games for {team}.",
    pickDateFirst: "Pick a date first.",
    loadingGames: "Loading games…",
    scheduleFailed: "Schedule request failed: {status}",
    noGamesOnDate: "No games scheduled on this date.",
    noGamesMatch: "No games match \"{query}\".",
    searchingGames: "Searching next 30 days for \"{query}\"…",
    searchResultsOne: "{count} game in the next 30 days for \"{query}\"",
    searchResultsMany: "{count} games in the next 30 days for \"{query}\"",
    noGamesMatchNext30: "No games in the next 30 days match \"{query}\".",
    searchFailed: "Search failed: {status}",
    searchScope: "Searches the next 30 days",
    clearSearch: "Clear search",
    backToToday: "Back to today",
    gameCountOne: "{count} game",
    gameCountMany: "{count} games",
    commentCountOne: "{count} comment",
    commentCountMany: "{count} comments",
    beFirstToComment: "Be the first to comment",
    featured: "Featured",
    howItWorksLabel: "How BetBuddy works",
    howItWorksIntro: "Learn to predict games with friends — no betting, just your call against the market and your Buddy.",
    howStepPick: "Pick a game",
    howStepCall: "Make your call",
    howStepGraded: "Get graded",
    gotIt: "Got it",
    featuredNote: "is the game to watch — ranked teams, live action, or the room fans are talking in. Buddy posts its call there before kickoff.",
    postponed: "Postponed",
    postponedNewKickoff: "New kickoff: {date}",
    moved: "Moved",
    movedTo: "Moved to {date}",
    postponedTbd: "New date TBD",
    live: "● LIVE",
    startsIn: "starts in {time}",
    vs: "vs.",
    at: "at",
    tbd: "TBD",
    typeTeamToSee: "Type a team name to see its games.",
    couldNotLoadTeams: "Could not load teams. ({error})",
    view: "View",
    team: "Team",
    division: "Division",
    byDate: "By date",
    byTeam: "By team",
    allGames: "← All games",
    gameChat: "Game chat",
    gameChatTitle: "{title} — Game Chat",
    connecting: "Connecting…",
    away: "Away",
    home: "Home",
    versus: "vs",
    loadingScore: "Loading score…",
    gamePanels: "Game panels",
    chatTab: "Chat",
    timelineTab: "Timeline",
    predictTab: "Predict",
    gameTimeline: "Game timeline",
    timelineEmpty: "No scoring plays, flags, or turnovers yet.",
    timelineQuoteHint: "Tap to quote in chat",
    timelineQuote: "About this play: \"{event}\" ",
    predictHeading: "Your beliefs, priced",
    predictIntro: "Set the game facts, then how much you think each factor matters vs. the market. Entertainment/education only — no betting here.",
    gameFacts: "Game facts",
    beliefWeights: "Your belief weights (1× = market)",
    marketOddsHome: "Market odds (home)",
    marketOddsAway: "Market odds (away)",
    marketOddsDraw: "Market odds (draw)",
    market: "Market",
    marketFair: "Market (fair)",
    noVigTip: "Fair % removes the bookmaker's cut (the vig). Raw odds for both teams add to more than 100%; fair %s add to 100%, so this is the market's real guess.",
    marketRaw: "{team} raw {pct}%",
    marketRawOnly: "raw only — add away odds",
    spreadHome: "Spread (home)",
    gameTotal: "Game total",
    impliedScore: "Implied score",
    impliedScoreLine: "Market {market} · Yours {yours}",
    impliedScoreTip: "Spread = expected winning margin (negative = home favored). Total = expected combined points. The market score splits the total by the spread: -14 with a 54 total means 34–20. Yours keeps the same total and moves the margin with your % — a smaller home % means a closer score. Estimate only.",
    scenarioScore: "Score {yours} vs market {market}",
    helpsTeam: "helps {team}",
    hurtsTeam: "hurts {team}",
    pullsToFifty: "pulls toward 50% · 50%",
    recapCall: "call {homeTeam} {home}% · {awayTeam} {away}%",
    standardModel: "Standard model",
    yourModel: "Your model",
    postScenario: "Preview my scenario",
    previewTitle: "Preview — this is exactly how your card will look",
    previewPublic: "Posting is public: everyone in this room will see this card under the name \"{username}\". You cannot edit or delete it.",
    previewMultiple: "You have already posted {count} scenario(s) in this room. Every scenario is graded separately after the game — posting again does not replace the earlier one(s).",
    previewMultipleFirst: "After the game, this scenario is graded. If you post more scenarios later, every one is graded separately — a new post does not replace this one.",
    confirmPost: "Post it publicly",
    cancelPost: "Keep editing",
    noMessages: "No messages yet. Say something.",
    yourName: "Your name",
    messagePlaceholder: "Message this game's chatroom…",
    send: "Send",
    noGameSelected: "No game selected. Go back and click a game.",
    loadingMarketOdds: "Loading market odds…",
    overUnder: "O/U {value}",
    eloCalculating: "Elo calculating…",
    eloUnavailable: "Elo unavailable — using even",
    eloGames: "{count}g",
    factorStrength: "Team strength edge (Elo)",
    factorHomeAdvantage: "Home advantage (pts)",
    factorWeather: "Bad weather severity",
    factorInjuries: "Key injuries (home)",
    factorRest: "Rest advantage (days)",
    factorCoaching: "Coaching edge (pts)",
    factorStrengthShort: "Team strength edge",
    factorHomeAdvantageShort: "Home advantage",
    factorWeatherShort: "Bad weather severity",
    factorInjuriesShort: "Key injuries",
    factorRestShort: "Rest advantage",
    factorCoachingShort: "Coaching edge",
    fair: "fair {odds}",
    verdictEnterOdds: "Enter market odds to see your edge.",
    verdictAgree: "Your beliefs agree with the fair market on this game.",
    verdictUnderpriced: "Your worldview says the books underprice {team} by {points} points.",
    verdictOverpriced: "Your worldview says the books overprice {team} by {points} points.",
    guest: "Guest",
    scoreUnavailable: "Score unavailable right now",
    scoreFailed: "Score request failed: {status}",
    final: "Final",
    scheduled: "Scheduled",
    timelineFailed: "Timeline request failed: {status}",
    quarter: "Q{period}",
    connected: "Connected — you're in this game's chatroom.",
    connectedAlone: "Connected — you're the only one in this game's chatroom.",
    connectedCount: "Connected — {count} people in this game's chatroom.",
    disconnected: "Disconnected. Reconnecting…",
    chatError: "Chat error: {message}",
    unknown: "unknown",
    recapTitle: "Postgame recap — how did your model do?",
    recapNote: "Closest guess wins. Lower is better: 0 perfect, 0.25 coin flip.",
    brierTip: "Brier score grades a prediction: how far your % was from what happened. Lower is better.",
    recapYou: "you",
    recapStandard: "standard",
    recapMarket: "fair market",
    newMessages: "↓ {count} new",
    scrollDown: "Scroll down",
    scenarioLabel: "{username} · scenario",
    scenarioHead: "📊 My model: {homeTeam} {home}% · {awayTeam} {away}% (fair {fair})",
    scenarioVsMarket: " vs fair market {homeTeam} {market}% · {awayTeam} {awayMarket}%",
    scenarioVsMarketRaw: " vs market {homeTeam} {market}% · {awayTeam} {awayMarket}%",
    scenarioStandard: " · standard {homeTeam} {std}% · {awayTeam} {awayStd}%",
    factor: "Factor",
    fact: "Fact",
    myWeight: "My weight",
    weightTwice: "matters twice as much to me",
    weightThree: "matters three times as much to me",
    weightMore: "matters {n}× as much to me",
    weightHalf: "matters half as much to me",
    weightLess: "matters less to me ({n}×)",
    weightNone: "doesn't matter to me",
    remixNote: "Remixing {username}'s scenario — tweak it and post yours",
    remixHint: "Tap to remix",
    myScenario: "My scenario",
    weightStandardRest: "Everything else: standard",
    predictionPanel: "Prediction panel",
    predictGlossTitle: "New here? Plain words",
    eloGloss: "Elo = team-strength rating. Higher is stronger; +100 Elo is about 64% to win.",
    spreadGloss: "Spread -3.5 = favored by 3.5 points, so that team must win by 4+ to cover. +3.5 = underdog getting 3.5 points.",
    oddsGloss: "Odds -185 = favorite, about 65% before the bookmaker's cut. +154 = underdog, about 39%. Minus = favorite, plus = underdog.",
    weightsGloss: "Weights: 1x = standard importance. 2x = you think this factor matters twice as much. 0x = ignore it.",
    resetSliders: "Reset sliders",
    remixButton: "Remix this call",
  },
  es: {
    tagline: "Tu Buddy ya hizo su llamada. Supérala.",
    footerLearn: "Aprende al estilo socrático: predice, recibe tu nota, mejora.",
    footerCredit: "Creado por Eddie con Muse",
    language: "Idioma",
    league: "Liga",
    date: "Fecha",
    filter: "Buscar partidos",
    collegeFootball: "Fútbol americano universitario",
    collegeFootballSchedule: "Calendario de fútbol americano universitario",
    nflSchedule: "Calendario de la NFL",
    laLigaSchedule: "Calendario de La Liga",
    placeholderGeorgia: "ej. Georgia",
    placeholderFalcons: "ej. Falcons",
    placeholderBarcelona: "ej. Barcelona",
    findingNextGames: "Buscando los próximos partidos…",
    noGames30Days: "No hay partidos en los próximos 30 días — ¿temporada baja?",
    couldNotLoadGames: "No se pudieron cargar los partidos. ¿Está funcionando la aplicación Spring Boot? ({error})",
    nextGamesFailed: "La solicitud de próximos partidos falló: {status}",
    retry: "Reintentar",
    teamsFailed: "La solicitud de equipos falló: {status}",
    typeTeamFirst: "Primero escribe el nombre de un equipo.",
    noTeamMatching: "Ningún equipo coincide con \"{query}\" en esta liga.",
    loadingTeamGames: "Cargando partidos de {team}…",
    teamScheduleFailed: "La solicitud del calendario del equipo falló: {status}",
    noUpcomingGames: "No hay próximos partidos para {team}.",
    pickDateFirst: "Primero elige una fecha.",
    loadingGames: "Cargando partidos…",
    scheduleFailed: "La solicitud del calendario falló: {status}",
    noGamesOnDate: "No hay partidos programados en esta fecha.",
    noGamesMatch: "Ningún partido coincide con \"{query}\".",
    searchingGames: "Buscando \"{query}\" en los próximos 30 días…",
    searchResultsOne: "{count} partido en los próximos 30 días para \"{query}\"",
    searchResultsMany: "{count} partidos en los próximos 30 días para \"{query}\"",
    noGamesMatchNext30: "Ningún partido en los próximos 30 días coincide con \"{query}\".",
    searchFailed: "La búsqueda falló: {status}",
    searchScope: "Busca en los próximos 30 días",
    clearSearch: "Borrar búsqueda",
    backToToday: "Volver a hoy",
    gameCountOne: "{count} partido",
    gameCountMany: "{count} partidos",
    commentCountOne: "{count} comentario",
    commentCountMany: "{count} comentarios",
    beFirstToComment: "Sé la primera persona en comentar",
    featured: "Destacado",
    howItWorksLabel: "Cómo funciona BetBuddy",
    howItWorksIntro: "Aprende a predecir partidos con amigos: sin apuestas, solo tu llamada contra el mercado y tu Buddy.",
    howStepPick: "Elige un partido",
    howStepCall: "Haz tu llamada",
    howStepGraded: "Recibe tu nota",
    gotIt: "Entendido",
    featuredNote: "es el partido para ver: equipos clasificados, acción en vivo o la sala donde hablan los fans. Buddy publica su llamada allí antes del inicio.",
    postponed: "Aplazado",
    postponedNewKickoff: "Nuevo inicio: {date}",
    moved: "Movido",
    movedTo: "Movido al {date}",
    postponedTbd: "Nueva fecha por definir",
    live: "● EN VIVO",
    startsIn: "empieza en {time}",
    vs: "vs.",
    at: "en casa de",
    tbd: "Por definir",
    typeTeamToSee: "Escribe el nombre de un equipo para ver sus partidos.",
    couldNotLoadTeams: "No se pudieron cargar los equipos. ({error})",
    view: "Vista",
    team: "Equipo",
    division: "División",
    byDate: "Por fecha",
    byTeam: "Por equipo",
    allGames: "← Todos los partidos",
    gameChat: "Chat del partido",
    gameChatTitle: "{title} — Chat del partido",
    connecting: "Conectando…",
    away: "Visitante",
    home: "Local",
    versus: "vs",
    loadingScore: "Cargando marcador…",
    gamePanels: "Paneles del partido",
    chatTab: "Chat",
    timelineTab: "Cronología",
    predictTab: "Predecir",
    gameTimeline: "Cronología del partido",
    timelineEmpty: "Aún no hay jugadas de anotación, castigos ni pérdidas de balón.",
    timelineQuoteHint: "Toca para citar en el chat",
    timelineQuote: "Sobre esta jugada: \"{event}\" ",
    predictHeading: "Tus creencias, con precio",
    predictIntro: "Define los datos del partido y luego cuánto crees que importa cada factor frente al mercado. Solo entretenimiento y educación — aquí no se apuesta.",
    gameFacts: "Datos del partido",
    beliefWeights: "Tus pesos de creencia (1× = mercado)",
    marketOddsHome: "Cuotas del mercado (local)",
    marketOddsAway: "Cuotas del mercado (visitante)",
    marketOddsDraw: "Cuotas del mercado (empate)",
    market: "Mercado",
    marketFair: "Mercado (justo)",
    noVigTip: "El % justo quita la comisión de la casa (el vig). Las cuotas sin ajustar de ambos equipos suman más de 100%; los % justos suman 100%, así que esta es la estimación real del mercado.",
    marketRaw: "{team} sin ajustar {pct}%",
    marketRawOnly: "sin ajustar — agrega la cuota visitante",
    spreadHome: "Hándicap (local)",
    gameTotal: "Total del partido",
    impliedScore: "Marcador implícito",
    impliedScoreLine: "Mercado {market} · Tuyo {yours}",
    impliedScoreTip: "El hándicap es el margen de victoria esperado (negativo = local favorito). El total es los puntos combinados esperados. El marcador del mercado reparte el total según el hándicap: -14 con un total de 54 significa 34–20. El tuyo mantiene el mismo total y mueve el margen con tu %: un % local menor significa un marcador más cerrado. Solo una estimación.",
    scenarioScore: "Marcador {yours} vs mercado {market}",
    helpsTeam: "ayuda a {team}",
    hurtsTeam: "perjudica a {team}",
    pullsToFifty: "acerca a 50% · 50%",
    recapCall: "llamada {homeTeam} {home}% · {awayTeam} {away}%",
    standardModel: "Modelo estándar",
    yourModel: "Tu modelo",
    postScenario: "Vista previa de mi escenario",
    previewTitle: "Vista previa — así se verá tu tarjeta exactamente",
    previewPublic: "Publicar es público: todos en esta sala verán esta tarjeta con el nombre \"{username}\". No puedes editarla ni borrarla.",
    previewMultiple: "Ya publicaste {count} escenario(s) en esta sala. Cada escenario se califica por separado después del partido — publicar otro no reemplaza el anterior.",
    previewMultipleFirst: "Después del partido, este escenario se califica. Si publicas más escenarios, cada uno se califica por separado — uno nuevo no reemplaza este.",
    confirmPost: "Publicarlo",
    cancelPost: "Seguir editando",
    noMessages: "Aún no hay mensajes. Di algo.",
    yourName: "Tu nombre",
    messagePlaceholder: "Escribe en el chat de este partido…",
    send: "Enviar",
    noGameSelected: "No se seleccionó ningún partido. Vuelve y haz clic en un partido.",
    loadingMarketOdds: "Cargando cuotas del mercado…",
    overUnder: "Total {value}",
    eloCalculating: "Calculando Elo…",
    eloUnavailable: "Elo no disponible — usando igualdad",
    eloGames: "{count} partidos",
    factorStrength: "Ventaja de fuerza del equipo (Elo)",
    factorHomeAdvantage: "Ventaja de local (pts)",
    factorWeather: "Gravedad del mal tiempo",
    factorInjuries: "Lesiones clave (local)",
    factorRest: "Ventaja de descanso (días)",
    factorCoaching: "Ventaja de entrenador (pts)",
    factorStrengthShort: "Ventaja de fuerza del equipo",
    factorHomeAdvantageShort: "Ventaja de local",
    factorWeatherShort: "Gravedad del mal tiempo",
    factorInjuriesShort: "Lesiones clave",
    factorRestShort: "Ventaja de descanso",
    factorCoachingShort: "Ventaja de entrenador",
    fair: "justa {odds}",
    verdictEnterOdds: "Ingresa las cuotas del mercado para ver tu ventaja.",
    verdictAgree: "Tus creencias coinciden con el mercado justo en este partido.",
    verdictUnderpriced: "Tu visión dice que las casas subestiman a {team} por {points} puntos.",
    verdictOverpriced: "Tu visión dice que las casas sobreestiman a {team} por {points} puntos.",
    guest: "Invitado",
    scoreUnavailable: "Marcador no disponible en este momento",
    scoreFailed: "La solicitud del marcador falló: {status}",
    final: "Final",
    scheduled: "Programado",
    timelineFailed: "La solicitud de la cronología falló: {status}",
    quarter: "C{period}",
    connected: "Conectado — estás en el chat de este partido.",
    connectedAlone: "Conectado — eres la única persona en el chat de este partido.",
    connectedCount: "Conectado — {count} personas en el chat de este partido.",
    disconnected: "Desconectado. Reconectando…",
    chatError: "Error del chat: {message}",
    unknown: "desconocido",
    recapTitle: "Resumen pospartido — ¿cómo le fue a tu modelo?",
    recapNote: "Gana la predicción más cercana. Menor es mejor: 0 perfecto, 0.25 como lanzar una moneda.",
    brierTip: "La puntuación Brier califica una predicción: qué tan lejos estuvo tu % de lo que pasó. Menor es mejor.",
    recapYou: "tú",
    recapStandard: "estándar",
    recapMarket: "mercado justo",
    newMessages: "↓ {count} nuevos",
    scrollDown: "Desplazar hacia abajo",
    scenarioLabel: "{username} · escenario",
    scenarioHead: "📊 Mi modelo: {homeTeam} {home}% · {awayTeam} {away}% (justa {fair})",
    scenarioVsMarket: " vs mercado justo {homeTeam} {market}% · {awayTeam} {awayMarket}%",
    scenarioVsMarketRaw: " vs mercado {homeTeam} {market}% · {awayTeam} {awayMarket}%",
    scenarioStandard: " · estándar {homeTeam} {std}% · {awayTeam} {awayStd}%",
    factor: "Factor",
    fact: "Dato",
    myWeight: "Mi peso",
    weightTwice: "me importa el doble",
    weightThree: "me importa el triple",
    weightMore: "me importa {n}× más",
    weightHalf: "me importa la mitad",
    weightLess: "me importa menos ({n}×)",
    weightNone: "no me importa",
    remixNote: "Rehaciendo el escenario de {username} — ajústalo y publica el tuyo",
    remixHint: "Toca para rehacer",
    myScenario: "Mi escenario",
    weightStandardRest: "Todo lo demás: estándar",
    predictionPanel: "Panel de predicción",
    predictGlossTitle: "¿Nuevo aquí? En palabras simples",
    eloGloss: "Elo = nivel de fuerza del equipo. Más alto es más fuerte; +100 Elo es cerca de 64% de ganar.",
    spreadGloss: "Hándicap -3.5 = favorito por 3.5 puntos, debe ganar por 4+ para cubrir. +3.5 = no favorito que recibe 3.5 puntos.",
    oddsGloss: "Cuotas -185 = favorito, cerca de 65% antes de la comisión. +154 = no favorito, cerca de 39%. Menos = favorito, más = no favorito.",
    weightsGloss: "Pesos: 1x = importancia estándar. 2x = crees que este factor importa el doble. 0x = ignorarlo.",
    resetSliders: "Restablecer controles",
    remixButton: "Rehacer esta llamada",
  },
};

let currentLang = "en";
const listeners = new Set();

export function getLang() { return currentLang; }

export function t(key, vars = {}, lang = currentLang) {
  const text = I18N[lang]?.[key] ?? I18N.en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) =>
    vars[name] != null ? String(vars[name]) : `{${name}}`);
}

export function initialLang() {
  let saved = null;
  try { saved = localStorage.getItem("betbuddy-lang"); } catch { /* ignore */ }
  if (saved === "en" || saved === "es") return saved;
  return navigator.language?.toLowerCase().startsWith("es") ? "es" : "en";
}

export function applyI18n() {
  document.documentElement.lang = currentLang;
  // Native date pickers take their format/calendar language from the
  // input's own lang, not the page text -- without this the picker
  // stayed in English while the rest of the UI was Spanish.
  document.querySelectorAll('input[type="date"]').forEach((el) => {
    el.lang = currentLang === "es" ? "es-ES" : "en-US";
  });
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    el.setAttribute("aria-label", t(el.dataset.i18nAria));
  });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
  document.querySelectorAll("[data-lang]").forEach((button) => {
    const active = button.dataset.lang === currentLang;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

export function setLang(lang, { save = true } = {}) {
  currentLang = lang === "es" ? "es" : "en";
  if (save) {
    try { localStorage.setItem("betbuddy-lang", currentLang); } catch { /* ignore */ }
  }
  applyI18n();
  listeners.forEach((fn) => fn(currentLang));
}

// Wire the EN|ES toggle buttons (present on both pages) and apply
// the initial language. onChange re-renders dynamic content.
export function initI18n(onChange) {
  if (onChange) listeners.add(onChange);
  currentLang = initialLang();
  document.querySelectorAll("[data-lang]").forEach((button) => {
    button.addEventListener("click", () => setLang(button.dataset.lang));
  });
  applyI18n();
  return currentLang;
}

// ESPN status strings ("Final", "Halftime", "End of 3rd Quarter"…)
// arrive in English; translate the known shapes, pass the rest
// (kickoff times, team names) through untouched.
const STATUS_ES = [
  [/^Final(\/OT)?$/i, "Final$1"],
  [/^Scheduled$/i, "Programado"],
  [/^Postponed$/i, "Aplazado"],
  [/^Cancel+ed$/i, "Cancelado"],
  [/^Halftime$/i, "Medio tiempo"],
  [/^End of (\d)(?:st|nd|rd|th) Quarter$/i, "Fin del cuarto $1"],
  [/^(\d)(?:st|nd|rd|th) Quarter$/i, "Cuarto $1"],
  [/^Overtime$/i, "Tiempo extra"],
  [/^In Progress$/i, "En curso"],
  [/^Delayed$/i, "Retrasado"],
  [/^Suspended$/i, "Suspendido"],
  [/^Full Time$/i, "Final"],
  [/^Half Time$/i, "Medio tiempo"],
];
export function translateStatus(status) {
  if (typeof status !== "string" || !status || currentLang !== "es") return status;
  for (const [pattern, replacement] of STATUS_ES) {
    if (pattern.test(status.trim())) return status.trim().replace(pattern, replacement);
  }
  return status;
}

// Timeline play text is ESPN's English narrative; translate the
// recurring football/soccer terms and leave names/numbers alone.
const EVENT_ES = [
  [/\bTouchdown\b/g, "Touchdown"],
  [/\bField Goal\b/g, "Gol de campo"],
  [/\bExtra Point\b/g, "Punto extra"],
  [/\bTwo-Point Conversion\b/g, "Conversión de dos puntos"],
  [/\bSafety\b/g, "Safety"],
  [/\bPenalty\b/g, "Castigo"],
  [/\bInterception\b/g, "Intercepción"],
  [/\bFumble\b/g, "Balón suelto"],
  [/\bGoal\b/g, "Gol"],
  [/\bYellow Card\b/g, "Tarjeta amarilla"],
  [/\bRed Card\b/g, "Tarjeta roja"],
  [/\bSubstitution\b/g, "Sustitución"],
  [/\bOwn Goal\b/g, "Autogol"],
  [/\bPenalty Kick\b/g, "Tiro penal"],
  [/\byard(s)?\b/g, "yarda$1"],
  [/\bpass\b/g, "pase"],
  [/\brun\b/g, "carrera"],
  [/\bfor\b/g, "para"],
  [/\bfrom\b/g, "de"],
];
export function translateEventText(text) {
  if (typeof text !== "string" || !text || currentLang !== "es") return text;
  return EVENT_ES.reduce((acc, [pattern, replacement]) =>
    acc.replace(pattern, replacement), text);
}

// Scenario payloads store canonical English factor names so cards
// render in each reader's language.
const FACTOR_KEYS = {
  "Team strength edge": "factorStrengthShort",
  "Home advantage": "factorHomeAdvantageShort",
  "Bad weather severity": "factorWeatherShort",
  "Key injuries": "factorInjuriesShort",
  "Rest advantage": "factorRestShort",
  "Coaching edge": "factorCoachingShort",
};
export function translateFactorName(name) {
  return FACTOR_KEYS[name] ? t(FACTOR_KEYS[name]) : name;
}
