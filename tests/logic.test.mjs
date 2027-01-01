import test from "node:test"; import assert from "node:assert"; import fs from "node:fs";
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
