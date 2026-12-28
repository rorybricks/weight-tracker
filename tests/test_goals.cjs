const assert=require('node:assert/strict');
const G=require('../static/goals.js'),M=require('../static/sync.js');
const date=n=>G.iso(G.day('2026-12-01')+n);
const entry=(n,weight,fat=null,waist=null)=>({date:date(n),weight,fat,waist});
let n=0;const id=()=>String(++n).padStart(32,'0');
let s={...M.initial(),entries:[entry(0,82,24,100)]};
s=G.save(s,{weight:76,fat:18,waist:95,targetDate:date(90)},date(0),id);
assert(G.valid(s));assert.equal(s.goalHistory.length,1);
assert.equal(s.goalHistory[0].baseline.weight,82);
assert.equal(G.save(s,s.goals,date(1),id),s); // unchanged save
const rows=[entry(0,82,24,100),entry(5,81.5,23.5,99),entry(10,81,23,98),entry(15,80.5,22.5,97),entry(20,80,22,96)];
s={...s,entries:rows};
let a=G.analyze(s,'weight',date(20));
assert.equal(a.current,80.25);assert.equal(a.planned,82-6*20/90);
assert(a.forecast>G.day(date(20)));assert(a.pct>25&&a.pct<50);
assert.equal(G.analyze(s,'weight',date(29)).forecast,null); // stale readings
assert.equal(G.analyze({...s,entries:rows.slice(0,2)},'weight',date(5)).forecast,null);
assert.equal(G.analyze({...s,entries:rows.map(e=>({...e,weight:82}))},'weight',date(20)).forecast,null);
assert.equal(G.analyze({...s,entries:rows.map((e,i)=>({...e,weight:82+i}))},'weight',date(20)).forecast,null);
assert.equal(G.analyze({...s,entries:rows.slice(1)},'weight',date(20)).start,82); // baseline frozen
assert.equal(G.progress(80,77,76),75);assert.equal(G.progress(70,75,80),50);
const next=G.save(s,{weight:78,targetDate:date(100)},date(20),id);
assert.equal(next.goalHistory.length,2);assert.equal(next.goalHistory.at(-1).baseline.weight,80);
const clear=G.save(next,{},date(21),id);assert.equal(clear.goalHistory.length,3);assert.equal(G.analyze(clear,'weight',date(21)),null);
const alternate=G.save(s,{weight:79,targetDate:date(60)},date(20),id);
const merged=M.merge(s,next,alternate,'remote');assert.equal(merged.conflicts[0].label,'Active goal plan');
assert.equal(merged.state.goalHistory.length,3);assert.equal(merged.state.goalPlanId,alternate.goalPlanId);assert(G.valid(merged.state));
const independent=M.merge(s,next,{...s,entries:[...s.entries,entry(21,80)]});
assert.equal(independent.conflicts.length,0);assert(G.valid(independent.state));assert.equal(independent.state.entries.length,6);
assert(!G.valid({...s,goalPlanId:'bad'}));assert(!G.valid({...s,goalHistory:[...s.goalHistory,...s.goalHistory]}));
assert(!G.valid({...s,goals:{...s.goals,weight:70}}));
const old={...M.initial(),goals:{weight:76,fat:null,waist:null,targetDate:null},entries:rows};
assert.equal(G.analyze(old,'weight',date(20)).start,82);
assert.equal(G.save(old,{weight:77},date(20),id).goalHistory.length,2);
const noData=G.save(M.initial(),{weight:76,targetDate:date(90)},date(0),id);
assert.equal(G.analyze(noData,'weight',date(20)).current,null);
assert.equal(G.analyze({...noData,entries:[entry(5,80)]},'weight',date(5)).start,80);
console.log('PASS: baseline, milestones, planned path, regression, stale/flat/opposite trends, history, clearing, legacy and sync conflicts.');
