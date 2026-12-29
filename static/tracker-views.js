'use strict';
function renderCalendar(){
 const today=localDate(),month=calendarView,grid=$('calendarDays'),entries=new Map(state.entries.map(e=>[e.date,e]));
 grid.replaceChildren();$('calendarMonth').textContent=fmtMonth(month);$('calendarNext').disabled=month>=monthStart(today);$('calendarPrev').disabled=month<='0001-01-01';
 const logged=state.entries.filter(e=>monthStart(e.date)===month).length;
 $('calendarCount').textContent=logged+t(" of ")+Number(monthEnd(month).slice(-2))+t(" days recorded");
 for(const date of calendarDates(month)){if(date===null){const blank=document.createElement('span');blank.setAttribute('aria-hidden','true');grid.append(blank);continue;}
 const entry=entries.get(date),button=document.createElement('button');button.type='button';button.className='calendar-day'+(entry?' logged':'')+(date===today?' today':'');button.disabled=date>today;button.setAttribute('aria-label',fmtDate(date)+(entry?t(", recorded ")+displayMetric(entry.weight,"weight")+unitFor("weight")+t(", edit measurement"):t(", add measurement")));if(date===today)button.setAttribute('aria-current','date');const day=document.createElement('strong');day.textContent=String(Number(date.slice(-2)));button.append(day);if(entry){const detail=document.createElement('span');detail.className='calendar-detail';detail.textContent=displayMetric(entry.weight,'weight')+unitFor('weight');button.append(detail);}button.onclick=()=>selectCalendarDate(date);grid.append(button);}
}
$('calendarPrev').onclick=()=>{if(calendarView>'0001-01-01'){calendarView=shiftMonth(calendarView,-1);renderCalendar();}};
$('calendarNext').onclick=()=>{if(calendarView<monthStart(localDate())){calendarView=shiftMonth(calendarView,1);renderCalendar();}};
$('calendarToday').onclick=()=>{calendarView=monthStart(localDate());renderCalendar();};
function fmtMonth(date,short=false){return new Intl.DateTimeFormat(t("en-GB"),{month:short?'short':'long',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));}
function difference(current,previous){return current==null||previous==null?null:current-previous;}
function formatDifference(value,metric){if(value==null)return '—';const rounded=Math.abs(P.toDisplay(value,metric,preferences.units))<(metric==='ratio'?.0005:.05)?0:value;return (rounded>0?'+':'')+displayMetric(rounded,metric)+config[metric].unit;}
function monthlyAverages(entries=ordered()){
 const grouped=new Map();
 for(const entry of entries){const start=monthStart(entry.date);if(!grouped.has(start))grouped.set(start,[]);grouped.get(start).push(entry);}
 return Array.from(grouped,([date,rows])=>({date,end:monthEnd(date),...averageMetrics(rows),count:rows.length,fatCount:rows.filter(e=>e.fat!=null).length,waistCount:rows.filter(e=>e.waist!=null).length})).sort((a,b)=>a.date.localeCompare(b.date));
}
function weeklyAverages(entries=ordered()){
 const grouped=new Map();
 for(const entry of entries){const start=weekStart(entry.date);if(!grouped.has(start))grouped.set(start,[]);grouped.get(start).push(entry);}
 const result=Array.from(grouped,([date,rows])=>({date,end:addDays(date,6),...averageMetrics(rows),count:rows.length,fatCount:rows.filter(e=>e.fat!=null).length,waistCount:rows.filter(e=>e.waist!=null).length})).sort((a,b)=>a.date.localeCompare(b.date));
 const byWeek=new Map(result.map(row=>[row.date,row]));
 return result.map(row=>{const previous=byWeek.get(addDays(row.date,-7));return {...row,change:Object.fromEntries(metricKeys.map(m=>[m,difference(row[m],previous?.[m])]))};});
}
function renderWeekly(){
 const body=$('weeklyHistory');body.replaceChildren();const rows=weeklyAverages().reverse();
 if(!rows.length){const tr=document.createElement('tr');const td=document.createElement('td');td.colSpan=11;td.className='empty-row';td.textContent=t("Weekly averages appear after your first measurement.");tr.append(td);body.append(tr);return;}
 for(const row of rows){const tr=document.createElement('tr');const date=document.createElement('td');date.textContent=fmtDate(row.date)+' – '+fmtDate(row.end);if(row.date===weekStart(localDate())){const tag=document.createElement('span');tag.className='weekly-current';tag.textContent=t("Current week");date.append(tag);}tr.append(date);
 for(const m of metricKeys){const td=document.createElement('td');td.textContent=displayMetric(row[m],m);const delta=document.createElement('span');delta.className='week-delta';delta.textContent=formatDifference(row.change[m],m);delta.title=t("Change from previous calendar week");td.append(delta);tr.append(td);}
 for(const value of [row.count+' / 7',String(row.fatCount),String(row.waistCount)]){const td=document.createElement('td');td.textContent=value;tr.append(td);}body.append(tr);}
}
function renderMonthly(){
 const body=$('monthlyHistory');body.replaceChildren();const rows=monthlyAverages().reverse();
 if(!rows.length){const tr=document.createElement('tr');const td=document.createElement('td');td.colSpan=11;td.className='empty-row';td.textContent=t("Monthly averages appear after your first measurement.");tr.append(td);body.append(tr);return;}
 for(const row of rows){const tr=document.createElement('tr');const date=document.createElement('td');date.textContent=fmtMonth(row.date);if(row.date===monthStart(localDate())){const tag=document.createElement('span');tag.className='weekly-current';tag.textContent=t("Current month");date.append(tag);}tr.append(date);
 for(const value of [...metricKeys.map(m=>displayMetric(row[m],m)),row.count+' / '+Number(row.end.slice(-2)),String(row.fatCount),String(row.waistCount)]){const td=document.createElement('td');td.textContent=value;tr.append(td);}body.append(tr);}
}
const config={weight:{label:t("Weight (kg)"),color:'#106b59',unit:' kg'},bmi:{label:t('BMI'),color:'#417d9f',unit:''},fat:{label:t("Body fat (%)"),color:'#8b6bad',unit:' pp'},waist:{label:t("Waist (cm)"),color:'#b57940',unit:' cm'},fatMass:{label:t("Fat mass (kg)"),color:'#b65770',unit:' kg'},leanMass:{label:t("Fat-free mass (kg)"),color:'#388784',unit:' kg'},ratio:{label:t("Waist-to-height ratio"),color:'#5b8cbd',unit:''}};
function format(v){return v===null||v===undefined?'—':v.toFixed(1);}
function formatMetric(v,m){return v==null?'—':v.toFixed(m==='ratio'?3:1);}
function message(el,msg,error=false){el.textContent=msg;el.classList.toggle('error',error);}
function goalProgress(start,current,target){return GoalAnalytics.progress(start,current,target);}
function goalText(parent,tag,text,cls=''){
  const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;parent.append(el);return el;
}
function goalChart(parent,a,key){
  if(!a.points.length||typeof document.createElementNS!=='function')return;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 440 205');svg.setAttribute('role','img');
  svg.setAttribute('aria-label',config[key].label+' · '+t('Planned versus actual progress'));
  svg.setAttribute('class','goal-chart');
  const node=(tag,attrs,text)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!=null)e.textContent=text;svg.append(e);return e;};
  const first=a.startDay,last=a.last.x,hasPlan=a.deadline!=null&&a.deadline>first&&a.start!=null;
  const end=Math.max(first+1,last,hasPlan?a.deadline:first,a.forecast??first);
  const vals=[...a.points.map(p=>p.y),a.target,...(a.start==null?[]:[a.start])];
  const min=Math.min(...vals),max=Math.max(...vals),pad=Math.max((max-min)*.12,.2);
  const x=d=>52+(d-first)/(end-first)*372,y=v=>160-(v-(min-pad))/(max-min+2*pad)*140;
  for(let i=0;i<5;i++){const v=min-pad+(max-min+2*pad)*i/4;node('line',{x1:52,x2:424,y1:y(v),y2:y(v),stroke:'currentColor',opacity:.12});node('text',{x:45,y:y(v)+4,'text-anchor':'end',fill:'currentColor','font-size':12},displayMetric(v,key));}
  const line=(points,color,dash)=>node('polyline',{points:points.map(p=>x(p.x)+','+y(p.y)).join(' '),fill:'none',stroke:color,'stroke-width':2.5,'stroke-dasharray':dash||'none','stroke-linejoin':'round'});
  line([{x:first,y:a.target},{x:end,y:a.target}],'#b57940','3 5');
  if(hasPlan)line([{x:first,y:a.start},{x:a.deadline,y:a.target},...(end>a.deadline?[{x:end,y:a.target}]:[])],'#9c7139','8 5');
  line(a.points,'#168e81');for(const p of [a.points[0],a.last])node('circle',{cx:x(p.x),cy:y(p.y),r:3.5,fill:'#168e81'});
  if(a.forecast)line([a.last,{x:a.forecast,y:a.target}],'#168e81','5 5');
  for(const [d,align] of [[first,'start'],[end,'end']])node('text',{x:x(d),y:184,'text-anchor':align,fill:'currentColor','font-size':12},fmtDate(GoalAnalytics.iso(d)));
  parent.append(svg);
  goalText(parent,'p',t('Solid teal: 7-day average · dashed teal: forecast · brown: planned path / target'),'help');
}
function renderGoalProgress(){
  const panel=$('goalProgress');panel.replaceChildren();
  for(const [key,f] of Object.entries(goalFields)){
    const a=GoalAnalytics.analyze(state,key,localDate());if(!a)continue;
    const row=document.createElement('section');row.className='goal-analysis';
    if(a.pct!=null){
      const ring=goalText(row,'span',Math.floor(a.pct)+'%','goal-ring');
      ring.style.setProperty('--completion',a.pct+'%');
      ring.setAttribute('aria-hidden','true');
    }
    goalText(row,'h3',config[key].label);
    goalText(row,'p',t('Target: ')+displayMetric(a.target,key)+unitFor(key)+' · '+t('Baseline: ')+(a.start==null?'—':displayMetric(a.start,key)+unitFor(key))+' · '+fmtDate(a.startDate),'help');
    if(a.current==null){goalText(row,'p',t('Add a measurement on or after the goal start date to see progress.'),'help');panel.append(row);continue;}
    goalText(row,'p',t('7-day average: ')+displayMetric(a.current,key)+unitFor(key)+' · '+Math.floor(a.pct)+t('% complete'));

    const milestones=document.createElement('div');milestones.className='goal-milestones';
    for(const n of [25,50,75,100]){const badge=goalText(milestones,'span',(a.pct>=n?'✓ ':'')+n+'%');badge.className=a.pct>=n?'met':'';}
    row.append(milestones);
    if(a.planned!=null){const delta=a.current-a.planned;goalText(row,'p',t('Planned value on last measurement date: ')+displayMetric(a.planned,key)+unitFor(key)+' · '+t('Difference: ')+(delta>0?'+':'')+displayMetric(delta,key)+config[key].unit,'help');}
    if(a.deadline!=null){goalText(row,'p',t('Target date: ')+fmtDate(GoalAnalytics.iso(a.deadline))+(a.deadline<GoalAnalytics.day(localDate())?' · '+t('Date passed'):'')+(a.deadline<=a.startDay?' · '+t('Planned path unavailable: target date is not after start date.'):''),'help');}
    goalText(row,'p',a.pct>=100?t('Target reached in recorded trend.'):a.forecast?t('Estimated target date: ')+fmtDate(GoalAnalytics.iso(a.forecast)):t('No reliable target-date estimate yet.'),'goal-forecast');
    if(a.interval&&a.interval[0]!==a.interval[1]){
      goalText(row,'p',t('Trend range')+' · '+a.interval.map(d=>fmtDate(GoalAnalytics.iso(d))).join(' – '),'help');
      goalText(row,'p',t('Based on the 95% slope interval at your current average. Future readings can fall outside this range.'),'help');
    }
    goalChart(row,a,key);panel.append(row);
  }
  renderGoalHistory();
}
function renderGoalHistory(){
  const parent=$('goalHistory');parent.replaceChildren();
  const history=[...(state.goalHistory??[])].sort((a,b)=>b.startDate.localeCompare(a.startDate)||Number(b.id===state.goalPlanId)-Number(a.id===state.goalPlanId)||a.id.localeCompare(b.id));
  if(!history.length){goalText(parent,'p',t('Saved goal changes will appear here.'),'help');return;}
  for(const p of history){
    const row=document.createElement('div');row.className='goal-history-row';
    goalText(row,'strong',fmtDate(p.startDate)+' · '+t(p.id===state.goalPlanId?'Current plan':'Previous plan'));
    const targets=GoalAnalytics.keys.filter(k=>p.goals[k]!=null).map(k=>config[k].label+': '+displayMetric(p.goals[k],k)+unitFor(k));
    goalText(row,'p',targets.join(' · ')||t('Goals cleared'),'help');
    if(p.goals.targetDate)goalText(row,'p',t('Target date: ')+fmtDate(p.goals.targetDate),'help');
    const baseline=GoalAnalytics.keys.filter(k=>p.goals[k]!=null&&p.baseline[k]!=null).map(k=>config[k].label+': '+displayMetric(p.baseline[k],k)+unitFor(k));
    if(baseline.length)goalText(row,'p',t('Baseline: ')+baseline.join(' · '),'help');
    parent.append(row);
  }
}
const insightLabels={weight:'Weight',fat:'Body fat',waist:'Waist',fatMass:'Fat mass',leanMass:'Fat-free mass'};
function insightValue(v,k,change=false){
  if(v==null)return '—';
  const unit=unitFor(k,change);v=P.toDisplay(v,k,preferences.units);
  return (change&&v>=.05?'+':'')+new Intl.NumberFormat(t('en-GB'),{minimumFractionDigits:1,maximumFractionDigits:1}).format(Math.abs(v)<.05?0:v)+unit;
}
function renderComposition(){
  const target=$('compositionResult');target.replaceChildren();
  const range=$('compositionRange').value;
  const a=TrackerInsights.composition(ordered(),localDate(),range==='all'||!range?null:Number(range));
  goalText(target,'p',t('Paired readings: ')+a.count,'help');
  if(!a.last){goalText(target,'p',t('No paired measurements in this period.'));return;}
  const grid=goalText(target,'div','','insight-grid');
  for(const [label,e] of (a.count>1?[['First paired reading',a.first],['Latest paired reading',a.last]]:[['Latest paired reading',a.last]])){
    const card=goalText(grid,'div','');
    goalText(card,'strong',t(label)+' · '+fmtDate(e.date));
    goalText(card,'p',t('Weight')+': '+insightValue(e.weight,'weight')+' · '+t('Body fat')+': '+insightValue(e.fat,'fat'));
    const bar=goalText(card,'div','','composition-bar');bar.setAttribute('aria-hidden','true');
    goalText(bar,'div','','composition-fat').style.width=e.fat+'%';
    goalText(bar,'div','','composition-lean').style.width=(100-e.fat)+'%';
    goalText(card,'p',t('Fat mass')+': '+insightValue(e.fatMass,'fatMass')+' · '+t('Fat-free mass')+': '+insightValue(e.leanMass,'leanMass'));
  }
  if(a.change){goalText(target,'strong',t('Change between paired readings'));goalText(target,'p',Object.entries(a.change).map(([k,v])=>t(insightLabels[k])+': '+insightValue(v,k,true)).join(' · '));}
  else goalText(target,'p',t('No earlier paired reading for comparison.'),'help');
}
function selectedReport(){
  const date=$('reportDate').value;return TrackerInsights.weeklyReport(ordered(),validDate(date)?date:localDate());
}
function reportLines(r){
  const lines=[t('Weekly report')+' · '+fmtDate(r.start)+' – '+fmtDate(r.end),t('Recorded days: ')+r.count+'/7'];
  for(const k of TrackerInsights.keys){const m=r.metrics[k];lines.push(t(insightLabels[k])+': '+insightValue(m.current,k)+' | '+t('Previous week')+': '+insightValue(m.prior,k)+' | '+t('Change')+': '+insightValue(m.change,k,true)+' | '+t('Recorded readings')+': '+m.count);}
  lines.push('',t('Measurement notes'),...(r.notes.length?r.notes.map(e=>fmtDate(e.date)+': '+e.note):[t('No notes this week.')]));
  return lines;
}
function renderReport(){
  const target=$('reportResult');target.replaceChildren();const r=selectedReport();
  goalText(target,'strong',fmtDate(r.start)+' – '+fmtDate(r.end));
  goalText(target,'p',t('Recorded days: ')+r.count+'/7');
  if(!r.count)goalText(target,'p',t('No measurements this week.'));
  const table=goalText(target,'table','','insight-table'),head=goalText(table,'thead',''),hr=goalText(head,'tr','');
  for(const key of ['Measurement','This week','Previous week','Change','Recorded readings']){const th=goalText(hr,'th',t(key));th.setAttribute('scope','col');}
  const body=goalText(table,'tbody','');
  for(const k of TrackerInsights.keys){const m=r.metrics[k],tr=goalText(body,'tr','');const th=goalText(tr,'th',t(insightLabels[k]));th.setAttribute('scope','row');for(const v of [insightValue(m.current,k),insightValue(m.prior,k),insightValue(m.change,k,true),String(m.count)])goalText(tr,'td',v);}
  goalText(target,'h3',t('Measurement notes'));
  if(!r.notes.length)goalText(target,'p',t('No notes this week.'),'help');
  for(const e of r.notes)goalText(target,'p',fmtDate(e.date)+': '+e.note,'report-note');
}
$('compositionRange').addEventListener('change',renderComposition);
$('reportDate').addEventListener('change',renderReport);
$('reportDownload').onclick=()=>{const r=selectedReport();download('weight-tracker-report-'+r.start+'.txt',reportLines(r).join('\r\n'),'text/plain;charset=utf-8');};
$('energyUseProfile').onclick=()=>{delete draftAnchors.energyHeight;delete draftAnchors.energyWeight;$('energyHeight').value=formValue(state.height,'height');$('energyWeight').value=formValue(ordered().at(-1)?.weight,'weight');$('energyResult').replaceChildren();};
$('energyForm').addEventListener('input',()=>$('energyResult').replaceChildren());
$('energyForm').addEventListener('submit',ev=>{
  ev.preventDefault();const result=$('energyResult');result.replaceChildren();
  const e=TrackerInsights.energy({age:$('energyAge').valueAsNumber,height:readField('energyHeight',state.height),weight:readField('energyWeight',ordered().at(-1)?.weight),sex:$('energySex').value,activity:Number($('energyActivity').value)});
  if(!e){goalText(result,'p',t('Check the calculator inputs.'));return;}
  const grid=goalText(result,'div','','insight-grid'),fmt=n=>new Intl.NumberFormat(t('en-GB')).format(Math.round(n/10)*10)+' kcal/day';
  for(const [key,value] of [['Resting energy estimate',e.resting],['Maintenance energy estimate',e.maintenance]]){const card=goalText(grid,'div','');goalText(card,'p',t(key));goalText(card,'strong',fmt(value).replace('kcal/day',t('kcal/day')));}
});

