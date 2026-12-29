const assert=require('node:assert/strict');
const P=require('../static/preferences.js');
const d=P.defaults();
assert.deepEqual(P.normalize(null),d);
assert.deepEqual(P.normalize({units:'invalid',cards:{weight:'false'},chart:{metric:'bad',range:'999'}}),d);
const p=P.normalize({units:'imperial',cards:{weight:false},panels:{calendar:false},chart:{metric:'fat',aggregation:'rolling',range:'90',markers:false,goal:false}});
assert.equal(p.units,'imperial');assert.equal(p.cards.weight,false);assert.equal(p.cards.bmi,true);assert.equal(p.panels.calendar,false);
assert.deepEqual(p.chart,{metric:'fat',aggregation:'rolling',range:'90',from:'',to:'',markers:false,goal:false});
assert(Math.abs(P.toDisplay(2.54,'height','imperial')-1)<1e-12);
assert(Math.abs(P.toDisplay(.45359237,'weight','imperial')-1)<1e-12);
assert.equal(P.readInput('180','weight','imperial'),81.6466266); 
assert.equal(P.readInput('70','height','imperial'),177.8);
for(const [v,k] of [[81.234567,'weight'],[99.2,'waist'],[180,'height'],[24.5,'fat']]){
 const display=P.input(v,k,'imperial');
 assert.equal(P.readInput(String(display),k,'imperial',v),v);
}
assert.equal(P.readInput('','waist','imperial'),null);assert(Number.isNaN(P.readInput('bad','weight','imperial')));
assert.equal(P.unit('fat','imperial',true),'pp');assert.equal(P.unit('ratio','imperial'),'');
assert.equal(P.unit('leanMass','imperial'),'lb');
console.log('PASS: preference defaults, validation, unit conversions, exact unchanged inputs, missing values.');
assert.deepEqual(P.normalize({order:['fat','fat','missing','weight']}).order,
  ['fat','weight','bmi','waist','fatMass','leanMass','ratio']);
assert.deepEqual(P.normalize({order:null}).order,P.metrics);
