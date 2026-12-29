'use strict';

function dashboardButton(parent, text, action, label=text){
  const button=goalText(parent,'button',text,'small');
  button.type='button';
  button.setAttribute('aria-label',label);
  button.onclick=action;
  return button;
}

function arrangeCards(){
  const editor=$('cardOrder');
  editor.replaceChildren();
  const order=preferences.order;
  function move(key,index){
    const from=order.indexOf(key);
    if(from<0 || index<0 || index>=order.length)return;
    order.splice(from,1);
    order.splice(index,0,key);
    savePreferences();
    arrangeCards();
    editor.children[index].focus();
  }
  order.forEach((key,index)=>{
    const card=$('stat-'+key);
    $('dashboardCards').append(card);
    const name=card.querySelector('.stat-label').textContent.trim();
    const row=goalText(editor,'div','','layout-row');
    row.tabIndex=-1;
    row.draggable=true;
    row.ondragstart=e=>e.dataTransfer.setData('application/x-tracker-card',key);
    row.ondragover=e=>e.preventDefault();
    row.ondrop=e=>{
      e.preventDefault();
      move(e.dataTransfer.getData('application/x-tracker-card'),index);
    };
    const label=goalText(row,'label','');
    const toggle=document.createElement('input');
    toggle.type='checkbox';
    toggle.checked=preferences.cards[key];
    toggle.onchange=()=>{
      preferences.cards[key]=toggle.checked;
      applyVisibility();
      savePreferences();
    };
    label.append(toggle,name);
    dashboardButton(row,'↑',()=>move(key,index-1),t('Move up')+' · '+name).disabled=index===0;
    dashboardButton(row,'↓',()=>move(key,index+1),t('Move down')+' · '+name).disabled=index===order.length-1;
  });
}

function renderDashboard(){
  renderIndicators();
  arrangeCards();
  const dates=new Set(state.entries.map(e=>e.date));
  $('activity').hidden=!dates.size;
  if(!dates.size)return;
  const today=localDate(), start=addDays(weekStart(today),-77);
  let streak=0, best=0, recorded=0;
  for(const entry of ordered()){
    streak=dates.has(addDays(entry.date,-1))?streak+1:1;
    best=Math.max(best,streak);
  }
  const grid=$('heatmap');
  grid.replaceChildren();
  for(let i=0;i<84;i++){
    const date=addDays(start,i);
    const cell=goalText(grid,'span','','heat-day');
    if(date>today){cell.classList.add('future');continue;}
    const logged=dates.has(date);
    if(logged){cell.classList.add('logged');recorded++;}
    cell.title=fmtDate(date)+' · '+t(logged?'Recorded':'No reading');
    cell.setAttribute('role','listitem');
    cell.setAttribute('aria-label',cell.title);
  }
  $('heatDates').replaceChildren();
  for(const date of [start,today])goalText($('heatDates'),'span',fmtDate(date));
  $('activityCount').textContent=recorded+' / '+A15.span(start,today)+' '+t('days')+' · '+t('Filled squares mark recorded days.');
  const badges=$('achievements');
  badges.replaceChildren();
  goalText(badges,'span',t('Longest streak')+' · '+best+' '+t(best===1?'day':'days'));
  const milestone=[365,180,100,50,30,10,1].find(n=>dates.size>=n);
  goalText(badges,'span','✓ '+milestone+' '+t(milestone===1?'entry':'entries'));
  if(best>=7)goalText(badges,'span','✓ '+t('Full week'));
}

function setComparison(a,b){
  for(const [id,date] of Object.entries({advAFrom:a.from,advATo:a.to,advBFrom:b.from,advBTo:b.to}))$(id).value=date;
  renderAdvanced();
}
function compareCalendar(kind){
  const {a,b}=A15.calendarPeriod(localDate(),kind,localDate());
  const end=addDays(b.from,A15.span(a.from,a.to)-1);
  setComparison(a,{from:b.from,to:end<b.to?end:b.to});
}

function chartWindow(action){
  const today=localDate(),range=$('range').value;
  let to=today,from;
  if(range==='custom'){
    from=$('chartFrom').value;to=$('chartTo').value;
    if(!advRangeValid({from,to}))return;
  }else if(range==='all'){
    from=ordered()[0]?.date||addDays(today,-29);
  }else{
    from=addDays(today,1-Number(range));
  }
  const days=A15.span(from,to);
  if(action==='compare'){
    const previous=addDays(from,-days);
    if(!validDate(previous))return;
    if(!preferences.panels.advanced){
      preferences.panels.advanced=true;
      applyVisibility();savePreferences();
    }
    setComparison({from,to},{from:previous,to:addDays(from,-1)});
    $('panel-advanced').scrollIntoView({block:'start'});
    return;
  }
  const width=action==='in'?Math.ceil(days/2):action==='out'?days*2:days;
  const offset=Math.ceil(days/2)*(action==='back'?-1:action==='forward'?1:0);
  to=addDays(to,offset);
  if(to>today)to=today;
  from=addDays(to,1-width);
  if(!validDate(from))return;
  $('range').value='custom';
  $('chartFrom').value=from;
  $('chartTo').value=to;
  Object.assign(preferences.chart,{range:'custom',from,to});
  savePreferences();draw();
}

for(const [action,label] of [['back','Earlier'],['in','Zoom in'],['out','Zoom out'],['forward','Later'],['compare','Compare periods']]){
  dashboardButton($('chartTools'),t(label),()=>chartWindow(action)).id='view-'+action;
}
dashboardButton($('compareTools'),t('Week to date'),()=>compareCalendar('week')).id='compare-week';
dashboardButton($('compareTools'),t('Month to date'),()=>compareCalendar('month')).id='compare-month';
for(const key of P.metrics)$('pref-cards-'+key).addEventListener('change',arrangeCards);

const indicatorNames={bmi:'BMI',fat:'Body fat (%)',ratio:'Waist-to-height ratio'};
const indicatorHelp={
  bmi:'Weight divided by height squared. BMI cannot distinguish muscle from fat.',
  fat:'Share of body weight from fat. Age, hydration and measurement method affect estimates.',
  ratio:'Waist divided by height. NICE uses this measure alongside BMI for adults with BMI below 35.'
};
function indicatorNumber(value,key,signed=false){
  return new Intl.NumberFormat(t('en-GB'),{
    maximumFractionDigits:key==='ratio'?4:2,signDisplay:signed?'exceptZero':'auto'
  }).format(value)+(key==='fat'?(signed?' pp':'%'):'');
}
function indicatorBandText(b,key){
  const n=v=>indicatorNumber(v,key);
  const range=!b.from?'< '+n(b.to):b.to===Infinity?'≥ '+n(b.from):n(b.from)+' – < '+n(b.to);
  return range+' · '+t(b.label);
}
function indicatorSummary(entries,key,cutoff){
  const rows=entries.map(e=>({date:e.date,value:getValue(e,key)}));
  return Indicators.summarize(rows,Indicators.bands(key,preferences.indicators),cutoff);
}
function indicatorGauge(parent,key,zones,value){
  const gauge=goalText(parent,'div','','indicator-scale');
  gauge.setAttribute('aria-hidden','true');
  const max=Math.max({bmi:45,fat:40,ratio:0.75}[key],value*1.04);
  for(const band of zones){
    const part=goalText(gauge,'span','');
    part.style.backgroundColor=band.color;
    part.style.width=(Math.min(band.to,max)-band.from)/max*100+'%';
    part.title=indicatorBandText(band,key);
  }
  const pointer=goalText(gauge,'i','');
  pointer.style.left=value/max*100+'%';
}
function renderIndicators(){
  const profile=preferences.indicators;
  $('indicatorEnabled').checked=profile.enabled;
  $('indicatorSex').value=profile.sex;
  $('indicatorAge').value=profile.age??'';
  $('indicatorBody').hidden=!profile.enabled;
  const parent=$('indicatorCards');
  parent.replaceChildren();
  if(!profile.enabled)return;
  const entries=ordered(), cutoff=addDays(localDate(),-29);
  $('indicatorAdvice').textContent=t('Adult screening references only. Check your height. Current settings apply to all dates.')+
    (profile.age>=65?' '+t('At 65 or older, interpret BMI with muscle mass, mobility and overall health in mind.'):'');
  for(const key of Indicators.metrics){
    const zones=Indicators.bands(key,profile);
    const {latest,first,delta,changes}=indicatorSummary(entries,key,cutoff);
    const card=goalText(parent,'article','','indicator-card');
    card.id='indicator-'+key;
    goalText(card,'h3',t(indicatorNames[key]));
    if(latest){
      const line=goalText(card,'div','','indicator-reading');
      goalText(line,'strong',indicatorNumber(latest.value,key));
      goalText(line,'span',fmtDate(latest.date));
      if(latest.zone){
        goalText(card,'div',t(latest.zone.label),'indicator-label');
        indicatorGauge(card,key,zones,latest.value);
      }
      const trend=delta===null?t('Two readings needed'):indicatorNumber(delta,key,true)+' · '+fmtDate(first.date)+' → '+fmtDate(latest.date);
      goalText(card,'p',t('Last 30 days')+' · '+trend,'help');
    }else goalText(card,'p',t('No readings yet.'),'help');
    if(!zones.length)goalText(card,'p',t('Choose a body fat reference to see ranges.'),'help');
    goalText(card,'p',t(indicatorHelp[key]),'help');
    if(!zones.length)continue;
    const refs=goalText(card,'details','');
    goalText(refs,'summary',t('Reference ranges')+' · '+({bmi:'WHO',ratio:'NICE',fat:'ACE'})[key]);
    for(const b of zones){
      const item=goalText(refs,'div',indicatorBandText(b,key),'indicator-band');
      item.style.borderColor=b.color;
    }
    if(changes.length){
      const history=goalText(card,'details','');
      goalText(history,'summary',t('Classification changes')+' ('+changes.length+')');
      const list=goalText(history,'ol','');
      history.ontoggle=()=>{
        if(!history.open||list.childElementCount)return;
        for(const c of changes.reverse())goalText(list,'li',fmtDate(c.date)+' · '+t(c.from)+' → '+t(c.to));
      };
    }
  }
}

function updateIndicators(){
  const age=$('indicatorAge');
  const valid=age.checkValidity();
  $('indicatorWarning').hidden=valid;
  if(!valid)$('indicatorEnabled').checked=false;
  preferences.indicators={enabled:$('indicatorEnabled').checked,sex:$('indicatorSex').value,
    age:valid&&age.value?age.valueAsNumber:null};
  savePreferences();
  renderIndicators();
  draw();
}
for(const id of ['indicatorEnabled','indicatorSex','indicatorAge'])$(id).onchange=updateIndicators;

function indicatorReport(period){
  if(!preferences.indicators.enabled)return null;
  const entries=ordered().filter(e=>e.date>=period.from&&e.date<=period.to);
  const rows=[];
  for(const key of Indicators.metrics){
    const {latest,first}=indicatorSummary(entries,key,period.from);
    if(!latest?.zone)continue;
    const reference=key==='fat'?' · '+t(preferences.indicators.sex==='female'?'Female':'Male'):'';
    rows.push([t(indicatorNames[key])+reference,fmtDate(latest.date),indicatorNumber(latest.value,key),
      t(first.zone.label),t(latest.zone.label)]);
  }
  return rows.length?{title:t('Adult indicators'),rows,
    headers:['Measurement','Date','Latest value','First category','Latest category'].map(t),
    note:t('Screening ranges only. Values use current height and settings.')}:null;
}
