'use strict';
const A15=TrackerAdvanced;
const advancedNames={weight:'Weight',fat:'Body fat',waist:'Waist',fatMass:'Fat mass',leanMass:'Fat-free mass'};
const advancedRangeIds=['advAFrom','advATo','advBFrom','advBTo'];
function advText(parent,tag,text,cls=''){return goalText(parent,tag,text,cls);}
function advTable(parent,headers,rows){
 const wrap=advText(parent,'div','','table-wrap'),table=advText(wrap,'table',''),head=advText(table,'thead',''),tr=advText(head,'tr','');
 for(const h of headers){const th=advText(tr,'th',h);th.setAttribute('scope','col');}
 const body=advText(table,'tbody','');
 for(const row of rows){const line=advText(body,'tr','');for(const v of row)advText(line,'td',String(v));}
 return body;
}
function advMonthDefaults(){
 const p=A15.calendarPeriod(localDate(),'month',localDate());
 for(const [id,value] of Object.entries({advAFrom:p.a.from,advATo:p.a.to,advBFrom:p.b.from,advBTo:p.b.to}))$(id).value=value;
}
function advDates(){return {a:{from:$('advAFrom').value,to:$('advATo').value},b:{from:$('advBFrom').value,to:$('advBTo').value}};}
function advRangeValid(r){return validDate(r.from)&&validDate(r.to)&&r.from<=r.to;}
function advValue(v,k,change=false){return insightValue(v,k,change);}
function coverage(s){return s.count+'/'+s.days+' ('+new Intl.NumberFormat(t('en-GB'),{maximumFractionDigits:1}).format(s.consistency??0)+'%)';}
function drawAdvancedTrend(parent,k,points,range){
 const card=advText(parent,'div','','advanced-trend');
 advText(card,'h4',config[k].label);
 if(!points.length){advText(card,'p',t('No readings in this range.'),'help');return;}
 const vals=points.flatMap(p=>[p.actual,p.rolling]),min=Math.min(...vals),max=Math.max(...vals),pad=Math.max((max-min)*.12,.1),low=min-pad,high=max+pad;
 const start=A15.day(range.from),end=A15.day(range.to);
 const x=d=>55+(end===start?.5:(A15.day(d)-start)/(end-start))*470,y=v=>122-(v-low)/(high-low)*98;
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 const n=(tag,attrs,text)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,val] of Object.entries(attrs))e.setAttribute(key,String(val));if(text!=null)e.textContent=text;svg.append(e);return e;};
 svg.setAttribute('viewBox','0 0 540 155');svg.setAttribute('role','img');svg.setAttribute('aria-label',config[k].label+' · '+t('Recorded values')+' / '+t('Rolling average'));
 for(let i=0;i<4;i++){const v=low+(high-low)*i/3;n('line',{x1:55,x2:525,y1:y(v),y2:y(v),stroke:'currentColor',opacity:.18});n('text',{x:49,y:y(v)+4,'text-anchor':'end',fill:'currentColor','font-size':11},displayMetric(v,k));}
 const color=darkTheme?({weight:'#69cdb1',fat:'#c3a5e8',waist:'#e8b17a'}[k]):config[k].color;
 // All points contribute to the rolling averages; long histories only reduce rendered vertices.
 const stride=Math.max(1,Math.ceil(points.length/600)),shown=points.filter((p,i)=>i%stride===0||i===points.length-1);
 for(const [kind,opacity,width] of [['actual',.35,1.3],['rolling',1,2.4]]){
   n('polyline',{points:shown.map(p=>x(p.date).toFixed(2)+','+y(p[kind]).toFixed(2)).join(' '),fill:'none',stroke:color,opacity,'stroke-width':width,'stroke-linejoin':'round'});
 }
 if(shown.length<=40)for(const p of shown)n('circle',{cx:x(p.date),cy:y(p.actual),r:2.1,fill:color,opacity:.6});
 if(shown.length===1)n('circle',{cx:x(shown[0].date),cy:y(shown[0].rolling),r:3,fill:color});
 n('text',{x:55,y:146,fill:'currentColor','font-size':10},fmtDate(range.from));
 if(range.to!==range.from)n('text',{x:525,y:146,'text-anchor':'end',fill:'currentColor','font-size':10},fmtDate(range.to));
 card.append(svg);
 const last=points.at(-1);advText(card,'p',t('Recorded values')+': '+points.length+' · '+t('Rolling average')+': '+advValue(last.rolling,k)+' · '+fmtDate(last.date),'help');
}
function renderAdvanced(){
 const ranges=advDates(),comparison=$('advancedComparison'),trends=$('advancedTrends');comparison.replaceChildren();trends.replaceChildren();
 const okA=advRangeValid(ranges.a),okB=advRangeValid(ranges.b);
 $('advancedMessage').textContent=okA&&okB?'':t('Select valid start and end dates.');
 if(okA&&okB){
   const r=A15.compare(state.entries,ranges.a,ranges.b),grid=advText(comparison,'div','','advanced-summary');
   for(const [label,s] of [['Period A',r.first],['Period B',r.second]]){const box=advText(grid,'div','');advText(box,'span',t(label)+' · '+t('Recording consistency'),'help');advText(box,'strong',coverage(s));advText(box,'span',fmtDate(s.from)+' – '+fmtDate(s.to),'help');}
   advTable(comparison,[t('Measurement'),t('Period A')+' · '+t('Average'),t('Period B')+' · '+t('Average'),t('A minus B'),t('Within-period change')+' · A'],
     A15.keys.map(k=>[t(advancedNames[k]),advValue(r.first.metrics[k].average,k),advValue(r.second.metrics[k].average,k),advValue(r.changes[k],k,true),advValue(r.first.metrics[k].change,k,true)]));
   advText(comparison,'p',t('Period A and B use inclusive dates.')+' '+t('Available readings only; missing readings are excluded.'),'help');
 }
 if(okA)for(const k of A15.primary)drawAdvancedTrend(trends,k,A15.trends(state.entries,k,ranges.a.from,ranges.a.to,Number($('advancedWindow').value)),ranges.a);
 renderEvaluations();renderQuality();
}
function renderEvaluations(){
 const target=$('goalEvaluation');target.replaceChildren();const plans=[...(state.goalHistory??[])];if(state.goalPlanId==null){const k=A15.primary.find(k=>state.goals[k]!=null);if(k){const legacy=GoalAnalytics.analyze(state,k,localDate())?.plan;if(legacy)plans.push(legacy);}}
 const evaluated=plans.map(p=>A15.goalEvaluation(p,plans,state.goalPlanId,state.entries,localDate())).filter(Boolean).filter(e=>A15.primary.some(k=>e.plan.goals[k]!=null)).sort((a,b)=>b.plan.startDate.localeCompare(a.plan.startDate));
 if(!evaluated.length){advText(target,'p',t('No completed goal plans to evaluate.'),'help');return;}
 for(const e of evaluated){
   const block=advText(target,'div','','evaluation-plan'),label=e.reason==='deadline'?'Deadline elapsed':e.reason==='replaced'?'Plan replaced':'Close date unknown';
   advText(block,'strong',fmtDate(e.plan.startDate)+' · '+t(label));
   if(!e.end){advText(block,'p',t(e.reason==='ambiguous'?'Several plans started on the same day; the close order is uncertain.':'Close date unknown'),'help');continue;}
   advText(block,'p',t('Evaluation date')+': '+fmtDate(e.end),'help');
   advTable(block,[t('Measurement'),t('Baseline'),t('Target'),t('Planned'),t('Actual (7-day average)'),t('Difference'),t('Last recorded')],
     e.metrics.map(m=>[t(advancedNames[m.key]),advValue(m.baseline,m.key),advValue(m.target,m.key),advValue(m.planned,m.key),advValue(m.actual,m.key),advValue(m.difference,m.key,true),m.last?fmtDate(m.last):'—']));
   if(e.metrics.some(m=>m.actual===null))advText(block,'p',t('No reading near the evaluation date.'),'help');
 }
}
function renderQuality(){
 const target=$('qualityResult');target.replaceChildren();const flags=A15.flags(state.entries);
 if(!flags.length){advText(target,'p',t('No unusual changes detected.'),'help');return;}
 advText(target,'p',t('Review these measurements')+': '+flags.length);
 for(const flag of flags.slice(0,100)){
   const row=advText(target,'div','','quality-row');advText(row,'span',fmtDate(flag.date)+' · '+t(advancedNames[flag.key])+' · '+advValue(flag.delta,flag.key,true)+' ('+fmtDate(flag.previous)+')');
   const btn=advText(row,'button',t('Edit'),'secondary');btn.type='button';btn.onclick=()=>{const e=state.entries.find(x=>x.date===flag.date);if(e)editEntry(e);};
 }
 if(flags.length>100)advText(target,'p',t('Most recent 100 flags shown.'),'help');
}
for(const id of advancedRangeIds){$(id).max=localDate();$(id).addEventListener('change',renderAdvanced);}
$('advancedMonth').onclick=()=>{advMonthDefaults();renderAdvanced();};
$('advancedWindow').value='14';$('advancedWindow').addEventListener('change',renderAdvanced);
advMonthDefaults();
$('pdfKind').value='month';$('pdfDate').value=localDate();$('pdfDate').max=localDate();
$('pdfDownload').onclick=()=>{
 const el=$('pdfMessage'),kind=$('pdfKind').value,date=$('pdfDate').value;
 try{
   const ranges=A15.calendarPeriod(date,kind,localDate());
   if(!ranges||!advRangeValid(ranges.a)||!advRangeValid(ranges.b)){message(el,t('Select valid start and end dates.'),true);return;}
   const r=A15.compare(state.entries,ranges.a,ranges.b);
   const p=A15.trends(state.entries,'weight',ranges.a.from,ranges.a.to,7);
   const title=t({week:'Week report',month:'Month report',year:'Year report'}[kind]);
   const report={title:t('Weight Tracker')+' · '+title,period:fmtDate(r.first.from)+' – '+fmtDate(r.first.to),comparison:t('Compared with')+': '+fmtDate(r.second.from)+' – '+fmtDate(r.second.to),
     indicators:typeof indicatorReport==='function'?indicatorReport(r.first):null,
     coverage:t('Recorded days')+': '+coverage(r.first),previousCoverage:t('Previous full period')+': '+coverage(r.second),
     headers:[t('Measurement'),t('Current period'),t('Previous period'),t('Difference')],
     rows:A15.keys.map(k=>[t(advancedNames[k]),advValue(r.first.metrics[k].average,k),advValue(r.second.metrics[k].average,k),advValue(r.changes[k],k,true)]),
     chartTitle:t('Weight trend')+' · '+t('Rolling average')+' (7 '+t('days')+') · '+P.unit('weight',preferences.units),
     points:p.map(x=>({day:A15.day(x.date),value:P.toDisplay(x.rolling,'weight',preferences.units)})),
     fromDay:A15.day(r.first.from),toDay:A15.day(r.first.to),fromLabel:fmtDate(r.first.from),toLabel:fmtDate(r.first.to),
     noData:t('No readings in this range.'),footnote:t('Available readings only; missing readings are excluded.'),generated:t('Generated on')+': '+fmtDate(localDate())};
   download('weight-tracker-'+kind+'-'+r.first.from+'.pdf',TrackerPdf.create(report),'application/pdf');message(el,t('PDF generated.'));
 }catch(error){message(el,t('Could not generate the PDF.'),true);}
};
// CSV import preview is separate from the committed state; never upload the raw file.
let csvParsed=null,csvFingerprint=null,csvPrepared=null,csvGeneration=0;
const csvErrors={csvSize:'CSV file is too large or contains too many rows.',csvHeader:'CSV needs unique date and weight_kg headers.',csvSyntax:'Invalid CSV quoting.',csvDate:'Invalid date or future date.',csvNumber:'Invalid number or out-of-range value.',csvDuplicate:'Duplicate date within the file.',csvColumns:'Incorrect number of columns.',csvNote:'Note is too long or contains invalid characters.'};
function fingerprint(){return JSON.stringify(ordered());}
function csvPayloadFits(entries){return new TextEncoder().encode(JSON.stringify({instance:'x'.repeat(128),revision:9007199254740991,request_id:'x'.repeat(32),state:{...state,entries}})).length<=4*1024*1024;}
function renderCsvPreview(){
 const panel=$('csvPreview');panel.replaceChildren();$('csvApply').disabled=true;csvPrepared=null;csvFingerprint=null;
 if(!csvParsed)return;
 if(csvParsed.errors.length){advText(panel,'p',t('Resolve CSV errors before importing.'),'message error');for(const error of csvParsed.errors.slice(0,100))advText(panel,'p',t('Row')+' '+error.row+': '+t(csvErrors[error.code]??'Could not read the CSV file.'),'help');return;}
 if(!csvParsed.rows.length){advText(panel,'p',t('No valid rows to import.'));return;}
 const replace=$('csvConflict').value==='replace',p=A15.importPreview(state.entries,csvParsed.rows,replace);
 if(p.entries.length>20000){advText(panel,'p',t('Import exceeds the measurement limit.'),'message error');return;}
 if(!localOnly&&!csvPayloadFits(p.entries)){advText(panel,'p',t('Import exceeds the synchronization payload limit.'),'message error');return;}
 advText(panel,'p',t('New rows')+': '+p.added+' · '+t('Existing dates found')+': '+p.duplicates+' · '+t('Rows to replace')+': '+p.replaced);
 advTable(panel,[t('Date'),t('Weight (kg)'),t('Body fat (%)'),t('Waist (cm)'),t('Measurement note'),t('Actions')],p.preview.slice(0,100).map(row=>[row.entry.date,row.entry.weight,row.entry.fat??'—',row.entry.waist??'—',row.entry.note??'',t({add:'Add',replace:'Replace',skip:'Skipped'}[row.action])]));
 // Explicitly use metric units for CSV preview, independent of dashboard units.
 if(p.preview.length>100)advText(panel,'p',t('First 100 preview rows shown.'),'help');
 const changed=new Set(p.preview.filter(r=>r.action!=='skip').map(r=>r.entry.date));
 const unusual=A15.flags(p.entries).filter(f=>changed.has(f.date)||changed.has(f.previous));
 if(unusual.length)advText(panel,'p',t('Potentially unusual changes after import: ')+unusual.length,'help');
 csvPrepared=p;csvFingerprint=fingerprint();$('csvApply').disabled=!(p.added||p.replaced);
}
$('csvConflict').value='skip';$('csvConflict').addEventListener('change',()=>{message($('csvMessage'),'');renderCsvPreview();});
$('csvTemplate').onclick=()=>download('weight-tracker-import-template.csv','date,weight_kg,body_fat_pct,waist_cm,note\r\n','text/csv;charset=utf-8');
$('csvImportFile').addEventListener('change',async()=>{
 const generation=++csvGeneration,file=$('csvImportFile').files[0];csvParsed=null;renderCsvPreview();message($('csvMessage'),'');if(!file)return;
 try{
   if(file.size>4*1024*1024)throw Error('csvSize');
   const raw=await file.text();if(generation!==csvGeneration)return;
   csvParsed=A15.parseCsv(raw,localDate());renderCsvPreview();
 }catch(error){if(generation===csvGeneration)message($('csvMessage'),t(csvErrors[error.message]??'Could not read the CSV file.'),true);}
});
$('csvApply').onclick=()=>{
 if(!csvPrepared)return;
 if(csvFingerprint!==fingerprint()){renderCsvPreview();message($('csvMessage'),t('CSV preview changed; review it again.'),true);return;}
 if(!confirm(t('Import changes to current measurements?')))return;
 const next={...state,entries:csvPrepared.entries};
 if(!localOnly&&!csvPayloadFits(next.entries)){message($('csvMessage'),t('Import exceeds the synchronization payload limit.'),true);return;}
 if(!validState(next)){message($('csvMessage'),t('Resolve CSV errors before importing.'),true);return;}
 resetForm();const saved=persist(next);csvParsed=null;csvPrepared=null;$('csvImportFile').value='';renderCsvPreview();message($('csvMessage'),t(saved?'CSV import applied.':'Browser storage is unavailable or full. Changes are held only while this page is open; export a backup now.'),!saved);
};
// Local recovery copies are independent of synchronized state, to avoid older
// clients or a database restore accidentally deleting/reintroducing tombstones.
const RECOVERY_KEY=localOnly?KEY+'.recovery':'weightBodyTracker.recovery.v1';let lastDeletedId=null;
function readRecovery(){
 const raw=profileStorage().getItem(RECOVERY_KEY);if(raw===null)return [];
 const items=JSON.parse(raw);
 if(!Array.isArray(items)||items.length>100||!items.every(x=>x&&typeof x.id==='string'&&typeof x.deletedAt==='string'&&x.entry&&validState({...state,entries:[x.entry]})))throw Error();
 return items;
}
function writeRecovery(items){profileStorage().setItem(RECOVERY_KEY,JSON.stringify(items));}
function captureDeleted(entry){
 try{
   const items=readRecovery();
   if(items.length>=100){message($('historyMessage'),t('Recovery bin is full. Restore or remove an item before deleting.'),true);return false;}
   const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
   writeRecovery([{id,deletedAt:new Date().toISOString(),entry:{...entry}},...items]);lastDeletedId=id;return true;
 }catch(error){message($('historyMessage'),t('Could not save recovery data. Measurement was not deleted.'),true);return false;}
}
function restoreRecovery(id){
 try{
   const fresh=readRecovery(),record=fresh.find(e=>e.id===id);if(!record)return;
   if(state.entries.some(e=>e.date===record.entry.date)){message($('recoveryMessage'),t('Restore unavailable because a measurement already exists on this date.'),true);return;}
   if(state.entries.length>=20000){message($('recoveryMessage'),t('Import exceeds the measurement limit.'),true);return;}
   if(!persist({...state,entries:[...state.entries,record.entry]})){renderRecovery();return;}
   writeRecovery(fresh.filter(e=>e.id!==id));if(lastDeletedId===id)lastDeletedId=null;
   renderRecovery();message($('recoveryMessage'),t('Measurement restored.'));message($('historyMessage'),t('Measurement restored.'));
 }catch(e){message($('recoveryMessage'),t('Could not update recovery data.'),true);}
}
$('undoDelete').onclick=()=>{if(lastDeletedId)restoreRecovery(lastDeletedId);};
function renderRecovery(){
 const target=$('recoveryList');target.replaceChildren();
 $('undoDelete').hidden=true;let items;try{items=readRecovery();}catch(e){advText(target,'p',t('Recovery list could not be read.'),'message error');return;}
 if(!items.length){advText(target,'p',t('No deleted measurements on this device.'),'help');return;}
 $('undoDelete').hidden=!items.some(x=>x.id===lastDeletedId&&!state.entries.some(e=>e.date===x.entry.date));
 for(const item of items){
   const row=advText(target,'div','','recovery-row'),desc=advText(row,'div',fmtDate(item.entry.date)+' · '+advValue(item.entry.weight,'weight'));
   if(item.entry.note)advText(desc,'div',item.entry.note,'measurement-note');
   const actions=advText(row,'div','','actions');
   const restore=advText(actions,'button',t('Restore measurement'),'secondary');restore.type='button';restore.disabled=state.entries.some(e=>e.date===item.entry.date);
   if(restore.disabled)restore.title=t('Restore unavailable because a measurement already exists on this date.');
   restore.onclick=()=>restoreRecovery(item.id);
   const remove=advText(actions,'button',t('Remove from recovery'),'secondary danger');remove.type='button';remove.onclick=()=>{
     if(!confirm(t('Permanently remove this local recovery copy?')))return;
     try{writeRecovery(readRecovery().filter(x=>x.id!==item.id));renderRecovery();message($('recoveryMessage'),t('Recovery copy removed.'));}catch(e){message($('recoveryMessage'),t('Could not update recovery data.'),true);}
   };
 }
}
window.addEventListener('storage',e=>{if(e.key===RECOVERY_KEY)renderRecovery();});
