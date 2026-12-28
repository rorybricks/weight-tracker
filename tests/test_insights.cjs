const assert=require('node:assert/strict');
const I=require('../static/insights.js'),M=require('../static/sync.js');
const data=[
 {date:'2026-12-20',weight:82,fat:25,note:'Previous'},
 {date:'2026-12-21',weight:80,fat:20,waist:99,note:'Walked'},
 {date:'2026-12-22',weight:78,fat:null,waist:97},
 {date:'2026-12-27',weight:76,fat:25,note:'<hello> 🌷'}];
let x=I.composition(data,'2026-12-28');
assert.equal(x.count,3);assert.equal(x.first.fatMass,20.5);assert.equal(x.last.leanMass,57);assert.equal(x.change.fatMass,-1.5);
assert.equal(I.composition(data,'2026-12-28',2).change,null);
assert.equal(I.composition(data,'2026-12-28',1).last,null);
let r=I.weeklyReport(data,'2026-12-24');
assert.equal(r.start,'2026-12-21');assert.equal(r.end,'2026-12-27');assert.equal(r.count,3);
assert.equal(r.metrics.weight.current,78);assert.equal(r.metrics.weight.change,-4);assert.equal(r.metrics.fat.current,22.5);
assert.equal(r.metrics.fatMass.current,17.5);assert.equal(r.metrics.leanMass.current,60.5);assert.equal(r.metrics.waist.change,null);
assert.deepEqual(r.notes.map(n=>n.note),['Walked','<hello> 🌷']);
assert.equal(I.weeklyReport(data,'2026-12-28').metrics.weight.current,null);
assert.equal(I.monday('2026-01-01'),'2025-12-29');
const input={age:42,height:180,weight:80,sex:'male',activity:1.4};
assert.deepEqual(I.energy(input),{resting:1720,maintenance:2408});
assert.equal(I.energy({...input,sex:'female'}).resting,1554);
for(const invalid of [{age:18},{age:79},{sex:''},{activity:0},{weight:1},{height:NaN}])assert.equal(I.energy({...input,...invalid}),null);
let base=M.initial();base.entries=[data[1]];let local=structuredClone(base),remote=structuredClone(base);
local.entries[0].note='local';remote.entries[0].note='remote';
assert.equal(M.merge(base,local,remote).conflicts.length,1);
assert.equal(M.merge(base,local,remote,'remote').state.entries[0].note,'remote');
assert.equal(M.merge(base,local,base).state.entries[0].note,'local');
delete local.entries[0].note;assert.equal(M.merge(base,local,base).state.entries[0].note,undefined);
console.log('PASS: composition, paired readings, weekly comparisons, notes, merge conflicts, energy calculation and validation.');
