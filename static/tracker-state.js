'use strict';
const localOnly=document.body?.dataset?.localOnly==='true';
const KEY=localOnly?'weightBodyTracker.pages.v1':'weightBodyTracker.v1';
const $=id=>document.getElementById(id);
const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const fmtDate=d=>new Intl.DateTimeFormat(t("en-GB"),{day:'numeric',month:'short',year:'numeric'}).format(new Date(d+'T12:00:00'));
const fmtShort=d=>new Intl.DateTimeFormat(t("en-GB"),{day:'numeric',month:'short'}).format(new Date(d+'T12:00:00'));
const validNum=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const validCalendarDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d&&d>='0001-01-01';
const validDate=d=>validCalendarDate(d)&&d<=localDate();
const metricKeys=['weight','bmi','fat','waist','fatMass','leanMass','ratio'];
const goalFields={weight:{id:'goalWeight',min:1,max:700,unit:' kg'},fat:{id:'goalFat',min:.1,max:99.9,unit:'%'},waist:{id:'goalWaist',min:1,max:500,unit:' cm'}};
const emptyGoals=()=>({weight:null,fat:null,waist:null,targetDate:null});
const validGoals=g=>g==null||(typeof g==='object'&&!Array.isArray(g)&&(g.targetDate==null||validCalendarDate(g.targetDate))&&Object.entries(goalFields).every(([key,f])=>g[key]==null||validNum(g[key],f.min,f.max)));
const validState=s=>s&&s.version===1&&(s.notesVersion===undefined||s.notesVersion===1)&&validGoals(s.goals)&&GoalAnalytics.valid(s)&&validNum(s.height,50,250)&&Array.isArray(s.entries)&&s.entries.length<=20000&&s.entries.every(e=>e&&validCalendarDate(e.date)&&validNum(e.weight,1,700)&&(e.fat===null||validNum(e.fat,.1,99.9))&&(e.waist==null||validNum(e.waist,1,500))&&(e.note===undefined||(typeof e.note==="string"&&e.note.length<=500&&!/[\uD800-\uDFFF]/u.test(e.note))))&&new Set(s.entries.map(e=>e.date)).size===s.entries.length;
let state={version:1,notesVersion:1,height:180,goals:emptyGoals(),goalPlanId:null,goalHistory:[],entries:[]}, editableDate=null, metric='weight', syncMeta=null;
// Example data lives only in this page. Never use the personal store as a fallback.
const exampleMode=typeof location!=='undefined' && new URLSearchParams(location.search).get('example')==='sofia';
const exampleStore=new Map();
function profileStorage(){
  if(!exampleMode)return localStorage;
  return {
    getItem:key=>exampleStore.get(key)??null,
    setItem:(key,value)=>exampleStore.set(key,value)
  };
}

function exampleProfile(today){
  // Clamp the starting day for shorter months, including leap-year February.
  const month=shiftMonth(today,-5);
  const start=month.slice(0,8)+String(Math.min(+today.slice(-2),+monthEnd(month).slice(-2))).padStart(2,'0');
  const days=GoalAnalytics.day(today)-GoalAnalytics.day(start);
  const entries=[];
  // Three readings per week with a brief plateau and a little variation.
  const offsets=[0,2,5],noise=[0,.2,-.1,.3,0,-.2,.1,-.3,.2];
  for(let i=0;;i++){
    const day=Math.min(days,Math.floor(i/3)*7+offsets[i%3]);
    const fraction=day/days;
    const progress=fraction+0.055*Math.sin(4*Math.PI*fraction);
    const variation=day===days?0:noise[i%noise.length];
    const round=n=>Math.round(n*10)/10;
    entries.push({date:addDays(start,day),weight:round(72-7*progress+variation),
      fat:round(33-4*progress+variation/2),waist:round(86-8*progress+variation)});
    if(day===days)break;
  }
  const id='a'.repeat(32);
  const goals={weight:65,fat:null,waist:null,targetDate:today};
  return {version:1,notesVersion:1,height:166,entries,goals,goalPlanId:id,
    goalHistory:[{id,startDate:start,goals:{...goals},baseline:{weight:72,fat:33,waist:86}}]};
}

function warning(msg){$('storageWarning').hidden=false;$('storageWarning').textContent=msg;}
if(exampleMode){
  state=exampleProfile(localDate());
  $('exampleBanner').hidden=false;
  $('syncPanel').hidden=true;
  document.title=t('Example profile')+' · Sofia';
  $('exitExample').onclick=()=>location.replace('./index.html');
}else try{const raw=profileStorage().getItem(KEY);if(raw!==null){const parsed=JSON.parse(raw);if(!validState(parsed))throw Error('Invalid stored data');state=normalizeState(parsed);syncMeta=parsed.sync??null;}}catch(e){warning(t("Existing browser storage could not be read. Export any new entries as a backup."));}
function normalizeState(s){return {version:1,notesVersion:1,height:s.height,goals:{...Object.fromEntries(Object.keys(goalFields).map(k=>[k,s.goals?.[k]??null])),targetDate:s.goals?.targetDate??null},...GoalAnalytics.canonical(s),entries:s.entries.map(({date,weight,fat,waist,note})=>({date,weight,fat,waist:waist??null,...(note?{note}:{})}))};}
const P=TrackerPreferences;
let preferences=P.defaults();
if(exampleMode){
  preferences.indicators={enabled:true,sex:'female',age:36};
}else try{preferences=P.normalize(JSON.parse(profileStorage().getItem(P.key)));}catch(e){}
const fieldMetrics={entryWeight:'weight',entryWaist:'waist',goalWeight:'weight',goalWaist:'waist',height:'height',energyHeight:'height',energyWeight:'weight'};
const draftAnchors={};
const fieldBounds={entryWeight:[1,700],entryWaist:[1,500],goalWeight:[1,700],goalWaist:[1,500],height:[50,250],energyHeight:[130,220],energyWeight:[35,250]};
const formValue=(v,m)=>P.input(v,m,preferences.units);
function profileInputValue(id,v){return fieldMetrics[id]?formValue(v===''?null:v,fieldMetrics[id]):v;}
function readField(id,original=null){
  const value=$(id).value,m=fieldMetrics[id],anchor=draftAnchors[id];
  const n=anchor&&anchor.units===preferences.units&&String(value)===anchor.display?anchor.value:P.readInput(value,m,preferences.units,original);
  if(n===null||Number.isNaN(n)||n===original||(anchor&&anchor.units===preferences.units&&String(value)===anchor.display))return n;
  for(const boundary of fieldBounds[id])if(Number(value)===Number(formValue(boundary,m)))return boundary;
  return n;
}
const unitFor=(m,delta=false)=>{const u=P.unit(m,preferences.units,delta);return u?(u==='%'?'%':' '+u):'';};
const displayMetric=(v,m)=>v==null?'—':P.toDisplay(v,m,preferences.units).toFixed(m==='ratio'?3:1);
const formatSyncMetric=(v,m)=>v==null?'—':displayMetric(v,m)+unitFor(m);
const metricLabel=(label)=>t(preferences.units==='imperial'?label.replace('(kg)','(lb)').replace('(cm)','(in)'):label);
function savePreferences(){
  try{profileStorage().setItem(P.key,JSON.stringify(preferences));$('prefStatus').textContent='';}
  catch(e){$('prefStatus').textContent=t('Preferences could not be saved on this device.');}
}
function applyVisibility(){
  for(const k of P.metrics){$('stat-'+k).hidden=!preferences.cards[k];$('pref-cards-'+k).checked=preferences.cards[k];}
  $('dashboardCards').hidden=!P.metrics.some(k=>preferences.cards[k]);
  for(const k of P.panels){$('panel-'+k).hidden=!preferences.panels[k];$('pref-panels-'+k).checked=preferences.panels[k];}
}
function updateUnits(){
  $('unitsSelect').value=preferences.units;
  for(const k of ['weight','fat','waist','fatMass','leanMass'])$('unit-'+k).textContent=P.unit(k,preferences.units);
  for(const [id,m] of Object.entries(fieldMetrics)){
    const el=$(id),[min,max]=fieldBounds[id];
    el.min=formValue(min,m);el.max=formValue(max,m);el.step='any';
    if(id.startsWith('energy'))$('label-'+id).textContent=metricLabel(m==='height'?'Height (cm)':'Weight (kg)');
    else $('unit-'+id).textContent=P.unit(m,preferences.units);
  }
  $('entryWeight').placeholder=formValue(82.5,'weight');$('entryWaist').placeholder=formValue(95,'waist');
  for(const el of document.querySelectorAll('[data-unit-label]'))el.textContent=metricLabel(el.dataset.unitLabel);
  for(const [k,v] of Object.entries({weight:'Weight (kg)',waist:'Waist (cm)',fatMass:'Fat mass (kg)',leanMass:'Fat-free mass (kg)'})){
    config[k].label=metricLabel(v);config[k].unit=unitFor(k,true);
  }
}
function applyChartPreferences(){
  metric=preferences.chart.metric;$('aggregation').value=preferences.chart.aggregation;$('range').value=preferences.chart.range;
  $('chartFrom').value=preferences.chart.from||monthStart(localDate());$('chartTo').value=preferences.chart.to||localDate();$('chartFrom').max=localDate();$('chartTo').max=localDate();$('customRangeFields').hidden=preferences.chart.range!=='custom';
  $('pref-markers').checked=preferences.chart.markers;$('pref-goal').checked=preferences.chart.goal;
  document.querySelectorAll('[data-metric]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.metric===metric)));
}
function changeUnits(units,reset=false){
  if(!['metric','imperial'].includes(units))return;
  // Convert in-progress form values without changing saved measurements.
  const entry=state.entries.find(e=>e.date===editableDate),latest=ordered().at(-1);
  const originals={entryWeight:entry?.weight,entryWaist:entry?.waist,goalWeight:state.goals.weight,goalWaist:state.goals.waist,height:state.height,energyHeight:state.height,energyWeight:latest?.weight};
  const drafts=Object.fromEntries(Object.keys(fieldMetrics).map(id=>[id,readField(id,originals[id])]));
  const fatDraft=$('goalFat').value,dateDraft=$('goalDate').value;
  if(reset)preferences=P.defaults();else preferences.units=units;
  updateUnits();applyVisibility();applyChartPreferences();render();
  for(const [id,v] of Object.entries(drafts)){
    $(id).value=Number.isFinite(v)?formValue(v,fieldMetrics[id]):'';
    if(Number.isFinite(v))draftAnchors[id]={units:preferences.units,display:String($(id).value),value:v};
    else delete draftAnchors[id];
  }
  $('goalFat').value=fatDraft;$('goalDate').value=dateDraft;updatePreview();
  $('energyResult').replaceChildren();savePreferences();
}
$('unitsSelect').addEventListener('change',()=>changeUnits($('unitsSelect').value));
for(const id of Object.keys(fieldMetrics))$(id).addEventListener('input',()=>{delete draftAnchors[id];});
for(const [group,keys] of [['cards',P.metrics],['panels',P.panels]])for(const k of keys){
  $('pref-'+group+'-'+k).addEventListener('change',()=>{preferences[group][k]=$('pref-'+group+'-'+k).checked;applyVisibility();savePreferences();draw();});
}
for(const k of ['markers','goal'])$('pref-'+k).addEventListener('change',()=>{preferences.chart[k]=$('pref-'+k).checked;savePreferences();draw();});
$('prefReset').onclick=()=>changeUnits('metric',true);

function persist(next,meta=syncMeta){syncMeta=meta;let saved=true;try{profileStorage().setItem(KEY,JSON.stringify({...next,sync:meta}));$('storageWarning').hidden=true;}catch(e){saved=false;warning(t("Browser storage is unavailable or full. Changes are held only while this page is open; export a backup now."));}state=next;render();window.localProfileChanged?.();window.weightSyncChanged?.();return saved;}
function bmi(weight){return weight/((state.height/100)**2);}
function getValue(e,m){
 if(m==='bmi')return bmi(e.weight);
 if(m==='ratio')return e.waist==null?null:e.waist/state.height;
 if(m==='fatMass'||m==='leanMass'){if(e.fat==null)return null;const fatMass=e.weight*e.fat/100;return m==='fatMass'?fatMass:e.weight-fatMass;}
 return e[m]??null;
}
function meanMetric(rows,m){const values=rows.map(e=>getValue(e,m)).filter(v=>v!==null);return values.length?values.reduce((sum,v)=>sum+v,0)/values.length:null;}
function averageMetrics(rows){return Object.fromEntries(metricKeys.map(m=>[m,meanMetric(rows,m)]));}
function lastSevenDays(entries=ordered(),date=localDate()){const cutoff=addDays(date,-6);return entries.filter(e=>e.date>=cutoff&&e.date<=date);}
function rollingAverages(entries=ordered(),days=7){
 const rows=[...entries].sort((a,b)=>a.date.localeCompare(b.date));let start=0;
 return rows.map((row,i)=>{const cutoff=addDays(row.date,1-days);while(start<i&&rows[start].date<cutoff)start++;const window=rows.slice(start,i+1);return {date:row.date,...averageMetrics(window),count:window.length,fatCount:window.filter(e=>e.fat!=null).length,waistCount:window.filter(e=>e.waist!=null).length};});
}
function ordered(){return [...state.entries].sort((a,b)=>a.date.localeCompare(b.date));}
function addDays(date,days){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
function weekStart(date){const d=new Date(date+'T00:00:00Z');return addDays(date,-((d.getUTCDay()+6)%7));}
function monthStart(date){return date.slice(0,7)+'-01';}
function monthEnd(date){const d=new Date(monthStart(date)+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1,0);return d.toISOString().slice(0,10);}
function shiftMonth(date,delta){const d=new Date(monthStart(date)+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);return d.toISOString().slice(0,10);}
let calendarView=monthStart(localDate());
function calendarDates(month){const first=monthStart(month),start=weekStart(first),end=monthEnd(first),days=[];for(let date=start;date<=end;date=addDays(date,1))days.push(date.slice(0,7)===first.slice(0,7)?date:null);while(days.length%7)days.push(null);return days;}
function selectCalendarDate(date){if(!validDate(date))return;const existing=state.entries.find(e=>e.date===date);if(existing){editEntry(existing);return;}resetForm();$('entryDate').value=date;$('entryWeight').focus();$('entryForm').scrollIntoView({block:'nearest',behavior:'smooth'});}
