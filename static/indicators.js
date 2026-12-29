'use strict';

// Lower bounds are inclusive. Keep classification independent of display rounding.
const Indicators=(()=>{
  const metrics=['bmi','fat','ratio'];
  const colors=['#6688aa','#47a58c','#e3b448','#de874c','#c85a58','#984c69'];
  const bmi=[[0,'Underweight',0],[18.5,'Healthy weight',1],[25,'Overweight',2],
    [30,'Obesity class I',3],[35,'Obesity class II',4],[40,'Obesity class III',5]];
  const ratio=[[0,'Below reference range',0],[0.4,'Healthy central adiposity',1],
    [0.5,'Increased central adiposity',3],[0.6,'High central adiposity',4]];
  const fatNames=['Below essential range','Essential fat','Athletic','Fitness','Average','Obesity range'];
  const fatColors=[5,0,1,1,2,4];
  const fat=limits=>limits.map((v,i)=>[v,fatNames[i],fatColors[i]]);
  const tables={bmi,ratio,male:fat([0,2,6,14,18,25]),female:fat([0,10,14,21,25,32])};

  function bands(metric,profile){
    if(!profile.enabled || (profile.age!=null && profile.age<18))return [];
    const table=metric==='fat'?tables[profile.sex]:tables[metric];
    if(!table)return [];
    return table.map(([from,label,index],i)=>({
      from,to:table[i+1]?.[0]??Infinity,label,color:colors[index]
    }));
  }
  function classify(zones,value){
    if(!Number.isFinite(value))return null;
    // Remove floating point noise from height-based calculations at a boundary.
    const n=Number(value.toPrecision(14));
    return zones.find(b=>n>=b.from && n<b.to)??null;
  }
  // Input is sorted by date. Compare the first and last actual reading in the window.
  function summarize(rows,zones,cutoff){
    let latest=null,first=null;
    const changes=[];
    for(const row of rows){
      if(!Number.isFinite(row.value))continue;
      const zone=classify(zones,row.value);
      if(latest?.zone && zone && latest.zone!==zone)
        changes.push({date:row.date,from:latest.zone.label,to:zone.label});
      latest={...row,zone};
      if(row.date>=cutoff && !first)first=latest;
    }
    const delta=first && first.date!==latest.date?latest.value-first.value:null;
    return {latest,first,delta,changes};
  }
  return {metrics,bands,classify,summarize};
})();
if(typeof module!=='undefined')module.exports=Indicators;
