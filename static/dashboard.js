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
