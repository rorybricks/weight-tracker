'use strict';
// Personalization is device-local. Measurements always use metric storage and API units.
const TrackerPreferences=(()=>{
 const key='weightBodyTracker.preferences.v1';
 const metrics=['weight','bmi','fat','waist','fatMass','leanMass','ratio'];
 const panels=['chart','calendar','goals','composition','report','energy','weekly','monthly','advanced','pdf','evaluation','quality'];
 const aggregations=['daily','weekly','rolling','rolling14','rolling30','rolling90','monthly'],ranges=['all','30','90','365','custom'];
 const defaults=()=>({units:'metric',indicators:{enabled:false,sex:'',age:null},order:[...metrics],cards:Object.fromEntries(metrics.map(k=>[k,true])),panels:Object.fromEntries(panels.map(k=>[k,true])),chart:{metric:'weight',aggregation:'daily',range:'all',from:'',to:'',markers:true,goal:true}});
 function normalize(raw){
  const d=defaults();if(!raw||typeof raw!=='object')return d;
  if(['metric','imperial'].includes(raw.units))d.units=raw.units;
  const profile=raw.indicators;
  if(profile){
    if(['male','female'].includes(profile.sex))d.indicators.sex=profile.sex;
    if(Number.isInteger(profile.age)&&profile.age>=18&&profile.age<=120)d.indicators.age=profile.age;
    d.indicators.enabled=profile.enabled===true&&(profile.age==null||d.indicators.age!==null);
  }
  if(Array.isArray(raw.order))d.order=[...new Set([...raw.order.filter(k=>metrics.includes(k)),...metrics])];
  for(const [keys,group] of [[metrics,'cards'],[panels,'panels']])for(const k of keys)if(typeof raw[group]?.[k]==='boolean')d[group][k]=raw[group][k];
  for(const [k,allowed] of [['metric',metrics],['aggregation',aggregations],['range',ranges]])if(allowed.includes(raw.chart?.[k]))d.chart[k]=raw.chart[k];
  for(const k of ['from','to'])if(typeof raw.chart?.[k]==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(raw.chart[k]))d.chart[k]=raw.chart[k];
  for(const k of ['markers','goal'])if(typeof raw.chart?.[k]==='boolean')d.chart[k]=raw.chart[k];
  return d;
 }
 const factor=(m,units)=>units!=='imperial'?1:['weight','fatMass','leanMass'].includes(m)?1/0.45359237:['waist','height'].includes(m)?1/2.54:1;
 const toDisplay=(v,m,units)=>v==null?v:v*factor(m,units);
 const toMetric=(v,m,units)=>v==null?v:v/factor(m,units);
 const unit=(m,units,delta=false)=>m==='fat'?(delta?'pp':'%'):['weight','fatMass','leanMass'].includes(m)?(units==='imperial'?'lb':'kg'):['waist','height'].includes(m)?(units==='imperial'?'in':'cm'):'';
 // Use two decimals for imperial inputs; unchanged inputs retain their original canonical value.
 const input=(v,m,units)=>v==null?'':(units==='imperial'&&factor(m,units)!==1?Number(toDisplay(v,m,units).toFixed(2)):v);
 function readInput(value,m,units,original=null){
  if(value==='')return null;
  const n=Number(value);if(!Number.isFinite(n))return NaN;
  if(original!=null&&n===Number(input(original,m,units)))return original;
  return Number(toMetric(n,m,units).toFixed(8));
 }
 return {key,metrics,panels,defaults,normalize,toDisplay,toMetric,unit,input,readInput};
})();
if(typeof module!=='undefined')module.exports=TrackerPreferences;
