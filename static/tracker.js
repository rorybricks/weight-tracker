'use strict';
function render(){
  const entries=ordered();
  const currentAverage=averageMetrics(lastSevenDays(entries));const currentWeek=weeklyAverages(entries).find(row=>row.date===weekStart(localDate()));
  for(const m of metricKeys){const id=m;
    const series=entries.filter(e=>getValue(e,m)!==null);const last=series.at(-1),first=series[0];
    $(id+'Value').textContent=last?displayMetric(getValue(last,m),m):'—';
    let line=t("No entries yet");
    if(last){line=fmtDate(last.date);if(series.length>1){line=formatDifference(getValue(last,m)-getValue(first,m),m)+t(" since first");}}
    $(id+'Change').textContent=line;$(id+'Change').title=last?t("Latest: ")+fmtDate(last.date):'';
    const avg=currentAverage[m],unit=m==='fat'?'%':config[m].unit;
    $(id+'Rolling').textContent=t("7-day avg: ")+displayMetric(avg,m)+(avg===null?'':unit);
    $(id+'WeekChange').textContent=t("This week vs last: ")+formatDifference(currentWeek?.change[m],m);
    $(id+'WeekChange').title=t("Average of this calendar week minus average of the previous calendar week (available readings only).");
    if(goalFields[m]){const goal=state.goals[m];let label=goal===null?'':t("Goal: ")+displayMetric(goal,m)+unitFor(m);if(goal!==null&&last){let delta=getValue(last,m)-goal;if(Math.abs(P.toDisplay(delta,m,preferences.units))<.05)delta=0;label+=t(" · Difference: ")+(delta>0?'+':'')+displayMetric(delta,m)+config[m].unit;}$(id+'Goal').textContent=label;}
  }
  $('countLabel').textContent=entries.length+' '+(entries.length===1?t("entry"):t("entries"));
  $('history').replaceChildren(); 
  if(!entries.length){const tr=document.createElement('tr');const td=document.createElement('td');td.colSpan=9;td.className='empty-row';td.textContent=t("No measurements logged. Add your first entry above.");tr.append(td);$('history').append(tr);}
  for(const e of entries.reverse()){
    const tr=document.createElement('tr');for(const v of [fmtDate(e.date),displayMetric(e.weight,'weight'),format(bmi(e.weight)),format(e.fat),displayMetric(e.waist,'waist'),displayMetric(getValue(e,'fatMass'),'fatMass'),displayMetric(getValue(e,'leanMass'),'leanMass'),displayMetric(getValue(e,'ratio'),'ratio')]){const td=document.createElement('td');td.textContent=v;tr.append(td);}
    const td=document.createElement('td');td.className='right';
    const edit=document.createElement('button');edit.className='small';edit.type='button';edit.textContent=t("Edit");edit.onclick=()=>editEntry(e);
    const del=document.createElement('button');del.className='small danger';del.type='button';del.textContent=t("Delete");del.style.marginLeft='6px';del.onclick=()=>{if(confirm(t("Delete the measurement for ")+fmtDate(e.date)+'?')){if(!captureDeleted(e))return;if(editableDate===e.date)resetForm();persist({...state,entries:state.entries.filter(x=>x.date!==e.date)});message($('historyMessage'),t("Measurement deleted."));}};
    td.append(edit,del);tr.append(td);$('history').append(tr);
    if(e.note)goalText(tr.children[0],'div',e.note,'measurement-note');
  }
  if(typeof renderDashboard==='function')renderDashboard();
  renderAdvanced();renderRecovery();renderComposition();renderReport();renderGoalProgress();renderWeekly();renderMonthly();renderCalendar();for(const id of ['height','goalWeight','goalWaist'])delete draftAnchors[id];$('height').value=formValue(state.height,'height');for(const [key,f] of Object.entries(goalFields))$(f.id).value=formValue(state.goals[key],key);$('goalDate').value=state.goals.targetDate??'';updatePreview();draw();
}
function updatePreview(){const w=readField('entryWeight',state.entries.find(e=>e.date===editableDate)?.weight);$('bmiPreview').textContent=validNum(w,1,700)?format(bmi(w)):'—';}
function resetForm(){delete draftAnchors.entryWeight;delete draftAnchors.entryWaist;editableDate=null;$('entryForm').reset();$('entryNote').value='';$('entryDate').value=localDate();$('entryDate').max=localDate();$('formTitle').textContent=t("Log measurement");$('saveButton').textContent=t("Save measurement");$('cancelEdit').hidden=true;updatePreview();message($('formMessage'),'');}
function editEntry(e){delete draftAnchors.entryWeight;delete draftAnchors.entryWaist;editableDate=e.date;$('entryDate').value=e.date;$('entryWeight').value=formValue(e.weight,'weight');$('entryFat').value=e.fat??'';$('entryWaist').value=formValue(e.waist,'waist');$('entryNote').value=e.note??'';$('formTitle').textContent=t("Edit measurement");$('saveButton').textContent=t("Update measurement");$('cancelEdit').hidden=false;message($('formMessage'),'');updatePreview();$('entryWeight').focus();$('entryForm').scrollIntoView({block:'nearest',behavior:'smooth'});}
$('entryWeight').addEventListener('input',updatePreview);$('cancelEdit').onclick=resetForm;
$('entryForm').addEventListener('submit',ev=>{ev.preventDefault();const date=$('entryDate').value,weight=readField('entryWeight',state.entries.find(e=>e.date===editableDate)?.weight),fat=$('entryFat').value===''?null:$('entryFat').valueAsNumber,waist=readField('entryWaist',state.entries.find(e=>e.date===editableDate)?.waist);const note=$('entryNote').value;if(note.length>500||/[\uD800-\uDFFF]/u.test(note)||!validDate(date)||!validNum(weight,1,700)||(fat!==null&&!validNum(fat,.1,99.9))||(waist!==null&&!validNum(waist,1,500))){message($('formMessage'),t("Check the date and measurement values."),true);return;}const exists=state.entries.some(e=>e.date===date&&e.date!==editableDate);if(exists&&!confirm(t("A measurement already exists for this date. Replace it?")))return;const entry={date,weight,fat,waist,...(note?{note}:{})};if(state.entries.length>=20000&&!state.entries.some(e=>e.date===date||e.date===editableDate)){message($('formMessage'),t('Measurement limit reached.'),true);return;}if(TrackerAdvanced.checkEntry(entry,state.entries,editableDate??date).length&&!confirm(t('Review suggested: a nearby reading differs substantially. Save anyway?')))return;persist({...state,entries:[...state.entries.filter(e=>e.date!==date&&e.date!==editableDate),entry]});resetForm();message($('formMessage'),t("Measurement saved."));});
$('heightForm').addEventListener('submit',ev=>{ev.preventDefault();const height=readField('height',state.height);if(!validNum(height,50,250))return;delete draftAnchors.height;persist({...state,height});message($('formMessage'),t("Height saved. BMI recalculated."));});
$('goalsForm').addEventListener('submit',ev=>{ev.preventDefault();const goals=emptyGoals();for(const [key,f] of Object.entries(goalFields)){const input=$(f.id);const v=fieldMetrics[f.id]?readField(f.id,state.goals[key]):input.value===''?null:input.valueAsNumber;if(v!==null&&!validNum(v,f.min,f.max)){message($('goalMessage'),t("Check the goal values."),true);return;}goals[key]=v;}goals.targetDate=$('goalDate').value||null;if(goals.targetDate&&!validCalendarDate(goals.targetDate)){message($('goalMessage'),t("Check the target date."),true);return;}if((state.goalHistory??[]).length>=999&&!GoalAnalytics.sameTargets(state.goals,goals)){message($('goalMessage'),t("Goal history limit reached; export a backup before replacing history."),true);return;}const newId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');delete draftAnchors.goalWeight;delete draftAnchors.goalWaist;persist(GoalAnalytics.save(state,goals,localDate(),newId));message($('goalMessage'),t("Goals saved."));});
document.querySelectorAll('[data-metric]').forEach(b=>b.onclick=()=>{metric=b.dataset.metric;preferences.chart.metric=metric;savePreferences();document.querySelectorAll('[data-metric]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw();});
$('range').addEventListener('change',()=>{preferences.chart.range=$('range').value;$('customRangeFields').hidden=preferences.chart.range!=='custom';savePreferences();draw();});for(const [id,key] of [['chartFrom','from'],['chartTo','to']])$(id).addEventListener('change',()=>{preferences.chart[key]=$(id).value;savePreferences();draw();});$('aggregation').addEventListener('change',()=>{preferences.chart.aggregation=$('aggregation').value;savePreferences();draw();});
const csvValue=(v,m)=>v==null?'':formatMetric(v,m);
function download(name,data,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=exampleMode?'example-sofia-'+name:name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
$('exportJson').onclick=()=>download('weight-tracker-backup-'+localDate()+'.json',JSON.stringify(state,null,2),'application/json');
$('exportCsv').onclick=()=>download('weight-tracker-'+localDate()+'.csv',['date,weight_kg,bmi,body_fat_pct,waist_cm,fat_mass_kg,fat_free_mass_kg,waist_to_height_ratio',...ordered().map(e=>[e.date,e.weight,format(bmi(e.weight)),e.fat??'',e.waist??'',csvValue(getValue(e,'fatMass')),csvValue(getValue(e,'leanMass')),csvValue(getValue(e,'ratio'),'ratio')].join(','))].join('\r\n'),'text/csv;charset=utf-8');
$('exportWeekly').onclick=()=>download('weight-tracker-weekly-'+localDate()+'.csv',['week_start,week_end,avg_weight_kg,avg_bmi,avg_body_fat_pct,days_logged,fat_readings,avg_waist_cm,waist_readings,avg_fat_mass_kg,avg_fat_free_mass_kg,avg_waist_to_height_ratio,change_weight_kg,change_bmi,change_body_fat_pp,change_waist_cm,change_fat_mass_kg,change_fat_free_mass_kg,change_waist_to_height_ratio',...weeklyAverages().map(e=>[e.date,e.end,format(e.weight),format(e.bmi),e.fat===null?'':format(e.fat),e.count,e.fatCount,e.waist===null?'':format(e.waist),e.waistCount,csvValue(e.fatMass),csvValue(e.leanMass),csvValue(e.ratio,'ratio'),...metricKeys.map(m=>csvValue(e.change[m],m))].join(','))].join('\r\n'),'text/csv;charset=utf-8');
$('exportMonthly').onclick=()=>download('weight-tracker-monthly-'+localDate()+'.csv',['month,month_start,month_end,avg_weight_kg,avg_bmi,avg_body_fat_pct,avg_waist_cm,avg_fat_mass_kg,avg_fat_free_mass_kg,avg_waist_to_height_ratio,days_logged,fat_readings,waist_readings',...monthlyAverages().map(e=>[e.date.slice(0,7),e.date,e.end,...metricKeys.map(m=>csvValue(e[m],m)),e.count,e.fatCount,e.waistCount].join(','))].join('\r\n'),'text/csv;charset=utf-8');
$('exportRolling').onclick=()=>download('weight-tracker-rolling-'+localDate()+'.csv',['date,avg_weight_kg,avg_bmi,avg_body_fat_pct,avg_waist_cm,avg_fat_mass_kg,avg_fat_free_mass_kg,avg_waist_to_height_ratio,days_logged,fat_readings,waist_readings',...rollingAverages().map(e=>[e.date,...metricKeys.map(m=>csvValue(e[m],m)),e.count,e.fatCount,e.waistCount].join(','))].join('\r\n'),'text/csv;charset=utf-8');
$('importButton').onclick=()=>$('importFile').click();
$('importFile').onchange=async()=>{const file=$('importFile').files[0];$('importFile').value='';if(!file)return;try{const imported=JSON.parse(await file.text());if(!validState(imported))throw Error('Invalid backup format');const prompt=localOnly
  ?t("Replace the profile and all measurements in this browser with {count} imported entries?").replace('{count}',imported.entries.length)
  :t("Replace your current profile and all measurements (including on the server after synchronization) with ")+imported.entries.length+t(" imported entries?");
if(!confirm(prompt))return;resetForm();persist(normalizeState(imported));message($('historyMessage'),t("Backup imported successfully."));}catch(e){message($('historyMessage'),t("Could not import this backup. Existing measurements were not changed."),true);}};
if('ResizeObserver'in window)new ResizeObserver(draw).observe($('canvasWrap'));else window.addEventListener('resize',draw);
$('reportDate').value=localDate();$('reportDate').max=localDate();$('compositionRange').value='all';
updateUnits();applyVisibility();applyChartPreferences();
$('energyHeight').value=formValue(state.height,'height');
$('energyWeight').value=formValue(ordered().at(-1)?.weight,'weight');
if(exampleMode){
  $('energyAge').value=preferences.indicators.age;
  $('energySex').value=preferences.indicators.sex;
}
applyTheme(themePreference);resetForm();render();
