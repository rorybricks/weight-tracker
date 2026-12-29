'use strict';
const assert=require('node:assert/strict');
const {bands,classify,summarize}=require('../static/indicators.js');
const {normalize}=require('../static/preferences.js');
const profile={enabled:true,sex:'male',age:42};
for(const [key,sex,bounds,names] of [
  ['bmi','',[0,18.5,25,30,35,40],['Underweight','Healthy weight','Overweight','Obesity class I','Obesity class II','Obesity class III']],
  ['ratio','',[0,.4,.5,.6],['Below reference range','Healthy central adiposity','Increased central adiposity','High central adiposity']],
  ...[['male',[0,2,6,14,18,25]],['female',[0,10,14,21,25,32]]].map(([sex,bounds])=>
    ['fat',sex,bounds,['Below essential range','Essential fat','Athletic','Fitness','Average','Obesity range']])
]){
  const zones=bands(key,{...profile,sex});
  for(const [i,n] of bounds.entries()){
    assert.equal(classify(zones,n).label,names[i]);
    if(i)assert.equal(classify(zones,n-0.00001).label,names[i-1]);
  }
  for(const n of [null,NaN,-1,Infinity])assert.equal(classify(zones,n),null);
  assert.deepEqual(bands(key,{...profile,enabled:false}),[]);
  assert.deepEqual(bands(key,{...profile,age:17}),[]);
}
assert.deepEqual(bands('fat',{enabled:true,sex:''}),[]);
assert.equal(normalize({indicators:profile}).indicators.age,42);
assert.equal(normalize({indicators:{...profile,age:17}}).indicators.enabled,false);
assert.equal(normalize({indicators:{...profile,sex:'unknown'}}).indicators.sex,'');
assert.equal(normalize({}).indicators.enabled,false);
const zones=bands('bmi',profile);
const rows=[24,25,null,30,24,null].map((value,i)=>({date:'2026-01-0'+(i+1),value}));
const summary=summarize(rows,zones,'2026-01-02');
assert.equal(summary.latest.date,'2026-01-05');
assert.equal(summary.delta,-1);
assert.deepEqual(summary.changes.map(c=>c.to),['Overweight','Obesity class I','Healthy weight']);
assert.equal(summarize(rows,zones,'2026-01-05').delta,null);
assert.equal(summarize([],zones,'2026-01-05').latest,null);
assert.deepEqual(summarize(rows,[],'2026-01-01').changes,[]);
console.log('PASS: adult reference boundaries, privacy defaults, missing data, changes and trends.');
