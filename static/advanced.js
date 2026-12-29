'use strict';
// Descriptive analytics and import/recovery helpers. No missing data is imputed.
const TrackerAdvanced=(()=>{
 const keys=['weight','fat','waist','fatMass','leanMass'];
 const primary=['weight','fat','waist'];
 const bounds={weight:[1,700],fat:[.1,99.9],waist:[1,500]};
 const day=d=>Date.parse(d+'T00:00:00Z')/86400000;
 const iso=n=>new Date(n*86400000).toISOString().slice(0,10);
 const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&d>='0001-01-01'&&Number.isFinite(day(d))&&iso(day(d))===d;
 const shift=(d,n)=>iso(day(d)+n);
 const span=(a,b)=>validDate(a)&&validDate(b)&&a<=b?day(b)-day(a)+1:0;
 const ordered=rows=>[...rows].sort((a,b)=>a.date.localeCompare(b.date));
 const value=(e,k)=>k==='fatMass'||k==='leanMass'?Number.isFinite(e.fat)?e.weight*(k==='fatMass'?e.fat/100:1-e.fat/100):null:Number.isFinite(e[k])?e[k]:null;
 const mean=vals=>vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null;
 function summary(entries,from,to){
   const days=span(from,to),rows=days?ordered(entries.filter(e=>e.date>=from&&e.date<=to)):[];
   const metrics=Object.fromEntries(keys.map(k=>{const readings=rows.map(e=>value(e,k)).filter(v=>v!==null);return [k,{count:readings.length,average:mean(readings),first:readings[0]??null,last:readings.at(-1)??null,change:readings.length>1?readings.at(-1)-readings[0]:null}]}));
   return {from,to,days,count:new Set(rows.map(e=>e.date)).size,consistency:days?100*new Set(rows.map(e=>e.date)).size/days:null,metrics};
 }
 function compare(entries,a,b){
   const first=summary(entries,a.from,a.to),second=summary(entries,b.from,b.to);
   return {first,second,changes:Object.fromEntries(keys.map(k=>{const x=first.metrics[k].average,y=second.metrics[k].average;return [k,x==null||y==null?null:x-y]}))};
 }
 function trends(entries,key,from,to,window=7){
   if(!span(from,to)||![7,14,30,90].includes(window)||!keys.includes(key))return [];
   const rows=ordered(entries.filter(e=>e.date<=to&&value(e,key)!==null));
   let start=0,sum=0;const points=[];
   for(let i=0;i<rows.length;i++){
    const e=rows[i],v=value(e,key);sum+=v;
    while(start<i&&day(rows[start].date)<day(e.date)-window+1){sum-=value(rows[start],key);start++;}
    if(e.date>=from)points.push({date:e.date,actual:v,rolling:sum/(i-start+1),count:i-start+1});
   }
   return points;
 }
 function calendarPeriod(date,kind,today){
   if(!validDate(date)||date>today||!['week','month','year'].includes(kind))return null;
   let from,to,previousFrom,previousTo;
   if(kind==='week'){
    from=shift(date,-((new Date(date+'T00:00:00Z').getUTCDay()+6)%7));to=shift(from,6);previousFrom=shift(from,-7);previousTo=shift(from,-1);
   }else{
    from=kind==='year'?date.slice(0,4)+'-01-01':date.slice(0,7)+'-01';
    const next=new Date(from+'T00:00:00Z');if(kind==='year')next.setUTCFullYear(next.getUTCFullYear()+1);else next.setUTCMonth(next.getUTCMonth()+1);
    to=shift(next.toISOString().slice(0,10),-1);
    const prev=new Date(from+'T00:00:00Z');if(kind==='year')prev.setUTCFullYear(prev.getUTCFullYear()-1);else prev.setUTCMonth(prev.getUTCMonth()-1);
    previousFrom=prev.toISOString().slice(0,10);previousTo=shift(from,-1);
   }
   return {a:{from,to:to>today?today:to},b:{from:previousFrom,to:previousTo}};
 }
 // Conservative data-entry review thresholds, not clinical targets.
 function flags(entries){
   const result=[];
   for(const k of primary){let previous=null;for(const e of ordered(entries)){
     const v=value(e,k);if(v==null)continue;
     if(previous&&day(e.date)-day(previous.date)<=7&&Math.abs(v-value(previous,k))>({weight:5,fat:5,waist:7}[k]))result.push({date:e.date,previous:previous.date,key:k,delta:v-value(previous,k)});
     previous=e;
   }}
   return result.sort((a,b)=>b.date.localeCompare(a.date)||a.key.localeCompare(b.key));
 }
 function checkEntry(entry,entries,removeDate=entry.date){
   return flags([...entries.filter(e=>e.date!==removeDate&&e.date!==entry.date),entry]).filter(f=>f.date===entry.date||f.previous===entry.date);
 }
 function goalEvaluation(plan,plans,activeId,entries,today){
   // Older goal history stores start dates, not exact close timestamps.
   const later=plans.filter(p=>p.startDate>plan.startDate&&p.startDate<=today).map(p=>p.startDate).sort()[0];
   const active=plan.id===activeId;
   const ambiguous=plans.some(p=>p.id!==plan.id&&p.startDate===plan.startDate);
   const deadline=plan.goals.targetDate;
   const completed=Boolean(deadline&&deadline<=today);
   if(active&&!completed)return null;
   const replacement=!active&&later?shift(later,-1):null;
   if(!active&&ambiguous)return {plan,reason:'ambiguous',end:null,metrics:[]};
   if(!replacement&&!completed)return {plan,reason:'unknown',end:null,metrics:[]};
   const end=completed&&(!replacement||deadline<=replacement)?deadline:replacement;
   if(!end||end<plan.startDate)return {plan,reason:'unknown',end:null,metrics:[]};
   const metrics=primary.filter(k=>plan.goals[k]!=null).map(k=>{
     const rows=ordered(entries.filter(e=>e.date>=plan.startDate&&e.date<=end&&value(e,k)!=null));
     const baseline=plan.baseline[k]??rows[0]?.[k]??null;
     const last=rows.at(-1),actual=mean(rows.filter(e=>e.date>=shift(end,-6)).map(e=>value(e,k)));
     const target=plan.goals[k],start=day(plan.startDate);
     const planned=baseline==null?null:deadline&&day(deadline)>start?baseline+(target-baseline)*Math.max(0,Math.min(1,(day(end)-start)/(day(deadline)-start))):null;
     return {key:k,target,baseline,actual,planned,difference:actual==null||planned==null?null:actual-planned,last:last?.date??null};
   });
   return {plan,end,reason:completed&&end===deadline?'deadline':'replaced',metrics};
 }
 // CSV supports comma or semicolon, quoted cells and embedded newlines.
 function parseCells(text,delimiter){
   const rows=[];let row=[],cell='',quoted=false,closed=false;
   for(let i=0;i<text.length;i++){
     const c=text[i];
     if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
     if(c===delimiter){row.push(cell);cell='';closed=false;continue;}
     if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(v=>v.trim()!==''))rows.push(row);row=[];cell='';closed=false;continue;}
     if(closed)throw Error('csvSyntax');
     if(c==='"'){if(cell!=='')throw Error('csvSyntax');quoted=true;}else cell+=c;
   }
   if(quoted)throw Error('csvSyntax');
   row.push(cell);if(row.some(v=>v.trim()!==''))rows.push(row);return rows;
 }
 function parseCsv(raw,today){
   if(typeof raw!=='string'||raw.length>4*1024*1024)throw Error('csvSize');
   const text=raw.replace(/^\uFEFF/,'');
   const head=text.split(/\r?\n/,1)[0],delimiter=head.includes(';')&&!head.includes(',')?';':',';
   const cells=parseCells(text,delimiter);if(!cells.length)throw Error('csvHeader');
   const header=cells.shift().map(x=>x.trim().toLowerCase());
   if(new Set(header).size!==header.length||!header.includes('date')||!header.includes('weight_kg'))throw Error('csvHeader');
   if(cells.length>20000)throw Error('csvSize');
   const rows=[],errors=[],seen=new Set();
   const field=(r,k)=>header.includes(k)?r[header.indexOf(k)]:undefined;
   const number=(s,k,optional)=>{if(s===undefined)return undefined;if(s.trim()===''&&optional)return null;
     const raw=s.trim(),v=delimiter===';'?raw.replace(',','.'):raw;
     if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v))throw Error('csvNumber');
     const n=Number(v);if(!Number.isFinite(n)||n<bounds[k][0]||n>bounds[k][1])throw Error('csvNumber');return n;};
   for(const [index,r] of cells.entries()){
     try{
       if(r.length!==header.length)throw Error('csvColumns');
       const date=field(r,'date').trim();
       if(!validDate(date)||date>today)throw Error('csvDate');
       if(seen.has(date))throw Error('csvDuplicate');seen.add(date);
       const entry={date,weight:number(field(r,'weight_kg'),'weight',false)};
       for(const [column,k] of [['body_fat_pct','fat'],['waist_cm','waist']])if(header.includes(column))entry[k]=number(field(r,column),k,true);
       if(header.includes('note')){const note=field(r,'note');if(note.length>500||/[\uD800-\uDFFF]/u.test(note))throw Error('csvNote');entry.note=note;}
       rows.push(entry);
     }catch(e){errors.push({row:index+2,code:e.message});}
   }
   return {rows,errors};
 }
 function importPreview(entries,rows,replace=false){
   const map=new Map(entries.map(e=>[e.date,e]));let added=0,duplicates=0,replaced=0;const preview=[];
   for(const row of rows){
     const old=map.get(row.date);if(old)duplicates++;
     if(old&&!replace){preview.push({entry:row,action:'skip'});continue;}
     const e={date:row.date,weight:row.weight,fat:row.fat===undefined?(old?.fat??null):row.fat,waist:row.waist===undefined?(old?.waist??null):row.waist};
     const note=row.note===undefined?old?.note:row.note;if(note)e.note=note;
     map.set(row.date,e);if(old)replaced++;else added++;
     preview.push({entry:e,action:old?'replace':'add'});
   }
   return {entries:ordered([...map.values()]),added,duplicates,replaced,preview};
 }
 return {keys,primary,validDate,day,shift,span,summary,compare,trends,calendarPeriod,flags,checkEntry,goalEvaluation,parseCsv,importPreview};
})();
if(typeof module!=='undefined')module.exports=TrackerAdvanced;
