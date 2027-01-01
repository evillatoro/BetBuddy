import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
import { I18N, t } from "../src/main/resources/static/js/i18n.js";
const main=fs.readFileSync("src/main/resources/static/js/main.js","utf8");
const chat=fs.readFileSync("src/main/resources/static/js/chat.js","utf8");
function extract(src,name){const i=src.indexOf(`function ${name}`);let d=0,j=src.indexOf("{",i);for(let k=j;k<src.length;k++){if(src[k]==="{")d++;if(src[k]==="}"&&--d===0)return src.slice(i,k+1);}throw new Error(name);}
let chatCounts={}; const leagueSelect={value:"college-football"};
const gamePhase=g=>g.phase;
const featuredScore=eval(`(${extract(main,"featuredScore")})`); const brier=eval(`(${extract(chat,"brier")})`);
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

const weightPhrase=eval(`(${extract(chat,"weightPhrase")})`);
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
      addEventListener(){},
      insertRow(){const row=document.createElement("tr");this.children.push(row);return row;},
      insertCell(){const cell=document.createElement("td");this.children.push(cell);return cell;}};
    return el;
  },
};
const translateFactorName=(name)=>name;
const remixScenario=()=>{};
const predictRow=eval(`(${extract(chat,"predictRow")})`);
const scenarioCard=eval(`(${extract(chat,"scenarioCard")})`);
test("predictRow builds a slider row without throwing",()=>{
  const parent=document.createElement("div");
  predictRow(parent,"factorHomeAdvantage",2.5,0,6,0.5,(v)=>v,()=>{});
  assert.equal(parent.children.length,1);
  assert.equal(parent.children[0].className,"predict-row");
});
test("scenarioCard carries the username scenario label",()=>{
  const card=scenarioCard(JSON.stringify({
    home:73.5,fair:-278,market:86,std:73.5,
    factors:[{name:"Home advantage",fact:2.5,weight:2}],
  }),"eddie");
  assert.equal(card.children[0].className,"scenario-label");
  assert.equal(card.children[0].textContent,"eddie · scenario");
});
