'use strict';
// Local-only descriptive analytics. Never infer missing measurements.
const TrackerInsights = (() => {
  const shift = (date, days) => {const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10)};
  const monday = date => shift(date,-((new Date(date+'T00:00:00Z').getUTCDay()+6)%7));
  const paired = e => Number.isFinite(e.weight)&&Number.isFinite(e.fat);
  const measure = (e,k) => k==='fatMass'?(paired(e)?e.weight*e.fat/100:null):k==='leanMass'?(paired(e)?e.weight*(1-e.fat/100):null):Number.isFinite(e[k])?e[k]:null;
  const keys=['weight','fat','waist','fatMass','leanMass'];
  function composition(entries, end, days=null){
    const from=days===null?'0001-01-01':shift(end,1-days);
    const rows=entries.filter(e=>paired(e)&&e.date>=from&&e.date<=end).sort((a,b)=>a.date.localeCompare(b.date))
      .map(e=>({...e,fatMass:measure(e,'fatMass'),leanMass:measure(e,'leanMass')}));
    const first=rows[0]??null,last=rows.at(-1)??null;
    return {count:rows.length,first,last,change:rows.length>1?Object.fromEntries(keys.filter(k=>k!=='waist').map(k=>[k,last[k]-first[k]])):null};
  }
  function weeklyReport(entries,date){
    const start=monday(date),end=shift(start,6);
    const subset=(a,b)=>entries.filter(e=>e.date>=a&&e.date<=b).sort((x,y)=>x.date.localeCompare(y.date));
    const rows=subset(start,end),previous=subset(shift(start,-7),shift(start,-1));
    const avg=(rs,k)=>{const vals=rs.map(e=>measure(e,k)).filter(v=>v!==null);return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null};
    const metrics=Object.fromEntries(keys.map(k=>{const current=avg(rows,k),prior=avg(previous,k);return [k,{current,prior,change:current===null||prior===null?null:current-prior,count:rows.filter(e=>measure(e,k)!==null).length}]}));
    return {start,end,count:rows.length,metrics,notes:rows.filter(e=>e.note).map(e=>({date:e.date,note:e.note}))};
  }
  function energy({age,height,weight,sex,activity}){
    if(!Number.isInteger(age)||age<19||age>78||!Number.isFinite(height)||height<130||height>220||!Number.isFinite(weight)||weight<35||weight>250||!['male','female'].includes(sex)||![1.2,1.4,1.6,1.8].includes(activity))return null;
    const resting=10*weight+6.25*height-5*age+(sex==='male'?5:-161);
    return resting>0?{resting,maintenance:resting*activity}:null;
  }
  return {shift,monday,composition,weeklyReport,energy,keys};
})();
if(typeof module!=='undefined')module.exports=TrackerInsights;
