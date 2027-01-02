import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
import { I18N, t, setLang, translateStatus, translateEventText } from "../src/main/resources/static/js/i18n.js";
import { predictProb, americanOdds, impliedProb, noVigProb, impliedScore,
  normInv, yourImpliedScore, formatScore, brier }
  from "../src/main/resources/static/js/predict-math.js";
import { createTimeline, buildTimelineQuote, EVENT_ICONS }
  from "../src/main/resources/static/js/timeline.js";
import { SCENARIO_PREFIX, parseScenario, weightPhrase, scenarioCard, teamPercentages,
  MY_CALLS_KEY, recordMyCall, readMyCalls, dismissRecapReturn, pickRecapReturn, isFinalScore,
  gradeMyCalls, trackRecordSummary }
  from "../src/main/resources/static/js/scenario.js";
import { createPredict, predictRow }
  from "../src/main/resources/static/js/predict.js";
const main=fs.readFileSync("src/main/resources/static/js/main.js","utf8");
const chat=fs.readFileSync("src/main/resources/static/js/chat.js","utf8");
const predictSrc=fs.readFileSync("src/main/resources/static/js/predict.js","utf8");
const chatHtml=fs.readFileSync("src/main/resources/static/chat.html","utf8");
const indexHtml=fs.readFileSync("src/main/resources/static/index.html","utf8");
function extract(src,name){const i=src.indexOf(`function ${name}`);let d=0,j=src.indexOf("{",i);for(let k=j;k<src.length;k++){if(src[k]==="{")d++;if(src[k]==="}"&&--d===0)return src.slice(i,k+1);}throw new Error(name);}
let chatCounts={}; const leagueSelect={value:"college-football"};
const gamePhase=g=>g.phase;
const featuredScore=eval(`(${extract(main,"featuredScore")})`);;
test("ranked matchup beats unranked",()=>assert.ok(featuredScore({id:"1",homeRank:1,awayRank:8,phase:1})>featuredScore({id:"2",phase:1})));
test("final penalized",()=>assert.ok(featuredScore({id:"1",homeRank:1,awayRank:2,phase:2})<0));
test("live bonus",()=>assert.ok(featuredScore({id:"1",phase:0})>featuredScore({id:"2",phase:1})));
test("comment heat capped",()=>{chatCounts={"1":100000};assert.ok(featuredScore({id:"1",phase:1})<=30);});
test("brier perfect/coinflip/wrong",()=>{assert.equal(brier(100,1),0);assert.equal(brier(50,1),0.25);assert.equal(brier(0,1),1);assert.equal(brier(null,1),null);});

test("i18n dictionaries have identical keys",()=>{
  assert.deepEqual(Object.keys(I18N.es).sort(), Object.keys(I18N.en).sort());
});
test("i18n values are non-empty strings",()=>{
  for (const dict of Object.values(I18N))
    for (const [key,value] of Object.entries(dict))
      assert.ok(typeof value==="string" && value.trim().length>0, key);
});
test("i18n placeholders match between languages",()=>{
  const vars=(s)=>[...s.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort();
  for (const key of Object.keys(I18N.en))
    assert.deepEqual(vars(I18N.es[key]), vars(I18N.en[key]), key);
});
test("t interpolates and falls back to English",()=>{
  assert.equal(t("gameCountMany",{count:3},"es"),"3 partidos");
  assert.equal(t("startsIn",{time:"2h 5m"},"en"),"starts in 2h 5m");
});

test("weightPhrase plain words",()=>{
  assert.equal(weightPhrase(0),t("weightNone"));
  assert.equal(weightPhrase(0.5),t("weightHalf"));
  assert.equal(weightPhrase(2),t("weightTwice"));
  assert.equal(weightPhrase(3),t("weightThree"));
  assert.equal(weightPhrase(1.5),t("weightMore",{n:"1.5"}));
  assert.equal(weightPhrase(0.75),t("weightLess",{n:"0.75"}));
});
test("remix strings exist EN ES",()=>{
  for(const lang of ["en","es"]) assert.ok(t("remixNote",{username:"eddie"},lang).includes("eddie"));
  assert.equal(t("myScenario",{},"en"),"My scenario");
  assert.equal(t("myScenario",{},"es"),"Mi escenario");
});
test("my scenario chip is purple outline, no emoji",()=>{
  assert.ok(chatHtml.includes('id="my-scenario-chip"'));
  assert.ok(chatHtml.includes("border: 1px solid var(--yours)"));
  assert.ok(chatHtml.includes("color: var(--yours)"));
  const chip=chatHtml.match(/<button id="my-scenario-chip"[\s\S]*?<\/button>/)[0];
  assert.ok(chip.includes(">My scenario</button>"));
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(chip));
});
test("my scenario chip sits inline right of predict heading",()=>{
  // Heading and chip share one flex row, chip after (right of) heading.
  const row=chatHtml.match(
    /<div class="predict-heading-row">[\s\S]*?<\/div>/)[0];
  assert.ok(row.includes('data-i18n="predictHeading"'));
  assert.ok(row.indexOf('data-i18n="predictHeading"') <
    row.indexOf('id="my-scenario-chip"'));
  assert.ok(chatHtml.includes(".predict-heading-row {"));
  assert.ok(chatHtml.includes("justify-content: space-between"));
  // No longer a floating/fixed chip.
  const chipCss=chatHtml.match(/\.my-scenario-chip \{[^}]*\}/)[0];
  assert.ok(!chipCss.includes("position: fixed"));
});
test("predict heading shares timeline heading style",()=>{
  assert.ok(chatHtml.includes("#timeline h2, #predict h2 { margin: 0 0 10px; font-size: 16px; }"));
  assert.ok(chatHtml.includes("#timeline, #predict { padding: 10px 12px; margin-bottom: 8px; }"));
  assert.ok(chatHtml.includes("#timeline h2, #predict h2 { font-size: 16px; margin-bottom: 6px; }"));
});
test("remix snapshots my scenario, chip restores it",()=>{
  const predictFacts=[115,2.5,0,0,0];
  const predictWeights=[1,3,1,1,1];
  const PREDICT_FACTORS=Array.from({length:5},()=>["k","Name",0,0,1,1,(v)=>v]);
  const makeSlider=()=>({value:"",label:{textContent:""},
    closest(){const label=this.label;return{querySelector:()=>label};}});
  const predictFactSliders=Array.from({length:5},makeSlider);
  const predictWeightSliders=Array.from({length:5},makeSlider);
  const remixNote={hidden:true,children:[],
    replaceChildren(...children){this.children=children;},
    append(...children){this.children.push(...children);}};
  const elements={
    "#predict-market":{value:"-900"},
    "#predict-market-away":{value:"600"},
    "#predict-market-draw":{value:""},
    "#predict-spread":{value:"-14"},
    "#predict-total":{value:"54"},
    "#predict-remix":remixNote,
    "#my-scenario-chip":{hidden:true,textContent:""},
  };
  const document={
    querySelector:(s)=>elements[s]??null,
    createElement:(tag)=>({tagName:tag.toUpperCase(),className:"",textContent:""}),
    createTextNode:(text)=>({nodeType:3,textContent:text}),
  };
  const predictTabButton={hidden:false};
  let activeTab="chat";
  let api;
  const showTab=(tab)=>{activeTab=tab;api?.renderMyScenarioChip();};
  // Fake predict.js boundary: same getState/setState contract.
  let updates=0;
  const predict={
    getState:()=>({facts:[...predictFacts],weights:[...predictWeights],
      market:elements["#predict-market"].value,
      marketAway:elements["#predict-market-away"].value,
      marketDraw:elements["#predict-market-draw"].value,
      spread:elements["#predict-spread"].value,
      total:elements["#predict-total"].value}),
    setState:(state)=>{updates++;
      PREDICT_FACTORS.forEach((factor,i)=>{
        const fact=parseFloat(state.facts?.[i]);
        if(!Number.isNaN(fact)){predictFacts[i]=fact;
          predictFactSliders[i].value=fact;}
        const w=parseFloat(state.weights?.[i]);
        if(!Number.isNaN(w)){predictWeights[i]=w;
          predictWeightSliders[i].value=w;
          predictWeightSliders[i].label.textContent=w.toFixed(1)+"×";}
      });
      for(const [key,sel] of [["market","#predict-market"],
          ["marketAway","#predict-market-away"],
          ["marketDraw","#predict-market-draw"],
          ["spread","#predict-spread"],["total","#predict-total"]])
        if(state[key]!=null) elements[sel].value=state[key];
    }};
  api=eval(`(()=>{let remixUsername=null;let myScenarioSnapshot=null;
    ${extract(chat,"renderRemixNote")}
    ${extract(chat,"renderMyScenarioChip")}
    ${extract(chat,"restoreMyScenario")}
    ${extract(chat,"remixScenario")}
    return{remixScenario,restoreMyScenario,renderMyScenarioChip,
      get snapshot(){return myScenarioSnapshot;},
      get remixUsername(){return remixUsername;}};})()`);
  const chip=elements["#my-scenario-chip"];
  assert.equal(chip.hidden,true);
  // Remix Gary: my values are snapshotted, chip appears on Predict.
  api.remixScenario({factors:[
    {fact:80,weight:1},{fact:2.5,weight:2},{fact:5,weight:0.5},
  ]},"Gary");
  assert.deepEqual(predictFacts,[80,2.5,5,0,0]);
  assert.deepEqual(predictWeights,[1,2,0.5,1,1]);
  assert.deepEqual(api.snapshot,
    {facts:[115,2.5,0,0,0],weights:[1,3,1,1,1],market:"-900",
     marketAway:"600",marketDraw:"",spread:"-14",total:"54"});
  assert.equal(activeTab,"predict");
  assert.equal(chip.hidden,false);
  assert.equal(chip.textContent,"My scenario");
  assert.equal(elements["#predict-remix"].hidden,false);
  assert.equal(remixNote.children[1].tagName,"STRONG");
  assert.equal(remixNote.children[1].className,"remix-username");
  assert.equal(remixNote.children[1].textContent,"Gary's");
  // Remixing someone else must not overwrite my snapshot.
  elements["#predict-market"].value="-110";
  elements["#predict-market-away"].value="-110";
  elements["#predict-spread"].value="-3";
  elements["#predict-total"].value="47";
  api.remixScenario({factors:[{fact:0,weight:1}]},"Sally Ann");
  assert.deepEqual(api.snapshot.facts,[115,2.5,0,0,0]);
  assert.deepEqual(api.snapshot.weights,[1,3,1,1,1]);
  // Chip restores facts, weights, and market odds; then hides.
  api.restoreMyScenario();
  assert.deepEqual(predictFacts,[115,2.5,0,0,0]);
  assert.deepEqual(predictWeights,[1,3,1,1,1]);
  assert.equal(predictWeightSliders[1].value,3);
  assert.equal(predictWeightSliders[1].label.textContent,"3.0×");
  assert.equal(elements["#predict-market"].value,"-900");
  assert.equal(elements["#predict-market-away"].value,"600");
  assert.equal(elements["#predict-spread"].value,"-14");
  assert.equal(elements["#predict-total"].value,"54");
  assert.equal(api.snapshot,null);
  assert.equal(api.remixUsername,null);
  assert.equal(elements["#predict-remix"].hidden,true);
  assert.deepEqual(remixNote.children,[]);
  assert.equal(chip.hidden,true);
  assert.ok(updates>=3); // setState per remix/restore
  // Restoring with no snapshot is a no-op.
  assert.doesNotThrow(()=>api.restoreMyScenario());
});
test("remix username is amber bold and XSS-safe",()=>{
  const malicious='<img src=x onerror="alert(1)">';
  const note={hidden:true,children:[],
    replaceChildren(...children){this.children=children;},
    append(...children){this.children.push(...children);}};
  const document={
    querySelector:()=>note,
    createElement:(tag)=>({tagName:tag.toUpperCase(),className:"",textContent:""}),
    createTextNode:(text)=>({nodeType:3,textContent:text}),
  };
  const renderRemixNote=eval(`(()=>{let remixUsername=${JSON.stringify(malicious)};
    ${extract(chat,"renderRemixNote")}
    return renderRemixNote;})()`);
  renderRemixNote();
  assert.equal(note.hidden,false);
  assert.equal(note.children.length,3);
  assert.equal(note.children[0].textContent,"Remixing ");
  assert.equal(note.children[1].tagName,"STRONG");
  assert.equal(note.children[1].className,"remix-username");
  // Markup stays literal text inside the strong element.
  assert.equal(note.children[1].textContent,malicious+"'s");
  assert.ok(note.children[2].textContent.startsWith(" scenario"));
  assert.ok(!extract(chat,"renderRemixNote").includes("innerHTML"));
  assert.ok(chatHtml.includes(
    ".remix-username { color: var(--featured); font-weight: 700; }"));
});

const groupGamesByDay=eval(`(${extract(main,"groupGamesByDay")})`);
test("groupGamesByDay groups consecutive days in order",()=>{
  const games=[
    {id:"1",kickoff:"2027-01-01T21:00:00"},
    {id:"2",kickoff:"2027-01-01T23:30:00"},
    {id:"3",kickoff:"2027-01-08T21:00:00"},
    {id:"4",kickoff:null},
  ];
  const groups=groupGamesByDay(games);
  assert.equal(groups.length,3);
  assert.deepEqual(groups[0][1].map(g=>g.id),["1","2"]);
  assert.deepEqual(groups[1][1].map(g=>g.id),["3"]);
  assert.equal(groups[2][0],"tbd");
  assert.deepEqual(groupGamesByDay([]),[]);
});
test("search strings exist EN ES",()=>{
  for(const lang of ["en","es"]){
    assert.ok(t("searchingGames",{query:"uga"},lang).includes("uga"));
    assert.ok(t("searchResultsMany",{count:3,query:"uga"},lang).includes("3"));
    assert.ok(t("noGamesMatchNext30",{query:"uga"},lang).includes("uga"));
  }
});
test("search honesty: scope label, dimming, reset buttons EN/ES",()=>{
  for(const lang of ["en","es"]){
    assert.ok(t("searchScope",{},lang).includes("30"),lang);
    assert.ok(t("clearSearch",{},lang).length>0,lang);
    assert.ok(t("backToToday",{},lang).length>0,lang);
  }
  assert.ok(indexHtml.includes('data-i18n="searchScope"'));
  assert.ok(indexHtml.includes('id="clear-search"'));
  assert.ok(indexHtml.includes('id="back-to-today"'));
  assert.ok(indexHtml.includes("#games.searching"));
  assert.ok(main.includes("setSearchPending(true)"));
  assert.ok(main.includes("updateResetButtons"));
  assert.ok(main.includes("todayAsInputValue()"));
});

const isPostponed=eval(`(${extract(main,"isPostponed")})`);
const isPostponedOrCancelled=eval(`(${extract(chat,"isPostponedOrCancelled")})`);
test("postponed detection",()=>{
  assert.ok(isPostponed({status:"Postponed"}));
  assert.ok(!isPostponed({status:"Final"}));
  assert.ok(!isPostponed({status:null}));
  assert.ok(!isPostponed(null));
  assert.ok(isPostponedOrCancelled("Postponed"));
  assert.ok(isPostponedOrCancelled("Cancelled"));
  assert.ok(!isPostponedOrCancelled("Final"));
});
test("postponed penalized in featured score",()=>{
  assert.ok(featuredScore({id:"1",homeRank:1,awayRank:2,phase:3})<0);
});
test("postponed game groups under actual kickoff day",()=>{
  const groups=groupGamesByDay([
    {id:"ga",kickoff:"2027-01-01T21:00:00",status:"Scheduled"},
    {id:"tex",kickoff:"2027-01-02T21:00:00",status:"Postponed"},
  ]);
  assert.equal(groups.length,2);
  assert.deepEqual(groups[1][1].map(g=>g.id),["tex"]);
});
test("moved game badge strings and markup EN ES",()=>{
  assert.equal(t("moved",{},"en"),"Moved");
  assert.equal(t("moved",{},"es"),"Movido");
  assert.ok(t("movedTo",{date:"Sat, Jan 2"},"en").includes("Sat, Jan 2"));
  assert.ok(t("movedTo",{date:"sáb, 2 ene"},"es").includes("sáb, 2 ene"));
  assert.ok(main.includes('game.moved ? "moved" : "postponed"'));
  assert.ok(main.includes("tz: Intl.DateTimeFormat()"));
});
test("postponed strings EN ES",()=>{
  assert.equal(t("postponed",{},"en"),"Postponed");
  assert.equal(t("postponed",{},"es"),"Aplazado");
  assert.ok(t("postponedNewKickoff",{date:"Sat"},"en").includes("Sat"));
  assert.ok(t("postponedNewKickoff",{date:"sáb"},"es").includes("sáb"));
  assert.ok(t("postponedTbd",{},"es").length>0);
});

const pickFeaturedId=eval(`(${extract(main,"pickFeaturedId")})`);
const pinFeatured=eval(`(${extract(main,"pinFeatured")})`);
test("pickFeaturedId picks best non-final game, null when none",()=>{
  chatCounts={};
  assert.equal(pickFeaturedId([
    {id:"a",phase:1},
    {id:"b",homeRank:1,awayRank:8,phase:1},
    {id:"c",homeRank:2,phase:1},
  ]),"b");
  // Final/postponed never featured, even if ranked.
  assert.equal(pickFeaturedId([
    {id:"a",homeRank:1,awayRank:2,phase:2},
    {id:"b",homeRank:1,awayRank:2,phase:3},
    {id:"c",phase:1},
  ]),"c");
  assert.equal(pickFeaturedId([{id:"a",phase:2}]),null);
  assert.equal(pickFeaturedId([]),null);
});
test("pinFeatured pins featured, rest keep order for date grouping",()=>{
  const games=[
    {id:"early",kickoff:"2027-01-01T17:00:00",phase:1},
    {id:"same-day",kickoff:"2027-01-01T21:00:00",phase:1},
    {id:"featured",kickoff:"2027-01-02T21:00:00",phase:1},
    {id:"later",kickoff:"2027-01-08T21:00:00",phase:1},
  ];
  const {featured,rest}=pinFeatured(games,"featured");
  assert.equal(featured.id,"featured");
  assert.deepEqual(rest.map(g=>g.id),["early","same-day","later"]);
  const groups=groupGamesByDay(rest);
  assert.equal(groups.length,2);
  assert.deepEqual(groups[0][1].map(g=>g.id),["early","same-day"]);
  assert.deepEqual(groups[1][1].map(g=>g.id),["later"]);
});
test("pinFeatured with no/unknown featured leaves list untouched",()=>{
  const games=[{id:"a"},{id:"b"}];
  assert.deepEqual(pinFeatured(games,null),{featured:null,rest:games});
  assert.deepEqual(pinFeatured(games,"missing"),{featured:null,rest:games});
  assert.deepEqual(pinFeatured([],"a"),{featured:null,rest:[]});
});

// Regression: scenario-label code once landed in predictRow(), where
// `card` is undefined. Module init crashed before the new-messages
// pill existed, so loadHistory threw after rendering message #1 and
// only one history message ever showed.
const document={
  createElement(tag){
    const el={tag,children:[],dataset:{},style:{},
      append(...kids){this.children.push(...kids);},
      prepend(...kids){this.children.unshift(...kids);},
      addEventListener(type,fn){(this.listeners??={})[type]=fn;},
      attrs:{}, setAttribute(k,v){this.attrs[k]=v;}, getAttribute(k){return this.attrs[k];},
      classList:{add(){},remove(){},toggle(){}},
      querySelector(){return null;},
      closest(){return null;},
      insertRow(){const row=document.createElement("tr");this.children.push(row);return row;},
      insertCell(){const cell=document.createElement("td");this.children.push(cell);return cell;}};
    return el;
  },
  querySelector(){return null;},
  querySelectorAll(){return [];},
};
// scenario.js reads the global document at call time; the fake
// const document above only shadows it inside this module.
globalThis.document=document;
test("predictRow builds a slider row without throwing",()=>{
  const parent=document.createElement("div");
  predictRow(parent,"factorHomeAdvantage",2.5,0,6,0.5,(v)=>v,()=>{});
  assert.equal(parent.children.length,1);
  assert.equal(parent.children[0].className,"predict-row");
  // Moved to predict.js; chat.js no longer defines it inline.
  assert.ok(!chat.includes("function predictRow("));
});
test("scenarioCard carries the username scenario label",()=>{
  const card=scenarioCard(JSON.stringify({
    home:73.5,fair:-278,fairMarket:86.3,std:73.5,
    factors:[{name:"Home advantage",fact:2.5,weight:2}],
  }),"eddie");
  assert.equal(card.children[0].className,"scenario-label");
  assert.equal(card.children[0].textContent,"eddie · scenario");
  assert.ok(card.children[1].textContent.includes("Home 73.5% · Away 26.5%"));
  // Market/standard demoted to the 14px meta line under the headline.
  assert.equal(card.children[2].className,"scenario-meta");
  assert.ok(card.children[2].textContent.includes("fair market Home 86.3% · Away 13.7%"));
  assert.equal(card.children[1].title,undefined);
  // Pre-no-vig cards stored raw % as `market`; keep the raw label.
  const old=scenarioCard(JSON.stringify({
    home:73.5,fair:-278,market:90,std:73.5,factors:[],
  }),"eddie");
  assert.ok(old.children[2].textContent.includes("market Home 90% · Away 10%"));
  assert.ok(!old.children[2].textContent.includes("fair market"));
});

test("parseScenario + card click remixes, defaults hidden, sorted",()=>{
  const payload={home:73.5,fair:-278,fairMarket:86.3,std:73.5,factors:[
    {name:"Rest advantage",fact:1,weight:1},
    {name:"Key injuries",fact:1,weight:0.5},
    {name:"Home advantage",fact:2.5,weight:2}]};
  assert.deepEqual(parseScenario(SCENARIO_PREFIX+JSON.stringify(payload)),payload);
  assert.equal(parseScenario("plain chat"),null);
  assert.equal(parseScenario(SCENARIO_PREFIX+"not json"),null);
  assert.equal(parseScenario(SCENARIO_PREFIX+"null"),null);
  assert.equal(parseScenario(null),null);
  const remixes=[];
  const card=scenarioCard(JSON.stringify(payload),"eddie",
    (data,username)=>remixes.push([data,username]));
  card.listeners.click();
  assert.deepEqual(remixes,[[payload,"eddie"]]);
  // Table: header, changed beliefs sorted by impact (2x before
  // 0.5x), then the standard-rest row for the hidden 1x default.
  const rows=card.children[3].children;
  assert.equal(rows.length,4);
  assert.equal(rows[1].children[2].textContent,t("weightTwice"));
  assert.equal(rows[2].children[2].textContent,t("weightHalf"));
  assert.equal(rows[3].children[0].textContent,t("weightStandardRest"));
  // chat.js imports the scenario module; no inline copies remain.
  assert.ok(chat.includes('from "./scenario.js"'));
  assert.ok(!chat.includes("function scenarioCard("));
  assert.ok(!chat.includes("function weightPhrase("));
});

// --- Crash audit regressions ---------------------------------------
// Startup must run after all module consts exist; a sync init throw
// previously left history/timeline running against TDZ consts.
test("chat startup is after pill/icons/predict init, no static STOMP import",()=>{
  const startup=chat.lastIndexOf("loadHistory, connect, startScoreboard, timeline.start");
  assert.ok(startup>chat.indexOf("const newPill"));
  assert.ok(startup>chat.indexOf("const timeline = createTimeline"));
  assert.ok(startup>chat.indexOf("const predict = createPredict"));
  assert.ok(!chat.includes('import { Client }'));
  assert.ok(chat.includes('await import('));
});
test("weightPhrase tolerates malformed weights",()=>{
  assert.equal(weightPhrase(undefined),t("weightStandardRest"));
  assert.equal(weightPhrase("x"),t("weightStandardRest"));
  assert.equal(weightPhrase("2"),t("weightTwice"));
});
test("predictProb from predict-math: facts, weights, weather, malformed",()=>{
  // Even facts -> coin flip; +400 Elo edge -> 1/(1+10^-1) = 90.9%.
  assert.equal(predictProb([0,0,0,0,0],[1,1,1,1,1]),0.5);
  assert.ok(Math.abs(predictProb([400,0,0,0,0],[1,1,1,1,1])-0.9091)<0.001);
  // Belief weight scales the fact: 200 edge at 2x = 400 at 1x.
  assert.equal(predictProb([200,0,0,0,0],[2,1,1,1,1]),
    predictProb([400,0,0,0,0],[1,1,1,1,1]));
  // Severe weather pulls the probability toward 50%.
  const calm=predictProb([400,0,0,0,0],[1,1,1,1,1]);
  const storm=predictProb([400,0,18,0,0],[1,1,1,1,1]);
  assert.ok(storm<calm && storm>0.5);
  // Coaching edge: +1 pt at 1x = +20 Elo; -2 pts at 2x = -80.
  // Values pinned for BuddyMath parity in BuddyServiceTest.
  assert.ok(Math.abs(predictProb([0,0,0,0,0,1],[1,1,1,1,1,1])
    -0.5287505638922686)<1e-12);
  assert.ok(Math.abs(predictProb([0,0,0,0,0,-2],[1,1,1,1,1,2])
    -0.3868631798468569)<1e-12);
  // Old 5-factor arrays still work: coaching defaults to 0.
  assert.equal(predictProb([115,2.5,0,0,0],[1,1,1,1,1]),
    predictProb([115,2.5,0,0,0,0],[1,1,1,1,1,1]));
  // Malformed facts/weights degrade to standard, never NaN.
  assert.equal(predictProb(null,null),0.5);
  assert.equal(predictProb([NaN],["x"]),0.5);
  // chat.js imports the math; it no longer defines it inline.
  assert.ok(chat.includes('from "./predict-math.js"'));
  assert.ok(!chat.includes("function predictProb("));
});
test("odds helpers stay finite on edge input",()=>{
  assert.ok(Number.isFinite(americanOdds(0)));
  assert.ok(Number.isFinite(americanOdds(1)));
  assert.ok(Number.isFinite(americanOdds(NaN)));
  assert.equal(impliedProb(0),null);
  assert.equal(impliedProb("x"),null);
  assert.equal(impliedProb(-100),0.5);
});
test("noVigProb strips the bookmaker cut",()=>{
  // Georgia -900 (90.0% raw) vs BYU +600 (14.3% raw): 90/104.3.
  assert.ok(Math.abs(noVigProb(-900,600)-0.863)<0.001);
  assert.equal(noVigProb(-110,-110),0.5);
  // Both fair sides add to 100%.
  assert.ok(Math.abs(noVigProb(-900,600)+noVigProb(600,-900)-1)<1e-9);
  // Soccer draw joins the total.
  const threeWay=noVigProb(-110,200,250);
  assert.ok(Math.abs(threeWay-
    impliedProb(-110)/(impliedProb(-110)+impliedProb(200)+impliedProb(250)))<1e-9);
  // No away odds -> raw fallback; no home odds -> null.
  assert.equal(noVigProb(-900,null),impliedProb(-900));
  assert.equal(noVigProb(-900,""),impliedProb(-900));
  assert.equal(noVigProb(null,-110),null);
  assert.equal(noVigProb(0,-110),null);
});
test("fair market label and beginner tooltip EN ES",()=>{
  assert.equal(t("marketFair",{},"en"),"Market (fair)");
  assert.equal(t("marketFair",{},"es"),"Mercado (justo)");
  assert.ok(t("noVigTip",{},"en").includes("vig"));
  assert.ok(t("noVigTip",{},"es").includes("vig"));
  assert.equal(t("marketRaw",{team:"Georgia Bulldogs",pct:"90.0"},"en"),"Georgia Bulldogs raw 90.0%");
  assert.equal(t("recapMarket",{},"en"),"fair market");
  assert.equal(t("recapMarket",{},"es"),"mercado justo");
  // Predict markup: away/draw inputs, raw line, dotted tooltip.
  assert.ok(chatHtml.includes('id="predict-market-away"'));
  assert.ok(chatHtml.includes('id="predict-market-draw"'));
  assert.ok(chatHtml.includes('id="predict-mkt-raw"'));
  assert.ok(chatHtml.includes('<details class="no-vig-tip">'));
  assert.ok(!chatHtml.includes("data-i18n-title"));
  assert.ok(chatHtml.includes(".no-vig-tip"));
});
test("scenarioCard tolerates null/malformed payloads",()=>{
  assert.doesNotThrow(()=>scenarioCard("null","eddie"));
  assert.doesNotThrow(()=>scenarioCard("not json","eddie"));
  const card=scenarioCard(JSON.stringify({
    home:60,fair:-150,market:null,std:55,
    factors:[null,{name:"Home advantage",fact:2.5,weight:"x"},
             {name:"Key injuries",fact:1,weight:2}],
  }),"eddie");
  assert.equal(card.children[0].className,"scenario-label");
});
test("i18n translators tolerate non-strings",()=>{
  assert.equal(translateStatus(123),123);
  assert.equal(translateStatus(null),null);
  assert.equal(translateEventText(123),123);
  assert.equal(translateEventText(null),null);
});

// Timeline via direct timeline.js import (fake DOM + fetch).
// timeline.js reads the global document at call time; the fake
// const document above only shadows it inside this module.
globalThis.document=document;
const activeTab="chat"; // renderMessage extraction below reads it
function fakeTimeline(overrides={}){
  const state={rows:[],emptyHidden:false,hasNew:false,quotes:[],urls:[]};
  const timeline=createTimeline({
    gameId:"401874342",league:"college-football",
    listEl:{replaceChildren(...rows){state.rows=rows;}},
    emptyEl:{set hidden(v){state.emptyHidden=v;},get hidden(){return state.emptyHidden;}},
    tabButton:{classList:{add(c){if(c==="has-new")state.hasNew=true;}}},
    isActive:()=>false,
    onQuote:(q)=>state.quotes.push(q),
    fetchFn:async(url)=>{state.urls.push(url);
      return {ok:true,json:async()=>[{kind:"score",text:"TD",period:1,clock:"1:00"}]};},
    ...overrides,
  });
  return {timeline,state};
}
test("timeline render tolerates non-array and malformed events",()=>{
  const {timeline,state}=fakeTimeline();
  assert.doesNotThrow(()=>timeline.render(null));
  assert.doesNotThrow(()=>timeline.render({error:"x"}));
  timeline.render([null,{kind:"score",text:"TD",period:1,clock:"1:00"},42,{}]);
  assert.equal(state.rows.length,2);
  assert.equal(state.emptyHidden,true);
  // Newest first: the {} event was last in, so it renders first.
  assert.equal(state.rows[1].children[0].textContent,EVENT_ICONS.score);
  timeline.render([]);
  assert.equal(state.emptyHidden,false);
  assert.doesNotThrow(()=>timeline.eventRow(null));
  assert.doesNotThrow(()=>timeline.eventRow({text:123,team:"Georgia"}));
  // chat.js imports the timeline; it no longer defines it inline.
  assert.ok(chat.includes('from "./timeline.js"'));
  assert.ok(!chat.includes("function renderTimeline("));
  assert.ok(!chat.includes("const EVENT_ICONS"));
});
test("timeline quote builds label and calls back into chat",()=>{
  const {timeline,state}=fakeTimeline();
  const event={kind:"score",team:"Georgia",text:"TD run",awayScore:0,homeScore:7};
  assert.equal(buildTimelineQuote(event,"Q1 1:00"),
    t("timelineQuote",{event:"Q1 1:00 · Georgia — TD run · 0–7"}));
  timeline.quote(event,"Q1 1:00");
  assert.equal(state.quotes.length,1);
  assert.ok(state.quotes[0].includes("Georgia — TD run"));
  // Malformed events never reach the composer.
  timeline.quote(null,"Q1"); timeline.quote("x","Q1");
  assert.equal(state.quotes.length,1);
  // Missing text/score degrade to whatever parts exist.
  assert.ok(buildTimelineQuote({team:"Georgia"},"").includes("Georgia"));
  assert.doesNotThrow(()=>buildTimelineQuote({text:123},null));
});
test("timeline load fetches by game/league, new events dot the tab",async()=>{
  const {timeline,state}=fakeTimeline();
  await timeline.load();
  assert.equal(state.urls[0],
    "/api/espn-data/games/401874342/timeline?league=college-football");
  assert.equal(state.rows.length,1);
  assert.equal(state.hasNew,false); // first load never dots
  timeline.render([{kind:"score",text:"TD"},{kind:"penalty",text:"Flag"}]);
  assert.equal(state.hasNew,true); // new event while tab inactive
  // Failed fetch keeps whatever is shown, never throws.
  const failing=fakeTimeline({fetchFn:async()=>({ok:false,status:500})});
  await failing.timeline.load();
  assert.equal(failing.state.rows.length,0);
});

const seenMessageIds=new Set();
const postedScenarios=[];
let finalScore=null;
const renderRecap=()=>{};
const getLang=()=>"en";
const usernameInput={value:"eddie"};
const chatTabButton=document.createElement("button");
let unreadBelow=0;
const showNewPill=()=>{};
const hideNewPill=()=>{unreadBelow=0;};
const messagesEl={
  children:[],scrollHeight:100,scrollTop:100,clientHeight:100,
  append(row){this.children.push(row);},
  querySelector(){return null;},
};
const remixScenario=()=>{}; // onRemix callback chat passes in
const renderMessage=eval(`(${extract(chat,"renderMessage")})`);
test("renderMessage tolerates malformed messages, dedupes scenarios",()=>{
  assert.doesNotThrow(()=>renderMessage(null));
  assert.doesNotThrow(()=>renderMessage({id:1,username:"a",text:null,sentAt:"junk"}));
  const scenario={id:2,username:"eddie",sentAt:Date.now(),
    text:'📊SCENARIO|{"home":60,"fair":-150,"market":55,"std":58,"factors":[]}'};
  renderMessage(scenario);
  renderMessage(scenario); // history/live overlap
  assert.equal(postedScenarios.length,1);
});
const roomId="401874342";
const fetch=async()=>({ok:true,json:async()=>[
  {id:10,username:"a",text:"one",sentAt:Date.now()},
  null,
  {id:11,username:"b",text:null,sentAt:"junk"},
  {id:12,username:"c",text:"three",sentAt:Date.now()},
]});
const loadHistory=eval(`(async ${extract(chat,"loadHistory")})`);
test("loadHistory renders past malformed messages",async()=>{
  const before=messagesEl.children.length;
  await loadHistory();
  assert.equal(messagesEl.children.length,before+3);
});

// --- Scroll hint (small-screen bottom fade + chevron) ---------------
test("scroll hint shows only while more sits below the panel",()=>{
  const panel=(over={})=>({hidden:false,scrollHeight:1000,scrollTop:0,
    clientHeight:400,offsetLeft:12,offsetTop:200,offsetWidth:366,
    offsetHeight:400,...over});
  const hint={hidden:true,style:{}};
  const pill={hidden:true};
  const api=eval(`(()=>{
    const messagesEl=${JSON.stringify(panel())};
    const predictEl=${JSON.stringify(panel())};
    let activeTab="chat";
    const document={querySelector:(s)=>
      s==="#scroll-hint" ? hint :
      s===".new-messages-pill" ? pill : null};
    ${extract(chat,"hasMoreBelow")}
    ${extract(chat,"updateScrollHint")}
    return{hasMoreBelow,updateScrollHint,messagesEl,predictEl,
      setTab:(tab)=>{activeTab=tab;}};})()`);
  // Threshold: 24px or less below counts as the bottom.
  assert.equal(api.hasMoreBelow(panel({scrollTop:576})),false);
  assert.equal(api.hasMoreBelow(panel({scrollTop:575})),true);
  assert.equal(api.hasMoreBelow(panel({scrollHeight:400})),false);
  assert.equal(api.hasMoreBelow(panel({hidden:true})),false);
  assert.equal(api.hasMoreBelow(null),false);
  // Chat, scrolled up: hint overlays the panel's bottom edge,
  // inside its border (56px tall, so top = bottom - 57).
  api.updateScrollHint();
  assert.equal(hint.hidden,false);
  assert.equal(hint.style.left,"13px");
  assert.equal(hint.style.width,"364px");
  assert.equal(hint.style.top,"543px");
  // Scrolled to the bottom: hides.
  api.messagesEl.scrollTop=600;
  api.updateScrollHint();
  assert.equal(hint.hidden,true);
  // Predict tab: same rule against the predict panel.
  api.setTab("predict");
  api.updateScrollHint();
  assert.equal(hint.hidden,false);
  api.predictEl.scrollTop=600;
  api.updateScrollHint();
  assert.equal(hint.hidden,true);
  // Timeline tab never shows it.
  api.setTab("timeline");
  api.messagesEl.scrollTop=0;
  api.updateScrollHint();
  assert.equal(hint.hidden,true);
  // New-messages pill up: pill wins, no double cue.
  api.setTab("chat");
  pill.hidden=false;
  api.updateScrollHint();
  assert.equal(hint.hidden,true);
  pill.hidden=true;
  api.updateScrollHint();
  assert.equal(hint.hidden,false);
});
test("scroll hint markup/CSS: small screens only, fade + chevron",()=>{
  const hint=chatHtml.match(
    /<button id="scroll-hint"[\s\S]*?<\/button>/)[0];
  assert.ok(hint.includes('type="button"'));
  assert.ok(hint.includes('data-i18n-aria="scrollDown"'));
  assert.ok(hint.includes("hidden"));
  assert.ok(hint.includes(
    '<span class="scroll-chevron" aria-hidden="true"></span>'));
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(hint));
  // Hidden by default; only the <=600px block displays it.
  assert.ok(chatHtml.includes(".scroll-hint { display: none; }"));
  const smallScreen=chatHtml.slice(
    chatHtml.lastIndexOf("@media (max-width: 600px)"));
  assert.ok(smallScreen.includes(".scroll-hint:not([hidden])"));
  // Bottom fade into the panel colour. It catches taps itself:
  // pointer-events none let them fall through to a scenario card
  // under the fade in Chat, jumping to Predict.
  assert.ok(chatHtml.includes(
    "background: linear-gradient(to bottom, transparent, var(--card) 78%);"));
  assert.ok(chatHtml.includes("pointer-events: auto"));
  assert.ok(!chatHtml.includes("pointer-events: none"));
  assert.ok(chatHtml.includes("height: 56px"));
  // CSS chevron points down; bounce respects reduced motion.
  assert.ok(chatHtml.includes("transform: rotate(45deg)"));
  assert.ok(chatHtml.includes(
    "@media (prefers-reduced-motion: reduce) {\n    .scroll-chevron { animation: none; }"));
  // main anchors the absolutely-positioned overlay.
  assert.ok(chatHtml.includes("position: relative;"));
});
test("scroll hint click scrolls active panel only, never switches tab",()=>{
  const panel=()=>({hidden:false,scrollHeight:1000,scrollTop:0,
    clientHeight:400,scrolledTo:null,
    scrollTo(opts){this.scrolledTo=opts;}});
  const api=eval(`(()=>{
    const messagesEl=${JSON.stringify(panel())};
    const predictEl=${JSON.stringify(panel())};
    // JSON drops scrollTo; restore it on both fake panels.
    for (const el of [messagesEl,predictEl]) {
      el.scrolledTo=null;
      el.scrollTo=function(opts){this.scrolledTo=opts;};
    }
    let activeTab="chat";
    ${extract(chat,"scrollHintClick")}
    return{messagesEl,predictEl,scrollHintClick,
      setTab:(tab)=>{activeTab=tab;},
      getTab:()=>activeTab};})()`);
  let prevented=false, stopped=false;
  const event={preventDefault:()=>{prevented=true;},
    stopPropagation:()=>{stopped=true;}};
  // In Chat the tap scrolls chat to its bottom and stays in Chat;
  // Predict is untouched (regression: fall-through to a scenario
  // card under the fade used to remix and jump to Predict).
  api.scrollHintClick(event);
  assert.equal(prevented,true);
  assert.equal(stopped,true);
  assert.deepEqual(api.messagesEl.scrolledTo,
    {top:1000,behavior:"smooth"});
  assert.equal(api.predictEl.scrolledTo,null);
  assert.equal(api.getTab(),"chat");
  // In Predict it scrolls Predict only.
  api.setTab("predict");
  api.scrollHintClick(event);
  assert.deepEqual(api.predictEl.scrolledTo,
    {top:1000,behavior:"smooth"});
  assert.equal(api.getTab(),"predict");
  // Timeline / hidden panel: no-op.
  api.setTab("timeline");
  api.messagesEl.scrolledTo=null;
  api.scrollHintClick(event);
  assert.equal(api.messagesEl.scrolledTo,null);
});

test("scenario card spans full chat width",()=>{
  // 100% (not the old 85% bubble) so the factor table is not
  // crowded on small phones; tighter padding there too.
  const card=chatHtml.match(/\.scenario-card \{[^}]*\}/)[0];
  assert.ok(card.includes("width: 100%"));
  assert.ok(card.includes("max-width: 100%"));
  assert.ok(!chatHtml.includes("max-width: 85%"));
  // Phone block is the first 600px media query (the later one is
  // the scroll hint); bound the slice so this can't pass from a
  // rule elsewhere in the sheet.
  const phoneStart=chatHtml.indexOf("@media (max-width: 600px)");
  const phone=chatHtml.slice(phoneStart,
    chatHtml.indexOf(".new-messages-pill",phoneStart));
  assert.ok(phone.includes(
    ".scenario-card { padding: 14px; }"));
});

test("implied score splits total by spread, yours moves with belief",()=>{
  // Home favored: spread -14, total 54 -> 34-20 (home-away).
  assert.deepEqual(impliedScore(-14,54),{home:34,away:20});
  assert.equal(formatScore(impliedScore(-14,54),54),"34–20");
  // Away favored: positive home spread flips the score.
  assert.equal(formatScore(impliedScore(7,47),47),"20–27");
  // Soccer keeps one decimal so 2.5-1.0 is not rounded away.
  assert.equal(formatScore(impliedScore(-1.5,3.5),3.5),"2.5–1.0");
  // Missing/impossible lines hide the score instead of guessing.
  assert.equal(impliedScore(null,54),null);
  assert.equal(impliedScore("",54),null);
  assert.equal(impliedScore(-14,null),null);
  assert.equal(impliedScore(-60,54),null);
  assert.equal(impliedScore(-14,0),null);
  assert.equal(yourImpliedScore(null,null,0.7,0.8),null);
  // Agreeing with the fair market reproduces its score exactly;
  // believing less in the home team (73.5% vs 86.3% fair) pulls
  // the same 54 total closer: 31-23. Coin flip -> even split.
  assert.equal(formatScore(yourImpliedScore(-14,54,0.863,0.863),54),"34–20");
  assert.equal(formatScore(yourImpliedScore(-14,54,0.735,0.863),54),"31–23");
  assert.equal(formatScore(yourImpliedScore(-14,54,0.5,0.863),54),"27–27");
  // Stronger than market widens it; scores never go negative.
  const strong=yourImpliedScore(-14,54,0.99,0.863);
  assert.ok(strong.home>34 && strong.away>=0);
  assert.ok(Math.abs(normInv(0.5))<1e-9);
  assert.ok(normInv(0.863)>normInv(0.735));
});
test("implied score label, tooltip, inputs, and scenario line EN ES",()=>{
  assert.equal(t("impliedScore",{},"en"),"Implied score");
  assert.equal(t("impliedScore",{},"es"),"Marcador implícito");
  assert.equal(t("impliedScoreLine",{market:"34–20",yours:"31–23"},"en"),
    "Market 34–20 · Yours 31–23");
  assert.equal(t("impliedScoreLine",{market:"34–20",yours:"31–23"},"es"),
    "Mercado 34–20 · Tuyo 31–23");
  assert.ok(t("impliedScoreTip",{},"en").includes("34–20"));
  assert.ok(t("impliedScoreTip",{},"es").includes("34–20"));
  assert.equal(t("spreadHome",{},"en"),"Spread (home)");
  assert.equal(t("spreadHome",{},"es"),"Hándicap (local)");
  // Predict markup: spread/total inputs + score line with tooltip,
  // auto-filled from the odds feed (spread/overUnder).
  assert.ok(chatHtml.includes('id="predict-spread"'));
  assert.ok(chatHtml.includes('id="predict-total"'));
  assert.ok(chatHtml.includes('id="predict-score"'));
  assert.ok(chatHtml.includes('data-i18n="impliedScoreTip"'));
  assert.ok(predictSrc.includes('fill("#predict-spread", odds.spread)'));
  assert.ok(predictSrc.includes('fill("#predict-total", odds.overUnder)'));
  // Posted card carries the raw-score prediction; old/malformed
  // score fields show no score line and never throw.
  const card=scenarioCard(JSON.stringify({
    home:73.5,fair:-278,fairMarket:86.3,std:73.5,
    yScore:[31,23],mScore:[34,20],factors:[],
  }),"eddie");
  assert.equal(card.children[3].className,"scenario-score");
  assert.equal(card.children[3].textContent,"Score Home 31–Away 23 vs market Home 34–Away 20");
  assert.equal(card.children[3].title,undefined);
  const bad=scenarioCard(JSON.stringify({
    home:60,fair:-150,std:55,yScore:["x"],mScore:null,factors:[],
  }),"eddie");
  assert.ok(!bad.children.some((c)=>c.className==="scenario-score"));
});

test("comment hint emphasis: purple active, white zero",()=>{
  // Both states bold so the room draws the eye on the card.
  assert.ok(indexHtml.includes(".chat-hint { font-weight: 700; }"));
  // Active room: purple (activity/yours). Empty room: white bold
  // invitation — purple stays reserved for activity.
  assert.ok(indexHtml.includes(
    ".chat-hint.has-comments { color: var(--yours); }"));
  assert.ok(indexHtml.includes(
    ".chat-hint.no-comments { color: var(--text); }"));
  // Count loading assigns exactly one of the two states.
  assert.ok(main.includes(
    'hint.classList.toggle("has-comments", count > 0)'));
  assert.ok(main.includes(
    'hint.classList.toggle("no-comments", count === 0)'));
});

test("date picker lang follows EN/ES toggle",()=>{
  const dateInput={lang:"en-US"};
  // Keep a local reference: this file already has a top-level fake
  // `const document`, which shadows the global in assertions below.
  const fakeDocument={
    documentElement:{lang:"en"},
    querySelectorAll:(sel)=>sel==='input[type="date"]'?[dateInput]:[],
  };
  globalThis.document=fakeDocument;
  try{
    setLang("es",{save:false});
    assert.equal(fakeDocument.documentElement.lang,"es");
    assert.equal(dateInput.lang,"es-ES");
    setLang("en",{save:false});
    assert.equal(fakeDocument.documentElement.lang,"en");
    assert.equal(dateInput.lang,"en-US");
  }finally{ delete globalThis.document; }
});

test("createPredict getState/setState round-trip + summary payload",()=>{
  // Minimal fake DOM: elements by selector, slider rows built for real.
  const makeEl=(tag)=>({tagName:tag.toUpperCase(),children:[],dataset:{},
    style:{},className:"",textContent:"",value:"",hidden:false,listeners:{},
    append(...kids){for(const k of kids){k.parent=this;this.children.push(k);}},
    replaceChildren(...kids){this.children=[];this.append(...kids);},
    insertRow(){const r=makeEl("tr");this.append(r);return r;},
    insertCell(){const c=makeEl("td");this.append(c);return c;},
    addEventListener(type,fn){this.listeners[type]=fn;},
    attrs:{},setAttribute(k,v){this.attrs[k]=v;},
    getAttribute(k){return this.attrs[k];},
    querySelector(sel){const want=sel.toUpperCase();
      for(const c of this.children){
        if(c.tagName===want) return c;
        const hit=c.querySelector?.(sel); if(hit) return hit;}
      return null;},
    querySelectorAll(sel){const out=[];
      const walk=(el)=>{for(const c of el.children){
        if(sel.includes("range")&&c.tagName==="INPUT"&&c.type==="range")
          out.push(c);
        walk(c);}};
      walk(this); return out;},
    closest(){return this.parent?.parent??null;}});
  const elements={};
  for(const sel of ["#predict-facts","#predict-weights","#predict-market",
      "#predict-market-away","#predict-market-draw","#predict-spread",
      "#predict-total","#predict-market-draw-wrap","#predict-odds-source",
      "#predict-mkt","#predict-mkt-raw","#predict-std","#predict-std-odds",
      "#predict-you","#predict-you-odds","#bar-mkt","#bar-std","#bar-you",
      "#predict-verdict","#predict-score","#predict-score-line",
      "#predict-post","#predict-reset","#home-name","#away-name",
      "#post-preview","#preview-card","#preview-public",
      "#preview-multiple","#preview-confirm","#preview-cancel"])
    elements[sel]=makeEl("div");
  elements["#predict-market"].value="-110";
  elements["#predict-market-away"].value="-110";
  const doc={querySelector:(s)=>elements[s]??null,
    querySelectorAll:()=>[],createElement:makeEl};
  const posted=[];
  const predict=createPredict({gameId:"1",league:"college-football",doc,
    getUsername:()=>"eddie", getPostedCount:()=>1,
    onPost:(summary)=>posted.push(summary),
    fetchFn:async()=>({ok:false})});
  // Sliders built: 6 facts + 6 weights (coaching appended).
  assert.equal(elements["#predict-facts"].querySelectorAll(
    'input[type="range"]').length,6);
  assert.equal(elements["#predict-weights"].querySelectorAll(
    'input[type="range"]').length,6);
  // Full snapshot in, identical state back out.
  const state={facts:[115,2.5,0,0,0,-1.5],weights:[1,2,0.5,1,1,2],
    market:"-900",marketAway:"600",marketDraw:"",spread:"-14",total:"54"};
  predict.setState(state);
  assert.deepEqual(predict.getState(),state);
  // Partial setState (remix) leaves market inputs untouched.
  // An old 5-factor scenario resets coaching to 0 / 1x instead
  // of keeping the snapshot's -1.5 / 2x.
  predict.setState({facts:[80,2.5,5,0,0],weights:[1,1,1,1,1]});
  assert.equal(predict.getState().market,"-900");
  assert.deepEqual(predict.getState().facts,[80,2.5,5,0,0,0]);
  assert.deepEqual(predict.getState().weights,[1,1,1,1,1,1]);
  // Malformed state is a no-op, never a throw.
  assert.doesNotThrow(()=>predict.setState(null));
  assert.doesNotThrow(()=>predict.setState({facts:"x",weights:[NaN]}));
  // Summary: scenario payload under 500 chars, fair market + scores.
  predict.setState(state);
  const summary=predict.summary();
  assert.ok(summary.length<500);
  const payload=parseScenario(summary);
  assert.equal(payload.fairMarket,86.3);
  assert.deepEqual(payload.mScore,[34,20]);
  assert.ok(Array.isArray(payload.yScore));
  assert.equal(payload.ht,"Home"); assert.equal(payload.at,"Away");
  assert.equal(payload.factors.length,6);
  assert.equal(payload.factors[1].weight,2);
  assert.deepEqual(payload.factors[5],
    {name:"Coaching edge",fact:-1.5,weight:2});
  // Post opens preview only: exact card + public/multiple warnings,
  // nothing posted until Confirm. Cancel returns to editing.
  elements["#post-preview"].hidden=true;
  elements["#predict-post"].listeners.click();
  assert.deepEqual(posted,[]);
  assert.equal(elements["#post-preview"].hidden,false);
  assert.equal(elements["#preview-card"].children.length,1);
  assert.match(elements["#preview-public"].textContent,/public.*eddie/);
  assert.match(elements["#preview-multiple"].textContent,/already posted 1/);
  assert.match(elements["#preview-multiple"].textContent,/graded separately/);
  elements["#preview-cancel"].listeners.click();
  assert.equal(elements["#post-preview"].hidden,true);
  assert.deepEqual(posted,[]);
  elements["#predict-post"].listeners.click();
  elements["#preview-confirm"].listeners.click();
  assert.deepEqual(posted,[summary]);
  assert.equal(elements["#post-preview"].hidden,true);
  // Reset sliders returns facts/weights to baseline defaults.
  predict.setState({facts:[150,6,10,5,7,3],weights:[3,3,3,3,3,3]});
  elements["#predict-reset"].listeners.click();
  assert.deepEqual(predict.getState().facts,[0,2.5,0,0,0,0]);
  assert.deepEqual(predict.getState().weights,[1,1,1,1,1,1]);
  // Neutral site: home advantage defaults to 0, not 2.5.
  const neutralEls={};
  for(const sel of Object.keys(elements)) neutralEls[sel]=makeEl("div");
  const neutralPredict=createPredict({gameId:"2",
    league:"college-football",neutralSite:true,
    doc:{querySelector:(s)=>neutralEls[s]??null,
      querySelectorAll:()=>[],createElement:makeEl},
    onPost:()=>{},fetchFn:async()=>({ok:false})});
  assert.equal(neutralPredict.getState().facts[1],0);
  assert.ok(main.includes('chatParams.set("neutral", "1")'));
  assert.ok(chat.includes('neutralSite: params.get("neutral") === "1"'));
  // chat.js wires the module; no inline Predict logic remains.
  assert.ok(chat.includes('from "./predict.js"'));
  assert.ok(!chat.includes("function updatePredict("));
  assert.ok(!chat.includes("function loadMarketOdds("));
  assert.ok(!chat.includes("function loadEloBaseline("));
});

test("failed initial load hides splash and shows retry", async () => {
  // Drive the real loadNextSchedule with a failing fetch: the
  // splash must fade (finally) and Retry must appear, instead of
  // the splash covering the error forever.
  let splashHidden = false, shown = null, cleared = false;
  const loadNextSchedule = eval(`(async () => {
    const API_BASE = "";
    const leagueSelect = { value: "nfl" };
    const groupsSelect = { value: "90" };
    const dateInput = { value: "" };
    const filterInput = { value: "" };
    const gamesSection = { replaceChildren() { cleared = true; } };
    let retryAction = null;
    const t = (k, v) => k + (v?.status ?? v?.error ?? "");
    const todayAsInputValue = () => "2027-01-02";
    const showSkeletons = () => {};
    const renderGames = () => {};
    const runSearch = () => {};
    const hideSplash = () => { splashHidden = true; };
    const showMessage = (text, isError, retry) => {
      shown = { text: text(), isError, retry }; };
    const fetchWithTimeout = async () => ({ ok: false, status: 500 });
    async ${extract(main, "loadNextSchedule")}
    await loadNextSchedule();
    return retryAction;
  })`);
  const retryAction = await loadNextSchedule();
  assert.equal(splashHidden, true);
  assert.equal(cleared, true);
  assert.equal(shown.isError, true);
  assert.equal(shown.retry, true);
  assert.equal(typeof retryAction, "function");
  // Markup + strings: Retry button, EN/ES, splash failsafe timer.
  assert.ok(indexHtml.includes('id="retry"'));
  assert.ok(indexHtml.includes('data-i18n="retry"'));
  assert.equal(I18N.en.retry, "Retry");
  assert.equal(I18N.es.retry, "Reintentar");
  assert.ok(main.includes("setTimeout(hideSplash, 10000)"));
});

test("team-labeled percentages both sides, EN/ES",()=>{
  globalThis.document=document;
  assert.equal(teamPercentages(42.5,"Wake Forest Demon Deacons","Texas Longhorns"),
    "Wake Forest Demon Deacons 42.5% · Texas Longhorns 57.5%");
  const card=scenarioCard(JSON.stringify({
    ht:"Wake Forest Demon Deacons",at:"Texas Longhorns",
    home:42.5,fair:135,fairMarket:37.8,std:45,factors:[]}),"eddie");
  assert.ok(card.children[1].textContent.includes(
    "Wake Forest Demon Deacons 42.5% · Texas Longhorns 57.5%"));
  assert.ok(card.children[2].textContent.includes(
    "fair market Wake Forest Demon Deacons 37.8% · Texas Longhorns 62.2%"));
  // Old card without ht/at uses room team names.
  const old=scenarioCard(JSON.stringify({home:42.5,fair:135,std:45,factors:[]}),
    "eddie",null,{homeTeam:"Wake Forest",awayTeam:"Texas"});
  assert.ok(old.children[1].textContent.includes("Wake Forest 42.5% · Texas 57.5%"));
  assert.equal(t("verdictUnderpriced",{team:"Wake Forest",points:"4.7"},"en"),
    "Your worldview says the books underprice Wake Forest by 4.7 points.");
  assert.ok(t("verdictUnderpriced",{team:"Wake Forest",points:"4.7"},"es")
    .includes("Wake Forest"));
  assert.equal(t("helpsTeam",{team:"Texas"},"en"),"helps Texas");
  assert.equal(t("helpsTeam",{team:"Texas"},"es"),"ayuda a Texas");
  assert.ok(predictSrc.includes("teamPercentages"));
  assert.ok(predictSrc.includes('directionFor'));
  assert.ok(chat.includes("recapCall"));
});
test("beginner Predict glosses, reset, tap-to-remix EN/ES",()=>{
  for(const key of ["predictGlossTitle","eloGloss","spreadGloss","oddsGloss","weightsGloss","resetSliders"]){
    assert.ok(chatHtml.includes(`data-i18n="${key}"`),key);
    assert.ok(I18N.en[key]?.length>0,key); assert.ok(I18N.es[key]?.length>0,key);
  }
  assert.ok(I18N.en.eloGloss.includes("team-strength"));
  assert.ok(I18N.en.spreadGloss.includes("win by 4+"));
  assert.ok(I18N.en.oddsGloss.includes("-185")&&I18N.en.oddsGloss.includes("+154"));
  assert.ok(chatHtml.includes('id="predict-reset"'));
  assert.ok(predictSrc.includes("baselineFacts"));
  assert.ok(predictSrc.includes("resetSliders"));
  // No visible Remix button; tapping the card remixes.
  globalThis.document=document;
  let remixed=null;
  const card=scenarioCard(JSON.stringify({ht:"Wake",at:"Texas",home:42.5,fair:135,std:45,factors:[]}),
    "eddie",(data,user)=>{remixed=[data.home,user];});
  assert.equal(card.children.find(c=>c.className==="scenario-remix"),undefined);
  assert.ok(!("remixButton" in I18N.en)); assert.ok(!("remixButton" in I18N.es));
  card.listeners.click();
  assert.deepEqual(remixed,[42.5,"eddie"]);
});
test("one-time room onboarding EN/ES",()=>{
  assert.ok(/id="room-onboarding"[^>]*hidden/.test(chatHtml));
  assert.ok(chatHtml.includes('id="room-onboard-dismiss"'));
  for(const key of ["roomOnboardTitle","roomOnboardChat","roomOnboardTimeline","roomOnboardPredict","roomOnboardRemix"]){
    assert.ok(chatHtml.includes(`data-i18n="${key}"`),key);
    assert.ok(I18N.en[key]?.length>0,key); assert.ok(I18N.es[key]?.length>0,key);
  }
  assert.ok(I18N.en.roomOnboardRemix.includes("Tap any scenario card"));
  assert.ok(I18N.en.roomOnboardPredict.includes("get graded"));
  assert.ok(chat.includes('"betbuddy-room-onboarding-seen"'));
  assert.ok(chat.includes("roomOnboardingEl.hidden = false"));
  assert.ok(chat.includes("roomOnboardingEl.hidden = true"));
});
test("homepage onboarding explains BetBuddy EN/ES",()=>{
  assert.ok(indexHtml.includes('class="wordmark">BetBuddy</p>'));
  for(const key of ["howItWorksLabel","howItWorksIntro","howStepPick","howStepCall","howStepGraded","featuredNote"]){
    assert.ok(indexHtml.includes(`data-i18n="${key}"`)||indexHtml.includes(`data-i18n-aria="${key}"`),key);
    assert.ok(I18N.en[key]?.length>0,key);
    assert.ok(I18N.es[key]?.length>0,key);
  }
  assert.equal(I18N.en.howStepPick,"Pick a game");
  assert.equal(I18N.en.howStepCall,"Make your call");
  assert.equal(I18N.en.howStepGraded,"Get graded");
  assert.ok(I18N.en.featuredNote.includes("Buddy posts its call"));
  // Shows once: starts hidden (no flash for returning users), main.js
  // reveals + marks seen on first visit, dismiss hides it, wordmark stays.
  assert.ok(indexHtml.includes('id="how-it-works"'));
  assert.ok(/id="how-it-works"[^>]*hidden/.test(indexHtml));
  assert.ok(indexHtml.includes('id="how-dismiss"'));
  assert.ok(indexHtml.includes('data-i18n="gotIt"'));
  assert.equal(I18N.en.gotIt,"Got it");
  assert.equal(I18N.es.gotIt,"Entendido");
  const mainSrc=main;
  assert.ok(mainSrc.includes('"betbuddy-onboarding-seen"'));
  assert.ok(mainSrc.includes("section.hidden = false"));
  assert.ok(mainSrc.includes("section.hidden = true"));
});
test("room hierarchy compact: no footer, compact scoreboard, AA kept",()=>{
  assert.ok(indexHtml.includes('class="site-footer"'));
  assert.ok(indexHtml.includes('data-i18n="footerLearn"'));
  assert.ok(indexHtml.includes('data-i18n="footerCredit"'));
  assert.ok(indexHtml.includes("Built by Eddie with Muse"));
  // Room screen is for chat/Predict: no footer markup or CSS.
  assert.ok(!chatHtml.includes("site-footer"));
  assert.ok(!chatHtml.includes("footerCredit"));
  // Compact hierarchy, WCAG AA floor kept: nothing under 14px,
  // LIVE pill stays 16px filled, targets stay 44px.
  assert.ok(!chatHtml.includes('id="title"')); // scoreboard is the heading
  assert.ok(chatHtml.includes("border-radius: 12px; padding: 10px 12px; margin-bottom: 8px;"));
  assert.ok(chatHtml.includes("font-size: 28px; font-weight: 800;"));
  assert.ok(chatHtml.includes("#score-status.live { background: var(--live-fill); color: #fff;"));
  assert.ok(!/font-size:\s*1[123]px/.test(chatHtml));
  assert.equal(I18N.en.footerCredit,"Built by Eddie with Muse");
  assert.equal(I18N.es.footerCredit,"Creado por Eddie con Muse");
  assert.ok(I18N.en.footerLearn.includes("Socratic-style"));
  assert.ok(I18N.es.footerLearn.includes("socrático"));
});

test("WCAG 2.2 AA pass: sizes, targets, focus, motion, aria",()=>{
  for(const html of [chatHtml,indexHtml]){
    // Nothing under 14px; body 16px.
    assert.ok(!/font-size:\s*1[123]px/.test(html));
    assert.ok(html.includes("font-size: 16px; line-height: 1.5"));
    // 44px targets, visible focus, reduced motion, AA footer credit.
    assert.ok(html.includes("min-height: 44px"));
    assert.ok(html.includes(":focus-visible"));
    assert.ok(html.includes("prefers-reduced-motion: reduce"));
    assert.ok(!html.includes("#6e7681"));
  }
  // Readable scenario hierarchy: 22px headline, 16 body, 14 meta.
  assert.ok(chatHtml.includes(".scenario-head { font-weight: 800; font-size: 22px;"));
  assert.ok(chatHtml.includes(".scenario-meta { color: var(--muted); font-size: 14px;"));
  // Help is tap/keyboard details, never hover title.
  assert.ok(!chatHtml.includes("<abbr"));
  // Slider aria: predictRow labels + formatted valuetext.
  const parent=document.createElement("div");
  predictRow(parent,"factorCoaching",-2,-3,3,0.5,(v)=>v,()=>{},
    document,null,"gameFacts");
  const slider=parent.children[0].children[1];
  assert.ok(slider.getAttribute("aria-label").includes("Coaching"));
  assert.equal(slider.getAttribute("aria-valuetext"),"-2");
  // Scenario card keyboard-operable with visible remix hint.
  let remixed=0;
  const card=scenarioCard(JSON.stringify({
    home:68,fair:-213,fairMarket:62.2,std:52,factors:[],
  }),"eddie",()=>{remixed++;});
  assert.equal(card.tabIndex,0);
  assert.equal(card.getAttribute("role"),"button");
  assert.ok(card.children.at(-1).textContent.includes("remix"));
  card.listeners.keydown({key:"Enter",preventDefault(){}});
  assert.equal(remixed,1);
});
test("live lock: phase label, banner, separate recap grading EN/ES",()=>{
  for(const key of ["pregameCall","liveCall","liveLockBanner","recapPregame","recapLive"]){
    assert.ok(I18N.en[key]?.length>0,key); assert.ok(I18N.es[key]?.length>0,key);
  }
  globalThis.document=document;
  const live=scenarioCard(JSON.stringify({ht:"Wake",at:"Texas",home:40,fair:150,std:45,phase:"live",factors:[]}),"eddie",null);
  assert.ok(live.children[0].textContent.includes(I18N.en.liveCall));
  const pre=scenarioCard(JSON.stringify({ht:"Wake",at:"Texas",home:40,fair:150,std:45,phase:"pre",factors:[]}),"eddie",null);
  assert.ok(pre.children[0].textContent.includes(I18N.en.pregameCall));
  assert.ok(predictSrc.includes("getPhase"));
  assert.ok(predictSrc.includes("phase:"));
  assert.ok(chat.includes("getPhase:"));
  assert.ok(chat.includes('lastScore?.state === "in"'));
  assert.ok(chat.includes("recapPregame")&&chat.includes("recapLive"));
  assert.ok(chatHtml.includes('id="predict-live-banner"'));
});
test("live emphasis: filled pill, grouped clock, big score EN/ES",()=>{
  // Filled red pill, white text: contrast must clear WCAG AA 4.5:1.
  const fill=indexHtml.match(/--live-fill:\s*(#[0-9a-f]{6})/i)?.[1];
  assert.ok(fill,"live fill token");
  assert.ok(chatHtml.includes(`--live-fill: ${fill}`));
  const lum=(h)=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255)
    .map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
    return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2];};
  assert.ok((lum("#ffffff")+0.05)/(lum(fill)+0.05)>=4.5,"pill contrast");
  // Homepage: pill + quarter/clock grouped in a live row, score big/bold.
  assert.ok(indexHtml.includes(".live-badge { background: var(--live-fill); color: #fff;"));
  assert.ok(indexHtml.includes(".live-row {"));
  assert.ok(indexHtml.includes(".live-score {"));
  assert.ok(indexHtml.includes("font-size: 20px; font-weight: 800"));
  assert.ok(main.includes('row.className = "live-row"'));
  assert.ok(main.includes('status.className = "live-status"'));
  assert.ok(main.includes('score.className = phase === 0 ? "live-score" : "meta"'));
  // Room: filled, larger LIVE pill + red-accented scoreboard.
  assert.ok(chatHtml.includes("#score-status.live { background: var(--live-fill); color: #fff;"));
  assert.ok(chatHtml.includes("#scoreboard.live {"));
  assert.ok(chat.includes('scoreboardEl?.classList.toggle("live", score.state === "in")'));
  // EN/ES live labels stay; reduced motion kills the pulse.
  assert.ok(I18N.en.live.includes("LIVE")); assert.ok(I18N.es.live.includes("EN VIVO"));
  assert.ok(indexHtml.includes("prefers-reduced-motion: reduce"));
});
test("splash once per session + slider autosave per game",()=>{
  // Splash: sessionStorage gate in index (no flash on return home)
  // and main.js, so it shows on first load of a tab session only.
  assert.ok(indexHtml.includes("betbuddy-splash-seen"));
  assert.ok(indexHtml.includes("sessionStorage"));
  assert.ok(main.includes("betbuddy-splash-seen"));
  assert.ok(I18N.en.autosavedSliders?.length>0);
  assert.ok(I18N.es.autosavedSliders?.length>0);
  assert.ok(chatHtml.includes('data-i18n="autosavedSliders"'));
  // Autosave: fake storage + fake DOM, change sliders, recreate
  // Predict for same game -> restored; other game -> defaults;
  // reset clears the saved state.
  const store=new Map();
  const storage={getItem:(k)=>store.get(k)??null,
    setItem:(k,v)=>store.set(k,String(v)),
    removeItem:(k)=>store.delete(k)};
  const makeEl=(tag)=>({tagName:tag.toUpperCase(),children:[],dataset:{},
    style:{},className:"",textContent:"",value:"",hidden:false,listeners:{},
    append(...kids){for(const k of kids){k.parent=this;this.children.push(k);}},
    replaceChildren(...kids){this.children=[];this.append(...kids);},
    addEventListener(type,fn){this.listeners[type]=fn;},
    attrs:{},setAttribute(k,v){this.attrs[k]=v;},
    querySelector(sel){const want=sel.toUpperCase();
      for(const c of this.children){
        if(c.tagName===want) return c;
        const hit=c.querySelector?.(sel); if(hit) return hit;}
      return null;},
    querySelectorAll(sel){const out=[];
      const walk=(el)=>{for(const c of el.children){
        if(sel.includes("range")&&c.tagName==="INPUT"&&c.type==="range")
          out.push(c);
        walk(c);}};
      walk(this); return out;},
    closest(){return this.parent?.parent??null;}});
  const build=(gameId)=>{
    const elements={};
    for(const sel of ["#predict-facts","#predict-weights","#predict-market",
        "#predict-market-away","#predict-market-draw","#predict-spread",
        "#predict-total","#predict-reset","#home-name","#away-name"])
      elements[sel]=makeEl("div");
    elements["#predict-market"].value="-110";
    elements["#predict-market-away"].value="-110";
    const doc={querySelector:(s)=>elements[s]??null,
      querySelectorAll:()=>[],createElement:makeEl};
    const predict=createPredict({gameId,league:"college-football",doc,
      storage,onPost:()=>{},fetchFn:async()=>({ok:false})});
    return {predict,elements};
  };
  const first=build("401874321");
  first.predict.setState({facts:[10,0,0,0,2,-3],
    weights:[1,1,1,1,1,2]});
  assert.ok([...store.keys()].some((k)=>k.includes("401874321")));
  const restored=build("401874321");
  assert.deepEqual(restored.predict.getState().facts,[10,0,0,0,2,-3]);
  assert.deepEqual(restored.predict.getState().weights,[1,1,1,1,1,2]);
  const other=build("999");
  assert.deepEqual(other.predict.getState().facts,[0,2.5,0,0,0,0]);
  restored.elements["#predict-reset"].listeners.click();
  assert.equal([...store.keys()].some((k)=>k.includes("401874321")),false);
});

test("recap return: record, most-recent final, dismiss permanent EN/ES",()=>{
  const store=new Map();
  const storage={getItem:(k)=>store.get(k)??null,
    setItem:(k,v)=>store.set(k,String(v))};
  recordMyCall(storage,{gameId:"1",league:"college-football",title:"A vs B",username:"eddie",postedAt:100});
  recordMyCall(storage,{gameId:"2",league:"nfl",title:"C at D",username:"eddie",postedAt:200});
  recordMyCall(storage,{gameId:"1",league:"college-football",title:"A vs B",username:"eddie",postedAt:300});
  const calls=readMyCalls(storage);
  assert.equal(calls.length,2); // re-post dedupes, updates recency
  assert.ok(store.has(MY_CALLS_KEY));
  const final={completed:true,status:"Final",state:"post"};
  const live={completed:false,status:"2nd Quarter",state:"in"};
  assert.equal(isFinalScore(final),true);
  assert.equal(isFinalScore({completed:true,status:"Postponed"}),false);
  // Most recent final wins; unfinished never shows.
  assert.equal(pickRecapReturn(calls,{"college-football:1":final,"nfl:2":final}).gameId,"1");
  assert.equal(pickRecapReturn(calls,{"college-football:1":live,"nfl:2":live}),null);
  assert.equal(pickRecapReturn([],{}),null);
  // Dismiss hides that game permanently, next final surfaces.
  dismissRecapReturn(storage,"college-football","1");
  const after=readMyCalls(storage);
  assert.equal(pickRecapReturn(after,{"college-football:1":final,"nfl:2":final}).gameId,"2");
  recordMyCall(storage,{gameId:"1",league:"college-football",title:"A vs B",username:"eddie",postedAt:400});
  assert.equal(pickRecapReturn(readMyCalls(storage),
    {"college-football:1":final,"nfl:2":final}).gameId,"2");
  // Corrupt storage degrades to no banner, never throws.
  store.set(MY_CALLS_KEY,"{bad json");
  assert.deepEqual(readMyCalls(storage),[]);
  // Wiring: chat records on post, homepage banner + dismiss, EN/ES.
  assert.ok(chat.includes("recordMyCall"));
  assert.ok(main.includes("pickRecapReturn"));
  assert.ok(indexHtml.includes('id="recap-return"'));
  for(const lang of ["en","es"]){
    assert.ok(t("recapReturn",{title:"A vs B"},lang).includes("A vs B"));
    assert.ok(t("recapReturnDismiss",{},lang).length>0);
  }
});

test("track record: durable device calls, phase-separated Brier vs market, small sample",()=>{
  const store=new Map(); const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
  recordMyCall(storage,{gameId:"1",league:"college-football",title:"A vs B",username:"eddie",postedAt:100,scenario:{home:80,fairMarket:60,phase:"pre",ht:"A",at:"B"}});
  recordMyCall(storage,{gameId:"1",league:"college-football",title:"A vs B",username:"eddie",postedAt:200,scenario:{home:60,fairMarket:60,phase:"live",ht:"A",at:"B"}});
  recordMyCall(storage,{gameId:"2",league:"nfl",title:"C at D",username:"eddie",postedAt:300,scenario:{home:50,fairMarket:50,phase:"pre",ht:"C",at:"D"}});
  let calls=readMyCalls(storage);
  assert.equal(calls.find(c=>c.gameId==="1").scenarios.length,2);
  const scores={"college-football:1":{completed:true,status:"Final",homeScore:"31",awayScore:"20",homeTeam:"A",awayTeam:"B"}};
  calls=gradeMyCalls(storage,scores);
  const sum=trackRecordSummary(calls);
  assert.equal(sum.graded,2); assert.equal(sum.pregame.count,1); assert.equal(sum.live.count,1);
  assert.ok(Math.abs(sum.pregame.brier-0.04)<1e-9);
  assert.ok(Math.abs(sum.pregame.marketBrier-0.16)<1e-9);
  assert.ok(Math.abs(sum.live.brier-0.16)<1e-9);
  assert.equal(sum.smallSample,true);
  // Grade persists on device even if score later unavailable.
  assert.equal(trackRecordSummary(readMyCalls(storage)).graded,2);
  assert.equal(trackRecordSummary([]).graded,0);
  assert.ok(indexHtml.includes('id="my-calls"'));
  assert.ok(main.includes("trackRecordSummary"));
  for(const lang of ["en","es"]) for(const k of ["myCallsTitle","myCallsEmpty","myCallsSmallSample","myCallsDeviceOnly"]) assert.ok(t(k,{},lang).length>0,k+lang);
});

test("compact scoreboard: no room title, rankings in scoreboard, homepage-only lang toggle",()=>{
  // Redundant room title gone; scoreboard is the heading.
  assert.ok(!chatHtml.includes('id="title"'));
  assert.ok(chatHtml.includes('<h1 class="teams"'));
  // Rankings parsed from the matchup title into scoreboard names.
  assert.ok(chat.includes("rankedTeamName"));
  assert.ok(chat.includes('setText("#away-name", rankedTeamName("away"'));
  assert.ok(chat.includes('setText("#home-name", rankedTeamName("home"'));
  // Presence/status sits below the scoreboard, small (14px).
  assert.ok(chatHtml.indexOf('id="scoreboard"') < chatHtml.indexOf('id="status"'));
  assert.ok(chatHtml.includes("#status { color: var(--muted); margin: 0 0 8px; font-size: 14px; }"));
  // Language toggle homepage only; setting persists via
  // localStorage and applies in the room (initI18n), while user
  // chat messages are never translated.
  assert.ok(indexHtml.includes('class="lang-toggle"'));
  assert.ok(!chatHtml.includes("lang-toggle"));
  assert.ok(!chatHtml.includes("data-lang"));
  assert.ok(chat.includes("initI18n"));
  const i18nSrc=fs.readFileSync("src/main/resources/static/js/i18n.js","utf8");
  assert.ok(i18nSrc.includes('localStorage.getItem("betbuddy-lang")'));
  assert.ok(i18nSrc.includes('localStorage.setItem("betbuddy-lang"'));
  assert.ok(i18nSrc.includes("never translated"));
  // Back link kept; AA floors kept.
  assert.ok(chatHtml.includes('class="back"'));
  assert.ok(!/font-size:\s*1[123]px/.test(chatHtml));
});

test("QA highs: pending count, featured live status, team odds, Spanish gaps",()=>{
  // My calls always shows graded + pending counts (EN/ES), so a
  // pending call never reads as "no calls".
  for(const lang of ["en","es"]){
    const s=t("myCallsCounts",{graded:0,pending:1},lang);
    assert.ok(s.includes("0")&&s.includes("1"),lang+s);
    assert.ok(t("kickoffPassed",{},lang).length>0);
    assert.ok(t("featuredWhy",{},lang).length>0);
    assert.ok(t("marketOddsTeam",{team:"Texas"},lang).includes("Texas"));
    assert.ok(t("spreadTeam",{team:"Texas"},lang).includes("Texas"));
  }
  assert.ok(main.includes("myCallsCounts"));
  // Kickoff passed but ESPN status lagging: treated live, not blank.
  assert.ok(main.includes("kickoffPassed"));
  assert.ok(main.includes("featuredWhy"));
  // Elo/strength value shown as magnitude; direction names team.
  const predict=fs.readFileSync("src/main/resources/static/js/predict.js","utf8");
  assert.ok(predict.includes("Math.abs(v)"));
  // Market odds/spread labels carry team names, not home/away.
  assert.ok(predict.includes("marketOddsTeam"));
  assert.ok(!chatHtml.includes('data-i18n="marketOddsHome"'));
  // Spanish: status with clock prefix + DraftKings line label.
  const i18nSrc=fs.readFileSync("src/main/resources/static/js/i18n.js","utf8");
  assert.ok(i18nSrc.includes("DraftKings"));
});
