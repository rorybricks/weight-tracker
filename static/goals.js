'use strict';
// Pure goal model and descriptive trend calculations (no suggested weight-loss rate).
const GoalAnalytics = (() => {
  const keys=['weight','fat','waist'];
  const bounds={weight:[1,700],fat:[.1,99.9],waist:[1,500]};
  const day=d=>Date.parse(d+'T00:00:00Z')/86400000;
  const iso=n=>new Date(n*86400000).toISOString().slice(0,10);
  const date=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&d>='0001-01-01'&&Number.isFinite(day(d))&&iso(day(d))===d;
  const num=(v,k)=>v==null||(typeof v==='number'&&Number.isFinite(v)&&v>=bounds[k][0]&&v<=bounds[k][1]);
  const values=g=>Object.fromEntries(keys.map(k=>[k,g?.[k]??null]));
  const targets=g=>({...values(g),targetDate:g?.targetDate??null});
  const validTargets=g=>g&&typeof g==='object'&&!Array.isArray(g)&&keys.every(k=>num(g[k],k))&&(g.targetDate==null||date(g.targetDate));
  const canonicalPlan=p=>({id:p.id,startDate:p.startDate,goals:targets(p.goals),baseline:values(p.baseline)});
  const canonical=s=>({goalPlanId:s.goalPlanId??null,goalHistory:(s.goalHistory??[]).map(canonicalPlan).sort((a,b)=>a.id.localeCompare(b.id))});
  const sameTargets=(a,b)=>JSON.stringify(targets(a))===JSON.stringify(targets(b));
  function valid(s){
    const h=s.goalHistory===undefined?[]:s.goalHistory,id=s.goalPlanId??null;
    if(!Array.isArray(h)||h.length>1000||!h.every(p=>p&&typeof p.id==='string'&&/^[a-f0-9]{32}$/.test(p.id)&&date(p.startDate)&&validTargets(p.goals)&&p.baseline&&typeof p.baseline==='object'&&!Array.isArray(p.baseline)&&keys.every(k=>num(p.baseline[k],k)))||new Set(h.map(p=>p.id)).size!==h.length)return false;
    return id===null||h.some(p=>p.id===id&&sameTargets(p.goals,s.goals));
  }
  const readings=(entries,k,today)=>entries.filter(e=>e.date<=today&&e[k]!=null).sort((a,b)=>a.date.localeCompare(b.date));
  function legacy(s,today,id=null){
    const dated=s.entries.filter(e=>e.date<=today).sort((a,b)=>a.date.localeCompare(b.date));
    return {id,startDate:dated[0]?.date??today,goals:targets(s.goals),baseline:Object.fromEntries(keys.map(k=>[k,readings(dated,k,today)[0]?.[k]??null]))};
  }
  function save(s,g,today,newId){
    if(sameTargets(s.goals,g))return s;
    const meta=canonical(s),history=meta.goalHistory;
    if(meta.goalPlanId===null&&keys.some(k=>s.goals[k]!=null))history.push(legacy(s,today,newId()));
    const plan={id:newId(),startDate:today,goals:targets(g),baseline:Object.fromEntries(keys.map(k=>[k,readings(s.entries,k,today).at(-1)?.[k]??null]))};
    return {...s,goals:plan.goals,goalPlanId:plan.id,goalHistory:[...history,plan]};
  }
  function progress(start,current,target){
    if(start===target)return current===target?100:0;
    return Math.max(0,Math.min(100,100*(current-start)/(target-start)));
  }
  function analyze(s,k,today){
    const plan=(s.goalHistory??[]).find(p=>p.id===s.goalPlanId)||legacy(s,today);
    const target=plan.goals[k];if(target==null)return null;
    const rows=readings(s.entries,k,today).filter(e=>e.date>=plan.startDate);
    const start=plan.baseline[k]??rows[0]?.[k]??null;
    const startDate=plan.baseline[k]==null?(rows[0]?.date??plan.startDate):plan.startDate;
    const startDay=day(startDate),deadline=plan.goals.targetDate?day(plan.goals.targetDate):null;
    const points=rows.map((r,i)=>{const recent=rows.slice(Math.max(0,i-6),i+1).filter(e=>day(e.date)>=day(r.date)-6);return {x:day(r.date),y:recent.reduce((a,e)=>a+e[k],0)/recent.length};});
    const last=points.at(-1), current=last?.y??null;
    const pct=start!=null&&current!=null?progress(start,current,target):null;
    const planned=deadline!=null&&deadline>startDay&&start!=null&&last?start+(target-start)*Math.max(0,Math.min(1,(last.x-startDay)/(deadline-startDay))):null;
    // Least squares on recent daily observations. Require adequate date coverage.
    const recent=rows.filter(e=>day(e.date)>=day(today)-27);
    let forecast=null,slope=null,interval=null;
    if(last&&start!=null&&recent.length>=4&&day(recent.at(-1).date)-day(recent[0].date)>=14&&day(today)-last.x<=7){
      const xy=recent.map(e=>({x:day(e.date)-last.x,y:e[k]}));
      const mx=xy.reduce((a,p)=>a+p.x,0)/xy.length,my=xy.reduce((a,p)=>a+p.y,0)/xy.length;
      slope=xy.reduce((a,p)=>a+(p.x-mx)*(p.y-my),0)/xy.reduce((a,p)=>a+(p.x-mx)**2,0);
      const days=(target-current)/slope;
      if(pct<100&&Number.isFinite(days)&&days>0&&days<=365&&last.x+Math.ceil(days)>=day(today))forecast=last.x+Math.ceil(days);
      // Invert the two-sided 95% Student t interval for slope, holding the
      // current smoothed level fixed. Do not extrapolate weak or stale trends.
      if(forecast!==null){
        const df=xy.length-2;
        const critical=[0,0,4.303,3.182,2.776,2.571,2.447,2.365,2.306,2.262,2.228,2.201,2.179,2.160,2.145,2.131,2.120,2.110,2.101,2.093,2.086,2.080,2.074,2.069,2.064,2.060,2.056][df];
        const residual=xy.reduce((sum,p)=>sum+(p.y-my-slope*(p.x-mx))**2,0);
        const spread=xy.reduce((sum,p)=>sum+(p.x-mx)**2,0);
        const margin=critical*Math.sqrt(residual/(df*spread));
        if(Math.abs(slope)>margin){
          const times=[slope-margin,slope+margin].map(rate=>last.x+Math.ceil((target-current)/rate)).sort((a,b)=>a-b);
          if(times[0]>=day(today)&&times[1]<=last.x+365)interval=times;
        }
      }
    }
    return {interval,plan,start,startDate,startDay,target,deadline,points,current,pct,planned,forecast,slope,last};
  }
  return {keys,day,iso,targets,canonical,canonicalPlan,valid,sameTargets,save,progress,analyze};
})();
if(typeof module!=='undefined')module.exports=GoalAnalytics;
